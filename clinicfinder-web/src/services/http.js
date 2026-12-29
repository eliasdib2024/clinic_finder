// Fetch wrapper for the real REST backend (clinicfinder-api).
// • Sign-in: the API keeps the token in an HttpOnly; Secure; SameSite=Strict cookie that JavaScript can
//   neither read nor send by hand – every request just includes the browser's cookies (credentials).
//   Nothing secret is kept in localStorage / sessionStorage, so an injected script has no token to steal.
// • CSRF: the API's X-CSRF-Token answer header is kept in memory and sent back on POST/PUT/PATCH/DELETE.
// • Turns the API's error format into an ApiError the forms already understand:
//     { success: false, error: { code, message, details: [{ field, message }] } }
//       →  ApiError(message, status, { field: message }, code)
//   (older answers in RFC 9457 form – { detail, errors } – are read the same way)
import { ApiError } from './db';

const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
// Not a secret: only remembers that this browser has signed in, so guests don't call /auth/me on every
// visit and other tabs notice a sign-out. The real proof of sign-in is the HttpOnly cookie.
const SIGNED_IN_KEY = 'clinicfinder_signed_in';

export const isApiConfigured = () => Boolean(BASE);

// ---- CSRF token: in memory only (each tab gets it again from its first signed-in answer)
let csrfToken = null;
export const setCsrfToken = (t) => { if (t) csrfToken = t; };
const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);


export function hasSession() {
  try { return localStorage.getItem(SIGNED_IN_KEY) === '1'; } catch { return false; }
}
export function markSignedIn(signedIn) {
  try {
    if (signedIn) localStorage.setItem(SIGNED_IN_KEY, '1');
    else localStorage.removeItem(SIGNED_IN_KEY);
    // tokens kept by older versions of the website
    localStorage.removeItem('clinicfinder_api_token');
    sessionStorage.removeItem('clinicfinder_api_token');
  } catch { /* storage unavailable */ }
  if (!signedIn) csrfToken = null;
}
export const SIGNED_IN_STORAGE_KEY = SIGNED_IN_KEY;

// ---- the server ended the session (a day without activity, signed in on another device, signed out,
// password changed, account suspended or deleted): forget the token and tell the app once.
export const SESSION_ENDED_EVENT = 'clinicfinder:session-ended';
const ENDS_SESSION = new Set([
  'AUTH_TOKEN_EXPIRED', 'AUTH_TOKEN_INVALID', 'AUTH_ACCOUNT_NOT_FOUND', 'AUTH_ACCOUNT_INACTIVE',
  'AUTH_SESSION_REVOKED', 'AUTH_SESSION_IDLE', 'AUTH_SESSION_REPLACED', 'AUTH_SESSION_ENDED',
]);
function sessionEnded(code, message) {
  if (!ENDS_SESSION.has(code) || !hasSession()) return;   // only once
  markSignedIn(false);
  try { window.dispatchEvent(new CustomEvent(SESSION_ENDED_EVENT, { detail: { code, message } })); } catch { /* no window (tests) */ }
}

// Waits ms milliseconds; false if the request was cancelled meanwhile (page left)
const wait = (ms, signal) => new Promise((resolve) => {
  if (signal?.aborted) return resolve(false);
  const timer = setTimeout(() => resolve(true), ms);
  signal?.addEventListener('abort', () => { clearTimeout(timer); resolve(false); }, { once: true });
});

/**
 * fieldMap renames API field names to the form's field names, e.g. { cityId: 'city' },
 * so each message appears under the right input.
 * background: true marks automatic requests (the notification check) so the server does not
 * count them as activity – an open but unused tab is still signed out after a day.
 */
async function call(method, path, body, { signal, fieldMap = {}, background = false, retried = false, busyRetried = false } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (background) headers['X-Activity'] = 'background';
  if (csrfToken && UNSAFE.has(method)) headers['X-CSRF-Token'] = csrfToken;
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal,
      credentials: 'include',   // the HttpOnly sign-in cookie
      // Revalidate every time: the browser sends If-None-Match with the ETag of its copy, the API answers
      // 304 Not Modified when nothing changed, and the copy is reused (faster, no data sent again)
      cache: 'no-cache',
      referrerPolicy: 'strict-origin-when-cross-origin',
    });
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection and try again.', 0, undefined, 'NETWORK_UNREACHABLE');
  }
  setCsrfToken(res.headers.get('X-CSRF-Token'));
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const details = data?.error?.details ?? data?.errors;
    const fields = Array.isArray(details) && details.length
      ? Object.fromEntries(details.map((e) => [fieldMap[e.field] ?? e.field, e.message]))
      : undefined;
    const message = data?.error?.message || data?.detail || data?.message || res.statusText || 'Request failed';
    const code = data?.error?.code ?? data?.code ?? null;
    // The page has no CSRF token yet (or an old one): fetch it once with a GET and try again
    if (code === 'CSRF_TOKEN_INVALID' && !retried) {
      await fetch(`${BASE}/auth/me`, { credentials: 'include', cache: 'no-cache', headers: { Accept: 'application/json' } })
        .then((r) => setCsrfToken(r.headers.get('X-CSRF-Token'))).catch(() => {});
      return call(method, path, body, { signal, fieldMap, background, retried: true });
    }
    // The server is very busy (503 SERVER_BUSY + Retry-After): a page load waits the few seconds it asks
    // and tries once more by itself. Changes (POST, PUT…) are never repeated automatically.
    if (res.status === 503 && method === 'GET' && !background && !busyRetried) {
      const seconds = Math.min(Number(res.headers.get('Retry-After')) || 3, 10);
      const waited = await wait(seconds * 1000 + Math.random() * 1000, signal);
      if (waited) return call(method, path, body, { signal, fieldMap, background, retried, busyRetried: true });
    }
    if (res.status === 401 || res.status === 403) sessionEnded(code, message);
    throw new ApiError(message, res.status, fields, code);
  }
  return data;
}

/** { page: 2, q: '', status: ['pending', 'confirmed'] } → "page=2&status=pending,confirmed" (empty values left out) */
export const queryString = (params = {}) => new URLSearchParams(
  Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false && !(Array.isArray(v) && !v.length))
    .map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : String(v)]),
).toString();

/** A list page from the API in the app's shape: items mapped, the server's pagination and extras kept */
export const pageFrom = (res, map = (x) => x) => ({
  items: res.items.map(map),
  total: res.total,
  pagination: res.pagination,
  ...(res.counts && { counts: res.counts }),
  ...(res.facets && { facets: res.facets }),
});

// Several parts of a page asking for the same thing at the same moment (the layout and the page both
// need the doctor's profile) share ONE request; each gets its own copy of the answer.
const inFlight = new Map();
function sharedGet(path, opts) {
  if (opts?.signal) return call('GET', path, undefined, opts);   // cancellable: never shared
  const key = `${path}|${opts?.background ? 'bg' : ''}`;
  if (!inFlight.has(key)) {
    inFlight.set(key, call('GET', path, undefined, opts).finally(() => inFlight.delete(key)));
  }
  return inFlight.get(key).then((data) => (data == null ? data : structuredClone(data)));
}

export const http = {
  get: (p, o) => (o?.fieldMap ? call('GET', p, undefined, o) : sharedGet(p, o)),
  post: (p, b, o) => call('POST', p, b, o),
  put: (p, b, o) => call('PUT', p, b, o),
  patch: (p, b, o) => call('PATCH', p, b, o),
  delete: (p, o) => call('DELETE', p, o?.body, o),   // o.body: a JSON body (DELETE /users/me)
};
