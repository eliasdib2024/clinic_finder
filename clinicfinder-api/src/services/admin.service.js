// admin.service.js – the admin dashboard figures, the clinic list and the catalog (specialties, insurances, languages)
import { notFound, conflict, validationFailed } from '../errors/http-error.js';
import { prisma } from '../config/prisma.js';
import { paged, skipTake, like, sameText, orderByOf } from '../utils/pagination.js';
import * as activity from '../repositories/activity.repository.js';
import { todayISO, addDays, toDbDate, fromDbDate } from '../utils/time.js';

const fromDbStatus = (s) => (s === 'no_show' ? 'no-show' : s);
const point = (latitude, longitude) => (latitude != null && longitude != null ? { latitude, longitude } : null);

// ------------------------------------------------------------------ GET /admin/stats

/** Platform figures. days: how many past days the bookings chart shows (plus the next 6) */
export async function stats({ days = 14 }) {
  const today = todayISO();
  const from = addDays(today, -(days - 1));
  const to = addDays(today, 6);
  const last30 = addDays(today, -30);

  const [patients, activePatients, doctors, pendingVerifications, appointments, appointments30, prescriptions, clinics, suspended,
    statusRows, chartRows, specialtyRows, governorates, activityRows] = await Promise.all([
    prisma.user.count({ where: { role: 'patient' } }),
    prisma.user.count({ where: { role: 'patient', status: 'active' } }),
    prisma.doctor.count({ where: { verificationStatus: 'approved' } }),
    prisma.doctor.count({ where: { verificationStatus: 'pending', user: { role: 'doctor' } } }),
    prisma.appointment.count(),
    prisma.appointment.count({ where: { date: { gte: toDbDate(last30), lte: toDbDate(today) } } }),
    prisma.prescription.count(),
    prisma.clinic.count(),
    prisma.user.count({ where: { status: 'suspended' } }),
    prisma.$queryRaw`SELECT s.status_name AS "status", COUNT(a.appointment_id)::int AS "count"
                     FROM appointment_statuses s LEFT JOIN appointments a ON a.status_id = s.status_id GROUP BY s.status_name`,
    prisma.$queryRaw`SELECT a.appointment_date AS "date", s.status_name AS "status", COUNT(*)::int AS "count"
                     FROM appointments a JOIN appointment_statuses s ON s.status_id = a.status_id
                     WHERE a.appointment_date BETWEEN ${toDbDate(from)} AND ${toDbDate(to)}
                     GROUP BY a.appointment_date, s.status_name`,
    prisma.$queryRaw`SELECT sp.specialty_id AS "id", sp.specialty_name AS "name",
                            COUNT(DISTINCT d.doctor_id)::int AS "doctors", COUNT(a.appointment_id)::int AS "bookings"
                     FROM specialties sp
                     LEFT JOIN doctors d ON d.specialty_id = sp.specialty_id
                     LEFT JOIN appointments a ON a.doctor_id = d.doctor_id
                     GROUP BY sp.specialty_id, sp.specialty_name`,
    prisma.governorate.findMany({ orderBy: { id: 'asc' }, include: { cities: { select: { _count: { select: { doctors: { where: { verificationStatus: 'approved' } } } } } } } }),
    prisma.activityLog.findMany({ orderBy: { at: 'desc' }, take: 12 }),
  ]);

  const perDay = [];
  for (let i = -(days - 1); i <= 6; i++) {
    const date = addDays(today, i);
    const rows = chartRows.filter((r) => fromDbDate(r.date) === date);
    const n = (names) => rows.filter((r) => names.includes(r.status)).reduce((s, r) => s + r.count, 0);
    perDay.push({
      date, future: i > 0,
      total: n(['pending', 'confirmed', 'completed', 'cancelled', 'declined', 'no_show']),
      completed: n(['completed']),
      upcoming: n(['pending', 'confirmed']),
      cancelled: n(['cancelled', 'declined', 'no_show']),
    });
  }
  const order = ['pending', 'confirmed', 'completed', 'cancelled', 'declined', 'no-show'];
  return {
    totals: { patients, activePatients, doctors, pendingVerifications, appointments, appointments30, prescriptions, clinics, suspended },
    perDay,
    demand: specialtyRows.sort((a, b) => b.bookings - a.bookings || a.name.localeCompare(b.name)),
    byGov: governorates.map((g) => ({ id: g.id, name: g.name, doctors: g.cities.reduce((s, c) => s + c._count.doctors, 0) })),
    statusBreakdown: order.map((status) => ({ status, count: statusRows.find((r) => fromDbStatus(r.status) === status)?.count ?? 0 })),
    activity: activityRows.map((a) => ({ id: a.id, text: a.text, vars: a.vars ?? {}, kind: a.kind, at: a.at })),
  };
}

