import { sendSession } from '../utils/auth-cookie.js';
import * as doctorsService from '../services/doctors.service.js';
import * as patientRecords from '../services/patient-records.service.js';

export async function register(req, res) {
  const session = await doctorsService.register(req.body);
  req.log.info({ userId: session.user.id, doctorId: session.user.doctor.id }, 'doctor account created');
  res.status(201).location(`/api/v1/doctors/${session.user.doctor.id}`);
  sendSession(res, session, 201);
}

export async function list(req, res) {
  const { page, pageSize, ...filters } = req.validatedQuery;
  res.json(await doctorsService.list(filters, { page, pageSize }));
}

export async function getOne(req, res) {
  res.json(await doctorsService.getById(req.params.id));
}

export async function review(req, res) {
  const doctor = await doctorsService.review(req.user.id, req.params.id, req.body);
  req.log.info({ doctorId: doctor.id, status: doctor.verification.status }, 'doctor application reviewed');
  res.json(doctor);
}

export async function getMe(req, res) {
  res.json(await doctorsService.getMe(req.user.id));
}

export async function updateMe(req, res) {
  res.json(await doctorsService.updateMe(req.user.id, req.body));
}

export async function resubmit(req, res) {
  const user = await doctorsService.resubmit(req.user.id, req.body);
  req.log.info({ doctorId: user.doctor.id }, 'verification re-submitted');
  res.json(user);
}

export async function getMySchedule(req, res) {
  res.json(await doctorsService.getMySchedule(req.user.id));
}

export async function saveMySchedule(req, res) {
  res.json(await doctorsService.saveMySchedule(req.user.id, req.body));
}

export async function myPatients(req, res) {
  res.json(await patientRecords.list(req.user.id, req.validatedQuery));
}

export async function myPatient(req, res) {
  res.json(await patientRecords.getOne(req.user.id, req.params.id));
}
