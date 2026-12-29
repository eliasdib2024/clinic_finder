// origin-verify.test.js – on AWS only requests forwarded by our CloudFront (secret X-Origin-Verify header) are served.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';

const SECRET = 'cloudfront-test-secret-0123456789abcdefghijklmnop';
process.env.ORIGIN_VERIFY_SECRET = SECRET;   // before the app is loaded
const { SKIP, start, stop, call, apiBase } = await import('./helpers.js');

describe('requests must come through CloudFront', { skip: SKIP }, () => {
  before(async () => { await start(); });
  after(async () => { await stop(); });

  test('without the secret header → 403 ORIGIN_NOT_ALLOWED (also for public data)', async () => {
    const r = await call('GET', '/lookups');
    assert.equal(r.status, 403);
    assert.equal(r.body.error.code, 'ORIGIN_NOT_ALLOWED');
    const login = await call('POST', '/auth/login', { body: { email: 'x@y.z', password: 'whatever' } });
    assert.equal(login.status, 403);
  });
  test('a wrong or a shorter value → 403', async () => {
    for (const v of ['wrong', SECRET.slice(0, -1), `${SECRET}x`, '']) {
      assert.equal((await call('GET', '/lookups', { headers: { 'X-Origin-Verify': v } })).status, 403, v);
    }
  });
  test('with the secret → served normally', async () => {
    const r = await call('GET', '/lookups', { headers: { 'X-Origin-Verify': SECRET } });
    assert.equal(r.status, 200);
    assert.ok(r.body.specialties.length);
  });
  test('/health stays open for checks on the server itself', async () => {
    const r = await fetch(apiBase().replace('/api/v1', '/health'));
    assert.equal(r.status, 200);
  });
});
