// Reference data from GET /lookups (the database's reference tables), loaded once and kept in memory.
// The forms use short ids made from the database names (e.g. 'cardiology', 'beirut' + 'Hamra', 'nssf');
// these helpers translate them to the database ids the API expects, by matching names.
import { http } from '../http';
import { getDb, request } from '../db';
import { GOVERNORATES, setGovernorates } from '../../lib/constants';

let cache = null;
export const loadLookups = async () => (cache ??= await http.get('/lookups').catch((e) => { cache = null; throw e; }));
/** Forget the copy (after an admin changes the catalog or a clinic) so the next read is fresh */
export const invalidateLookups = () => { cache = null; };

const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
const appName = (list, id) => list.find((x) => x.id === id)?.name ?? id;

export async function specialtyIdFor(appSpecialtyId) {
  const { specialties } = await loadLookups();
  const name = appName(getDb().catalog.specialties, appSpecialtyId);
  return specialties.find((s) => same(s.name, name))?.id ?? null;
}

export async function governorateIdFor(governorateSlug) {
  if (!governorateSlug) return null;
  const { governorates } = await loadLookups();
  const gName = GOVERNORATES.find((g) => g.id === governorateSlug)?.name;
  return governorates.find((x) => same(x.name, gName))?.id ?? null;
}

export async function cityIdFor(governorateSlug, cityName) {
  if (!governorateSlug || !cityName) return null;
  const { governorates } = await loadLookups();
  const gName = GOVERNORATES.find((g) => g.id === governorateSlug)?.name;
  const g = governorates.find((x) => same(x.name, gName));
  return g?.cities.find((c) => same(c.name, cityName))?.id ?? null;
}

export async function bloodTypeIdFor(name) {
  if (!name) return null;
  const { bloodTypes } = await loadLookups();
  return bloodTypes.find((b) => same(b.name, name))?.id ?? null;
}

export async function insuranceIdFor(appInsurerId) {
  if (!appInsurerId) return null;
  const { insurances } = await loadLookups();
  const name = appName(getDb().catalog.insurers, appInsurerId);
  return insurances.find((i) => same(i.name, name))?.id ?? null;
}

// Reverse direction (API → app ids), used when showing an API user in the app
export const appSpecialtyId = (name) => getDb().catalog.specialties.find((s) => same(s.name, name))?.id ?? '';
export const appInsurerId = (name) => (name ? getDb().catalog.insurers.find((i) => same(i.name, name))?.id ?? '' : '');
export const appGovernorateId = (name) => (name ? GOVERNORATES.find((g) => same(g.name, name))?.id ?? '' : '');

// ---- profile fields (Settings → Profile, practice profile) ----

// The website keeps a person's gender as 'f' / 'm' (or '' = prefer not to say): the first letter of the
// genders table's name ('Female', 'Male')
const genderLetter = (name) => String(name || '').trim().charAt(0).toLowerCase();

/** 'f' | 'm' | '' → the API gender id (null = prefer not to say) */
export async function genderIdFor(appGender) {
  if (!appGender) return null;
  const { genders } = await loadLookups();
  return genders.find((g) => genderLetter(g.name) === appGender)?.id ?? null;
}

