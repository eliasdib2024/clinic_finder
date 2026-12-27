// Browser copy of data received from clinicfinder-api.
//
// Nothing here is invented: the store starts EMPTY and is only filled with what the API returns
// (the catalog from GET /lookups, the signed-in user, doctors found in a search…), so pages can share it
// and re-render instantly. The database stays the source of truth: every change is sent to the API first,
// and the copy is refreshed from the answer. Kept in localStorage so a reload doesn't start from nothing.
import { tx } from '../lib/i18n';

const STORE_KEY = 'clinicfinder_cache_v1';
const OLD_KEYS = ['clinicfinder_db_v1'];          // the former demo store: removed on first load
export const TOKEN_KEY = 'clinicfinder_token';    // this tab's pointer to the signed-in user's copy

export class ApiError extends Error {
  /** code: the API's error code (APPOINTMENT_SLOT_UNAVAILABLE…), or null for checks made in the browser */
  constructor(message, status = 400, fields = undefined, code = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fields = fields;
    this.code = code;
  }
}

/** The empty shape: lists the API fills in */
const emptyStore = () => ({
  version: 1,
  users: [], doctors: [], clinics: [], appointments: [], prescriptions: [], notifications: [],
  sessions: {},
  catalog: {
    specialties: [], insurers: [], languages: [], governorates: [], clinicTypes: [], bloodTypes: [], genders: [],
    medications: [], frequencies: [], slotLengths: [],
  },
});

let cache = null;
const storage = () => (typeof localStorage !== 'undefined' ? localStorage : null);

export function getDb() {
  if (cache) return cache;
  for (const k of OLD_KEYS) storage()?.removeItem(k);
  try {
    const saved = JSON.parse(storage()?.getItem(STORE_KEY) || 'null');
    if (saved?.version === 1) cache = { ...emptyStore(), ...saved, catalog: { ...emptyStore().catalog, ...saved.catalog } };
  } catch { /* unreadable: start empty */ }
  cache ??= emptyStore();
  return cache;
}

function persist() {
  try { storage()?.setItem(STORE_KEY, JSON.stringify(cache)); } catch { /* quota exceeded – keep in memory */ }
}

/** Forget everything copied from the API (e.g. on sign-out in tests) */
export function clearStore() {
  cache = emptyStore();
  storage()?.removeItem(STORE_KEY);
  return cache;
}

const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

/**
 * Read or update the copy as one step: changes are saved, a failed step is rolled back, and results are
 * deep-cloned so callers can't change the copy by accident. Resolves on the next tick (pages await it).
 */
export async function request(handler) {
  const db = getDb();
  const snapshot = JSON.stringify(db);
  try {
    const result = handler(db);
    persist();
    return clone(result);
  } catch (err) {
    cache = JSON.parse(snapshot);
    if (err instanceof ApiError) throw err;
    console.error(err);
    throw new ApiError(tx('Something went wrong. Please try again.'), 500);
  }
}

// ---- which copied user is signed in, in this tab (the real proof of identity is the API token in http.js) ----
export const getToken = () => storage()?.getItem(TOKEN_KEY) || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(TOKEN_KEY) : null);

// Writes only when something really changes. Every write to localStorage fires a "storage" event in the
// site's OTHER tabs; removing and re-adding the same value on each /auth/me made two open tabs wake each
// other up forever (hundreds of /auth/me requests a second).
export function setToken(token, remember) {
  const local = storage();
  const session = typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  const target = remember || !session ? local : session;
  const other = target === local ? session : local;
  if (other?.getItem(TOKEN_KEY) != null) other.removeItem(TOKEN_KEY);
  if (!token) { if (target?.getItem(TOKEN_KEY) != null) target.removeItem(TOKEN_KEY); return; }
  if (target?.getItem(TOKEN_KEY) !== token) target?.setItem(TOKEN_KEY, token);
}

export function currentUser(db) {
  const token = getToken();
  const session = token && db.sessions[token];
  if (!session) return null;
  const user = db.users.find((u) => u.id === session.userId);
  if (!user || user.status !== 'active') return null;
  return user;
}

/** Throw 401/403 unless the signed-in user has one of `roles` (the API checks this again on every request). */
export function requireUser(db, roles) {
  const user = currentUser(db);
  if (!user) throw new ApiError(tx('Your session has expired. Please sign in again.'), 401);
  if (roles && !roles.includes(user.role)) throw new ApiError(tx('You do not have permission to do that.'), 403);
  return user;
}

export const newId = (prefix) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
