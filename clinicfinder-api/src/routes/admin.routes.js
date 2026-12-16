import { Router } from 'express';
import * as admin from '../controllers/admin.controller.js';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { idParams } from '../validation/common.schemas.js';
import { statsQuery, clinicsQuery, clinicBody, catalogKindParams, catalogItemParams, catalogItemBody } from '../validation/admin.schemas.js';

export const adminRouter = Router();
adminRouter.use(authenticate, authorize('admin'));   // administrators only

adminRouter.get('/stats', validate({ query: statsQuery }), admin.stats);                                                    // Overview

adminRouter.get('/clinics', validate({ query: clinicsQuery }), admin.listClinics);                                         // R
adminRouter.post('/clinics', validate({ body: clinicBody }), admin.createClinic);                                          // C
adminRouter.put('/clinics/:id', validate({ params: idParams, body: clinicBody }), admin.updateClinic);                     // U
adminRouter.delete('/clinics/:id', validate({ params: idParams }), admin.deleteClinic);                                    // D

adminRouter.get('/catalog', admin.getCatalog);                                                                              // R
adminRouter.post('/catalog/:kind', validate({ params: catalogKindParams, body: catalogItemBody }), admin.addCatalogItem);   // C
adminRouter.put('/catalog/:kind/:id', validate({ params: catalogItemParams, body: catalogItemBody }), admin.updateCatalogItem); // U
adminRouter.delete('/catalog/:kind/:id', validate({ params: catalogItemParams }), admin.deleteCatalogItem);                // D
