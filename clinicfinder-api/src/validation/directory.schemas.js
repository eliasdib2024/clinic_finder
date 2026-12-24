import { z } from 'zod';
import { id, idList, search, sortBy, order, paginationOf, withPageSize } from './common.schemas.js';
import { latitude, longitude, pairInLebanon } from './nearby.schemas.js';

const money = z.coerce.number({ error: 'Enter a fee from 0 to 1000.' }).min(0, 'Enter a fee from 0 to 1000.').max(1000, 'Enter a fee from 0 to 1000.');
const bool = z.enum(['true', 'false', '1', '0'], { error: 'Use true or false.' }).transform((v) => v === 'true' || v === '1');

export const DIRECTORY_SORTS = ['recommended', 'nearest', 'soonest', 'rating', 'fee', 'experience', 'name'];
// The natural direction of each sort when `order` is not given
const DEFAULT_ORDER = { rating: 'desc', experience: 'desc', fee: 'asc', name: 'asc' };

// GET /directory/doctors – every filter is optional; everything happens in the database / on the server.
//   q                 name, specialty, clinic or practice, city or governorate (any part, any case)
//   matchSpecialtyIds specialties whose name in the reader's language matched q (the website sends them), also matched
//   specialtyId, governorateId, cityId, minFee, maxFee, minRating, minExperience, video
//   languageIds       speaks ANY of them · insuranceIds: accepts ANY of them · acceptsInsuranceId: MUST accept this one
//   availability      today | week (a free slot today / within the next 7 days)
//   lat, lng          a position: each doctor gets a distance; withinKm keeps only doctors that close
//   sortBy            recommended (default) | nearest (default with a position) | soonest | rating | fee | experience | name
//   order             asc | desc (rating, fee, experience, name)
//   page, pageSize (or limit, at most 100, default 12)
//   facets=true       adds { specialties: [{ id, name, count }], averageRating, ratedCount } for the matches
//                     (computed by the database; availability and distance filters are not applied to them)
export const directoryQuery = z.object({
  q: search,
  matchSpecialtyIds: idList(50),
  specialtyId: id.optional(),
  governorateId: id.optional(),
  cityId: id.optional(),
  minFee: money.optional(),
  maxFee: money.optional(),
  languageIds: idList(),
  insuranceIds: idList(),
  acceptsInsuranceId: id.optional(),
  minRating: z.coerce.number({ error: 'Choose a rating from 0 to 5.' }).min(0, 'Choose a rating from 0 to 5.').max(5, 'Choose a rating from 0 to 5.').optional(),
  minExperience: z.coerce.number({ error: 'Choose 0 to 60 years.' }).int('Choose 0 to 60 years.').min(0, 'Choose 0 to 60 years.').max(60, 'Choose 0 to 60 years.').optional(),
  video: bool.optional(),
  availability: z.enum(['today', 'week'], { error: 'Choose today or week.' }).optional(),
  lat: latitude.optional(),
  lng: longitude.optional(),
  withinKm: z.coerce.number({ error: 'Choose a distance from 0.5 to 200 km.' }).min(0.5, 'Choose a distance from 0.5 to 200 km.').max(200, 'Choose a distance from 0.5 to 200 km.').optional(),
  facets: bool.optional(),   // true: also return counts per specialty and the average rating of the matches
  sortBy: sortBy(DIRECTORY_SORTS).optional(),
  order: order.optional(),
  ...paginationOf(100),
}).strict()
  .refine((q) => (q.lat === undefined) === (q.lng === undefined), { path: ['lat'], message: 'Send both lat and lng, or neither.' })
  .refine((q) => q.withinKm === undefined || q.lat !== undefined, { path: ['withinKm'], message: 'withinKm needs a position (lat and lng).' })
  .refine((q) => q.sortBy !== 'nearest' || q.lat !== undefined, { path: ['sortBy'], message: 'Sorting by distance needs a position (lat and lng).' })
  .refine((q) => q.minFee === undefined || q.maxFee === undefined || q.minFee <= q.maxFee, { path: ['maxFee'], message: 'The maximum fee must be at least the minimum fee.' })
  .superRefine(pairInLebanon)
  .transform(withPageSize(12))
  .transform((q) => {
    const sort = q.sortBy ?? (q.lat !== undefined ? 'nearest' : 'recommended');
    return { ...q, sortBy: sort, order: q.order ?? DEFAULT_ORDER[sort] ?? 'asc' };
  });
