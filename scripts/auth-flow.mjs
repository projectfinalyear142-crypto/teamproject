import { chromium } from 'playwright';

const baseURL = process.env.HELPGRID_URL || 'http://127.0.0.1:5173';
const apiURL = `${baseURL}/api`;
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });

async function api(path, options = {}, token = null) {
  const response = await fetch(`${apiURL}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) },
  });
  const body = await response.json();
  return { status: response.status, body };
}
function assert(condition, message) { if (!condition) throw new Error(message); }

try {
  const health = await api('/health');
  assert(health.status === 200 && health.body.status === 'ok', 'API health check failed');
  const mode = health.body.database;
  let registrationChecked = false;
  const email = `auth-flow-${Date.now()}@example.com`;
  const registered = await api('/auth/register', { method: 'POST', body: JSON.stringify({ name: 'Auth Flow', email, password: 'Testing123!', locationMethod: 'gps', latitude: 12.9718, longitude: 77.5948, contributions: { skilled: { enabled: false, skills: [] }, general: false } }) });
  assert(registered.status === 201 && registered.body.sessionToken, 'Registration did not return an auth token');
  const me = await api('/auth/me', {}, registered.body.sessionToken);
  assert(me.status === 200 && me.body.user.email === email, 'Registered user was not retrievable with its token');
  const wrong = await api('/auth/login', { method: 'POST', body: JSON.stringify({ email, password: 'wrong-password' }) });
  assert(wrong.status === 401 && wrong.body.error, 'Wrong password did not return a useful error');
  registrationChecked = true;

  const page = await browser.newPage();
  const bearerRequests = [];
  await page.route('**/api/auth/login', async (route) => {
    const response = await route.fetch();
    const headers = { ...response.headers() };
    delete headers['set-cookie'];
    await route.fulfill({ response, headers });
  });
  page.on('request', (request) => { if (request.url().includes('/api/auth/me')) bearerRequests.push(request.headers().authorization || null); });
  await page.goto(`${baseURL}/login`, { waitUntil: 'networkidle' });
  await page.getByLabel('Email address').fill('asha@helpgrid.demo');
  await page.getByLabel('Password').fill('HelpGrid123!');
  await page.getByRole('button', { name: /^Sign in/ }).click();
  await page.waitForURL('**/app');
  await page.reload({ waitUntil: 'networkidle' });
  assert(page.url().endsWith('/app'), 'Cookie-blocked reload returned to login');
  assert((await page.locator('body').innerText()).includes('Good morning'), 'Dashboard did not render after reload');
  assert(bearerRequests.some(Boolean), 'Bearer token was not used for session restoration');
  assert(await page.evaluate(() => Boolean(window.localStorage.getItem('helpgrid_auth_token'))), 'Auth token was not saved in localStorage');

  const wrongPage = await browser.newPage();
  await wrongPage.goto(`${baseURL}/login`, { waitUntil: 'networkidle' });
  await wrongPage.getByLabel('Email address').fill('asha@helpgrid.demo');
  await wrongPage.getByLabel('Password').fill('definitely-wrong');
  await wrongPage.getByRole('button', { name: /^Sign in/ }).click();
  await wrongPage.locator('.form-error').waitFor();
  assert((await wrongPage.locator('.form-error').textContent()).includes('Email or password is incorrect'), 'Wrong-password error was not visible');
  console.log(JSON.stringify({ ok: true, database: mode, registrationChecked, cookieBlockedReload: true, bearerSessionRestored: true, localStorageSaved: true, visibleErrors: true }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ ok: false, failure: error.message }, null, 2));
  process.exitCode = 1;
} finally { await browser.close(); }
