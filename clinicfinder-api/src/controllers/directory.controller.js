import * as directoryService from '../services/directory.service.js';
import * as scheduleService from '../services/schedule.service.js';

export async function searchDoctors(req, res) {
  res.set('Cache-Control', 'public, max-age=30');
  res.json(await directoryService.searchDoctors(req.validatedQuery));
}

export async function getDoctor(req, res) {
  res.set('Cache-Control', 'public, max-age=30');
  res.json(await directoryService.getDoctor(req.params.id));
}

export async function getSlots(req, res) {
  res.set('Cache-Control', 'no-store');   // taken a second ago by someone else
  res.json(await scheduleService.slotsOn(req.params.id, req.validatedQuery.date));
}

export async function getAvailability(req, res) {
  res.set('Cache-Control', 'no-store');
  res.json(await scheduleService.availability(req.params.id, req.validatedQuery.days));
}
