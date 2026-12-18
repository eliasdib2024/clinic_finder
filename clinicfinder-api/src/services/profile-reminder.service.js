// profile-reminder.service.js – the "Complete your profile" notification.
//
// sync(userId, { create }):
//   • profile still incomplete and no unread reminder → adds one (only when create is true: sign-in, end of sign-up);
//   • profile complete → marks the reminders read, so the bell stops asking.
import { prisma } from '../config/prisma.js';
import * as usersRepository from '../repositories/users.repository.js';
import { toUserDto } from '../utils/serializers.js';
import { profileCompletionOf } from '../utils/profile-completion.js';
import { logger } from '../loggers/logger.js';

export const REMINDER_TITLE = 'Complete your profile';

export async function sync(userId, { create = false } = {}) {
  try {
    const user = await usersRepository.findById(userId);
    if (!user || user.status !== 'active') return;
    const dto = toUserDto(user);
    if (dto.role === 'patient' && dto.patient?.onboarding !== 'done') return;   // the sign-up step itself comes first
    const completion = profileCompletionOf(dto);
    if (!completion) return;

    const unread = { userId, title: REMINDER_TITLE, read: false };
    if (completion.complete) {
      await prisma.notification.updateMany({ where: unread, data: { read: true } });
      return;
    }
    if (!create || (await prisma.notification.count({ where: unread }))) return;
    await prisma.notification.create({
      data: {
        userId, title: REMINDER_TITLE, kind: 'warning',
        body: completion.missing.length === 1
          ? 'One detail is still missing from your profile. Add it so patients and doctors have what they need.'
          : '{0} details are still missing from your profile. Add them so patients and doctors have what they need.',
        vars: { 0: completion.missing.length },
        link: completion.missing[0].link,
      },
    });
  } catch (err) {
    logger.warn({ err, userId }, 'profile reminder not updated');   // never blocks the request it rides on
  }
}
