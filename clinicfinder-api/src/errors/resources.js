// resources.js – which part of the API a request belongs to, so that errors raised by shared code
// (validation, database constraints, unexpected failures) still carry an operation-specific code and message:
// a bad filter on GET /appointments is APPOINTMENT_INVALID_QUERY, not a generic VALIDATION_ERROR.

// [pattern on the path after /api/v1, resource prefix, message for an unexpected failure, only for this method]
// The first match wins, so the more specific paths come first.
const RESOURCES = [
  [/^\/auth\/login\b/, 'LOGIN', 'We could not sign you in right now. Please try again in a moment.'],
  [/^\/auth\/(verify-email|resend-verification)\b/, 'EMAIL_VERIFICATION', 'We could not check your email address right now. Please try again in a moment.'],
  [/^\/auth\/(forgot-password|verify-reset-code|reset-password)\b/, 'PASSWORD_RESET', 'We could not reset your password right now. Please try again in a moment.'],
  [/^\/auth\b/, 'AUTH', 'We could not load your account right now. Please try again in a moment.'],
  [/^\/patients\/me\b/, 'HEALTH_PROFILE', 'We could not save your health profile right now. Please try again in a moment.'],
  [/^\/patients\b/, 'PATIENT_SIGNUP', 'We could not create your account right now. Please try again in a moment.'],
  [/^\/doctors\/me\/schedule\b/, 'SCHEDULE', 'We could not load or save your schedule right now. Please try again in a moment.'],
  [/^\/doctors\/me\/patients\b/, 'PATIENT_RECORD', 'We could not load your patients right now. Please try again in a moment.'],
  [/^\/doctors\/(me|\d+)\/verification\b/, 'VERIFICATION', 'We could not update this verification right now. Please try again in a moment.'],
  [/^\/doctors\/me\b/, 'DOCTOR_PROFILE', 'We could not load or save your practice profile right now. Please try again in a moment.'],
  [/^\/doctors\/?$/, 'DOCTOR_SIGNUP', 'We could not create your account right now. Please try again in a moment.', 'POST'],
  [/^\/doctors\b/, 'DOCTOR_APPLICATION', 'We could not process this doctor request right now. Please try again in a moment.'],
  [/^\/users\/me\/password\b/, 'PASSWORD_CHANGE', 'We could not change your password right now. Please try again in a moment.'],
  [/^\/users\/me\b/, 'ACCOUNT', 'We could not update your account right now. Please try again in a moment.'],
  [/^\/users\b/, 'USER', 'We could not process this user request right now. Please try again in a moment.'],
  [/^\/directory\/doctors\/\d+\/slots\b/, 'SLOT', 'We could not load the free times right now. Please try again in a moment.'],
  [/^\/directory\/doctors\/\d+\/availability\b/, 'AVAILABILITY', 'We could not load the free times right now. Please try again in a moment.'],
  [/^\/directory\/doctors\/\d+\/reviews\b/, 'REVIEW', 'We could not load the reviews right now. Please try again in a moment.'],
  [/^\/directory\/doctors\/\d+/, 'DOCTOR', 'We could not load this doctor’s profile right now. Please try again in a moment.'],
  [/^\/directory\b/, 'DOCTOR_SEARCH', 'We could not search for doctors right now. Please try again in a moment.'],
  [/^\/appointments\b/, 'APPOINTMENT', 'We could not process this appointment request right now. Please try again in a moment.'],
  [/^\/prescriptions\/verify\b/, 'PRESCRIPTION_VERIFY', 'We could not check this prescription code right now. Please try again in a moment.'],
  [/^\/prescriptions\/\d+\/email\b/, 'PRESCRIPTION_EMAIL', 'We could not email this prescription right now. Please try again in a moment.'],
  [/^\/prescriptions\b/, 'PRESCRIPTION', 'We could not process this prescription request right now. Please try again in a moment.'],
  [/^\/notifications\b/, 'NOTIFICATION', 'We could not load your notifications right now. Please try again in a moment.'],
  [/^\/reviews\b/, 'REVIEW', 'We could not process this review right now. Please try again in a moment.'],
  [/^\/nearby\b/, 'NEARBY', 'We could not search near this location right now. Please try again in a moment.'],
  [/^\/lookups\b/, 'LOOKUP', 'We could not load the lists of specialties, places and insurers right now. Please try again in a moment.'],
  [/^\/admin\/clinics\b/, 'CLINIC', 'We could not process this clinic request right now. Please try again in a moment.'],
  [/^\/admin\/catalog\b/, 'CATALOG', 'We could not update this list right now. Please try again in a moment.'],
  [/^\/admin\/(places|governorates|cities)\b/, 'PLACE', 'We could not update governorates and cities right now. Please try again in a moment.'],
  [/^\/admin\/patients\b/, 'PATIENT_PROFILE', 'We could not load this patient’s profile right now. Please try again in a moment.'],
  [/^\/admin\/stats\b/, 'ADMIN_STATS', 'We could not load the platform statistics right now. Please try again in a moment.'],
];
const FALLBACK = ['REQUEST', 'Something went wrong on our side. Please try again in a moment.'];

/** { prefix, failure } for a request, from its path (works before and after routing) */
export function resourceOf(req) {
  const path = String(req.originalUrl ?? req.url ?? '').split('?')[0].replace(/^\/api\/v1(?=\/|$)/, '');
  const hit = RESOURCES.find(([re, , , method]) => re.test(path) && (!method || method === req.method));
  const [prefix, failure] = hit ? hit.slice(1, 3) : FALLBACK;
  return { prefix, failure };
}
