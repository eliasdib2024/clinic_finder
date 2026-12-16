import * as directoryService from '../services/directory.service.js';

export async function searchDoctors(req, res) {
  res.set('Cache-Control', 'public, max-age=30');
  res.json(await directoryService.searchDoctors(req.validatedQuery));
}

export async function getDoctor(req, res) {
  res.set('Cache-Control', 'public, max-age=30');
  res.json(await directoryService.getDoctor(req.params.id));
}
