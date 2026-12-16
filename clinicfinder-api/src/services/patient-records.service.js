// patient-records.service.js – a doctor's patients: everyone who has booked with them
import { forbidden } from '../errors/http-error.js';
import { prisma } from '../config/prisma.js';
import * as appointmentsRepository from '../repositories/appointments.repository.js';
import { toAppointmentDto, patientSummary } from '../utils/appointment-dto.js';
import { toPrescriptionDto } from './prescriptions.service.js';
import { todayISO } from '../utils/time.js';
import { ACTIVE_STATUSES } from '../utils/slots.js';

const PATIENT_INCLUDE = { user: { include: { gender: true } }, bloodType: true, insurance: true, allergies: true };

async function myDoctor(userId) {
  const d = await appointmentsRepository.doctorOfUser(userId);
  if (!d) throw forbidden();
  return d;
}

const key = (a) => `${a.date}T${a.time}`;

/** GET /doctors/me/patients */
export async function list(userId) {
  const doctor = await myDoctor(userId);
  const appts = await prisma.appointment.findMany({
    where: { doctorId: doctor.id },
    select: { patientId: true, date: true, time: true, status: { select: { name: true } } },
  });
  const ids = [...new Set(appts.map((a) => a.patientId))];
  const patients = await prisma.patient.findMany({ where: { id: { in: ids } }, include: PATIENT_INCLUDE });
  const today = todayISO();
  const items = patients.map((p) => {
    const mine = appts.filter((a) => a.patientId === p.id)
      .map((a) => ({ date: a.date.toISOString().slice(0, 10), time: a.time.toISOString().slice(11, 16), status: a.status.name }));
    const past = mine.filter((a) => a.date <= today && a.status === 'completed').sort((a, b) => key(b).localeCompare(key(a)));
    const next = mine.filter((a) => ACTIVE_STATUSES.includes(a.status) && a.date >= today).sort((a, b) => key(a).localeCompare(key(b)))[0];
    return {
      ...patientSummary(p),
      status: p.user.status,
      visits: past.length,
      lastVisit: past[0]?.date ?? null,
      nextVisit: next ? { date: next.date, time: next.time } : null,
      totalAppointments: mine.length,
    };
  }).sort((a, b) => (b.lastVisit || '').localeCompare(a.lastVisit || ''));
  return { items, total: items.length };
}

/** GET /doctors/me/patients/:id – id is the patient's user id */
export async function getOne(userId, patientUserId) {
  const doctor = await myDoctor(userId);
  const patient = await prisma.patient.findUnique({ where: { userId: patientUserId }, include: PATIENT_INCLUDE });
  const appts = patient ? await appointmentsRepository.findMany({ doctorId: doctor.id, patientId: patient.id }, [{ date: 'desc' }, { time: 'desc' }]) : [];
  if (!appts.length) throw forbidden('This patient has no appointments with you.');
  const prescriptions = await prisma.prescription.findMany({
    where: { doctorId: doctor.id, patientId: patient.id },
    include: {
      items: { include: { frequency: true }, orderBy: { id: 'asc' } },
      doctor: { include: { user: { select: { id: true, fullName: true, phone: true } }, specialty: true, city: true, clinic: { include: { city: true } } } },
      patient: { include: PATIENT_INCLUDE },
    },
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
  });
  return {
    patient: patientSummary(patient),
    appointments: appts.map(toAppointmentDto),
    prescriptions: prescriptions.map(toPrescriptionDto),
  };
}
