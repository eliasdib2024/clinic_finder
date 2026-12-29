import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { HttpError } from '../errors/http-error.js';
import cluster from 'node:cluster';
import { ClusterMemoryStoreWorker } from '@express-rate-limit/cluster-memory-store';
import { config } from '../config/env.js';

const tooMany = (code, message) => (req, res, next) => next(new HttpError(429, code, message));
// On the server the API runs as several worker processes (src/server.js). Their counts are kept in ONE place,
// the main process, so "10 attempts" means 10 for the whole server, not 10 per worker.
// Run as a single process (locally, tests), each limiter keeps its own counts in memory.
// More than one server later (load balancer) → replace this with a shared store such as Redis.
const sharedStore = (name) => (cluster.isWorker ? new ClusterMemoryStoreWorker({ prefix: `${name}:` }) : undefined);

const common = { standardHeaders: 'draft-8', legacyHeaders: false, skip: () => config.isTest };

// Sign-in protection – only FAILED attempts are counted (a correct password never uses up the allowance).
//
// 1. Per account: 10 failures in 15 minutes for one email from one network → that email is paused there.
//    Other accounts on the same network (same Wi-Fi, same clinic) can still sign in.
// 2. Per network: 50 failures in 15 minutes from one IP, whatever the emails → stops someone trying
//    one password against many accounts.
//    Only a WRONG email or password (401) counts. A refused attempt (429, while paused), a form error (422)
//    or a suspended account (403) is not a guess, so one person being paused never uses up the network's allowance.
const loginEmail = (req) => String(req.body?.email ?? '').trim().toLowerCase();
const onlyWrongCredentials = { skipSuccessfulRequests: true, requestWasSuccessful: (req, res) => res.statusCode !== 401 };

const loginAccountLimiter = rateLimit({
  ...common,
  store: sharedStore('loginAccountLimiter'),
  windowMs: 15 * 60 * 1000,
  limit: 10,
  ...onlyWrongCredentials,
  keyGenerator: (req) => `login:${ipKeyGenerator(req.ip)}:${loginEmail(req)}`,
  handler: tooMany('LOGIN_ACCOUNT_RATE_LIMITED', 'Too many failed sign-in attempts for this account. Please wait 15 minutes and try again.'),
});

const loginNetworkLimiter = rateLimit({
  ...common,
  store: sharedStore('loginNetworkLimiter'),
  windowMs: 15 * 60 * 1000,
  limit: 50,
  ...onlyWrongCredentials,
  keyGenerator: (req) => `login-network:${ipKeyGenerator(req.ip)}`,
  handler: tooMany('LOGIN_NETWORK_RATE_LIMITED', 'Too many failed sign-in attempts from this network. Please wait 15 minutes and try again.'),
});

// Used as one middleware in the route: both checks run, in this order
export const loginLimiter = [loginNetworkLimiter, loginAccountLimiter];

// Stops mass account creation: 10 NEW accounts per hour per IP (a form with mistakes is not counted)
export const signupLimiter = rateLimit({
  ...common,
  store: sharedStore('signupLimiter'),
  windowMs: 60 * 60 * 1000,
  limit: 10,
  skipFailedRequests: true,
  handler: tooMany('SIGNUP_RATE_LIMITED', 'Too many accounts were created from this network. Please try again later.'),
});

// ---- forgot password ----
// Requests for a reset code: 10 per 15 minutes per IP …
export const forgotPasswordIpLimiter = rateLimit({
  ...common,
  store: sharedStore('forgotPasswordIpLimiter'),
  windowMs: 15 * 60 * 1000,
  limit: 10,
  handler: tooMany('PASSWORD_RESET_REQUEST_RATE_LIMITED', 'Too many reset requests from this network. Please wait 15 minutes and try again.'),
});

// … and 5 per hour per email address, whoever asks (stops someone flooding another person's inbox).
// Runs after validation, so req.body.email is already trimmed and lower-cased.
export const forgotPasswordEmailLimiter = rateLimit({
  ...common,
  store: sharedStore('forgotPasswordEmailLimiter'),
  windowMs: 60 * 60 * 1000,
  limit: 5,
  keyGenerator: (req) => `forgot:${req.body.email}`,
  handler: tooMany('PASSWORD_RESET_EMAIL_RATE_LIMITED', 'Too many reset codes were requested for this email. Please try again in an hour.'),
});

