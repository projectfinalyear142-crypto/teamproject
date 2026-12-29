export const COMMUNITY_RADIUS_METERS = 2000;

export const CATEGORIES = [
  'Plumbing',
  'Electrical',
  'Vehicle assistance',
  'Household assistance',
  'Education',
  'Errands and daily assistance',
  'Gardening',
  'Technology assistance',
  'Cooking and food assistance',
  'Other',
];

export const AI_CATEGORIES = [
  'Household Assistance',
  'Education & Tutoring',
  'Electrical Assistance',
  'Plumbing Assistance',
  'Repair & Maintenance',
  'Technical Assistance',
  'Daily Living Assistance',
  'Other / Needs Review',
];

export const LEGACY_TO_AI_CATEGORY = {
  Plumbing: 'Plumbing Assistance',
  Electrical: 'Electrical Assistance',
  'Vehicle assistance': 'Repair & Maintenance',
  'Household assistance': 'Household Assistance',
  Education: 'Education & Tutoring',
  'Errands and daily assistance': 'Daily Living Assistance',
  Gardening: 'Repair & Maintenance',
  'Technology assistance': 'Technical Assistance',
  'Cooking and food assistance': 'Daily Living Assistance',
  Other: 'Other / Needs Review',
};

export const REQUEST_TYPES = ['Skilled Assistance', 'General Assistance', 'Both'];
export const URGENCIES = ['Low', 'Normal', 'High', 'Urgent'];
export const REQUEST_STATUSES = ['open', 'accepted', 'in_progress', 'completed', 'cancelled', 'expired'];
export const REPORT_REASONS = ['fake_request', 'misleading_description', 'help_not_needed', 'inappropriate_behaviour', 'other'];
export const RESOURCE_CATEGORIES = ['Tools', 'Books', 'Household items', 'Garden', 'Technology', 'Other'];

export const CATEGORY_SKILLS = {
  Plumbing: ['Plumbing'],
  Electrical: ['Electrical work'],
  'Vehicle assistance': ['Vehicle repair'],
  'Household assistance': [],
  Education: ['Teaching'],
  'Errands and daily assistance': [],
  Gardening: ['Gardening'],
  'Technology assistance': ['Computer assistance'],
  'Cooking and food assistance': ['Cooking'],
  Other: [],
};

export const DEMO_PASSWORD = 'HelpGrid123!';
