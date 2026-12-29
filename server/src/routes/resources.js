import { Router } from 'express';
import { RESOURCE_CATEGORIES } from '../constants.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler, HttpError, idOf, parseBody, requireConfirmation, sameId } from '../utils/http.js';
import {
  interestSchema, resourceLocationConsentSchema, resourcePatchSchema, resourceSchema,
} from '../validators.js';
import {
  communityForUser, isResourceAvailableInCircle, listResourceSections, locationMatchesCommunity,
  notify, residentialLocationForUser, resourceConsentIsValid, resourceView,
} from '../services/domain.js';
import { publicResourceInterest } from '../utils/serializers.js';

const router = Router();
router.use(requireAuth);

async function getResourceOrThrow(store, id) {
  const resource = await store.get('resources', id);
  if (!resource) throw new HttpError(404, 'Resource not found.');
  return resource;
}

async function revokeConsentForInterest(store, resource, interest, actorId) {
  if (!interest) return null;
  const consent = await store.findOne('resourceLocationConsents', { interestId: interest._id });
  if (!consent || consent.revokedAt || !consent.consentGiven) return consent;
  const updated = await store.update('resourceLocationConsents', consent._id, {
    revokedAt: new Date(),
    consentGiven: false,
  });
  await store.insert('locationAccessAudits', {
    resourceId: resource._id,
    interestId: interest._id,
    requesterId: resource.ownerId,
    helperId: interest.interestedUserId,
    actorId,
    action: 'revoked',
  });
  return updated;
}

async function resourceDetailsPayload(store, resource, viewer) {
  const view = await resourceView(store, resource, viewer);
  if (!view) throw new HttpError(404, 'Resource not found or not visible to you.');

  const isOwner = sameId(resource.ownerId, viewer._id);
  const [allInterests, allConsents, allUsers, ownerResidentialLocation] = await Promise.all([
    store.all('resourceInterests'),
    store.all('resourceLocationConsents'),
    store.all('users'),
    isOwner ? residentialLocationForUser(store, resource.ownerId) : null,
  ]);
  const userMap = new Map(allUsers.map((u) => [idOf(u), u]));
  const consentByInterest = new Map(allConsents.map((c) => [idOf(c.interestId), c]));
  const resourceInterests = allInterests
    .filter((i) => sameId(i.resourceId, resource._id))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const formatInterest = (interest) => {
    const consent = consentByInterest.get(idOf(interest._id));
    return publicResourceInterest(interest, {
      interestedUser: userMap.get(idOf(interest.interestedUserId)),
      locationShared: resourceConsentIsValid(consent, resource, interest),
      locationConsent: consent,
    });
  };

  const activeRaw = resource.currentInterestId
    ? resourceInterests.find((i) => sameId(i._id, resource.currentInterestId))
    : null;
  const activeInterest = activeRaw && (isOwner || viewer.role === 'admin' || sameId(activeRaw.interestedUserId, viewer._id))
    ? formatInterest(activeRaw)
    : null;

  const myInterests = resourceInterests
    .filter((i) => sameId(i.interestedUserId, viewer._id))
    .map(formatInterest);

  const isCurrentInterestedUser = Boolean(
    activeRaw && sameId(activeRaw.interestedUserId, viewer._id) && activeRaw.status === 'interested',
  );
  const canWithdraw = isCurrentInterestedUser;
  const canConfirmReceived = isCurrentInterestedUser;
  const canExpressInterest = Boolean(!isOwner && isResourceAvailableInCircle(resource));
  const myActiveOrLatest = myInterests.find((i) => i.status === 'interested') || myInterests[0] || null;

  return {
    resource: view,
    isOwner,
    isCurrentInterestedUser,
    canExpressInterest,
    canWithdraw,
    canConfirmReceived,
    canEditOrRemove: Boolean(isOwner && isResourceAvailableInCircle(resource)),
    ownerHasResidentialLocation: isOwner ? Boolean(ownerResidentialLocation) : undefined,
    activeInterest,
    myInterest: myActiveOrLatest,
    myInterests,
    interests: isOwner || viewer.role === 'admin' ? resourceInterests.map(formatInterest) : [],
  };
}

router.post('/', asyncHandler(async (req, res) => {
  const input = parseBody(resourceSchema, req.body);
  const store = req.app.locals.store;
  const community = await communityForUser(store, req.user._id);
  if (!community) throw new HttpError(409, 'Please set your location before sharing a resource.');

  const images = input.images?.length ? input.images : (input.imageUrl ? [input.imageUrl] : []);
  const isLandmark = input.handoverPreference === 'community_landmark';
  const resource = await store.insert('resources', {
    ownerId: req.user._id,
    communityId: community._id,
    title: input.title,
    description: input.description,
    category: input.category || 'Other',
    imageUrl: images[0] || '',
    images,
    handoverPreference: input.handoverPreference,
    landmarkName: isLandmark ? input.landmarkName : '',
    landmarkTiming: isLandmark ? input.landmarkTiming : '',
    landmarkInstructions: isLandmark ? input.landmarkInstructions : '',
    resourceType: 'offer',
    status: 'available',
    currentInterestId: null,
    currentInterestedUserId: null,
  });

  res.status(201).json({ resource: await resourceView(store, resource, req.user) });
}));

