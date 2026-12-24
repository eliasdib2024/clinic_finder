// rate-limit.test.js – a limit that trips answers 429 with its own code, in the same envelope as every error.
// The other tests run with NODE_ENV=test (limits off), so this one starts its own API process with limits on.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { SKIP, assertError } from './helpers.js';

const PORT = 3297;
const BASE = `http://127.0.0.1:${PORT}`;

describe('rate limits', { skip: SKIP }, () => {
  let child;
  before(async () => {
    child = spawn(process.execPath, ['src/server.js'], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: { ...process.env, PORT: String(PORT), NODE_ENV: 'development', MAIL_TRANSPORT: 'console', LOG_LEVEL: 'silent' },
      stdio: 'ignore',
    });
    for (let i = 0; i < 100; i++) {
      try { if ((await fetch(`${BASE}/health`)).ok) return; } catch { /* not up yet */ }
      await sleep(100);
    }
    throw new Error('the API did not start');
  });
  after(() => child?.kill());

  test('11th failed sign-in for one account → 429 LOGIN_ACCOUNT_RATE_LIMITED', async () => {
    const attempt = () => fetch(`${BASE}/api/v1/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nobody.ratelimit@test.clinicfinder.invalid', password: 'Wrong#Pass1' }),
    });
    for (let i = 0; i < 10; i++) assert.equal((await attempt()).status, 401);
    const res = await attempt();
    const text = await res.text();
    const r = { status: res.status, headers: res.headers, text, body: JSON.parse(text) };
    assertError(assert, r, 429, 'LOGIN_ACCOUNT_RATE_LIMITED');
    assert.equal(r.body.error.message, 'Too many failed sign-in attempts for this account. Please wait 15 minutes and try again.');
    assert.ok(res.headers.get('ratelimit') || res.headers.get('retry-after'), 'rate limit headers are sent');
  });
});
