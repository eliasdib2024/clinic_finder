import { forbidden } from '../errors/http-error.js';

// The refusal says who the action is for, so a patient who opens a doctor's page learns why
const REFUSALS = {
  admin: ['ADMIN_ONLY', 'This area is for administrators only.'],
  doctor: ['DOCTOR_ONLY', 'Only doctors can do this.'],
  patient: ['PATIENT_ONLY', 'Only patients can do this.'],
  'doctor,patient': ['PATIENT_OR_DOCTOR_ONLY', 'Only patients and doctors can do this.'],
};

// authorize('admin') or authorize('doctor', 'admin') – use after authenticate
export const authorize = (...roles) => {
  const [code, message] = REFUSALS[[...roles].sort().join(',')] ?? ['ROLE_NOT_ALLOWED', 'Your account type cannot do this.'];
  return (req, res, next) => (roles.includes(req.user?.role) ? next() : next(forbidden(code, message)));
};