router.get('/', asyncHandler(async (req, res) => {
  const sections = await listResourceSections(req.app.locals.store, req.user, {
    search: String(req.query.search || '').slice(0, 120),
    category: RESOURCE_CATEGORIES.includes(req.query.category) ? req.query.category : '',
  });
  res.json({
    resources: sections.circle,
    circle: sections.circle,
    offered: sections.offered,
    myRequests: sections.myRequests,
    count: sections.circle.length,
  });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const resource = await getResourceOrThrow(store, req.params.id);
  res.json(await resourceDetailsPayload(store, resource, req.user));
}));

router.patch('/:id', asyncHandler(async (req, res) => {
  const input = parseBody(resourcePatchSchema, req.body);
  const store = req.app.locals.store;
  const resource = await getResourceOrThrow(store, req.params.id);
  if (!sameId(resource.ownerId, req.user._id)) throw new HttpError(403, 'Only the owner can edit this resource.');
  if (!isResourceAvailableInCircle(resource)) {
    throw new HttpError(409, 'Cannot edit this offer while someone is interested. Wait until their interest is withdrawn.');
  }

  const nextPreference = input.handoverPreference || resource.handoverPreference || 'community_landmark';
  const isLandmark = nextPreference === 'community_landmark';
  const nextLandmarkName = input.landmarkName !== undefined ? input.landmarkName : resource.landmarkName;
  if (isLandmark && !String(nextLandmarkName || '').trim()) {
    throw new HttpError(400, 'Enter a public community landmark or meeting point.');
  }

  const patch = {
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.category !== undefined ? { category: input.category } : {}),
    handoverPreference: nextPreference,
    landmarkName: isLandmark ? nextLandmarkName : '',
    landmarkTiming: isLandmark ? (input.landmarkTiming !== undefined ? input.landmarkTiming : resource.landmarkTiming) : '',
    landmarkInstructions: isLandmark ? (input.landmarkInstructions !== undefined ? input.landmarkInstructions : resource.landmarkInstructions) : '',
  };
  if (input.images !== undefined) {
    patch.images = input.images;
    patch.imageUrl = input.images[0] || '';
  } else if (input.imageUrl !== undefined) {
    patch.imageUrl = input.imageUrl;
    patch.images = input.imageUrl ? [input.imageUrl] : [];
  }

  const updated = await store.update('resources', resource._id, patch);
  res.json(await resourceDetailsPayload(store, updated, req.user));
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const resource = await getResourceOrThrow(store, req.params.id);
  if (!sameId(resource.ownerId, req.user._id)) throw new HttpError(403, 'Only the owner can remove this resource.');
  if (!isResourceAvailableInCircle(resource)) {
    throw new HttpError(409, 'Cannot remove this offer while someone is interested. Wait until their interest is withdrawn.');
  }

  await store.remove('resources', resource._id);
  const notifications = (await store.all('notifications')).filter((n) => sameId(n.resourceId, resource._id));
  await Promise.all(notifications.map((n) => store.remove('notifications', n._id)));
  res.json({ ok: true, id: idOf(resource) });
}));

router.get('/:id/interests', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const resource = await getResourceOrThrow(store, req.params.id);
  if (!sameId(resource.ownerId, req.user._id)) throw new HttpError(403, 'Only the owner can view interest.');
  const payload = await resourceDetailsPayload(store, resource, req.user);
  res.json({ interests: payload.interests });
}));

