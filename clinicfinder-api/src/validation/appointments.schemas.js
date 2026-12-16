import { z } from 'zod';
import { id, isoDate } from './common.schemas.js';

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
export const listAppointmentsQuery = z.object({
  scope: z.enum(['upcoming', 'past', 'cancelled', 'all']).default('all'),
  status: z.enum(['pending', 'confirmed', 'declined', 'cancelled', 'completed', 'no-show']).optional(),
  date: isoDate.optional(),
}).strict();
