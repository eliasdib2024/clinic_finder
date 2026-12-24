// reviews.service.js – patients rate the doctors they have seen; everyone reads the ratings.
//
// Rules
//   • only a patient with at least one COMPLETED visit with the doctor can rate them;
//   • one review per patient and doctor: writing again replaces it (the latest experience counts);
//   • Doctor.rating / reviewsCount = average and number of the visible reviews, recalculated on every change;
//   • the public sees the first name and last initial of the author, never their full name or contact;
//   • an administrator can hide an abusive review: it is no longer shown nor counted;
//   • when a patient removes their review, the doctor's "New review" notification for it is removed too.
import { forbidden, notFound, conflict } from '../errors/http-error.js';
import { prisma } from '../config/prisma.js';
import * as repo from '../repositories/reviews.repository.js';
import * as activity from '../repositories/activity.repository.js';
import { VISIBLE_DOCTOR } from '../repositories/includes.js';
import { page } from '../utils/serializers.js';

import { REVIEW_NOTIFICATION, shortName } from '../utils/review-author.js';

export { shortName };   // used by the tests and other modules

const publicDto = (r) => ({
  id: r.id, rating: r.rating, comment: r.comment, author: shortName(r.patient?.user?.fullName),
  createdAt: r.createdAt, updatedAt: r.updatedAt, edited: r.updatedAt - r.createdAt > 60_000,
});

const fullDto = (r) => ({
  ...publicDto(r),
  hidden: r.hidden, hiddenReason: r.hiddenReason,
  patient: r.patient && { id: r.patient.id, userId: r.patient.user.id, name: r.patient.user.fullName },
  doctor: r.doctor && { id: r.doctor.id, userId: r.doctor.user.id, name: r.doctor.user.fullName, specialty: r.doctor.specialty?.name ?? null },
});

/** A doctor's own review as the doctor sees it: the patient's short name only, like the public */
const doctorViewDto = (r) => ({ ...publicDto(r), hidden: r.hidden, hiddenReason: r.hiddenReason });

const summary = (groups, score) => {
  const counts = Object.fromEntries([5, 4, 3, 2, 1].map((n) => [n, 0]));
  for (const g of groups) counts[g.rating] = g._count._all;
  return { average: score.rating, count: score.reviewsCount, distribution: counts };
};

async function patientOf(user) {
  const patient = await prisma.patient.findUnique({ where: { userId: user.id }, select: { id: true } });
  if (!patient) throw forbidden('PATIENT_PROFILE_MISSING', 'Your patient profile could not be found. Please sign in again.');
  return patient;
}

// ------------------------------------------------------------------ public

/** GET /directory/doctors/:id/reviews – visible reviews of a public doctor, newest first, with the summary */
export async function forPublicDoctor(doctorId, { page: p, pageSize }) {
  const doctor = await prisma.doctor.findFirst({ where: { id: doctorId, ...VISIBLE_DOCTOR }, select: { rating: true, reviewsCount: true } });
  if (!doctor) throw notFound(`Doctor ${doctorId}`);
  const { items, total, groups } = await repo.forDoctor(doctorId, { page: p, pageSize });
  return {
    summary: summary(groups, { rating: Number(doctor.rating), reviewsCount: doctor.reviewsCount }),
    ...page(items.map(publicDto), total, { page: p, pageSize }),
  };
}

// ------------------------------------------------------------------ patient

/** GET /reviews/mine – my reviews, and the doctors I can still rate (completed visit, no review yet) */
export async function mine(user) {
  const patient = await patientOf(user);
  const [reviews, seen] = await Promise.all([
    repo.byPatient(patient.id),
    prisma.appointment.findMany({
      where: { patientId: patient.id, status: { name: 'completed' } },
      distinct: ['doctorId'], select: { doctorId: true },
    }),
  ]);
  const reviewed = new Set(reviews.map((r) => r.doctorId));
  return {
    items: reviews.map((r) => ({ ...fullDto(r), patient: undefined })),
    canReview: seen.map((a) => a.doctorId).filter((id) => !reviewed.has(id)),
    reviewable: seen.map((a) => a.doctorId),
  };
}

