// session.test.js – each sign-in is a server-side session: unique token, stored as a hash,
// one per account, ended by signing out, and ended after a day without activity.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { SKIP, start, stop, call, login, assertError, tokenFrom, rememberCsrf, PASSWORD, DOMAIN } from './helpers.js';

const EMAIL = `session.patient${DOMAIN}`;
const signIn = async (remember = false) => {
  const r = await call('POST', '/auth/login', { body: { email: EMAIL, password: PASSWORD, remember } });
  assert.equal(r.status, 200, r.text);
  const token = tokenFrom(r);
  rememberCsrf(token, r.body.csrfToken);
  return token;
};
const DAY = 24 * 60 * 60 * 1000;

describe('sign-in sessions', { skip: SKIP }, () => {
  let prisma;
  const row = () => prisma.user.findUnique({ where: { email: EMAIL }, select: { id: true, sessionId: true, sessionLastSeenAt: true, status: true } });
  before(async () => { prisma = await start(); });
  after(async () => {
    await prisma.user.update({ where: { email: EMAIL }, data: { status: 'active', statusReason: null } });
    await stop();
  });

  test('every sign-in gets a unique token tied to a new session; only its hash is stored', async () => {
    const a = jwt.decode(await signIn());
    const stored = (await row()).sessionId;
    const b = jwt.decode(await signIn());
    assert.ok(a.jti && b.jti && a.jti !== b.jti, 'unique jti');
    assert.ok(a.sid && b.sid && a.sid !== b.sid, 'new session id each time');
    assert.ok(a.sid.length >= 40, '256-bit session id');
    const now = (await row()).sessionId;
    assert.match(now, /^[0-9a-f]{64}$/);
    assert.notEqual(now, stored);
    assert.ok(!now.includes(b.sid), 'the session id itself is not stored');
  });

  test('signing in again signs out the previous device → 401 AUTH_SESSION_REPLACED', async () => {
    const first = await signIn();
    assert.equal((await call('GET', '/auth/me', { token: first })).status, 200);
    const second = await signIn();
    assertError(assert, await call('GET', '/auth/me', { token: first }), 401, 'AUTH_SESSION_REPLACED');
    assert.equal((await call('GET', '/auth/me', { token: second })).status, 200);
  });

  test('POST /auth/logout ends the session on the server → 204, then 401 AUTH_SESSION_ENDED', async () => {
    const token = await signIn();
    const r = await call('POST', '/auth/logout', { token });
    assert.equal(r.status, 204);
    assert.equal((await row()).sessionId, null);
    assertError(assert, await call('GET', '/auth/me', { token }), 401, 'AUTH_SESSION_ENDED');
    assertError(assert, await call('POST', '/auth/logout', { token }), 401, 'AUTH_SESSION_ENDED');
  });

  test('a day without activity signs the user out → 401 AUTH_SESSION_IDLE (also with "keep me signed in")', async () => {
    const token = await signIn(true);
    const { id } = await row();
    await prisma.user.update({ where: { id }, data: { sessionLastSeenAt: new Date(Date.now() - DAY - 60_000) } });
    const r = await call('GET', '/auth/me', { token });
    assertError(assert, r, 401, 'AUTH_SESSION_IDLE');
    assert.equal(r.body.error.message, 'You were signed out after a day without activity. Please sign in again.');
    assert.equal((await row()).sessionId, null, 'the idle session is removed');
    assertError(assert, await call('GET', '/auth/me', { token }), 401, 'AUTH_SESSION_ENDED');
  });

  test('just under a day is still fine, and using the account resets the clock', async () => {
    const token = await signIn();
    const { id } = await row();
    const old = new Date(Date.now() - DAY + 5 * 60_000);
    await prisma.user.update({ where: { id }, data: { sessionLastSeenAt: old } });
    assert.equal((await call('GET', '/auth/me', { token })).status, 200);
    await new Promise((r) => setTimeout(r, 200));   // the touch is written in the background
    assert.ok((await row()).sessionLastSeenAt > new Date(Date.now() - 60_000), 'last activity updated');
  });

  test('automatic requests (X-Activity: background) do not keep the session alive', async () => {
    const token = await signIn();
    const { id } = await row();
    const old = new Date(Date.now() - 2 * 60 * 60_000);
    await prisma.user.update({ where: { id }, data: { sessionLastSeenAt: old } });
    assert.equal((await call('GET', '/notifications', { token, headers: { 'X-Activity': 'background' } })).status, 200);
    await new Promise((r) => setTimeout(r, 200));
    assert.equal((await row()).sessionLastSeenAt.getTime(), old.getTime());
  });

  test('suspending the account ends its session (it stays signed out after reactivation)', async () => {
    const token = await signIn();
    const admin = await login('e2e.admin');
    const { id } = await row();
    const r = await call('PATCH', `/users/${id}/status`, { token: admin, body: { status: 'suspended', reason: 'Session test suspension' } });
    assert.equal(r.status, 200, r.text);
    assert.equal((await row()).sessionId, null);
    assert.equal((await call('PATCH', `/users/${id}/status`, { token: admin, body: { status: 'active' } })).status, 200);
    assertError(assert, await call('GET', '/auth/me', { token }), 401, 'AUTH_SESSION_ENDED');
  });

  test('a token without a session id (issued before sessions existed) is refused', async () => {
    const { config } = await import('../src/config/env.js');
    const { passwordVersion } = await import('../src/utils/jwt.js');
    const user = await prisma.user.findUnique({ where: { email: EMAIL } });
    await signIn();
    const legacy = jwt.sign({ role: 'patient', pwv: passwordVersion(user.passwordHash) }, config.jwt.secret,
      { subject: String(user.id), issuer: 'clinicfinder-api', expiresIn: '1h' });
    assertError(assert, await call('GET', '/auth/me', { token: legacy }), 401, 'AUTH_SESSION_REPLACED');
  });
});
