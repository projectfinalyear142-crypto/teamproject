import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { DEMO_PASSWORD } from './constants.js';
import { notify, notifyEligibleHelpers } from './services/domain.js';
import { findOrCreateIndividualCommunity, findOrCreateLocalityCommunity, resolveLocality } from './services/location.js';

// Coordinates are synthetic demo points around Bengaluru, not residential addresses.
const demoUsers = [
  { key: 'asha', name: 'Asha Rao', email: 'asha@helpgrid.demo', areaLabel: 'Indiranagar, Bangalore', communityType: 'locality', latitude: 12.97160, longitude: 77.64100, contributions: { skilled: { enabled: false, skills: [] }, general: false } },
  { key: 'arjun', name: 'Arjun Mehta', email: 'arjun@helpgrid.demo', areaLabel: 'Indiranagar, Bangalore', communityType: 'locality', latitude: 12.97245, longitude: 77.64200, contributions: { skilled: { enabled: true, skills: ['Plumbing', 'Electrical work', 'Computer assistance', 'Teaching'] }, general: true } },
  { key: 'meera', name: 'Meera Iyer', email: 'meera@helpgrid.demo', areaLabel: 'Indiranagar, Bangalore', communityType: 'locality', latitude: 12.97055, longitude: 77.64000, contributions: { skilled: { enabled: false, skills: [] }, general: true } },
  { key: 'kabir', name: 'Kabir Singh', email: 'kabir@helpgrid.demo', areaLabel: 'North demo neighbourhood', latitude: 12.98000, longitude: 77.60400, contributions: { skilled: { enabled: true, skills: ['Gardening', 'Carpentry'] }, general: true } },
  { key: 'farah', name: 'Farah Khan', email: 'farah@helpgrid.demo', areaLabel: 'Outer demo neighbourhood', latitude: 13.01000, longitude: 77.64000, contributions: { skilled: { enabled: true, skills: ['Plumbing'] }, general: true } },
  { key: 'admin', name: 'HelpGrid Moderator', email: 'admin@helpgrid.demo', areaLabel: 'Moderation workspace', latitude: 12.97160, longitude: 77.59460, role: 'admin', contributions: { skilled: { enabled: false, skills: [] }, general: false } },
];

