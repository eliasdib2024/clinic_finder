import * as appointments from '../services/appointments.service.js';

export async function list(req, res) {
  res.json(await appointments.list(req.user, req.validatedQuery));
}

export async function getOne(req, res) {
  res.json(await appointments.getOne(req.user, req.params.id));
}

export async function create(req, res) {
  const a = await appointments.create(req.user, req.body);
  res.status(201).location(`${req.baseUrl}/${a.id}`).json(a);
}

export async function reschedule(req, res) {
  res.json(await appointments.reschedule(req.user, req.params.id, req.body));
}

export async function cancel(req, res) {
  res.json(await appointments.cancel(req.user, req.params.id, req.body));
}

export async function updateStatus(req, res) {
  res.json(await appointments.updateStatus(req.user, req.params.id, req.body));
}
