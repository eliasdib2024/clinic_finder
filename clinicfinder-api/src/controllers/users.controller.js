import { sendSession, clearSessionCookie } from '../utils/auth-cookie.js';
import * as usersService from '../services/users.service.js';

export async function list(req, res) {
  const { page, pageSize, ...filters } = req.validatedQuery;
  res.json(await usersService.list(filters, { page, pageSize }));
}

export async function getOne(req, res) {
  res.json(await usersService.getById(req.params.id));
}

export async function getMe(req, res) {
  res.json(await usersService.getById(req.user.id));
}

export async function updateMe(req, res) {
  res.json(await usersService.updateMe(req.user.id, req.body));
}

// Returns { message, csrfToken } and a new sign-in cookie: the old session stops working
export async function changePassword(req, res) {
  sendSession(res, await usersService.changePassword(req.user.id, req.body, { remember: req.user.remember }));
}

export async function updateStatus(req, res) {
  const user = await usersService.updateStatus(req.user.id, req.params.id, req.body);
  req.log.info({ targetUserId: user.id, status: user.status }, 'account status changed');
  res.json(user);
}

export async function remove(req, res) {
  await usersService.remove(req.user.id, req.params.id);
  res.sendStatus(204);
}

export async function deleteMe(req, res) {
  await usersService.deleteMe(req.user.id, req.body);
  clearSessionCookie(res);   // the account is gone: remove its sign-in cookie from the browser
  res.sendStatus(204);
}

