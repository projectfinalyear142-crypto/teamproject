import { Router } from 'express';
import { AI_CATEGORIES, CATEGORIES, CATEGORY_SKILLS } from '../constants.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler, HttpError, idOf, parseBody, sameId } from '../utils/http.js';
import {
  cancelSchema, consentSchema, messageSchema, reportSchema, requestSchema, requestUpdateSchema, reviewSchema, statusSchema,
} from '../validators.js';
import {
  classifyCommunityRequest, classifyRequest, fallbackClassify, normalizeRequestClassification,
} from '../services/classifier.js';
import {
  canViewerAccessRequest, communityForUser, consentForRequest, consentIsValid, eligibleHelpers,
  expireRequestIfNeeded, isParticipant, listRequestViews, locationForUser, notify, notifyEligibleHelpers, requestView,
} from '../services/domain.js';
import { publicConsent, publicMessage, publicReport, publicReview } from '../utils/serializers.js';
import { cleanSkillTags } from '../utils/skills.js';

const router = Router();
router.use(requireAuth);

async function getRequest(store, id) {
  const stored = await store.get('requests', id);
  if (!stored) throw new HttpError(404, 'Request not found.');
  return expireRequestIfNeeded(store, stored);
}

async function details(store, request, viewer) {
  const view = await requestView(store, request, viewer);
  if (!view) throw new HttpError(404, 'Request not found or not visible to you.');
  const participant = isParticipant(request, viewer._id) || viewer.role === 'admin';
  const [consent, acceptance, requesterLocation, allReviews] = await Promise.all([
    participant ? consentForRequest(store, request._id) : null,
    store.findOne('acceptances', { requestId: request._id }),
    participant ? locationForUser(store, request.requesterId) : null,
    participant ? store.all('reviews') : [],
  ]);
  const existingReview = participant ? allReviews.find((review) => sameId(review.requestId, request._id)) : null;
  let formattedReview = null;
  if (existingReview) {
    const [reviewer, reviewee] = await Promise.all([
      store.get('users', existingReview.reviewerId),
      store.get('users', existingReview.revieweeId),
    ]);
    formattedReview = publicReview(existingReview, { reviewer, reviewee, request });
  }
  return {
    request: view,
    consent: participant ? publicConsent(consent) : null,
    review: formattedReview,
    canReport: Boolean(acceptance && sameId(acceptance.helperId, viewer._id)),
    canReview: Boolean(sameId(request.requesterId, viewer._id) && request.acceptedHelperId && request.status === 'completed' && !existingReview),
    locationPrecision: participant ? requesterLocation?.precision || 'gps' : undefined,
  };
}

router.post('/', asyncHandler(async (req, res) => {
  const input = parseBody(requestSchema, req.body);
  const store = req.app.locals.store;
  const [community, requesterLocation] = await Promise.all([
    communityForUser(store, req.user._id), locationForUser(store, req.user._id),
  ]);
  if (!community || !requesterLocation) throw new HttpError(409, 'Please set your residential location before posting a request.');
  const fallback = input.category && input.requestType
    ? fallbackClassify(input.title, input.description)
    : await classifyRequest(input.title, input.description);
  const normalized = normalizeRequestClassification({ ...input, requiredSkills: cleanSkillTags(input.requiredSkills, 8) }, input.title, input.description, fallback);
  let requiredSkills = cleanSkillTags(normalized.requiredSkills, 8);
  if ((normalized.requestType === 'Skilled Assistance' || normalized.requestType === 'Both') && !requiredSkills.length) {
    requiredSkills = CATEGORY_SKILLS[normalized.category] || [];
  }
  if ((normalized.requestType === 'Skilled Assistance' || normalized.requestType === 'Both') && !requiredSkills.length) {
    throw new HttpError(400, 'Please choose at least one required skill, or select General Assistance.');
  }
  if (normalized.requestType === 'General Assistance') requiredSkills = [];
  const aiClassification = await classifyCommunityRequest({
    title: input.title,
    description: input.description,
    requestType: normalized.requestType,
    requiredSkills,
    generalTasks: input.generalTasks,
  });
  const existing = await store.all('requests');
  const normalizedTitle = input.title.toLowerCase().replace(/\s+/g, ' ').trim();
  const duplicateFlag = existing.some((item) => sameId(item.requesterId, req.user._id)
    && ['open', 'accepted', 'in_progress'].includes(item.status)
    && item.title.toLowerCase().replace(/\s+/g, ' ').trim() === normalizedTitle);
  const request = await store.insert('requests', {
    requesterId: req.user._id,
    communityId: community._id,
    title: input.title,
    description: input.description,
    category: normalized.category,
    requiredSkills,
    categorySource: normalized.categorySource,
    classificationConfidence: normalized.confidence,
    aiClassification,
    requestType: normalized.requestType,
    generalTasks: input.generalTasks,
    urgency: normalized.urgency,
    status: 'open',
    imageUrl: input.imageUrl,
    duplicateFlag,
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  });
  const matchedHelperCount = await notifyEligibleHelpers(store, request);
  const view = await requestView(store, request, req.user);
  res.status(201).json({ request: view, matchedHelperCount, duplicateFlag, classification: normalized, aiClassification });
}));

