// auth-cookie.js – the sign-in token travels ONLY in a hardened cookie, never in a JSON body or in
// JavaScript-readable storage, so a script injected into the page (XSS) cannot read or steal it.
//
//   Set-Cookie: __Host-cf_session=<JWT>; HttpOnly; Secure; SameSite=Strict; Path=/[; Max-Age=…]
//
//   HttpOnly         JavaScript (document.cookie) cannot read it.
//   Secure           sent over HTTPS only (browsers also allow http://localhost for development).
//   SameSite=Strict  never sent with a request started by another site: links, forms, images or
//                    scripts on other sites cannot use the user's session (first CSRF defence).
//   __Host- prefix   the browser refuses the cookie unless it is Secure, without Domain, on Path=/,
//                    so a sub-domain cannot plant or overwrite it.
//   Max-Age          only with "keep me signed in" (the token's own lifetime); otherwise it is a
//                    browser-session cookie, removed when the browser is closed.
//
// CSRF token: derived from the session id (HMAC), sent to the website in the X-CSRF-Token response
// header and required back in the X-CSRF-Token request header on every POST/PUT/PATCH/DELETE
// (second CSRF defence – another site can neither read nor guess it). See middleware/csrf.js.
import { createHmac, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';

export const COOKIE_NAME = config.cookie.name;
export const CSRF_HEADER = 'X-CSRF-Token';

const baseOptions = () => ({ httpOnly: true, secure: config.cookie.secure, sameSite: 'strict', path: '/' });

export function setSessionCookie(res, token, { remember = false } = {}) {
  const options = baseOptions();
  if (remember) {
    const { exp } = jwt.decode(token);
    options.maxAge = Math.max(0, exp * 1000 - Date.now());
  }
  res.cookie(COOKIE_NAME, token, options);
}

export const clearSessionCookie = (res) => res.clearCookie(COOKIE_NAME, baseOptions());

/** The sign-in token from the request's Cookie header, or null. */
export function readSessionCookie(req) {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === COOKIE_NAME) {
      try { return decodeURIComponent(part.slice(i + 1).trim()) || null; } catch { return null; }
    }
  }
  return null;
}

// ---- CSRF token bound to the session (changes with every sign-in) ----
const csrfKey = createHmac('sha256', config.jwt.secret).update('csrf-token').digest();
export const csrfTokenFor = (sid) => createHmac('sha256', csrfKey).update(String(sid)).digest('base64url');

export function csrfMatches(sid, sent) {
  if (!sid || typeof sent !== 'string' || !sent) return false;
  const a = Buffer.from(csrfTokenFor(sid));
  const b = Buffer.from(sent);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Answers a sign-in / sign-up / password change: the token goes into the cookie, the body gets
 * everything else plus the CSRF token. `session` is { token, sid, remember } from auth.service.
 */
export function sendSession(res, { session, ...body }, status = 200) {
  setSessionCookie(res, session.token, { remember: session.remember });
  const csrfToken = csrfTokenFor(session.sid);
  res.set(CSRF_HEADER, csrfToken);
  return res.status(status).json({ ...body, csrfToken });
}
