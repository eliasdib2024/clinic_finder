// Reference data that powers every filter and form. Editable by admins.
// With the API, the clinic list comes from the database (real places imported from OpenStreetMap)
// and is copied into the browser store so the pages that still read it see the same clinics.
import { request } from './db';
import { isApiConfigured } from './http';
import { loadLookups, appClinic } from './api/lookups';

export async function getCatalog() {
  if (isApiConfigured()) {
    const { clinics } = await loadLookups();
    await request((db) => { db.clinics = clinics.map(appClinic); }, { latency: 0 });
  }
  return request((db) => ({ ...db.catalog, clinics: db.clinics }), { latency: 80 });
}
