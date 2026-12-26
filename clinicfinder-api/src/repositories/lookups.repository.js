// lookups.repository.js – reference data used by the sign-up and profile forms
import { prisma } from '../config/prisma.js';
import { like, skipTake } from '../utils/pagination.js';

const byName = { orderBy: { name: 'asc' } };

export async function findAll() {
  // Small reference lists only. Clinics (several hundred) are NOT here: they are searched page by page (findClinics).
  const [specialties, governorates, insurances, bloodTypes, languages, genders, clinicTypes, medications, frequencies] = await prisma.$transaction([
    prisma.specialty.findMany(byName),
    prisma.governorate.findMany({ orderBy: { id: 'asc' }, include: { cities: { orderBy: { name: 'asc' } } } }),
    prisma.insurance.findMany(byName),
    prisma.bloodType.findMany({ orderBy: { id: 'asc' } }),
    prisma.language.findMany(byName),
    prisma.gender.findMany({ orderBy: { id: 'asc' } }),
    prisma.clinicType.findMany({ orderBy: { id: 'asc' } }),
    prisma.medication.findMany(byName),
    prisma.frequency.findMany({ orderBy: { id: 'asc' } }),
  ]);
  return { specialties, governorates, insurances, bloodTypes, languages, genders, clinicTypes, medications, frequencies };
}

/** One page of clinics matching q (name, address or town), sorted by name – sliced in the database */
export async function findClinics({ q, governorateId, cityId, page, pageSize }) {
  const and = [];
  if (q) and.push({ OR: [{ name: like(q) }, { address: like(q) }, { city: { name: like(q) } }] });
  if (cityId) and.push({ cityId });
  else if (governorateId) and.push({ city: { governorateId } });
  const where = { AND: and };
  const [rows, total] = await prisma.$transaction([
    prisma.clinic.findMany({
      where, include: { clinicType: true, city: { include: { governorate: true } } },
      orderBy: [{ name: 'asc' }, { id: 'asc' }], ...skipTake({ page, pageSize }),
    }),
    prisma.clinic.count({ where }),
  ]);
  return { rows, total };
}

export const specialtyExists = async (id) => (await prisma.specialty.count({ where: { id } })) > 0;
export const cityExists = async (id) => (await prisma.city.count({ where: { id } })) > 0;
export const insuranceExists = async (id) => (await prisma.insurance.count({ where: { id } })) > 0;
export const bloodTypeExists = async (id) => (await prisma.bloodType.count({ where: { id } })) > 0;
export const genderExists = async (id) => (await prisma.gender.count({ where: { id } })) > 0;
export const findClinic = (id) => prisma.clinic.findUnique({ where: { id }, select: { id: true, name: true, cityId: true } });

// For lists of ids: true only when EVERY id exists
export const languagesExist = async (ids) => (await prisma.language.count({ where: { id: { in: ids } } })) === ids.length;
export const insurancesExist = async (ids) => (await prisma.insurance.count({ where: { id: { in: ids } } })) === ids.length;
