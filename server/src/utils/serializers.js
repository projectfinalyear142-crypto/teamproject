import { AI_CATEGORIES, LEGACY_TO_AI_CATEGORY } from '../constants.js';
import { approximateDistance, haversineMeters } from './geo.js';
import { idOf } from './http.js';

export function publicUser(user) {
  if (!user) return null;
  return {
    id: idOf(user),
    name: user.name,
    areaLabel: user.areaLabel || 'Your neighbourhood',
    role: user.role,
    contributions: user.contributions || { skilled: { enabled: false, skills: [] }, general: false },
    accountStatus: user.accountStatus,
    createdAt: user.createdAt,
  };
}

export function privateUser(user) {
  return { ...publicUser(user), email: user.email, communityId: idOf(user.communityId) };
}

export function publicCommunity(community) {
  if (!community) return null;
  return {
    id: idOf(community),
    ownerId: idOf(community.ownerId),
    communityType: community.communityType || 'individual',
    localityName: community.localityName || null,
    city: community.city || null,
    radiusMeters: community.communityType === 'locality' ? null : community.radiusMeters,
    areaLabel: community.areaLabel || 'Your neighbourhood',
  };
}

export function publicRequest(request, { requester, distanceMeters, viewerId, acceptedHelper, acceptedHelperRating, community } = {}) {
  const viewer = idOf(viewerId);
  const isRequester = viewer && viewer === idOf(request.requesterId);
  const isHelper = viewer && viewer === idOf(request.acceptedHelperId);
  const storedAi = request.aiClassification;
  const hasStoredAi = Boolean(storedAi?.category && AI_CATEGORIES.includes(storedAi.category));
  const aiCategory = hasStoredAi
    ? storedAi.category
    : (LEGACY_TO_AI_CATEGORY[request.category] || 'Other / Needs Review');
  const aiClassification = {
    category: aiCategory,
    keywords: hasStoredAi && Array.isArray(storedAi.keywords)
      ? storedAi.keywords
      : (Array.isArray(request.requiredSkills) ? request.requiredSkills : []),
    confidence: hasStoredAi && Number.isFinite(Number(storedAi.confidence))
      ? Number(storedAi.confidence)
      : Number(request.classificationConfidence || 0),
    source: hasStoredAi && ['ai', 'fallback'].includes(storedAi.source)
      ? storedAi.source
      : (request.categorySource === 'ai' ? 'ai' : 'fallback'),
    reason: hasStoredAi ? (storedAi.reason || '') : '',
    classifiedAt: hasStoredAi ? (storedAi.classifiedAt || request.createdAt) : request.createdAt,
  };
  return {
    id: idOf(request),
    requesterId: idOf(request.requesterId),
    requester: requester ? publicUser(requester) : undefined,
    communityId: idOf(request.communityId),
    title: request.title,
    description: request.description,
    category: request.category,
    requiredSkills: request.requiredSkills || [],
    categorySource: request.categorySource,
    classificationConfidence: request.classificationConfidence,
    aiClassification,
    requestType: request.requestType,
    generalTasks: request.generalTasks || '',
    urgency: request.urgency,
    status: request.status,
    acceptedHelperId: isRequester || isHelper ? idOf(request.acceptedHelperId) : undefined,
    acceptedHelper: acceptedHelper && (isRequester || isHelper) ? publicUser(acceptedHelper) : undefined,
    acceptedHelperRating: acceptedHelperRating && (isRequester || isHelper) ? acceptedHelperRating : undefined,
    acceptedAt: request.acceptedAt,
    completedAt: request.completedAt,
    cancelledAt: request.cancelledAt,
    cancellationReason: request.cancellationReason || '',
    expiresAt: request.expiresAt,
    imageUrl: request.imageUrl || '',
    duplicateFlag: Boolean(request.duplicateFlag),
    outcome: request.outcome || '',
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
    approximateArea: community?.areaLabel || requester?.areaLabel || 'Nearby neighbourhood',
    communityType: community?.communityType || 'individual',
    approximateDistance: community?.communityType === 'locality' ? 'Same locality' : approximateDistance(distanceMeters),
    isOwn: Boolean(isRequester),
    isAcceptedHelper: Boolean(isHelper),
    // This is intentionally a derived, non-sensitive value, never a coordinate.
    distanceBand: Number.isFinite(distanceMeters) ? approximateDistance(distanceMeters) : undefined,
  };
}

