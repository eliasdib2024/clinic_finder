import { Router } from 'express';
import * as appointments from '../controllers/appointments.controller.js';
import { validate } from '../middleware/validate.js';
import { authenticate, requireVerifiedEmail } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { idParams } from '../validation/common.schemas.js';
import { createAppointmentBody, rescheduleBody, cancelBody, statusBody, listAppointmentsQuery } from '../validation/appointments.schemas.js';

export const appointmentsRouter = Router();
appointmentsRouter.use(authenticate);

appointmentsRouter.get('/', authorize('patient', 'doctor', 'admin'), validate({ query: listAppointmentsQuery }), appointments.list);   // R – my visits
appointmentsRouter.post('/', authorize('patient'), requireVerifiedEmail, validate({ body: createAppointmentBody }), appointments.create);                    // C – book
appointmentsRouter.get('/:id', validate({ params: idParams }), appointments.getOne);                                                    // R – one
appointmentsRouter.patch('/:id/reschedule', authorize('patient'), requireVerifiedEmail, validate({ params: idParams, body: rescheduleBody }), appointments.reschedule);
appointmentsRouter.post('/:id/cancel', authorize('patient', 'doctor'), validate({ params: idParams, body: cancelBody }), appointments.cancel);
appointmentsRouter.patch('/:id/status', authorize('doctor'), requireVerifiedEmail, validate({ params: idParams, body: statusBody }), appointments.updateStatus);
