// Fixed values the code relies on. Reference data (specialties, insurers, languages, governorates and cities,
// clinic types, blood types, genders, medicines, frequencies, slot lengths) is not written here: it comes from the
// database through GET /lookups – see useCatalog() (context/CatalogContext). Two lists stay in the code on purpose,
// with no table: the prescription durations (below) and the allergy dictionary (lib/allergies.js).

// Support contact. SUPPORT_EMAIL is the real inbox; links show SUPPORT_EMAIL_DISPLAY but open SUPPORT_EMAIL.
// Override in .env with VITE_SUPPORT_EMAIL / VITE_SUPPORT_EMAIL_DISPLAY.
export const SUPPORT_EMAIL = import.meta.env?.VITE_SUPPORT_EMAIL || 'mauriceyaacoub22@gmail.com';
export const SUPPORT_EMAIL_DISPLAY = import.meta.env?.VITE_SUPPORT_EMAIL_DISPLAY || 'support@clinicfinder.lb';

// Governorates and their cities, from the database. Empty until /lookups is loaded; setGovernorates() fills
// it in place, so every module that imported GOVERNORATES sees the list. Admins manage it in Admin → Places.
export const GOVERNORATES = [];

// English name (translate at display with tx()).
export const governorateName = (id) => GOVERNORATES.find((g) => g.id === id)?.name ?? id;
export const citiesOf = (id) => GOVERNORATES.find((g) => g.id === id)?.cities ?? [];
/** Replaces the governorates in place, so every module that imported GOVERNORATES sees the new list */
export function setGovernorates(list) {
  GOVERNORATES.splice(0, GOVERNORATES.length, ...list);
}

// The database's enums (user_role, user_status, verification_status, weekday): fixed by the schema,
// the code branches on them.
export const ROLES = { PATIENT: 'patient', DOCTOR: 'doctor', ADMIN: 'admin' };

export const USER_STATUS = { ACTIVE: 'active', SUSPENDED: 'suspended', DEACTIVATED: 'deactivated' };

export const VERIFICATION = { PENDING: 'pending', APPROVED: 'approved', REJECTED: 'rejected' };

export const WEEKDAYS = [
  { key: 'mon', label: 'Monday', short: 'Mon' },
  { key: 'tue', label: 'Tuesday', short: 'Tue' },
  { key: 'wed', label: 'Wednesday', short: 'Wed' },
  { key: 'thu', label: 'Thursday', short: 'Thu' },
  { key: 'fri', label: 'Friday', short: 'Fri' },
  { key: 'sat', label: 'Saturday', short: 'Sat' },
  { key: 'sun', label: 'Sunday', short: 'Sun' },
];

// Prescription durations offered in the form (kept in the code – no table)
// Signed out after one day without activity (the API's SESSION_IDLE_TIMEOUT_MINUTES, 1440 by default)
export const SESSION_IDLE_MS = 24 * 60 * 60 * 1000;

export const DURATIONS = ['3 days', '5 days', '7 days', '10 days', '14 days', '1 month', '3 months', 'Ongoing'];
