import { z } from 'zod';
import { id } from './common.schemas.js';
import { lebanonPoint } from './nearby.schemas.js';
import { normalizeLebanesePhone } from '../utils/phone.js';

export const statsQuery = z.object({ days: z.coerce.number().int().min(7).max(60).default(14) }).strict();

export const clinicsQuery = z.object({ q: z.string().trim().max(100).optional().default('') }).strict();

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
  location: lebanonPoint.nullable().optional(),
}).strict();

export const catalogKindParams = z.object({ kind: z.enum(['specialties', 'insurances', 'languages'], { error: 'Unknown catalog.' }) });
export const catalogItemParams = catalogKindParams.extend({ id });

export const catalogItemBody = z.object({
  name: z.string({ error: 'Enter a name (2+ characters).' }).trim().min(2, 'Enter a name (2+ characters).').max(100),
  icon: z.string().trim().max(50).optional(),
}).strict();
