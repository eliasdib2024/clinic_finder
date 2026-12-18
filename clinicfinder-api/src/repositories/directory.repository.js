// directory.repository.js – the public list of doctors patients can find and book.
import { prisma } from '../config/prisma.js';
import { VISIBLE_DOCTOR, PUBLIC_DOCTOR_INCLUDE } from './includes.js';

const MAX = 500;   // the directory is small today; the website filters availability and sorts on top of this

/** Visible doctors matching the filters (all of them, up to MAX). The area filters use the clinic's city for clinic doctors. */
export function findDoctors({ specialtyId, governorateId, cityId, minFee, maxFee, languageIds, insuranceIds, minRating, minExperience, video }) {
  const and = [VISIBLE_DOCTOR];
  if (specialtyId) and.push({ specialtyId });
  // A doctor at a listed clinic is in the clinic's city; an own practice uses the doctor's city
  const inArea = (cityWhere) => ({ OR: [{ clinicId: null, city: cityWhere }, { clinic: { city: cityWhere } }] });
  if (cityId) and.push(inArea({ id: cityId }));
  else if (governorateId) and.push(inArea({ governorateId }));
  if (minFee !== undefined || maxFee !== undefined) and.push({ fee: { ...(minFee !== undefined && { gte: minFee }), ...(maxFee !== undefined && { lte: maxFee }) } });
  if (languageIds?.length) and.push({ languages: { some: { languageId: { in: languageIds } } } });   // speaks ANY chosen language (one, some or all)
  if (insuranceIds?.length) and.push({ insurances: { some: { insuranceId: { in: insuranceIds } } } }); // accepts ANY chosen insurer
  if (minRating) and.push({ rating: { gte: minRating } });
  if (minExperience) and.push({ experience: { gte: minExperience } });
  if (video) and.push({ videoConsult: true });
  return prisma.doctor.findMany({
    where: { AND: and },
    include: PUBLIC_DOCTOR_INCLUDE,
    orderBy: [{ rating: 'desc' }, { reviewsCount: 'desc' }, { id: 'asc' }],
    take: MAX,
  });
}

export const findVisibleById = (id) =>
  prisma.doctor.findFirst({ where: { id, ...VISIBLE_DOCTOR }, include: PUBLIC_DOCTOR_INCLUDE });
