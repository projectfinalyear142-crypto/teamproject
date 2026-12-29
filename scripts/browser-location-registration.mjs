import { chromium } from 'playwright';

const baseURL = process.env.HELPGRID_URL || 'http://127.0.0.1:5173';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const errors = [];

async function register(email, method) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${baseURL}/register`, { waitUntil: 'networkidle' });
  await page.getByLabel('Your name').fill(email.split('@')[0]);
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel(/Password/).fill('Testing123!');
  if (method === 'locality') {
    await page.getByLabel(/Residential locality/).fill('Indiranagar, Bangalore');
    await page.getByRole('button', { name: /^Search/ }).click();
    await page.getByRole('option').first().waitFor({ timeout: 30000 });
    await page.getByRole('option').first().click();
  } else {
    await page.getByRole('button', { name: /Use a clearly labelled demo GPS location/ }).click();
  }
  await page.getByRole('switch', { name: /Skilled assistance/ }).click();
  if (await page.getByRole('button', { name: 'Plumbing', exact: true }).count()) throw new Error('Predefined skill option is still rendered');
  await page.getByLabel('What skills can you provide?').fill('plumber');
  await page.getByLabel('What skills can you provide?').press('Enter');
  await page.getByRole('button', { name: /Create my neighbourhood/ }).click();
  await page.waitForURL('**/app', { timeout: 40000 });
  const session = await page.evaluate(async () => (await fetch('/api/auth/me')).json());
  await page.close();
  return session;
}

try {
  const cityPage = await browser.newPage();
  await cityPage.goto(`${baseURL}/register`, { waitUntil: 'networkidle' });
  await cityPage.getByLabel(/Residential locality/).fill('Bangalore');
  await cityPage.getByRole('button', { name: /^Search/ }).click();
  await cityPage.locator('.location-message').getByText(/not just your city name/).waitFor();
  await cityPage.close();
  const first = await register(`locality-a-${Date.now()}@example.com`, 'locality');
  const second = await register(`locality-b-${Date.now()}@example.com`, 'locality');
  const gps = await register(`gps-${Date.now()}@example.com`, 'gps');
  if (first.community.id !== second.community.id) throw new Error('Same locality created duplicate communities');
  if (first.community.communityType !== 'locality') throw new Error('Known locality did not create a shared community');
  if (gps.community.communityType !== 'individual' || gps.community.radiusMeters !== 2000) throw new Error('GPS did not create an individual 2 km community');
  console.log(JSON.stringify({ ok: errors.length === 0, errors, cityOnlyRejected: true, sharedLocalityReused: true, gpsIndividual: true }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ ok: false, failure: error.message, errors }, null, 2));
  process.exitCode = 1;
} finally { await browser.close(); }
