// http-error.js – an Error that carries an HTTP status, a machine-readable code and optional field errors.
//
// Every error the API sends has a stable `code` (UPPER_SNAKE_CASE) that says WHAT failed, specific to the
// operation: APPOINTMENT_SLOT_UNAVAILABLE, PRESCRIPTION_ALLERGY_CONFLICT, LOGIN_INVALID_CREDENTIALS…
// The frontend can branch on the code; the English `message` is shown to the user (the website translates it
// to French and Arabic, keyed by the English text).
const CODE_RE = /^[A-Z][A-Z0-9_]*$/;

export class HttpError extends Error {
  /**
   * @param {number} status   HTTP status
   * @param {string} code     e.g. 'APPOINTMENT_NOT_FOUND'
   * @param {string} message  shown to the user
   * @param {{ field: string, message: string }[]} [errors]  field errors, shown next to the matching inputs
   */
  constructor(status, code, message, errors) {
    super(message);
    if (!CODE_RE.test(String(code))) throw new TypeError(`HttpError needs an UPPER_SNAKE_CASE code, got "${code}"`);
    this.status = status;
    this.code = code;
    if (errors) this.errors = errors;
  }
}

// 'Doctor profile' → 'DOCTOR_PROFILE', 'Doctor 12' → 'DOCTOR'
const codeOf = (what) => String(what).replace(/\s+\d+$/, '').trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');

export const badRequest = (code, message, errors) => new HttpError(400, code, message, errors);
export const unauthorized = (code = 'AUTH_REQUIRED', message = 'Please sign in to continue.') => new HttpError(401, code, message);
export const forbidden = (code = 'ACCESS_DENIED', message = 'You do not have access to this resource.') => new HttpError(403, code, message);
/** notFound('Appointment') → 404 APPOINTMENT_NOT_FOUND "Appointment not found" */
export const notFound = (what, code = `${codeOf(what)}_NOT_FOUND`) => new HttpError(404, code, `${what} not found`);
export const conflict = (code, message, errors) => new HttpError(409, code, message, errors);
export const validationFailed = (code, errors, message = 'Please fix the highlighted fields.') => new HttpError(422, code, message, errors);
export const tooManyRequests = (code, message) => new HttpError(429, code, message);
export const badGateway = (code, message) => new HttpError(502, code, message);
