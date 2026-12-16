// schedule.service.js – a doctor's week, and the free slots patients can book
import { notFound } from '../errors/http-error.js';
import { prisma } from '../config/prisma.js';
import * as scheduleRepository from '../repositories/schedule.repository.js';
import { VISIBLE_DOCTOR } from '../repositories/includes.js';
import { defaultSchedule, freeSlots, availabilityMap, nextAvailable, BOOKING_WINDOW_DAYS, NEXT_AVAILABLE_DAYS, WEEKDAY_KEYS } from '../utils/slots.js';
import { todayISO, addDays, fromDbDate, fromDbTime } from '../utils/time.js';

/**
 * The booking plan of a doctor row loaded with SCHEDULE_INCLUDE:
 * { schedule: { mon: { enabled, start, end, breaks } … }, slotLength, autoConfirm, blockedDates: [{ date, note }], configured }
 * A doctor who never saved a week gets the default week (Mon–Fri 9–17 with a lunch break, Sat morning).
 */
export function planOf(d) {
  const configured = (d.workingHours?.length ?? 0) > 0;
  const schedule = defaultSchedule();
  if (configured) {
    for (const key of WEEKDAY_KEYS) schedule[key] = { ...schedule[key], enabled: false, breaks: [] };
    for (const w of d.workingHours) {
      schedule[w.weekday] = {
        enabled: w.enabled, start: fromDbTime(w.start), end: fromDbTime(w.end),
        breaks: (w.breaks ?? []).map((b) => ({ start: fromDbTime(b.start), end: fromDbTime(b.end) })),
      };
    }
  }
  const today = todayISO();
  return {
    schedule,
    slotLength: d.slotLength,
    autoConfirm: d.autoConfirm,
    blockedDates: (d.blockedDates ?? []).map((b) => ({ date: fromDbDate(b.date), note: b.note ?? '' })).filter((b) => b.date >= today),
    configured,
  };
}

/** The shape the slot engine needs */
export const enginePlan = (plan) => ({ schedule: plan.schedule, slotLength: plan.slotLength, blockedDates: plan.blockedDates.map((b) => b.date) });

async function visibleDoctorWithSchedule(id) {
  const d = await prisma.doctor.findFirst({ where: { id, ...VISIBLE_DOCTOR }, include: scheduleRepository.SCHEDULE_INCLUDE });
  if (!d) throw notFound(`Doctor ${id}`);
  return d;
}

/** Free slots of a public doctor on one date (GET /directory/doctors/:id/slots?date=) */
export async function slotsOn(doctorId, date) {
  const d = await visibleDoctorWithSchedule(doctorId);
  const busy = (await scheduleRepository.busyByDoctor([d.id], date, date))[d.id];
  return { date, slotLength: d.slotLength, slots: freeSlots(enginePlan(planOf(d)), date, busy) };
}

/** Free-slot count per day for the booking window (GET /directory/doctors/:id/availability) */
export async function availability(doctorId, days = BOOKING_WINDOW_DAYS) {
  const d = await visibleDoctorWithSchedule(doctorId);
  const today = todayISO();
  const busy = (await scheduleRepository.busyByDoctor([d.id], today, addDays(today, days)))[d.id];
  const plan = enginePlan(planOf(d));
  return { days: availabilityMap(plan, busy, days), nextAvailable: nextAvailable(plan, busy) };
}

/** Next free slot of many doctors at once (directory cards): { doctorId: { date, time } | null } */
export async function nextAvailableFor(doctors) {
  if (!doctors.length) return {};
  const today = todayISO();
  const busy = await scheduleRepository.busyByDoctor(doctors.map((d) => d.id), today, addDays(today, NEXT_AVAILABLE_DAYS));
  return Object.fromEntries(doctors.map((d) => [d.id, nextAvailable(enginePlan(planOf(d)), busy[d.id])]));
}

/** Booked times of many doctors for the next weeks (no patient details) – lets the website show free slots */
export async function busyFor(doctors) {
  if (!doctors.length) return {};
  const today = todayISO();
  return scheduleRepository.busyByDoctor(doctors.map((d) => d.id), today, addDays(today, NEXT_AVAILABLE_DAYS));
}