// ------------------------------------------------------------------ clinics

const CLINIC_INCLUDE = { clinicType: true, city: { include: { governorate: true } }, _count: { select: { doctors: true } } };

export const toClinicDto = (c) => ({
  id: c.id, name: c.name, type: c.clinicType.desc, typeId: c.clinicTypeId, address: c.address, phone: c.phone,
  website: c.website, openingHours: c.openingHours, location: point(c.latitude, c.longitude), osmId: c.osmId,
  source: c.osmId ? 'openstreetmap' : 'admin', importedAt: c.importedAt,
  city: { id: c.city.id, name: c.city.name }, governorate: { id: c.city.governorate.id, name: c.city.governorate.name },
  doctors: c._count.doctors, createdAt: c.createdAt,
});

const CLINIC_SORTS = {
  name: (o) => ({ name: o }),
  city: (o) => [{ city: { name: o } }, { name: 'asc' }],
  createdAt: (o) => ({ createdAt: o }),
  doctors: (o) => [{ doctors: { _count: o } }, { name: 'asc' }],
};
const NO_PIN = { OR: [{ latitude: null }, { longitude: null }] };

/**
 * GET /admin/clinics – searched (name, address, city), filtered (governorate, city, type, with or without a map pin),
 * sorted and paged in the database. `withoutLocation` counts every clinic still missing its map pin.
 */
export async function listClinics({ q, governorateId, cityId, typeId, hasLocation, sortBy, order, page, pageSize }) {
  const and = [];
  if (q) and.push({ OR: [{ name: like(q) }, { address: like(q) }, { city: { name: like(q) } }] });
  if (cityId) and.push({ cityId });
  else if (governorateId) and.push({ city: { governorateId } });
  if (typeId) and.push({ clinicTypeId: typeId });
  if (hasLocation === false) and.push(NO_PIN);
  if (hasLocation === true) and.push({ latitude: { not: null }, longitude: { not: null } });
  const where = { AND: and };
  const [rows, total, withoutLocation] = await Promise.all([
    prisma.clinic.findMany({ where, include: CLINIC_INCLUDE, orderBy: orderByOf(CLINIC_SORTS, sortBy, order), ...skipTake({ page, pageSize }) }),
    prisma.clinic.count({ where }),
    prisma.clinic.count({ where: NO_PIN }),
  ]);
  return paged(rows.map(toClinicDto), total, { page, pageSize }, { withoutLocation });
}

async function checkClinic(data, id) {
  const errors = [];
  if (!(await prisma.clinicType.findUnique({ where: { id: data.typeId } }))) errors.push({ field: 'typeId', message: 'Choose a clinic type.' });
  if (!(await prisma.city.findUnique({ where: { id: data.cityId } }))) errors.push({ field: 'cityId', message: 'Choose a city.' });
  if (errors.length) throw validationFailed('CLINIC_VALIDATION_FAILED', errors);
  // Real places can share a name ("Dental Clinic"), but not in the same town
  const twin = await prisma.clinic.findFirst({ where: { name: sameText(data.name), cityId: data.cityId, ...(id && { id: { not: id } }) } });
  if (twin) throw conflict('CLINIC_DUPLICATE_NAME', 'A clinic with this name already exists in this city.', [{ field: 'name', message: 'A clinic with this name already exists in this city.' }]);
}

