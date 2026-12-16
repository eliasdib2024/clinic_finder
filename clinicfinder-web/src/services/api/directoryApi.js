// Public doctor directory of clinicfinder-api (GET /directory/doctors) – "Find a doctor".
// The page keeps using the app's own filter values ('cardiology', 'beirut', 'nssf'…); they are translated
// to database ids here. The doctors returned are copied into the browser store (see bridge) so the profile
// and booking pages show the same doctors.
import { http } from '../http';
import { translated } from './authApi';
import { mirrorPublicDoctors, apiIdOfPublicDoctor, hidePublicDoctor } from './bridge';
import { specialtyIdFor, governorateIdFor, cityIdFor, languageIdsFor, insuranceIdsFor } from './lookups';

const query = (o) => new URLSearchParams(
  Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length))
    .map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : String(v)]),
).toString();

const NONE = { ids: [], distances: {}, total: 0 };

/**
 * Doctors matching the database filters. `origin` ({ latitude, longitude }) adds distances and sorts by them;
 * `withinKm` keeps only doctors that close. Returns { ids: browser ids, distances: { browserId: { km, approx } } }.
 * Availability and text search are applied afterwards by the page (they use data the browser has).
 */
export async function searchDirectory(f = {}, { origin, withinKm } = {}) {
  const params = {};
  if (f.specialty) { params.specialtyId = await specialtyIdFor(f.specialty); if (!params.specialtyId) return NONE; }
  if (f.city) { params.cityId = await cityIdFor(f.governorate, f.city); if (!params.cityId) return NONE; }
  else if (f.governorate) { params.governorateId = await governorateIdFor(f.governorate); if (!params.governorateId) return NONE; }
  if (f.languages?.length) { params.languageIds = await languageIdsFor(f.languages); if (params.languageIds.length !== f.languages.length) return NONE; }
  if (f.insurances?.length) params.insuranceIds = await insuranceIdsFor(f.insurances);
  if (f.minFee !== undefined && f.minFee !== '') params.minFee = Number(f.minFee);
  if (f.maxFee !== undefined && f.maxFee !== '') params.maxFee = Number(f.maxFee);
  if (f.minRating) params.minRating = Number(f.minRating);
  if (f.minExperience) params.minExperience = Number(f.minExperience);
  if (f.video) params.video = 'true';
  if (origin) { params.lat = origin.latitude.toFixed(5); params.lng = origin.longitude.toFixed(5); }
  if (origin && withinKm) params.withinKm = withinKm;

  let res;
  try { res = await http.get(`/directory/doctors?${query(params)}`); } catch (err) { throw translated(err); }
  const ids = await mirrorPublicDoctors(res.items);
  const distances = Object.fromEntries(res.items.map((p, i) => [ids[i], { km: p.distanceKm, approx: !!p.distanceApprox }]).filter(([, x]) => x.km !== null));
  return { ids, distances, total: res.total };
}

/** Refreshes one doctor from the database before their profile is shown. Returns false when they are not public. */
export async function refreshPublicDoctor(browserId, apiId = apiIdOfPublicDoctor(browserId)) {
  if (!apiId) return true;   // not a database doctor (demo data)
  try {
    await mirrorPublicDoctors([await http.get(`/directory/doctors/${apiId}`)]);
    return true;
  } catch (err) {
    if (err.status === 404) { await hidePublicDoctor(apiId); return false; }
    throw translated(err);
  }
}
