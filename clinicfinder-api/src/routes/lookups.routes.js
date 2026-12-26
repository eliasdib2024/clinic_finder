import { Router } from 'express';
import * as lookups from '../controllers/lookups.controller.js';
import { validate } from '../middleware/validate.js';
import { clinicSearchQuery } from '../validation/lookups.schemas.js';

export const lookupsRouter = Router();

lookupsRouter.get('/', lookups.getAll);   // public: the sign-up forms need it before the user has an account
lookupsRouter.get('/clinics', validate({ query: clinicSearchQuery }), lookups.searchClinics);   // public: a page of clinics (picker)
