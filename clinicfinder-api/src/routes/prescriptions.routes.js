import { Router } from 'express';
import * as prescriptions from '../controllers/prescriptions.controller.js';
import { validate } from '../middleware/validate.js';
import { authenticate, requireVerifiedEmail } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { emailPrescriptionLimiter, verifyPrescriptionLimiter } from '../middleware/rate-limit.js';
import { idParams } from '../validation/common.schemas.js';
import { createPrescriptionBody, listPrescriptionsQuery, codeParams, emailPrescriptionBody } from '../validation/prescriptions.schemas.js';

export const prescriptionsRouter = Router();

// Public: anyone (a pharmacist) can check a code – before authenticate
prescriptionsRouter.get('/verify/:code', verifyPrescriptionLimiter, validate({ params: codeParams }), prescriptions.verify);

prescriptionsRouter.use(authenticate);
prescriptionsRouter.get('/', authorize('patient', 'doctor', 'admin'), validate({ query: listPrescriptionsQuery }), prescriptions.list);  // R
prescriptionsRouter.post('/', authorize('doctor'), requireVerifiedEmail, validate({ body: createPrescriptionBody }), prescriptions.create);                  // C
prescriptionsRouter.get('/:id', validate({ params: idParams }), prescriptions.getOne);                                                 // R – one
// The doctor emails the prescription (as a PDF) to the patient
prescriptionsRouter.post('/:id/email', authorize('doctor'), validate({ params: idParams, body: emailPrescriptionBody }), emailPrescriptionLimiter, prescriptions.emailToPatient);
