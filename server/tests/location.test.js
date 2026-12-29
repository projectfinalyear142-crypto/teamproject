import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { createStore } from '../src/store.js';
import { seedStore } from '../src/seed.js';
import { clearLocationCache, communityBoundaryContains, findOrCreateIndividualCommunity, findOrCreateLocalityCommunity, resolveLocality, searchLocalities } from '../src/services/location.js';
import { contributionsMatch, listRequestViews, locationMatchesRequest } from '../src/services/domain.js';
import { cleanSkillTags, skillsMatch } from '../src/utils/skills.js';

test('City-only locality searches are rejected with a specific-locality instruction', async () => {
  await assert.rejects(() => searchLocalities('Bangalore'), /Enter the specific locality, neighbourhood, or village/);
  await assert.rejects(() => searchLocalities('Hyderabad'), /not just your city name/);
  await assert.rejects(() => searchLocalities('Bengaluru, Karnataka'), /not just your city name/);
});

test('Recognised localities reuse one bounded shared community', async () => {
  const store = createStore('preview');
  const candidate = await resolveLocality('demo-indiranagar|bangalore|india', 'Indiranagar');
  const first = await findOrCreateLocalityCommunity(store, candidate);
  const second = await findOrCreateLocalityCommunity(store, candidate);
  assert.equal(first.created, true);
  assert.equal(second.created, false);
  assert.equal(String(first.community._id), String(second.community._id));
  assert.equal(first.community.communityType, 'locality');
  assert.equal(first.community.boundary.type, 'Polygon');
  assert.equal(communityBoundaryContains(first.community, candidate.center), true);
  assert.equal(communityBoundaryContains(first.community, { latitude: 13.2, longitude: 78.2 }), false);
});

test('Shared locality requests require membership, while GPS requests require nearby GPS coordinates', async () => {
  const store = createStore('preview');
  await seedStore(store);
  const users = await store.all('users');
  const asha = users.find((user) => user.email === 'asha@helpgrid.demo');
  const arjun = users.find((user) => user.email === 'arjun@helpgrid.demo');
  const kabir = users.find((user) => user.email === 'kabir@helpgrid.demo');
  const farah = users.find((user) => user.email === 'farah@helpgrid.demo');
  assert.equal(asha.communityId, arjun.communityId);
  assert.equal((await store.get('communities', asha.communityId)).communityType, 'locality');
  const tap = (await store.all('requests')).find((request) => request.title === 'Leaking kitchen tap');
  assert.equal(await locationMatchesRequest(store, tap, arjun), true);
  assert.equal(await locationMatchesRequest(store, tap, kabir), false);

  const center = { latitude: 13.0101, longitude: 77.6401 };
  let gpsHelper = await store.insert('users', {
    name: 'GPS Helper', email: 'gps-helper@example.com', passwordHash: 'not-used', role: 'member', areaLabel: 'Outer demo neighbourhood',
    contributions: { skilled: { enabled: true, skills: ['mechanic'] }, general: false }, accountStatus: 'active',
  });
  const individual = await findOrCreateIndividualCommunity(store, gpsHelper._id, center, 'Outer demo neighbourhood');
  gpsHelper = await store.update('users', gpsHelper._id, { communityId: individual.community._id });
  await store.insert('privateLocations', { userId: gpsHelper._id, ...center, precision: 'gps', updatedAt: new Date() });
  const bicycle = (await store.all('requests')).find((request) => request.title === 'Bicycle puncture repair');
  assert.equal(await locationMatchesRequest(store, bicycle, gpsHelper), true);
  assert.equal(contributionsMatch(gpsHelper, bicycle), true);
  const visible = await listRequestViews(store, gpsHelper, { scope: 'discover' });
  assert.ok(visible.some((request) => request.id === String(bicycle._id)));
  assert.equal('latitude' in visible[0], false);
  assert.equal(await locationMatchesRequest(store, bicycle, farah), true); // requester can access separately; location is also valid
  const moved = await findOrCreateIndividualCommunity(store, gpsHelper._id, { latitude: 13.0102, longitude: 77.6402 }, 'Outer demo neighbourhood');
  assert.equal(String(moved.community._id), String(individual.community._id));
});

test('Nominatim-compatible search and place verification return bounded localities', async () => {
  const place = {
    place_id: 987654, lat: '12.9719', lon: '77.6412', display_name: 'Test Suburb, Test City',
    addresstype: 'suburb', type: 'suburb', name: 'Test Suburb',
    address: { suburb: 'Test Suburb', city: 'Test City', country: 'India' },
    geojson: { type: 'Polygon', coordinates: [[[77.63, 12.96], [77.65, 12.96], [77.65, 12.98], [77.63, 12.98], [77.63, 12.96]]] },
  };
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(req.url.startsWith('/lookup') ? [place] : [place]));
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const previous = process.env.GEOCODING_BASE_URL;
  process.env.GEOCODING_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  try {
    const results = await searchLocalities('Test suburb');
    assert.equal(results.length, 1);
    assert.equal(results[0].localityName, 'Test Suburb');
    assert.equal(results[0].boundary.type, 'Polygon');
    const resolved = await resolveLocality('987654', 'Test suburb');
    assert.equal(resolved.localityKey, results[0].localityKey);
  } finally {
    if (previous === undefined) delete process.env.GEOCODING_BASE_URL; else process.env.GEOCODING_BASE_URL = previous;
    server.close();
  }
});

