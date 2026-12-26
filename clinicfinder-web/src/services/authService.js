// Authentication: sign-in, sign-up, email verification, password reset and change – all handled by
// clinicfinder-api (see services/api/authApi.js). Pages import from here so they never depend on the HTTP layer.
import * as api from './api/authApi';

export const login = ({ email, password, remember = false }) => api.login({ email, password, remember });
export const logout = () => api.logout();
/** The server ended the session (see SESSION_ENDED_EVENT in services/http.js). */
export const sessionEnded = () => api.sessionEnded();

/** Current session user, or null. */
export const me = () => api.me();

/**
 * Sign up as patient or doctor.
 * Doctor fields: specialtyId, licenseNumber, governorate, city
 */
export const signup = (data) => api.signup(data);

export const verifyEmail = (code) => api.verifyEmail(code);
export const resendVerification = () => api.resendVerification();

/** Step 1 – the API emails a 6-digit code. */
export const forgotPassword = (email) => api.forgotPassword(email);
/** Step 2 – check the code; returns { resetToken } for step 3. */
export const verifyResetCode = (email, code) => api.verifyResetCode(email, code);
/** Step 3 – set the new password (the API identifies the user by the reset token). */
export const resetPassword = (email, code, newPassword, resetToken) => api.resetPassword(resetToken, newPassword);

export const changePassword = (current, next) => api.changePassword(current, next);
