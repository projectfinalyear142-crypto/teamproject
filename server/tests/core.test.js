import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import express from 'express';
import { createStore } from '../src/store.js';
import { seedStore } from '../src/seed.js';
import { haversineMeters, withinCommunity } from '../src/utils/geo.js';
import { fallbackClassify, normalizeRequestClassification } from '../src/services/classifier.js';
import { consentIsValid, contributionsMatch, listRequestViews } from '../src/services/domain.js';
import { idOf, sameId } from '../src/utils/http.js';
import { issueSession } from '../src/middleware/auth.js';
import notificationRoutes from '../src/routes/notifications.js';
import requestRoutes from '../src/routes/requests.js';
import userRoutes from '../src/routes/users.js';
import { errorHandler } from '../src/middleware/error.js';

test('Haversine calculates local distances and enforces the 2 km boundary', () => {
  const centre = { latitude: 12.9716, longitude: 77.5946 };
  const nearby = { latitude: 12.9725, longitude: 77.5955 };
  const outside = { latitude: 13.0100, longitude: 77.6400 };
  assert.ok(haversineMeters(centre, nearby) < 200);
  assert.equal(withinCommunity(centre, nearby), true);
  assert.equal(withinCommunity(centre, outside), false);
  assert.ok(haversineMeters(centre, { latitude: 12.9816, longitude: 77.5946 }) > 1000);
  assert.equal(withinCommunity(centre, { latitude: 12.9916, longitude: 77.5946 }), false);
});

test('Fallback classification is controlled and correctable', () => {
  const result = fallbackClassify('Leaking tap', 'The pipe under my sink is leaking water');
  assert.equal(result.category, 'Plumbing');
  assert.deepEqual(result.requiredSkills, ['Plumbing']);
  assert.equal(result.requestType, 'Skilled Assistance');
  const corrected = normalizeRequestClassification({ category: 'Household assistance', requestType: 'General Assistance', requiredSkills: [] }, 'title', 'description', result);
  assert.equal(corrected.category, 'Household assistance');
  assert.equal(corrected.requestType, 'General Assistance');
});

test('Contribution matching never treats general-only help as skilled help', () => {
  const generalOnly = { contributions: { general: true, skilled: { enabled: false, skills: [] } } };
  const skilled = { contributions: { general: false, skilled: { enabled: true, skills: ['Plumbing'] } } };
  const request = { requestType: 'Skilled Assistance', requiredSkills: ['Plumbing'] };
  assert.equal(contributionsMatch(generalOnly, request), false);
  assert.equal(contributionsMatch(skilled, request), true);
  assert.equal(contributionsMatch(generalOnly, { ...request, requestType: 'General Assistance' }), true);
});

test('Consent expires, revokes, and closes with the request', () => {
  const future = new Date(Date.now() + 60000);
  const request = { status: 'accepted', acceptedHelperId: 'helper' };
  const consent = { consentGiven: true, sharedAt: new Date(), helperId: 'helper', expiresAt: future, revokedAt: null };
  assert.equal(consentIsValid(consent, request), true);
  assert.equal(consentIsValid({ ...consent, revokedAt: new Date() }, request), false);
  assert.equal(consentIsValid({ ...consent, expiresAt: new Date(Date.now() - 1) }, request), false);
  assert.equal(consentIsValid(consent, { ...request, status: 'completed' }), false);
  assert.equal(consentIsValid(consent, { ...request, status: 'cancelled' }), false);
});

test('Individual-community visibility, public serialization, and atomic acceptance', async () => {
  const store = createStore('preview');
  await seedStore(store);
  const users = await store.all('users');
  const asha = users.find((user) => user.email === 'asha@helpgrid.demo');
  const arjun = users.find((user) => user.email === 'arjun@helpgrid.demo');
  const meera = users.find((user) => user.email === 'meera@helpgrid.demo');
  const farah = users.find((user) => user.email === 'farah@helpgrid.demo');
  const ashaRequests = await listRequestViews(store, asha, { scope: 'all' });
  const arjunRequests = await listRequestViews(store, arjun, { scope: 'all' });
  const meeraRequests = await listRequestViews(store, meera, { scope: 'all' });
  const farahRequests = await listRequestViews(store, farah, { scope: 'all' });
  assert.equal(ashaRequests.length, 4);
  assert.ok(arjunRequests.some((request) => request.title === 'Leaking kitchen tap'));
  assert.equal(meeraRequests.some((request) => request.title === 'Leaking kitchen tap'), false);
  assert.equal(farahRequests.some((request) => request.title === 'Leaking kitchen tap'), false);
  assert.equal('latitude' in arjunRequests[0], false);
  assert.equal('longitude' in arjunRequests[0], false);
  assert.equal('center' in arjunRequests[0], false);
  const tap = (await store.all('requests')).find((request) => request.title === 'Leaking kitchen tap');
  const first = await store.atomicAccept(tap._id, arjun._id);
  const second = await store.atomicAccept(tap._id, meera._id);
  assert.equal(first.status, 'accepted');
  assert.equal(second, null);
  assert.equal(idOf(first.acceptedHelperId), idOf(arjun._id));
});

