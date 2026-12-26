import { HttpError, unauthorized, forbidden } from '../errors/http-error.js';
import { config } from '../config/env.js';
import { verifyAccessToken, passwordVersion } from '../utils/jwt.js';
import { sessionMatches, isIdle, TOUCH_EVERY_MS } from '../utils/session.js';
import { logger } from '../loggers/logger.js';
import * as usersRepository from '../repositories/users.repository.js';
import { readSessionCookie, clearSessionCookie, csrfMatches, csrfTokenFor, CSRF_HEADER } from '../utils/auth-cookie.js';
import { isUnsafe } from './csrf.js';

// Requires the HttpOnly sign-in cookie (utils/auth-cookie.js). On success: req.user = { id, role, … }.
// There is no "Authorization: Bearer" alternative: a token that JavaScript could hold is a token XSS could steal.
// The account is re-checked on every request, so a suspended user is locked out immediately
// even though their token has not expired yet. The same check signs out every session
// once the password has been changed or reset (the token's `pwv` no longer matches).
//
// Server-side session (utils/session.js): the token's `sid` must be the account's current session,
// and that session must have been used within SESSION_IDLE_TIMEOUT_MINUTES (default one day).
// Each request counts as activity, except those marked "X-Activity: background" (the website's
// automatic notification check), so an open but unused tab is still signed out after a day.
//
// CSRF: POST/PUT/PATCH/DELETE must also send X-CSRF-Token, the value this middleware puts in the
// X-CSRF-Token header of every signed-in answer (bound to the session: another site cannot know it).
// When the session cannot be used any more, the cookie is removed from the browser too.
export async function authenticate(req, res, next) {
  const token = readSessionCookie(req);
  if (!token) return next(unauthorized('AUTH_TOKEN_MISSING', 'Please sign in to continue.'));
  const fail = (err) => { clearSessionCookie(res); next(err); };

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch (err) {
    return fail(err.name === 'TokenExpiredError'
      ? unauthorized('AUTH_TOKEN_EXPIRED', 'Your session has expired. Please sign in again.')
      : unauthorized('AUTH_TOKEN_INVALID', 'Invalid sign-in token. Please sign in again.'));
  }

  const account = await usersRepository.findAuthState(Number(payload.sub));
  if (!account) return fail(unauthorized('AUTH_ACCOUNT_NOT_FOUND', 'This account no longer exists.'));
  if (payload.pwv !== passwordVersion(account.passwordHash)) {
    return fail(unauthorized('AUTH_SESSION_REVOKED', 'Your password was changed. Please sign in again.'));
  }
  if (account.status !== 'active') return fail(forbidden('AUTH_ACCOUNT_INACTIVE', `This account is not active. Contact ${config.supportEmail}.`));

  if (!account.sessionId) {
    return fail(unauthorized('AUTH_SESSION_ENDED', 'You have been signed out. Please sign in again.'));
  }
  if (!sessionMatches(payload.sid, account.sessionId)) {
    return fail(unauthorized('AUTH_SESSION_REPLACED', 'Your account was signed in on another device, so you were signed out here. Please sign in again.'));
  }
  const hash = account.sessionId;
  if (isIdle(account.sessionLastSeenAt)) {
    await usersRepository.endSession(account.id, hash);
    return fail(unauthorized('AUTH_SESSION_IDLE', 'You were signed out after a day without activity. Please sign in again.'));
  }
  if (isUnsafe(req.method) && !csrfMatches(payload.sid, req.get(CSRF_HEADER))) {
    req.log?.warn({ userId: account.id, path: req.originalUrl }, 'request without a valid CSRF token refused');
    return next(forbidden('CSRF_TOKEN_INVALID', 'Your session could not be verified. Reload the page and try again.'));
  }
  const background = req.get('X-Activity') === 'background';
  if (!background && Date.now() - account.sessionLastSeenAt.getTime() > TOUCH_EVERY_MS) {
    usersRepository.touchSession(account.id, hash).catch((err) => logger.warn({ err, userId: account.id }, 'could not record session activity'));
  }

  res.set(CSRF_HEADER, csrfTokenFor(payload.sid));   // the website keeps it in memory and sends it back

  req.user = {
    id: account.id, role: account.role, emailVerified: account.emailVerified, remember: Boolean(payload.rem), sessionHash: hash,
  };
  next();
}

// Use after authenticate on routes that need a confirmed address (e.g. booking an appointment).
// The frontend can recognise this 403 by its errors[0].field === 'emailVerified' and show the code screen.
export function requireVerifiedEmail(req, res, next) {
  if (req.user?.emailVerified) return next();
  const message = 'Please confirm your email address first. Enter the code we emailed you, or ask for a new one.';
  next(new HttpError(403, 'EMAIL_NOT_VERIFIED', message, [{ field: 'emailVerified', message }]));
}
