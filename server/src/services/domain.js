import { COMMUNITY_RADIUS_METERS } from '../constants.js';
import { haversineMeters } from '../utils/geo.js';
import { idOf, sameId } from '../utils/http.js';
import { publicRequest, publicResource, publicResourceInterest, publicReview } from '../utils/serializers.js';
import { skillListsIntersect } from '../utils/skills.js';

export async function communityForUser(store, userId) {
  const user = await store.get('users', userId);
  if (user?.communityId) {
    const community = await store.get('communities', user.communityId);
    if (community) return community;
  }
  return store.findOne('communities', { ownerId: userId });
}

export async function locationForUser(store, userId) {
  return store.findOne('privateLocations', { userId });
}

export async function residentialLocationForUser(store, userId) {
  return store.findOne('privateResidentialLocations', { userId });
}

export function contributionsMatch(user, request) {
  const contributions = user?.contributions || {};
  const skilled = contributions.skilled || { enabled: false, skills: [] };
  const skills = skilled.skills || [];
  const skillMatch = Boolean(skilled.enabled && skillListsIntersect(request.requiredSkills || [], skills));
  if (request.requestType === 'General Assistance') return Boolean(contributions.general);
  if (request.requestType === 'Skilled Assistance') return skillMatch;
  // A Both request can be helped by someone eligible for either part; the scope is explicit.
  return Boolean(contributions.general || skillMatch);
}

async function registeredCenter(store, userId) {
  const community = await communityForUser(store, userId);
  if (community?.center) return community.center;
  return locationForUser(store, userId);
}

export async function requestDistance(store, request, viewerId) {
  const [requesterCenter, viewerCenter] = await Promise.all([
    registeredCenter(store, request.requesterId), registeredCenter(store, viewerId),
  ]);
  return haversineMeters(requesterCenter, viewerCenter);
}

export async function locationMatchesCommunity(store, communityId, viewer) {
  const community = await store.get('communities', communityId);
  if (!community || !viewer) return false;
  if (community.communityType === 'locality') {
    // Shared locality membership is assigned only after server-side geocoding.
    return sameId(viewer.communityId, community._id);
  }
  // Individual communities use the owner's centre and a 2 km radius. A locality
  // centre is not precise enough to enter a GPS circle; GPS coordinates are required.
  const viewerLocation = await locationForUser(store, viewer._id);
  if (!viewerLocation || viewerLocation.precision === 'locality_center') return false;
  return haversineMeters(community.center, viewerLocation) <= (community.radiusMeters || COMMUNITY_RADIUS_METERS);
}

export async function locationMatchesRequest(store, request, viewer) {
  return locationMatchesCommunity(store, request.communityId, viewer);
}

export async function expireRequestIfNeeded(store, request) {
  if (request && ['open', 'accepted', 'in_progress'].includes(request.status)
    && request.expiresAt && new Date(request.expiresAt).getTime() <= Date.now()) {
    return store.update('requests', request._id, { status: 'expired' });
  }
  return request;
}

export async function canViewerAccessRequest(store, request, viewer) {
  if (!request || !viewer) return false;
  if (viewer.role === 'admin' || sameId(request.requesterId, viewer._id) || sameId(request.acceptedHelperId, viewer._id)) return true;
  if (request.status !== 'open') return false;
  if (!contributionsMatch(viewer, request)) return false;
  return locationMatchesRequest(store, request, viewer);
}

export async function ratingSummaryForUser(store, userId) {
  const reviews = (await store.all('reviews')).filter((review) => sameId(review.revieweeId, userId));
  const totalReviews = reviews.length;
  const averageRating = totalReviews
    ? Number((reviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) / totalReviews).toFixed(1))
    : 0;
  return { averageRating, totalReviews };
}