router.post('/:id/interest', asyncHandler(async (req, res) => {
  const input = parseBody(interestSchema, req.body);
  const store = req.app.locals.store;
  const resource = await getResourceOrThrow(store, req.params.id);

  if (sameId(resource.ownerId, req.user._id)) {
    throw new HttpError(400, 'You cannot express interest in your own resource.');
  }
  if (!(await locationMatchesCommunity(store, resource.communityId, req.user))) {
    throw new HttpError(404, 'Resource not found or not visible in your community.');
  }

  const allInterests = await store.all('resourceInterests');
  const duplicateActive = allInterests.find((i) => (
    sameId(i.resourceId, resource._id)
    && sameId(i.interestedUserId, req.user._id)
    && i.status === 'interested'
  ));
  if (duplicateActive) {
    throw new HttpError(409, 'You have already expressed interest in this resource.');
  }

  const reserved = await store.atomicReserveResource(resource._id, req.user._id);
  if (!reserved) {
    throw new HttpError(409, 'This resource is no longer available — another community member is already interested.');
  }

  let interest;
  try {
    interest = await store.insert('resourceInterests', {
      resourceId: resource._id,
      interestedUserId: req.user._id,
      message: input.message || '',
      status: 'interested',
    });
    await store.update('resources', resource._id, {
      status: 'interested',
      currentInterestId: interest._id,
      currentInterestedUserId: req.user._id,
    });
  } catch (error) {
    await store.update('resources', resource._id, {
      status: 'available',
      currentInterestId: null,
      currentInterestedUserId: null,
    }).catch(() => {});
    throw error;
  }

  const isResidential = (reserved.handoverPreference || 'community_landmark') === 'residential_pickup';
  await notify(store, resource.ownerId, {
    resourceId: resource._id,
    interestId: interest._id,
    actionType: isResidential ? 'share_location' : '',
    type: 'resource_interest',
    title: `${req.user.name} is interested in ${resource.title}`,
    body: isResidential
      ? (input.message ? `Message: "${input.message}" — Share your pickup location if you'd like them to come collect it.` : 'Share your residential pickup location with them when ready.')
      : (input.message || `Interested in picking up at ${reserved.landmarkName}.`),
  });

  const updatedResource = await store.get('resources', resource._id);
  res.status(201).json({
    interest: publicResourceInterest(interest, { interestedUser: req.user, locationShared: false }),
    ...(await resourceDetailsPayload(store, updatedResource, req.user)),
  });
}));

router.post('/:id/withdraw', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const resource = await getResourceOrThrow(store, req.params.id);

  if (!resource.currentInterestedUserId || !sameId(resource.currentInterestedUserId, req.user._id) || !resource.currentInterestId) {
    throw new HttpError(403, 'Only the current interested user can withdraw interest.');
  }

  const interest = await store.get('resourceInterests', resource.currentInterestId);
  if (!interest || !sameId(interest.interestedUserId, req.user._id) || interest.status !== 'interested') {
    throw new HttpError(404, 'Active interest record not found.');
  }

  await revokeConsentForInterest(store, resource, interest, req.user._id);
  const withdrawnInterest = await store.update('resourceInterests', interest._id, {
    status: 'withdrawn',
    withdrawnAt: new Date(),
  });

  const releasedResource = await store.update('resources', resource._id, {
    status: 'available',
    currentInterestId: null,
    currentInterestedUserId: null,
  });

  await notify(store, resource.ownerId, {
    resourceId: resource._id,
    interestId: interest._id,
    type: 'resource_withdrawn',
    title: `${req.user.name} is no longer interested in ${resource.title}`,
    body: 'Your resource offer is Available in the community circle again.',
  });

  res.json({
    ok: true,
    interest: publicResourceInterest(withdrawnInterest, { interestedUser: req.user, locationShared: false }),
    resource: await resourceView(store, releasedResource, req.user),
  });
}));

router.post('/:id/confirm-received', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const resource = await getResourceOrThrow(store, req.params.id);

  if (resource.status !== 'interested' || !resource.currentInterestedUserId || !sameId(resource.currentInterestedUserId, req.user._id) || !resource.currentInterestId) {
    throw new HttpError(403, 'Only the current interested user can confirm receipt of this resource.');
  }

  const interest = await store.get('resourceInterests', resource.currentInterestId);
  if (!interest || !sameId(interest.interestedUserId, req.user._id) || interest.status !== 'interested') {
    throw new HttpError(404, 'Active interest record not found.');
  }

  await revokeConsentForInterest(store, resource, interest, req.user._id);
  const completedAt = new Date();
  const completedInterest = await store.update('resourceInterests', interest._id, {
    status: 'completed',
    completedAt,
  });

  const completedResource = await store.update('resources', resource._id, {
    status: 'completed',
    completedAt,
    currentInterestId: null,
    currentInterestedUserId: null,
  });

  await notify(store, resource.ownerId, {
    resourceId: resource._id,
    interestId: interest._id,
    type: 'resource_completed',
    title: `${req.user.name} confirmed receiving ${resource.title}`,
    body: 'The handover is complete and any shared residential pickup location access has been removed.',
  });

  res.json({
    ok: true,
    interest: publicResourceInterest(completedInterest, { interestedUser: req.user, locationShared: false }),
    ...(await resourceDetailsPayload(store, completedResource, req.user)),
  });
}));

