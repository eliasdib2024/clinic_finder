import * as lookupsService from '../services/lookups.service.js';

export async function getAll(req, res) {
  // The browser keeps a copy but asks each time (a 304 when nothing changed), so an admin's edit shows at once
  res.set('Cache-Control', 'no-cache');
  res.json(await lookupsService.getAll());
}

export async function searchClinics(req, res) {
  res.set('Cache-Control', 'no-cache');
  res.json(await lookupsService.searchClinics(req.validatedQuery));
}
