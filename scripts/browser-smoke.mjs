import { chromium } from 'playwright';
import fs from 'node:fs/promises';

const baseURL = process.env.HELPGRID_URL || 'http://127.0.0.1:5173';
const output = process.env.HELPGRID_QA_DIR || '/tmp/helpgrid-qa';
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const errors = [];
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('401 (Unauthorized)')) errors.push(`console: ${message.text()}`); });
page.on('response', (response) => { if (response.status() >= 500) errors.push(`HTTP ${response.status()} ${response.url()}`); });

async function screenshot(name) { await page.screenshot({ path: `${output}/${name}.png`, fullPage: true }); }
async function login(email) {
  await page.goto(`${baseURL}/login`, { waitUntil: 'networkidle' });
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill('HelpGrid123!');
  await page.getByRole('button', { name: /^Sign in/ }).click();
  await page.waitForURL('**/app');
  await page.getByText('Good morning,', { exact: false }).waitFor();
}

try {
  await page.goto(baseURL, { waitUntil: 'networkidle' });
  if (!(await page.title()).includes('HelpGrid')) throw new Error('Landing title missing');
  await page.getByRole('heading', { name: /A little help/ }).waitFor();
  await screenshot('01-landing');

  await login('asha@helpgrid.demo');
  await screenshot('02-dashboard');
  await page.getByRole('link', { name: 'Discover help' }).first().click();
  await page.waitForURL('**/app/requests');
  await page.getByText('A little help goes a long way.').waitFor();
  await screenshot('03-discover');

  const unique = Date.now();
  await page.getByRole('button', { name: 'Ask for help' }).first().click();
  await page.getByLabel(/What do you need help with/).fill(`Browser QA plumbing ${unique}`);
  await page.getByLabel(/Tell your neighbours/).fill('A browser QA request for a leaking tap that needs a plumbing skill check.');
  await page.getByRole('button', { name: /Suggest details/ }).click();
  await page.getByText(/suggestion ready/).waitFor();
  await page.getByRole('button', { name: /Post request/ }).click();
  await page.getByText(/Request published/).first().waitFor({ state: 'visible' }).catch(() => {});
  await page.waitForTimeout(500);
  await screenshot('04-request-created');

  await page.getByRole('link', { name: 'Resources' }).first().click();
  await page.waitForURL('**/app/resources');
  await page.getByText('Useful things, closer to home.').waitFor();
  await screenshot('05-resources');

  await page.getByRole('link', { name: 'Your profile' }).first().click().catch(async () => { await page.goto(`${baseURL}/app/profile`); });
  await page.waitForURL('**/app/profile');
  await page.getByText(/Your (individual community|shared locality)/).waitFor();
  await screenshot('06-profile');

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mobilePage = await mobile.newPage();
  mobilePage.on('pageerror', (error) => errors.push(`mobile pageerror: ${error.message}`));
  await mobilePage.goto(`${baseURL}/login`, { waitUntil: 'networkidle' });
  await mobilePage.getByLabel('Email address').fill('meera@helpgrid.demo');
  await mobilePage.getByLabel('Password').fill('HelpGrid123!');
  await mobilePage.getByRole('button', { name: /^Sign in/ }).click();
  await mobilePage.waitForURL('**/app');
  await mobilePage.screenshot({ path: `${output}/07-mobile-dashboard.png`, fullPage: true });
  const overflow = await mobilePage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  if (overflow) errors.push('mobile horizontal overflow detected');
  await mobile.close();

  console.log(JSON.stringify({ ok: errors.length === 0, errors, screenshots: output }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ ok: false, failure: error.message, errors, screenshots: output }, null, 2));
  await screenshot('failure');
  process.exitCode = 1;
} finally {
  await browser.close();
}