router.post('/:id/interests/:interestId/location-consent', asyncHandler(async (req, res) => {
  const input = parseBody(resourceLocationConsentSchema, req.body);
  requireConfirmation(input.confirm);
  const store = req.app.locals.store;
  const resource = await getResourceOrThrow(store, req.params.id);

  if (!sameId(resource.ownerId, req.user._id)) {
    throw new HttpError(403, 'Only the resource owner can share pickup location.');
  }
  if ((resource.handoverPreference || 'community_landmark') !== 'residential_pickup') {
    throw new HttpError(400, 'Location sharing applies only to residential pickup offers.');
  }

  const interest = await store.get('resourceInterests', req.params.interestId);
  if (!interest || !sameId(interest.resourceId, resource._id)) {
    throw new HttpError(404, 'Interest record not found.');
  }
  if (interest.status !== 'interested' || !sameId(resource.currentInterestId, interest._id)) {
    throw new HttpError(409, 'Pickup location can only be shared with the active interested user.');
  }

  const ownerResidentialLocation = await residentialLocationForUser(store, resource.ownerId);
  if (!ownerResidentialLocation || (!ownerResidentialLocation.address && !Number.isFinite(ownerResidentialLocation.latitude))) {
    throw new HttpError(
      409,
      'Your exact residential pickup location has not been added yet. Please add your private residential location in your profile before sharing it with the interested user. Your community location will remain unchanged.',
      { code: 'RESIDENTIAL_LOCATION_MISSING' },
    );
  }

  const now = new Date();
  const expiresAt = input.expiresAt || new Date(now.getTime() + 48 * 60 * 60 * 1000);
  if (expiresAt <= now || expiresAt > new Date(now.getTime() + 72 * 60 * 60 * 1000)) {
    throw new HttpError(400, 'Location consent expiry must be within 72 hours.');
  }

  const existing = await store.findOne('resourceLocationConsents', { interestId: interest._id });
  const values = {
    resourceId: resource._id,
    interestId: interest._id,
    ownerId: resource.ownerId,
    interestedUserId: interest.interestedUserId,
    consentGiven: true,
    sharedAt: now,
    expiresAt,
    revokedAt: null,
  };
  const consent = existing
    ? await store.update('resourceLocationConsents', existing._id, values)
    : await store.insert('resourceLocationConsents', values);

  await store.insert('locationAccessAudits', {
    resourceId: resource._id,
    interestId: interest._id,
    requesterId: resource.ownerId,
    helperId: interest.interestedUserId,
    actorId: req.user._id,
    action: 'granted',
  });

  await notify(store, interest.interestedUserId, {
    resourceId: resource._id,
    interestId: interest._id,
    type: 'resource_location_shared',
    title: 'Pickup location shared with you',
    body: `${req.user.name} shared the residential pickup location for ${resource.title}.`,
  });

  res.json({
    ok: true,
    consent: {
      interestId: idOf(interest._id),
      consentGiven: true,
      sharedAt: consent.sharedAt,
      expiresAt: consent.expiresAt,
    },
  });
}));

router.post('/:id/interests/:interestId/location-consent/revoke', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const resource = await getResourceOrThrow(store, req.params.id);
  if (!sameId(resource.ownerId, req.user._id)) {
    throw new HttpError(403, 'Only the resource owner can revoke pickup location access.');
  }
  const interest = await store.get('resourceInterests', req.params.interestId);
  if (!interest || !sameId(interest.resourceId, resource._id)) {
    throw new HttpError(404, 'Interest record not found.');
  }
  await revokeConsentForInterest(store, resource, interest, req.user._id);
  res.json({ ok: true });
}));

router.get('/:id/private-location', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const resource = await getResourceOrThrow(store, req.params.id);

  if (!resource.currentInterestedUserId || !sameId(resource.currentInterestedUserId, req.user._id) || !resource.currentInterestId) {
    throw new HttpError(403, 'Only the current interested user can access the pickup location.');
  }
  const interest = await store.get('resourceInterests', resource.currentInterestId);
  const consent = interest ? await store.findOne('resourceLocationConsents', { interestId: interest._id }) : null;
  if (!resourceConsentIsValid(consent, resource, interest)) {
    throw new HttpError(403, 'Pickup location has not been shared or access has been revoked.');
  }

  const ownerResidentialLocation = await residentialLocationForUser(store, resource.ownerId);
  if (!ownerResidentialLocation || (!ownerResidentialLocation.address && !Number.isFinite(ownerResidentialLocation.latitude))) {
    throw new HttpError(409, 'Residential pickup location is currently unavailable.');
  }

  await store.insert('locationAccessAudits', {
    resourceId: resource._id,
    interestId: interest._id,
    requesterId: resource.ownerId,
    helperId: req.user._id,
    actorId: req.user._id,
    action: 'viewed',
  });

  res.json({
    location: {
      address: ownerResidentialLocation.address || '',
      notes: ownerResidentialLocation.notes || '',
      latitude: Number.isFinite(ownerResidentialLocation.latitude) ? ownerResidentialLocation.latitude : null,
      longitude: Number.isFinite(ownerResidentialLocation.longitude) ? ownerResidentialLocation.longitude : null,
    },
    expiresAt: consent.expiresAt,
  });
}));

export default router;
