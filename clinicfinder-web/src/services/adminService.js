// Administration: platform stats, verification, users, places, clinics and catalog – all from clinicfinder-api.
// The checks below only show messages under the fields before a request; the API checks the same rules again.
import { inLebanon } from '../lib/geo';
import { tx } from '../lib/i18n';
import { ApiError, request, requireUser, getDb } from './db';
import * as adminApi from './api/adminApi';
import { doctorView } from './serializers';
import { GOVERNORATES, citiesOf } from '../lib/constants';
import { required, lebanesePhone } from '../lib/validators';

const admin = (db) => requireUser(db, ['admin']);

export function getStats({ days = 14 } = {}) {
  return adminApi.getStats({ days });
}

// ---------------- verification ----------------
export async function listDoctorsByVerification(status = 'pending') {
  // The database decides who is in the list; the browser copy is only used to build the view
  const ids = await adminApi.listDoctorApplications(status);
  return request((db) => {
    admin(db);
    return ids.map((id) => doctorView(db, db.doctors.find((d) => d.id === id), { withNext: false }));
  });
}

export async function setVerification(doctorId, status, reason = '') {
  // Frontend checks first (the API checks them again)
  await request((db) => {
    admin(db);
    const d = db.doctors.find((x) => x.id === doctorId);
    if (!d) throw new ApiError(tx('Doctor not found.'), 404);
    if (!['approved', 'rejected'].includes(status)) throw new ApiError(tx('Unsupported status.'), 422);
    if (status === 'rejected' && String(reason).trim().length < 10) throw new ApiError(tx('Give the doctor a clear reason (at least 10 characters).'), 422, { reason: tx('Give a clear reason (at least 10 characters).') });
  });
  const apiDoctorId = getDb().doctors.find((x) => x.id === doctorId)?.apiId;
  if (!apiDoctorId) throw new ApiError(tx('Doctor not found.'), 404);
  const id = await adminApi.reviewDoctorApplication(apiDoctorId, status, reason);
  return request((db) => doctorView(db, db.doctors.find((d) => d.id === id), { withNext: false }));
}

// ---------------- users ----------------
export function listUsers({ role = 'all', status = 'all', q = '' } = {}) {
  return adminApi.listUsers({ role, status, q });
}

/** Suspend or reactivate. Suspension cancels future bookings and ends sessions. */
export function setUserStatus(userId, status, reason = '') {
  if (!['active', 'suspended'].includes(status)) return Promise.reject(new ApiError(tx('Unsupported status.'), 422));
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
export const createGovernorate = (name) => adminApi.createGovernorate(name);
export const renameGovernorate = (id, name) => adminApi.renameGovernorate(id, name);
export const deleteGovernorate = (id) => adminApi.deleteGovernorate(id);
export const createCity = (gid, data) => adminApi.createCity(gid, data);
export const updateCity = (id, data) => adminApi.updateCity(id, data);
export const deleteCity = (id) => adminApi.deleteCity(id);

// ---------------- clinics ----------------
function validateClinic(db, c, id, { uniqueName = true } = {}) {
  const errors = {};
  if (required(c.name) || c.name.trim().length < 3) errors.name = tx('Enter the clinic name (3+ characters).');
  else if (uniqueName && db.clinics.some((x) => x.id !== id && x.name.trim().toLowerCase() === c.name.trim().toLowerCase())) errors.name = tx('A clinic with this name already exists.');
  if (!(db.catalog.clinicTypes || []).some((t) => t.name === c.type)) errors.type = tx('Choose a clinic type.');
  if (!GOVERNORATES.some((g) => g.id === c.governorate)) errors.governorate = tx('Choose a governorate.');
  if (!citiesOf(c.governorate).includes(c.city)) errors.city = tx('Choose a city in this governorate.');
  if (required(c.address) || c.address.trim().length < 5) errors.address = tx('Enter the street address.');
  const ph = lebanesePhone(c.phone);
  if (ph) errors.phone = ph;
  // The map pin is required: without it the clinic and its doctors can't be shown on the maps
  if (!c.location || !inLebanon(c.location)) errors.location = tx(c.location ? 'This position is outside Lebanon' : 'Pin the clinic on the map.');
  if (c.website && !/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(String(c.website).trim())) errors.website = tx('Enter a web address starting with http:// or https://');
  if (Object.keys(errors).length) throw new ApiError(tx('Please fix the highlighted fields.'), 422, errors);
}

export function listClinics() {
  return adminApi.listClinics();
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

export function addCatalogItem(key, { name, icon, allergenGroup }) {
  if (String(name || '').trim().length < 2) return Promise.reject(new ApiError(tx('Enter a name.'), 422, { name: tx('Enter a name (2+ characters).') }));
  return adminApi.addCatalogItem(key, { name, icon, allergenGroup });
}

export function updateCatalogItem(key, id, { name, icon, allergenGroup }) {
  if (String(name || '').trim().length < 2) return Promise.reject(new ApiError(tx('Enter a name.'), 422, { name: tx('Enter a name (2+ characters).') }));
  return adminApi.updateCatalogItem(key, id, { name, icon, allergenGroup });
}

export function deleteCatalogItem(key, id) {
  return adminApi.deleteCatalogItem(key, id);
}
