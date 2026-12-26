import * as notifications from '../services/notifications.service.js';

export async function list(req, res) {
  // private, no-cache (the default): the bell asks every 20 s and usually gets 304 Not Modified
  res.json(await notifications.list(req.user.id));
}

export async function markRead(req, res) {
  await notifications.markRead(req.user.id, req.params.id);
  res.status(204).end();
}

export async function markAllRead(req, res) {
  res.json(await notifications.markAllRead(req.user.id));
}
