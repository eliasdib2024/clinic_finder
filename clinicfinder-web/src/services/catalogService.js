// Reference data that powers every filter and form, from the database (GET /lookups): specialties, insurers,
// languages, governorates and cities, clinics, clinic types, blood types, genders, medicines, frequencies and the
// allowed appointment lengths. Admins edit them in the admin pages.
import { syncCatalog } from './api/lookups';

export const getCatalog = ({ fresh = false } = {}) => syncCatalog({ fresh });
