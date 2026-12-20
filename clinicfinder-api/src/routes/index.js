// index.js – every API route, mounted under /api/v1
import { Router } from 'express';
import { authRouter } from './auth.routes.js';
import { patientsRouter } from './patients.routes.js';
import { doctorsRouter } from './doctors.routes.js';
import { usersRouter } from './users.routes.js';
import { lookupsRouter } from './lookups.routes.js';
import { nearbyRouter } from './nearby.routes.js';
import { directoryRouter } from './directory.routes.js';
import { appointmentsRouter } from './appointments.routes.js';
import { prescriptionsRouter } from './prescriptions.routes.js';
import { notificationsRouter } from './notifications.routes.js';
import { adminRouter } from './admin.routes.js';
import { reviewsRouter } from './reviews.routes.js';

export const apiRouter = Router();

apiRouter.use('/auth', authRouter);
apiRouter.use('/patients', patientsRouter);
apiRouter.use('/doctors', doctorsRouter);
apiRouter.use('/users', usersRouter);
apiRouter.use('/lookups', lookupsRouter);
apiRouter.use('/nearby', nearbyRouter);
apiRouter.use('/directory', directoryRouter);
apiRouter.use('/appointments', appointmentsRouter);
apiRouter.use('/prescriptions', prescriptionsRouter);
apiRouter.use('/notifications', notificationsRouter);
apiRouter.use('/admin', adminRouter);
apiRouter.use('/reviews', reviewsRouter);