test('Free-text skill tags match common forms without predefined options', () => {
  assert.equal(skillsMatch('Plumbing', 'plumber'), true);
  assert.equal(skillsMatch('Teaching', 'Tutor'), true);
  assert.equal(skillsMatch('Node JS', 'node.js'), true);
  assert.equal(skillsMatch('Graphic design', 'Plumbing'), false);
  assert.deepEqual(cleanSkillTags([' Plumbing ', 'Plumbing', 'node.js', '']), ['Plumbing', 'node.js']);
});

test('Recognizes administrative boundaries, residential areas, towns, and multi-part queries', async () => {
  clearLocationCache();
  const boundarySuburb = {
    place_id: 101, osm_type: 'relation', osm_id: 19883335, category: 'boundary', type: 'administrative', addresstype: 'administrative',
    lat: '12.978', lon: '77.640', display_name: 'Indiranagar, Bengaluru, Karnataka, India', name: 'Indiranagar',
    address: { suburb: 'Indiranagar', city: 'Bengaluru', state: 'Karnataka', country: 'India' },
    boundingbox: ['12.968', '12.993', '77.630', '77.656'],
  };
  const townPlace = {
    place_id: 102, osm_type: 'node', osm_id: 245641560, category: 'place', type: 'town', addresstype: 'town',
    lat: '17.671', lon: '82.612', display_name: 'Narsipatnam, Anakapalli District, Andhra Pradesh, India', name: 'Narsipatnam',
    address: { town: 'Narsipatnam', state_district: 'Anakapalli District', state: 'Andhra Pradesh', country: 'India' },
    boundingbox: ['17.631', '17.711', '82.572', '82.652'],
  };
  const cityOnly = {
    place_id: 103, osm_type: 'relation', osm_id: 7868535, category: 'boundary', type: 'administrative', addresstype: 'city',
    lat: '17.385', lon: '78.486', display_name: 'Hyderabad, Telangana, India', name: 'Hyderabad',
    address: { city: 'Hyderabad', state: 'Telangana', country: 'India' },
    boundingbox: ['17.20', '17.55', '78.25', '78.65'],
  };
  const server = http.createServer((req, res) => {
    const q = new URL(req.url, 'http://127.0.0.1').searchParams.get('q') || '';
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (q.includes('Indiranagar')) return res.end(JSON.stringify([boundarySuburb]));
    if (q === 'Narsipatnam, Andhra Pradesh') return res.end(JSON.stringify([townPlace]));
    if (q === 'Sample Area, TestCity, TestState') return res.end(JSON.stringify([]));
    if (q === 'Sample Area, TestCity') return res.end(JSON.stringify([boundarySuburb]));
    if (q.includes('OnlyCity')) return res.end(JSON.stringify([cityOnly]));
    return res.end(JSON.stringify([]));
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const previous = process.env.GEOCODING_BASE_URL;
  process.env.GEOCODING_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  try {
    const adminResults = await searchLocalities('Indiranagar, Bengaluru, Karnataka');
    assert.equal(adminResults.length, 1);
    assert.equal(adminResults[0].localityName, 'Indiranagar');
    const townResults = await searchLocalities('Narsipatnam, Andhra Pradesh');
    assert.equal(townResults.length, 1);
    assert.equal(townResults[0].localityName, 'Narsipatnam');
    assert.equal(townResults[0].city, 'Anakapalli District');
    const simplifiedFallback = await searchLocalities('Sample Area, TestCity, TestState');
    assert.equal(simplifiedFallback.length, 1);
    await assert.rejects(() => searchLocalities('OnlyCity, Telangana'), /not just your city name/);
  } finally {
    clearLocationCache();
    if (previous === undefined) delete process.env.GEOCODING_BASE_URL; else process.env.GEOCODING_BASE_URL = previous;
    server.close();
  }
});

test('Geocoding errors (missing/invalid API key, rate limit, unavailable) return meaningful messages', async () => {
  clearLocationCache();
  const prevBase = process.env.GEOCODING_BASE_URL;
  const prevReqKey = process.env.GEOCODING_REQUIRE_API_KEY;
  const prevKey = process.env.GEOCODING_API_KEY;

  process.env.GEOCODING_REQUIRE_API_KEY = 'true';
  delete process.env.GEOCODING_API_KEY;
  await assert.rejects(() => searchLocalities('Madhapur, Hyderabad, Telangana'), /Geocoding API key is missing/);

  delete process.env.GEOCODING_REQUIRE_API_KEY;
  let statusToReturn = 401;
  const server = http.createServer((req, res) => {
    res.writeHead(statusToReturn, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Unauthorized' }));
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  process.env.GEOCODING_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  try {
    await assert.rejects(() => searchLocalities('Madhapur, Hyderabad, Telangana'), /API key is missing, invalid, or access was denied/);
    clearLocationCache();
    statusToReturn = 429;
    await assert.rejects(() => searchLocalities('Gachibowli, Hyderabad, Telangana'), /rate-limited/);
    clearLocationCache();
    statusToReturn = 503;
    await assert.rejects(() => searchLocalities('BTM Layout, Bengaluru, Karnataka'), /temporarily unavailable/);
  } finally {
    clearLocationCache();
    if (prevBase === undefined) delete process.env.GEOCODING_BASE_URL; else process.env.GEOCODING_BASE_URL = prevBase;
    if (prevReqKey === undefined) delete process.env.GEOCODING_REQUIRE_API_KEY; else process.env.GEOCODING_REQUIRE_API_KEY = prevReqKey;
    if (prevKey === undefined) delete process.env.GEOCODING_API_KEY; else process.env.GEOCODING_API_KEY = prevKey;
    server.close();
  }
});
