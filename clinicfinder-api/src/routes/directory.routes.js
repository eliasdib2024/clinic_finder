import { Router } from 'express';
import * as directory from '../controllers/directory.controller.js';
import { validate } from '../middleware/validate.js';
import { idParams } from '../validation/common.schemas.js';
import { directoryQuery } from '../validation/directory.schemas.js';
import { slotsQuery, availabilityQuery } from '../validation/schedule.schemas.js';
import * as reviews from '../controllers/reviews.controller.js';
import { publicReviewsQuery } from '../validation/reviews.schemas.js';

export const directoryRouter = Router();

// Public: "Find a doctor" works before signing in. Only verified doctors with an active account are listed.
directoryRouter.get('/doctors', validate({ query: directoryQuery }), directory.searchDoctors);
directoryRouter.get('/doctors/:id', validate({ params: idParams }), directory.getDoctor);
directoryRouter.get('/doctors/:id/slots', validate({ params: idParams, query: slotsQuery }), directory.getSlots);
directoryRouter.get('/doctors/:id/reviews', validate({ params: idParams, query: publicReviewsQuery }), reviews.forPublicDoctor);
directoryRouter.get('/doctors/:id/availability', validate({ params: idParams, query: availabilityQuery }), directory.getAvailability);
