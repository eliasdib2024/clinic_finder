import { z } from 'zod';
import { id, search, paginationOf, withPageSize } from './common.schemas.js';

// GET /lookups/clinics – the doctor's "Find your clinic" picker: a page of clinics, searched in the database
export const clinicSearchQuery = z.object({
  q: search,
  governorateId: id.optional(),
  cityId: id.optional(),
  ...paginationOf(50),
}).strict().transform(withPageSize(20));
