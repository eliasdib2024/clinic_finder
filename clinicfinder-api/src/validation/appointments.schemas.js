import { z } from 'zod';
import { id, isoDate, search, sortBy, order, paginationOf, withPageSize, dateRangeOk, dateRangeIssue } from './common.schemas.js';

const time = z.string({ error: 'Choose a time.' }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a time.');

// POST /appointments
export const createAppointmentBody = z.object({
  doctorId: id,
  date: isoDate,
  time,
  type: z.enum(['in-person', 'video'], { error: 'Choose in person or video.' }).default('in-person'),
  reason: z.string({ error: 'Please describe the reason for your visit.' }).trim()
    .min(3, 'Please describe the reason for your visit.').max(500, 'Keep it under 500 characters.'),
}).strict();

// PATCH /appointments/:id/reschedule
export const rescheduleBody = z.object({ date: isoDate, time }).strict();

// POST /appointments/:id/cancel
export const cancelBody = z.object({ reason: z.string().trim().max(300, 'Keep it under 300 characters.').optional().default('') }).strict();

// PATCH /appointments/:id/status – the doctor's decisions (cancelling has its own route)
export const statusBody = z.object({
  status: z.enum(['confirmed', 'declined', 'completed', 'no-show'], { error: 'Unsupported status.' }),
  note: z.string().trim().max(300, 'Keep it under 300 characters.').optional().default(''),
}).strict().refine((b) => b.status !== 'declined' || b.note.length >= 3, { path: ['note'], message: 'Add a short message for the patient.' });

// GET /appointments
const STATUSES = ['pending', 'confirmed', 'declined', 'cancelled', 'completed', 'no-show'];
// "pending,confirmed" (or a repeated parameter) → ['pending', 'confirmed']
const statusList = z.preprocess(
  (v) => (v === undefined || v === '' ? undefined : (Array.isArray(v) ? v : String(v).split(',')).map((s) => String(s).trim()).filter(Boolean)),
  z.array(z.enum(STATUSES, { error: 'Choose a valid appointment status.' })).max(STATUSES.length).optional(),
);

// GET /appointments – searched, filtered, sorted and paged by the database
//   scope      upcoming | past | cancelled | all
//   status     one status or several (comma-separated)
//   date       one day · dateFrom / dateTo: a range (YYYY-MM-DD)
//   type       in-person | video
//   doctorId   (patients, admins) the doctor · patientId (doctors, admins) the patient's user id
//   q          patient name, doctor name or the reason for the visit
//   sortBy     date | createdAt | status | upcomingFirst (coming visits soonest first, then past ones latest first)
//   Defaults:  upcoming → date asc; everything else → date desc
export const listAppointmentsQuery = z.object({
  scope: z.enum(['upcoming', 'past', 'cancelled', 'all'], { error: 'Choose upcoming, past, cancelled or all.' }).default('all'),
  status: statusList,
  date: isoDate.optional(),
  dateFrom: isoDate.optional(),
  dateTo: isoDate.optional(),
  type: z.enum(['in-person', 'video'], { error: 'Choose in person or video.' }).optional(),
  doctorId: id.optional(),
  patientId: id.optional(),
  q: search,
  sortBy: sortBy(['date', 'createdAt', 'status', 'upcomingFirst']).optional(),
  order: order.optional(),
  ...paginationOf(100),
}).strict().refine(dateRangeOk, dateRangeIssue).transform(withPageSize(20));
