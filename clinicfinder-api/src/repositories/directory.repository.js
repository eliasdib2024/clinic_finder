// directory.repository.js – the public list of doctors patients can find and book.
import { prisma } from '../config/prisma.js';
import { VISIBLE_DOCTOR, PUBLIC_DOCTOR_INCLUDE } from './includes.js';
import { like, skipTake, orderByOf } from '../utils/pagination.js';

/**
 * The Prisma `where` for the directory filters. The area filters use the clinic's city for clinic doctors.
 * q looks in the doctor's name, specialty, practice or clinic name, city and governorate.
 */
export function whereOf({ q, matchSpecialtyIds, specialtyId, governorateId, cityId, minFee, maxFee, languageIds, insuranceIds, acceptsInsuranceId, minRating, minExperience, video }) {
  const and = [VISIBLE_DOCTOR];
  if (q) {
    const place = (field) => [{ clinicId: null, city: field }, { clinic: { city: field } }];
    and.push({ OR: [
      { user: { fullName: like(q) } },
      { specialty: { name: like(q) } },
      ...(matchSpecialtyIds?.length ? [{ specialtyId: { in: matchSpecialtyIds } }] : []),
      { clinicId: null, practiceName: like(q) },
      { clinic: { name: like(q) } },
      ...place({ name: like(q) }),
      ...place({ governorate: { name: like(q) } }),
    ] });
  }
  if (specialtyId) and.push({ specialtyId });
  // A doctor at a listed clinic is in the clinic's city; an own practice uses the doctor's city
  const inArea = (cityWhere) => ({ OR: [{ clinicId: null, city: cityWhere }, { clinic: { city: cityWhere } }] });
  if (cityId) and.push(inArea({ id: cityId }));
  else if (governorateId) and.push(inArea({ governorateId }));
  if (minFee !== undefined || maxFee !== undefined) and.push({ fee: { ...(minFee !== undefined && { gte: minFee }), ...(maxFee !== undefined && { lte: maxFee }) } });
  if (languageIds?.length) and.push({ languages: { some: { languageId: { in: languageIds } } } });   // speaks ANY chosen language (one, some or all)
  if (insuranceIds?.length) and.push({ insurances: { some: { insuranceId: { in: insuranceIds } } } }); // accepts ANY chosen insurer
  if (acceptsInsuranceId) and.push({ insurances: { some: { insuranceId: acceptsInsuranceId } } });     // "Only my insurance"
  if (minRating) and.push({ rating: { gte: minRating } });
  if (minExperience) and.push({ experience: { gte: minExperience } });
  if (video) and.push({ videoConsult: true });
  return { AND: and };
}

// Sorts the database can do itself (the id at the end keeps pages stable)
export const DB_SORTS = {
  rating: (o) => [{ rating: o }, { reviewsCount: o }],
  fee: (o) => ({ fee: o }),
  experience: (o) => ({ experience: o }),
  name: (o) => ({ user: { fullName: o } }),
};

/** One page, sorted by the database, with the total number of matches */
export async function findPage(where, { sortBy, order }, paging) {
  const [items, total] = await prisma.$transaction([
    prisma.doctor.findMany({ where, include: PUBLIC_DOCTOR_INCLUDE, orderBy: orderByOf(DB_SORTS, sortBy, order), ...skipTake(paging) }),
    prisma.doctor.count({ where }),
  ]);
  return { items, total };
}

/**
 * Every match (up to `max`), for the sorts and filters that need each doctor's free slots or distance,
 * which are computed on the server from the working hours and bookings.
 */
export const findAll = (where, max) =>
  prisma.doctor.findMany({ where, include: PUBLIC_DOCTOR_INCLUDE, orderBy: [{ rating: 'desc' }, { reviewsCount: 'desc' }, { id: 'asc' }], take: max });

/** Counts per specialty and the average rating of the doctors who have reviews, for `where` */
export async function facetsOf(where) {
  const [bySpecialty, rated, specialties] = await prisma.$transaction([
    prisma.doctor.groupBy({ by: ['specialtyId'], where, _count: { _all: true }, orderBy: { specialtyId: 'asc' } }),
    prisma.doctor.aggregate({ where: { AND: [where, { reviewsCount: { gt: 0 } }] }, _avg: { rating: true }, _count: { _all: true } }),
    prisma.specialty.findMany({ select: { id: true, name: true } }),
  ]);
  const names = new Map(specialties.map((s) => [s.id, s.name]));
  return {
    specialties: bySpecialty.map((g) => ({ id: g.specialtyId, name: names.get(g.specialtyId), count: g._count._all })),
    averageRating: rated._avg.rating === null ? null : Math.round(Number(rated._avg.rating) * 10) / 10,
    ratedCount: rated._count._all,
  };
}

export const findVisibleById = (id) =>
  prisma.doctor.findFirst({ where: { id, ...VISIBLE_DOCTOR }, include: PUBLIC_DOCTOR_INCLUDE });