export async function seedStore(store) {
  const existing = await store.all('users');
  if (existing.length) return false;
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);
  const users = {};
  for (const demo of demoUsers) {
    let user = await store.findOne('users', { email: demo.email });
    if (user) { users[demo.key] = user; continue; }
    try {
      user = await store.insert('users', {
        name: demo.name, email: demo.email, passwordHash, role: demo.role || 'member', areaLabel: demo.areaLabel,
        contributions: demo.contributions, accountStatus: 'active',
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
      user = await store.findOne('users', { email: demo.email });
    }
    let community;
    if (demo.communityType === 'locality') {
      const candidate = await resolveLocality('demo-indiranagar|bangalore|india', 'Indiranagar');
      community = (await findOrCreateLocalityCommunity(store, candidate)).community;
    } else {
      community = (await findOrCreateIndividualCommunity(store, user._id, { latitude: demo.latitude, longitude: demo.longitude }, demo.areaLabel)).community;
    }
    // Demo users have synthetic GPS points so the consent workflow can be tested.
    await store.insert('privateLocations', { userId: user._id, latitude: demo.latitude, longitude: demo.longitude, precision: 'gps', updatedAt: new Date() });
    user = await store.update('users', user._id, { communityId: community._id, areaLabel: community.areaLabel });
    users[demo.key] = user;
  }

  if ((await store.all('requests')).length) return false;
  const makeRequest = async (requester, values) => {
    const existingRequest = await store.findOne('requests', { title: values.title });
    if (existingRequest) return existingRequest;
    return store.insert('requests', {
      requesterId: users[requester]._id, communityId: users[requester].communityId, status: 'open', categorySource: 'fallback',
      classificationConfidence: 0.88, urgency: 'Normal', requiredSkills: [], generalTasks: '', imageUrl: '', duplicateFlag: false,
      expiresAt: new Date(Date.now() + 30 * 86400000), ...values,
    });
  };

  const tap = await makeRequest('asha', {
    title: 'Leaking kitchen tap', description: 'The kitchen tap has been dripping since yesterday. I have a small wrench but need someone with plumbing experience to help fix it.',
    category: 'Plumbing', requiredSkills: ['Plumbing'], requestType: 'Skilled Assistance', urgency: 'High',
  });
  const shelf = await makeRequest('asha', {
    title: 'A hand moving a bookshelf', description: 'I need help moving a lightweight bookshelf from the living room to the study. It should take about twenty minutes.',
    category: 'Household assistance', requestType: 'General Assistance', urgency: 'Normal',
  });
  const laptop = await makeRequest('asha', {
    title: 'Laptop setup for my parents', description: 'Looking for help setting up a new laptop, connecting it to Wi-Fi, and showing my parents the basics.',
    category: 'Technology assistance', requiredSkills: ['Computer assistance'], requestType: 'Skilled Assistance', status: 'accepted',
    acceptedHelperId: users.arjun._id, acceptedAt: new Date(Date.now() - 3600000),
  });
  await store.insert('acceptances', { requestId: laptop._id, requesterId: users.asha._id, helperId: users.arjun._id, acceptedAt: laptop.acceptedAt });
  await notify(store, users.asha._id, { requestId: laptop._id, type: 'request_accepted', title: 'Arjun accepted your request', body: laptop.title });
  await store.insert('messages', { requestId: laptop._id, senderId: users.asha._id, recipientId: users.arjun._id, content: 'Thank you for accepting. Would Saturday morning work for you?' });
  await store.insert('messages', { requestId: laptop._id, senderId: users.arjun._id, recipientId: users.asha._id, content: 'Saturday morning works well. I will bring the setup checklist.' });

  const groceries = await makeRequest('asha', {
    title: 'Help carrying groceries', description: 'I need a hand carrying a few grocery bags from the entrance to my kitchen. The lift is working.',
    category: 'Errands and daily assistance', requestType: 'General Assistance', status: 'completed',
    acceptedHelperId: users.meera._id, acceptedAt: new Date(Date.now() - 3 * 86400000), completedAt: new Date(Date.now() - 2 * 86400000),
    outcome: 'assistance_provided',
  });
  await store.insert('acceptances', { requestId: groceries._id, requesterId: users.asha._id, helperId: users.meera._id, acceptedAt: groceries.acceptedAt });
  await store.insert('reviews', { requestId: groceries._id, reviewerId: users.asha._id, revieweeId: users.meera._id, rating: 5, comment: 'Meera was kind, punctual, and very helpful.' });
  await store.insert('reports', {
    requestId: groceries._id, reporterId: users.meera._id, reportedUserId: users.asha._id, reason: 'help_not_needed',
    description: 'When I arrived, the requester said the groceries had already been carried inside. I am recording the outcome for review.',
    status: 'pending', adminDecision: null, adminNote: null,
  });

  const outside = await makeRequest('farah', {
    title: 'Bicycle puncture repair', description: 'My bicycle has a puncture and I need help replacing the inner tube.',
    category: 'Vehicle assistance', requiredSkills: ['Vehicle repair'], requestType: 'Skilled Assistance',
  });
  await notifyEligibleHelpers(store, tap);
  await notifyEligibleHelpers(store, shelf);
  await notifyEligibleHelpers(store, outside);

  const drill = await store.insert('resources', {
    ownerId: users.asha._id, communityId: users.asha.communityId, title: 'Cordless drill to lend',
    description: 'A compact cordless drill with a small set of bits. Available for a weekend borrow; please return it clean.',
    category: 'Tools', resourceType: 'offer', handoverPreference: 'community_landmark', landmarkName: 'Indiranagar 12th Main Park Gate', landmarkTiming: 'Weekends 9 AM - 6 PM', status: 'available', imageUrl: '',
  });
  const books = await store.insert('resources', {
    ownerId: users.meera._id, communityId: users.meera.communityId, title: 'Beginner gardening books',
    description: 'Two introductory books about balcony gardening. Happy to lend them for a few weeks.',
    category: 'Books', resourceType: 'offer', handoverPreference: 'community_landmark', landmarkName: 'Indiranagar Metro Gate', landmarkTiming: 'Evenings 6 - 8 PM', status: 'available', imageUrl: '',
  });
  await store.insert('resources', {
    ownerId: users.arjun._id, communityId: users.arjun.communityId, title: 'Six-foot step ladder',
    description: 'Sturdy six-foot ladder available to borrow for an afternoon.',
    category: 'Household items', resourceType: 'offer', handoverPreference: 'residential_pickup', status: 'available', imageUrl: '',
  });
  await notify(store, users.asha._id, { resourceId: drill._id, type: 'resource_tip', title: 'Resource sharing is separate', body: 'Offer an item without changing your help preferences.' });
  await notify(store, users.meera._id, { resourceId: books._id, type: 'resource_tip', title: 'A safe handover matters', body: 'Meet in a public place and agree on return details before sharing.' });
  return true;
}

if (process.argv[1]?.endsWith('/seed.js')) {
  const { config } = await import('dotenv');
  config();
  const { connectStore } = await import('./config/db.js');
  const store = await connectStore();
  if (store.mode === 'mongodb' && process.env.SEED_DEMO_DATA !== 'true') {
    console.log('[HelpGrid] MongoDB seed skipped. Set SEED_DEMO_DATA=true to opt in.');
  } else {
    const seeded = await seedStore(store);
    console.log(seeded ? '[HelpGrid] Demo data seeded.' : '[HelpGrid] Data already exists; seed skipped.');
  }
  await mongoose.disconnect();
}
