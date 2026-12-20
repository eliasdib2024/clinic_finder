// Admin endpoints of clinicfinder-api: doctor applications.
// The list comes from the database (GET /doctors), so every admin, on any browser, sees the same applications.
import { http } from '../http';
import { translated } from './authApi';
import { mirrorDoctorApplications, mirrorUsers, forgetUser } from './bridge';
import { getDb, ApiError } from '../db';
import { tx } from '../../lib/i18n';
import { appClinic, appGovernorateId, appSpecialtyId, cityIdFor, clinicTypeIdFor, syncCatalog } from './lookups';
import { normalizeLebanesePhone } from '../../lib/validators';

/** Applications with this status ('pending' | 'approved' | 'rejected' | 'all'), oldest first. Returns browser doctor ids. */
export async function listDoctorApplications(status = 'pending') {
  try {
    const query = status === 'all' ? '' : `verification=${status}&`;
    const { items } = await http.get(`/doctors?${query}pageSize=100`);
    return await mirrorDoctorApplications(items);
  } catch (err) { throw translated(err); }
}

/** Approve or reject one application (apiDoctorId = the doctor's id in the database). */
export async function reviewDoctorApplication(apiDoctorId, status, reason) {
  try {
    const body = status === 'rejected' ? { status, reason: String(reason).trim() } : { status };
    const application = await http.patch(`/doctors/${apiDoctorId}/verification`, body);
    const [doctorId] = await mirrorDoctorApplications([application]);
    return doctorId;
  } catch (err) { throw translated(err); }
}

const api = async (fn) => { try { return await fn(); } catch (err) { throw translated(err); } };

// ---- Overview
export const getStats = ({ days = 14 } = {}) => api(async () => {
  const s = await http.get(`/admin/stats?days=${days}`);
  return {
    ...s,
    demand: s.demand.map((d) => ({ ...d, id: appSpecialtyId(d.name) || String(d.id), name: tx(d.name) })),
    byGov: s.byGov.map((g) => ({ ...g, id: appGovernorateId(g.name) || String(g.id), name: tx(g.name) })),
  };
});

// ---- Users (patients and doctors; administrators are not listed)
export const listUsers = ({ role = 'all', status = 'all', q = '' } = {}) => api(async () => {
  const items = [];
  for (let page = 1; page <= 50; page++) {
    const query = new URLSearchParams({ page, pageSize: 100, ...(role !== 'all' && { role }), ...(status !== 'all' && { status }), ...(q.trim() && { search: q.trim() }) });
    const res = await http.get(`/users?${query}`);
    items.push(...res.items.filter((u) => u.role !== 'admin'));
    if (page * 100 >= res.total) break;
  }
  const users = await mirrorUsers(items);
  const db = getDb();
  return users.map((u, i) => {
    const d = u.role === 'doctor' ? db.doctors.find((x) => x.userId === u.id) : null;
    return {
      ...u,
      specialty: items[i].doctor?.specialty ? tx(items[i].doctor.specialty.name) : null,
      verification: items[i].doctor?.verification?.status ?? null,
      doctorId: d?.id ?? null,
      appointments: items[i].appointments ?? 0,
      upcoming: items[i].upcoming ?? 0,
    };
  });
});

export const setUserStatus = (userId, status, reason = '') => api(async () => {
  const apiId = getDb().users.find((u) => u.id === userId)?.apiId;
  if (!apiId) throw new ApiError(tx('User not found.'), 404);
  const body = status === 'active' ? { status } : { status, reason: String(reason || '').trim() };
  const updated = await http.patch(`/users/${apiId}/status`, body);
  const [user] = await mirrorUsers([updated]);
  return { user, cancelled: updated.cancelledAppointments ?? 0 };
});

/** Delete a patient's or doctor's account for good (with their appointments and prescriptions) */
export const deleteUser = (userId) => api(async () => {
  const db = getDb();
  const apiId = db.users.find((u) => u.id === userId)?.apiId;
  if (!apiId) throw new ApiError(tx('User not found.'), 404);
  await http.delete(`/users/${apiId}`);
  await forgetUser(userId);   // drop the browser copy too
  return { ok: true };
});

// ---- Clinics
const clinicBody = async (data) => ({
  name: String(data.name || '').trim(),
  typeId: await clinicTypeIdFor(data.type),
  cityId: await cityIdFor(data.governorate, data.city),
  address: String(data.address || '').trim(),
  phone: data.phone ? normalizeLebanesePhone(data.phone) || data.phone : '',
  location: data.location ? { latitude: data.location.latitude, longitude: data.location.longitude } : undefined,
  website: String(data.website || '').trim(),
  openingHours: String(data.openingHours || '').trim(),
});
const clinicFields = { fieldMap: { typeId: 'type', cityId: 'city' } };
const clinicView = (c) => ({ ...appClinic(c), doctors: c.doctors, createdAt: c.createdAt });
const clinicApiId = (id) => getDb().clinics.find((c) => c.id === id)?.apiId ?? Number(String(id).replace(/^c/, ''));

