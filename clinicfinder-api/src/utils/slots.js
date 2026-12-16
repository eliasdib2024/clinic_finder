// slots.js – the booking engine. The same rules as the website's slot picker
// (clinicfinder-web/src/lib/schedule.js); this copy is the one that decides at booking time.
import { clinicNow, toMinutes, toHHMM, addDays, diffDays, weekdayOf } from './time.js';

export const ACTIVE_STATUSES = ['pending', 'confirmed'];
export const MIN_LEAD_MINUTES = 15;          // no booking that starts in less than 15 minutes
export const BOOKING_WINDOW_DAYS = 14;       // bookings open 14 days ahead
export const NEXT_AVAILABLE_DAYS = 21;
export const SLOT_LENGTHS = [15, 20, 30, 45, 60];
export const WEEKDAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

const day = (enabled, start = '09:00', end = '17:00', breaks = [{ start: '13:00', end: '14:00' }]) => ({ enabled, start, end, breaks });

/** The week a doctor gets until they save their own */
export const defaultSchedule = () => ({
  mon: day(true), tue: day(true), wed: day(true), thu: day(true), fri: day(true),
  sat: day(true, '09:00', '13:00', []), sun: day(false, '09:00', '13:00', []),
});

const overlaps = (aStart, aEnd, bStart, bEnd) => aStart < bEnd && bStart < aEnd;

/** Every slot start of one day's working hours, ignoring bookings */
export function daySlots(cfg, slotLength) {
  if (!cfg?.enabled) return [];
  const start = toMinutes(cfg.start);
  const end = toMinutes(cfg.end);
  const breaks = (cfg.breaks ?? []).map((b) => [toMinutes(b.start), toMinutes(b.end)]);
  const out = [];
  for (let t = start; t + slotLength <= end; t += slotLength) {
    if (!breaks.some(([bs, be]) => overlaps(t, t + slotLength, bs, be))) out.push(toHHMM(t));
  }
  return out;
}

/**
 * Free slots of one doctor on one date.
 * plan: { schedule, slotLength, blockedDates: ['YYYY-MM-DD'] }
 * busy: [{ date, time, duration, id? }] – active bookings of this doctor
 */
export function freeSlots(plan, iso, busy = [], { ignoreAppointmentId, at = new Date() } = {}) {
  const now = clinicNow(at);
  if (diffDays(iso, now.date) < 0) return [];
  if (plan.blockedDates.includes(iso)) return [];
  const len = plan.slotLength;
  const taken = busy
    .filter((b) => b.date === iso && b.id !== ignoreAppointmentId)
    .map((b) => [toMinutes(b.time), toMinutes(b.time) + (b.duration || len)]);
  return daySlots(plan.schedule[weekdayOf(iso)], len)
    .filter((t) => {
      const s = toMinutes(t);
      if (taken.some(([bs, be]) => overlaps(s, s + len, bs, be))) return false;
      if (iso === now.date && s <= now.minutes + MIN_LEAD_MINUTES) return false;
      return true;
    })
    .map((time) => ({ time, period: toMinutes(time) < 720 ? 'morning' : 'afternoon' }));
}

/** { 'YYYY-MM-DD': number of free slots } for the next `days` days */
export function availabilityMap(plan, busy, days = BOOKING_WINDOW_DAYS, at = new Date()) {
  const start = clinicNow(at).date;
  const out = {};
  for (let i = 0; i < days; i++) { const iso = addDays(start, i); out[iso] = freeSlots(plan, iso, busy, { at }).length; }
  return out;
}

/** First free slot in the next `days` days: { date, time } or null */
export function nextAvailable(plan, busy, days = NEXT_AVAILABLE_DAYS, at = new Date()) {
  const start = clinicNow(at).date;
  for (let i = 0; i < days; i++) {
    const iso = addDays(start, i);
    const slots = freeSlots(plan, iso, busy, { at });
    if (slots.length) return { date: iso, time: slots[0].time };
  }
  return null;
}
