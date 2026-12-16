// prescriptions.service.js – digital prescriptions with a public RX-XXXX-NN verification code
import { randomInt } from 'node:crypto';
import { notFound, forbidden, conflict, validationFailed } from '../errors/http-error.js';
import { prisma } from '../config/prisma.js';
import * as appointmentsRepository from '../repositories/appointments.repository.js';
import * as activity from '../repositories/activity.repository.js';
import { practiceOf, patientSummary } from '../utils/appointment-dto.js';
import { todayISO, diffDays, toDbDate, fromDbDate } from '../utils/time.js';

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // no 0/O or 1/I – easy to read out on the phone
const newCode = () => `RX-${Array.from({ length: 4 }, () => ALPHA[randomInt(ALPHA.length)]).join('')}-${String(randomInt(100)).padStart(2, '0')}`;

const INCLUDE = {
  items: { include: { frequency: true }, orderBy: { id: 'asc' } },
  doctor: { include: { user: { select: { id: true, fullName: true, phone: true } }, specialty: true, city: true, clinic: { include: { city: true } } } },
  patient: { include: { user: { select: { id: true, fullName: true, phone: true, email: true, gender: true } }, bloodType: true, insurance: true, allergies: true } },
};

export function toPrescriptionDto(p) {
  const d = p.doctor;
  const practice = practiceOf(d);
  return {
    id: p.id,
    code: p.code,
    date: fromDbDate(p.date),
    diagnosis: p.diagnosis,
    notes: p.notes ?? '',
    followUp: p.followUpDate ? { date: fromDbDate(p.followUpDate), note: p.followUpNote ?? '' } : null,
    appointmentId: p.appointmentId,
    createdAt: p.createdAt,
    medications: p.items.map((i) => ({ name: i.medicationName, dose: i.dose, frequency: i.frequency.desc, duration: i.duration, notes: i.instructions ?? '' })),
    doctor: {
      id: d.id, userId: d.userId, name: d.user.fullName, specialty: d.specialty?.name ?? null, licenseNumber: d.license,
      phone: practice.phone || d.user.phone, clinic: practice.name, address: [practice.address, practice.city].filter(Boolean).join(', '),
    },
    patient: patientSummary(p.patient),
  };
}

/** GET /prescriptions?q= – the patient's or the doctor's prescriptions, newest first */
export async function list(user, { q = '' }) {
  const where = user.role === 'patient' ? { patient: { userId: user.id } }
    : user.role === 'doctor' ? { doctor: { userId: user.id } } : {};
  const s = q.trim();
  if (s) {
    const like = { contains: s, mode: 'insensitive' };
    where.OR = [
      { code: like }, { diagnosis: like }, { items: { some: { medicationName: like } } },
      { doctor: { user: { fullName: like } } }, { patient: { user: { fullName: like } } },
    ];
  }
  const rows = await prisma.prescription.findMany({ where, include: INCLUDE, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }] });
  return { items: rows.map(toPrescriptionDto), total: rows.length };
}

/** GET /prescriptions/:id – the patient, the doctor who wrote it, or an admin */
export async function getOne(user, id) {
  const p = await prisma.prescription.findUnique({ where: { id }, include: INCLUDE });
  if (!p || (user.role !== 'admin' && p.patient.userId !== user.id && p.doctor.userId !== user.id)) throw notFound('Prescription');
  return toPrescriptionDto(p);
}

/** GET /prescriptions/verify/:code – public: a pharmacist checks a code. Only non-sensitive details. */
export async function verify(code) {
  const p = await prisma.prescription.findUnique({ where: { code }, include: INCLUDE });
  if (!p) throw notFound('Prescription');
  return {
    code: p.code,
    date: fromDbDate(p.date),
    valid: true,
    doctor: { name: p.doctor.user.fullName, specialty: p.doctor.specialty?.name ?? null, licenseNumber: p.doctor.license },
    patientInitials: p.patient.user.fullName.split(/\s+/).filter(Boolean).map((x) => `${x[0]}.`).join(' '),
    medicationCount: p.items.length,
  };
}

