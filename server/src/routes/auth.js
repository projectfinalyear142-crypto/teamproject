import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { asyncHandler, HttpError, parseBody } from '../utils/http.js';
import { privateUser, publicCommunity } from '../utils/serializers.js';
import { issueSession, clearSession, requireAuth, sessionResponse } from '../middleware/auth.js';
import { loginSchema, registerSchema } from '../validators.js';
import { communityForUser, locationForUser, residentialLocationForUser } from '../services/domain.js';
import { resolveCommunitySelection } from '../services/location.js';

const router = Router();
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 40, standardHeaders: 'draft-7', legacyHeaders: false });

router.post('/register', asyncHandler(async (req, res) => {
  const input = parseBody(registerSchema, req.body);
  const store = req.app.locals.store;
  const email = input.email.toLowerCase();
  if (await store.findOne('users', { email })) throw new HttpError(409, 'An account with this email already exists.');
  const passwordHash = await bcrypt.hash(input.password, 12);
  let user;
  let community;
  let privateLocation;
  let selection;
  try {
    user = await store.insert('users', {
      name: input.name, email, passwordHash, role: 'member', areaLabel: input.areaLabel || 'Your neighbourhood',
      contributions: input.contributions, accountStatus: 'active',
    });
    selection = await resolveCommunitySelection(store, user._id, input);
    community = selection.community;
    privateLocation = await store.insert('privateLocations', {
      userId: user._id, latitude: selection.center.latitude, longitude: selection.center.longitude,
      precision: selection.precision, updatedAt: new Date(),
    });
    user = await store.update('users', user._id, { communityId: community._id, areaLabel: selection.areaLabel });
  } catch (error) {
    // Best-effort cleanup keeps a failed registration from leaving half a community.
    if (user?._id) {
      if (privateLocation?._id) await store.remove('privateLocations', privateLocation._id).catch(() => {});
      if (selection?.created && community?._id) {
        const otherMember = await store.findOne('users', { communityId: community._id }).catch(() => null);
        if (!otherMember) await store.remove('communities', community._id).catch(() => {});
      }
      await store.remove('users', user._id).catch(() => {});
    }
    throw error;
  }
  const sessionToken = issueSession(res, user);
  res.status(201).json({ ...sessionResponse(user), community: publicCommunity(community), sessionToken });
}));

router.post('/login', loginLimiter, asyncHandler(async (req, res) => {
  const input = parseBody(loginSchema, req.body);
  const store = req.app.locals.store;
  const user = await store.findOne('users', { email: input.email.toLowerCase() });
  if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) throw new HttpError(401, 'Email or password is incorrect.');
  if (user.accountStatus === 'suspended') throw new HttpError(403, 'This account is suspended. Contact the moderation team.');
  const community = await communityForUser(store, user._id);
  if (!community) throw new HttpError(409, 'Your community is unavailable. Please contact support; a duplicate was not created.');
  const sessionToken = issueSession(res, user);
  res.json({ ...sessionResponse(user), community: publicCommunity(community), sessionToken });
}));

router.post('/logout', (req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const [community, location, residentialLocation] = await Promise.all([
    communityForUser(store, req.user._id),
    locationForUser(store, req.user._id),
    residentialLocationForUser(store, req.user._id),
  ]);
  res.json({ user: privateUser(req.user), community: publicCommunity(community), locationReady: Boolean(location), residentialLocationReady: Boolean(residentialLocation) });
}));

export default router;
