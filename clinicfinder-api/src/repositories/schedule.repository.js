// schedule.repository.js – working hours, breaks and blocked dates of doctors, and their booked times
import { prisma } from '../config/prisma.js';
import { ACTIVE_STATUSES } from '../utils/slots.js';
import { toDbDate, toDbTime, fromDbDate, fromDbTime } from '../utils/time.js';

// What to load with a doctor to know their week
export const SCHEDULE_INCLUDE = {
  workingHours: { include: { breaks: { orderBy: { start: 'asc' } } } },
  blockedDates: { orderBy: { date: 'asc' } },
};

/** Replaces the whole schedule of a doctor in one transaction */
export async function saveSchedule(doctorId, { schedule, slotLength, autoConfirm, blockedDates }) {
  await prisma.$transaction(async (tx) => {
    await tx.doctor.update({ where: { id: doctorId }, data: { slotLength, autoConfirm } });
    await tx.workingHours.deleteMany({ where: { doctorId } });            // breaks go with them (cascade)
    for (const [weekday, cfg] of Object.entries(schedule)) {
      await tx.workingHours.create({
        data: {
          doctorId, weekday, enabled: cfg.enabled, start: toDbTime(cfg.start), end: toDbTime(cfg.end),
          breaks: { create: (cfg.breaks ?? []).map((b) => ({ start: toDbTime(b.start), end: toDbTime(b.end) })) },
        },
      });
    }
    await tx.blockedDate.deleteMany({ where: { doctorId } });
    if (blockedDates.length) {
      await tx.blockedDate.createMany({ data: blockedDates.map((b) => ({ doctorId, date: toDbDate(b.date), note: b.note || null })) });
    }
  });
}

/** Active bookings (pending/confirmed) of these doctors between two dates: { doctorId: [{ id, date, time, duration }] } */
export async function busyByDoctor(doctorIds, fromIso, toIso) {
  const rows = await prisma.appointment.findMany({
    where: {
      doctorId: { in: doctorIds },
      date: { gte: toDbDate(fromIso), lte: toDbDate(toIso) },
      status: { name: { in: ACTIVE_STATUSES } },
    },
    select: { id: true, doctorId: true, date: true, time: true, duration: true },
  });
  const out = Object.fromEntries(doctorIds.map((id) => [id, []]));
  for (const r of rows) out[r.doctorId].push({ id: r.id, date: fromDbDate(r.date), time: fromDbTime(r.time), duration: r.duration });
  return out;
}

export { fromDbDate, fromDbTime };
