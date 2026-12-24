import { z } from 'zod';
import { id, isoDate, search, sortBy, order, paginationOf, withPageSize, dateRangeOk, dateRangeIssue } from './common.schemas.js';
import { todayISO } from '../utils/time.js';

// A follow-up is after today and within a year (the same rule as the website's form)
const inAYear = () => { const d = new Date(); d.setUTCFullYear(d.getUTCFullYear() + 1); return d.toISOString().slice(0, 10); };
const followUpDate = isoDate
  .refine((d) => d > todayISO(), 'The follow-up must be after today.')
  .refine((d) => d <= inAYear(), 'Choose a follow-up within the next year.');

const text = (field, max) => z.string({ error: `${field} is required.` }).trim().min(1, `${field} is required.`).max(max, `Keep it under ${max} characters.`);

const medication = z.object({
  name: text('Medication', 150),
  dose: text('Dose', 50),
  frequency: text('Frequency', 100),
  duration: text('Duration', 50),
  notes: z.string().trim().max(300, 'Keep it under 300 characters.').optional().default(''),
}).strict();

// POST /prescriptions
export const createPrescriptionBody = z.object({
  patientId: id,                                     // the patient's user id
  appointmentId: id.nullish(),
  diagnosis: z.string({ error: 'Enter the diagnosis.' }).trim().min(3, 'Enter the diagnosis.').max(200, 'Keep the diagnosis under 200 characters.'),
  medications: z.array(medication).min(1, 'Add at least one medication.').max(20, 'At most 20 medications.'),
  notes: z.string().trim().max(2000).optional().default(''),
  followUp: z.object({ date: followUpDate, note: z.string().trim().max(300).optional().default('') }).strict().nullish(),
  // true when the doctor ticked "I reviewed the allergy warning and want to prescribe anyway"
  acknowledgeAllergies: z.boolean().optional().default(false),
}).strict();

// GET /prescriptions – searched, filtered, sorted and paged by the database
//   q          code, diagnosis, medication, doctor or patient name (any part, any case)
//   doctorId   the prescribing doctor (doctor id) · patientId: the patient (user id) · medication: a medicine's name
//   dateFrom / dateTo   issue date range (YYYY-MM-DD)
export const listPrescriptionsQuery = z.object({
  q: search,
  doctorId: id.optional(),
  patientId: id.optional(),
  medication: z.string().trim().max(150, 'Keep the medication under 150 characters.').optional().default(''),
  dateFrom: isoDate.optional(),
  dateTo: isoDate.optional(),
  sortBy: sortBy(['date', 'createdAt', 'code']).default('date'),
  order: order.default('desc'),
  ...paginationOf(100),
}).strict().refine(dateRangeOk, dateRangeIssue).transform(withPageSize(20));

export const codeParams = z.object({
  code: z.string().trim().toUpperCase().regex(/^RX-[A-Z0-9]{4}-\d{2}$/, 'Codes look like RX-AB12-34.'),
});

// POST /prescriptions/:id/email – the language of the email and the PDF (the page language the doctor is using);
// without it, the patient's own language is used
export const emailPrescriptionBody = z.object({
  language: z.enum(['en', 'fr', 'ar'], { error: 'Choose English, French or Arabic.' }).optional(),
}).strict();
