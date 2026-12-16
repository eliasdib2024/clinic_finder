import { Router } from 'express';
import * as notifications from '../controllers/notifications.controller.js';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/authenticate.js';
import { idParams } from '../validation/common.schemas.js';

export const notificationsRouter = Router();
notificationsRouter.use(authenticate);

notificationsRouter.get('/', notifications.list);                                                   // R – my notifications
notificationsRouter.post('/read-all', notifications.markAllRead);                                   // U – mark all as read
notificationsRouter.patch('/:id/read', validate({ params: idParams }), notifications.markRead);       // U – mark one as read
