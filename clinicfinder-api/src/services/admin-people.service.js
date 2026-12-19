// admin-people.service.js – what an administrator sees about one patient
import { notFound } from '../errors/http-error.js';
import { prisma } from '../config/prisma.js';
import * as usersRepository from '../repositories/users.repository.js';
import { toUserDto } from '../utils/serializers.js';
import { fromDbDate, fromDbTime, todayISO } from '../utils/time.js';

const fromDbStatus = (s) => (s === 'no_show' ? 'no-show' : s);

/**
 * GET /admin/patients/:id (user id) – the patient's account and health profile (as in GET /users/:id),
 * plus their visits and prescriptions: counts by status, and the latest 50 of each.
 */
export async function patientProfile(userId) {
  const user = await usersRepository.findById(userId);
  if (!user || user.role !== 'patient' || !user.patient) throw notFound('Patient');
  const patientId = user.patient.id;

  const [appointments, prescriptions, byStatus, prescriptionCount] = await Promise.all([
    prisma.appointment.findMany({
      where: { patientId }, orderBy: [{ date: 'desc' }, { time: 'desc' }], take: 50,
      include: { status: true, doctor: { include: { user: { select: { id: true, fullName: true } }, specialty: true } } },
    }),
    prisma.prescription.findMany({
      where: { patientId }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 50,
      include: { doctor: { include: { user: { select: { fullName: true } } } }, _count: { select: { items: true } } },
    }),
    prisma.appointment.groupBy({ by: ['statusId'], where: { patientId }, _count: { _all: true } }),
    prisma.prescription.count({ where: { patientId } }),
  ]);
  const statuses = await prisma.appointmentStatus.findMany();
  const counts = Object.fromEntries(statuses.map((s) => [fromDbStatus(s.name), byStatus.find((b) => b.statusId === s.id)?._count._all ?? 0]));
  const today = todayISO();
  const upcoming = await prisma.appointment.count({
    where: { patientId, date: { gte: new Date(`${today}T00:00:00Z`) }, status: { name: { in: ['pending', 'confirmed'] } } },
  });
  const lateCancellations = await prisma.appointment.count({ where: { patientId, lateCancellation: true } });

  return {
    user: toUserDto(user),
    stats: {
      appointments: Object.values(counts).reduce((a, b) => a + b, 0),
      upcoming, byStatus: counts, lateCancellations, prescriptions: prescriptionCount,
      doctors: new Set(appointments.map((a) => a.doctorId)).size,
    },
    appointments: appointments.map((a) => ({
      id: a.id, date: fromDbDate(a.date), time: fromDbTime(a.time), type: a.type === 'video' ? 'video' : 'in-person',
      status: fromDbStatus(a.status.name), statusNote: a.statusNote ?? '', lateCancellation: a.lateCancellation,
      doctor: { id: a.doctor.id, userId: a.doctor.user.id, name: a.doctor.user.fullName, specialty: a.doctor.specialty?.name ?? null },
    })),
    prescriptions: prescriptions.map((p) => ({
      id: p.id, code: p.code, date: fromDbDate(p.date), diagnosis: p.diagnosis, medications: p._count.items, doctor: p.doctor.user.fullName,
    })),
  };
}
