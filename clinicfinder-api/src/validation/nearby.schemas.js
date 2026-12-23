import { z } from 'zod';
import { id } from './common.schemas.js';
import { LEBANON_BOUNDS, isInLebanon } from '../../prisma/data/places.js';

const OUTSIDE = 'ClinicFinder covers Lebanon only. Share a location inside Lebanon or choose your city.';

export const latitude = z.coerce.number({ error: 'Latitude must be a number.' })
  .min(LEBANON_BOUNDS.minLat, OUTSIDE).max(LEBANON_BOUNDS.maxLat, OUTSIDE);
export const longitude = z.coerce.number({ error: 'Longitude must be a number.' })
  .min(LEBANON_BOUNDS.minLng, OUTSIDE).max(LEBANON_BOUNDS.maxLng, OUTSIDE);

/** { latitude, longitude } inside Lebanon's outline (the box above only catches the obvious cases) */
export const lebanonPoint = z.object({ latitude, longitude }).strict()
  .refine((p) => isInLebanon(p.latitude, p.longitude), { message: OUTSIDE, path: ['latitude'] });

/** For queries with lat & lng: the pair must be inside Lebanon's outline */
export const pairInLebanon = (q, ctx) => {
  if (q.lat !== undefined && q.lng !== undefined && !isInLebanon(q.lat, q.lng)) ctx.addIssue({ code: 'custom', path: ['lat'], message: OUTSIDE });
};

// The clinic types in the URL (the same ids as the website uses)
export const CLINIC_TYPE_IDS = {
  hospital: 'Hospital', 'medical-center': 'Medical center', private: 'Private clinic', polyclinic: 'Polyclinic', dental: 'Dental clinic',
};

const common = {
  lat: latitude,
  lng: longitude,
  radiusKm: z.coerce.number().min(0.5, 'The search radius must be between 0.5 and 100 km.').max(100, 'The search radius must be between 0.5 and 100 km.').default(10),
  limit: z.coerce.number().int().min(1).max(200).default(50),
};

// GET /nearby/clinics?lat=33.89&lng=35.50&radiusKm=5&type=hospital
export const nearbyClinicsQuery = z.object({
  ...common,
  type: z.enum(Object.keys(CLINIC_TYPE_IDS), { error: 'Unknown clinic type.' }).optional(),
  q: z.string().trim().max(100).optional().transform((v) => v || undefined),   // part of the clinic's name
  typeId: z.coerce.number().int().positive().optional(),   // a clinic type id from /lookups clinicTypes
}).strict().superRefine(pairInLebanon);

// GET /nearby/doctors?lat=33.89&lng=35.50&radiusKm=10&specialtyId=2
export const nearbyDoctorsQuery = z.object({
  ...common,
  specialtyId: id.optional(),
}).strict().superRefine(pairInLebanon);