// An admin's clinic: osm_id and imported_at stay empty – they only describe clinics imported from OpenStreetMap
const clinicData = (d) => ({
  name: d.name, clinicTypeId: d.typeId, cityId: d.cityId, address: d.address, phone: d.phone || null,
  latitude: d.location.latitude, longitude: d.location.longitude,
  website: d.website || null, openingHours: d.openingHours || null,
});

export async function createClinic(data) {
  await checkClinic(data);
  const { id } = await prisma.clinic.create({ data: clinicData(data), select: { id: true } });
  const c = await prisma.clinic.findUnique({ where: { id }, include: CLINIC_INCLUDE });
  await activity.logActivity('Clinic “{0}” was created', 'clinic', { 0: c.name });
  return toClinicDto(c);
}

export async function updateClinic(id, data) {
  if (!(await prisma.clinic.findUnique({ where: { id } }))) throw notFound('Clinic');
  await checkClinic(data, id);
  await prisma.clinic.update({ where: { id }, data: clinicData(data), select: { id: true } });
  const c = await prisma.clinic.findUnique({ where: { id }, include: CLINIC_INCLUDE });
  // doctors who practise here follow the clinic's town (city and governorate filters)
  await prisma.doctor.updateMany({ where: { clinicId: id }, data: { cityId: c.cityId } });
  await activity.logActivity('Clinic “{0}” was updated', 'clinic', { 0: c.name });
  return toClinicDto(c);
}

export async function deleteClinic(id) {
  const c = await prisma.clinic.findUnique({ where: { id }, include: CLINIC_INCLUDE });
  if (!c) throw notFound('Clinic');
  const n = c._count.doctors;
  if (n) throw conflict('CLINIC_HAS_DOCTORS', n === 1 ? '1 doctor practises here. Move them to another clinic before deleting.' : `${n} doctors practise here. Move them to another clinic before deleting.`);
  await prisma.clinic.delete({ where: { id } });
  await activity.logActivity('Clinic “{0}” was deleted', 'clinic', { 0: c.name });
}

// ------------------------------------------------------------------ catalog

// kind → the Prisma model and how to count where an entry is used
const CATALOG = {
  specialties: { model: () => prisma.specialty, label: 'Specialty', code: 'SPECIALTY', usage: { doctors: true } },
  insurances: { model: () => prisma.insurance, label: 'Insurer', code: 'INSURANCE', usage: { doctors: true, patients: true } },
  languages: { model: () => prisma.language, label: 'Language', code: 'LANGUAGE', usage: { doctors: true } },
  medications: { model: () => prisma.medication, label: 'Medication', code: 'MEDICATION', usage: { items: true } },
};

const toItemDto = (kind) => (row) => ({
  id: row.id, name: row.name, ...(kind === 'specialties' && { icon: row.icon }),
  ...(kind === 'medications' && { allergenGroup: row.allergenGroup }),
  usage: (row._count.doctors ?? 0) + (row._count.patients ?? 0) + (row._count.items ?? 0),   // items: prescription lines
});

/** Allergen groups are stored lowercase ("penicillin") so the allergy check matches them */
const groupOf = (g) => (g ? String(g).trim().toLowerCase() : null);

const kindOf = (kind) => { const k = CATALOG[kind]; if (!k) throw notFound('Catalog', 'CATALOG_UNKNOWN_KIND'); return k; };

/** GET /admin/catalog – the three lists with how often each entry is used */
export async function getCatalog() {
  const out = {};
  for (const [kind, k] of Object.entries(CATALOG)) {
    const rows = await k.model().findMany({ orderBy: { name: 'asc' }, include: { _count: { select: k.usage } } });
    out[kind] = rows.map(toItemDto(kind));
  }
  return out;
}

// Column sizes: specialty_name / insurance_name 100, language_name 50, medication_name 150
const MAX_NAME = { specialties: 100, insurances: 100, languages: 50, medications: 150 };

