// users.repository.js – the only place that reads/writes the users table
import { prisma } from '../config/prisma.js';
import { Prisma } from '../generated/prisma/client.ts';
import { like, skipTake, orderByOf, ilikePattern } from '../utils/pagination.js';
import { USER_PROFILE_INCLUDE } from './includes.js';
import { recomputeDoctorRating, removeReviewNotifications, REVIEW_FOR_NOTIFICATION } from './reviews.repository.js';

// Small query used on every authenticated request (passwordHash: to sign out sessions after a password change;
// sessionId / sessionLastSeenAt: the account's current sign-in session)
export const findAuthState = (id) =>
  prisma.user.findUnique({
    where: { id },
    select: { id: true, role: true, status: true, passwordHash: true, emailVerified: true, sessionId: true, sessionLastSeenAt: true },
  });

// ---- sign-in session (one per account: a new sign-in replaces the previous one) ----

export const startSession = (id, sessionHash) =>
  prisma.user.update({ where: { id }, data: { sessionId: sessionHash, sessionLastSeenAt: new Date() }, select: { id: true } });

// Only touches the row if that session is still the current one (a sign-in elsewhere may have replaced it)
export const touchSession = (id, sessionHash) =>
  prisma.user.updateMany({ where: { id, sessionId: sessionHash }, data: { sessionLastSeenAt: new Date() } });

/** Ends the given session, or whatever session the account has when no hash is given. */
export async function endSession(id, sessionHash) {
  const { count } = await prisma.user.updateMany({
    where: { id, ...(sessionHash && { sessionId: sessionHash }) },
    data: { sessionId: null, sessionLastSeenAt: null },
  });
  return count === 1;
}

// ---- email verification (only the email-verification service uses these) ----

const VERIFY_SELECT = {
  id: true, email: true, fullName: true, status: true, language: true,
  emailVerified: true, emailVerificationCode: true, emailVerificationExpiry: true, emailVerificationAttempts: true,
};

export const findForEmailVerification = (id) =>
  prisma.user.findUnique({ where: { id }, select: VERIFY_SELECT });

// A new code replaces any previous one (only the latest code works) and resets the attempt counter
export const saveVerificationCode = (id, codeHash, expiry) =>
  prisma.user.update({
    where: { id },
    data: { emailVerificationCode: codeHash, emailVerificationExpiry: expiry, emailVerificationAttempts: 0 },
  });

// Counts one attempt atomically and returns the new total
export async function countVerificationAttempt(id) {
  const { emailVerificationAttempts } = await prisma.user.update({
    where: { id },
    data: { emailVerificationAttempts: { increment: 1 } },
    select: { emailVerificationAttempts: true },
  });
  return emailVerificationAttempts;
}

// Marks the address verified and clears the code in ONE conditional update: it only succeeds
// while that exact code is still the current one (a code can never be used twice).
export async function completeEmailVerification(id, expectedCodeHash) {
  const { count } = await prisma.user.updateMany({
    where: { id, emailVerificationCode: expectedCodeHash },
    data: {
      emailVerified: true, emailVerifiedAt: new Date(),
      emailVerificationCode: null, emailVerificationExpiry: null, emailVerificationAttempts: 0,
    },
  });
  return count === 1;
}

// ---- password reset (only the password-reset service uses these) ----

const RESET_SELECT = {
  id: true, role: true, email: true, fullName: true, status: true, language: true, passwordHash: true, emailVerified: true,
  resetCode: true, resetCodeExpiry: true, resetCodeAttempts: true, resetCodeVerified: true,
};

export const findForPasswordResetByEmail = (email) =>
  prisma.user.findUnique({ where: { email }, select: RESET_SELECT });

export const findForPasswordResetById = (id) =>
  prisma.user.findUnique({ where: { id }, select: RESET_SELECT });

// A new code replaces any previous one (only the latest code works) and resets the attempt counter
export const saveResetCode = (id, codeHash, expiry) =>
  prisma.user.update({
    where: { id },
    data: { resetCode: codeHash, resetCodeExpiry: expiry, resetCodeAttempts: 0, resetCodeVerified: false },
  });

// Counts one attempt atomically (two requests at the same time both count) and returns the new total
export async function countResetAttempt(id) {
  const { resetCodeAttempts } = await prisma.user.update({
    where: { id },
    data: { resetCodeAttempts: { increment: 1 } },
    select: { resetCodeAttempts: true },
  });
  return resetCodeAttempts;
}

