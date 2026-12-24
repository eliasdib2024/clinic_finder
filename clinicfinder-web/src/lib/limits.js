// Input limits – the SAME rules as clinicfinder-api (src/validation/*.schemas.js).
// The website checks them before sending so people see the message under the field at once; the API checks them
// again on every request, because a request can be sent without this website. Change both sides together.
import { tx } from './i18n';

export const LIMITS = {
  email: 255,
  password: 128,
  fullName: { min: 3, max: 100 },
  allergy: 100, allergies: 30,
  insuranceNumber: 50,
  bio: 1200,
  practiceName: { min: 2, max: 150 }, practiceAddress: { min: 3, max: 255 },
  degree: { min: 2, max: 100 }, institution: { min: 2, max: 150 }, degrees: 10,
  verificationNote: 500,
  blockedNote: 200, blockedDates: 90,
  visitReason: { min: 3, max: 500 },
  cancelReason: 300, statusNote: 300,
  diagnosis: { min: 3, max: 200 },
  medication: { name: 150, dose: 50, frequency: 100, duration: 50, notes: 300 }, medications: 20,
  prescriptionNotes: 2000, followUpNote: 300,
  reviewComment: 1000,
  rejectReason: { min: 10, max: 500 },          // rejecting a doctor's application
  suspendReason: { min: 5, max: 300 },           // suspending an account
  hideReason: { min: 5, max: 300 },              // hiding a review
  clinicName: { min: 3, max: 150 }, clinicAddress: { min: 5, max: 255 }, website: 255, openingHours: 255,
  catalogName: { min: 2, specialties: 100, insurers: 100, languages: 50, medications: 150 },
  allergenGroup: 100,
  governorateName: { min: 2, max: 50 }, cityName: { min: 2, max: 100 },
  search: 100,
};

const len = (v) => String(v ?? '').trim().length;

/** '' when the text fits, else the message the API would give */
export function lengthError(value, { min = 0, max, label } = {}) {
  const n = len(value);
  if (min && n < min) return label ? tx(label) : tx('Please enter at least {n} characters.', { n: min });
  if (max && n > max) return tx('Keep it under {0} characters.', { 0: max });
  return '';
}

export const WEB_ADDRESS_RE = /^https?:\/\/[^\s.]+\.[^\s]+$/i;
