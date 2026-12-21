import { Router } from 'express';
import * as reviews from '../controllers/reviews.controller.js';
import { validate } from '../middleware/validate.js';
import { authenticate, requireVerifiedEmail } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { idParams } from '../validation/common.schemas.js';
import { reviewBody, doctorIdParams, receivedQuery, adminReviewsQuery, visibilityBody } from '../validation/reviews.schemas.js';

export const reviewsRouter = Router();
reviewsRouter.use(authenticate);
// (Public reviews of a doctor: GET /directory/doctors/:id/reviews)

reviewsRouter.get('/mine', authorize('patient'), reviews.mine);                                                                     // R – my reviews
reviewsRouter.put('/doctors/:doctorId', authorize('patient'), requireVerifiedEmail, validate({ params: doctorIdParams, body: reviewBody }), reviews.save); // C/U – rate a doctor
reviewsRouter.delete('/doctors/:doctorId', authorize('patient'), validate({ params: doctorIdParams }), reviews.removeMine);          // D
reviewsRouter.get('/received', authorize('doctor'), validate({ query: receivedQuery }), reviews.received);                          // R – doctor
reviewsRouter.get('/', authorize('admin'), validate({ query: adminReviewsQuery }), reviews.list);                                   // R – moderation
reviewsRouter.patch('/:id/visibility', authorize('admin'), validate({ params: idParams, body: visibilityBody }), reviews.setVisibility); // U – hide / show