export const markResetCodeVerified = (id) =>
  prisma.user.update({ where: { id }, data: { resetCodeVerified: true } });

// Sets the new password and clears the code in ONE conditional update: it only succeeds if the code
// is still the verified one, so the same reset can never be used twice (even by two requests at once).
// The code was read from the user's inbox, which proves they own the address: an unverified email
// becomes verified here too (verifiedAt: the time to record when it was not verified yet, else null).
export async function completePasswordReset(id, expectedCodeHash, passwordHash, verifiedAt = null) {
  const { count } = await prisma.user.updateMany({
    where: { id, resetCode: expectedCodeHash, resetCodeVerified: true },
    data: {
      passwordHash,
      resetCode: null, resetCodeExpiry: null, resetCodeAttempts: 0, resetCodeVerified: false,
      sessionId: null, sessionLastSeenAt: null,   // signed out everywhere
      ...(verifiedAt && {
        emailVerified: true, emailVerifiedAt: verifiedAt,
        emailVerificationCode: null, emailVerificationExpiry: null, emailVerificationAttempts: 0,
      }),
    },
  });
  return count === 1;
}

// Settings → change password. Conditional on the OLD hash, so two changes sent at the same time
// cannot both succeed. Any pending "forgot password" code stops working too.
export async function changePassword(id, expectedOldHash, passwordHash) {
  const { count } = await prisma.user.updateMany({
    where: { id, passwordHash: expectedOldHash },
    data: { passwordHash, resetCode: null, resetCodeExpiry: null, resetCodeAttempts: 0, resetCodeVerified: false },
  });
  return count === 1;
}

// Includes passwordHash – only the auth service uses this
export const findByEmailWithPassword = (email) =>
  prisma.user.findUnique({ where: { email }, include: USER_PROFILE_INCLUDE });

export const existsByEmail = async (email) =>
  (await prisma.user.count({ where: { email } })) > 0;

export const findById = (id) =>
  prisma.user.findUnique({ where: { id }, include: USER_PROFILE_INCLUDE });

// Phone numbers are stored as +961XXXXXXXX: "03 123 456" is also looked up as its digits without the leading 0
const phoneDigits = (search) => search.replace(/\D/g, '').replace(/^(961|0)/, '');

function whereFrom({ role, status, search }) {
  const digits = search ? phoneDigits(search) : '';
  return {
    ...(role?.length && { role: { in: role } }),
    ...(status && { status }),
    ...(search && {
      OR: [
        { fullName: like(search) },
        { email: like(search) },
        { phone: like(search) },
        ...(digits.length >= 3 ? [{ phone: like(digits) }] : []),
      ],
    }),
  };
}

const USER_SORTS = {
  createdAt: (o) => ({ createdAt: o }),
  name: (o) => ({ fullName: o }),
  email: (o) => ({ email: o }),
};

// The same filters as whereFrom(), as parameterized SQL (every value is a bound parameter)
function sqlWhereFrom({ role, status, search }) {
  const and = [];
  if (role?.length) and.push(Prisma.sql`user_role::text IN (${Prisma.join(role)})`);
  if (status) and.push(Prisma.sql`user_status::text = ${status}`);
  if (search) {
    const digits = phoneDigits(search);
    const or = [
      Prisma.sql`user_full_name ILIKE ${ilikePattern(search)}`,
      Prisma.sql`user_email ILIKE ${ilikePattern(search)}`,
      Prisma.sql`user_phone ILIKE ${ilikePattern(search)}`,
      ...(digits.length >= 3 ? [Prisma.sql`user_phone ILIKE ${ilikePattern(digits)}`] : []),
    ];
    and.push(Prisma.sql`(${Prisma.join(or, ' OR ')})`);
  }
  return and.length ? Prisma.sql`WHERE ${Prisma.join(and, ' AND ')}` : Prisma.empty;
}

// Sorting by name: doctors are stored as "Dr. Karim Nassar", so the title is ignored ("Karim" sorts under K,
// not every doctor under D), and capital letters do not matter. Done by the database, one page at a time.
// (backslashes are doubled: the template's text reaches PostgreSQL as  '^\s*(dr\.?|د\.?)\s+')
const NAME_KEY = Prisma.sql`lower(regexp_replace(user_full_name, '^\\s*(dr\\.?|د\\.?)\\s+', '', 'i'))`;

