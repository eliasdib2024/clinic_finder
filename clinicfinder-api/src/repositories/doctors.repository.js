// doctors.repository.js – doctor profiles and their verification
import { prisma } from '../config/prisma.js';
import { like, skipTake, orderByOf } from '../utils/pagination.js';
import { USER_PROFILE_INCLUDE } from './includes.js';

// Everything the admin's review shows: the practice, languages, insurances accepted and education
const DOCTOR_WITH_USER = {
  specialty: true,
  city: { include: { governorate: true } },
  clinic: { include: { city: { include: { governorate: true } } } },
  languages: { include: { language: true }, orderBy: { languageId: 'asc' } },
  insurances: { include: { insurance: true }, orderBy: { insuranceId: 'asc' } },
  educations: { orderBy: [{ year: 'desc' }, { id: 'asc' }] },
  user: { select: { id: true, fullName: true, email: true, emailVerified: true, phone: true, status: true, createdAt: true } },
  reviewedBy: { select: { id: true, fullName: true } },
};

// Creates the user row and the doctor row in ONE statement (both or neither), then reads the full profile
export async function createWithUser(user, doctor) {
  const { id } = await prisma.user.create({
    data: { ...user, role: 'doctor', doctor: { create: doctor } },
    select: { id: true },
  });
  return prisma.user.findUnique({ where: { id }, include: USER_PROFILE_INCLUDE });
}

// exceptDoctorId: when a doctor re-submits, their own license does not count as "taken"
export const existsByLicense = async (license, exceptDoctorId) =>
  (await prisma.doctor.count({ where: { license, ...(exceptDoctorId && { id: { not: exceptDoctorId } }) } })) > 0;

export const findByUserId = (userId) =>
  prisma.doctor.findUnique({ where: { userId }, select: { id: true, clinicId: true, license: true, verificationStatus: true } });

// Updates the doctor row and replaces (when given) languages, insurances and education – all or nothing
export async function updateProfile(doctorId, data, { languageIds, insuranceIds, education } = {}) {
  await prisma.$transaction(async (tx) => {
    await tx.doctor.update({ where: { id: doctorId }, data });
    if (languageIds) {
      await tx.doctorLanguage.deleteMany({ where: { doctorId } });
      await tx.doctorLanguage.createMany({ data: languageIds.map((languageId) => ({ doctorId, languageId })) });
    }
    if (insuranceIds) {
      await tx.doctorInsurance.deleteMany({ where: { doctorId } });
      if (insuranceIds.length) await tx.doctorInsurance.createMany({ data: insuranceIds.map((insuranceId) => ({ doctorId, insuranceId })) });
    }
    if (education) {
      await tx.doctorEducation.deleteMany({ where: { doctorId } });
      if (education.length) await tx.doctorEducation.createMany({ data: education.map((e) => ({ doctorId, ...e })) });
    }
  });
}

const APPLICATION_SORTS = {
  submittedAt: (o) => ({ verificationSubmittedAt: o }),
  reviewedAt: (o) => ({ verificationReviewedAt: { sort: o, nulls: 'last' } }),
  name: (o) => ({ user: { fullName: o } }),
};

/**
 * Doctor applications, one page. `counts` holds how many applications match the search in each status
 * (pending, approved, rejected, all), for the tabs of the verification page.
 */
export async function list({ verification, q, specialtyId, sortBy = 'submittedAt', order = 'asc' }, { page, pageSize }) {
  const base = {
    ...(specialtyId && { specialtyId }),
    ...(q && { OR: [{ user: { fullName: like(q) } }, { user: { email: like(q) } }, { license: like(q) }] }),
  };
  const where = { ...base, ...(verification && { verificationStatus: verification }) };
  const [items, total, groups] = await Promise.all([
    prisma.doctor.findMany({ where, include: DOCTOR_WITH_USER, orderBy: orderByOf(APPLICATION_SORTS, sortBy, order), ...skipTake({ page, pageSize }) }),
    prisma.doctor.count({ where }),
    prisma.doctor.groupBy({ by: ['verificationStatus'], where: base, _count: { _all: true }, orderBy: { verificationStatus: 'asc' } }),
  ]);
  const counts = { all: 0, pending: 0, approved: 0, rejected: 0 };
  for (const g of groups) { counts[g.verificationStatus] = g._count._all; counts.all += g._count._all; }
  return { items, total, counts };
}

export const findById = (id) => prisma.doctor.findUnique({ where: { id }, include: DOCTOR_WITH_USER });

export async function update(id, data) {
  await prisma.doctor.update({ where: { id }, data, select: { id: true } });
  return prisma.doctor.findUnique({ where: { id }, include: DOCTOR_WITH_USER });
}
