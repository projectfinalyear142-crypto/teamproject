import jwt from 'jsonwebtoken';
import { asyncHandler, HttpError, idOf } from '../utils/http.js';
import { privateUser } from '../utils/serializers.js';

const cookieName = 'helpgrid_token';
const secret = () => process.env.JWT_SECRET || 'helpgrid-development-only-secret-change-me';

function sessionCookieOptions(res) {
  const forwardedProtocol = res.req?.headers?.['x-forwarded-proto'];
  const secure = process.env.NODE_ENV === 'production' || res.req?.secure || forwardedProtocol === 'https';
  return {
    httpOnly: true,
    // Embedded HTTPS previews need cross-site iframe cookies; local HTTP stays Lax.
    sameSite: secure ? 'none' : 'lax',
    secure,
    path: '/',
  };
}

export function issueSession(res, user) {
  const token = jwt.sign({ sub: idOf(user), role: user.role || 'member' }, secret(), { expiresIn: '7d' });
  res.cookie(cookieName, token, { ...sessionCookieOptions(res), maxAge: 7 * 24 * 60 * 60 * 1000 });
  return token;
}

export function clearSession(res) {
  res.clearCookie(cookieName, sessionCookieOptions(res));
}

export const requireAuth = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization;
  const token = req.cookies?.[cookieName] || (header?.startsWith('Bearer ') ? header.slice(7) : null);
  if (!token) throw new HttpError(401, 'Please sign in to continue.');
  let payload;
  try { payload = jwt.verify(token, secret()); } catch { throw new HttpError(401, 'Your session has expired. Please sign in again.'); }
  const user = await req.app.locals.store.get('users', payload.sub);
  if (!user || user.accountStatus === 'suspended') throw new HttpError(401, 'This account is not active.');
  req.user = user;
  next();
});

export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return next(new HttpError(403, 'Administrator access is required.'));
  next();
}

export function sessionResponse(user) {
  return { user: privateUser(user) };
}
