// notifications.service.js – the bell menu
import { notFound } from '../errors/http-error.js';
import { prisma } from '../config/prisma.js';

const toDto = (n) => ({ id: n.id, title: n.title, body: n.body ?? '', vars: n.vars ?? {}, link: n.link, kind: n.kind, read: n.read, createdAt: n.createdAt });

/** The 40 most recent, and how many are unread */
export async function list(userId) {
  const [items, unread] = await prisma.$transaction([
    prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 40 }),
    prisma.notification.count({ where: { userId, read: false } }),
  ]);
  return { items: items.map(toDto), unread };
}

export async function markRead(userId, id) {
  const { count } = await prisma.notification.updateMany({ where: { id, userId }, data: { read: true } });
  if (!count) throw notFound('Notification');
}

export async function markAllRead(userId) {
  const { count } = await prisma.notification.updateMany({ where: { userId, read: false }, data: { read: true } });
  return { updated: count };
}