export const listClinics = () => api(async () => (await http.get('/admin/clinics')).items.map(clinicView));
export const createClinic = (data) => api(async () => {
  const c = clinicView(await http.post('/admin/clinics', await clinicBody(data), clinicFields));
  await syncCatalog({ fresh: true });
  return c;
});
export const updateClinic = (id, data) => api(async () => {
  const c = clinicView(await http.put(`/admin/clinics/${clinicApiId(id)}`, await clinicBody(data), clinicFields));
  await syncCatalog({ fresh: true });
  return c;
});
export const deleteClinic = (id) => api(async () => {
  await http.delete(`/admin/clinics/${clinicApiId(id)}`);
  await syncCatalog({ fresh: true });
  return { ok: true };
});

// ---- Catalog: the page's keys → the API's lists
const KIND = { specialties: 'specialties', insurers: 'insurances', languages: 'languages', medications: 'medications' };
const kindOf = (key) => { if (!KIND[key]) throw new ApiError(tx('Unknown catalog.'), 404); return KIND[key]; };
const item = (x) => ({ ...x, id: String(x.id) });

export const getCatalogWithUsage = () => api(async () => {
  const c = await http.get('/admin/catalog');
  return { specialties: c.specialties.map(item), insurers: c.insurances.map(item), languages: c.languages.map(item), medications: (c.medications || []).map(item) };
});
const extras = (key, { icon, allergenGroup }) => ({
  ...(key === 'specialties' && icon && { icon }),
  ...(key === 'medications' && { allergenGroup: String(allergenGroup || '').trim() }),
});
export const addCatalogItem = (key, { name, icon, allergenGroup }) => api(async () => {
  const x = await http.post(`/admin/catalog/${kindOf(key)}`, { name: String(name || '').trim(), ...extras(key, { icon, allergenGroup }) });
  await syncCatalog({ fresh: true });
  return item(x);
});
export const updateCatalogItem = (key, id, { name, icon, allergenGroup }) => api(async () => {
  const x = await http.put(`/admin/catalog/${kindOf(key)}/${Number(id)}`, { name: String(name || '').trim(), ...extras(key, { icon, allergenGroup }) });
  await syncCatalog({ fresh: true });
  return item(x);
});
export const deleteCatalogItem = (key, id) => api(async () => {
  await http.delete(`/admin/catalog/${kindOf(key)}/${Number(id)}`);
  await syncCatalog({ fresh: true });
  return { ok: true };
});

// ---- A patient's profile (Users → a patient)
export const getPatientProfile = (userId) => api(async () => {
  const apiId = getDb().users.find((u) => u.id === userId)?.apiId ?? (/^\d+$/.test(String(userId)) ? Number(userId) : null);
  if (!apiId) throw new ApiError(tx('Patient not found.'), 404);
  return http.get(`/admin/patients/${apiId}`);
});

// ---- Places: governorates and their cities. Every change refreshes the lists used by the forms.
const refreshPlaces = async (result) => { await syncCatalog({ fresh: true }); return result; };
export const listPlaces = () => api(async () => (await http.get('/admin/places')).items);
export const createGovernorate = (name) => api(async () => refreshPlaces(await http.post('/admin/governorates', { name: String(name || '').trim() })));
export const renameGovernorate = (id, name) => api(async () => refreshPlaces(await http.put(`/admin/governorates/${id}`, { name: String(name || '').trim() })));
export const deleteGovernorate = (id) => api(async () => refreshPlaces(await http.delete(`/admin/governorates/${id}`)));
export const createCity = (governorateId, { name, location }) => api(async () =>
  refreshPlaces(await http.post(`/admin/governorates/${governorateId}/cities`, { name: String(name || '').trim(), location }, { fieldMap: { 'location.latitude': 'location' } })));
export const updateCity = (id, { name, location, governorateId }) => api(async () =>
  refreshPlaces(await http.put(`/admin/cities/${id}`, { name: String(name || '').trim(), location, ...(governorateId && { governorateId }) }, { fieldMap: { 'location.latitude': 'location' } })));
export const deleteCity = (id) => api(async () => refreshPlaces(await http.delete(`/admin/cities/${id}`)));
