// Fetch wrapper for the real REST backend (clinicfinder-api).
// • Sends the sign-in token as "Authorization: Bearer <token>".
// • Turns the API's error format into an ApiError the forms already understand:
//     { success: false, error: { code, message, details: [{ field, message }] } }
//       →  ApiError(message, status, { field: message }, code)
//   (older answers in RFC 9457 form – { detail, errors } – are read the same way)
import { ApiError } from './db';

const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const API_TOKEN_KEY = 'clinicfinder_api_token';

export const isApiConfigured = () => Boolean(BASE);

// ---- sign-in token: localStorage when "keep me signed in", otherwise sessionStorage (cleared with the tab)
export function getApiToken() {
  try { return localStorage.getItem(API_TOKEN_KEY) || sessionStorage.getItem(API_TOKEN_KEY); } catch { return null; }
}
export function setApiToken(token, remember = true) {
  try {
    localStorage.removeItem(API_TOKEN_KEY);
    sessionStorage.removeItem(API_TOKEN_KEY);
    if (token) (remember ? localStorage : sessionStorage).setItem(API_TOKEN_KEY, token);
  } catch { /* storage unavailable */ }
}

/** Swaps in a new token (e.g. after a password change) without changing "keep me signed in". */
export function replaceApiToken(token) {
  let remembered = true;
  try { remembered = Boolean(localStorage.getItem(API_TOKEN_KEY)) || !sessionStorage.getItem(API_TOKEN_KEY); } catch { /* storage unavailable */ }
  setApiToken(token, remembered);
}

/**
 * fieldMap renames API field names to the form's field names, e.g. { cityId: 'city' },
 * so each message appears under the right input.
 */
async function call(method, path, body, { signal, fieldMap = {} } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = getApiToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal });
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection and try again.', 0, undefined, 'NETWORK_UNREACHABLE');
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const details = data?.error?.details ?? data?.errors;
    const fields = Array.isArray(details) && details.length
      ? Object.fromEntries(details.map((e) => [fieldMap[e.field] ?? e.field, e.message]))
      : undefined;
    const message = data?.error?.message || data?.detail || data?.message || res.statusText || 'Request failed';
    throw new ApiError(message, res.status, fields, data?.error?.code ?? data?.code ?? null);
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

export const http = {
  get: (p, o) => call('GET', p, undefined, o),
  post: (p, b, o) => call('POST', p, b, o),
  put: (p, b, o) => call('PUT', p, b, o),
  patch: (p, b, o) => call('PATCH', p, b, o),
  delete: (p, o) => call('DELETE', p, o?.body, o),   // o.body: a JSON body (DELETE /users/me)
};