/** PUT /reviews/doctors/:doctorId – write or change my review */
export async function save(user, doctorId, body) {
  const patient = await patientOf(user);
  const doctor = await prisma.doctor.findUnique({ where: { id: doctorId }, include: { user: { select: { id: true, fullName: true } } } });
  if (!doctor) throw notFound(`Doctor ${doctorId}`);
  if (!(await repo.hasCompletedVisit(patient.id, doctorId))) {
    throw conflict('REVIEW_NO_COMPLETED_VISIT', 'You can rate a doctor after a completed visit with them.');
  }
  const { review, created, score } = await repo.upsert(patient.id, doctorId, body);
  if (created) {
    await Promise.all([
      activity.notify(doctor.user.id, {
        title: REVIEW_NOTIFICATION, body: '{0} rated you {1} out of 5.',
        // reviewId: lets the notification be removed if the patient deletes this review
        vars: { 0: shortName(review.patient.user.fullName), 1: body.rating, reviewId: review.id },
        link: '/doctor/reviews', kind: body.rating >= 4 ? 'success' : 'info',
      }),
      activity.logActivity('{0} reviewed {1}', 'user', { 0: review.patient.user.fullName, 1: doctor.user.fullName }),
    ]);
  }
  return { review: { ...fullDto(review), patient: undefined }, created, doctor: { id: doctorId, rating: score.rating, reviewsCount: score.reviewsCount } };
}

/** DELETE /reviews/doctors/:doctorId – remove my review (and the doctor's notification about it) */
export async function removeMine(user, doctorId) {
  const patient = await patientOf(user);
  const { removed, score } = await repo.remove(patient.id, doctorId);
  if (!removed) throw notFound('Review');
  return { removed: true, doctor: { id: doctorId, rating: score.rating, reviewsCount: score.reviewsCount } };
}

// ------------------------------------------------------------------ doctor

/** GET /reviews/received – the signed-in doctor's reviews (hidden ones included, marked) */
export async function received(user, { page: p, pageSize }) {
  const doctor = await prisma.doctor.findUnique({ where: { userId: user.id }, select: { id: true, rating: true, reviewsCount: true } });
  if (!doctor) throw forbidden('DOCTOR_PROFILE_MISSING', 'Your doctor profile could not be found. Please sign in again.');
  const { items, total, groups } = await repo.forDoctor(doctor.id, { page: p, pageSize, includeHidden: true });
  return {
    summary: summary(groups, { rating: Number(doctor.rating), reviewsCount: doctor.reviewsCount }),
    ...page(items.map(doctorViewDto), total, { page: p, pageSize }),
  };
}

// ------------------------------------------------------------------ admin

/** GET /reviews – every review, newest first (filter: hidden, text) */
export async function list(filters, paging) {
  const { items, total } = await repo.list(filters, paging);
  return page(items.map(fullDto), total, paging);
}

/** PATCH /reviews/:id/visibility – hide (with a reason) or show again */
export async function setVisibility(adminId, id, { hidden, reason }) {
  const current = await repo.findById(id);
  if (!current) throw notFound('Review');
  if (current.hidden === hidden) throw conflict(hidden ? 'REVIEW_ALREADY_HIDDEN' : 'REVIEW_ALREADY_VISIBLE', hidden ? 'This review is already hidden.' : 'This review is already visible.');
  const { review, score } = await repo.setHidden(id, hidden, reason ?? null);
  await activity.logActivity(hidden ? 'A review of {0} was hidden' : 'A review of {0} was shown again', 'user', { 0: review.doctor.user.fullName });
  if (hidden) {
    await activity.notify(review.patient.user.id, {
      title: 'Review hidden', body: 'Your review of {0} was hidden by an administrator: “{1}”', vars: { 0: review.doctor.user.fullName, 1: reason },
      link: '/patient/appointments?tab=past', kind: 'warning',
    });
  }
  return { ...fullDto(review), doctorScore: score };
}
