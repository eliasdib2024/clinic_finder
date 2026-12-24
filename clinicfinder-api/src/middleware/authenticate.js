import { HttpError, unauthorized, forbidden } from '../errors/http-error.js';
import { config } from '../config/env.js';
import { verifyAccessToken, passwordVersion } from '../utils/jwt.js';
import * as usersRepository from '../repositories/users.repository.js';

// Requires "Authorization: Bearer <token>". On success: req.user = { id, role }.
// The account is re-checked on every request, so a suspended user is locked out immediately
// even though their token has not expired yet. The same check signs out every session
// once the password has been changed or reset (the token's `pwv` no longer matches).
export async function authenticate(req, res, next) {
  const [scheme, token] = (req.get('Authorization') ?? '').split(' ');
  if (scheme !== 'Bearer' || !token) return next(unauthorized('AUTH_TOKEN_MISSING', 'Please sign in to continue.'));

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch (err) {
    return next(err.name === 'TokenExpiredError'
      ? unauthorized('AUTH_TOKEN_EXPIRED', 'Your session has expired. Please sign in again.')
      : unauthorized('AUTH_TOKEN_INVALID', 'Invalid sign-in token. Please sign in again.'));
  }

  const account = await usersRepository.findAuthState(Number(payload.sub));
  if (!account) return next(unauthorized('AUTH_ACCOUNT_NOT_FOUND', 'This account no longer exists.'));
  if (payload.pwv !== passwordVersion(account.passwordHash)) {
    return next(unauthorized('AUTH_SESSION_REVOKED', 'Your password was changed. Please sign in again.'));
  }
  if (account.status !== 'active') return next(forbidden('AUTH_ACCOUNT_INACTIVE', `This account is not active. Contact ${config.supportEmail}.`));

  req.user = { id: account.id, role: account.role, emailVerified: account.emailVerified, remember: Boolean(payload.rem) };
  next();
}

// Use after authenticate on routes that need a confirmed address (e.g. booking an appointment).
// The frontend can recognise this 403 by its errors[0].field === 'emailVerified' and show the code screen.
export function requireVerifiedEmail(req, res, next) {
  if (req.user?.emailVerified) return next();
  const message = 'Please confirm your email address first. Enter the code we emailed you, or ask for a new one.';
  next(new HttpError(403, 'EMAIL_NOT_VERIFIED', message, [{ field: 'emailVerified', message }]));
}
