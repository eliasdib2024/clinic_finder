// helpers.js – starts the API in-process against the TEST database and makes HTTP calls to it.
//
// The tests only ever run on a database whose name ends in "_test" (the one `npm run db:e2e` fills):
//   E2E_DATABASE_URL=postgresql://…/clinicfinder_test npm test
// They add their own records (marked PGFIX) and remove them afterwards.
import { once } from 'node:events';

const url = process.env.E2E_DATABASE_URL || process.env.TEST_DATABASE_URL;
export const SKIP = !url || !/_test$/.test(new URL(url).pathname.slice(1))
  ? 'Set E2E_DATABASE_URL to a test database (its name must end in _test), filled by npm run db:e2e.'
  : false;

if (!SKIP) {
  process.env.DATABASE_URL = url;
  process.env.NODE_ENV = 'test';            // no rate limits
  process.env.MAIL_TRANSPORT = 'console';   // never send a real email
  process.env.LOG_LEVEL = 'silent';
}

export const PASSWORD = 'E2e#Pass2026';
export const DOMAIN = '@test.clinicfinder.invalid';
export const FIX = 'PGFIX';   // marks the records the tests create

let server;
let base;
export async function start() {
  const { app } = await import('../src/app.js');
  server = app.listen(0);
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
  const { prisma } = await import('../src/config/prisma.js');
  return prisma;
}
export async function stop() {
  const { prisma } = await import('../src/config/prisma.js');
  await prisma.$disconnect();
  server?.close();
}

// The sign-in token travels in the HttpOnly cookie; `token` below is that cookie's value.
// Each token's CSRF token (from its sign-in answer) is remembered and sent on POST/PUT/PATCH/DELETE.
const { COOKIE_NAME } = await import('../src/utils/auth-cookie.js').catch(() => ({ COOKIE_NAME: 'cf_session' }));
const csrfOf = new Map();
const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** http://127.0.0.1:<port>/api/v1 of the running test server */
export const apiBase = () => base;

/** The sign-in token from a response's Set-Cookie header (null when none / cleared). */
export function tokenFrom(res) {
  for (const c of res.headers.getSetCookie?.() ?? []) {
    const [pair] = c.split(';');
    const i = pair.indexOf('=');
    if (pair.slice(0, i) === COOKIE_NAME) return pair.slice(i + 1) || null;
  }
  return null;
}
/** Remember the CSRF token that goes with a sign-in token (done by login(); for sign-ups in tests) */
export const rememberCsrf = (token, csrf) => { if (token && csrf) csrfOf.set(token, csrf); };

/**
 * A GET the way a browser revalidates its cached copy: node:http, because fetch() adds
 * "Cache-Control: no-cache" to any request with If-None-Match, which (per HTTP) disables the 304.
 */
export async function revalidate(path, { token, etag } = {}) {
  const { request } = await import('node:http');
  return new Promise((resolve, reject) => {
    const req = request(`${base}${path}`, {
      headers: { Accept: 'application/json', 'If-None-Match': etag, ...(token ? { Cookie: `${COOKIE_NAME}=${token}` } : {}) },
    }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => resolve({ status: res.statusCode, text, headers: res.headers }));
    });
    req.on('error', reject);
    req.end();
  });
}

/** call('GET', '/appointments?page=2', { token, body, headers, raw, csrf }) → { status, body, headers } */
export async function call(method, path, { token, body, headers = {}, raw, csrf } = {}) {
  const sendCsrf = csrf === false ? null : csrf ?? (UNSAFE.has(method) ? csrfOf.get(token) : null);
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body !== undefined || raw !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Cookie: `${COOKIE_NAME}=${token}` } : {}),
      ...(sendCsrf ? { 'X-CSRF-Token': sendCsrf } : {}),
      ...headers,
    },
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, body: json, headers: res.headers, text };
}

const tokens = {};
export async function login(name) {
  if (tokens[name]) return tokens[name];
  const email = name.includes('@') ? name : `${name}${DOMAIN}`;
  const r = await call('POST', '/auth/login', { body: { email, password: PASSWORD } });
  if (r.status !== 200) throw new Error(`login ${email} failed: ${r.status} ${r.text}`);
  const token = tokenFrom(r);
  rememberCsrf(token, r.body.csrfToken);
  tokens[name] = token;
  return token;
}

/** The error envelope every failure must have */
export function assertError(assert, r, status, code) {
  assert.equal(r.status, status, `expected ${status} ${code}, got ${r.status} ${r.text}`);
  assert.match(r.headers.get('content-type') ?? '', /application\/problem\+json/);
  assert.equal(r.body.success, false);
  assert.equal(r.body.error.code, code);
  assert.equal(r.body.code, code);
  assert.equal(typeof r.body.error.message, 'string');
  assert.ok(r.body.error.message.length > 0);
  assert.equal(r.body.detail, r.body.error.message);
  assert.equal(r.body.status, status);
  assert.ok(r.body.error.details === null || Array.isArray(r.body.error.details));
  assert.ok(r.body.requestId);
  // Nothing internal leaks (`instance` only echoes the request's own URL)
  const { instance, ...rest } = r.body;
  assert.doesNotMatch(JSON.stringify(rest), /stack|at \w+ \(|prisma|\.js:\d+|password_?hash|SELECT |constraint/i);
}

/** Pagination metadata is consistent with the page */
export function assertPage(assert, body, { page, pageSize, total }) {
  const p = body.pagination;
  assert.equal(p.page, page);
  assert.equal(p.pageSize, pageSize);
  assert.equal(p.limit, pageSize);
  if (total !== undefined) assert.equal(p.total, total);
  assert.equal(p.total, body.total);
  assert.equal(p.totalPages, Math.ceil(p.total / pageSize));
  assert.equal(p.hasNextPage, page < p.totalPages);
  assert.equal(p.hasPreviousPage, page > 1);
  const expected = Math.max(0, Math.min(pageSize, p.total - (page - 1) * pageSize));
  assert.equal(body.items.length, expected, 'items on the page');
}

export const sorted = (values, dir = 'asc', cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0)) =>
  values.every((v, i) => i === 0 || (dir === 'asc' ? cmp(values[i - 1], v) <= 0 : cmp(values[i - 1], v) >= 0));
