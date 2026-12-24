// Administration: platform stats, verification, users, places, clinics and catalog – all from clinicfinder-api.
// The checks below only show messages under the fields before a request; the API checks the same rules again.
import { inLebanon } from '../lib/geo';
import { tx } from '../lib/i18n';
import { ApiError, request, requireUser, getDb } from './db';
import * as adminApi from './api/adminApi';
import { doctorView } from './serializers';
import { GOVERNORATES, citiesOf } from '../lib/constants';
import { required, lebanesePhone } from '../lib/validators';
import { LIMITS, lengthError, WEB_ADDRESS_RE } from '../lib/limits';

const invalid = (fields) => Promise.reject(new ApiError(Object.values(fields)[0], 422, fields));

const admin = (db) => requireUser(db, ['admin']);

export function getStats({ days = 14 } = {}) {
  return adminApi.getStats({ days });
}

// ---------------- verification ----------------
/**
 * One page of doctor applications: status 'pending' | 'approved' | 'rejected' | 'all', opts { q, page, pageSize }.
 * → { items, total, pagination, counts: { all, pending, approved, rejected } }
 */
export async function listDoctorsByVerification(status = 'pending', opts = {}) {
  // The database decides who is in the list and in which order; the browser copy is only used to build the view
  const { ids, total, pagination, counts } = await adminApi.listDoctorApplications(status, opts);
  return request((db) => {
    admin(db);
    return { items: ids.map((id) => doctorView(db, db.doctors.find((d) => d.id === id), { withNext: false })), total, pagination, counts };
  });
}

export async function setVerification(doctorId, status, reason = '') {
  // Frontend checks first (the API checks them again)
  await request((db) => {
    admin(db);
    const d = db.doctors.find((x) => x.id === doctorId);
    if (!d) throw new ApiError(tx('Doctor not found.'), 404);
    if (!['approved', 'rejected'].includes(status)) throw new ApiError(tx('Unsupported status.'), 422);
    if (status === 'rejected' && String(reason).trim().length > LIMITS.rejectReason.max) throw new ApiError(tx('Keep it under {0} characters.', { 0: LIMITS.rejectReason.max }), 422, { reason: tx('Keep it under {0} characters.', { 0: LIMITS.rejectReason.max }) });
    if (status === 'rejected' && String(reason).trim().length < LIMITS.rejectReason.min) throw new ApiError(tx('Give the doctor a clear reason (at least 10 characters).'), 422, { reason: tx('Give a clear reason (at least 10 characters).') });
  });
  const apiDoctorId = getDb().doctors.find((x) => x.id === doctorId)?.apiId;
  if (!apiDoctorId) throw new ApiError(tx('Doctor not found.'), 404);
  const id = await adminApi.reviewDoctorApplication(apiDoctorId, status, reason);
  return request((db) => doctorView(db, db.doctors.find((d) => d.id === id), { withNext: false }));
}

// ---------------- users ----------------
/** One page of patients and doctors → { items, total, pagination } */
export function listUsers({ role = 'all', status = 'all', q = '', page = 1, pageSize = 20 } = {}) {
  return adminApi.listUsers({ role, status, q, page, pageSize });
}

/** Suspend or reactivate. Suspension cancels future bookings and ends sessions. */
export function setUserStatus(userId, status, reason = '') {
  if (!['active', 'suspended'].includes(status)) return Promise.reject(new ApiError(tx('Unsupported status.'), 422));
  if (status === 'suspended' && lengthError(reason, LIMITS.suspendReason)) return invalid({ reason: lengthError(reason, { ...LIMITS.suspendReason, label: 'Give a reason (at least 5 characters).' }) });
  return adminApi.setUserStatus(userId, status, reason);
}

/** Delete a patient's or doctor's account for good, with their appointments and prescriptions. */
export function deleteUser(userId) {
  return adminApi.deleteUser(userId);
}

// ---------------- a patient's profile ----------------
/**
 * Everything an admin may see about one patient: account, health profile, visits and prescriptions.
 * (the API's GET /admin/patients/:id)
 */
export function getPatientProfile(userId) {
  return adminApi.getPatientProfile(userId);
}

