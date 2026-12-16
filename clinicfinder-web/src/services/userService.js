import { tx } from '../lib/i18n';
// The signed-in user's own account: profile, health details, settings, notifications.
import * as careApi from './api/careApi';
import { ApiError, request, requireUser, setToken, logActivity, hashPassword } from './db';
import { isApiConfigured } from './http';
import * as api from './api/authApi';
import * as profileApi from './api/profileApi';
import { publicUser } from './serializers';
import { email as vEmail, lebanesePhone, normalizeLebanesePhone, required } from '../lib/validators';
import { BLOOD_TYPES, GOVERNORATES, citiesOf } from '../lib/constants';

const fixFields = (errors) => new ApiError(tx('Please fix the highlighted fields.'), 422, errors);

/** Frontend checks for Settings → Profile. The API checks the same rules again (and that the email is free). */
function profileErrors(patch) {
  const errors = {};
  if ('name' in patch && (required(patch.name, 'Name') || patch.name.trim().length < 3)) errors.name = tx('Enter your full name.');
  if ('email' in patch && vEmail(patch.email)) errors.email = vEmail(patch.email);
  if ('phone' in patch && lebanesePhone(patch.phone)) errors.phone = lebanesePhone(patch.phone);
  if ('gender' in patch && patch.gender && !['f', 'm'].includes(patch.gender)) errors.gender = tx('Choose a valid option.');
  return errors;
}

export async function updateProfile(patch) {
  const errors = profileErrors(patch);
  if (Object.keys(errors).length) throw fixFields(errors);
  if (isApiConfigured()) return profileApi.updateProfile(patch);   // saved in the database
  return request((db) => {
    const user = requireUser(db);
    if ('email' in patch && db.users.some((u) => u.id !== user.id && u.email.toLowerCase() === patch.email.trim().toLowerCase())) {
      throw fixFields({ email: tx('This email is already used by another account.') });
    }
    if ('name' in patch) user.name = user.role === 'doctor' && !/^dr\.?\s/i.test(patch.name.trim()) ? `Dr. ${patch.name.trim()}` : patch.name.trim();
    if ('email' in patch) user.email = patch.email.trim().toLowerCase();
    if ('phone' in patch) user.phone = normalizeLebanesePhone(patch.phone);
    if ('gender' in patch) user.gender = patch.gender;
    return publicUser(user);
  });
}

const todayISO = () => new Date().toISOString().slice(0, 10);

/**
 * Validates a patient's health profile. With `complete` (the onboarding step) the core
 * fields become required: date of birth, governorate, city, and an explicit allergy answer.
 */
function healthErrors(db, patch, { complete = false } = {}) {
  const e = {};
  if (patch.bloodType && !BLOOD_TYPES.includes(patch.bloodType)) e.bloodType = tx('Choose a valid blood type.');
  if (patch.insuranceId && !db.catalog.insurers.some((i) => i.id === patch.insuranceId)) e.insuranceId = tx('Choose an insurer from the list.');
  if (patch.insuranceId && !String(patch.insuranceNumber || '').trim()) e.insuranceNumber = tx('Enter your policy or membership number.');
  if (patch.dob && patch.dob > todayISO()) e.dob = tx('Date of birth cannot be in the future.');
  if (patch.dob && patch.dob < '1900-01-01') e.dob = tx('Enter a valid date of birth.');
  if (patch.governorate && !GOVERNORATES.some((g) => g.id === patch.governorate)) e.governorate = tx('Choose a governorate.');
  if (patch.city && !citiesOf(patch.governorate).includes(patch.city)) e.city = tx('Choose a city in the selected governorate.');
  if (patch.emergencyContact && lebanesePhone(patch.emergencyContact)) e.emergencyContact = lebanesePhone(patch.emergencyContact);
  if (complete) {
    if (!patch.dob) e.dob = e.dob || tx('Enter your date of birth.');
    if (!patch.governorate) e.governorate = tx('Choose a governorate.');
    if (!patch.city) e.city = e.city || tx('Choose a city.');
    if (!(patch.allergies || []).length && !patch.noKnownAllergies) e.allergies = tx('Add your allergies, or confirm you have none.');
  }
  return e;
}

function applyHealth(user, patch) {
  const allergies = (patch.allergies ?? user.patient.allergies ?? []).map((a) => a.trim()).filter(Boolean);
  user.patient = {
    ...user.patient,
    ...patch,
    allergies,
    // Listing an allergy always overrides an earlier "no known allergies".
    noKnownAllergies: allergies.length ? false : !!(patch.noKnownAllergies ?? user.patient.noKnownAllergies),
  };
  if (!user.patient.insuranceId) user.patient.insuranceNumber = '';
  if (!user.patient.governorate) user.patient.city = '';
}

export async function updateHealth(patch) {
  // Frontend checks first (the API checks the same rules again)
  await request((db) => {
    const user = requireUser(db, ['patient']);
    const errors = healthErrors(db, { ...user.patient, ...patch });
    if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], 422, errors);
  }, { latency: 0 });
  if (isApiConfigured()) return profileApi.updateHealth(patch);   // saved in the database
  return request((db) => {
    const user = requireUser(db, ['patient']);
    applyHealth(user, patch);
    return publicUser(user);
  });
}

