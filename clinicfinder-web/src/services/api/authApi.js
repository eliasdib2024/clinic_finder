// Account endpoints of clinicfinder-api. Each function returns the user in the app's shape.
import { http, hasSession, markSignedIn, setCsrfToken } from '../http';
import { ApiError } from '../db';
import { tx, getLang } from '../../lib/i18n';
import { mirrorUser, closeLocalSession } from './bridge';
import { specialtyIdFor, cityIdFor, bloodTypeIdFor, insuranceIdFor } from './lookups';
import { SUPPORT_EMAIL } from '../../lib/constants';

// API messages contain the support address; the translations hold {0} in its place
// and dates sent as @@when:…@@ / @@date:…@@ tokens become {0} too, so they are shown in the reader's language
const DATE_TOKEN = /@@(?:when|date):[^@]+@@/;
// API messages with a value inside: the value becomes {0} (translated when it is a status) and the rest is looked up
const API_PATTERNS = [
  [/^This appointment is ([\w-]+) and can no longer change\.$/, 'This appointment is {0} and can no longer change.', true],
  [/^This application is already (\w+)\.$/, 'This application is already {0}.', true],
  [/^This account is already (\w+)\.$/, 'This account is already {0}.', true],
  [/^Possible allergy conflict: the patient is allergic to (.+)\. Review the medications, or confirm to prescribe anyway\.$/,
    'Possible allergy conflict: the patient is allergic to {0}. Review the medications, or confirm to prescribe anyway.'],
  [/^Possible allergy conflict: patient is allergic to (.+)\.$/, 'Possible allergy conflict: patient is allergic to {0}.'],
  [/^Some of its cities are in use \((.+)\)\. Move their doctors, clinics and patients to another city first\.$/,
    'Some of its cities are in use ({0}). Move their doctors, clinics and patients to another city first.'],
];
const has = (key) => tx(key) !== key || getLang() === 'en';

export const txApi = (msg) => {
  if (typeof msg !== 'string') return tx(msg);
  if (msg.includes(SUPPORT_EMAIL)) return tx(msg.split(SUPPORT_EMAIL).join('{0}'), { 0: SUPPORT_EMAIL });
  const token = DATE_TOKEN.exec(msg)?.[0];
  if (token) return tx(msg.replace(token, '{0}'), { 0: token });
  const text = msg.replace(/^(.+) not found$/, '$1 not found.');   // "Appointment not found" → the app's "Appointment not found."
  if (has(text)) return tx(text);
  for (const [re, key, isStatus] of API_PATTERNS) {
    const m = re.exec(text);
    if (m) return tx(key, { 0: isStatus ? tx(m[1]) : m[1] });
  }
  // Numbers inside ("Keep it under 150 characters.", "Please wait 42 seconds…") → {0}, {1}…
  let n = 0; const nums = [];
  const keyed = text.replace(/\d+/g, (d) => { nums.push(d); return `{${n++}}`; });
  if (nums.length && has(keyed)) return tx(keyed, Object.fromEntries(nums.map((d, i) => [i, d])));
  return tx(text);
};

export const translated = (err) => {
  if (err instanceof ApiError) {
    err.message = txApi(err.message);
    if (err.fields) for (const k of Object.keys(err.fields)) err.fields[k] = txApi(err.fields[k]);
  }
  return err;
};

// The API has set the HttpOnly sign-in cookie; the answer only carries the user and the CSRF token
async function startSession({ user, csrfToken }, remember) {
  setCsrfToken(csrfToken);
  markSignedIn(true);
  const appUser = await mirrorUser(user, { remember });
  return { user: appUser };
}

export async function login({ email, password, remember = false }) {
  try {
    const session = await http.post('/auth/login', { email: String(email).trim(), password, remember: !!remember });
    return await startSession(session, remember);
  } catch (err) { throw translated(err); }
}

export async function signup(data) {
  try {
    const base = {
      name: String(data.name).trim(),
      email: String(data.email).trim(),
      phone: data.phone,
      password: data.password,
      acceptTerms: !!data.acceptTerms,
      language: getLang(),   // the verification email is sent in the language the user is browsing in
    };
    let session;
    if (data.role === 'doctor') {
      const [specialtyId, cityId] = await Promise.all([specialtyIdFor(data.specialtyId), cityIdFor(data.governorate, data.city)]);
      session = await http.post('/doctors', { ...base, specialtyId, licenseNumber: String(data.licenseNumber).trim(), cityId },
        { fieldMap: { cityId: 'city' } });
    } else {
      session = await http.post('/patients', base);
    }
    return await startSession(session, true);
  } catch (err) { throw translated(err); }
}

