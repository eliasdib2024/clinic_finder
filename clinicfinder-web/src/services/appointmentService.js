// Appointments – booking, rescheduling and the status lifecycle. The API (clinicfinder-api) enforces every rule;
// the few checks below only show the message under the field before a request is sent.
import { tx } from '../lib/i18n';
import { ApiError, getDb } from './db';
import * as careApi from './api/careApi';

/** The database id of a doctor shown in the app ('d_api_12' or a copy that carries apiId) */
const apiDoctorIdOf = (doctorId) => careApi.doctorApiId(doctorId, getDb().doctors.find((d) => d.id === doctorId)?.apiId);

/** List the caller's appointments. scope: 'upcoming' | 'past' | 'cancelled' | 'all' */
export function listMyAppointments({ scope = 'all', status, date } = {}) {
  return careApi.listAppointments({ scope, status, date });
}

export function getAppointment(id) {
  return careApi.getAppointment(id);
}

/** Book: { doctorId, date, time, type: 'in-person'|'video', reason } */
export function createAppointment({ doctorId, date, time, type = 'in-person', reason = '' }) {
  // Same first checks as below, so the message appears under the field before any request
  if (!date || !time) return Promise.reject(new ApiError(tx('Choose a date and time.'), 422));
  if (String(reason).trim().length < 3) return Promise.reject(new ApiError(tx('Tell the doctor briefly why you are booking.'), 422, { reason: tx('Please describe the reason for your visit.') }));
  if (String(reason).length > 500) return Promise.reject(new ApiError(tx('Keep the reason under 500 characters.'), 422, { reason: tx('Keep it under 500 characters.') }));
  const apiDoctorId = apiDoctorIdOf(doctorId);
  if (!apiDoctorId) return Promise.reject(new ApiError(tx('This doctor is not accepting bookings.'), 404));
  return careApi.createAppointment({ apiDoctorId, date, time, type, reason });
}

/** Patient moves an active booking to a new slot. Returns to Pending unless auto-confirm. */
export function rescheduleAppointment(id, { date, time }) {
  return careApi.rescheduleAppointment(id, { date, time });
}

/** Patient or doctor cancels an active appointment. */
export function cancelAppointment(id, reason = '') {
  return careApi.cancelAppointment(id, reason);
}

/** Doctor changes status: confirmed | declined | completed | no-show (cancel via cancelAppointment). */
export function updateAppointmentStatus(id, status, note = '') {
  if (status === 'declined' && String(note).trim().length < 3) return Promise.reject(new ApiError(tx('Add a short message for the patient.'), 422, { note: tx('Add a short message for the patient.') }));
  return careApi.updateAppointmentStatus(id, status, note);
}
