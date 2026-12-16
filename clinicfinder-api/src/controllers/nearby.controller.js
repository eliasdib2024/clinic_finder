import * as nearbyService from '../services/nearby.service.js';

export async function clinics(req, res) {
  res.set('Cache-Control', 'public, max-age=60');
  res.json(await nearbyService.clinics(req.validatedQuery));
}

export async function doctors(req, res) {
  res.set('Cache-Control', 'public, max-age=60');
  res.json(await nearbyService.doctors(req.validatedQuery));
}
