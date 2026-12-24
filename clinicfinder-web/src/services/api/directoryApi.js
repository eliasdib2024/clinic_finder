// Public doctor directory of clinicfinder-api (GET /directory/doctors) – "Find a doctor".
// The page keeps using the app's own filter values ('cardiology', 'beirut', 'nssf'…); they are translated
// to database ids here. The doctors returned are copied into the browser store (see bridge) so the profile
// and booking pages show the same doctors.
import { http, queryString } from '../http';
import { translated } from './authApi';
import { mirrorPublicDoctors, apiIdOfPublicDoctor, hidePublicDoctor } from './bridge';
import { specialtyIdFor, governorateIdFor, cityIdFor, languageIdsFor, insuranceIdsFor, insuranceIdFor } from './lookups';
import { getDb } from '../db';
import { tx } from '../../lib/i18n';

const empty = (pageSize) => ({ ids: [], distances: {}, total: 0, pagination: { page: 1, pageSize, limit: pageSize, total: 0, totalPages: 0, hasNextPage: false, hasPreviousPage: false } });

// The page's sort ids → the API's sortBy + order
const SORT_PARAMS = {
  recommended: { sortBy: 'recommended' }, nearest: { sortBy: 'nearest' }, soonest: { sortBy: 'soonest' },
  rating: { sortBy: 'rating', order: 'desc' }, experience: { sortBy: 'experience', order: 'desc' },
  'fee-asc': { sortBy: 'fee', order: 'asc' }, 'fee-desc': { sortBy: 'fee', order: 'desc' }, name: { sortBy: 'name', order: 'asc' },
};

/**
 * Specialties whose name IN THE READER'S LANGUAGE contains the search text ("Cardiologie", "طب القلب"):
 * the database only holds the English names, so their ids are sent along with the text.
 */
async function specialtiesMatching(q) {
  const s = q.trim().toLowerCase();
  if (s.length < 2) return [];
  const hits = (getDb().catalog.specialties || []).filter((x) => tx(x.name).toLowerCase().includes(s) && !x.name.toLowerCase().includes(s));
  return (await Promise.all(hits.map((x) => specialtyIdFor(x.id)))).filter(Boolean);
}

/**
 * One page of doctors, searched, filtered, sorted and paged by the API (GET /directory/doctors).
 * f: { q, specialty, governorate, city, minFee, maxFee, languages[], insurances[], myInsurance (the patient's insurer,
 *      app id), availability ('today'|'week'), minRating, minExperience, video, sort, page, pageSize }
 * `origin` ({ latitude, longitude }) adds distances (and the "nearest" sort); `withinKm` keeps only doctors that close.
 * Returns { ids: browser ids in the API's order, distances: { browserId: { km, approx } }, total, pagination }.
 */
export async function searchDirectory(f = {}, { origin, withinKm } = {}) {
  const pageSize = Number(f.pageSize) || 12;
  const params = { page: Math.max(1, Number(f.page) || 1), pageSize, ...(SORT_PARAMS[f.sort] ?? SORT_PARAMS.recommended) };
  if (params.sortBy === 'nearest' && !origin) Object.assign(params, SORT_PARAMS.recommended);
  if (f.q?.trim()) { params.q = f.q.trim(); params.matchSpecialtyIds = await specialtiesMatching(f.q); }
  if (f.specialty) { params.specialtyId = await specialtyIdFor(f.specialty); if (!params.specialtyId) return empty(pageSize); }
  if (f.city) { params.cityId = await cityIdFor(f.governorate, f.city); if (!params.cityId) return empty(pageSize); }
  else if (f.governorate) { params.governorateId = await governorateIdFor(f.governorate); if (!params.governorateId) return empty(pageSize); }
  if (f.languages?.length) { params.languageIds = await languageIdsFor(f.languages); if (!params.languageIds.length) return empty(pageSize); }   // any of them
  if (f.insurances?.length) params.insuranceIds = await insuranceIdsFor(f.insurances);
  if (f.myInsurance) { params.acceptsInsuranceId = await insuranceIdFor(f.myInsurance); if (!params.acceptsInsuranceId) return empty(pageSize); }
  if (f.minFee !== undefined && f.minFee !== '') params.minFee = Number(f.minFee);
  if (f.maxFee !== undefined && f.maxFee !== '') params.maxFee = Number(f.maxFee);
  if (f.minRating) params.minRating = Number(f.minRating);
  if (f.minExperience) params.minExperience = Number(f.minExperience);
  if (f.video) params.video = 'true';
  if (f.availability === 'today' || f.availability === 'week') params.availability = f.availability;
  if (origin) { params.lat = origin.latitude.toFixed(5); params.lng = origin.longitude.toFixed(5); }
  if (origin && withinKm) params.withinKm = withinKm;
  if (f.facets) params.facets = 'true';

  let res;
  try { res = await http.get(`/directory/doctors?${queryString(params)}`); } catch (err) { throw translated(err); }
  const ids = await mirrorPublicDoctors(res.items);
  const distances = Object.fromEntries(res.items.map((p, i) => [ids[i], { km: p.distanceKm, approx: !!p.distanceApprox }]).filter(([, x]) => x.km !== null));
  return { ids, distances, total: res.total, pagination: res.pagination, facets: res.facets };
}

/** Refreshes one doctor from the database before their profile is shown. Returns false when they are not public. */
export async function refreshPublicDoctor(browserId, apiId = apiIdOfPublicDoctor(browserId)) {
  if (!apiId) return true;   // not a database doctor link
  try {
    await mirrorPublicDoctors([await http.get(`/directory/doctors/${apiId}`)]);
    return true;
  } catch (err) {
    if (err.status === 404) { await hidePublicDoctor(apiId); return false; }
    throw translated(err);
  }
}
