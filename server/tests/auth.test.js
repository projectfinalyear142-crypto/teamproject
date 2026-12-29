import test from 'node:test';
import assert from 'node:assert/strict';
import { clearSession, issueSession } from '../src/middleware/auth.js';
import { User } from '../src/models/index.js';

function response(protocol = 'http') {
  return {
    req: { secure: protocol === 'https', headers: protocol === 'https' ? { 'x-forwarded-proto': 'https' } : {} },
    cookie(name, token, options) { this.options = options; },
    clearCookie(name, options) { this.options = options; },
  };
}

test('Local HTTP sessions retain SameSite=Lax without Secure', () => {
  const res = response('http');
  const token = issueSession(res, { _id: 'local-user', role: 'member' });
  assert.equal(typeof token, 'string');
  assert.equal(res.options.sameSite, 'lax');
  assert.equal(res.options.secure, false);
  assert.equal(res.options.httpOnly, true);
});

test('HTTPS preview sessions allow iframe cookies with Secure', () => {
  const res = response('https');
  issueSession(res, { _id: 'preview-user', role: 'member' });
  assert.equal(res.options.sameSite, 'none');
  assert.equal(res.options.secure, true);
  clearSession(res);
  assert.equal(res.options.sameSite, 'none');
  assert.equal(res.options.secure, true);
});

test('User model accepts Nominatim areaLabel values up to 180 characters', async () => {
  const user = new User({
    name: 'Test Member',
    email: 'member@example.com',
    passwordHash: 'hash',
    areaLabel: 'Indiranagar, Jogpalya, Bengaluru, Bangalore East, Bengaluru Urban, Karnataka, 560038, India'.padEnd(180, 'x'),
  });
  await user.validate();
});
