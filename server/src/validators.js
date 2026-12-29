import { z } from 'zod';
import { CATEGORIES, REPORT_REASONS, REQUEST_TYPES, RESOURCE_CATEGORIES, URGENCIES } from './constants.js';

const optionalUrl = z.string().trim().max(1000).refine((v) => !v || /^https?:\/\//i.test(v), 'Use an http(s) URL.').optional().default('');
const optionalImageUrl = z.string().trim().max(1000).refine(
  (v) => !v || /^https?:\/\//i.test(v) || /^\/api\/uploads\/(requests|resources|general)\/[a-zA-Z0-9._-]+$/.test(v),
  'Upload a valid image or provide an http(s) image URL.',
).optional().default('');
const coordinate = (min, max) => z.preprocess((value) => value === null || value === '' ? undefined : value,
  z.coerce.number().finite().min(min).max(max).optional());
const coordinates = {
  latitude: coordinate(-90, 90),
  longitude: coordinate(-180, 180),
};
const locationSelection = {
  ...coordinates,
  locationMethod: z.enum(['locality', 'gps']).optional().default('gps'),
  localityPlaceId: z.string().trim().max(120).optional(),
  localityQuery: z.string().trim().max(180).optional(),
};
function validateLocationSelection(value, context) {
  if (value.locationMethod === 'gps' && (value.latitude === undefined || value.longitude === undefined)) {
    context.addIssue({ code: 'custom', path: ['latitude'], message: 'Use My Current Location or select a recognized locality.' });
  }
  if (value.locationMethod === 'locality' && !value.localityPlaceId) {
    context.addIssue({ code: 'custom', path: ['localityPlaceId'], message: 'Select a specific locality from the search results.' });
  }
}
const skill = z.string().trim().min(1).max(60);
const contributions = z.object({
  skilled: z.object({ enabled: z.boolean().default(false), skills: z.array(skill).max(20).default([]) }).default({ enabled: false, skills: [] }),
  general: z.boolean().default(false),
}).default({ skilled: { enabled: false, skills: [] }, general: false });

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(72),
  areaLabel: z.string().trim().max(180).optional().default('Your neighbourhood'),
  ...locationSelection,
  contributions,
}).superRefine(validateLocationSelection);

export const loginSchema = z.object({ email: z.string().trim().email(), password: z.string().min(1).max(72) });
export const contributionsSchema = contributions;
export const locationSchema = z.object({ ...locationSelection, confirm: z.literal(true), areaLabel: z.string().trim().max(180).optional() }).superRefine(validateLocationSelection);
export const residentialLocationSchema = z.object({
  address: z.string().trim().max(300).optional().default(''),
  notes: z.string().trim().max(300).optional().default(''),
  latitude: coordinate(-90, 90),
  longitude: coordinate(-180, 180),
}).superRefine((value, context) => {
  const hasLat = value.latitude !== undefined;
  const hasLon = value.longitude !== undefined;
  if (hasLat !== hasLon) {
    context.addIssue({ code: 'custom', path: ['latitude'], message: 'Both latitude and longitude are required when attaching coordinates.' });
  }
  if (!value.address && !(hasLat && hasLon)) {
    context.addIssue({ code: 'custom', path: ['address'], message: 'Enter your exact residential pickup address or attach GPS coordinates.' });
  }
});
export const classifySchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(2000),
  requestType: z.enum(REQUEST_TYPES).optional(),
  requiredSkills: z.array(skill).max(8).optional().default([]),
});
export const requestSchema = z.object({
  title: z.string().trim().min(5).max(120),
  description: z.string().trim().min(10).max(2000),
  category: z.enum(CATEGORIES).optional(),
  requiredSkills: z.array(skill).max(8).optional().default([]),
  categorySource: z.enum(['ai', 'fallback', 'user']).optional().default('user'),
  classificationConfidence: z.coerce.number().min(0).max(1).optional().default(0),
  requestType: z.enum(REQUEST_TYPES).optional(),
  generalTasks: z.string().trim().max(500).optional().default(''),
  urgency: z.enum(URGENCIES).optional().default('Normal'),
  imageUrl: optionalImageUrl,
});
export const requestUpdateSchema = z.object({
  title: z.string().trim().min(5).max(120).optional(),
  description: z.string().trim().min(10).max(2000).optional(),
  requiredSkills: z.array(skill).max(8).optional(),
  generalTasks: z.string().trim().max(500).optional(),
  urgency: z.enum(URGENCIES).optional(),
});
export const statusSchema = z.object({
  status: z.enum(['in_progress', 'completed', 'cancelled']),
  outcome: z.string().trim().max(80).optional().default(''),
  cancellationReason: z.string().trim().max(500).optional().default(''),
});
export const cancelSchema = z.object({
  cancellationReason: z.string().trim().max(500).optional().default(''),
});
export const consentSchema = z.object({ consentGiven: z.literal(true), expiresAt: z.coerce.date().optional() });
export const messageSchema = z.object({ content: z.string().trim().min(1).max(2000) });
export const reviewSchema = z.object({ rating: z.coerce.number().int().min(1).max(5), comment: z.string().trim().max(1000).optional().default('') });
export const reportSchema = z.object({ reason: z.enum(REPORT_REASONS), description: z.string().trim().min(10).max(2000), evidenceUrl: optionalUrl });
const resourceBaseSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(1500),
  category: z.enum(RESOURCE_CATEGORIES).optional().default('Other'),
  imageUrl: optionalImageUrl,
  images: z.array(optionalImageUrl.refine(Boolean, 'Upload a valid image or provide an http(s) URL.')).max(6).optional().default([]),
  handoverPreference: z.enum(['community_landmark', 'residential_pickup']).optional().default('community_landmark'),
  landmarkName: z.string().trim().max(160).optional().default(''),
  landmarkTiming: z.string().trim().max(160).optional().default(''),
  landmarkInstructions: z.string().trim().max(500).optional().default(''),
});
export const resourceSchema = resourceBaseSchema.superRefine((value, context) => {
  if (value.handoverPreference === 'community_landmark' && !value.landmarkName) {
    context.addIssue({ code: 'custom', path: ['landmarkName'], message: 'Enter a public community landmark or meeting point.' });
  }
});
export const resourcePatchSchema = z.object({
  title: z.string().trim().min(3).max(120).optional(),
  description: z.string().trim().min(10).max(1500).optional(),
  category: z.enum(RESOURCE_CATEGORIES).optional(),
  imageUrl: optionalImageUrl.optional(),
  images: z.array(optionalImageUrl.refine(Boolean, 'Upload a valid image or provide an http(s) URL.')).max(6).optional(),
  handoverPreference: z.enum(['community_landmark', 'residential_pickup']).optional(),
  landmarkName: z.string().trim().max(160).optional(),
  landmarkTiming: z.string().trim().max(160).optional(),
  landmarkInstructions: z.string().trim().max(500).optional(),
});
export const interestSchema = z.object({ message: z.string().trim().max(500).optional().default('') });
export const resourceLocationConsentSchema = z.object({
  confirm: z.literal(true),
  expiresAt: z.coerce.date().optional(),
});
export const adminDecisionSchema = z.object({ action: z.enum(['dismiss', 'request_clarification', 'warn', 'remove_request', 'suspend_user']), note: z.string().trim().min(3).max(2000) });
export const adminRequestSchema = z.object({ action: z.enum(['remove', 'restore']), note: z.string().trim().min(3).max(2000) });
