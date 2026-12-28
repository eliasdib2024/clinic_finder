// places.service.js – Admin → Places: the governorates and the cities in each.
// Doctors, clinics and patients point to a city, so a city in use cannot be deleted
// (move them first), and a governorate can only go once none of its cities is in use.
import { notFound, conflict, validationFailed } from '../errors/http-error.js';
import { prisma } from '../config/prisma.js';
import { sameText } from '../utils/pagination.js';
import * as activity from '../repositories/activity.repository.js';

const point = (latitude, longitude) => (latitude != null && longitude != null ? { latitude, longitude } : null);
const USAGE = { _count: { select: { doctors: true, clinics: true, patients: true } } };
const usageOf = (c) => ({ doctors: c._count.doctors, clinics: c._count.clinics, patients: c._count.patients });
const used = (u) => u.doctors + u.clinics + u.patients;

const toCity = (c) => ({ id: c.id, name: c.name, governorateId: c.governorateId, location: point(c.latitude, c.longitude), usage: usageOf(c) });

/** GET /admin/places – every governorate with its cities and how much each city is used */
export async function list() {
  const govs = await prisma.governorate.findMany({ orderBy: { id: 'asc' }, include: { cities: { orderBy: { name: 'asc' }, include: USAGE } } });
  return {
    items: govs.map((g) => {
      const cities = g.cities.map(toCity);
      return {
        id: g.id, name: g.name, cities,
        usage: cities.reduce((s, c) => ({ doctors: s.doctors + c.usage.doctors, clinics: s.clinics + c.usage.clinics, patients: s.patients + c.usage.patients }), { doctors: 0, clinics: 0, patients: 0 }),
      };
    }),
  };
}

const sameName = (name) => sameText(name);

// ---------------------------------------------------------------- governorates

export async function createGovernorate({ name }) {
  if (await prisma.governorate.findFirst({ where: { name: sameName(name) } })) {
    throw conflict('GOVERNORATE_DUPLICATE', 'This governorate already exists.', [{ field: 'name', message: 'This governorate already exists.' }]);
  }
  const g = await prisma.governorate.create({ data: { name } });
  await activity.logActivity('Governorate “{0}” added', 'catalog', { 0: name });
  return { id: g.id, name: g.name, cities: [], usage: { doctors: 0, clinics: 0, patients: 0 } };
}

export async function renameGovernorate(id, { name }) {
  const g = await prisma.governorate.findUnique({ where: { id } });
  if (!g) throw notFound('Governorate');
  if (await prisma.governorate.findFirst({ where: { name: sameName(name), id: { not: id } } })) {
    throw conflict('GOVERNORATE_DUPLICATE', 'This governorate already exists.', [{ field: 'name', message: 'This governorate already exists.' }]);
  }
  await prisma.governorate.update({ where: { id }, data: { name } });
  await activity.logActivity('Governorate “{0}” renamed to “{1}”', 'catalog', { 0: g.name, 1: name });
  return (await list()).items.find((x) => x.id === id);
}

/** Deletes the governorate and its cities – only when no doctor, clinic or patient uses any of them */
export async function deleteGovernorate(id) {
  const g = await prisma.governorate.findUnique({ where: { id }, include: { cities: { include: USAGE } } });
  if (!g) throw notFound('Governorate');
  const inUse = g.cities.filter((c) => used(usageOf(c)));
  if (inUse.length) {
    const names = inUse.slice(0, 5).map((c) => c.name).join(', ');
    throw conflict('GOVERNORATE_CITIES_IN_USE', `Some of its cities are in use (${names}${inUse.length > 5 ? '…' : ''}). Move their doctors, clinics and patients to another city first.`);
  }
  await prisma.$transaction([
    prisma.city.deleteMany({ where: { governorateId: id } }),
    prisma.governorate.delete({ where: { id } }),
  ]);
  await activity.logActivity('Governorate “{0}” deleted', 'catalog', { 0: g.name });
}

// ---------------------------------------------------------------- cities

async function checkCityName(governorateId, name, id) {
  if (await prisma.city.findFirst({ where: { governorateId, name: sameName(name), ...(id && { id: { not: id } }) } })) {
    throw conflict('CITY_DUPLICATE', 'This city already exists in this governorate.', [{ field: 'name', message: 'This city already exists in this governorate.' }]);
  }
}

/** POST /admin/governorates/:id/cities – the town centre (location) is the starting point of distance searches */
export async function createCity(governorateId, { name, location }) {
  if (!(await prisma.governorate.findUnique({ where: { id: governorateId } }))) throw notFound('Governorate');
  await checkCityName(governorateId, name);
  const { id } = await prisma.city.create({ data: { governorateId, name, latitude: location.latitude, longitude: location.longitude }, select: { id: true } });
  const c = await prisma.city.findUnique({ where: { id }, include: USAGE });
  await activity.logActivity('City “{0}” added', 'catalog', { 0: name });
  return toCity(c);
}

/** PUT /admin/cities/:id – rename, move to another governorate, or move its town centre */
export async function updateCity(id, { name, governorateId, location }) {
  const c = await prisma.city.findUnique({ where: { id } });
  if (!c) throw notFound('City');
  const gid = governorateId ?? c.governorateId;
  if (!(await prisma.governorate.findUnique({ where: { id: gid } }))) throw validationFailed('CITY_UNKNOWN_GOVERNORATE', [{ field: 'governorateId', message: 'Choose a governorate.' }]);
  await checkCityName(gid, name, id);
  await prisma.city.update({
    where: { id },
    data: { name, governorateId: gid, ...(location && { latitude: location.latitude, longitude: location.longitude }) },
    select: { id: true },
  });
  const updated = await prisma.city.findUnique({ where: { id }, include: USAGE });
  await activity.logActivity('City “{0}” updated', 'catalog', { 0: name });
  return toCity(updated);
}

export async function deleteCity(id) {
  const c = await prisma.city.findUnique({ where: { id }, include: USAGE });
  if (!c) throw notFound('City');
  const u = usageOf(c);
  if (used(u)) {
    const parts = [u.doctors && `${u.doctors} doctor(s)`, u.clinics && `${u.clinics} clinic(s)`, u.patients && `${u.patients} patient(s)`].filter(Boolean).join(', ');
    throw conflict('CITY_IN_USE', `${c.name} is used by ${parts}. Move them to another city first.`);
  }
  await prisma.city.delete({ where: { id } });
  await activity.logActivity('City “{0}” deleted', 'catalog', { 0: c.name });
}
