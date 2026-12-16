// appointments.repository.js – visits, their status history, and the lookups they need
import { prisma } from '../config/prisma.js';

// Everything an appointment card needs about both sides
export const APPOINTMENT_INCLUDE = {
  status: true,
  prescription: { select: { id: true } },
  history: { include: { status: true }, orderBy: { changedAt: 'asc' } },
  doctor: {
    include: {
      user: { select: { id: true, fullName: true, phone: true } },
      specialty: true,
      city: true,
      clinic: { include: { city: true } },
    },
  },
  patient: {
    include: {
      user: { select: { id: true, fullName: true, phone: true, email: true, gender: true } },
      bloodType: true,
      insurance: true,
      allergies: true,
    },
  },
};

let statusIds = null;
/** id of an appointment status by name ('pending' … 'no_show'), read once from appointment_statuses */
export async function statusId(name) {
  if (!statusIds) {
    const rows = await prisma.appointmentStatus.findMany();
    statusIds = Object.fromEntries(rows.map((s) => [s.name, s.id]));
  }
  const sid = statusIds[name];
  if (!sid) throw new Error(`Appointment status "${name}" is missing – run npm run db:seed`);
  return sid;
}

export const findById = (id) => prisma.appointment.findUnique({ where: { id }, include: APPOINTMENT_INCLUDE });

export const findMany = (where, orderBy) => prisma.appointment.findMany({ where, include: APPOINTMENT_INCLUDE, orderBy });

export const patientOfUser = (userId) => prisma.patient.findUnique({ where: { userId }, include: { user: true } });
export const doctorOfUser = (userId) => prisma.doctor.findUnique({ where: { userId }, include: { user: true } });

/**
 * Runs fn(tx) in a transaction holding an advisory lock per doctor and per patient,
 * so two people can never take the same slot (or one patient two visits at once).
 */
export function withBookingLock(doctorId, patientId, fn) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(1, ${doctorId}::int)`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(2, ${patientId}::int)`;
    return fn(tx);
  });
}
