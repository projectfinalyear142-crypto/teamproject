import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler, HttpError, parseBody, requireConfirmation, sameId } from '../utils/http.js';
import { privateUser, publicCommunity, publicUser } from '../utils/serializers.js';
import { contributionsSchema, locationSchema, residentialLocationSchema } from '../validators.js';
import {
  canViewMemberProfile, communityForUser, listRequestViews, locationForUser, residentialLocationForUser, userReviewsBreakdown,
} from '../services/domain.js';
import { resolveCommunitySelection } from '../services/location.js';
import { cleanSkillTags } from '../utils/skills.js';

const router = Router();
router.use(requireAuth);

router.get('/me', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const [community, location, residentialLocation] = await Promise.all([
    communityForUser(store, req.user._id),
    locationForUser(store, req.user._id),
    residentialLocationForUser(store, req.user._id),
  ]);
  res.json({
    user: privateUser(req.user),
    community: publicCommunity(community),
    locationReady: Boolean(location),
    residentialLocationReady: Boolean(residentialLocation),
  });
}));

router.patch('/me/contributions', asyncHandler(async (req, res) => {
  const input = parseBody(contributionsSchema, req.body);
  const contributions = {
    skilled: { enabled: input.skilled.enabled, skills: cleanSkillTags(input.skilled.skills, 20) },
    general: input.general,
  };
  const user = await req.app.locals.store.update('users', req.user._id, { contributions });
  res.json({ user: privateUser(user) });
}));

router.get('/me/community', asyncHandler(async (req, res) => {
  const community = await communityForUser(req.app.locals.store, req.user._id);
  if (!community) throw new HttpError(404, 'Community not found.');
  res.json({ community: publicCommunity(community) });
}));

// This endpoint is owner-only. It is never used for public request/resource responses.
router.get('/me/location', asyncHandler(async (req, res) => {
  const location = await locationForUser(req.app.locals.store, req.user._id);
  if (!location) throw new HttpError(404, 'Location not found.');
  res.json({ location: { latitude: location.latitude, longitude: location.longitude, precision: location.precision || 'gps', updatedAt: location.updatedAt } });
}));

async function updateLocation(req, res) {
  const input = parseBody(locationSchema, req.body);
  requireConfirmation(input.confirm);
  const store = req.app.locals.store;
  const selection = await resolveCommunitySelection(store, req.user._id, input);
  const center = selection.center;
  const existing = await locationForUser(store, req.user._id);
  if (existing) await store.update('privateLocations', existing._id, { ...center, precision: selection.precision, updatedAt: new Date() });
  else await store.insert('privateLocations', { userId: req.user._id, ...center, precision: selection.precision, updatedAt: new Date() });
  const user = await store.update('users', req.user._id, { communityId: selection.community._id, areaLabel: selection.areaLabel });
  res.json({ user: privateUser(user), community: publicCommunity(selection.community), locationReady: true });
}

router.post('/me/location', asyncHandler(updateLocation));
router.patch('/me/location', asyncHandler(updateLocation));

function formatResidentialLocation(location) {
  if (!location) return null;
  return {
    address: location.address || '',
    notes: location.notes || '',
    latitude: Number.isFinite(location.latitude) ? location.latitude : null,
    longitude: Number.isFinite(location.longitude) ? location.longitude : null,
    updatedAt: location.updatedAt,
  };
}

// Owner-only private residential pickup location. Never modifies Known Community Location.
router.get('/me/residential-location', asyncHandler(async (req, res) => {
  const location = await residentialLocationForUser(req.app.locals.store, req.user._id);
  res.json({ residentialLocation: formatResidentialLocation(location) });
}));

async function saveResidentialLocation(req, res) {
  const input = parseBody(residentialLocationSchema, req.body);
  const store = req.app.locals.store;
  const existing = await residentialLocationForUser(store, req.user._id);
  const values = {
    address: input.address || '',
    notes: input.notes || '',
    latitude: input.latitude !== undefined ? Number(input.latitude) : null,
    longitude: input.longitude !== undefined ? Number(input.longitude) : null,
    updatedAt: new Date(),
  };
  const saved = existing
    ? await store.update('privateResidentialLocations', existing._id, values)
    : await store.insert('privateResidentialLocations', { userId: req.user._id, ...values });
  res.json({ residentialLocation: formatResidentialLocation(saved), residentialLocationReady: true });
}

router.put('/me/residential-location', asyncHandler(saveResidentialLocation));
router.post('/me/residential-location', asyncHandler(saveResidentialLocation));
router.patch('/me/residential-location', asyncHandler(saveResidentialLocation));

router.delete('/me/residential-location', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const existing = await residentialLocationForUser(store, req.user._id);
  if (existing) await store.remove('privateResidentialLocations', existing._id);
  // Revoke any active resource pickup location consents owned by this user.
  const consents = (await store.all('resourceLocationConsents')).filter(
    (consent) => sameId(consent.ownerId, req.user._id) && consent.consentGiven && !consent.revokedAt,
  );
  await Promise.all(consents.map(async (consent) => {
    await store.update('resourceLocationConsents', consent._id, { revokedAt: new Date(), consentGiven: false });
    await store.insert('locationAccessAudits', {
      resourceId: consent.resourceId,
      interestId: consent.interestId,
      requesterId: req.user._id,
      helperId: consent.interestedUserId,
      actorId: req.user._id,
      action: 'revoked',
    });
  }));
  res.json({ ok: true, residentialLocation: null, residentialLocationReady: false });
}));

router.get('/me/reviews', asyncHandler(async (req, res) => {
  const breakdown = await userReviewsBreakdown(req.app.locals.store, req.user._id);
  res.json(breakdown);
}));

router.get('/me/activity', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const [requests, breakdown] = await Promise.all([
    listRequestViews(store, req.user, { scope: 'mine' }),
    userReviewsBreakdown(store, req.user._id),
  ]);
  const reviewsByRequest = new Map(breakdown.reviewsSubmitted.map((review) => [review.requestId, review]));
  const receivedByRequest = new Map(breakdown.reviewsReceived.map((review) => [review.requestId, review]));
  const enrichedRequests = requests.map((item) => ({
    ...item,
    userRole: item.isOwn ? 'requester' : 'helper',
    reviewSubmitted: reviewsByRequest.get(item.id) || null,
    reviewReceived: receivedByRequest.get(item.id) || null,
  }));
  res.json({
    requests: enrichedRequests,
    ...breakdown,
  });
}));

router.get('/:id/profile', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const targetUser = await store.get('users', req.params.id);
  if (!targetUser) throw new HttpError(404, 'Community member not found.');
  if (!(await canViewMemberProfile(store, targetUser, req.user))) {
    throw new HttpError(403, 'You can only view profiles and reviews for members in your community.');
  }
  const { ratingSummary, reviewsReceived } = await userReviewsBreakdown(store, targetUser._id);
  res.json({
    user: publicUser(targetUser),
    ratingSummary,
    reviews: reviewsReceived,
  });
}));

export default router;