router.get('/', asyncHandler(async (req, res) => {
  const scope = ['discover', 'mine', 'all'].includes(req.query.scope) ? req.query.scope : 'discover';
  const requests = await listRequestViews(req.app.locals.store, req.user, {
    scope,
    search: String(req.query.search || '').slice(0, 120),
    category: CATEGORIES.includes(req.query.category) ? req.query.category : '',
    aiCategory: AI_CATEGORIES.includes(req.query.aiCategory) ? req.query.aiCategory : '',
    urgency: String(req.query.urgency || ''),
  });
  res.json({ requests, count: requests.length });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const request = await getRequest(store, req.params.id);
  res.json(await details(store, request, req.user));
}));

router.patch('/:id', asyncHandler(async (req, res) => {
  const input = parseBody(requestUpdateSchema, req.body);
  const store = req.app.locals.store;
  const request = await getRequest(store, req.params.id);
  if (!sameId(request.requesterId, req.user._id)) throw new HttpError(403, 'Only the requester can update this request.');
  if (request.status !== 'open') throw new HttpError(409, 'Only open requests can be edited.');

  const nextTitle = input.title ?? request.title;
  const nextDescription = input.description ?? request.description;
  const nextGeneralTasks = input.generalTasks ?? request.generalTasks;
  let nextSkills = input.requiredSkills !== undefined ? cleanSkillTags(input.requiredSkills, 8) : (request.requiredSkills || []);
  if (request.requestType === 'General Assistance') nextSkills = [];
  if ((request.requestType === 'Skilled Assistance' || request.requestType === 'Both') && !nextSkills.length) {
    throw new HttpError(400, 'Please keep at least one required skill for skilled assistance.');
  }

  const patch = {
    title: nextTitle,
    description: nextDescription,
    generalTasks: nextGeneralTasks,
    requiredSkills: nextSkills,
    ...(input.urgency ? { urgency: input.urgency } : {}),
  };

  const textOrSkillsChanged = nextTitle !== request.title
    || nextDescription !== request.description
    || nextGeneralTasks !== request.generalTasks
    || JSON.stringify(nextSkills) !== JSON.stringify(request.requiredSkills || []);

  if (textOrSkillsChanged || !request.aiClassification?.category) {
    patch.aiClassification = await classifyCommunityRequest({
      title: nextTitle,
      description: nextDescription,
      requestType: request.requestType,
      requiredSkills: nextSkills,
      generalTasks: nextGeneralTasks,
    });
  }

  const updated = await store.update('requests', request._id, patch);
  res.json(await details(store, updated, req.user));
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const request = await getRequest(store, req.params.id);
  if (!sameId(request.requesterId, req.user._id)) throw new HttpError(403, 'Only the requester can delete this request.');
  const acceptance = await store.findOne('acceptances', { requestId: request._id });
  if (request.status !== 'open' || request.acceptedHelperId || acceptance) {
    throw new HttpError(409, 'Accepted, in-progress, completed, or cancelled requests cannot be deleted. Cancel an active request instead.');
  }
  await store.remove('requests', request._id);
  const notifications = (await store.all('notifications')).filter((item) => sameId(item.requestId, request._id));
  await Promise.all(notifications.map((item) => store.remove('notifications', item._id)));
  res.json({ ok: true, id: idOf(request) });
}));

