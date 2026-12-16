import { z } from 'zod';
import { id } from './common.schemas.js';
import { latitude, longitude, pairInLebanon } from './nearby.schemas.js';

// "1,2,3" (or a repeated parameter) → [1, 2, 3]
const idList = z.preprocess(
  (v) => (v === undefined || v === '' ? undefined : (Array.isArray(v) ? v : String(v).split(',')).filter((x) => x !== '')),
  z.array(id).max(20).optional(),
);
const money = z.coerce.number().min(0).max(1000);
const bool = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1');

// GET /directory/doctors – every filter is optional. With lat/lng each doctor gets its distance and the list is sorted by it.
export const directoryQuery = z.object({
  specialtyId: id.optional(),
  governorateId: id.optional(),
  cityId: id.optional(),
  minFee: money.optional(),
  maxFee: money.optional(),
  languageIds: idList,
  insuranceIds: idList,
  minRating: z.coerce.number().min(0).max(5).optional(),
  minExperience: z.coerce.number().int().min(0).max(60).optional(),
  video: bool.optional(),
  lat: latitude.optional(),
  lng: longitude.optional(),
  withinKm: z.coerce.number().min(0.5).max(200).optional(),
}).strict()
  .refine((q) => (q.lat === undefined) === (q.lng === undefined), { path: ['lat'], message: 'Send both lat and lng, or neither.' })
  .refine((q) => q.withinKm === undefined || q.lat !== undefined, { path: ['withinKm'], message: 'withinKm needs a position (lat and lng).' })
  .superRefine(pairInLebanon);
