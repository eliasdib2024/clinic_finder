import { z } from 'zod';
import { normalizeLebanesePhone } from '../utils/phone.js';

export const id = z.coerce.number({ error: 'Must be a number.' }).int().positive('Must be a valid id.');
export const idParams = z.object({ id });

export const email = z.string({ error: 'Email is required.' }).trim().toLowerCase()
  .pipe(z.email('Enter a valid email address.').max(255));

export const fullName = z.string({ error: 'Full name is required.' }).trim()
  .min(3, 'Enter your full name.').max(100, 'Name is too long.');

export const phone = z.string({ error: 'Phone number is required.' }).trim()
  .transform((v, ctx) => {
    const n = normalizeLebanesePhone(v);
    if (!n) ctx.addIssue({ code: 'custom', message: 'Enter a valid Lebanese number, e.g. 03 123 456 or +961 71 123 456.' });
    return n ?? z.NEVER;
  });

// Same 5 rules as the password strength meter in the frontend
export const newPassword = z.string({ error: 'Password is required.' })
  .min(8, 'At least 8 characters.')
  .max(128, 'At most 128 characters.')
  .regex(/[A-Z]/, 'Add an uppercase letter.')
  .regex(/[a-z]/, 'Add a lowercase letter.')
  .regex(/\d/, 'Add a number.')
  .regex(/[^A-Za-z0-9]/, 'Add a symbol.');

// The language the user is browsing in: the account's emails (verification code…) are sent in it
export const language = z.enum(['en', 'fr', 'ar'], { error: 'Language must be en, fr or ar.' });

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), 'Enter a valid date.');

// ---- lists: pagination, sorting and searching (shared by every list endpoint) ----

export const MAX_PAGE = 10000;
const pageMessage = `Page must be a whole number from 1 to ${MAX_PAGE}.`;
const sizeOf = (max) => {
  const message = `Page size must be a whole number from 1 to ${max}.`;
  return z.coerce.number({ error: message }).int(message).min(1, message).max(max, message);
};

/**
 * page + pageSize (or its alias `limit`) for a list. Spread it into the query object and finish the schema
 * with .transform(withPageSize(defaultSize)), which turns `limit` into pageSize.
 */
export const paginationOf = (max = 100) => ({
  page: z.coerce.number({ error: pageMessage }).int(pageMessage).min(1, pageMessage).max(MAX_PAGE, pageMessage).default(1),
  pageSize: sizeOf(max).optional(),
  limit: sizeOf(max).optional(),
});
export const withPageSize = (defaultSize = 20) => ({ limit, ...q }) => ({ ...q, pageSize: q.pageSize ?? limit ?? defaultSize });

// Kept for the lists that already used it (default 20, at most 100)
export const pagination = {
  page: paginationOf().page,
  pageSize: sizeOf(100).default(20),
};

/** sortBy: one of an explicit allowlist (never a column name taken from the request) */
export const sortBy = (fields) => z.enum(fields, { error: 'Choose a valid sort field.' });
export const order = z.enum(['asc', 'desc'], { error: 'Order must be asc or desc.' });

/** Free-text search: trimmed, at most 100 characters; '' means no search */
export const search = z.string({ error: 'Search must be text.' }).trim().max(100, 'Keep the search under 100 characters.').optional().default('');

/** "1,2,3" or a repeated parameter → [1, 2, 3] */
export const idList = (max = 20) => z.preprocess(
  (v) => (v === undefined || v === '' ? undefined : (Array.isArray(v) ? v : String(v).split(',')).filter((x) => x !== '')),
  z.array(id).max(max, `Choose at most ${max} values.`).optional(),
);

/** A date range: dateFrom ≤ dateTo */
export const dateRangeOk = (q) => !q.dateFrom || !q.dateTo || q.dateFrom <= q.dateTo;
export const dateRangeIssue = { path: ['dateTo'], message: 'The end date must be on or after the start date.' };
