import { chromium } from 'playwright';
import fs from 'node:fs/promises';
const baseURL = process.env.HELPGRID_URL || 'http://127.0.0.1:5173';
const output = process.env.HELPGRID_QA_DIR || '/tmp/helpgrid-qa-workflows';
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const errors = [];
async function session(email) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`${email} pageerror: ${error.message}`));
  page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401')) errors.push(`${email} console: ${message.text()}`); });
  await page.goto(`${baseURL}/login`, { waitUntil: 'networkidle' });
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill('HelpGrid123!');
  await page.getByRole('button', { name: /^Sign in/ }).click();
  await page.waitForURL('**/app');
  return { context, page };
}
async function visibleRequest(page) {
  return page.evaluate(async () => {
    const response = await fetch('/api/requests?scope=discover');
    const body = await response.json();
    return body.requests.find((request) => request.status === 'open' && request.category === 'Plumbing') || body.requests[0];
  });
}
try {
  const arjun = await session('arjun@helpgrid.demo');
  const request = await visibleRequest(arjun.page);
  if (!request) throw new Error('No visible request for helper workflow');
  await arjun.page.goto(`${baseURL}/app/requests/${request.id}`, { waitUntil: 'networkidle' });
  await arjun.page.getByRole('heading', { name: request.title }).waitFor();
  await arjun.page.screenshot({ path: `${output}/01-helper-detail.png`, fullPage: true });
  if (await arjun.page.getByRole('button', { name: /Accept this request/ }).count()) {
    await arjun.page.getByRole('button', { name: /Accept this request/ }).click();
    await arjun.page.getByText('You accepted this', { exact: true }).waitFor();
  }
  if (await arjun.page.getByRole('button', { name: /Start helping/ }).count()) await arjun.page.getByRole('button', { name: /Start helping/ }).click();
  if (await arjun.page.getByText('Waiting for requester consent').count()) await arjun.page.getByText('Waiting for requester consent').waitFor();
  const asha = await session('asha@helpgrid.demo');
  await asha.page.goto(`${baseURL}/app/requests/${request.id}`, { waitUntil: 'networkidle' });
  if (await asha.page.getByRole('button', { name: /Share exact location/ }).count()) await asha.page.getByRole('button', { name: /Share exact location/ }).click();
  await asha.page.getByText('Shared with your accepted helper').waitFor();
  await asha.page.screenshot({ path: `${output}/02-requester-consent.png`, fullPage: true });
  await arjun.page.reload({ waitUntil: 'networkidle' });
  if (await arjun.page.getByRole('button', { name: /View exact location/ }).count()) await arjun.page.getByRole('button', { name: /View exact location/ }).click();
  await arjun.page.getByText('Private coordinates').waitFor();
  await arjun.page.getByRole('textbox', { name: 'Message', exact: true }).fill('Browser workflow message: I am on my way.');
  await arjun.page.getByRole('button', { name: 'Send message' }).click();
  await arjun.page.getByText('Browser workflow message: I am on my way.').waitFor();
  await arjun.page.screenshot({ path: `${output}/03-helper-location-message.png`, fullPage: true });
  const admin = await session('admin@helpgrid.demo');
  await admin.page.goto(`${baseURL}/app/admin`, { waitUntil: 'networkidle' });
  await admin.page.getByText('Review with care.').waitFor();
  await admin.page.screenshot({ path: `${output}/04-admin.png`, fullPage: true });
  console.log(JSON.stringify({ ok: errors.length === 0, errors, request: request.title, screenshots: output }, null, 2));
  await Promise.all([arjun.context.close(), asha.context.close(), admin.context.close()]);
} catch (error) {
  console.error(JSON.stringify({ ok: false, failure: error.message, errors, screenshots: output }, null, 2));
  process.exitCode = 1;
} finally { await browser.close(); }
