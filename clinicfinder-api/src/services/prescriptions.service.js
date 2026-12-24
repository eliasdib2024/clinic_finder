// prescriptions.service.js – digital prescriptions with a public RX-XXXX-NN verification code
import { randomInt } from 'node:crypto';
import { HttpError, notFound, forbidden, conflict, validationFailed } from '../errors/http-error.js';
import { prisma } from '../config/prisma.js';
import * as appointmentsRepository from '../repositories/appointments.repository.js';
import * as activity from '../repositories/activity.repository.js';
import { practiceOf, patientSummary } from '../utils/appointment-dto.js';
import { todayISO, diffDays, toDbDate, fromDbDate } from '../utils/time.js';
import { allergyConflicts } from '../utils/allergies.js';
import { logger } from '../loggers/logger.js';
import { prescriptionPdf, prescriptionFileName } from '../pdf/prescription-pdf.js';
import { sendPrescription } from './mail.service.js';
import { config } from '../config/env.js';
import { paged, skipTake, like, sameText, orderByOf } from '../utils/pagination.js';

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
const PRESCRIPTION_SORTS = {
  date: (o) => [{ date: o }, { createdAt: o }],
  createdAt: (o) => ({ createdAt: o }),
  code: (o) => ({ code: o }),
};

/**
 * GET /prescriptions – the caller's prescriptions (a patient's own, a doctor's issued ones, every one for an admin),
 * searched, filtered, sorted and paged in the database. `facets.doctors` lists the doctors of the caller's
 * prescriptions (for the "Doctor" filter), whatever the current page.
 */
export async function list(user, { q, doctorId, patientId, medication, dateFrom, dateTo, sortBy, order, page, pageSize }) {
  const mine = user.role === 'patient' ? { patient: { userId: user.id } }
    : user.role === 'doctor' ? { doctor: { userId: user.id } } : {};
  const and = [mine];
  if (q) {
    and.push({ OR: [
      { code: like(q) }, { diagnosis: like(q) }, { items: { some: { medicationName: like(q) } } },
      { doctor: { user: { fullName: like(q) } } }, { patient: { user: { fullName: like(q) } } },
    ] });
  }
  if (doctorId) and.push({ doctorId });
  if (patientId) and.push({ patient: { userId: patientId } });
  if (medication) and.push({ items: { some: { medicationName: like(medication) } } });
  if (dateFrom || dateTo) and.push({ date: { ...(dateFrom && { gte: toDbDate(dateFrom) }), ...(dateTo && { lte: toDbDate(dateTo) }) } });
  const where = { AND: and };

  const [rows, total, doctors] = await prisma.$transaction([
    prisma.prescription.findMany({ where, include: INCLUDE, orderBy: orderByOf(PRESCRIPTION_SORTS, sortBy, order), ...skipTake({ page, pageSize }) }),
    prisma.prescription.count({ where }),
    prisma.doctor.findMany({
      where: { prescriptions: { some: mine } },
      select: { id: true, user: { select: { fullName: true } } }, orderBy: { user: { fullName: 'asc' } },
    }),
  ]);
  return paged(rows.map(toPrescriptionDto), total, { page, pageSize }, {
    facets: { doctors: doctors.map((d) => ({ id: d.id, name: d.user.fullName })) },
  });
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
  const found = await tx.frequency.findFirst({ where: { desc: sameText(desc) } });
  return found ? found.id : (await tx.frequency.create({ data: { desc } })).id;
}

/**
 * POST /prescriptions – an approved doctor prescribes for one of their patients.
 * Linking it to a confirmed visit that has taken place marks that visit completed.
 */