async function uniqueName(k, name, id) {
  const kind = Object.keys(CATALOG).find((x) => CATALOG[x] === k);
  if (name.length > MAX_NAME[kind]) throw validationFailed(`${k.code}_NAME_TOO_LONG`, [{ field: 'name', message: `Keep it under ${MAX_NAME[kind]} characters.` }]);
  const twin = await k.model().findFirst({ where: { name: sameText(name), ...(id && { id: { not: id } }) } });
  if (twin) throw conflict(`${k.code}_DUPLICATE`, 'This entry already exists.', [{ field: 'name', message: 'This entry already exists.' }]);
}

export async function addCatalogItem(kind, { name, icon, allergenGroup }) {
  const k = kindOf(kind);
  await uniqueName(k, name);
  const row = await k.model().create({
    data: { name, ...(kind === 'specialties' && { icon: icon || 'Stethoscope' }), ...(kind === 'medications' && { allergenGroup: groupOf(allergenGroup) }) },
    include: { _count: { select: k.usage } },
  });
  await activity.logActivity('{0} “{1}” added to the catalog', 'catalog', { 0: k.label, 1: name });
  return toItemDto(kind)(row);
}

export async function updateCatalogItem(kind, id, { name, icon, allergenGroup }) {
  const k = kindOf(kind);
  if (!(await k.model().findUnique({ where: { id } }))) throw notFound('Entry', `${k.code}_NOT_FOUND`);
  await uniqueName(k, name, id);
  const row = await k.model().update({
    where: { id },
    data: { name, ...(kind === 'specialties' && icon && { icon }), ...(kind === 'medications' && allergenGroup !== undefined && { allergenGroup: groupOf(allergenGroup) }) },
    include: { _count: { select: k.usage } },
  });
  await activity.logActivity('Catalog entry renamed to “{0}”', 'catalog', { 0: name });
  return toItemDto(kind)(row);
}

export async function deleteCatalogItem(kind, id) {
  const k = kindOf(kind);
  const row = await k.model().findUnique({ where: { id }, include: { _count: { select: k.usage } } });
  if (!row) throw notFound('Entry', `${k.code}_NOT_FOUND`);
  await prisma.$transaction(async (tx) => {
    if (kind === 'specialties') {
      const n = row._count.doctors;
      if (n) throw conflict('SPECIALTY_IN_USE', n === 1 ? '1 doctor uses this specialty. Reassign them first.' : `${n} doctors use this specialty. Reassign them first.`);
      await tx.specialty.delete({ where: { id } });
    }
    if (kind === 'insurances') {
      // patients with this insurer become uninsured; doctors simply stop listing it
      await tx.patient.updateMany({ where: { insuranceId: id }, data: { insuranceId: null, insuranceNumber: null } });
      await tx.doctorInsurance.deleteMany({ where: { insuranceId: id } });
      await tx.insurance.delete({ where: { id } });
    }
    if (kind === 'medications') {
      // Prescriptions keep the medicine's name as written; only their link to this row is cleared (ON DELETE SET NULL)
      await tx.medication.delete({ where: { id } });
    }
    if (kind === 'languages') {
      const others = await tx.language.findMany({ where: { id: { not: id } }, orderBy: { id: 'asc' }, take: 1 });
      if (!others.length) throw conflict('LANGUAGE_LAST_REMAINING', 'Keep at least one language.');
      const speakers = await tx.doctorLanguage.findMany({ where: { languageId: id }, select: { doctorId: true } });
      await tx.doctorLanguage.deleteMany({ where: { languageId: id } });
      for (const { doctorId } of speakers) {   // every doctor keeps at least one language
        if (!(await tx.doctorLanguage.count({ where: { doctorId } }))) await tx.doctorLanguage.create({ data: { doctorId, languageId: others[0].id } });
      }
      await tx.language.delete({ where: { id } });
    }
  });
  await activity.logActivity('Catalog entry “{0}” removed', 'catalog', { 0: row.name });
}
