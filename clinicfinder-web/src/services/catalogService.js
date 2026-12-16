// Reference data that powers every filter and form. Editable by admins.
// With the API, specialties, insurers, languages and clinics come from the database and are copied into
// the browser store, so every page (and every browser) sees the same lists.
import { request } from './db';
import { isApiConfigured } from './http';
import { syncCatalog } from './api/lookups';

export async function getCatalog({ fresh = false } = {}) {
  if (isApiConfigured()) return syncCatalog({ fresh });
  return request((db) => ({ ...db.catalog, clinics: db.clinics }), { latency: 80 });
}
