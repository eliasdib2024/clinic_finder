// Reference data that powers every filter and form, from the database (GET /lookups): specialties, insurers,
// languages, governorates and cities, clinics, clinic types, blood types, genders, medicines, frequencies and the
// allowed appointment lengths. Admins edit them in the admin pages.
import { syncCatalog, searchClinics as searchClinicsApi } from './api/lookups';
import { getDb } from './db';

export const getCatalog = ({ fresh = false } = {}) => syncCatalog({ fresh });

/** One page of clinics for the doctor's picker, searched by the API (the website never loads them all) */
export const searchClinics = (params) => searchClinicsApi(params);

/** A clinic the website has already seen (with a doctor, or in the picker), or null */
export const knownClinic = (id) => (id ? getDb().clinics.find((c) => c.id === id) ?? null : null);
