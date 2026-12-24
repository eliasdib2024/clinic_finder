import { z } from 'zod';
import { email, fullName, phone, newPassword, id, language, search, sortBy, order, paginationOf, withPageSize } from './common.schemas.js';
import { lebanonPoint } from './nearby.schemas.js';

// POST /doctors – create a doctor account (application waits for an administrator)
export const registerDoctorBody = z.object({
  name: fullName,
  email,
  phone,
  password: newPassword,
  specialtyId: id,
  licenseNumber: z.string({ error: 'License number is required.' }).trim()
    .regex(/^\d{4,6}$/, 'Enter your Order of Physicians number (4–6 digits).'),
  cityId: id,
  acceptTerms: z.literal(true, { error: 'Please accept the terms to continue.' }),
  language: language.default('en'),
}).strict();

// GET /doctors?verification=pending – admin list
// GET /doctors (admin) – doctor applications. q: name, email or license number.
// Defaults: the oldest submission first (the queue order).
export const listDoctorsQuery = z.object({
  verification: z.enum(['pending', 'approved', 'rejected'], { error: 'Choose pending, approved or rejected.' }).optional(),
  q: search,
  specialtyId: id.optional(),
  sortBy: sortBy(['submittedAt', 'name', 'reviewedAt']).default('submittedAt'),
  order: order.default('asc'),
  ...paginationOf(100),
}).strict().transform(withPageSize(20));

// GET /doctors/me/patients – the doctor's patients. filter: upcoming (a visit to come) | allergies (known allergies)
export const myPatientsQuery = z.object({
  q: search,
  filter: z.enum(['upcoming', 'allergies'], { error: 'Choose upcoming or allergies.' }).optional(),
  sortBy: sortBy(['lastVisit', 'nextVisit', 'name', 'visits']).default('lastVisit'),
  order: order.optional(),
  ...paginationOf(100),
}).strict().transform(withPageSize(20)).transform((q) => ({ ...q, order: q.order ?? (q.sortBy === 'name' || q.sortBy === 'nextVisit' ? 'asc' : 'desc') }));

// PATCH /doctors/:id/verification – admin approves or rejects
export const verificationBody = z.object({
  status: z.enum(['approved', 'rejected'], { error: 'Status must be approved or rejected.' }),
  reason: z.string().trim().max(500).optional(),
}).strict().refine((d) => d.status !== 'rejected' || (d.reason && d.reason.length >= 10), {
  path: ['reason'], message: 'Give the doctor a clear reason (at least 10 characters).',   // same as the website
});

// ---- the doctor's own practice profile ----

const currentYear = () => new Date().getFullYear();
const uniqueIds = (label) => z.array(id).max(20, `At most 20 ${label}.`)
  .refine((ids) => new Set(ids).size === ids.length, `Each ${label.slice(0, -1)} can be chosen once.`);

const educationItem = z.object({
  degree: z.string({ error: 'Degree is required.' }).trim().min(2, 'Enter the degree.').max(100),
  institution: z.string({ error: 'Institution is required.' }).trim().min(2, 'Enter the institution.').max(150),
  year: z.coerce.number({ error: 'Enter the year.' }).int('Enter a whole year.')
    .min(1950, 'Enter a year after 1950.').refine((y) => y <= currentYear(), 'The year cannot be in the future.'),
}).strict();

// PATCH /doctors/me – practice profile. Send only what changed, or the whole form.
// clinicId = a listed clinic (location comes from the clinic) | null = own practice (practice + cityId needed).
export const updateMyProfileBody = z.object({
  bio: z.string().trim().max(1200, 'Keep your biography under 1,200 characters.').nullable(),
  fee: z.coerce.number({ error: 'Enter a consultation fee.' }).min(0, 'Fee must be between $0 and $1,000.').max(1000, 'Fee must be between $0 and $1,000.'),
  experience: z.coerce.number({ error: 'Enter years of experience.' }).int('Enter whole years.')
    .min(0, 'Enter years of experience between 0 and 60.').max(60, 'Enter years of experience between 0 and 60.'),
  videoConsult: z.boolean(),
  clinicId: id.nullable(),
  practice: z.object({
    name: z.string({ error: 'Practice name is required.' }).trim().min(2, 'Practice name is required.').max(150),
    address: z.string({ error: 'Practice address is required.' }).trim().min(3, 'Practice address is required.').max(255),
    phone: phone.nullable().optional(),
  }).strict(),
  cityId: id,
  // Own practice only: where patients find it on the map (null removes the pin). A listed clinic has its own position.
  location: lebanonPoint.nullable(),
  languageIds: uniqueIds('languages').min(1, 'Select at least one language.'),
  insuranceIds: uniqueIds('insurances'),
  education: z.array(educationItem).max(10, 'At most 10 degrees.'),
}).partial().strict()
  .refine((d) => Object.keys(d).length > 0, 'Send at least one field.')
  .superRefine((d, ctx) => {
    if (d.clinicId === null) {   // switching to (or saving) an own practice
      if (!d.practice) ctx.addIssue({ code: 'custom', path: ['practice'], message: 'Enter your practice name and address.' });
      if (d.cityId === undefined) ctx.addIssue({ code: 'custom', path: ['cityId'], message: 'Choose a city.' });
    }
  });

// POST /doctors/me/verification – send a rejected application again (optionally with a corrected license)
export const resubmitBody = z.object({
  licenseNumber: z.string().trim().regex(/^\d{4,6}$/, 'Enter your Order of Physicians number (4–6 digits).').optional(),
  note: z.string().trim().max(500, 'Keep the note under 500 characters.').optional(),
}).strict();