test('Users can delete their own notifications but not another user notification', async () => {
  const store = createStore('preview');
  await seedStore(store);
  const users = await store.all('users');
  const asha = users.find((user) => user.email === 'asha@helpgrid.demo');
  const arjun = users.find((user) => user.email === 'arjun@helpgrid.demo');
  const note = await store.insert('notifications', {
    recipientId: asha._id,
    type: 'request_accepted',
    title: 'Test notification',
    body: 'Helper accepted your request',
  });

  const app = express();
  app.locals.store = store;
  app.use('/api/notifications', notificationRoutes);
  app.use(errorHandler);
  const server = http.createServer(app);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/notifications`;

  try {
    const tokenFor = (user) => issueSession({ req: {}, cookie() {} }, user);
    const arjunRes = await fetch(`${base}/${note._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenFor(arjun)}` },
    });
    assert.equal(arjunRes.status, 404);
    assert.ok(await store.get('notifications', note._id));

    const ashaRes = await fetch(`${base}/${note._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenFor(asha)}` },
    });
    assert.equal(ashaRes.status, 200);
    assert.equal(await store.get('notifications', note._id), null);
  } finally {
    server.close();
  }
});

test('Request lifecycle: pending delete, acceptance visibility, cancel reason & notification, reviews, and My Activity', async () => {
  const store = createStore('preview');
  await seedStore(store);
  const users = await store.all('users');
  const asha = users.find((user) => user.email === 'asha@helpgrid.demo');
  const arjun = users.find((user) => user.email === 'arjun@helpgrid.demo');
  const meera = users.find((user) => user.email === 'meera@helpgrid.demo');
  // Create a second general helper in Asha's locality so we can test 3rd-party hiding on acceptance.
  const bystander = await store.insert('users', {
    name: 'Bystander Helper',
    email: 'bystander@example.com',
    passwordHash: 'hash',
    role: 'member',
    areaLabel: asha.areaLabel,
    communityId: asha.communityId,
    contributions: { skilled: { enabled: true, skills: ['Plumbing'] }, general: true },
    accountStatus: 'active',
  });
  await store.insert('privateLocations', { userId: bystander._id, latitude: 12.9719, longitude: 77.6412, precision: 'locality_center', updatedAt: new Date() });

  const app = express();
  app.use(express.json());
  app.locals.store = store;
  app.use('/api/requests', requestRoutes);
  app.use('/api/users', userRoutes);
  app.use(errorHandler);
  const server = http.createServer(app);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const tokenFor = (user) => issueSession({ req: {}, cookie() {} }, user);
  const apiCall = async (user, routePath, options = {}) => {
    const res = await fetch(`${base}${routePath}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenFor(user)}`, ...(options.headers || {}) },
    });
    return { status: res.status, body: await res.json() };
  };

  try {
    // 1. Pending request creation and permanent deletion
    const pendingCreate = await apiCall(asha, '/requests', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Temporary pending tap check',
        description: 'Testing permanent deletion of a pending request before acceptance.',
        category: 'Plumbing',
        requestType: 'General Assistance',
        urgency: 'Normal',
      }),
    });
    assert.equal(pendingCreate.status, 201);
    const pendingId = pendingCreate.body.request.id;

    // Non-requester cannot delete
    const forbiddenDel = await apiCall(bystander, `/requests/${pendingId}`, { method: 'DELETE' });
    assert.equal(forbiddenDel.status, 403);

    // Requester permanently deletes pending request
    const deletedRes = await apiCall(asha, `/requests/${pendingId}`, { method: 'DELETE' });
    assert.equal(deletedRes.status, 200);
    assert.equal(await store.get('requests', pendingId), null);
    const afterDeleteView = await apiCall(bystander, `/requests/${pendingId}`);
    assert.equal(afterDeleteView.status, 404);

    // 2. Acceptance removes request from community feed & blocks self/simultaneous acceptance
    const tap = (await store.all('requests')).find((request) => request.title === 'Leaking kitchen tap');
    const tapId = idOf(tap);
    const selfAccept = await apiCall(asha, `/requests/${tapId}/accept`, { method: 'POST' });
    assert.equal(selfAccept.status, 403);

    // Bystander can see open request before acceptance
    const discoverBefore = await apiCall(bystander, '/requests?scope=discover');
    assert.ok(discoverBefore.body.requests.some((r) => r.id === tapId));

    const [acceptOne, acceptTwo] = await Promise.all([
      apiCall(arjun, `/requests/${tapId}/accept`, { method: 'POST' }),
      apiCall(bystander, `/requests/${tapId}/accept`, { method: 'POST' }),
    ]);
    const statuses = [acceptOne.status, acceptTwo.status].sort();
    assert.deepEqual(statuses, [200, 409]);

    const acceptedByUser = acceptOne.status === 200 ? arjun : bystander;
    const rejectedUser = acceptOne.status === 200 ? bystander : arjun;

    // Bystander can no longer see accepted request in feed or directly
    const discoverAfter = await apiCall(rejectedUser, '/requests?scope=discover');
    assert.equal(discoverAfter.body.requests.some((r) => r.id === tapId), false);
    const directAfter = await apiCall(rejectedUser, `/requests/${tapId}`);
    assert.equal(directAfter.status, 404);

    // Accepted helper moves to In Progress; requester sees accepted helper details
    const inProgRes = await apiCall(acceptedByUser, `/requests/${tapId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'in_progress' }),
    });
    assert.equal(inProgRes.status, 200);
    assert.equal(inProgRes.body.request.status, 'in_progress');
    const requesterView = await apiCall(asha, `/requests/${tapId}`);
    assert.equal(requesterView.body.request.acceptedHelper.id, idOf(acceptedByUser));

    // Cannot permanently delete an in-progress request
    const cannotDelInProg = await apiCall(asha, `/requests/${tapId}`, { method: 'DELETE' });
    assert.equal(cannotDelInProg.status, 409);

    // 3. Requester cancels an in-progress request with reason -> notifies helper & retains record
    const cancelRes = await apiCall(asha, `/requests/${tapId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'cancelled', cancellationReason: 'Plumber arrived earlier' }),
    });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.request.status, 'cancelled');
    assert.equal(cancelRes.body.request.cancellationReason, 'Plumber arrived earlier');
    assert.ok(cancelRes.body.request.cancelledAt);
    assert.ok(await store.get('requests', tapId));

    const helperNotes = (await store.all('notifications')).filter(
      (n) => sameId(n.recipientId, acceptedByUser._id) && n.type === 'request_cancelled',
    );
    assert.ok(helperNotes.some((n) => n.body.includes('no longer need to provide assistance') && n.body.includes('Plumber arrived earlier')));

    // Cancelled requests cannot be reviewed
    const cancelReview = await apiCall(asha, `/requests/${tapId}/reviews`, {
      method: 'POST',
      body: JSON.stringify({ rating: 5, comment: 'Trying on cancelled' }),
    });
    assert.equal(cancelReview.status, 409);

    // 4. Completed request & one-per-request requester-only review + helper profile ratings
    const cleanReq = await apiCall(asha, '/requests', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Shelf assembly help',
        description: 'Need a hand assembling a wooden bookshelf in the living room.',
        category: 'Household assistance',
        requestType: 'General Assistance',
      }),
    });
    const cleanId = cleanReq.body.request.id;
    assert.equal((await apiCall(meera, `/requests/${cleanId}/accept`, { method: 'POST' })).status, 200);
    assert.equal((await apiCall(asha, `/requests/${cleanId}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'completed' }) })).status, 200);

    // Removed from discover feed
    assert.equal((await apiCall(bystander, '/requests?scope=discover')).body.requests.some((r) => r.id === cleanId), false);

    // Helper cannot review
    const helperReview = await apiCall(meera, `/requests/${cleanId}/reviews`, {
      method: 'POST',
      body: JSON.stringify({ rating: 5, comment: 'Self review attempt' }),
    });
    assert.equal(helperReview.status, 403);

    // Requester submits review
    const reqReview = await apiCall(asha, `/requests/${cleanId}/reviews`, {
      method: 'POST',
      body: JSON.stringify({ rating: 4, comment: 'Quick and careful help!' }),
    });
    assert.equal(reqReview.status, 201);

    // Only one review per completed request
    const dupReview = await apiCall(asha, `/requests/${cleanId}/reviews`, {
      method: 'POST',
      body: JSON.stringify({ rating: 5, comment: 'Second review attempt' }),
    });
    assert.equal(dupReview.status, 409);

    // Community member can view helper ratings and reviews without email/coordinates
    const helperProfile = await apiCall(bystander, `/users/${idOf(meera)}/profile`);
    assert.equal(helperProfile.status, 200);
    assert.equal(helperProfile.body.ratingSummary.totalReviews, 2);
    assert.equal(helperProfile.body.ratingSummary.averageRating, 4.5);
    assert.equal(helperProfile.body.reviews.length, 2);
    assert.equal('email' in helperProfile.body.user, false);

    // 5. My Activity history contains posted, accepted, completed, cancelled, and reviews
    const ashaActivity = await apiCall(asha, '/users/me/activity');
    assert.equal(ashaActivity.status, 200);
    assert.ok(ashaActivity.body.requests.some((r) => r.id === tapId && r.status === 'cancelled' && r.userRole === 'requester'));
    assert.ok(ashaActivity.body.requests.some((r) => r.id === cleanId && r.status === 'completed' && r.reviewSubmitted?.rating === 4));
    assert.ok(ashaActivity.body.reviewsSubmitted.some((r) => r.requestId === cleanId));

    const meeraActivity = await apiCall(meera, '/users/me/activity');
    assert.equal(meeraActivity.status, 200);
    assert.ok(meeraActivity.body.requests.some((r) => r.id === cleanId && r.userRole === 'helper' && r.reviewReceived?.rating === 4));
    assert.equal(meeraActivity.body.ratingSummary.averageRating, 4.5);
  } finally {
    server.close();
  }
});
