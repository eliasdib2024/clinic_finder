// reviews.repository.js – patients' ratings of doctors
import { prisma } from '../config/prisma.js';

export const REVIEW_INCLUDE = {
  patient: { select: { id: true, user: { select: { id: true, fullName: true } } } },
  doctor: { select: { id: true, user: { select: { id: true, fullName: true } }, specialty: { select: { name: true } } } },
};

/**
 * Recomputes Doctor.rating (average of the visible reviews, 1 decimal) and Doctor.reviewsCount.
 * Call it inside the same transaction as the change, so the two never disagree.
 */
export async function recomputeDoctorRating(tx, doctorId) {
  const { _avg, _count } = await tx.review.aggregate({ where: { doctorId, hidden: false }, _avg: { rating: true }, _count: { _all: true } });
  const count = _count._all;
  const rating = count ? Math.round(_avg.rating * 10) / 10 : 0;
  await tx.doctor.update({ where: { id: doctorId }, data: { rating, reviewsCount: count } });
  return { rating, reviewsCount: count };
}

/** Did this patient have at least one completed visit with this doctor? */
export const hasCompletedVisit = async (patientId, doctorId) =>
  (await prisma.appointment.count({ where: { patientId, doctorId, status: { name: 'completed' } } })) > 0;

export const findOne = (patientId, doctorId) =>
  prisma.review.findUnique({ where: { patientId_doctorId: { patientId, doctorId } }, include: REVIEW_INCLUDE });

export const findById = (id) => prisma.review.findUnique({ where: { id }, include: REVIEW_INCLUDE });

/** Creates or replaces the patient's review and updates the doctor's score, in one transaction */
export function upsert(patientId, doctorId, { rating, comment }) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.review.findUnique({ where: { patientId_doctorId: { patientId, doctorId } }, select: { id: true } });
    const review = await tx.review.upsert({
      where: { patientId_doctorId: { patientId, doctorId } },
      create: { patientId, doctorId, rating, comment },
      update: { rating, comment },                 // an edited review keeps its moderation state
      include: REVIEW_INCLUDE,
    });
    const score = await recomputeDoctorRating(tx, doctorId);
    return { review, created: !existing, score };
  });
}

export function remove(patientId, doctorId) {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.review.deleteMany({ where: { patientId, doctorId } });
    const score = await recomputeDoctorRating(tx, doctorId);
    return { removed: count, score };
  });
}

export function setHidden(id, hidden, reason) {
  return prisma.$transaction(async (tx) => {
    const review = await tx.review.update({ where: { id }, data: { hidden, hiddenReason: hidden ? reason : null }, include: REVIEW_INCLUDE });
    const score = await recomputeDoctorRating(tx, review.doctorId);
    return { review, score };
  });
}

/** Visible reviews of a doctor (newest first) + the star distribution */
export async function forDoctor(doctorId, { page, pageSize, includeHidden = false }) {
  const where = { doctorId, ...(includeHidden ? {} : { hidden: false }) };
  const [items, total, groups] = await prisma.$transaction([
    prisma.review.findMany({ where, include: REVIEW_INCLUDE, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
    prisma.review.count({ where }),
    prisma.review.groupBy({ by: ['rating'], where: { doctorId, hidden: false }, _count: { _all: true }, orderBy: { rating: 'desc' } }),
  ]);
  return { items, total, groups };
}

export const byPatient = (patientId) =>
  prisma.review.findMany({ where: { patientId }, include: REVIEW_INCLUDE, orderBy: { updatedAt: 'desc' } });

export async function list({ hidden, q }, { page, pageSize }) {
  const where = {
    ...(hidden !== undefined && { hidden }),
    ...(q && { OR: [
      { comment: { contains: q, mode: 'insensitive' } },
      { doctor: { user: { fullName: { contains: q, mode: 'insensitive' } } } },
      { patient: { user: { fullName: { contains: q, mode: 'insensitive' } } } },
    ] }),
  };
  const [items, total] = await prisma.$transaction([
    prisma.review.findMany({ where, include: REVIEW_INCLUDE, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
    prisma.review.count({ where }),
  ]);
  return { items, total };
}
