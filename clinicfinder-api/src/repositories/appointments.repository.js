// appointments.repository.js – visits, their status history, and the lookups they need
import { prisma } from '../config/prisma.js';
import { Prisma } from '../generated/prisma/client.ts';

const { sql, join, empty, raw } = Prisma;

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

// ---- GET /appointments: one page, searched, filtered and sorted in the database ----
// Raw SQL because "upcoming" depends on when a visit ENDS (date + time + duration), which Prisma's filters cannot
// express. Every value is a bound parameter; the only SQL text that varies comes from the fixed fragments below.

const FROM = sql`
  FROM appointments a
  JOIN appointment_statuses s ON s.status_id = a.status_id
  JOIN patients p ON p.patient_id = a.patient_id
  JOIN users pu ON pu.user_id = p.user_id
  JOIN doctors d ON d.doctor_id = a.doctor_id
  JOIN users du ON du.user_id = d.user_id`;

const ACTIVE = sql`s.status_name IN ('pending', 'confirmed')`;
const CANCELLED = sql`s.status_name IN ('cancelled', 'declined')`;
// Still to come, with 12 hours of grace after the visit ends (cutoff = Lebanon wall-clock time 12 hours ago)
const upcoming = (cutoff) => sql`(${ACTIVE} AND (a.appointment_date + a.appointment_time + a.appointment_duration * interval '1 minute') > ${cutoff}::timestamp)`;
const SCOPES = {
  all: () => null,
  upcoming: (cutoff) => upcoming(cutoff),
  past: (cutoff) => sql`(NOT ${upcoming(cutoff)} AND NOT ${CANCELLED})`,
  cancelled: () => CANCELLED,
};
const DIR = { asc: raw('ASC'), desc: raw('DESC') };
const ORDERS = {
  date: (dir) => sql`a.appointment_date ${dir}, a.appointment_time ${dir}, a.appointment_id ${dir}`,
  createdAt: (dir) => sql`a.created_at ${dir}, a.appointment_id ${dir}`,
  status: (dir) => sql`s.status_name ${dir}, a.appointment_date DESC, a.appointment_time DESC, a.appointment_id DESC`,
  // Coming visits first (soonest first), then past ones (latest first)
  upcomingFirst: (dir, today) => sql`(a.appointment_date >= ${today}::date) DESC,
    CASE WHEN a.appointment_date >= ${today}::date THEN a.appointment_date + a.appointment_time END ASC,
    CASE WHEN a.appointment_date < ${today}::date THEN a.appointment_date + a.appointment_time END DESC,
    a.appointment_id ASC`,
};

const whereOf = (conditions) => (conditions.length ? sql`WHERE ${join(conditions, ' AND ')}` : empty);

/**
 * base:  { patientId, doctorId (the caller's own side), filterDoctorId, filterPatientUserId, date, dateFrom, dateTo,
 *          type ('in_person'|'video'), search (an ILIKE pattern) }
 * scope: upcoming | past | cancelled | all · statuses: database names ('no_show'…)
 * sort:  { sortBy, order, today, cutoff } · paging: { page, pageSize }
 * Returns { items (with APPOINTMENT_INCLUDE, in order), total, counts } – counts cover `base` only (every scope and
 * status), so a page can show how many visits each tab holds.
 */
export async function listPage({ base, scope, statuses }, { sortBy, order, today, cutoff }, { page, pageSize }) {
  const b = [];
  if (base.patientId) b.push(sql`a.patient_id = ${base.patientId}`);
  if (base.doctorId) b.push(sql`a.doctor_id = ${base.doctorId}`);
  if (base.filterDoctorId) b.push(sql`a.doctor_id = ${base.filterDoctorId}`);
  if (base.filterPatientUserId) b.push(sql`p.user_id = ${base.filterPatientUserId}`);
  if (base.date) b.push(sql`a.appointment_date = ${base.date}::date`);
  if (base.dateFrom) b.push(sql`a.appointment_date >= ${base.dateFrom}::date`);
  if (base.dateTo) b.push(sql`a.appointment_date <= ${base.dateTo}::date`);
  if (base.type) b.push(sql`a.appointment_type = ${base.type}::appointment_type`);
  if (base.search) {
    b.push(sql`(pu.user_full_name ILIKE ${base.search} OR du.user_full_name ILIKE ${base.search} OR a.appointment_reason ILIKE ${base.search})`);
  }
  const all = [...b];
  const scoped = SCOPES[scope](cutoff);
  if (scoped) all.push(scoped);
  if (statuses?.length) all.push(sql`s.status_name IN (${join(statuses)})`);

  const up = upcoming(cutoff);
  const [idRows, [{ total }], [counts]] = await Promise.all([
    prisma.$queryRaw`SELECT a.appointment_id AS id ${FROM} ${whereOf(all)}
      ORDER BY ${ORDERS[sortBy](DIR[order], today)} LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
    prisma.$queryRaw`SELECT COUNT(*)::int AS total ${FROM} ${whereOf(all)}`,
    prisma.$queryRaw`SELECT COUNT(*)::int AS "all",
        COUNT(*) FILTER (WHERE s.status_name = 'pending')::int AS "pending",
        COUNT(*) FILTER (WHERE s.status_name = 'confirmed')::int AS "confirmed",
        COUNT(*) FILTER (WHERE s.status_name = 'completed')::int AS "completed",
        COUNT(*) FILTER (WHERE s.status_name = 'cancelled')::int AS "cancelled",
        COUNT(*) FILTER (WHERE s.status_name = 'declined')::int AS "declined",
        COUNT(*) FILTER (WHERE s.status_name = 'no_show')::int AS "noShow",
        COUNT(*) FILTER (WHERE ${up})::int AS "upcoming",
        COUNT(*) FILTER (WHERE NOT ${up} AND NOT ${CANCELLED})::int AS "past",
        COUNT(*) FILTER (WHERE ${CANCELLED})::int AS "cancelledOrDeclined",
        COUNT(DISTINCT a.doctor_id) FILTER (WHERE s.status_name = 'completed')::int AS "doctorsSeen"
      ${FROM} ${whereOf(b)}`,
  ]);
  const ids = idRows.map((r) => r.id);
  const rows = ids.length ? await prisma.appointment.findMany({ where: { id: { in: ids } }, include: APPOINTMENT_INCLUDE }) : [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  return { items: ids.map((i) => byId.get(i)).filter(Boolean), total, counts };
}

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
