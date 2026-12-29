import mongoose from 'mongoose';
import { AI_CATEGORIES, CATEGORIES, REQUEST_TYPES, REQUEST_STATUSES, REPORT_REASONS, RESOURCE_CATEGORIES, URGENCIES } from '../constants.js';

const { Schema, model } = mongoose;
const point = {
  latitude: { type: Number, required: true, min: -90, max: 90 },
  longitude: { type: Number, required: true, min: -180, max: 180 },
};
const timestamps = { timestamps: true };

const User = model('User', new Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['member', 'admin'], default: 'member' },
  areaLabel: { type: String, default: 'Your neighbourhood', maxlength: 180 },
  contributions: {
    skilled: {
      enabled: { type: Boolean, default: false },
      skills: [{ type: String, trim: true, maxlength: 60 }],
    },
    general: { type: Boolean, default: false },
  },
  communityId: { type: Schema.Types.ObjectId, ref: 'Community' },
  accountStatus: { type: String, enum: ['active', 'suspended'], default: 'active' },
}, timestamps));

const CommunitySchema = new Schema({
  communityType: { type: String, enum: ['locality', 'individual'], default: 'individual', index: true },
  ownerId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  localityKey: { type: String, maxlength: 240 },
  localityName: { type: String, default: null, maxlength: 120 },
  city: { type: String, default: null, maxlength: 100 },
  center: { type: point, required: true },
  boundary: { type: Schema.Types.Mixed, default: null },
  boundarySource: { type: String, default: 'gps-radius', maxlength: 60 },
  geocodeSource: { type: String, default: 'browser-geolocation', maxlength: 60 },
  geocodePlaceId: { type: String, default: null, maxlength: 100 },
  radiusMeters: { type: Number, default: 2000, min: 1, max: 2000 },
  areaLabel: { type: String, default: 'Your neighbourhood', maxlength: 180 },
}, timestamps);
CommunitySchema.index({ localityKey: 1 }, { unique: true, partialFilterExpression: { localityKey: { $type: 'string' } } });
CommunitySchema.index({ ownerId: 1 }, { unique: true, partialFilterExpression: { communityType: 'individual' } });
const Community = model('Community', CommunitySchema);

const PrivateLocation = model('PrivateLocation', new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  ...point,
  precision: { type: String, enum: ['gps', 'locality_center'], default: 'gps' },
  updatedAt: { type: Date, default: Date.now },
}));

const PrivateResidentialLocation = model('PrivateResidentialLocation', new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  address: { type: String, trim: true, maxlength: 300, default: '' },
  notes: { type: String, trim: true, maxlength: 300, default: '' },
  latitude: { type: Number, min: -90, max: 90, default: null },
  longitude: { type: Number, min: -180, max: 180, default: null },
  updatedAt: { type: Date, default: Date.now },
}));

const Request = model('Request', new Schema({
  requesterId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  communityId: { type: Schema.Types.ObjectId, ref: 'Community', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, required: true, trim: true, maxlength: 2000 },
  category: { type: String, enum: CATEGORIES, required: true },
  requiredSkills: [{ type: String, trim: true, maxlength: 60 }],
  categorySource: { type: String, enum: ['ai', 'fallback', 'user'], default: 'user' },
  classificationConfidence: { type: Number, min: 0, max: 1, default: 0 },
  aiClassification: {
    category: { type: String, enum: AI_CATEGORIES, default: 'Other / Needs Review' },
    keywords: [{ type: String, trim: true, maxlength: 60 }],
    confidence: { type: Number, min: 0, max: 1, default: 0 },
    source: { type: String, enum: ['ai', 'fallback'], default: 'fallback' },
    reason: { type: String, maxlength: 300, default: '' },
    classifiedAt: { type: Date, default: null },
  },
  requestType: { type: String, enum: REQUEST_TYPES, required: true },
  generalTasks: { type: String, maxlength: 500, default: '' },
  urgency: { type: String, enum: URGENCIES, default: 'Normal' },
  status: { type: String, enum: REQUEST_STATUSES, default: 'open', index: true },
  acceptedHelperId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  acceptedAt: Date,
  completedAt: Date,
  cancelledAt: Date,
  cancellationReason: { type: String, maxlength: 500, default: '' },
  expiresAt: Date,
  imageUrl: { type: String, maxlength: 1000, default: '' },
  duplicateFlag: { type: Boolean, default: false },
  outcome: { type: String, maxlength: 80, default: '' },
}, timestamps));

const Acceptance = model('Acceptance', new Schema({
  requestId: { type: Schema.Types.ObjectId, ref: 'Request', required: true, unique: true, index: true },
  requesterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  helperId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  acceptedAt: { type: Date, default: Date.now },
}, timestamps));

const LocationConsent = model('LocationConsent', new Schema({
  requestId: { type: Schema.Types.ObjectId, ref: 'Request', required: true, unique: true, index: true },
  requesterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  helperId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  consentGiven: { type: Boolean, default: false },
  sharedAt: Date,
  expiresAt: Date,
  revokedAt: Date,
}, timestamps));

