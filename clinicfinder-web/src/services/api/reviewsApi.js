// Ratings & reviews of clinicfinder-api. Doctor ids here are DATABASE ids (see apiIdOfPublicDoctor).
import { http } from '../http';
import { translated } from './authApi';

const api = async (fn) => { try { return await fn(); } catch (err) { throw translated(err); } };
const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();

/** Public: { summary: { average, count, distribution }, items, total, page, pages } */
export const publicReviews = (doctorId, { page = 1, pageSize = 5 } = {}) =>
  api(() => http.get(`/directory/doctors/${doctorId}/reviews?${qs({ page, pageSize })}`));

/** Patient: { items: my reviews, canReview: [doctorId…] (no review yet), reviewable: [doctorId…] (completed visit) } */
export const myReviews = () => api(() => http.get('/reviews/mine'));

/** Patient: write or change my review of a doctor → { review, created, doctor: { rating, reviewsCount } } */
export const saveReview = (doctorId, { rating, comment }) =>
  api(() => http.put(`/reviews/doctors/${doctorId}`, { rating, comment: comment?.trim() || null }));

export const deleteReview = (doctorId) => api(() => http.delete(`/reviews/doctors/${doctorId}`));

/** Doctor: my reviews (hidden ones included) */
export const receivedReviews = ({ page = 1, pageSize = 20 } = {}) => api(() => http.get(`/reviews/received?${qs({ page, pageSize })}`));

/** Admin: moderation list. hidden: true | false | undefined (all) */
export const adminReviews = ({ hidden, q, page = 1, pageSize = 20 } = {}) =>
  api(() => http.get(`/reviews?${qs({ hidden, q, page, pageSize })}`));

export const setReviewVisibility = (id, { hidden, reason }) =>
  api(() => http.patch(`/reviews/${id}/visibility`, hidden ? { hidden, reason } : { hidden }));