router.post('/:id/accept', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const request = await getRequest(store, req.params.id);
  if (sameId(request.requesterId, req.user._id)) throw new HttpError(403, 'You cannot accept your own request.');
  if (request.status !== 'open') throw new HttpError(409, 'This request is no longer open.');
  if (!(await canViewerAccessRequest(store, request, req.user))) throw new HttpError(403, 'You are not eligible for this request or it is outside your local circle.');
  const accepted = await store.atomicAccept(request._id, req.user._id);
  if (!accepted) throw new HttpError(409, 'Another helper accepted this request first.');
  await store.insert('acceptances', { requestId: request._id, requesterId: request.requesterId, helperId: req.user._id, acceptedAt: accepted.acceptedAt });
  await notify(store, request.requesterId, {
    requestId: request._id, type: 'request_accepted', title: `${req.user.name} accepted your request`, body: request.title,
  });
  res.json(await details(store, accepted, req.user));
}));

async function changeStatus(req, res, forcedStatus = null) {
  const input = forcedStatus
    ? { status: forcedStatus, outcome: '', ...parseBody(cancelSchema, req.body || {}) }
    : parseBody(statusSchema, req.body);
  const store = req.app.locals.store;
  const request = await getRequest(store, req.params.id);
  const requester = sameId(request.requesterId, req.user._id);
  const helper = sameId(request.acceptedHelperId, req.user._id);
  const patch = { status: input.status };
  if (input.status === 'cancelled') {
    if (!requester) throw new HttpError(403, 'Only the requester can cancel this request.');
    if (['completed', 'cancelled', 'expired'].includes(request.status)) throw new HttpError(409, 'This request is already closed.');
    patch.cancelledAt = new Date();
    patch.cancellationReason = input.cancellationReason || '';
  } else if (input.status === 'in_progress') {
    if (!helper) throw new HttpError(403, 'Only the accepted helper can start this request.');
    if (request.status !== 'accepted') throw new HttpError(409, 'Only an accepted request can move to in progress.');
  } else if (input.status === 'completed') {
    if (!requester) throw new HttpError(403, 'Only the requester can confirm completion.');
    if (!['accepted', 'in_progress'].includes(request.status)) throw new HttpError(409, 'Accept the request before completing it.');
    patch.completedAt = new Date();
  }
  if (input.outcome) {
    if (!helper) throw new HttpError(403, 'Only the accepted helper can record an outcome.');
    patch.outcome = input.outcome;
  }
  const updated = await store.update('requests', request._id, patch);
  if (['cancelled', 'completed'].includes(input.status)) {
    const consent = await consentForRequest(store, request._id);
    if (consent && !consent.revokedAt) {
      await store.update('locationConsents', consent._id, { revokedAt: new Date(), consentGiven: false });
    }
  }
  const otherParty = requester ? request.acceptedHelperId : request.requesterId;
  if (otherParty) {
    const notificationPayload = input.status === 'cancelled'
      ? {
          requestId: request._id,
          type: 'request_cancelled',
          title: 'Request cancelled by requester',
          body: `${request.title} has been cancelled. You no longer need to provide assistance.${patch.cancellationReason ? ` Reason: ${patch.cancellationReason}` : ''}`,
        }
      : {
          requestId: request._id,
          type: `request_${input.status}`,
          title: `Request ${input.status.replace('_', ' ')}`,
          body: request.title,
        };
    await notify(store, otherParty, notificationPayload);
  }
  res.json(await details(store, updated, req.user));
}

router.patch('/:id/status', asyncHandler((req, res) => changeStatus(req, res)));
router.post('/:id/cancel', asyncHandler((req, res) => changeStatus(req, res, 'cancelled')));
router.patch('/:id/cancel', asyncHandler((req, res) => changeStatus(req, res, 'cancelled')));

router.get('/:id/location-consent', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const request = await getRequest(store, req.params.id);
  if (!isParticipant(request, req.user._id) && req.user.role !== 'admin') throw new HttpError(403, 'Only request participants can view consent.');
  res.json({ consent: publicConsent(await consentForRequest(store, request._id)) });
}));

