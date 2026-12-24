// Digital prescriptions with RX-XXXX-NN verification codes – stored and checked by clinicfinder-api.
import { tx } from '../lib/i18n';
import { ApiError } from './db';
import { RX_RE } from '../lib/format';
import { todayISO, diffDays } from '../lib/dates';
import * as careApi from './api/careApi';

/**
 * One page of prescriptions, searched, filtered, sorted and paged by the API.
 * params: { q, doctorId, patientId, medication, dateFrom, dateTo, sortBy, order, page, pageSize }
 * → { items, total, pagination, facets: { doctors } }
 */
export function listMyPrescriptions(params = {}) {
  return careApi.listPrescriptions(params);
}

/**
 * Doctor only: the API emails the prescription to the patient as a PDF attachment.
 * language: 'en' | 'fr' | 'ar' – the language of the email and its PDF
 */
export function emailPrescription(id, { language } = {}) {
  return careApi.emailPrescription(id, { language });
}

export function getPrescription(id) {
  return careApi.getPrescription(id);
}

/** Public verification by code — returns minimal, non-sensitive details. */
export function verifyPrescription(code) {
  const c = String(code || '').trim().toUpperCase();
  if (!RX_RE.test(c)) return Promise.reject(new ApiError(tx('Codes look like RX-AB12-34.'), 422));
  return careApi.verifyPrescription(c).catch((err) => {
    if (err.status === 404) throw new ApiError(tx('No prescription matches this code.'), 404);
    throw err;
  });
}

/**
 * Doctor issues a prescription:
 * { patientId, appointmentId?, diagnosis, medications[], notes, followUp?: { date, note } }
 * The diagnosis is required; a follow-up is optional and must be a future date within a year.
 */
export function createPrescription({ patientId, appointmentId = null, diagnosis = '', medications = [], notes = '', followUp = null, acknowledgeAllergies = false }) {
  const errors = prescriptionErrors({ patientId, diagnosis, medications, followUp });
  if (errors) return Promise.reject(errors);
  return careApi.createPrescription({ patientId, appointmentId, diagnosis, medications, notes, followUp, acknowledgeAllergies });
}

/** Frontend checks before sending (the API checks the same rules again). Returns an ApiError or null. */
function prescriptionErrors({ patientId, diagnosis, medications, followUp }) {
  if (!patientId) return new ApiError(tx('Select a patient.'), 422, { patientId: tx('Select a patient.') });
  const meds = medications.map((m) => ({ name: String(m.name || '').trim(), dose: String(m.dose || '').trim(), frequency: String(m.frequency || '').trim(), duration: String(m.duration || '').trim() }))
    .filter((m) => m.name || m.dose || m.frequency || m.duration);
  if (!meds.length) return new ApiError(tx('Add at least one medication.'), 422, { medications: tx('Add at least one medication.') });
  const rowErrors = {};
  meds.forEach((m, i) => {
    if (!m.name) rowErrors[`m${i}name`] = tx('Medication is required.');
    if (!m.dose) rowErrors[`m${i}dose`] = tx('Dose is required.');
    if (!m.frequency) rowErrors[`m${i}frequency`] = tx('Frequency is required.');
    if (!m.duration) rowErrors[`m${i}duration`] = tx('Duration is required.');
  });
  if (Object.keys(rowErrors).length) return new ApiError(tx('Complete every medication row.'), 422, rowErrors);
  const dx = String(diagnosis || '').trim();
  if (dx.length < 3) return new ApiError(tx('Enter the diagnosis.'), 422, { diagnosis: tx('Enter the diagnosis.') });
  if (dx.length > 200) return new ApiError(tx('Keep the diagnosis under 200 characters.'), 422, { diagnosis: tx('Keep the diagnosis under 200 characters.') });
  if (followUp && (followUp.date || followUp.note)) {
    if (!followUp.date) return new ApiError(tx('Choose a follow-up date.'), 422, { followUpDate: tx('Choose a follow-up date.') });
    if (followUp.date <= todayISO()) return new ApiError(tx('The follow-up must be after today.'), 422, { followUpDate: tx('The follow-up must be after today.') });
    if (diffDays(followUp.date, todayISO()) > 365) return new ApiError(tx('Choose a follow-up within the next year.'), 422, { followUpDate: tx('Choose a follow-up within the next year.') });
  }
  return null;
}
