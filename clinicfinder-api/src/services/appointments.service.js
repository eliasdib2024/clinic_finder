// appointments.service.js – booking, rescheduling and the status lifecycle of a visit
//
//   pending ──► confirmed ──► completed
//      │            │  └────► no-show
//      ├──► declined └──────► cancelled
//      └──► cancelled
import { HttpError, notFound, forbidden, conflict, validationFailed } from '../errors/http-error.js';
import * as repo from '../repositories/appointments.repository.js';
import * as scheduleRepository from '../repositories/schedule.repository.js';
import * as activity from '../repositories/activity.repository.js';
import { VISIBLE_DOCTOR } from '../repositories/includes.js';
import { prisma } from '../config/prisma.js';
import { planOf, enginePlan } from './schedule.service.js';
import { freeSlots, ACTIVE_STATUSES, BOOKING_WINDOW_DAYS } from '../utils/slots.js';
import { todayISO, diffDays, toMinutes, minutesUntil, toDbDate, toDbTime, fromDbDate, fromDbTime } from '../utils/time.js';
import { toAppointmentDto } from '../utils/appointment-dto.js';

// The API speaks 'no-show'; the database row is 'no_show'
export const toDbStatus = (s) => (s === 'no-show' ? 'no_show' : s);
export const fromDbStatus = (s) => (s === 'no_show' ? 'no-show' : s);

export const TRANSITIONS = {
  pending: ['confirmed', 'declined', 'cancelled'],
  confirmed: ['completed', 'cancelled', 'no-show'],
  completed: [], cancelled: [], declined: [], 'no-show': [],
};

/** '' when the appointment may move to `to`, otherwise why not */
export function transitionError(a, to) {
  const from = fromDbStatus(a.status.name);
  if (!TRANSITIONS[from].includes(to)) {
    return TRANSITIONS[from].length === 0
      ? `This appointment is ${from} and can no longer change.`
      : `A ${from} appointment cannot become ${to}.`;
  }
  if ((to === 'completed' || to === 'no-show') && diffDays(fromDbDate(a.date), todayISO()) > 0) {
    return 'An appointment cannot be marked completed or no-show before its date.';
  }
  return '';
}

const APPOINTMENT_PEOPLE = {
  doctor: { include: { user: { select: { fullName: true } } } },
  patient: { include: { user: { select: { fullName: true } } } },
};

// In-app messages: @@when:…@@ is shown in each reader's language and format by the website
const when = (date, time) => `@@when:${date}T${time}@@`;

const SCOPES = {
  // still to come (with 12 hours of grace so today's late visit stays on the list)
  upcoming: (a) => ACTIVE_STATUSES.includes(a.status) && minutesUntil(a.date, a.time) + a.duration > -12 * 60,
};

async function caller(user) {
  if (user.role === 'patient') {
    const patient = await repo.patientOfUser(user.id);
    if (!patient) throw forbidden();
    return { patient };
  }
  if (user.role === 'doctor') {
    const doctor = await repo.doctorOfUser(user.id);
    if (!doctor) throw forbidden();
    return { doctor };
  }
  return {};   // admin
}

/** GET /appointments – the caller's visits. scope: upcoming | past | cancelled | all */
export async function list(user, { scope = 'all', status, date }) {
  const { patient, doctor } = await caller(user);
  const where = {
    ...(patient && { patientId: patient.id }),
    ...(doctor && { doctorId: doctor.id }),
    ...(status && { status: { name: toDbStatus(status) } }),
    ...(date && { date: toDbDate(date) }),
    ...(scope === 'cancelled' && { status: { name: { in: ['cancelled', 'declined'] } } }),
  };
  let items = (await repo.findMany(where, [{ date: 'desc' }, { time: 'desc' }])).map(toAppointmentDto);
  if (scope === 'upcoming') items = items.filter(SCOPES.upcoming);
  if (scope === 'past') items = items.filter((a) => !SCOPES.upcoming(a) && !['cancelled', 'declined'].includes(a.status));
  if (scope === 'upcoming' || date) items.reverse();   // soonest first
  return { items, total: items.length };
}

/** GET /appointments/:id – the patient, the doctor or an admin */
export async function getOne(user, id) {
  const a = await repo.findById(id);
  if (!a) throw notFound('Appointment');
  if (user.role !== 'admin' && a.patient.userId !== user.id && a.doctor.userId !== user.id) throw notFound('Appointment');
  return toAppointmentDto(a);
}

// ------------------------------------------------------------------ booking

async function bookableDoctor(doctorId) {
  const d = await prisma.doctor.findFirst({
    where: { id: doctorId, ...VISIBLE_DOCTOR },
    include: { ...scheduleRepository.SCHEDULE_INCLUDE, user: true },
  });
  if (!d) throw new HttpError(404, 'This doctor is not accepting bookings.');
  return d;
}