router.post('/:id/location-consent', asyncHandler(async (req, res) => {
  const input = parseBody(consentSchema, req.body);
  const store = req.app.locals.store;
  const request = await getRequest(store, req.params.id);
  if (!sameId(request.requesterId, req.user._id)) throw new HttpError(403, 'Only the requester can grant location consent.');
  if (!request.acceptedHelperId || !['accepted', 'in_progress'].includes(request.status)) throw new HttpError(409, 'A helper must accept the active request first.');
  const requesterLocation = await locationForUser(store, request.requesterId);
  if (requesterLocation?.precision === 'locality_center') throw new HttpError(409, 'Add an exact GPS location in your profile before sharing it with a helper.');
  const now = new Date();
  const expiresAt = input.expiresAt || new Date(now.getTime() + 24 * 60 * 60 * 1000);
  if (expiresAt <= now || expiresAt > new Date(now.getTime() + 72 * 60 * 60 * 1000)) throw new HttpError(400, 'Consent expiry must be in the future and no more than 72 hours away.');
  const existing = await consentForRequest(store, request._id);
  const values = {
    requestId: request._id, requesterId: request.requesterId, helperId: request.acceptedHelperId,
    consentGiven: true, sharedAt: now, expiresAt, revokedAt: null,
  };
  const consent = existing ? await store.update('locationConsents', existing._id, values) : await store.insert('locationConsents', values);
  await store.insert('locationAccessAudits', { requestId: request._id, requesterId: request.requesterId, helperId: request.acceptedHelperId, actorId: req.user._id, action: 'granted' });
  await notify(store, request.acceptedHelperId, { requestId: request._id, type: 'location_shared', title: 'Exact location shared with you', body: request.title });
  res.json({ consent: publicConsent(consent) });
}));

router.post('/:id/location-consent/revoke', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const request = await getRequest(store, req.params.id);
  if (!sameId(request.requesterId, req.user._id)) throw new HttpError(403, 'Only the requester can revoke location consent.');
  const consent = await consentForRequest(store, request._id);
  if (!consent) throw new HttpError(404, 'No location consent exists for this request.');
  const updated = await store.update('locationConsents', consent._id, { revokedAt: new Date(), consentGiven: false });
  await store.insert('locationAccessAudits', { requestId: request._id, requesterId: request.requesterId, helperId: request.acceptedHelperId, actorId: req.user._id, action: 'revoked' });
  res.json({ consent: publicConsent(updated) });
}));

router.get('/:id/private-location', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const request = await getRequest(store, req.params.id);
  if (!sameId(request.acceptedHelperId, req.user._id)) throw new HttpError(403, 'Only the accepted helper can access this location.');
  const consent = await consentForRequest(store, request._id);
  if (!consentIsValid(consent, request)) throw new HttpError(403, 'Exact location is not available without valid, active consent.');
  const location = await locationForUser(store, request.requesterId);
  if (!location) throw new HttpError(404, 'The requester location is unavailable.');
  if (location.precision === 'locality_center') throw new HttpError(409, 'The requester selected a locality, not an exact GPS location. They can update with My Current Location before sharing.');
  await store.insert('locationAccessAudits', { requestId: request._id, requesterId: request.requesterId, helperId: request.acceptedHelperId, actorId: req.user._id, action: 'viewed' });
  res.json({ location: { latitude: location.latitude, longitude: location.longitude }, expiresAt: consent.expiresAt });
}));

router.get('/:id/messages', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const request = await getRequest(store, req.params.id);
  if (!isParticipant(request, req.user._id)) throw new HttpError(403, 'Messages are private to request participants.');
  const messages = (await store.all('messages')).filter((message) => sameId(message.requestId, request._id));
  await Promise.all(messages.filter((message) => sameId(message.recipientId, req.user._id) && !message.readAt)
    .map((message) => store.update('messages', message._id, { readAt: new Date() })));
  res.json({ messages: messages.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)).map(publicMessage) });
}));

