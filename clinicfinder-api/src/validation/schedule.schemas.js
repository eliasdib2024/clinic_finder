import { z } from 'zod';
import { isoDate } from './common.schemas.js';
import { SLOT_LENGTHS, WEEKDAY_KEYS } from '../utils/slots.js';
import { toMinutes, todayISO } from '../utils/time.js';

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use the format HH:MM (24 h).');
const range = z.object({ start: hhmm, end: hhmm }).strict();

const dayPlan = z.object({
  enabled: z.boolean(),
  start: hhmm,
  end: hhmm,
  breaks: z.array(range).max(4, 'At most 4 breaks a day.').default([]),
}).strict().superRefine((d, ctx) => {
  if (!d.enabled) return;
  const s = toMinutes(d.start); const e = toMinutes(d.end);
  if (e <= s) { ctx.addIssue({ code: 'custom', path: ['end'], message: 'The end time must be after the start time.' }); return; }
  const sorted = [...d.breaks].sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
  sorted.forEach((b, i) => {
    const bs = toMinutes(b.start); const be = toMinutes(b.end);
    if (be <= bs) ctx.addIssue({ code: 'custom', path: ['breaks', i], message: 'A break must end after it starts.' });
    else if (bs < s || be > e) ctx.addIssue({ code: 'custom', path: ['breaks', i], message: 'A break must be inside the working hours.' });
    else if (i > 0 && bs < toMinutes(sorted[i - 1].end)) ctx.addIssue({ code: 'custom', path: ['breaks', i], message: 'Breaks cannot overlap.' });
  });
});

// PUT /doctors/me/schedule – the whole week, slot length, auto-confirm and days off
export const scheduleBody = z.object({
  schedule: z.object(Object.fromEntries(WEEKDAY_KEYS.map((k) => [k, dayPlan]))).strict(),
  slotLength: z.coerce.number().refine((n) => SLOT_LENGTHS.includes(n), 'Choose a valid appointment length.'),   // SLOT_LENGTHS in /lookups
  autoConfirm: z.boolean(),
  blockedDates: z.array(z.object({
    date: isoDate.refine((d) => d >= todayISO(), 'A day off cannot be in the past.'),
    note: z.string().trim().max(200).optional().default(''),
  }).strict()).max(90, 'At most 90 days off.')
    .refine((list) => new Set(list.map((b) => b.date)).size === list.length, 'Each day off can be listed once.')
    .default([]),
}).strict();

// GET /directory/doctors/:id/slots?date=YYYY-MM-DD
export const slotsQuery = z.object({ date: isoDate }).strict();

// GET /directory/doctors/:id/availability?days=14
export const availabilityQuery = z.object({ days: z.coerce.number().int().min(1).max(21).default(14) }).strict();