function checkWindow(date) {
  if (diffDays(date, todayISO()) < 0) throw validationFailed([{ field: 'date', message: 'Choose a date from today on.' }]);
  if (diffDays(date, todayISO()) >= BOOKING_WINDOW_DAYS) throw validationFailed([{ field: 'date', message: 'Bookings open 14 days in advance.' }]);
}

/** Is the slot still free for this doctor, and is the patient free at that time? (inside the booking lock) */
async function checkSlot(tx, d, patientId, date, time, ignoreId) {
  const busy = await tx.appointment.findMany({
    where: { doctorId: d.id, date: toDbDate(date), status: { name: { in: ACTIVE_STATUSES } } },
    select: { id: true, time: true, duration: true },
  });
  const slots = freeSlots(enginePlan(planOf(d)), date,
    busy.map((b) => ({ id: b.id, date, time: fromDbTime(b.time), duration: b.duration })), { ignoreAppointmentId: ignoreId });
  if (!slots.some((s) => s.time === time)) {
    throw conflict('Sorry — that time was just taken or is no longer available. Please pick another slot.');
  }
  const mine = await tx.appointment.findMany({
    where: { patientId, date: toDbDate(date), status: { name: { in: ACTIVE_STATUSES } }, ...(ignoreId && { id: { not: ignoreId } }) },
    select: { time: true, duration: true },
  });
  const s = toMinutes(time);
  const clash = mine.find((m) => { const ms = toMinutes(fromDbTime(m.time)); return s < ms + m.duration && ms < s + d.slotLength; });
  if (clash) throw conflict(`You already have a booking on ${when(date, fromDbTime(clash.time))}. Cancel or reschedule it first.`);
}

/** POST /appointments – a patient books a free slot */
export async function create(user, { doctorId, date, time, type, reason }) {
  const { patient } = await caller(user);
  if (!patient) throw forbidden('Only patients can book appointments.');
  const d = await bookableDoctor(doctorId);
  checkWindow(date);
  if (type === 'video' && !d.videoConsult) throw validationFailed([{ field: 'type', message: 'This doctor does not offer video consultations.' }]);

  const confirmed = d.autoConfirm;
  const [pendingId, confirmedId] = [await repo.statusId('pending'), await repo.statusId('confirmed')];
  const id = await repo.withBookingLock(d.id, patient.id, async (tx) => {
    await checkSlot(tx, d, patient.id, date, time);
    const a = await tx.appointment.create({
      data: {
        patientId: patient.id, doctorId: d.id, date: toDbDate(date), time: toDbTime(time), duration: d.slotLength,
        type: type === 'video' ? 'video' : 'in_person', reason,
        statusId: confirmed ? confirmedId : pendingId, statusNote: confirmed ? 'Automatically confirmed' : null,
        history: {
          create: [
            { statusId: pendingId, changedById: user.id },
            ...(confirmed ? [{ statusId: confirmedId, changedById: null, note: 'Auto-confirm' }] : []),
          ],
        },
      },
    });
    return a.id;
  });

  if (d.user.notifyNewBooking) {
    await activity.notify(d.userId, {
      title: confirmed ? 'New confirmed booking' : 'New booking request',
      body: type === 'video' ? '{0} booked {1} (video).' : '{0} booked {1}.',
      vars: { 0: patient.user.fullName, 1: when(date, time) },
      link: confirmed ? '/doctor/appointments' : '/doctor/appointments?tab=pending',
    });
  }
  await activity.notify(user.id, {
    title: confirmed ? 'Appointment confirmed' : 'Request sent', body: '{0} — {1}.',
    vars: { 0: d.user.fullName, 1: when(date, time) }, link: '/patient/appointments', kind: confirmed ? 'success' : 'info',
  });
  await activity.logActivity('{0} booked {1}', 'booking', { 0: patient.user.fullName, 1: d.user.fullName });
  return toAppointmentDto(await repo.findById(id));
}

/** PATCH /appointments/:id/reschedule – the patient moves an active visit. Back to pending unless auto-confirm. */
export async function reschedule(user, id, { date, time }) {
  const { patient } = await caller(user);
  const a = await repo.findById(id);
  if (!patient || !a || a.patientId !== patient.id) throw notFound('Appointment');
  const status = fromDbStatus(a.status.name);
  if (!ACTIVE_STATUSES.includes(status)) throw conflict(`A ${status} appointment cannot be rescheduled.`);
  const from = { date: fromDbDate(a.date), time: fromDbTime(a.time) };
  if (from.date === date && from.time === time) throw validationFailed([{ field: 'time', message: 'Pick a different time to reschedule.' }]);
  checkWindow(date);
  const d = await bookableDoctor(a.doctorId);
  const next = d.autoConfirm ? 'confirmed' : 'pending';
  const nextId = await repo.statusId(next);
  const note = `Rescheduled from ${when(from.date, from.time)}`;

  await repo.withBookingLock(d.id, patient.id, async (tx) => {
    await checkSlot(tx, d, patient.id, date, time, a.id);
    await tx.appointment.update({
      where: { id },
      data: {
        date: toDbDate(date), time: toDbTime(time), duration: d.slotLength, statusId: nextId, statusNote: note,
        rescheduledFromDate: a.date, rescheduledFromTime: a.time,
        history: { create: { statusId: nextId, changedById: user.id, note } },
      },
    });
  });
  await activity.notify(d.userId, {
    title: 'Appointment rescheduled', body: '{0} moved their visit to {1}.',
    vars: { 0: patient.user.fullName, 1: when(date, time) }, link: '/doctor/appointments', kind: 'warning',
  });
  return toAppointmentDto(await repo.findById(id));
}

