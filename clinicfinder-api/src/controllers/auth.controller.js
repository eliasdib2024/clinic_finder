// auth.controller.js – HTTP in, HTTP out. Input is already validated by the middleware.
import * as authService from '../services/auth.service.js';
import { sendSession, clearSessionCookie } from '../utils/auth-cookie.js';

export async function login(req, res) {
  const session = await authService.login(req.body);
  req.log.info({ userId: session.user.id, role: session.user.role }, 'signed in');
  sendSession(res, session);   // { user, csrfToken } + the HttpOnly sign-in cookie
}

export async function me(req, res) {
  res.json(await authService.me(req.user.id));
}

// Ends this device's session on the server: its token is refused from now on (401 AUTH_SESSION_ENDED)
export async function logout(req, res) {
  await authService.logout(req.user.id, req.user.sessionHash);
  clearSessionCookie(res);
  req.log.info({ userId: req.user.id }, 'signed out');
  res.status(204).end();
}
