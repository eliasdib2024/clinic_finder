// session.js – the server-side sign-in session behind every access token.
//
// Each account has ONE session (users.user_session_id + users.user_session_last_seen_at):
//  • Signing in creates a new random session id (256 bits). The id goes inside the JWT as `sid`;
//    the database keeps only its HMAC, so someone who reads the table cannot rebuild a token.
//  • Every authenticated request must carry the current session id, so signing in on another
//    device, signing out, resetting the password, or an administrator suspending the account
//    ends the previous session at once, even though its JWT has not expired yet.
//  • After SESSION_IDLE_TIMEOUT_MINUTES (default one day) without any request from the user,
//    the session ends and the next request gets 401 AUTH_SESSION_IDLE.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { config } from '../config/env.js';

const key = createHmac('sha256', config.jwt.secret).update('session-id').digest();

export const sessionHash = (sid) => createHmac('sha256', key).update(String(sid)).digest('hex');

/** A new session: `sid` goes in the token, `hash` in the database. */
export function newSession() {
  const sid = randomBytes(32).toString('base64url');
  return { sid, hash: sessionHash(sid) };
}

export function sessionMatches(sid, storedHash) {
  if (!sid || !storedHash) return false;
  const a = Buffer.from(sessionHash(sid), 'hex');
  const b = Buffer.from(storedHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

// lastSeenAt is written at most once a minute per account, not on every request
export const TOUCH_EVERY_MS = 60_000;

export const isIdle = (lastSeenAt, now = Date.now()) =>
  !lastSeenAt || now - new Date(lastSeenAt).getTime() > config.session.idleTimeoutMs;
