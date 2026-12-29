import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

const mongo = await MongoMemoryServer.create();
process.env.MONGODB_URI = mongo.getUri('helpgrid');
process.env.PORT = '5002';
process.env.NODE_ENV = 'development';
process.env.ALLOW_PREVIEW_FALLBACK = 'false';
process.env.SEED_DEMO_DATA = 'true';
process.env.JWT_SECRET = 'mongo-smoke-test-secret-with-enough-length';
const { store } = await import('../src/index.js');
const base = 'http://127.0.0.1:5002/api';

async function call(path, options = {}, jar = new Map()) {
  const response = await fetch(base + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(jar.get('cookie') ? { cookie: jar.get('cookie') } : {}), ...(options.headers || {}) },
  });
  const setCookie = response.headers.get('set-cookie');
  if (setCookie) jar.set('cookie', setCookie.split(';')[0]);
  const body = await response.json();
  return { status: response.status, body, jar };
}
function expectStatus(result, expected, label) {
  if (result.status !== expected) throw new Error(`${label}: expected ${expected}, got ${result.status} (${JSON.stringify(result.body)})`);
}
async function login(email) {
  const result = await call('/auth/login', { method: 'POST', body: JSON.stringify({ email, password: 'HelpGrid123!' }) });
  expectStatus(result, 200, `login ${email}`);
  if (!result.body.sessionToken) throw new Error(`Login ${email} did not return an auth token`);
  const me = await call('/auth/me', { headers: { Authorization: `Bearer ${result.body.sessionToken}` } }, new Map());
  expectStatus(me, 200, `Bearer session ${email}`);
  return result.jar;
}

let exitCode = 0;
try {
  const health = await call('/health');
  expectStatus(health, 200, 'health');
  if (health.body.database !== 'mongodb' || health.body.persistent !== true) throw new Error('MongoDB mode was not selected');
  const asha = await login('asha@helpgrid.demo');
  const arjun = await login('arjun@helpgrid.demo');
  const meera = await login('meera@helpgrid.demo');
  const list = await call('/requests?scope=all', {}, asha);
  expectStatus(list, 200, 'request list');
  if (list.body.count !== 4) throw new Error(`Expected four seeded requests, got ${list.body.count}`);
  const discover = await call('/requests?scope=discover', {}, arjun);
  const tap = discover.body.requests.find((request) => request.title === 'Leaking kitchen tap');
  if (!tap) throw new Error('Seeded tap was not visible to eligible helper');
  if ('latitude' in tap || 'longitude' in tap || 'center' in tap) throw new Error('Public request leaked coordinates');
  expectStatus(await call(`/requests/${tap.id}/accept`, { method: 'POST' }, meera), 403, 'general-only acceptance guard');
  expectStatus(await call(`/requests/${tap.id}/accept`, { method: 'POST' }, arjun), 200, 'accepted helper');
  expectStatus(await call(`/requests/${tap.id}/private-location`, {}, arjun), 403, 'location before consent');
  expectStatus(await call(`/requests/${tap.id}/location-consent`, { method: 'POST', body: JSON.stringify({ consentGiven: true }) }, asha), 200, 'grant consent');
  expectStatus(await call(`/requests/${tap.id}/private-location`, {}, arjun), 200, 'location after consent');
  expectStatus(await call(`/requests/${tap.id}/location-consent/revoke`, { method: 'POST' }, asha), 200, 'revoke consent');
  expectStatus(await call(`/requests/${tap.id}/private-location`, {}, arjun), 403, 'location after revocation');
  expectStatus(await call(`/requests/${tap.id}/reports`, { method: 'POST', body: JSON.stringify({ reason: 'misleading_description', description: 'The details were not accurate on arrival.' }) }, meera), 403, 'non-helper report guard');
  expectStatus(await call(`/requests/${tap.id}/reports`, { method: 'POST', body: JSON.stringify({ reason: 'misleading_description', description: 'The details were not accurate on arrival.' }) }, arjun), 201, 'accepted-helper report');
  expectStatus(await call(`/requests/${tap.id}/cancel`, { method: 'POST' }, arjun), 403, 'non-requester cancellation guard');
  expectStatus(await call(`/requests/${tap.id}/cancel`, { method: 'POST' }, asha), 200, 'requester cancellation');
  expectStatus(await call(`/requests/${tap.id}/private-location`, {}, arjun), 403, 'location after cancellation');

  const registration = await call('/auth/register', { method: 'POST', body: JSON.stringify({ name: 'Mongo Test', email: 'mongo-test@example.com', password: 'Testing123!', latitude: 12.9717, longitude: 77.5947, contributions: { skilled: { enabled: false, skills: [] }, general: false } }) });
  expectStatus(registration, 201, 'Mongo registration');
  const communityId = registration.body.community.id;
  const relogin = await call('/auth/login', { method: 'POST', body: JSON.stringify({ email: 'mongo-test@example.com', password: 'Testing123!' }) });
  expectStatus(relogin, 200, 'new user login');
  if (relogin.body.community.id !== communityId) throw new Error('Login created a different community');
  const localityA = await call('/auth/register', { method: 'POST', body: JSON.stringify({ name: 'Locality A', email: 'locality-a@example.com', password: 'Testing123!', locationMethod: 'locality', localityPlaceId: 'demo-btm layout|bangalore|india', localityQuery: 'BTM Layout, Bangalore', contributions: { skilled: { enabled: false, skills: [] }, general: true } }) });
  const localityB = await call('/auth/register', { method: 'POST', body: JSON.stringify({ name: 'Locality B', email: 'locality-b@example.com', password: 'Testing123!', locationMethod: 'locality', localityPlaceId: 'demo-btm layout|bangalore|india', localityQuery: 'BTM Layout, Bangalore', contributions: { skilled: { enabled: false, skills: [] }, general: true } }) });
  expectStatus(localityA, 201, 'first locality registration');
  expectStatus(localityB, 201, 'second locality registration');
  if (localityA.body.community.id !== localityB.body.community.id || localityA.body.community.communityType !== 'locality') throw new Error('Shared locality was not reused');
  expectStatus(await call('/location/search?q=Bangalore'), 400, 'city-only rejection');
  const admin = await login('admin@helpgrid.demo');
  expectStatus(await call('/admin/moderation-queue', {}, admin), 200, 'admin moderation queue');
  console.log(JSON.stringify({ ok: true, database: store.mode, persistent: store.persistent, seededRequests: list.body.count, communityStable: true, sharedLocalityReused: true, consentAndReportGuards: true }));
} catch (error) {
  console.error(error);
  exitCode = 1;
} finally {
  await mongoose.disconnect();
  await mongo.stop();
  process.exit(exitCode);
}