/** A frequency row for the text the doctor chose ("Twice daily"), created when it is new */
async function frequencyId(tx, desc) {
  const found = await tx.frequency.findFirst({ where: { desc: { equals: desc, mode: 'insensitive' } } });
  return found ? found.id : (await tx.frequency.create({ data: { desc } })).id;
}

/**
 * POST /prescriptions – an approved doctor prescribes for one of their patients.
 * Linking it to a confirmed visit that has taken place marks that visit completed.
 */
export async function create(user, { patientId, appointmentId, diagnosis, medications, notes, followUp }) {
  const doctor = await appointmentsRepository.doctorOfUser(user.id);
  if (!doctor) throw forbidden();
  if (doctor.verificationStatus !== 'approved') throw forbidden('Your profile must be verified before you can issue prescriptions.');
  const patient = await prisma.patient.findFirst({ where: { userId: patientId }, include: { user: true } });
  if (!patient) throw validationFailed([{ field: 'patientId', message: 'Select a patient.' }]);
  if (!(await prisma.appointment.count({ where: { doctorId: doctor.id, patientId: patient.id } }))) {
    throw forbidden('You can only prescribe for your own patients.');
  }
  if (followUp) {
    if (followUp.date <= todayISO()) throw validationFailed([{ field: 'followUp.date', message: 'The follow-up must be after today.' }]);
    if (diffDays(followUp.date, todayISO()) > 365) throw validationFailed([{ field: 'followUp.date', message: 'Choose a follow-up within the next year.' }]);
  }
  let appt = null;
  if (appointmentId) {
    appt = await prisma.appointment.findFirst({ where: { id: appointmentId, doctorId: doctor.id, patientId: patient.id }, include: { status: true, prescription: true } });
    if (!appt) throw validationFailed([{ field: 'appointmentId', message: 'The linked appointment does not belong to this patient.' }]);
    if (appt.prescription) throw conflict('A prescription already exists for this appointment.');
  }
  const completedId = await appointmentsRepository.statusId('completed');
  const completes = appt && appt.status.name === 'confirmed' && diffDays(fromDbDate(appt.date), todayISO()) <= 0;

  const rx = await prisma.$transaction(async (tx) => {
    let code;
    do { code = newCode(); } while (await tx.prescription.findUnique({ where: { code }, select: { id: true } }));
    const known = await tx.medication.findMany({ where: { name: { in: medications.map((m) => m.name), mode: 'insensitive' } } });
    const items = [];
    for (const m of medications) {
      items.push({
        medicationId: known.find((k) => k.name.toLowerCase() === m.name.toLowerCase())?.id ?? null,
        medicationName: m.name, dose: m.dose, frequencyId: await frequencyId(tx, m.frequency), duration: m.duration, instructions: m.notes || null,
      });
    }
    const created = await tx.prescription.create({
      data: {
        code, doctorId: doctor.id, patientId: patient.id, appointmentId: appt?.id ?? null, date: toDbDate(todayISO()),
        diagnosis, notes: notes || null, followUpDate: followUp ? toDbDate(followUp.date) : null, followUpNote: followUp?.note || null,
        items: { create: items },
      },
    });
    if (completes) {
      await tx.appointment.update({
        where: { id: appt.id },
        data: { statusId: completedId, statusNote: 'Completed — prescription issued', history: { create: { statusId: completedId, changedById: user.id, note: 'Prescription issued' } } },
      });
    }
    return created;
  });

  await activity.notify(patient.userId, {
    title: 'New prescription',
    body: followUp ? '{0} issued prescription {1} and asked to see you again on {2}.' : '{0} issued prescription {1}.',
    vars: { 0: doctor.user.fullName, 1: rx.code, ...(followUp && { 2: `@@date:${followUp.date}@@` }) },
    link: `/patient/prescriptions/${rx.id}`,
  });
  return { ...(await getOne(user, rx.id)), appointmentCompleted: !!completes };
}
