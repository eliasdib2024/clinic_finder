// auth.service.js – signing in. Knows nothing about HTTP.
import { HttpError, unauthorized, notFound } from '../errors/http-error.js';
import { config } from '../config/env.js';
import * as usersRepository from '../repositories/users.repository.js';
import { verifyPassword, fakeVerify } from '../utils/password.js';
import { signAccessToken } from '../utils/jwt.js';
import { newSession } from '../utils/session.js';
import { toUserDto } from '../utils/serializers.js';
import * as profileReminder from './profile-reminder.service.js';

const WRONG = 'Incorrect email or password.';

export async function login({ email, password, remember }) {
  const user = await usersRepository.findByEmailWithPassword(email);

  // Same message (and same time) whether the email or the password is wrong
  const ok = user ? await verifyPassword(password, user.passwordHash) : await fakeVerify(password);
  if (!ok) throw unauthorized('LOGIN_INVALID_CREDENTIALS', WRONG);

  if (user.status === 'suspended') throw new HttpError(403, 'LOGIN_ACCOUNT_SUSPENDED', `This account is suspended. Please contact ${config.supportEmail}.`);
  if (user.status === 'deactivated') throw new HttpError(403, 'LOGIN_ACCOUNT_DEACTIVATED', `This account was deactivated. Contact ${config.supportEmail} to restore it.`);

  await profileReminder.sync(user.id, { create: true });   // "Complete your profile" if something is still missing
  return { session: await issueToken(user, { remember }), user: toUserDto(user) };
}

/**
 * Starts a new sign-in session for the account: { token, sid, remember }.
 * The account has one session: the previous one (another device, an older token) stops working.
 * The controller puts the token into the HttpOnly cookie (utils/auth-cookie.js sendSession), never in the body.
 */
export async function issueToken(user, { remember = false } = {}) {
  const { sid, hash } = newSession();
  await usersRepository.startSession(user.id, hash);
  return { token: signAccessToken(user, { remember, sid }), sid, remember };
}

// Builds the { session, user } answer right after an account is created
export const sessionFor = async (user) => ({ session: await issueToken(user, { remember: true }), user: toUserDto(user) });

/** POST /auth/logout – ends this device's session on the server; the token stops working at once. */
export const logout = (userId, sessionHash) => usersRepository.endSession(userId, sessionHash);

export async function me(userId) {
  const user = await usersRepository.findById(userId);
  if (!user) throw notFound('User');
  return toUserDto(user);
}
