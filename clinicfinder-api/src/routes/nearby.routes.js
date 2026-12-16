import { Router } from 'express';
import * as nearby from '../controllers/nearby.controller.js';
import { validate } from '../middleware/validate.js';
import { nearbyClinicsQuery, nearbyDoctorsQuery } from '../validation/nearby.schemas.js';

export const nearbyRouter = Router();

// Public: guests can look for the nearest care before creating an account.
// The location is only used to answer the request – it is never stored.
nearbyRouter.get('/clinics', validate({ query: nearbyClinicsQuery }), nearby.clinics);
nearbyRouter.get('/doctors', validate({ query: nearbyDoctorsQuery }), nearby.doctors);