router.post('/:id/messages', asyncHandler(async (req, res) => {
  const input = parseBody(messageSchema, req.body);
  const store = req.app.locals.store;
  const request = await getRequest(store, req.params.id);
  if (!isParticipant(request, req.user._id) || !request.acceptedHelperId) throw new HttpError(403, 'Messages are available after a helper accepts.');
  if (['cancelled', 'expired'].includes(request.status)) throw new HttpError(409, 'This request is closed for messaging.');
  const recipientId = sameId(request.requesterId, req.user._id) ? request.acceptedHelperId : request.requesterId;
  const message = await store.insert('messages', { requestId: request._id, senderId: req.user._id, recipientId, content: input.content });
  await notify(store, recipientId, { requestId: request._id, type: 'new_message', title: `Message from ${req.user.name}`, body: request.title });
  res.status(201).json({ message: publicMessage(message) });
}));

router.get('/:id/reviews', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const request = await getRequest(store, req.params.id);
  if (!isParticipant(request, req.user._id) && req.user.role !== 'admin') throw new HttpError(403, 'Reviews are private to participants.');
  const reviews = (await store.all('reviews')).filter((review) => sameId(review.requestId, request._id));
  const formatted = await Promise.all(reviews.map(async (review) => {
    const [reviewer, reviewee] = await Promise.all([store.get('users', review.reviewerId), store.get('users', review.revieweeId)]);
    return publicReview(review, { reviewer, reviewee, request });
  }));
  res.json({ reviews: formatted });
}));

router.post('/:id/reviews', asyncHandler(async (req, res) => {
  const input = parseBody(reviewSchema, req.body);
  const store = req.app.locals.store;
  const request = await getRequest(store, req.params.id);
  if (!sameId(request.requesterId, req.user._id)) {
    throw new HttpError(403, 'Only the requester associated with this completed request can submit a review.');
  }
  if (!request.acceptedHelperId) throw new HttpError(409, 'Only requests with an accepted helper can be reviewed.');
  if (request.status === 'cancelled') throw new HttpError(409, 'Cancelled requests cannot be reviewed.');
  if (request.status !== 'completed') throw new HttpError(409, 'A review is available only after completion.');
  const existing = (await store.all('reviews')).find((review) => sameId(review.requestId, request._id));
  if (existing) throw new HttpError(409, 'Only one review can be submitted per completed request.');
  const revieweeId = request.acceptedHelperId;
  const review = await store.insert('reviews', { requestId: request._id, reviewerId: req.user._id, revieweeId, ...input });
  const reviewee = await store.get('users', revieweeId);
  await notify(store, revieweeId, {
    requestId: request._id,
    type: 'new_review',
    title: `${req.user.name} left you a ${input.rating}-star review`,
    body: request.title,
  });
  res.status(201).json({ review: publicReview(review, { reviewer: req.user, reviewee, request }) });
}));

router.post('/:id/reports', asyncHandler(async (req, res) => {
  const input = parseBody(reportSchema, req.body);
  const store = req.app.locals.store;
  const request = await getRequest(store, req.params.id);
  const acceptance = await store.findOne('acceptances', { requestId: request._id });
  // Deliberately use the retained acceptance record, not just the current status.
  if (!acceptance || !sameId(acceptance.helperId, req.user._id) || !sameId(acceptance.requesterId, request.requesterId)) {
    throw new HttpError(403, 'Only the helper who accepted this request can report it.');
  }
  const duplicate = (await store.all('reports')).find((report) => sameId(report.requestId, request._id) && sameId(report.reporterId, req.user._id));
  if (duplicate) throw new HttpError(409, 'You have already submitted a report for this request.');
  const report = await store.insert('reports', {
    requestId: request._id, reporterId: req.user._id, reportedUserId: request.requesterId,
    reason: input.reason, description: input.description, evidenceUrl: input.evidenceUrl, status: 'pending', adminDecision: null, adminNote: null,
  });
  const admins = (await store.all('users')).filter((user) => user.role === 'admin' && user.accountStatus === 'active');
  await Promise.all(admins.map((admin) => notify(store, admin._id, { requestId: request._id, type: 'new_report', title: 'A request needs moderation review', body: request.title })));
  res.status(201).json({ report: publicReport(report) });
}));

export default router;