export async function create(user, { patientId, appointmentId, diagnosis, medications, notes, followUp, acknowledgeAllergies = false }) {
  const doctor = await appointmentsRepository.doctorOfUser(user.id);
  if (!doctor) throw forbidden('DOCTOR_PROFILE_MISSING', 'Your doctor profile could not be found. Please sign in again.');
  if (doctor.verificationStatus !== 'approved') throw forbidden('PRESCRIPTION_DOCTOR_NOT_VERIFIED', 'Your profile must be verified before you can issue prescriptions.');
  const patient = await prisma.patient.findFirst({ where: { userId: patientId }, include: { user: true } });
  if (!patient) throw validationFailed('PRESCRIPTION_PATIENT_UNKNOWN', [{ field: 'patientId', message: 'Select a patient.' }]);
  if (!(await prisma.appointment.count({ where: { doctorId: doctor.id, patientId: patient.id } }))) {
    throw forbidden('PRESCRIPTION_NOT_YOUR_PATIENT', 'You can only prescribe for your own patients.');
  }
  if (followUp) {
    if (followUp.date <= todayISO()) throw validationFailed('PRESCRIPTION_FOLLOW_UP_IN_PAST', [{ field: 'followUp.date', message: 'The follow-up must be after today.' }]);
    if (diffDays(followUp.date, todayISO()) > 365) throw validationFailed('PRESCRIPTION_FOLLOW_UP_TOO_FAR', [{ field: 'followUp.date', message: 'Choose a follow-up within the next year.' }]);
  }
  let appt = null;
  if (appointmentId) {
    appt = await prisma.appointment.findFirst({ where: { id: appointmentId, doctorId: doctor.id, patientId: patient.id }, include: { status: true, prescription: true } });
    if (!appt) throw validationFailed('PRESCRIPTION_APPOINTMENT_MISMATCH', [{ field: 'appointmentId', message: 'The linked appointment does not belong to this patient.' }]);
    if (appt.prescription) throw conflict('PRESCRIPTION_ALREADY_EXISTS', 'A prescription already exists for this appointment.');
  }
  // Allergy check: the same rule as the warning on the form. A conflict needs the doctor's explicit
  // confirmation (acknowledgeAllergies) – the warning cannot be skipped by calling the API directly.
  const [allergies, catalog] = await Promise.all([
    prisma.patientAllergy.findMany({ where: { patientId: patient.id }, select: { name: true } }),
    prisma.medication.findMany({ select: { name: true, allergenGroup: true } }),
  ]);
  const clashes = medications
    .map((m, i) => ({ i, found: allergyConflicts(m.name, allergies.map((a) => a.name), catalog) }))
    .filter((c) => c.found.length);
  if (clashes.length && !acknowledgeAllergies) {
    const list = [...new Set(clashes.flatMap((c) => c.found))].join(', ');
    throw conflict('PRESCRIPTION_ALLERGY_CONFLICT', `Possible allergy conflict: the patient is allergic to ${list}. Review the medications, or confirm to prescribe anyway.`,
      clashes.map((c) => ({ field: `medications.${c.i}.name`, message: `Possible allergy conflict: patient is allergic to ${c.found.join(', ')}.` })));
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

  if (clashes.length) logger.info({ prescriptionId: rx.id, doctorId: doctor.id, items: clashes.map((c) => c.i) }, 'prescribed despite an allergy warning');
  await activity.notify(patient.userId, {
    title: 'New prescription',
    body: followUp ? '{0} issued prescription {1} and asked to see you again on {2}.' : '{0} issued prescription {1}.',
    vars: { 0: doctor.user.fullName, 1: rx.code, ...(followUp && { 2: `@@date:${followUp.date}@@` }) },
    link: `/patient/prescriptions/${rx.id}`,
  });
  return { ...(await getOne(user, rx.id)), appointmentCompleted: !!completes };
}

/**
 * POST /prescriptions/:id/email – the doctor who wrote the prescription emails it to the patient
 * as a PDF built from the database. Waits for the mail server: 502 when the email could not be sent.
 */
/** POST /prescriptions/:id/email – language: the doctor's choice (en | fr | ar), else the patient's own language */
export async function emailToPatient(user, id, { language } = {}) {
  const p = await prisma.prescription.findUnique({ where: { id }, include: INCLUDE });
  if (!p || p.doctor.userId !== user.id) throw notFound('Prescription');
  const patient = await prisma.user.findUnique({
    where: { id: p.patient.userId }, select: { id: true, fullName: true, email: true, language: true, status: true },
  });
  if (patient.status !== 'active') throw conflict('PRESCRIPTION_EMAIL_PATIENT_INACTIVE', 'This patient’s account is not active, so the prescription cannot be emailed.');

  const lang = language ?? patient.language ?? 'en';
  const rx = toPrescriptionDto(p);
  const pdf = await prescriptionPdf(rx, { language: lang });
  const fileName = prescriptionFileName(rx);
  try {
    await sendPrescription({ ...patient, language: lang }, {
      doctorName: rx.doctor.name, code: rx.code, date: rx.date, pdf, fileName,
      link: `${config.appUrl}/patient/prescriptions/${rx.id}`,
    });
  } catch (err) {
    logger.error({ prescriptionId: id, smtpError: err.code, smtpResponse: err.response }, `prescription email could not be sent: ${err.message}`);
    throw new HttpError(502, 'PRESCRIPTION_EMAIL_SEND_FAILED', 'The email could not be sent. Please try again in a few minutes.');
  }
  // The email has left: a problem from here on must not turn the answer into an error
  try {
    await activity.logActivity('{0} emailed prescription {1} to {2}', 'booking', { 0: rx.doctor.name, 1: rx.code, 2: patient.fullName });
    await activity.notify(patient.id, {
      title: 'Prescription sent by email', body: '{0} emailed you prescription {1}.',
      vars: { 0: rx.doctor.name, 1: rx.code }, link: `/patient/prescriptions/${rx.id}`,
    });
  } catch (err) {
    logger.error({ prescriptionId: id, err }, 'prescription emailed, but the activity log / notification failed');
  }
  return { sentTo: patient.email, fileName, code: rx.code, language: lang };
}
