// csrf.js – defences for requests that change something (POST, PUT, PATCH, DELETE).
//
// 1. SameSite=Strict sign-in cookie (utils/auth-cookie.js): other sites' pages never send it.
// 2. Origin check (this file): a browser always says which page started a POST/PUT/PATCH/DELETE
//    (Origin, or Referer). If it is not one of CORS_ORIGIN (the website) or the API's own address
//    (Swagger UI), the request is refused with 403 – including public ones like sign-in and sign-up,
//    so another site cannot sign a visitor into an attacker's account ("login CSRF").
// 3. JSON only (this file): a body must be application/json. HTML forms on other sites can only send
//    form or text bodies, and a cross-site JSON request needs a CORS preflight, which CORS refuses.
// 4. Session-bound CSRF token (middleware/authenticate.js): signed-in changes must carry X-CSRF-Token.
import { HttpError } from '../errors/http-error.js';
import { config } from '../config/env.js';

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
export const isUnsafe = (method) => UNSAFE.has(method);

function originOf(req) {
  const origin = req.get('Origin');
  if (origin && origin !== 'null') return origin;
  if (origin === 'null') return 'null';   // sandboxed iframe, file:// page, some redirects: never trusted
  const referer = req.get('Referer');
  if (!referer) return null;
  try { return new URL(referer).origin; } catch { return 'null'; }
}

export function csrfProtection(req, res, next) {
  if (!isUnsafe(req.method)) return next();

  const origin = originOf(req);
  // No Origin and no Referer: not sent by a browser page (curl, server-to-server, tests) – such a
  // client has no victim's cookie to abuse, and signed-in requests still need the CSRF token.
  if (origin !== null) {
    const self = `${req.protocol}://${req.get('host')}`;
    if (origin !== self && !config.corsOrigins.includes(origin)) {
      req.log?.warn({ origin, path: req.originalUrl }, 'cross-site request refused');
      return next(new HttpError(403, 'CSRF_ORIGIN_REJECTED', 'This request was not sent from the ClinicFinder website, so it was refused.'));
    }
  }

  const hasBody = Number(req.get('Content-Length') ?? 0) > 0 || req.get('Transfer-Encoding') !== undefined;
  if (hasBody && !req.is('application/json')) {
    return next(new HttpError(415, 'REQUEST_UNSUPPORTED_MEDIA_TYPE', 'Send the request body as JSON.'));
  }
  next();
}