export async function userReviewsBreakdown(store, userId) {
  const [allReviews, allUsers, allRequests] = await Promise.all([
    store.all('reviews'),
    store.all('users'),
    store.all('requests'),
  ]);
  const userMap = new Map(allUsers.map((user) => [idOf(user), user]));
  const requestMap = new Map(allRequests.map((req) => [idOf(req), req]));
  const format = (review) => publicReview(review, {
    reviewer: userMap.get(idOf(review.reviewerId)),
    reviewee: userMap.get(idOf(review.revieweeId)),
    request: requestMap.get(idOf(review.requestId)),
  });
  const sortNewest = (a, b) => new Date(b.createdAt) - new Date(a.createdAt);
  const reviewsReceived = allReviews.filter((r) => sameId(r.revieweeId, userId)).sort(sortNewest).map(format);
  const reviewsSubmitted = allReviews.filter((r) => sameId(r.reviewerId, userId)).sort(sortNewest).map(format);
  const totalReviews = reviewsReceived.length;
  const averageRating = totalReviews
    ? Number((reviewsReceived.reduce((sum, r) => sum + Number(r.rating || 0), 0) / totalReviews).toFixed(1))
    : 0;
  return { ratingSummary: { averageRating, totalReviews }, reviewsReceived, reviewsSubmitted };
}

export async function canViewMemberProfile(store, targetUser, viewer) {
  if (!targetUser || !viewer) return false;
  if (sameId(targetUser._id, viewer._id) || viewer.role === 'admin') return true;
  if (targetUser.communityId && sameId(targetUser.communityId, viewer.communityId)) return true;
  if (targetUser.communityId && await locationMatchesCommunity(store, targetUser.communityId, viewer)) return true;
  if (viewer.communityId && await locationMatchesCommunity(store, viewer.communityId, targetUser)) return true;
  const [requests, acceptances] = await Promise.all([store.all('requests'), store.all('acceptances')]);
  const sharedRequest = requests.some((req) => (
    (sameId(req.requesterId, viewer._id) && sameId(req.acceptedHelperId, targetUser._id))
    || (sameId(req.requesterId, targetUser._id) && sameId(req.acceptedHelperId, viewer._id))
  ));
  if (sharedRequest) return true;
  return acceptances.some((acc) => (
    (sameId(acc.requesterId, viewer._id) && sameId(acc.helperId, targetUser._id))
    || (sameId(acc.requesterId, targetUser._id) && sameId(acc.helperId, viewer._id))
  ));
}

export async function requestView(store, request, viewer) {
  if (!request || !(await canViewerAccessRequest(store, request, viewer))) return null;
  const [requester, acceptedHelper, acceptedHelperRating, distance, community] = await Promise.all([
    store.get('users', request.requesterId),
    request.acceptedHelperId ? store.get('users', request.acceptedHelperId) : null,
    request.acceptedHelperId ? ratingSummaryForUser(store, request.acceptedHelperId) : null,
    requestDistance(store, request, viewer._id),
    store.get('communities', request.communityId),
  ]);
  return publicRequest(request, { requester, acceptedHelper, acceptedHelperRating, distanceMeters: distance, viewerId: viewer._id, community });
}

