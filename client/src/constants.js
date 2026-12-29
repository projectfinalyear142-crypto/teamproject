export const CATEGORIES = ['Plumbing', 'Electrical', 'Vehicle assistance', 'Household assistance', 'Education', 'Errands and daily assistance', 'Gardening', 'Technology assistance', 'Cooking and food assistance', 'Other'];
export const CATEGORY_SKILLS = { Plumbing: ['Plumbing'], Electrical: ['Electrical work'], 'Vehicle assistance': ['Vehicle repair'], 'Household assistance': [], Education: ['Teaching'], 'Errands and daily assistance': [], Gardening: ['Gardening'], 'Technology assistance': ['Computer assistance'], 'Cooking and food assistance': ['Cooking'], Other: [] };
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
export const AI_CATEGORY_META = {
  'Household Assistance': {
    description: 'Moving furniture, lifting items, home organization, and domestic help.',
    slug: 'household-assistance',
  },
  'Education & Tutoring': {
    description: 'Mathematics, studying, homework support, exam prep, and tutoring.',
    slug: 'education-tutoring',
  },
  'Electrical Assistance': {
    description: 'Switches, sockets, lighting, wiring, fans, and home power issues.',
    slug: 'electrical-assistance',
  },
  'Plumbing Assistance': {
    description: 'Leaking taps, clogged drains, pipes, sinks, and water fixtures.',
    slug: 'plumbing-assistance',
  },
  'Repair & Maintenance': {
    description: 'Door hinges, carpentry fixes, bicycle/vehicle repairs, and yard upkeep.',
    slug: 'repair-maintenance',
  },
  'Technical Assistance': {
    description: 'Laptop setup, Wi-Fi troubleshooting, printers, software, and devices.',
    slug: 'technical-assistance',
  },
  'Daily Living Assistance': {
    description: 'Grocery runs, errands, elder support, pharmacy pickups, and meals.',
    slug: 'daily-living-assistance',
  },
  'Other / Needs Review': {
    description: 'Requests with general or unclear details awaiting closer review.',
    slug: 'other-needs-review',
  },
};
export const RESOURCE_CATEGORIES = ['Tools', 'Books', 'Household items', 'Garden', 'Technology', 'Other'];
export const DEMO_PASSWORD = 'HelpGrid123!';
export const DEMO_ACCOUNTS = [
  { name: 'Asha Rao', email: 'asha@helpgrid.demo', role: 'Requester', description: 'Post requests and share resources' },
  { name: 'Arjun Mehta', email: 'arjun@helpgrid.demo', role: 'Skilled helper', description: 'Accept skilled and general requests' },
  { name: 'Meera Iyer', email: 'meera@helpgrid.demo', role: 'General helper', description: 'Help with everyday tasks' },
  { name: 'HelpGrid Moderator', email: 'admin@helpgrid.demo', role: 'Admin', description: 'Review reports and moderation history' },
];
