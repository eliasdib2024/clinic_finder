import * as admin from '../services/admin.service.js';
import * as places from '../services/places.service.js';
import * as people from '../services/admin-people.service.js';

export async function stats(req, res) {
  res.set('Cache-Control', 'no-store');
  res.json(await admin.stats(req.validatedQuery));
}

export async function listClinics(req, res) {
  res.json(await admin.listClinics(req.validatedQuery));
}

export async function createClinic(req, res) {
  const c = await admin.createClinic(req.body);
  res.status(201).location(`${req.baseUrl}/clinics/${c.id}`).json(c);
}

export async function updateClinic(req, res) {
  res.json(await admin.updateClinic(req.params.id, req.body));
}

export async function deleteClinic(req, res) {
  await admin.deleteClinic(req.params.id);
  res.status(204).end();
}

export async function getCatalog(req, res) {
  res.json(await admin.getCatalog());
}

export async function addCatalogItem(req, res) {
  res.status(201).json(await admin.addCatalogItem(req.params.kind, req.body));
}

export async function updateCatalogItem(req, res) {
  res.json(await admin.updateCatalogItem(req.params.kind, req.params.id, req.body));
}

export async function deleteCatalogItem(req, res) {
  await admin.deleteCatalogItem(req.params.kind, req.params.id);
  res.status(204).end();
}

export async function patientProfile(req, res) {
  res.json(await people.patientProfile(req.params.id));
}

export async function listPlaces(req, res) {
  res.json(await places.list());
}

export async function createGovernorate(req, res) {
  res.status(201).json(await places.createGovernorate(req.body));
}

export async function renameGovernorate(req, res) {
  res.json(await places.renameGovernorate(req.params.id, req.body));
}

export async function deleteGovernorate(req, res) {
  await places.deleteGovernorate(req.params.id);
  res.status(204).end();
}

export async function createCity(req, res) {
  res.status(201).json(await places.createCity(req.params.id, req.body));
}

export async function updateCity(req, res) {
  res.json(await places.updateCity(req.params.id, req.body));
}

export async function deleteCity(req, res) {
  await places.deleteCity(req.params.id);
  res.status(204).end();
}