const LocationAccessAudit = model('LocationAccessAudit', new Schema({
  requestId: { type: Schema.Types.ObjectId, ref: 'Request' },
  resourceId: { type: Schema.Types.ObjectId, ref: 'Resource' },
  interestId: { type: Schema.Types.ObjectId, ref: 'ResourceInterest' },
  requesterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  helperId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  action: { type: String, enum: ['granted', 'viewed', 'revoked'], required: true },
  createdAt: { type: Date, default: Date.now },
}));

const Resource = model('Resource', new Schema({
  ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  communityId: { type: Schema.Types.ObjectId, ref: 'Community', required: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, required: true, trim: true, maxlength: 1500 },
  category: { type: String, enum: RESOURCE_CATEGORIES, default: 'Other' },
  imageUrl: { type: String, maxlength: 1000, default: '' },
  images: [{ type: String, maxlength: 1000 }],
  handoverPreference: { type: String, enum: ['community_landmark', 'residential_pickup'], default: 'community_landmark' },
  landmarkName: { type: String, trim: true, maxlength: 160, default: '' },
  landmarkTiming: { type: String, trim: true, maxlength: 160, default: '' },
  landmarkInstructions: { type: String, trim: true, maxlength: 500, default: '' },
  resourceType: { type: String, enum: ['offer', 'request'], default: 'offer' },
  status: {
    type: String,
    enum: ['open', 'available', 'interested', 'completed'],
    default: 'available',
  },
  completedAt: Date,
  currentInterestId: { type: Schema.Types.ObjectId, ref: 'ResourceInterest', default: null },
  currentInterestedUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, timestamps));

const ResourceInterest = model('ResourceInterest', new Schema({
  resourceId: { type: Schema.Types.ObjectId, ref: 'Resource', required: true, index: true },
  interestedUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  message: { type: String, maxlength: 500, default: '' },
  status: {
    type: String,
    enum: ['interested', 'withdrawn', 'completed'],
    default: 'interested',
  },
  withdrawnAt: Date,
  completedAt: Date,
}, timestamps));

const ResourceLocationConsent = model('ResourceLocationConsent', new Schema({
  resourceId: { type: Schema.Types.ObjectId, ref: 'Resource', required: true, index: true },
  interestId: { type: Schema.Types.ObjectId, ref: 'ResourceInterest', required: true, unique: true, index: true },
  ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  interestedUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  consentGiven: { type: Boolean, default: false },
  sharedAt: Date,
  expiresAt: Date,
  revokedAt: Date,
}, timestamps));

const Message = model('Message', new Schema({
  requestId: { type: Schema.Types.ObjectId, ref: 'Request', required: true, index: true },
  senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  content: { type: String, required: true, trim: true, maxlength: 2000 },
  readAt: Date,
}, timestamps));

const Notification = model('Notification', new Schema({
  recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  requestId: { type: Schema.Types.ObjectId, ref: 'Request' },
  resourceId: { type: Schema.Types.ObjectId, ref: 'Resource' },
  interestId: { type: Schema.Types.ObjectId, ref: 'ResourceInterest' },
  actionType: { type: String, maxlength: 60, default: '' },
  type: { type: String, required: true, maxlength: 60 },
  title: { type: String, required: true, maxlength: 140 },
  body: { type: String, default: '', maxlength: 500 },
  readAt: Date,
}, timestamps));

const Review = model('Review', new Schema({
  requestId: { type: Schema.Types.ObjectId, ref: 'Request', required: true, index: true },
  reviewerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  revieweeId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  rating: { type: Number, required: true, min: 1, max: 5 },
  comment: { type: String, maxlength: 1000, default: '' },
}, timestamps));

const Report = model('Report', new Schema({
  requestId: { type: Schema.Types.ObjectId, ref: 'Request', required: true, index: true },
  reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  reportedUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  reason: { type: String, enum: REPORT_REASONS, required: true },
  description: { type: String, required: true, trim: true, maxlength: 2000 },
  evidenceUrl: { type: String, maxlength: 1000, default: '' },
  status: { type: String, enum: ['pending', 'under_review', 'dismissed', 'action_taken'], default: 'pending' },
  adminDecision: { type: String, default: null, maxlength: 80 },
  adminNote: { type: String, default: null, maxlength: 2000 },
}, timestamps));

const ModerationHistory = model('ModerationHistory', new Schema({
  reportId: { type: Schema.Types.ObjectId, ref: 'Report' },
  requestId: { type: Schema.Types.ObjectId, ref: 'Request' },
  actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  action: { type: String, required: true, maxlength: 80 },
  note: { type: String, default: '', maxlength: 2000 },
  createdAt: { type: Date, default: Date.now },
}));

export const Models = {
  users: User,
  communities: Community,
  privateLocations: PrivateLocation,
  privateResidentialLocations: PrivateResidentialLocation,
  requests: Request,
  acceptances: Acceptance,
  locationConsents: LocationConsent,
  locationAccessAudits: LocationAccessAudit,
  resources: Resource,
  resourceInterests: ResourceInterest,
  resourceLocationConsents: ResourceLocationConsent,
  messages: Message,
  notifications: Notification,
  reviews: Review,
  reports: Report,
  moderationHistory: ModerationHistory,
};

export { User, Community, PrivateLocation, PrivateResidentialLocation, Request, Acceptance, LocationConsent, Resource, Message, Notification, Review, Report };
