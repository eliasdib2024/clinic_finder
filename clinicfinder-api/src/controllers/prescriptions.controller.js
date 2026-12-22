import * as prescriptions from '../services/prescriptions.service.js';

export async function list(req, res) {
  res.json(await prescriptions.list(req.user, req.validatedQuery));
}

export async function getOne(req, res) {
  res.json(await prescriptions.getOne(req.user, req.params.id));
}

export async function verify(req, res) {
  res.json(await prescriptions.verify(req.params.code));
}

export async function create(req, res) {
  const p = await prescriptions.create(req.user, req.body);
  res.status(201).location(`${req.baseUrl}/${p.id}`).json(p);
}

export async function emailToPatient(req, res) {
  res.json(await prescriptions.emailToPatient(req.user, req.params.id, req.body ?? {}));
}
