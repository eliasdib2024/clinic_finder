// The signed-in user's own account: profile, health details, settings, notifications – saved by clinicfinder-api.
// The checks below only show messages under the fields before a request; the API checks the same rules again.
import { tx } from '../lib/i18n';
import * as careApi from './api/careApi';
import { ApiError, request, requireUser } from './db';
import * as api from './api/authApi';
import * as profileApi from './api/profileApi';
import { publicUser } from './serializers';
import { email as vEmail, lebanesePhone, required, fullName as vFullName } from '../lib/validators';
import { GOVERNORATES, citiesOf } from '../lib/constants';
import { LIMITS, lengthError } from '../lib/limits';

const fixFields = (errors) => new ApiError(tx('Please fix the highlighted fields.'), 422, errors);

/** Frontend checks for Settings → Profile. The API checks the same rules again (and that the email is free). */
function profileErrors(patch) {
  const errors = {};
  if ('name' in patch && (required(patch.name, 'Name') || vFullName(patch.name))) errors.name = vFullName(patch.name) || tx('Enter your full name.');
  if ('email' in patch && vEmail(patch.email)) errors.email = vEmail(patch.email);
  if ('phone' in patch && lebanesePhone(patch.phone)) errors.phone = lebanesePhone(patch.phone);
  if ('gender' in patch && patch.gender && !['f', 'm'].includes(patch.gender)) errors.gender = tx('Choose a valid option.');
  return errors;
}

export async function updateProfile(patch) {
  const errors = profileErrors(patch);
  if (Object.keys(errors).length) throw fixFields(errors);
  return profileApi.updateProfile(patch);   // saved in the database
}

const todayISO = () => new Date().toISOString().slice(0, 10);

/**
 * Validates a patient's health profile. With `complete` (the onboarding step) the core
 * fields become required: date of birth, governorate, city, and an explicit allergy answer.
 */
function healthErrors(db, patch, { complete = false } = {}) {
  const e = {};
  if (patch.bloodType && !(db.catalog.bloodTypes || []).some((b) => b.name === patch.bloodType)) e.bloodType = tx('Choose a valid blood type.');
  if (patch.insuranceId && !db.catalog.insurers.some((i) => i.id === patch.insuranceId)) e.insuranceId = tx('Choose an insurer from the list.');
  if (patch.insuranceId && !String(patch.insuranceNumber || '').trim()) e.insuranceNumber = tx('Enter your policy or membership number.');
  if (patch.dob && patch.dob > todayISO()) e.dob = tx('Date of birth cannot be in the future.');
  if (patch.dob && patch.dob < '1900-01-01') e.dob = tx('Enter a valid date of birth.');
  if (patch.governorate && !GOVERNORATES.some((g) => g.id === patch.governorate)) e.governorate = tx('Choose a governorate.');
  if (patch.city && !citiesOf(patch.governorate).includes(patch.city)) e.city = tx('Choose a city in the selected governorate.');
  if (patch.emergencyContact && lebanesePhone(patch.emergencyContact)) e.emergencyContact = lebanesePhone(patch.emergencyContact);
  if (lengthError(patch.insuranceNumber, { max: LIMITS.insuranceNumber })) e.insuranceNumber = lengthError(patch.insuranceNumber, { max: LIMITS.insuranceNumber });
  if (patch.dob && !/^\d{4}-\d{2}-\d{2}$/.test(patch.dob)) e.dob = tx('Enter a valid date of birth.');
  const allergies = patch.allergies || [];
  if (allergies.length > LIMITS.allergies) e.allergies = tx('At most {0} allergies.', { 0: LIMITS.allergies });
  else if (allergies.some((a) => !String(a).trim() || String(a).trim().length > LIMITS.allergy)) e.allergies = tx('Each allergy must be 1 to {0} characters.', { 0: LIMITS.allergy });
  if (complete) {
    if (!patch.dob) e.dob = e.dob || tx('Enter your date of birth.');
    if (!patch.governorate) e.governorate = tx('Choose a governorate.');
    if (!patch.city) e.city = e.city || tx('Choose a city.');
    if (!(patch.allergies || []).length && !patch.noKnownAllergies) e.allergies = tx('Add your allergies, or confirm you have none.');
  }
  return e;
}

export async function updateHealth(patch) {
  // Frontend checks first (the API checks the same rules again)
  await request((db) => {
    const user = requireUser(db, ['patient']);
    const errors = healthErrors(db, { ...user.patient, ...patch });
    if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], 422, errors);
  });
  return profileApi.updateHealth(patch);   // saved in the database
}

/** Second step of patient sign-up: saves the health profile and unlocks the app. */
/** Sign-up step 2 (health profile): the same checks as Settings → Health, with the core fields required */
export async function completeOnboarding(patch) {
  await request((db) => {
    requireUser(db, ['patient']);
    const errors = healthErrors(db, patch, { complete: true });
    if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], 422, errors);
  });
  return api.completeOnboarding(patch);
}

/** Language and notification choices, saved in the database (the browser copy is updated afterwards). */
export async function updateSettings(patch) {
  await api.updateSettings(patch);
  return request((db) => {
    const user = requireUser(db);
    user.settings = { ...user.settings, ...patch, notifications: { ...user.settings.notifications, ...(patch.notifications || {}) } };
    return publicUser(user);
  });
}

/**
 * Settings → Danger zone → Delete my account for good (patients and doctors): the account, the profile,
 * every appointment and every prescription. Needs the password and the email typed again.
 */
export async function deleteAccount({ password, confirmEmail }) {
  await request((db) => {
    const user = requireUser(db, ['patient', 'doctor']);
    const errors = {};
    if (String(confirmEmail || '').trim().toLowerCase() !== user.email) errors.confirm = tx('Email does not match.');
    if (!password) errors.password = tx('Enter your password.');
    if (Object.keys(errors).length) throw new ApiError(tx('Please fix the highlighted fields.'), 422, errors);
  });
  return profileApi.deleteAccount({ password, confirmEmail });
}

// ---- notifications ----
export function listNotifications(opts) {
  return careApi.listNotifications(opts);
}

export function markNotificationRead(id) {
  return careApi.markNotificationRead(id).then(() => true);
}

export function markAllNotificationsRead() {
  return careApi.markAllNotificationsRead().then(() => true);
}