/** Second step of patient sign-up: saves the health profile and unlocks the app. */
export function completeOnboarding(patch) {
  if (isApiConfigured()) return api.completeOnboarding(patch);
  return request((db) => {
    const user = requireUser(db, ['patient']);
    const errors = healthErrors(db, patch, { complete: true });
    if (Object.keys(errors).length) throw new ApiError(tx('Please fix the highlighted fields.'), 422, errors);
    applyHealth(user, patch);
    user.patient.onboarding = 'done';
    logActivity(db, '{0} completed their health profile', 'user', { 0: user.name });
    return publicUser(user);
  });
}

export async function updateSettings(patch) {
  // API mode: language and notification choices are saved in the database first,
  // then the copy in the browser is updated so the pages that still use it stay in step.
  if (isApiConfigured()) await api.updateSettings(patch);
  return request((db) => {
    const user = requireUser(db);
    user.settings = { ...user.settings, ...patch, notifications: { ...user.settings.notifications, ...(patch.notifications || {}) } };
    return publicUser(user);
  }, { latency: 150 });
}

/** Deactivate own account: cancels future bookings and signs out everywhere. */
export async function deactivateAccount(confirmEmail) {
  // Frontend check first (the API checks it again)
  await request((db) => {
    const user = requireUser(db, ['patient', 'doctor']);
    if (String(confirmEmail).trim().toLowerCase() !== user.email) throw new ApiError(tx('Type your email address exactly to confirm.'), 422, { confirm: tx('Email does not match.') });
  }, { latency: 0 });
  if (isApiConfigured()) return profileApi.deactivateAccount(confirmEmail);
  return request((db) => {
    const user = requireUser(db, ['patient', 'doctor']);
    user.status = 'deactivated';
    cancelFutureFor(db, user, 'Account deactivated');
    for (const [t, s] of Object.entries(db.sessions)) if (s.userId === user.id) delete db.sessions[t];
    setToken(null);
    logActivity(db, '{0} deactivated their account', 'user', {
      0: user.name
    });
    return { ok: true };
  });
}

/** Demo mode: removes an account and everything that belongs to it from the browser store. */
export function eraseAccountFrom(db, user) {
  const doctor = user.role === 'doctor' ? db.doctors.find((d) => d.userId === user.id) : null;
  const mine = (x) => x.patientId === user.id || (doctor && x.doctorId === doctor.id);
  const removed = { appointments: db.appointments.filter(mine).length, prescriptions: db.prescriptions.filter(mine).length };
  db.prescriptions = db.prescriptions.filter((x) => !mine(x));
  db.appointments = db.appointments.filter((x) => !mine(x));
  if (doctor) db.doctors = db.doctors.filter((d) => d !== doctor);
  db.notifications = db.notifications.filter((n) => n.userId !== user.id);
  for (const [t, s] of Object.entries(db.sessions)) if (s.userId === user.id) delete db.sessions[t];
  db.users = db.users.filter((u) => u !== user);
  return removed;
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
  }, { latency: 0 });
  if (isApiConfigured()) return profileApi.deleteAccount({ password, confirmEmail });
  return request((db) => {
    const user = requireUser(db, ['patient', 'doctor']);
    if (user.passwordHash !== hashPassword(password)) throw new ApiError(tx('Please fix the highlighted fields.'), 422, { password: tx('Your password is incorrect.') });
    cancelFutureFor(db, user, 'Cancelled — account deleted');
    eraseAccountFrom(db, user);
    setToken(null);
    logActivity(db, '{0} deleted their account', 'user', { 0: user.name });
    return { ok: true };
  });
}

export function cancelFutureFor(db, user, note) {
  const today = new Date().toISOString().slice(0, 10);
  const doctor = user.role === 'doctor' ? db.doctors.find((d) => d.userId === user.id) : null;
  let count = 0;
  for (const a of db.appointments) {
    const mine = a.patientId === user.id || (doctor && a.doctorId === doctor.id);
    if (mine && ['pending', 'confirmed'].includes(a.status) && a.date >= today) {
      a.status = 'cancelled'; a.statusNote = note; a.updatedAt = new Date().toISOString();
      a.history.push({ status: 'cancelled', at: a.updatedAt, by: 'system', note });
      count++;
    }
  }
  return count;
}

// ---- notifications ----
export function listNotifications() {
  if (isApiConfigured()) return careApi.listNotifications();
  return request((db) => {
    const user = requireUser(db);
    return db.notifications.filter((n) => n.userId === user.id).slice(0, 40);
  }, { latency: 120 });
}

export function markNotificationRead(id) {
  if (isApiConfigured()) return careApi.markNotificationRead(id).then(() => true);
  return request((db) => {
    const user = requireUser(db);
    const n = db.notifications.find((x) => x.id === id && x.userId === user.id);
    if (n) n.read = true;
    return true;
  }, { latency: 60 });
}

export function markAllNotificationsRead() {
  if (isApiConfigured()) return careApi.markAllNotificationsRead().then(() => true);
  return request((db) => {
    const user = requireUser(db);
    db.notifications.forEach((n) => { if (n.userId === user.id) n.read = true; });
    return true;
  }, { latency: 80 });
}
