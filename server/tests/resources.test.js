import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import express from 'express';
import { createStore } from '../src/store.js';
import { seedStore } from '../src/seed.js';
import { issueSession } from '../src/middleware/auth.js';
import { errorHandler, notFound } from '../src/middleware/error.js';
import resourceRoutes from '../src/routes/resources.js';
import userRoutes from '../src/routes/users.js';
import { idOf, sameId } from '../src/utils/http.js';

test('Simplified resource sharing: Available, Interested, Withdrawn, residential sharing, and edit/delete lock', async () => {
  const store = createStore('preview');
  await seedStore(store);
  const users = await store.all('users');
  const asha = users.find((u) => u.email === 'asha@helpgrid.demo');
  const arjun = users.find((u) => u.email === 'arjun@helpgrid.demo');
  const neighbour2 = await store.insert('users', {
    name: 'Neighbour Two',
    email: 'neighbour2@example.com',
    passwordHash: 'hash',
    role: 'member',
    areaLabel: asha.areaLabel,
    communityId: asha.communityId,
    contributions: { skilled: { enabled: false, skills: [] }, general: true },
    accountStatus: 'active',
  });
  await store.insert('privateLocations', {
    userId: neighbour2._id,
    latitude: 12.972,
    longitude: 77.642,
    precision: 'locality_center',
    updatedAt: new Date(),
  });
  const ashaLoc = await store.findOne('privateLocations', { userId: asha._id });
  await store.update('privateLocations', ashaLoc._id, { precision: 'gps', latitude: 12.9719, longitude: 77.6412 });

  const app = express();
  app.use(express.json());
  app.locals.store = store;
  app.use('/api/resources', resourceRoutes);
  app.use('/api/users', userRoutes);
  app.use(notFound);
  app.use(errorHandler);
  const server = http.createServer(app);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const apiBase = `http://127.0.0.1:${server.address().port}/api`;
  const base = `${apiBase}/resources`;
  const tokenFor = (user) => issueSession({ req: {}, cookie() {} }, user);
  const apiCall = async (user, urlPath = '', options = {}) => {
    const res = await fetch(`${apiBase}${urlPath}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenFor(user)}`, ...(options.headers || {}) },
    });
    return { status: res.status, body: await res.json() };
  };
  const call = (user, path = '', options = {}) => apiCall(user, `/resources${path}`, options);

  try {
    // 1. Landmark offer visible immediately to community members and editable when Available
    const landmarkCreate = await call(asha, '', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Camping tent',
        description: 'Borrow-only for weekend trips. Please dry and fold before returning within 3 days.',
        images: ['/api/uploads/resources/tent.png'],
        handoverPreference: 'community_landmark',
        landmarkName: 'Indiranagar Metro Gate B',
        landmarkTiming: 'Sat 9-11 AM',
        landmarkInstructions: 'Wait near ticket counter',
      }),
    });
    assert.equal(landmarkCreate.status, 201);
    const tentId = landmarkCreate.body.resource.id;
    assert.equal(landmarkCreate.body.resource.status, 'available');

    const editWhileAvailable = await call(asha, `/${tentId}`, {
      method: 'PATCH',
      body: JSON.stringify({ landmarkTiming: 'Sat 10 AM - 12 PM' }),
    });
    assert.equal(editWhileAvailable.status, 200);
    assert.equal(editWhileAvailable.body.resource.landmarkTiming, 'Sat 10 AM - 12 PM');

    const arjunSections = await call(arjun);
    const tentInCircle = arjunSections.body.circle.find((r) => r.id === tentId);
    assert.ok(tentInCircle);
    assert.equal(tentInCircle.landmarkName, 'Indiranagar Metro Gate B');
    assert.equal(tentInCircle.landmarkTiming, 'Sat 10 AM - 12 PM');

    // 2. Residential pickup offer hides address and supports atomic reservation
    const resCreate = await call(asha, '', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Pressure washer',
        description: 'Borrow for 1 day only; clean nozzle after use.',
        handoverPreference: 'residential_pickup',
      }),
    });
    assert.equal(resCreate.status, 201);
    const washerId = resCreate.body.resource.id;
    assert.equal(resCreate.body.resource.pickupNotice, 'Pickup location will be shared by the owner after you express interest.');
    assert.equal('latitude' in resCreate.body.resource, false);

    // Simultaneous interest: only ONE succeeds
    const [r1, r2] = await Promise.all([
      call(arjun, `/${washerId}/interest`, { method: 'POST', body: JSON.stringify({ message: 'Can pick up at 5 PM' }) }),
      call(neighbour2, `/${washerId}/interest`, { method: 'POST', body: JSON.stringify({ message: 'Me too!' }) }),
    ]);
    assert.deepEqual([r1.status, r2.status].sort(), [201, 409]);
    const winner = r1.status === 201 ? arjun : neighbour2;
    const loser = r1.status === 201 ? neighbour2 : arjun;
    const winnerInterestId = (r1.status === 201 ? r1 : r2).body.interest.id;

    // Immediately removed from circle for other members
    const loserList = await call(loser);
    assert.equal(loserList.body.circle.some((r) => r.id === washerId), false);
    assert.equal((await call(loser, `/${washerId}`)).status, 404);

    // Owner cannot edit or delete while someone is Interested
    assert.equal((await call(asha, `/${washerId}`, { method: 'PATCH', body: JSON.stringify({ title: 'Edited' }) })).status, 409);
    assert.equal((await call(asha, `/${washerId}`, { method: 'DELETE' })).status, 409);

    // Obsolete handover status & resource message routes are completely removed (404)
    assert.equal((await call(asha, `/${washerId}/interests/${winnerInterestId}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'borrowed' }) })).status, 404);
    assert.equal((await call(winner, `/${washerId}/interests/${winnerInterestId}/messages`)).status, 404);

    // Owner receives notification with Share My Location action
    const ownerNotes = (await store.all('notifications')).filter(
      (n) => sameId(n.recipientId, asha._id) && sameId(n.resourceId, washerId) && n.actionType === 'share_location',
    );
    assert.equal(ownerNotes.length, 1);

    // Winner cannot view location before owner confirms sharing
    assert.equal((await call(winner, `/${washerId}/private-location`)).status, 403);

    // Sharing fails cleanly when privateResidentialLocation is not set yet (even if community location exists)
    const missingShare = await call(asha, `/${washerId}/interests/${winnerInterestId}/location-consent`, {
      method: 'POST',
      body: JSON.stringify({ confirm: true }),
    });
    assert.equal(missingShare.status, 409);
    assert.match(missingShare.body.error, /Your exact residential pickup location has not been added yet/);
    assert.equal(missingShare.body.details?.code, 'RESIDENTIAL_LOCATION_MISSING');

    // Capture Asha's Known Community Location before adding/editing/deleting Private Residential Location
    const originalCommunityId = idOf(asha.communityId);
    const originalAreaLabel = asha.areaLabel;
    const originalCommunityLoc = await store.findOne('privateLocations', { userId: asha._id });

    // Save Private Residential Location independently — must NOT alter Known Community Location
    const saveResLoc = await apiCall(asha, '/users/me/residential-location', {
      method: 'PUT',
      body: JSON.stringify({
        address: 'Flat 302, Sunrise Residency, 12th Main, Indiranagar',
        notes: 'Ring bell at Gate B',
        latitude: 12.9719,
        longitude: 77.6412,
      }),
    });
    assert.equal(saveResLoc.status, 200);
    assert.equal(saveResLoc.body.residentialLocation.address, 'Flat 302, Sunrise Residency, 12th Main, Indiranagar');

    const ashaAfterSave = await store.get('users', asha._id);
    const communityLocAfterSave = await store.findOne('privateLocations', { userId: asha._id });
    assert.equal(idOf(ashaAfterSave.communityId), originalCommunityId);
    assert.equal(ashaAfterSave.areaLabel, originalAreaLabel);
    assert.equal(communityLocAfterSave.precision, originalCommunityLoc.precision);

    // Owner explicitly confirms location share -> only winner can see address & notes
    const shareRes = await call(asha, `/${washerId}/interests/${winnerInterestId}/location-consent`, {
      method: 'POST',
      body: JSON.stringify({ confirm: true }),
    });
    assert.equal(shareRes.status, 200);
    const privLoc = await call(winner, `/${washerId}/private-location`);
    assert.equal(privLoc.status, 200);
    assert.equal(privLoc.body.location.address, 'Flat 302, Sunrise Residency, 12th Main, Indiranagar');
    assert.equal(privLoc.body.location.notes, 'Ring bell at Gate B');
    assert.equal(privLoc.body.location.latitude, 12.9719);

    // Public profile never exposes privateResidentialLocation
    const publicAsha = await apiCall(loser, `/users/${idOf(asha)}/profile`);
    assert.equal('address' in publicAsha.body.user, false);
    assert.equal('privateResidentialLocation' in publicAsha.body.user, false);

    // Other user cannot withdraw someone else's interest
    assert.equal((await call(loser, `/${washerId}/withdraw`, { method: 'POST' })).status, 403);

    // Winner withdraws -> revokes location, restores resource to Available in circle, keeps Withdrawn in history
    const withdrawRes = await call(winner, `/${washerId}/withdraw`, { method: 'POST' });
    assert.equal(withdrawRes.status, 200);
    assert.equal(withdrawRes.body.interest.status, 'withdrawn');
    assert.equal(withdrawRes.body.resource.status, 'available');
    assert.equal((await call(winner, `/${washerId}/private-location`)).status, 403);

    const winnerSections = await call(winner);
    assert.ok(winnerSections.body.myRequests.some((entry) => entry.resource.id === washerId && entry.interest.status === 'withdrawn'));

    // Released resource is visible again in circle; second user can express interest without inheriting prior location access
    const loserAfter = await call(loser);
    assert.ok(loserAfter.body.circle.some((r) => r.id === washerId));
    const loserInterest = await call(loser, `/${washerId}/interest`, { method: 'POST', body: JSON.stringify({ message: 'Still available?' }) });
    assert.equal(loserInterest.status, 201);
    const loserInterestId = loserInterest.body.interest.id;
    assert.equal((await call(loser, `/${washerId}/private-location`)).status, 403);

    // Owner shares residential location with second interested user (loser) -> loser can view it
    assert.equal((await call(asha, `/${washerId}/interests/${loserInterestId}/location-consent`, {
      method: 'POST',
      body: JSON.stringify({ confirm: true }),
    })).status, 200);
    assert.equal((await call(loser, `/${washerId}/private-location`)).status, 200);

    // Only the current interested user can confirm receipt
    assert.equal((await call(winner, `/${washerId}/confirm-received`, { method: 'POST' })).status, 403);
    assert.equal((await call(asha, `/${washerId}/confirm-received`, { method: 'POST' })).status, 403);

    // Receiver confirms receipt -> completes resource, immediately revokes residential location access, keeps closed from circle
    const confirmRes = await call(loser, `/${washerId}/confirm-received`, { method: 'POST' });
    assert.equal(confirmRes.status, 200);
    assert.equal(confirmRes.body.resource.status, 'completed');
    assert.equal(confirmRes.body.interest.status, 'completed');

    assert.equal((await call(loser, `/${washerId}/private-location`)).status, 403);
    const revokedConsent = await store.findOne('resourceLocationConsents', { interestId: loserInterestId });
    assert.equal(revokedConsent.consentGiven, false);
    assert.ok(revokedConsent.revokedAt);

    // Owner's own saved privateResidentialLocation remains in their profile
    const ownerResLocStillPresent = await apiCall(asha, '/users/me/residential-location');
    assert.equal(ownerResLocStillPresent.status, 200);
    assert.equal(ownerResLocStillPresent.body.residentialLocation.address, 'Flat 302, Sunrise Residency, 12th Main, Indiranagar');

    // Completed resource stays hidden from circle, cannot be reserved or withdrawn, and shows Completed without handover details
    assert.equal((await call(winner)).body.circle.some((r) => r.id === washerId), false);
    assert.equal((await call(winner, `/${washerId}/interest`, { method: 'POST', body: JSON.stringify({ message: 'Too late' }) })).status, 409);
    assert.equal((await call(loser, `/${washerId}/withdraw`, { method: 'POST' })).status, 403);

    const loserSections = await call(loser);
    const completedEntry = loserSections.body.myRequests.find((entry) => entry.resource.id === washerId && entry.interest.status === 'completed');
    assert.ok(completedEntry);
    assert.equal(completedEntry.canAccessPrivateHandover, false);
    assert.equal(completedEntry.interest.locationShared, false);

    const ownerCompletedNotes = (await store.all('notifications')).filter(
      (n) => sameId(n.recipientId, asha._id) && sameId(n.resourceId, washerId) && n.type === 'resource_completed',
    );
    assert.equal(ownerCompletedNotes.length, 1);

    // Owner can remove an Available resource when nobody is interested
    assert.equal((await call(asha, `/${tentId}`, { method: 'DELETE' })).status, 200);
    assert.equal((await call(arjun)).body.circle.some((r) => r.id === tentId), false);

    // Deleting Private Residential Location revokes active resource consents and preserves Known Community Location
    const delResLoc = await apiCall(asha, '/users/me/residential-location', { method: 'DELETE' });
    assert.equal(delResLoc.status, 200);
    const ashaAfterDel = await store.get('users', asha._id);
    assert.equal(idOf(ashaAfterDel.communityId), originalCommunityId);
    assert.equal(ashaAfterDel.areaLabel, originalAreaLabel);
  } finally {
    server.close();
  }
});