async function listByName(filters, order, { page, pageSize }) {
  const dir = order === 'desc' ? Prisma.raw('DESC') : Prisma.raw('ASC');
  const rows = await prisma.$queryRaw`
    SELECT user_id AS id FROM users ${sqlWhereFrom(filters)}
    ORDER BY ${NAME_KEY} ${dir}, user_id ASC
    LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;
  const ids = rows.map((r) => r.id);
  const [found, total] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: ids } }, include: USER_PROFILE_INCLUDE }),
    prisma.user.count({ where: whereFrom(filters) }),
  ]);
  const byId = new Map(found.map((u) => [u.id, u]));
  return { items: ids.map((id) => byId.get(id)).filter(Boolean), total };
}

export async function list({ sortBy = 'createdAt', order = 'desc', ...filters }, { page, pageSize }) {
  if (sortBy === 'name') return listByName(filters, order, { page, pageSize });
  const where = whereFrom(filters);
  const [items, total] = await Promise.all([
    prisma.user.findMany({
      where, include: USER_PROFILE_INCLUDE, orderBy: orderByOf(USER_SORTS, sortBy, order), ...skipTake({ page, pageSize }),
    }),
    prisma.user.count({ where }),
  ]);
  return { items, total };
}

// Saves the change, then reads the full profile (see the note in config/prisma.js)
export async function update(id, data) {
  await prisma.user.update({ where: { id }, data, select: { id: true } });
  return prisma.user.findUnique({ where: { id }, include: USER_PROFILE_INCLUDE });
}

export const remove = (id) => prisma.user.delete({ where: { id } });

/**
 * Deletes an account and everything that belongs to it, in one transaction:
 * its prescriptions and appointments (as patient or as doctor, with their items and history),
 * then the user row – which removes the patient / doctor profile, allergies, working hours,
 * days off, languages, insurances, education and notifications (ON DELETE CASCADE).
 * Returns how many appointments and prescriptions were removed.
 */
export function eraseAccount(id) {
  return prisma.$transaction(async (tx) => {
    // one after the other: a transaction has ONE connection, which runs one query at a time
    const patient = await tx.patient.findUnique({ where: { userId: id }, select: { id: true } });
    const doctor = await tx.doctor.findUnique({ where: { userId: id }, select: { id: true } });
    const mine = { OR: [...(patient ? [{ patientId: patient.id }] : []), ...(doctor ? [{ doctorId: doctor.id }] : [])] };
    let prescriptions = 0;
    let appointments = 0;
    if (mine.OR.length) {
      ({ count: prescriptions } = await tx.prescription.deleteMany({ where: mine }));
      ({ count: appointments } = await tx.appointment.deleteMany({ where: mine }));
    }
    // The patient's reviews disappear with the account – with the doctors' notifications about them –
    // and the scores of the doctors they rated are recalculated
    const reviews = patient ? await tx.review.findMany({ where: { patientId: patient.id }, select: REVIEW_FOR_NOTIFICATION }) : [];
    const rated = reviews.map((r) => r.doctorId);
    if (rated.length) {
      await removeReviewNotifications(tx, reviews);
      await tx.review.deleteMany({ where: { patientId: patient.id } });
    }
    for (const doctorId of rated) await recomputeDoctorRating(tx, doctorId);
    await tx.user.delete({ where: { id } });
    return { appointments, prescriptions };
  });
}

/** { userId: { appointments, upcoming } } – visits of these users, as patient or as doctor (admin list) */
export async function appointmentCounts(userIds) {
  const out = Object.fromEntries(userIds.map((id) => [id, { appointments: 0, upcoming: 0 }]));
  if (!userIds.length) return out;
  const rows = await prisma.$queryRaw`
    SELECT u.user_id AS "userId",
           COUNT(a.appointment_id)::int AS "appointments",
           COUNT(a.appointment_id) FILTER (WHERE s.status_name IN ('pending', 'confirmed')
             AND a.appointment_date >= (now() AT TIME ZONE 'Asia/Beirut')::date)::int AS "upcoming"
    FROM users u
    LEFT JOIN patients p ON p.user_id = u.user_id
    LEFT JOIN doctors d ON d.user_id = u.user_id
    JOIN appointments a ON a.patient_id = p.patient_id OR a.doctor_id = d.doctor_id
    JOIN appointment_statuses s ON s.status_id = a.status_id
    WHERE u.user_id = ANY(${userIds})
    GROUP BY u.user_id`;
  for (const r of rows) out[r.userId] = { appointments: r.appointments, upcoming: r.upcoming };
  return out;
}
