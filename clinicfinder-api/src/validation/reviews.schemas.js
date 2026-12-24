import { z } from 'zod';
import { id, pagination, search, sortBy, order } from './common.schemas.js';

// PUT /reviews/doctors/:doctorId – write or change my review of a doctor
export const reviewBody = z.object({
  rating: z.coerce.number({ error: 'Choose a rating from 1 to 5 stars.' }).int('Choose a rating from 1 to 5 stars.')
    .min(1, 'Choose a rating from 1 to 5 stars.').max(5, 'Choose a rating from 1 to 5 stars.'),
  comment: z.string().trim().max(1000, 'Keep your review under 1,000 characters.').nullable().optional()
    .transform((v) => (v ? v : null)),
}).strict();

export const doctorIdParams = z.object({ doctorId: id });

// GET /directory/doctors/:id/reviews
export const publicReviewsQuery = z.object({
  page: pagination.page,
  pageSize: z.coerce.number().int().min(1).max(50).default(5),
}).strict();

// GET /reviews/received (doctor) and GET /reviews (admin)
export const receivedQuery = z.object({ ...pagination }).strict();
export const adminReviewsQuery = z.object({
  hidden: z.enum(['true', 'false'], { error: 'Use true or false.' }).transform((v) => v === 'true').optional(),
  q: search,
  rating: z.coerce.number({ error: 'Choose a rating from 1 to 5.' }).int('Choose a rating from 1 to 5.').min(1, 'Choose a rating from 1 to 5.').max(5, 'Choose a rating from 1 to 5.').optional(),
  sortBy: sortBy(['createdAt', 'rating']).default('createdAt'),
  order: order.default('desc'),
  ...pagination,
}).strict();

// PATCH /reviews/:id/visibility (admin)
export const visibilityBody = z.object({
  hidden: z.boolean({ error: 'hidden must be true or false.' }),
  reason: z.string().trim().max(300).optional(),
}).strict().refine((b) => !b.hidden || (b.reason && b.reason.length >= 5), {
  path: ['reason'], message: 'Say why the review is hidden (at least 5 characters).',
});