export function publicResource(resource, { owner, distanceMeters, viewerId, interested = false, community, canViewLandmark = true } = {}) {
  const images = Array.isArray(resource.images) && resource.images.length
    ? resource.images
    : (resource.imageUrl ? [resource.imageUrl] : []);
  const handoverPreference = resource.handoverPreference || 'community_landmark';
  const normalizedStatus = resource.status === 'open' ? 'available' : (resource.status || 'available');
  const isOwner = idOf(viewerId) === idOf(resource.ownerId);
  const isCurrentInterestedUser = Boolean(resource.currentInterestedUserId && idOf(viewerId) === idOf(resource.currentInterestedUserId));
  return {
    id: idOf(resource),
    ownerId: idOf(resource.ownerId),
    owner: owner ? publicUser(owner) : undefined,
    communityId: idOf(resource.communityId),
    title: resource.title,
    description: resource.description,
    category: resource.category || 'Other',
    imageUrl: images[0] || '',
    images,
    handoverPreference,
    landmarkName: handoverPreference === 'community_landmark' && canViewLandmark ? (resource.landmarkName || '') : '',
    landmarkTiming: handoverPreference === 'community_landmark' && canViewLandmark ? (resource.landmarkTiming || '') : '',
    landmarkInstructions: handoverPreference === 'community_landmark' && canViewLandmark ? (resource.landmarkInstructions || '') : '',
    pickupNotice: handoverPreference === 'residential_pickup' ? 'Pickup location will be shared by the owner after you express interest.' : '',
    status: normalizedStatus,
    completedAt: resource.completedAt,
    currentInterestId: isOwner || isCurrentInterestedUser ? idOf(resource.currentInterestId) : undefined,
    currentInterestedUserId: isOwner || isCurrentInterestedUser ? idOf(resource.currentInterestedUserId) : undefined,
    createdAt: resource.createdAt,
    updatedAt: resource.updatedAt,
    approximateArea: community?.areaLabel || owner?.areaLabel || 'Nearby neighbourhood',
    communityType: community?.communityType || 'individual',
    approximateDistance: community?.communityType === 'locality' ? 'Same locality' : approximateDistance(distanceMeters),
    isOwn: isOwner,
    isCurrentInterestedUser,
    interested,
  };
}

export function publicResourceInterest(interest, { interestedUser, locationShared = false, locationConsent = null } = {}) {
  if (!interest) return null;
  return {
    id: idOf(interest),
    resourceId: idOf(interest.resourceId),
    interestedUserId: idOf(interest.interestedUserId),
    interestedUser: interestedUser ? publicUser(interestedUser) : undefined,
    message: interest.message || '',
    status: interest.status,
    createdAt: interest.createdAt,
    updatedAt: interest.updatedAt,
    withdrawnAt: interest.withdrawnAt,
    completedAt: interest.completedAt,
    locationShared: Boolean(locationShared),
    locationSharedAt: locationShared ? locationConsent?.sharedAt : null,
    locationExpiresAt: locationShared ? locationConsent?.expiresAt : null,
  };
}

export function publicConsent(consent) {
  if (!consent) return null;
  return {
    requestId: idOf(consent.requestId),
    requesterId: idOf(consent.requesterId),
    helperId: idOf(consent.helperId),
    consentGiven: Boolean(consent.consentGiven),
    sharedAt: consent.sharedAt,
    expiresAt: consent.expiresAt,
    revokedAt: consent.revokedAt,
  };
}

export function publicMessage(message) {
  return {
    id: idOf(message), requestId: idOf(message.requestId), senderId: idOf(message.senderId),
    recipientId: idOf(message.recipientId), content: message.content, readAt: message.readAt, createdAt: message.createdAt,
  };
}

export function publicNotification(notification) {
  return {
    id: idOf(notification), requestId: idOf(notification.requestId), resourceId: idOf(notification.resourceId),
    interestId: idOf(notification.interestId), actionType: notification.actionType || '',
    type: notification.type, title: notification.title, body: notification.body, readAt: notification.readAt, createdAt: notification.createdAt,
  };
}

export function publicReport(report) {
  return {
    id: idOf(report), requestId: idOf(report.requestId), reporterId: idOf(report.reporterId), reportedUserId: idOf(report.reportedUserId),
    reason: report.reason, description: report.description, evidenceUrl: report.evidenceUrl || '', status: report.status,
    adminDecision: report.adminDecision, adminNote: report.adminNote, createdAt: report.createdAt, updatedAt: report.updatedAt,
  };
}

export function publicReview(review, { reviewer, reviewee, request } = {}) {
  if (!review) return null;
  return {
    id: idOf(review),
    requestId: idOf(review.requestId),
    reviewerId: idOf(review.reviewerId),
    revieweeId: idOf(review.revieweeId),
    rating: review.rating,
    comment: review.comment || '',
    createdAt: review.createdAt,
    reviewer: reviewer ? { id: idOf(reviewer), name: reviewer.name } : undefined,
    reviewee: reviewee ? { id: idOf(reviewee), name: reviewee.name } : undefined,
    request: request ? { id: idOf(request), title: request.title, category: request.category, status: request.status } : undefined,
  };
}

export function distanceBetweenUsers(requesterLocation, viewerLocation) {
  return haversineMeters(requesterLocation, viewerLocation);
}