/** The signed-in user, or null when there is no (valid) token. */
export async function me() {
  if (!hasSession()) { await closeLocalSession(); return null; }
  try {
    return await mirrorUser(await http.get('/auth/me'));
  } catch (err) {
    if (err.status === 401 || err.status === 403) {   // no / ended session, or suspended account
      markSignedIn(false);
      await closeLocalSession();
      return null;
    }
    throw translated(err);
  }
}

/** Ends the session on the server (its token stops working at once), then forgets it here. */
export async function logout() {
  if (hasSession()) {
    try { await http.post('/auth/logout'); } catch { /* already ended on the server, or offline: forget it anyway */ }
  }
  markSignedIn(false);
  await closeLocalSession();
  return true;
}

/** The server ended the session: the token is already forgotten, clear this browser's copy too. */
export const sessionEnded = () => closeLocalSession();

/** Step 2 of patient sign-up. */
export async function completeOnboarding(v) {
  try {
    const [cityId, bloodTypeId, insuranceId] = await Promise.all([
      cityIdFor(v.governorate, v.city), bloodTypeIdFor(v.bloodType), insuranceIdFor(v.insuranceId),
    ]);
    const user = await http.put('/patients/me/health-profile', {
      dob: v.dob,
      cityId,
      bloodTypeId,
      insuranceId,
      insuranceNumber: insuranceId ? String(v.insuranceNumber || '').trim() : null,
      allergies: v.allergies,
      noKnownAllergies: !!v.noKnownAllergies,
    }, { fieldMap: { cityId: 'city', bloodTypeId: 'bloodType' } });
    return await mirrorUser(user);
  } catch (err) { throw translated(err); }
}

// ---- Settings → Preferences ----

const NOTIFICATION_KEYS = ['email', 'sms', 'reminders', 'newBooking', 'marketing'];

/** Saves the language and notification choices in the database (emails are sent in this language). */
export async function updateSettings(patch) {
  const body = {};
  if (patch.language) body.language = patch.language;
  if (patch.notifications) {
    const n = Object.fromEntries(Object.entries(patch.notifications).filter(([k]) => NOTIFICATION_KEYS.includes(k)));
    if (Object.keys(n).length) body.notifications = n;
  }
  if (!Object.keys(body).length) return null;   // nothing the API stores
  try {
    return await mirrorUser(await http.patch('/users/me', body));
  } catch (err) { throw translated(err); }
}

// ---- Settings → Password ----

/** Changes the password in the database. The API signs out every other device and sets a new sign-in cookie for this one. */
export async function changePassword(currentPassword, newPassword) {
  try {
    const res = await http.patch('/users/me/password', { currentPassword, newPassword },
      { fieldMap: { currentPassword: 'current', newPassword: 'next' } });
    setCsrfToken(res.csrfToken);   // the API set a new sign-in cookie; the old session stopped working
    return { ok: true };
  } catch (err) { throw translated(err); }
}

// ---- Email verification (signed in: the code is emailed at sign-up) ----

/** Confirms the address with the emailed code. Returns the updated user (emailVerified: true). */
export async function verifyEmail(code) {
  try {
    const res = await http.post('/auth/verify-email', { code: String(code) });
    return await mirrorUser(res.user);
  } catch (err) { throw translated(err); }
}

/** Emails a new code. Resolves with { resendAfterSeconds, expiresInMinutes }. */
export async function resendVerification() {
  try {
    const res = await http.post('/auth/resend-verification', {});
    return { resendAfterSeconds: res.resendAfterSeconds, expiresInMinutes: res.expiresInMinutes };
  } catch (err) { throw translated(err); }
}

// ---- Forgot password (public, no sign-in token needed) ----

/** Step 1. Always resolves with the same answer, whether or not the email has an account. */
export async function forgotPassword(email) {
  try {
    const res = await http.post('/auth/forgot-password', { email: String(email).trim() });
    return { sent: true, resendAfterSeconds: res.resendAfterSeconds, expiresInMinutes: res.expiresInMinutes };
  } catch (err) { throw translated(err); }
}

/** Step 2. Returns the short-lived reset token that step 3 needs. */
export async function verifyResetCode(email, code) {
  try {
    const res = await http.post('/auth/verify-reset-code', { email: String(email).trim(), code: String(code) });
    return { verified: true, resetToken: res.resetToken };
  } catch (err) { throw translated(err); }
}

/** Step 3. The server signs out every session of this account; the user signs in again. */
export async function resetPassword(resetToken, password) {
  try {
    await http.post('/auth/reset-password', { resetToken, password }, { fieldMap: { password: 'pw' } });
    markSignedIn(false);          // a session in this browser is no longer valid either
    await closeLocalSession();
    return { ok: true };
  } catch (err) { throw translated(err); }
}