// ---------------- places (governorates and cities) ----------------
/** [{ id, name, cities: [{ id, name, location, usage }], usage }] */
export function listPlaces() {
  return adminApi.listPlaces();
}
const governorateErrors = (name) => {
  const e = lengthError(name, { ...LIMITS.governorateName, label: 'Enter a name (2+ characters).' });
  return e ? { name: e } : null;
};
const cityErrors = (data) => {
  const errors = {};
  const e = lengthError(data?.name, { ...LIMITS.cityName, label: 'Enter a name (2+ characters).' });
  if (e) errors.name = e;
  if (!data?.location || !inLebanon(data.location)) errors.location = tx(data?.location ? 'This position is outside Lebanon' : 'Pin the town centre on the map.');
  return Object.keys(errors).length ? errors : null;
};
export const createGovernorate = (name) => { const e = governorateErrors(name); return e ? invalid(e) : adminApi.createGovernorate(name); };
export const renameGovernorate = (id, name) => { const e = governorateErrors(name); return e ? invalid(e) : adminApi.renameGovernorate(id, name); };
export const deleteGovernorate = (id) => adminApi.deleteGovernorate(id);
export const createCity = (gid, data) => { const e = cityErrors(data); return e ? invalid(e) : adminApi.createCity(gid, data); };
export const updateCity = (id, data) => { const e = cityErrors(data); return e ? invalid(e) : adminApi.updateCity(id, data); };
export const deleteCity = (id) => adminApi.deleteCity(id);

// ---------------- clinics ----------------
function validateClinic(db, c, id, { uniqueName = true } = {}) {
  const errors = {};
  if (required(c.name) || c.name.trim().length < LIMITS.clinicName.min) errors.name = tx('Enter the clinic name (3+ characters).');
  else if (lengthError(c.name, LIMITS.clinicName)) errors.name = lengthError(c.name, LIMITS.clinicName);
  else if (uniqueName && db.clinics.some((x) => x.id !== id && x.name.trim().toLowerCase() === c.name.trim().toLowerCase())) errors.name = tx('A clinic with this name already exists.');
  if (!(db.catalog.clinicTypes || []).some((t) => t.name === c.type)) errors.type = tx('Choose a clinic type.');
  if (!GOVERNORATES.some((g) => g.id === c.governorate)) errors.governorate = tx('Choose a governorate.');
  if (!citiesOf(c.governorate).includes(c.city)) errors.city = tx('Choose a city in this governorate.');
  if (required(c.address) || c.address.trim().length < LIMITS.clinicAddress.min) errors.address = tx('Enter the street address.');
  else if (lengthError(c.address, LIMITS.clinicAddress)) errors.address = lengthError(c.address, LIMITS.clinicAddress);
  if (lengthError(c.website, { max: LIMITS.website })) errors.website = lengthError(c.website, { max: LIMITS.website });
  if (lengthError(c.openingHours, { max: LIMITS.openingHours })) errors.openingHours = lengthError(c.openingHours, { max: LIMITS.openingHours });
  const ph = lebanesePhone(c.phone);
  if (ph) errors.phone = ph;
  // The map pin is required: without it the clinic and its doctors can't be shown on the maps
  if (!c.location || !inLebanon(c.location)) errors.location = tx(c.location ? 'This position is outside Lebanon' : 'Pin the clinic on the map.');
  if (c.website && !WEB_ADDRESS_RE.test(String(c.website).trim())) errors.website = tx('Enter a web address starting with http:// or https://');
  if (Object.keys(errors).length) throw new ApiError(tx('Please fix the highlighted fields.'), 422, errors);
}

/** One page of clinics: { q, governorate, pinless, page, pageSize } → { items, total, pagination, withoutLocation } */
export function listClinics(params = {}) {
  return adminApi.listClinics(params);
}

export async function createClinic(data) {
  // Real places can share a name: the API refuses only the same name in the same city
  await request((db) => validateClinic(db, data, undefined, { uniqueName: false }));
  return adminApi.createClinic(data);
}

export async function updateClinic(id, data) {
  await request((db) => validateClinic(db, data, id, { uniqueName: false }));
  return adminApi.updateClinic(id, data);
}

export function deleteClinic(id) {
  return adminApi.deleteClinic(id);
}

// ---------------- catalog ----------------
export function getCatalogWithUsage() {
  return adminApi.getCatalogWithUsage();
}

// The same name limits as the API for each list (specialties 100, insurances 100, languages 50, medications 150)
function catalogErrors(key, { name, allergenGroup }) {
  const e = lengthError(name, { min: LIMITS.catalogName.min, max: LIMITS.catalogName[key] ?? 150, label: 'Enter a name (2+ characters).' });
  if (e) return { name: e };
  const g = lengthError(allergenGroup, { max: LIMITS.allergenGroup });
  return g ? { allergenGroup: g } : null;
}

export function addCatalogItem(key, { name, icon, allergenGroup }) {
  const e = catalogErrors(key, { name, allergenGroup });
  if (e) return invalid(e);
  return adminApi.addCatalogItem(key, { name, icon, allergenGroup });
}

export function updateCatalogItem(key, id, { name, icon, allergenGroup }) {
  const e = catalogErrors(key, { name, allergenGroup });
  if (e) return invalid(e);
  return adminApi.updateCatalogItem(key, id, { name, icon, allergenGroup });
}

export function deleteCatalogItem(key, id) {
  return adminApi.deleteCatalogItem(key, id);
}