/** POST /appointments/:id/cancel – the patient or the doctor */
export async function cancel(user, id, { reason = '' }) {
  const a = await repo.findById(id);
  if (!a || (a.patient.userId !== user.id && a.doctor.userId !== user.id)) throw notFound('Appointment');
  const err = transitionError(a, 'cancelled');
  if (err) throw conflict(err);
  const byPatient = a.patient.userId === user.id;
  const date = fromDbDate(a.date); const time = fromDbTime(a.time);
  const note = reason || (byPatient ? 'Cancelled by patient' : 'Cancelled by doctor');
  const cancelledId = await repo.statusId('cancelled');
  await prisma.appointment.update({
    where: { id },
    data: {
      statusId: cancelledId, statusNote: note,
      lateCancellation: byPatient && minutesUntil(date, time) < 24 * 60,   // under 24 hours' notice
      history: { create: { statusId: cancelledId, changedById: user.id, note } },
    },
  });
  await activity.notify(byPatient ? a.doctor.userId : a.patient.userId, {
    title: 'Appointment cancelled', body: '{0} cancelled the visit on {1}.{2}',
    vars: { 0: byPatient ? a.patient.user.fullName : a.doctor.user.fullName, 1: when(date, time), 2: reason ? ` “${reason}”` : '' },
    link: byPatient ? '/doctor/appointments' : '/patient/appointments?tab=cancelled', kind: 'warning',
  });
  return toAppointmentDto(await repo.findById(id));
}

const STATUS_MESSAGES = {
  confirmed: ['Appointment confirmed', '{0} confirmed your visit on {1}.', 'success'],
  declined: ['Booking declined', '{0} declined your request for {1}: “{2}”', 'warning'],
  completed: ['How was your visit?', 'Your visit with {0} is completed. Rate it to help other patients.', 'info'],
  'no-show': ['Missed appointment', 'You were marked as a no-show for {1}.', 'warning'],
};

/** PATCH /appointments/:id/status – the doctor confirms, declines, completes or marks a no-show */
export async function updateStatus(user, id, { status, note = '' }) {
  const { doctor } = await caller(user);
  const a = await repo.findById(id);
  if (!doctor || !a || a.doctorId !== doctor.id) throw notFound('Appointment');
  const err = transitionError(a, status);
  if (err) throw conflict(err);
  const sid = await repo.statusId(toDbStatus(status));
  await prisma.appointment.update({
    where: { id },
    data: { statusId: sid, statusNote: note || null, history: { create: { statusId: sid, changedById: user.id, note: note || null } } },
  });
  const [title, body, kind] = STATUS_MESSAGES[status];
  await activity.notify(a.patient.userId, {
    title, body, kind,
    vars: { 0: doctor.user.fullName, 1: when(fromDbDate(a.date), fromDbTime(a.time)), 2: note },
    link: status === 'declined' ? '/patient/appointments?tab=cancelled' : status === 'completed' ? `/patient/appointments?tab=past&rate=${doctor.id}` : '/patient/appointments',
  });
  return toAppointmentDto(await repo.findById(id));
}

/**
 * Cancels every future active visit of a doctor or patient whose account is suspended or closed,
 * and tells the other side. Returns how many were cancelled.
 */
export async function cancelFutureFor(userId, note) {
  const today = toDbDate(todayISO());
  const rows = await prisma.appointment.findMany({
    where: {
      date: { gte: today }, status: { name: { in: ACTIVE_STATUSES } },
      OR: [{ patient: { userId } }, { doctor: { userId } }],
    },
    include: APPOINTMENT_PEOPLE,
  });
  if (!rows.length) return 0;
  const cancelledId = await repo.statusId('cancelled');
  for (const a of rows) {
    await prisma.appointment.update({
      where: { id: a.id },
      data: { statusId: cancelledId, statusNote: note, history: { create: { statusId: cancelledId, changedById: null, note } } },
    });
    const doctorSide = a.doctor.userId === userId;
    await activity.notify(doctorSide ? a.patient.userId : a.doctor.userId, {
      title: 'Appointment cancelled', body: '{0} cancelled the visit on {1}.{2}',
      vars: { 0: doctorSide ? a.doctor.user.fullName : a.patient.user.fullName, 1: when(fromDbDate(a.date), fromDbTime(a.time)), 2: '' },
      link: doctorSide ? '/patient/appointments?tab=cancelled' : '/doctor/appointments', kind: 'warning',
    });
  }
  return rows.length;
}
