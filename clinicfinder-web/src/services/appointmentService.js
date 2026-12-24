// Appointments – booking, rescheduling and the status lifecycle. The API (clinicfinder-api) enforces every rule;
// the few checks below only show the message under the field before a request is sent.
import { tx } from '../lib/i18n';
import { ApiError, getDb } from './db';
import { LIMITS } from '../lib/limits';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const fail = (message, fields) => Promise.reject(new ApiError(tx(message), 422, fields));
import * as careApi from './api/careApi';

/** The database id of a doctor shown in the app ('d_api_12' or a copy that carries apiId) */
const apiDoctorIdOf = (doctorId) => careApi.doctorApiId(doctorId, getDb().doctors.find((d) => d.id === doctorId)?.apiId);

/**
 * One page of the caller's appointments, searched, filtered, sorted and paged by the API.
 * params: { scope: 'upcoming'|'past'|'cancelled'|'all', status (one or a list), date, dateFrom, dateTo, type,
 *           doctorId, patientId, q, sortBy, order, page, pageSize }
 * → { items, total, pagination, counts: { all, byStatus, byScope } }
 */
export function listMyAppointments({ scope = 'all', ...params } = {}) {
  return careApi.listAppointments({ scope, ...params });
}

export function getAppointment(id) {
  return careApi.getAppointment(id);
}

/** Book: { doctorId, date, time, type: 'in-person'|'video', reason } */
export function createAppointment({ doctorId, date, time, type = 'in-person', reason = '' }) {
  // Same first checks as below, so the message appears under the field before any request
  if (!DATE_RE.test(date || '') || !TIME_RE.test(time || '')) return fail('Choose a date and time.');
  if (!['in-person', 'video'].includes(type)) return fail('Choose in person or video.', { type: tx('Choose in person or video.') });
  if (String(reason).trim().length < 3) return Promise.reject(new ApiError(tx('Tell the doctor briefly why you are booking.'), 422, { reason: tx('Please describe the reason for your visit.') }));
  if (String(reason).trim().length > LIMITS.visitReason.max) return Promise.reject(new ApiError(tx('Keep the reason under 500 characters.'), 422, { reason: tx('Keep it under 500 characters.') }));
  const apiDoctorId = apiDoctorIdOf(doctorId);
  if (!apiDoctorId) return Promise.reject(new ApiError(tx('This doctor is not accepting bookings.'), 404));
  return careApi.createAppointment({ apiDoctorId, date, time, type, reason });
}

/** Patient moves an active booking to a new slot. Returns to Pending unless auto-confirm. */
export function rescheduleAppointment(id, { date, time }) {
  if (!DATE_RE.test(date || '') || !TIME_RE.test(time || '')) return fail('Choose a date and time.');
  return careApi.rescheduleAppointment(id, { date, time });
}

/** Patient or doctor cancels an active appointment. */
export function cancelAppointment(id, reason = '') {
  if (String(reason).trim().length > LIMITS.cancelReason) return Promise.reject(new ApiError(tx('Keep it under {0} characters.', { 0: LIMITS.cancelReason }), 422, { reason: tx('Keep it under {0} characters.', { 0: LIMITS.cancelReason }) }));
  return careApi.cancelAppointment(id, reason);
}

/** Doctor changes status: confirmed | declined | completed | no-show (cancel via cancelAppointment). */
export function updateAppointmentStatus(id, status, note = '') {
  if (!['confirmed', 'declined', 'completed', 'no-show'].includes(status)) return fail('Unsupported status.');
  if (String(note).trim().length > LIMITS.statusNote) return Promise.reject(new ApiError(tx('Keep it under {0} characters.', { 0: LIMITS.statusNote }), 422, { note: tx('Keep it under {0} characters.', { 0: LIMITS.statusNote }) }));
  if (status === 'declined' && String(note).trim().length < 3) return Promise.reject(new ApiError(tx('Add a short message for the patient.'), 422, { note: tx('Add a short message for the patient.') }));
  return careApi.updateAppointmentStatus(id, status, note);
}