// Code checks: 20 wrong codes per 15 minutes per IP, on top of the 5 attempts each code allows
export const verifyResetCodeLimiter = rateLimit({
  ...common,
  store: sharedStore('verifyResetCodeLimiter'),
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skipSuccessfulRequests: true,
  handler: tooMany('PASSWORD_RESET_CODE_RATE_LIMITED', 'Too many incorrect codes from this network. Please wait 15 minutes and try again.'),
});

// Setting the new password: 10 tries per 15 minutes per IP
export const resetPasswordLimiter = rateLimit({
  ...common,
  store: sharedStore('resetPasswordLimiter'),
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  handler: tooMany('PASSWORD_RESET_RATE_LIMITED', 'Too many attempts to set a new password. Please wait 15 minutes and try again.'),
});

// ---- email verification (signed in, so limits are per account) ----
// Code checks: 20 wrong codes per 15 minutes per account, on top of the 5 attempts each code allows
export const verifyEmailLimiter = rateLimit({
  ...common,
  store: sharedStore('verifyEmailLimiter'),
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `verify-email:${req.user.id}`,
  handler: tooMany('EMAIL_VERIFICATION_CODE_RATE_LIMITED', 'Too many incorrect codes. Please wait 15 minutes and try again.'),
});

// New codes: 5 SENT codes per hour per account (stops inbox flooding), on top of the 60-second gap.
// Refused requests (still in the 60 s gap, already verified) are not counted, so a user who presses
// "Resend" too early does not use up the hour's allowance.
export const resendVerificationLimiter = rateLimit({
  ...common,
  store: sharedStore('resendVerificationLimiter'),
  windowMs: 60 * 60 * 1000,
  limit: 5,
  skipFailedRequests: true,
  keyGenerator: (req) => `resend-verification:${req.user.id}`,
  handler: tooMany('EMAIL_VERIFICATION_RESEND_RATE_LIMITED', 'Too many codes were requested. Please try again in an hour.'),
});

// Settings → change password: 10 wrong current passwords per 15 minutes per account
export const changePasswordLimiter = rateLimit({
  ...common,
  store: sharedStore('changePasswordLimiter'),
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `change-password:${req.user.id}`,
  handler: tooMany('PASSWORD_CHANGE_RATE_LIMITED', 'Too many incorrect current passwords. Please wait 15 minutes and try again.'),
});

// Settings → delete my account: 10 wrong passwords per 15 minutes per account
export const deleteAccountLimiter = rateLimit({
  ...common,
  store: sharedStore('deleteAccountLimiter'),
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `delete-account:${req.user.id}`,
  handler: tooMany('ACCOUNT_DELETE_RATE_LIMITED', 'Too many attempts to delete this account. Please wait 15 minutes and try again.'),
});

// Emailing a prescription: 3 sends of the same prescription per 15 minutes (a patient is not flooded),
// and 30 emails per hour per doctor
const emailPrescriptionOneLimiter = rateLimit({
  ...common,
  store: sharedStore('emailPrescriptionOneLimiter'),
  windowMs: 15 * 60 * 1000,
  limit: 3,
  skipFailedRequests: true,
  keyGenerator: (req) => `rx-email:${req.user.id}:${req.params.id}`,
  handler: tooMany('PRESCRIPTION_EMAIL_REPEAT_RATE_LIMITED', 'This prescription was just emailed. Please wait 15 minutes before sending it again.'),
});
const emailPrescriptionDoctorLimiter = rateLimit({
  ...common,
  store: sharedStore('emailPrescriptionDoctorLimiter'),
  windowMs: 60 * 60 * 1000,
  limit: 30,
  skipFailedRequests: true,
  keyGenerator: (req) => `rx-email-doctor:${req.user.id}`,
  handler: tooMany('PRESCRIPTION_EMAIL_RATE_LIMITED', 'Too many prescriptions emailed. Please wait an hour and try again.'),
});
export const emailPrescriptionLimiter = [emailPrescriptionDoctorLimiter, emailPrescriptionOneLimiter];

// Public prescription check (/verify/RX-XXXX-NN): 30 codes that match nothing per 15 minutes per IP,
// so nobody can try codes one after another to find other people's prescriptions
export const verifyPrescriptionLimiter = rateLimit({
  ...common,
  store: sharedStore('verifyPrescriptionLimiter'),
  windowMs: 15 * 60 * 1000,
  limit: 30,
  skipSuccessfulRequests: true,
  requestWasSuccessful: (req, res) => res.statusCode !== 404,
  handler: tooMany('PRESCRIPTION_VERIFY_RATE_LIMITED', 'Too many codes checked. Please wait 15 minutes and try again.'),
});
