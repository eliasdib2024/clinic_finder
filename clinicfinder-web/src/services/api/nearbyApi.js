// Distance-search endpoints of clinicfinder-api (public – no sign-in needed): Find a doctor → Clinics & hospitals.
// The position is sent only to answer the request; the API does not store it.
import { http } from '../http';
import { translated } from './authApi';

const query = (o) => new URLSearchParams(
  Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''),
).toString();

async function get(path, params) {
  try { return await http.get(`${path}?${query(params)}`); } catch (err) { throw translated(err); }
}

/** Real clinics, hospitals and dental clinics (OpenStreetMap), nearest first. type: 'hospital' | 'medical-center' | 'private' | 'polyclinic' | 'dental' */
export const nearbyClinics = ({ latitude, longitude, radiusKm, typeId, q, limit = 100 }) =>
  get('/nearby/clinics', { lat: latitude, lng: longitude, radiusKm, typeId, q, limit });

/** Verified ClinicFinder doctors, nearest first. specialtyId is the database id (from /lookups). */
export const nearbyDoctors = ({ latitude, longitude, radiusKm, specialtyId, limit = 100 }) =>
  get('/nearby/doctors', { lat: latitude, lng: longitude, radiusKm, specialtyId, limit });
