// security.test.js – hardened cookie sign-in, CSRF defences and safe output (XSS).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, start, stop, call, assertError, tokenFrom, rememberCsrf, PASSWORD, DOMAIN } from './helpers.js';
import { cleanText } from '../src/utils/clean-text.js';

const EMAIL = `session.patient${DOMAIN}`;
const EVIL = 'https://evil.example';

describe('browser security', { skip: SKIP }, () => {
  let prisma; let config; let COOKIE;
  const signIn = async (remember = false) => {
    const r = await call('POST', '/auth/login', { body: { email: EMAIL, password: PASSWORD, remember } });
    assert.equal(r.status, 200, r.text);
    const token = tokenFrom(r);
    rememberCsrf(token, r.body.csrfToken);
    return { r, token, csrf: r.body.csrfToken };
  };
  const cookieHeader = (r) => (r.headers.getSetCookie() ?? []).find((c) => c.startsWith(`${COOKIE}=`)) ?? '';

  before(async () => {
    prisma = await start();
    ({ config } = await import('../src/config/env.js'));
    ({ COOKIE_NAME: COOKIE } = await import('../src/utils/auth-cookie.js'));
  });
  after(async () => {
    await prisma.user.update({ where: { email: EMAIL }, data: { fullName: 'Session Tester' } });
    await stop();
  });

  describe('sign-in cookie', () => {
    test('the token is only in an HttpOnly; Secure; SameSite=Strict __Host- cookie, never in the body', async () => {
      const { r, token } = await signIn();
      const c = cookieHeader(r);
      assert.equal(COOKIE, '__Host-cf_session');
      assert.match(c, /; HttpOnly/i);
      assert.match(c, /; Secure/i);
      assert.match(c, /; SameSite=Strict/i);
      assert.match(c, /; Path=\//i);
      assert.doesNotMatch(c, /Domain=/i);
      assert.doesNotMatch(c, /Max-Age|Expires/i, 'without "keep me signed in": closed with the browser');
      assert.equal(r.body.token, undefined);
      assert.ok(!JSON.stringify(r.body).includes(token), 'token not in the body');
      assert.ok(r.body.csrfToken);
      assert.equal(r.headers.get('x-csrf-token'), r.body.csrfToken);
    });
    test('"keep me signed in" gives the cookie the token lifetime', async () => {
      const { r } = await signIn(true);
      const maxAge = Number(/Max-Age=(\d+)/i.exec(cookieHeader(r))?.[1]);
      assert.ok(maxAge > 29 * 86400 && maxAge <= 30 * 86400, `Max-Age ${maxAge}`);
    });
    test('Authorization: Bearer is not accepted (a token JavaScript can hold is a token XSS can steal)', async () => {
      const { token } = await signIn();
      assertError(assert, await call('GET', '/auth/me', { headers: { Authorization: `Bearer ${token}` } }), 401, 'AUTH_TOKEN_MISSING');
    });
    test('signing out removes the cookie from the browser', async () => {
      const { token } = await signIn();
      const r = await call('POST', '/auth/logout', { token });
      assert.equal(r.status, 204);
      assert.match(cookieHeader(r), /Expires=Thu, 01 Jan 1970/i);
    });
    test('an ended session also removes the cookie', async () => {
      const { token } = await signIn();
      await signIn();   // replaces it
      const r = await call('GET', '/auth/me', { token });
      assertError(assert, r, 401, 'AUTH_SESSION_REPLACED');
      assert.match(cookieHeader(r), /Expires=Thu, 01 Jan 1970/i);
    });
  });

  describe('CSRF', () => {
    test('a signed-in change without the CSRF token → 403 CSRF_TOKEN_INVALID', async () => {
      const { token } = await signIn();
      assertError(assert, await call('PATCH', '/users/me', { token, body: { language: 'en' }, csrf: false }), 403, 'CSRF_TOKEN_INVALID');
      assertError(assert, await call('POST', '/auth/logout', { token, csrf: false }), 403, 'CSRF_TOKEN_INVALID');
      assert.equal((await call('GET', '/auth/me', { token })).status, 200, 'still signed in');
    });
    test('a wrong or an older session\'s CSRF token is refused; the right one works', async () => {
      const first = await signIn();
      const { token, csrf } = await signIn();
      assertError(assert, await call('PATCH', '/users/me', { token, body: { language: 'en' }, csrf: 'x'.repeat(43) }), 403, 'CSRF_TOKEN_INVALID');
      assertError(assert, await call('PATCH', '/users/me', { token, body: { language: 'en' }, csrf: first.csrf }), 403, 'CSRF_TOKEN_INVALID');
      assert.equal((await call('PATCH', '/users/me', { token, body: { language: 'en' }, csrf })).status, 200);
    });
    test('every signed-in answer carries the CSRF token (a reloaded page gets it from GET /auth/me)', async () => {
      const { token, csrf } = await signIn();
      assert.equal((await call('GET', '/auth/me', { token })).headers.get('x-csrf-token'), csrf);
    });
    test('another site\'s page cannot sign a visitor in or change anything → 403 CSRF_ORIGIN_REJECTED', async () => {
      const login = { email: EMAIL, password: PASSWORD };
      assertError(assert, await call('POST', '/auth/login', { body: login, headers: { Origin: EVIL } }), 403, 'CSRF_ORIGIN_REJECTED');
      assertError(assert, await call('POST', '/auth/login', { body: login, headers: { Origin: 'null' } }), 403, 'CSRF_ORIGIN_REJECTED');
      assertError(assert, await call('POST', '/auth/login', { body: login, headers: { Referer: `${EVIL}/page` } }), 403, 'CSRF_ORIGIN_REJECTED');
      const { token } = await signIn();
      assertError(assert, await call('PATCH', '/users/me', { token, body: { language: 'en' }, headers: { Origin: EVIL } }), 403, 'CSRF_ORIGIN_REJECTED');
    });
    test('the website\'s own address is accepted', async () => {
      const r = await call('POST', '/auth/login', { body: { email: EMAIL, password: PASSWORD }, headers: { Origin: config.corsOrigins[0] } });
      assert.equal(r.status, 200, r.text);
    });
    test('form and text bodies (what another site\'s HTML form can send) → 415', async () => {
      for (const type of ['application/x-www-form-urlencoded', 'text/plain', 'multipart/form-data; boundary=x']) {
        const r = await call('POST', '/auth/login', { raw: `email=${EMAIL}&password=${PASSWORD}`, headers: { 'Content-Type': type } });
        assertError(assert, r, 415, 'REQUEST_UNSUPPORTED_MEDIA_TYPE');
      }
    });
    test('CORS: only the website may read answers with the cookie; other sites get no CORS headers', async () => {
      const ok = await call('OPTIONS', '/auth/me', { headers: { Origin: config.corsOrigins[0], 'Access-Control-Request-Method': 'PATCH', 'Access-Control-Request-Headers': 'content-type,x-csrf-token' } });
      assert.equal(ok.headers.get('access-control-allow-origin'), config.corsOrigins[0]);
      assert.equal(ok.headers.get('access-control-allow-credentials'), 'true');
      assert.match(ok.headers.get('access-control-allow-headers'), /X-CSRF-Token/i);
      const evil = await call('OPTIONS', '/auth/me', { headers: { Origin: EVIL, 'Access-Control-Request-Method': 'PATCH' } });
      assert.equal(evil.headers.get('access-control-allow-origin'), null);
    });
  });

  describe('secrets never leave the server', () => {
    // field names that must never appear in any answer (password hashes, one-time codes, session ids…)
    const FORBIDDEN = /"(passwordHash|password|resetCode|resetCodeExpiry|resetToken|emailVerificationCode|sessionId|sessionLastSeenAt|pepper|secret|jwtSecret|smtpPass|databaseUrl)"\s*:/i;
    test('no answer for any role contains a password hash, a code, a session id or a server secret', async () => {
      const { login } = await import('./helpers.js');
      const who = { patient: await login('rana'), doctor: await login('karim'), admin: await login('e2e.admin') };
      const paths = {
        patient: ['/auth/me', '/appointments', '/prescriptions', '/notifications', '/reviews/mine'],
        doctor: ['/auth/me', '/doctors/me', '/doctors/me/patients', '/appointments', '/prescriptions', '/reviews/received'],
        admin: ['/auth/me', '/users', '/doctors?verification=pending', '/admin/clinics', '/admin/stats', '/reviews', '/admin/catalog'],
        public: ['/lookups', '/lookups/clinics', '/directory/doctors'],
      };
      const first = await call('GET', '/users?pageSize=1', { token: who.admin });
      paths.admin.push(`/users/${first.body.items[0].id}`);
      for (const [role, list] of Object.entries(paths)) {
        for (const path of list) {
          const r = await call('GET', path, { token: who[role] });
          assert.equal(r.status, 200, `${role} ${path}: ${r.text.slice(0, 200)}`);
          assert.doesNotMatch(r.text, FORBIDDEN, `${role} ${path}`);
          assert.ok(!r.text.includes(config.jwt.secret) && !r.text.includes(config.password.pepper), `${role} ${path}`);
        }
      }
      const signIn = await call('POST', '/auth/login', { body: { email: EMAIL, password: PASSWORD } });
      assert.doesNotMatch(signIn.text, FORBIDDEN);
    });
    test('a server error says nothing about the server (no stack, SQL, file names)', async () => {
      const { apiBase } = await import('./helpers.js');
      const health = await (await fetch(apiBase().replace('/api/v1', '/health'))).json();
      assert.deepEqual(Object.keys(health).sort(), ['status', 'uptime']);
      const bad = await call('POST', '/auth/login', { raw: '{"email": ' });   // broken JSON
      assert.equal(bad.status, 400);
      assert.doesNotMatch(bad.text, /node_modules|\.js:\d+|at [A-Za-z]+ \(|SELECT |prisma/i);
    });
  });

  describe('XSS', () => {
    test('a script typed into a name is stored as text and sent back as JSON only, never as HTML', async () => {
      const { token } = await signIn();
      const payload = 'Rana <img src=x onerror=alert(1)>';
      const r = await call('PATCH', '/users/me', { token, body: { name: payload } });
      assert.equal(r.status, 200, r.text);
      const me = await call('GET', '/auth/me', { token });
      assert.equal(me.body.name, payload, 'kept as typed: the website shows it as text');
      assert.match(me.headers.get('content-type'), /^application\/json/);
      assert.equal(me.headers.get('x-content-type-options'), 'nosniff');
      assert.match(me.headers.get('content-security-policy') ?? '', /default-src 'self'/);
    });
    test('invisible and text-direction spoofing characters are removed from input', async () => {
      const { token } = await signIn();
      const r = await call('PATCH', '/users/me', { token, body: { name: 'Session\u202E Tester\u0007' } });
      assert.equal(r.status, 200, r.text);
      assert.equal(r.body.name ?? (await call('GET', '/auth/me', { token })).body.name, 'Session Tester');
    });
  });
});

describe('cleanText (unit)', () => {
  test('keeps Arabic, French, emoji, tabs and line breaks; drops controls and bidi overrides', () => {
    assert.equal(cleanText('سارة‌ خوري — Élodie 😊\tok\nline'), 'سارة‌ خوري — Élodie 😊\tok\nline');
    assert.equal(cleanText('a\u0000b\u202Ec\u2066d\uFEFF'), 'abcd');
    assert.deepEqual(cleanText({ name: 'x\u202Ey', list: ['\u0001z'], password: 'p\u202Eq' }), { name: 'xy', list: ['z'], password: 'p\u202Eq' });
  });
});
