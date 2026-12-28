// reviews.repository.js – patients' ratings of doctors
import { prisma } from '../config/prisma.js';
import { like, skipTake, orderByOf } from '../utils/pagination.js';
import { REVIEW_NOTIFICATION, shortName } from '../utils/review-author.js';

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
    const { id } = await tx.review.upsert({
      where: { patientId_doctorId: { patientId, doctorId } },
      create: { patientId, doctorId, rating, comment },
      update: { rating, comment },                 // an edited review keeps its moderation state
      select: { id: true },
    });
    const score = await recomputeDoctorRating(tx, doctorId);
    return { id, created: !existing, score };
  }).then(async ({ id, ...rest }) => ({ review: await findById(id), ...rest }));   // full review read after the commit
}

/**
 * Remove the doctors' "New review" notifications of reviews that are being deleted, so a doctor is not left with
 * a notification that leads nowhere. Call inside the transaction that deletes the reviews.
 * A notification is found by the review id kept in its vars; one written before the id was kept is matched by the
 * patient's short name and its time (it was sent when the review was first written).
 * @param reviews [{ id, createdAt, doctor: { userId }, patient: { user: { fullName } } }]
 */
export async function removeReviewNotifications(tx, reviews) {
  let removed = 0;
  for (const review of reviews) {
    const sentAt = review.createdAt.getTime();
    const author = shortName(review.patient.user.fullName);
    const candidates = await tx.notification.findMany({
      where: {
        userId: review.doctor.userId, title: REVIEW_NOTIFICATION,
        OR: [
          { vars: { path: ['reviewId'], equals: review.id } },
          { createdAt: { gte: new Date(sentAt - 10_000), lte: new Date(sentAt + 120_000) } },
        ],
      },
      select: { id: true, vars: true },
    });
    const ids = candidates
      .filter(({ vars }) => (vars?.reviewId != null ? vars.reviewId === review.id : vars?.[0] === author))
      .map((n) => n.id);
    if (ids.length) removed += (await tx.notification.deleteMany({ where: { id: { in: ids } } })).count;
  }
  return removed;
}

/** What removeReviewNotifications needs to know about a review */
export const REVIEW_FOR_NOTIFICATION = {
  id: true, createdAt: true, doctorId: true,
  doctor: { select: { userId: true } }, patient: { select: { user: { select: { fullName: true } } } },
};

/** Delete a patient's review of a doctor, with the doctor's notification about it */
export function remove(patientId, doctorId) {
  return prisma.$transaction(async (tx) => {
    const review = await tx.review.findUnique({ where: { patientId_doctorId: { patientId, doctorId } }, select: REVIEW_FOR_NOTIFICATION });
    if (!review) return { removed: 0, score: null };
    await tx.review.delete({ where: { id: review.id } });
    const notificationsRemoved = await removeReviewNotifications(tx, [review]);
    const score = await recomputeDoctorRating(tx, doctorId);
    return { removed: 1, score, notificationsRemoved };
  });
}

export function setHidden(id, hidden, reason) {
  return prisma.$transaction(async (tx) => {
    const { doctorId } = await tx.review.update({ where: { id }, data: { hidden, hiddenReason: hidden ? reason : null }, select: { doctorId: true } });
    const score = await recomputeDoctorRating(tx, doctorId);
    return { score };
  }).then(async ({ score }) => ({ review: await findById(id), score }));   // full review read after the commit
}

/** Visible reviews of a doctor (newest first) + the star distribution */
export async function forDoctor(doctorId, { page, pageSize, includeHidden = false }) {
  const where = { doctorId, ...(includeHidden ? {} : { hidden: false }) };
  const [items, total, groups] = await Promise.all([
    prisma.review.findMany({ where, include: REVIEW_INCLUDE, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
    prisma.review.count({ where }),
    prisma.review.groupBy({ by: ['rating'], where: { doctorId, hidden: false }, _count: { _all: true }, orderBy: { rating: 'desc' } }),
  ]);
  return { items, total, groups };
}

export const byPatient = (patientId) =>
  prisma.review.findMany({ where: { patientId }, include: REVIEW_INCLUDE, orderBy: { updatedAt: 'desc' } });

const REVIEW_SORTS = { createdAt: (o) => ({ createdAt: o }), rating: (o) => [{ rating: o }, { createdAt: 'desc' }] };

export async function list({ hidden, q, rating, sortBy = 'createdAt', order = 'desc' }, { page, pageSize }) {
  const where = {
    ...(hidden !== undefined && { hidden }),
    ...(rating && { rating }),
    ...(q && { OR: [
      { comment: like(q) },
      { doctor: { user: { fullName: like(q) } } },
      { patient: { user: { fullName: like(q) } } },
    ] }),
  };
  const [items, total] = await Promise.all([
    prisma.review.findMany({ where, include: REVIEW_INCLUDE, orderBy: orderByOf(REVIEW_SORTS, sortBy, order, { id: 'desc' }), ...skipTake({ page, pageSize }) }),
    prisma.review.count({ where }),
  ]);
  return { items, total };
}