export async function listRequestViews(store, viewer, { scope = 'discover', search = '', category = '', aiCategory = '', urgency = '' } = {}) {
  const requests = await store.all('requests');
  const views = [];
  for (const storedRequest of requests) {
    const request = await expireRequestIfNeeded(store, storedRequest);
    if (scope === 'mine' && !sameId(request.requesterId, viewer._id) && !sameId(request.acceptedHelperId, viewer._id)) continue;
    if (scope === 'discover' && (sameId(request.requesterId, viewer._id) || request.status !== 'open')) continue;
    const view = await requestView(store, request, viewer);
    if (!view) continue;
    if (category && view.category !== category) continue;
    if (aiCategory && view.aiClassification?.category !== aiCategory) continue;
    if (urgency && view.urgency !== urgency) continue;
    if (search && !`${view.title} ${view.description} ${view.category} ${view.aiClassification?.category || ''} ${(view.aiClassification?.keywords || []).join(' ')}`.toLowerCase().includes(search.toLowerCase())) continue;
    views.push(view);
  }
  return views.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export async function eligibleHelpers(store, request) {
  if (request.expiresAt && new Date(request.expiresAt).getTime() <= Date.now()) return [];
  const users = await store.all('users');
  const eligible = [];
  for (const user of users) {
    if (sameId(user._id, request.requesterId) || user.accountStatus !== 'active' || user.role === 'admin') continue;
    if (!contributionsMatch(user, request)) continue;
    if (await locationMatchesRequest(store, request, user)) eligible.push(user);
  }
  return eligible;
}

export async function notifyEligibleHelpers(store, request) {
  const helpers = await eligibleHelpers(store, request);
  await Promise.all(helpers.map((helper) => store.insert('notifications', {
    recipientId: helper._id,
    requestId: request._id,
    type: 'new_request',
    title: `New ${request.category.toLowerCase()} request nearby`,
    body: request.title,
  })));
  return helpers.length;
}

export async function notify(store, recipientId, values) {
  if (!recipientId) return;
  return store.insert('notifications', { recipientId, ...values });
}

export async function consentForRequest(store, requestId) {
  return store.findOne('locationConsents', { requestId });
}

export function consentIsValid(consent, request) {
  if (!consent || !consent.consentGiven || consent.revokedAt || !consent.sharedAt) return false;
  if (!['accepted', 'in_progress'].includes(request.status)) return false;
  if (request.expiresAt && new Date(request.expiresAt).getTime() <= Date.now()) return false;
  if (!sameId(consent.helperId, request.acceptedHelperId)) return false;
  if (consent.expiresAt && new Date(consent.expiresAt).getTime() <= Date.now()) return false;
  return true;
}

export function isParticipant(request, userId) {
  return sameId(request.requesterId, userId) || sameId(request.acceptedHelperId, userId);
}

export function isResourceAvailableInCircle(resource) {
  if (!resource) return false;
  return ['open', 'available'].includes(resource.status) && !resource.currentInterestedUserId;
}

export function resourceConsentIsValid(consent, resource, interest) {
  if (!consent || !consent.consentGiven || consent.revokedAt || !consent.sharedAt) return false;
  if (!resource || !interest) return false;
  if (interest.status !== 'interested') return false;
  if (resource.status !== 'interested') return false;
  if (!sameId(consent.interestedUserId, interest.interestedUserId)) return false;
  if (consent.expiresAt && new Date(consent.expiresAt).getTime() <= Date.now()) return false;
  return true;
}

export async function listResourceSections(store, viewer, { search = '', category = '' } = {}) {
  const [resources, interests, consents, residentialLocations, users, communities, viewerLocation] = await Promise.all([
    store.all('resources'),
    store.all('resourceInterests'),
    store.all('resourceLocationConsents'),
    store.all('privateResidentialLocations'),
    store.all('users'),
    store.all('communities'),
    registeredCenter(store, viewer._id),
  ]);
  const userMap = new Map(users.map((u) => [idOf(u), u]));
  const communityMap = new Map(communities.map((c) => [idOf(c), c]));
  const resourceMap = new Map(resources.map((r) => [idOf(r), r]));
  const consentByInterest = new Map(consents.map((c) => [idOf(c.interestId), c]));
  const residentialSet = new Set(residentialLocations.map((loc) => idOf(loc.userId)));

  const matchesFilter = (resource) => {
    if (category && resource.category !== category) return false;
    if (search && !`${resource.title} ${resource.description} ${resource.category} ${resource.landmarkName || ''}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  };

  const circle = [];
  const offered = [];

  for (const resource of resources) {
    const owner = userMap.get(idOf(resource.ownerId));
    const community = communityMap.get(idOf(resource.communityId));
    const ownerCenter = community?.center || await registeredCenter(store, resource.ownerId);
    const distance = haversineMeters(ownerCenter, viewerLocation);
    const own = sameId(resource.ownerId, viewer._id);

    if (own) {
      if (matchesFilter(resource)) {
        const resInterests = interests
          .filter((i) => sameId(i.resourceId, resource._id))
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
          .map((i) => {
            const consent = consentByInterest.get(idOf(i._id));
            return publicResourceInterest(i, {
              interestedUser: userMap.get(idOf(i.interestedUserId)),
              locationShared: resourceConsentIsValid(consent, resource, i),
              locationConsent: consent,
            });
          });
        const view = publicResource(resource, { owner, distanceMeters: distance, viewerId: viewer._id, community });
        view.interests = resInterests;
        view.activeInterest = resInterests.find((i) => i.id === idOf(resource.currentInterestId) && i.status === 'interested') || null;
        view.ownerHasResidentialLocation = residentialSet.has(idOf(viewer._id));
        offered.push(view);
      }
      continue;
    }

    if (!isResourceAvailableInCircle(resource)) continue;
    if (!(await locationMatchesCommunity(store, resource.communityId, viewer))) continue;
    if (!matchesFilter(resource)) continue;
    circle.push(publicResource(resource, {
      owner,
      distanceMeters: distance,
      viewerId: viewer._id,
      community,
      interested: false,
    }));
  }

  const myRequests = [];
  const viewerInterests = interests
    .filter((i) => sameId(i.interestedUserId, viewer._id))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  for (const interest of viewerInterests) {
    const resource = resourceMap.get(idOf(interest.resourceId));
    if (!resource || !matchesFilter(resource)) continue;
    const owner = userMap.get(idOf(resource.ownerId));
    const community = communityMap.get(idOf(resource.communityId));
    const ownerCenter = community?.center || await registeredCenter(store, resource.ownerId);
    const distance = haversineMeters(ownerCenter, viewerLocation);
    const consent = consentByInterest.get(idOf(interest._id));
    const locationShared = resourceConsentIsValid(consent, resource, interest);
    const isWithdrawn = interest.status === 'withdrawn';
    const isCompleted = interest.status === 'completed' || resource.status === 'completed';
    const canViewLandmark = (!isWithdrawn && !isCompleted) || isResourceAvailableInCircle(resource);
    myRequests.push({
      interest: publicResourceInterest(interest, {
        interestedUser: viewer,
        locationShared,
        locationConsent: consent,
      }),
      resource: publicResource(resource, {
        owner,
        distanceMeters: distance,
        viewerId: viewer._id,
        community,
        interested: !isWithdrawn && !isCompleted && sameId(resource.currentInterestId, interest._id),
        canViewLandmark,
      }),
      canAccessPrivateHandover: !isWithdrawn && !isCompleted,
    });
  }

  const sortNewest = (a, b) => new Date(b.createdAt) - new Date(a.createdAt);
  return {
    circle: circle.sort(sortNewest),
    offered: offered.sort(sortNewest),
    myRequests,
  };
}

export async function listResourceViews(store, viewer, { search = '', category = '' } = {}) {
  const { circle } = await listResourceSections(store, viewer, { search, category });
  return circle;
}

export async function resourceView(store, resource, viewer) {
  if (!resource || !viewer) return null;
  const own = sameId(resource.ownerId, viewer._id);
  const currentInterested = Boolean(resource.currentInterestedUserId && sameId(resource.currentInterestedUserId, viewer._id));
  const interests = await store.all('resourceInterests');
  const viewerInterest = interests.find((i) => sameId(i.resourceId, resource._id) && sameId(i.interestedUserId, viewer._id));

  if (!own && viewer.role !== 'admin' && !currentInterested) {
    const allowedAvailable = isResourceAvailableInCircle(resource) && await locationMatchesCommunity(store, resource.communityId, viewer);
    if (!allowedAvailable && !viewerInterest) return null;
  }

  const [owner, community, ownerCenter, viewerCenter] = await Promise.all([
    store.get('users', resource.ownerId),
    store.get('communities', resource.communityId),
    registeredCenter(store, resource.ownerId),
    registeredCenter(store, viewer._id),
  ]);
  const distance = haversineMeters(ownerCenter, viewerCenter);
  const canViewLandmark = own || viewer.role === 'admin' || (currentInterested && resource.status === 'interested') || isResourceAvailableInCircle(resource);
  return publicResource(resource, {
    owner,
    distanceMeters: distance,
    viewerId: viewer._id,
    community,
    interested: Boolean(currentInterested),
    canViewLandmark,
  });
}
