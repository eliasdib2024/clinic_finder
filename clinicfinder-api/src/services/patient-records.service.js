// patient-records.service.js – a doctor's patients: everyone who has booked with them
import { forbidden } from '../errors/http-error.js';
import { prisma } from '../config/prisma.js';
import * as appointmentsRepository from '../repositories/appointments.repository.js';
import { toAppointmentDto, patientSummary } from '../utils/appointment-dto.js';
import { toPrescriptionDto } from './prescriptions.service.js';
import { todayISO, fromDbDate } from '../utils/time.js';
import { paged, ilikePattern } from '../utils/pagination.js';
import { Prisma } from '../generated/prisma/client.ts';

const { sql, join, empty, raw } = Prisma;

const PATIENT_INCLUDE = { user: { include: { gender: true } }, bloodType: true, insurance: true, allergies: true };

async function myDoctor(userId) {
  const d = await appointmentsRepository.doctorOfUser(userId);
  if (!d) throw forbidden('DOCTOR_PROFILE_MISSING', 'Your doctor profile could not be found. Please sign in again.');
  return d;
}

const DIR = { asc: raw('ASC'), desc: raw('DESC') };
const PATIENT_ORDERS = {
  lastVisit: (dir) => sql`m.last_visit ${dir} NULLS LAST, u.user_full_name ASC, p.patient_id ASC`,
  nextVisit: (dir) => sql`m.next_visit ${dir} NULLS LAST, u.user_full_name ASC, p.patient_id ASC`,
  name: (dir) => sql`u.user_full_name ${dir}, p.patient_id ASC`,
  visits: (dir) => sql`m.visits ${dir}, u.user_full_name ASC, p.patient_id ASC`,
};

/**
 * GET /doctors/me/patients – everyone who has booked with the doctor, with their visit figures, searched
 * (name, email, phone, insurer), filtered (upcoming: with a visit to come · allergies: with known allergies),
 * sorted and paged in the database.
 */
export async function list(userId, { q, filter, sortBy, order, page, pageSize }) {
  const doctor = await myDoctor(userId);
  const today = todayISO();
  const conditions = [];
  if (q) {
    const pattern = ilikePattern(q);
    conditions.push(sql`(u.user_full_name ILIKE ${pattern} OR u.user_email ILIKE ${pattern} OR u.user_phone ILIKE ${pattern} OR i.insurance_name ILIKE ${pattern})`);
  }
  if (filter === 'upcoming') conditions.push(sql`m.next_visit IS NOT NULL`);
  if (filter === 'allergies') conditions.push(sql`EXISTS (SELECT 1 FROM patient_allergies pa WHERE pa.patient_id = p.patient_id)`);
  const where = conditions.length ? sql`WHERE ${join(conditions, ' AND ')}` : empty;
  // Per patient: all their visits with this doctor, completed ones up to today, the last of those, the next active one
  const mine = sql`
    WITH m AS (
      SELECT a.patient_id,
        COUNT(*)::int AS total,
        (COUNT(*) FILTER (WHERE s.status_name = 'completed' AND a.appointment_date <= ${today}::date))::int AS visits,
        MAX(a.appointment_date) FILTER (WHERE s.status_name = 'completed' AND a.appointment_date <= ${today}::date) AS last_visit,
        MIN(a.appointment_date + a.appointment_time) FILTER (WHERE s.status_name IN ('pending', 'confirmed') AND a.appointment_date >= ${today}::date) AS next_visit
      FROM appointments a JOIN appointment_statuses s ON s.status_id = a.status_id
      WHERE a.doctor_id = ${doctor.id}
      GROUP BY a.patient_id
    )`;
  const from = sql`FROM m JOIN patients p ON p.patient_id = m.patient_id JOIN users u ON u.user_id = p.user_id
    LEFT JOIN insurances i ON i.insurance_id = p.insurance_id`;
  const [rows, [{ total }]] = await Promise.all([
    prisma.$queryRaw`${mine} SELECT p.patient_id AS id, m.total, m.visits, m.last_visit AS "lastVisit", m.next_visit AS "nextVisit"
      ${from} ${where} ORDER BY ${PATIENT_ORDERS[sortBy](DIR[order])} LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
    prisma.$queryRaw`${mine} SELECT COUNT(*)::int AS total ${from} ${where}`,
  ]);
  const patients = rows.length ? await prisma.patient.findMany({ where: { id: { in: rows.map((r) => r.id) } }, include: PATIENT_INCLUDE }) : [];
  const byId = new Map(patients.map((p) => [p.id, p]));
  const items = rows.filter((r) => byId.has(r.id)).map((r) => {
    const p = byId.get(r.id);
    const next = r.nextVisit ? r.nextVisit.toISOString() : null;   // timestamp without time zone → read as UTC wall-clock
    return {
      ...patientSummary(p),
      status: p.user.status,
      visits: r.visits,
      lastVisit: fromDbDate(r.lastVisit),
      nextVisit: next ? { date: next.slice(0, 10), time: next.slice(11, 16) } : null,
      totalAppointments: r.total,
    };
  });
  return paged(items, total, { page, pageSize });
}

/** GET /doctors/me/patients/:id – id is the patient's user id */
export async function getOne(userId, patientUserId) {
  const doctor = await myDoctor(userId);
  const patient = await prisma.patient.findUnique({ where: { userId: patientUserId }, include: PATIENT_INCLUDE });
  const appts = patient ? await appointmentsRepository.findMany({ doctorId: doctor.id, patientId: patient.id }, [{ date: 'desc' }, { time: 'desc' }]) : [];
  if (!appts.length) throw forbidden('PATIENT_RECORD_NOT_YOUR_PATIENT', 'This patient has no appointments with you.');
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
