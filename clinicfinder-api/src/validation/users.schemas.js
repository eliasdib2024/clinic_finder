import { z } from 'zod';
import { fullName, phone, newPassword, email, id, language, search, sortBy, order, paginationOf, withPageSize } from './common.schemas.js';

// PATCH /users/me/password – Settings → Password
export const changePasswordBody = z.object({
  currentPassword: z.string({ error: 'Enter your current password.' }).min(1, 'Enter your current password.').max(128),
  newPassword,
}).strict();

// GET /users – admin list with filters
const ROLES = ['patient', 'doctor', 'admin'];
// GET /users (admin). role: one role or several ("patient,doctor"); search (or q): name, email or phone.
export const listUsersQuery = z.object({
  role: z.preprocess(
    (v) => (v === undefined || v === '' ? undefined : (Array.isArray(v) ? v : String(v).split(',')).map((s) => String(s).trim()).filter(Boolean)),
    z.array(z.enum(ROLES, { error: 'Choose patient, doctor or admin.' })).max(ROLES.length).optional(),
  ),
  status: z.enum(['active', 'suspended', 'deactivated'], { error: 'Choose active, suspended or deactivated.' }).optional(),
  search,
  q: search,
  sortBy: sortBy(['createdAt', 'name', 'email']).default('createdAt'),
  order: order.optional(),
  ...paginationOf(100),
}).strict().transform(withPageSize(20)).transform(({ q, ...rest }) => ({
  ...rest, search: rest.search || q, order: rest.order ?? (rest.sortBy === 'createdAt' ? 'desc' : 'asc'),
}));

// PATCH /users/:id/status – admin suspends, reactivates or deactivates an account
export const updateStatusBody = z.object({
  status: z.enum(['active', 'suspended', 'deactivated']),
  reason: z.string().trim().max(300).optional(),
}).strict().refine((d) => d.status === 'active' || (d.reason && d.reason.length >= 5), {
  path: ['reason'], message: 'Give a reason (at least 5 characters).',
});

// PATCH /users/me – the signed-in user edits their own account
// PATCH /users/me – Settings → Profile (all roles) and Settings → Preferences
// Changing the email makes the account unverified again and sends a code to the NEW address.
export const updateMeBody = z.object({
  name: fullName,
  email,
  phone,
  genderId: id.nullable(),          // null = "Prefer not to say"
  language,
  notifications: z.object({
    email: z.boolean(), sms: z.boolean(), reminders: z.boolean(), newBooking: z.boolean(), marketing: z.boolean(),
  }).partial().strict(),
}).partial().strict().refine((d) => Object.keys(d).length > 0, 'Send at least one field.');

// DELETE /users/me – delete my account for good: the password and the email typed again
export const deleteMeBody = z.object({
  password: z.string({ error: 'Enter your password.' }).min(1, 'Enter your password.').max(128),
  confirmEmail: z.string({ error: 'Type your email address to confirm.' }).trim().toLowerCase()
    .min(1, 'Type your email address to confirm.').max(255),
}).strict();
