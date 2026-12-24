// Ratings & reviews of clinicfinder-api. Doctor ids here are DATABASE ids (see apiIdOfPublicDoctor).
import { http } from '../http';
import { translated } from './authApi';
import { ApiError } from '../db';
import { tx } from '../../lib/i18n';
import { LIMITS, lengthError } from '../../lib/limits';

// The same rules as the API, checked before sending
const invalid = (fields) => Promise.reject(new ApiError(Object.values(fields)[0], 422, fields));

const api = async (fn) => { try { return await fn(); } catch (err) { throw translated(err); } };
const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();

/** Public: { summary: { average, count, distribution }, items, total, page, pages } */
export const publicReviews = (doctorId, { page = 1, pageSize = 5 } = {}) =>
  api(() => http.get(`/directory/doctors/${doctorId}/reviews?${qs({ page, pageSize })}`));

/** Patient: { items: my reviews, canReview: [doctorId…] (no review yet), reviewable: [doctorId…] (completed visit) } */
export const myReviews = () => api(() => http.get('/reviews/mine'));

/** Patient: write or change my review of a doctor → { review, created, doctor: { rating, reviewsCount } } */
export function saveReview(doctorId, { rating, comment }) {
  if (!Number.isInteger(Number(rating)) || rating < 1 || rating > 5) return invalid({ rating: tx('Choose a rating from 1 to 5 stars.') });
  if (lengthError(comment, { max: LIMITS.reviewComment })) return invalid({ comment: tx('Keep your review under 1,000 characters.') });
  return api(() => http.put(`/reviews/doctors/${doctorId}`, { rating: Number(rating), comment: comment?.trim() || null }));
}

export const deleteReview = (doctorId) => api(() => http.delete(`/reviews/doctors/${doctorId}`));

/** Doctor: my reviews (hidden ones included) */
export const receivedReviews = ({ page = 1, pageSize = 20 } = {}) => api(() => http.get(`/reviews/received?${qs({ page, pageSize })}`));

/** Admin: moderation list. hidden: true | false | undefined (all) */
export const adminReviews = ({ hidden, q, page = 1, pageSize = 20 } = {}) =>
  api(() => http.get(`/reviews?${qs({ hidden, q, page, pageSize })}`));

export function setReviewVisibility(id, { hidden, reason }) {
  if (hidden && lengthError(reason, LIMITS.hideReason)) return invalid({ reason: lengthError(reason, { ...LIMITS.hideReason, label: 'Say why the review is hidden (at least 5 characters).' }) });
  return api(() => http.patch(`/reviews/${id}/visibility`, hidden ? { hidden: true, reason: reason.trim() } : { hidden: false }));
}
