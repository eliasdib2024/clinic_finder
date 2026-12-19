// seed.js – reference data + the first administrator.  Run with:  npm run db:seed
// Clinics are NOT seeded: real ones are imported from OpenStreetMap with  npm run clinics:import
// Safe to run many times: existing rows are kept (upsert), nothing is duplicated.
// Names match the frontend lists (src/lib/constants.js) so both sides agree.
import { prisma } from '../src/config/prisma.js';
import { config } from '../src/config/env.js';
import { hashPassword } from '../src/utils/password.js';
import { GOVERNORATES, CLINIC_TYPES } from './data/places.js';
import { MEDICATIONS, FREQUENCIES } from './data/medications.js';

const SPECIALTIES = [
  ['General Practice', 'Stethoscope'], ['Cardiology', 'HeartPulse'], ['Dermatology', 'Sparkles'],
  ['Pediatrics', 'Baby'], ['Gynecology & Obstetrics', 'Flower2'], ['Orthopedics', 'Bone'],
  ['Ophthalmology', 'Eye'], ['Ear, Nose & Throat', 'Ear'], ['Neurology', 'Brain'],
  ['Psychiatry', 'MessageCircleHeart'], ['Endocrinology', 'Droplets'], ['Gastroenterology', 'Soup'],
  ['Dentistry', 'Smile'], ['Urology', 'Activity'],
];
const INSURANCES = ['NSSF', 'COOP', 'Allianz SNA', 'AXA Middle East', 'Bankers Assurance', 'GlobeMed', 'MedNet', 'Fidelity Assurance'];
const LANGUAGES = ['Arabic', 'English', 'French', 'Armenian'];
const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const GENDERS = ['Female', 'Male'];
const APPOINTMENT_STATUSES = ['pending', 'confirmed', 'declined', 'cancelled', 'completed', 'no_show'];

// upsert every name of a simple lookup table
const upsertNames = (model, field, names) =>
  Promise.all(names.map((name) => model.upsert({ where: { [field]: name }, update: {}, create: { [field]: name } })));

async function seedLookups() {
  for (const [name, icon] of SPECIALTIES) {
    await prisma.specialty.upsert({ where: { name }, update: { icon }, create: { name, icon } });
  }
  await upsertNames(prisma.insurance, 'name', INSURANCES);
  await upsertNames(prisma.language, 'name', LANGUAGES);
  await upsertNames(prisma.bloodType, 'name', BLOOD_TYPES);
  await upsertNames(prisma.gender, 'desc', GENDERS);
  await upsertNames(prisma.clinicType, 'desc', CLINIC_TYPES);
  await upsertNames(prisma.appointmentStatus, 'name', APPOINTMENT_STATUSES);
  await upsertNames(prisma.frequency, 'desc', FREQUENCIES);
  // Medicines with their allergen group. An existing row keeps what an admin set (update: {}).
  for (const [name, allergenGroup] of MEDICATIONS) {
    await prisma.medication.upsert({ where: { name }, update: {}, create: { name, allergenGroup } });
  }

  // Places are seeded only on a new database. After that, admins manage them (Admin → Places), and running
  // the seed again must not bring back a governorate or city an admin deleted.
  if (await prisma.governorate.count()) {
    // only fill in town centres that are still missing (databases created before cities had coordinates)
    for (const [governorate, cities] of Object.entries(GOVERNORATES)) {
      for (const [name, latitude, longitude] of cities) {
        await prisma.city.updateMany({ where: { name, latitude: null, governorate: { name: governorate } }, data: { latitude, longitude } });
      }
    }
    console.log('  places: kept as they are (managed in Admin → Places)');
    return;
  }
  for (const [governorate, cities] of Object.entries(GOVERNORATES)) {
    const g = await prisma.governorate.upsert({ where: { name: governorate }, update: {}, create: { name: governorate } });
    for (const [name, latitude, longitude] of cities) {
      await prisma.city.upsert({
        where: { governorateId_name: { governorateId: g.id, name } },
        update: { latitude, longitude },
        create: { governorateId: g.id, name, latitude, longitude },
      });
    }
  }
}

// The first administrator. Admins cannot sign up: this is how the first one gets an account.
async function seedAdmin() {
  const { name, email, password, phone } = config.admin;
  if (!email || !password) {
    console.warn('ADMIN_EMAIL / ADMIN_PASSWORD not set in .env – no administrator created.');
    return;
  }
  const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (existing) {
    console.log(`Administrator ${email} already exists – left unchanged.`);
    return;
  }
  await prisma.user.create({
    data: {
      fullName: name, email: email.toLowerCase(), phone, role: 'admin', status: 'active',
      emailVerified: true, emailVerifiedAt: new Date(), passwordHash: await hashPassword(password),
    },
  });
  console.log(`Administrator created: ${email}`);
}

try {
  await seedLookups();
  await seedAdmin();
  const counts = {
    specialties: await prisma.specialty.count(), governorates: await prisma.governorate.count(), cities: await prisma.city.count(),
    insurances: await prisma.insurance.count(), clinics: await prisma.clinic.count(), bloodTypes: await prisma.bloodType.count(), statuses: await prisma.appointmentStatus.count(),
  };
  console.log('Seed complete:', counts);
} finally {
  await prisma.$disconnect();
}
