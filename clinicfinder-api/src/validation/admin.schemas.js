import { z } from 'zod';
import { id, search, sortBy, order, paginationOf, withPageSize } from './common.schemas.js';
import { lebanonPoint } from './nearby.schemas.js';
import { normalizeLebanesePhone } from '../utils/phone.js';

export const statsQuery = z.object({ days: z.coerce.number().int().min(7).max(60).default(14) }).strict();

const bool = z.enum(['true', 'false', '1', '0'], { error: 'Use true or false.' }).transform((v) => v === 'true' || v === '1');

// GET /admin/clinics – q: name, address or city. hasLocation=false: only clinics without a map pin.
export const clinicsQuery = z.object({
  q: search,
  governorateId: id.optional(),
  cityId: id.optional(),
  typeId: id.optional(),
  hasLocation: bool.optional(),
  sortBy: sortBy(['name', 'city', 'createdAt', 'doctors']).default('name'),
  order: order.optional(),
  ...paginationOf(100),
}).strict().transform(withPageSize(20)).transform((q) => ({ ...q, order: q.order ?? (q.sortBy === 'name' || q.sortBy === 'city' ? 'asc' : 'desc') }));

const optionalPhone = z.string().trim().max(30).optional().default('')
  .transform((v, ctx) => {
    if (!v) return '';
    const n = normalizeLebanesePhone(v);
    if (!n) ctx.addIssue({ code: 'custom', message: 'Enter a valid Lebanese number, e.g. 01 123 456.' });
    return n ?? z.NEVER;
  });

// POST /admin/clinics, PUT /admin/clinics/:id
export const clinicBody = z.object({
  name: z.string({ error: 'Enter the clinic name (3+ characters).' }).trim().min(3, 'Enter the clinic name (3+ characters).').max(150),
  typeId: id,
  cityId: id,
  address: z.string({ error: 'Enter the street address.' }).trim().min(5, 'Enter the street address.').max(255),
  phone: optionalPhone,
  // Where the clinic is: required, so the clinic and its doctors appear on the maps and in distance searches
  location: lebanonPoint,
  website: z.string().trim().max(255, 'Keep it under 255 characters.').optional().default('')
    .refine((v) => !v || /^https?:\/\/[^\s.]+\.[^\s]+$/i.test(v), 'Enter a web address starting with http:// or https://'),
  openingHours: z.string().trim().max(255, 'Keep it under 255 characters.').optional().default(''),
}).strict();

export const catalogKindParams = z.object({ kind: z.enum(['specialties', 'insurances', 'languages', 'medications'], { error: 'Unknown catalog.' }) });
export const catalogItemParams = catalogKindParams.extend({ id });

export const catalogItemBody = z.object({
  name: z.string({ error: 'Enter a name (2+ characters).' }).trim().min(2, 'Enter a name (2+ characters).').max(150),
  icon: z.string().trim().max(50).optional(),
  // medications only: the allergen group used by the allergy check, e.g. "penicillin" (empty = none)
  allergenGroup: z.string().trim().max(100).optional().transform((v) => (v === undefined ? undefined : v || null)),
}).strict();

// ---- Admin → Places
export const governorateBody = z.object({
  name: z.string({ error: 'Enter a name (2+ characters).' }).trim().min(2, 'Enter a name (2+ characters).').max(50, 'Keep it under 50 characters.'),
}).strict();

export const cityBody = z.object({
  name: z.string({ error: 'Enter a name (2+ characters).' }).trim().min(2, 'Enter a name (2+ characters).').max(100, 'Keep it under 100 characters.'),
  // the town centre: where distance searches start when a patient picks this city
  location: lebanonPoint,
  governorateId: id.optional(),   // PUT only: move the city to another governorate
}).strict();