// Clinics: the browser id is "c" + the database id (clinic names are not unique – real places share names)
const CLINIC_PREFIX = 'c';
/** App clinic id ('c42') → API clinic id (42) */
export async function clinicIdFor(appClinicId) {
  const id = Number(String(appClinicId ?? '').slice(CLINIC_PREFIX.length));
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** API clinic (from /lookups) → the clinic shape the app's forms use */
export const appClinic = (c) => ({
  id: `${CLINIC_PREFIX}${c.id}`, apiId: c.id, name: c.name, type: c.type,   // type: the clinic_types name ('Hospital'…)
  governorate: appGovernorateId(c.governorate?.name), city: c.city?.name ?? '', address: c.address || '', phone: c.phone || '',
  location: c.location ?? null,                          // the clinic's map pin (null for an old clinic without one)
  website: c.website || '', openingHours: c.openingHours || '',
  source: c.source ?? (c.osmId ? 'openstreetmap' : 'admin'),
});

/** Keeps a copy of a clinic the website has seen (with a doctor, or in the picker); returns its app id */
export function rememberClinic(db, apiClinic, fallback = {}) {
  if (!apiClinic?.id) return null;
  const next = appClinic({ ...fallback, ...apiClinic });
  const i = db.clinics.findIndex((c) => c.apiId === apiClinic.id);
  if (i >= 0) db.clinics[i] = { ...db.clinics[i], ...Object.fromEntries(Object.entries(next).filter(([, v]) => v !== '' && v != null)) };
  else db.clinics.push(next);
  return next.id;
}

/**
 * One page of clinics for the doctor's picker, searched by the API (GET /lookups/clinics):
 * { q, page, pageSize } → { items: [app clinic], total, pagination }
 */
export async function searchClinics({ q = '', page = 1, pageSize = 20 } = {}) {
  const qs = new URLSearchParams({ page: String(page), pageSize: String(pageSize), ...(q.trim() && { q: q.trim() }) });
  const res = await http.get(`/lookups/clinics?${qs}`);
  await request((db) => { res.items.forEach((c) => rememberClinic(db, c)); });
  return { items: res.items.map(appClinic), total: res.total, pagination: res.pagination };
}

/** App language ids ('ar', 'en'…) → API language ids */
export async function languageIdsFor(appIds = []) {
  const { languages } = await loadLookups();
  const names = appIds.map((id) => appName(getDb().catalog.languages, id));
  return names.map((n) => languages.find((l) => same(l.name, n))?.id).filter(Boolean);
}

/** App insurer ids ('nssf'…) → API insurance ids */
export async function insuranceIdsFor(appIds = []) {
  return (await Promise.all(appIds.map(insuranceIdFor))).filter(Boolean);
}

// Reverse direction, used by the bridge
export const appGender = (gender) => (gender?.name ? genderLetter(gender.name) : '');
export const appClinicId = (clinic) => (clinic?.id ? `${CLINIC_PREFIX}${clinic.id}` : null);
export const appLanguageId = (name) => getDb().catalog.languages.find((l) => same(l.name, name))?.id;

// ---- the catalog (specialties, insurers, languages) and clinics come from the database

const slugOf = (name) => name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';

/**
 * Rebuilds the browser catalog from GET /lookups. Entries keep the app id they already had (matched by
 * database id, then by name), so doctors and patients that point to 'cardiology' or 'nssf' still match;
 * a new entry made by an admin gets an id from its name.
 */
function merge(current, rows, extra = () => ({})) {
  const used = new Set();
  return rows.map((r) => {
    const old = current.find((x) => x.apiId === r.id) || current.find((x) => same(x.name, r.name));
    let id = old?.id ?? slugOf(r.name);
    while (used.has(id) || (!old && current.some((x) => x.id === id && !same(x.name, r.name)))) id = `${id}-2`;
    used.add(id);
    return { ...(old || {}), id, name: r.name, apiId: r.id, ...extra(r, old) };
  });
}

export async function syncCatalog({ fresh = false } = {}) {
  if (fresh) invalidateLookups();
  const L = await loadLookups();
  return request((db) => {
    db.catalog.specialties = merge(db.catalog.specialties, L.specialties, (r, old) => ({ icon: r.icon || old?.icon || 'Stethoscope' }));
    db.catalog.insurers = merge(db.catalog.insurers, L.insurances);
    db.catalog.languages = merge(db.catalog.languages, L.languages);
    // Governorates and cities from the database (Admin → Places). A governorate keeps the app id it had
    // (matched by database id, then by name: 'beirut'), so saved filters and profiles still match.
    const govs = L.governorates.map((g) => {
      const old = GOVERNORATES.find((x) => x.apiId === g.id) || GOVERNORATES.find((x) => same(x.name, g.name));
      return { id: old?.id ?? slugOf(g.name), apiId: g.id, name: g.name, cities: g.cities.map((c) => c.name),
        cityCentres: Object.fromEntries(g.cities.filter((c) => c.location).map((c) => [c.name, c.location])) };
    });
    setGovernorates(govs);
    db.catalog.governorates = govs;
    // Clinics are not part of /lookups (several hundred): pages search them (searchClinics), and each clinic
    // seen with a doctor is remembered in db.clinics (rememberClinic) so the doctor's cards can show it.
    // The other reference tables, as they are in the database
    db.catalog.clinicTypes = L.clinicTypes || [];                         // [{ id, name }]
    db.catalog.bloodTypes = L.bloodTypes || [];                           // [{ id, name }]
    db.catalog.genders = L.genders || [];                                 // [{ id, name }]
    // The prescription form's lists
    db.catalog.medications = (L.medications || []).map((m) => ({ id: String(m.id), apiId: m.id, name: m.name, group: m.allergenGroup || '' }));
    db.catalog.frequencies = (L.frequencies || []).map((f) => f.name);
    db.catalog.slotLengths = L.slotLengths || [];                         // allowed appointment lengths (minutes)
    return { ...db.catalog, clinics: db.clinics };
  });
}

/** Clinic type name ('Hospital') → its database id */
export async function clinicTypeIdFor(typeName) {
  const { clinicTypes = [] } = await loadLookups();
  return clinicTypes.find((t) => same(t.name, typeName))?.id ?? null;
}
