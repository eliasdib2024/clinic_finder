// e2e-seed.js – resets a TEST database and fills it with the fixed accounts and records the website's automated
// browser tests (clinicfinder-web, `npm run test:e2e`) expect. Every person in it is fictional.
//
//   E2E_DATABASE_URL=postgresql://…/clinicfinder_test npm run db:e2e
//
// Safety: it only ever runs on a database whose name ends in "_test", and it never reads DATABASE_URL.
// Steps: create the database if needed → apply the migrations → empty every table → `npm run db:seed`
// (reference tables + the admin) → the test accounts below.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import pg from 'pg';

const API_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const URL_ = process.env.E2E_DATABASE_URL;
if (!URL_) { console.error('Set E2E_DATABASE_URL to a test database (its name must end in _test).'); process.exit(1); }
const dbName = new URL(URL_).pathname.slice(1);
if (!/_test$/.test(dbName)) { console.error(`Refusing to reset "${dbName}": the test database's name must end in _test.`); process.exit(1); }

// Everything below (Prisma, the seed) uses the test database
process.env.DATABASE_URL = URL_;
export const E2E_PASSWORD = 'E2e#Pass2026';
export const E2E_ADMIN = 'e2e.admin@test.clinicfinder.invalid';
const run = (cmd, args, env = {}) => {
  const r = spawnSync(cmd, args, { cwd: API_DIR, stdio: 'inherit', env: { ...process.env, ...env }, shell: process.platform === 'win32' });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed`);
};

// 1. The database itself
{
  const admin = new URL(URL_); admin.pathname = '/postgres';
  const c = new pg.Client({ connectionString: admin.toString() });
  await c.connect();
  const exists = (await c.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName])).rowCount;
  if (!exists) { await c.query(`CREATE DATABASE "${dbName}"`); console.log(`created database ${dbName}`); }
  await c.end();
}
// 2. Migrations (skip with E2E_SKIP_MIGRATE=1 when they are applied another way)
if (process.env.E2E_SKIP_MIGRATE !== '1') run('npx', ['prisma', 'migrate', 'deploy']);

// 3. Empty every table, then the normal seed (reference tables, places, medicines… and the admin)
{
  const c = new pg.Client({ connectionString: URL_ });
  await c.connect();
  const { rows } = await c.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'");
  if (rows.length) await c.query(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
  await c.end();
}
run('node', ['prisma/seed.js'], { ADMIN_NAME: 'E2E Admin', ADMIN_EMAIL: E2E_ADMIN, ADMIN_PASSWORD: E2E_PASSWORD, PRISMA_ENGINES_CHECKSUM_IGNORE_MISSING: '1' });

// 4. The test accounts
const { prisma } = await import('../src/config/prisma.js');
const { hashPassword } = await import('../src/utils/password.js');
const { saveSchedule } = await import('../src/repositories/schedule.repository.js');

const DOMAIN = '@test.clinicfinder.invalid';
const passwordHash = await hashPassword(E2E_PASSWORD);
const by = (rows, key = 'name') => Object.fromEntries(rows.map((r) => [r[key], r.id]));
const ids = {
  specialty: by(await prisma.specialty.findMany()), language: by(await prisma.language.findMany()),
  status: by(await prisma.appointmentStatus.findMany()), frequency: by(await prisma.frequency.findMany(), 'desc'),
  medication: by(await prisma.medication.findMany()), gender: by(await prisma.gender.findMany(), 'desc'),
};
const cityId = async (name) => (await prisma.city.findFirst({ where: { name } })).id;
const day = (offset) => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() + offset); return d; };
/** A weekday `offset` or more days away (doctors below work Monday–Friday) */
const workday = (offset) => { let d = day(offset); while ([0, 6].includes(d.getUTCDay())) d = new Date(d.getTime() + 864e5); return d; };
const at = (hh, mm = 0) => new Date(Date.UTC(1970, 0, 1, hh, mm));
const week = (days, start = '09:00', end = '17:00') => Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
  .map((d) => [d, { enabled: days.includes(d), start, end, breaks: [] }]));
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri'];

let phoneN = 0;
const phone = () => `+9617${String(1100000 + (phoneN++) * 7919).slice(-7)}`;

async function patient(fullName, emailName, { allergies = [], city = 'Hamra', gender = 'Female' } = {}) {
  return prisma.user.create({
    data: {
      fullName, email: `${emailName}${DOMAIN}`, phone: phone(), passwordHash, role: 'patient', status: 'active',
      emailVerified: true, emailVerifiedAt: new Date(), genderId: ids.gender[gender] ?? null,
      patient: { create: {
        onboarding: 'done', noKnownAllergies: !allergies.length, dob: new Date(Date.UTC(1990, 4, 12)), cityId: await cityId(city),
        allergies: { create: allergies.map((name) => ({ name })) },
      } },
    },
    include: { patient: true },
  }).then((u) => u.patient);
}

let license = 610000;
async function doctor(name, emailName, { specialty, city, verification = 'approved', days = WEEKDAYS, pin, gender = 'Male', fee = 50 }) {
  const fullName = `Dr. ${name}`;
  const user = await prisma.user.create({
    data: {
      fullName, email: `${emailName}${DOMAIN}`, phone: phone(), passwordHash, role: 'doctor', status: 'active',
      emailVerified: true, emailVerifiedAt: new Date(), genderId: ids.gender[gender] ?? null,
      doctor: { create: {
        specialtyId: ids.specialty[specialty], license: String(license++), cityId: await cityId(city),
        practiceName: `${fullName} Clinic`, practiceAddress: `Main street, ${city}`, practicePhone: '01 234 567',
        latitude: pin[0], longitude: pin[1], fee, experience: 10, videoConsult: true, bio: `E2E test profile – ${specialty}.`,
        verificationStatus: verification, ...(verification === 'approved' && { verificationReviewedAt: new Date() }),
        languages: { create: ['Arabic', 'English'].map((l) => ({ languageId: ids.language[l] })) },
        educations: { create: [{ degree: 'Doctor of Medicine (MD)', institution: 'American University of Beirut', year: 2012 }] },
      } },
    },
    include: { doctor: true },
  });
  if (verification === 'approved') await saveSchedule(user.doctor.id, { schedule: week(days), slotLength: 30, autoConfirm: false, blockedDates: [] });
  return user.doctor;
}

async function visit(p, d, date, time, status, reason = 'Consultation') {
  return prisma.appointment.create({
    data: { patientId: p.id, doctorId: d.id, date, time, duration: 30, statusId: ids.status[status], reason,
      history: { create: { statusId: ids.status[status], note: 'E2E test data' } } },
  });
}

// Patients
const rana = await patient('Rana Khoury', 'rana', { allergies: ['Penicillin'] });          // the "Patient" account
const nadine = await patient('Nadine Khalil', 'nadine');                                   // gets suspended by a test
const omar = await patient('Omar Itani', 'omar', { gender: 'Male' });
const hiba = await patient('Hiba Darwish', 'hiba');
await patient('Reset Tester', 'reset.me');                                                  // changes its password in a test
// The language and layout tests save French / Arabic to the account, so they get accounts of their own
const lea = await patient('Lea Martin', 'lang.patient');
await patient('Layout English', 'layout.en');
await patient('Layout Arabic', 'layout.ar');
// The sign-in session tests sign these in and out, so no other test loses its session
await patient('Session Tester', 'session.patient');
await patient('Session Browser', 'session.web');
await prisma.user.create({ data: { fullName: 'E2E Admin Arabic', email: `admin.ar${DOMAIN}`, phone: phone(), passwordHash, role: 'admin', status: 'active', emailVerified: true, emailVerifiedAt: new Date() } });

// Approved doctors
const karim = await doctor('Karim Nassar', 'karim', { specialty: 'General Practice', city: 'Hamra', pin: [33.8965, 35.4823] });   // the "Doctor" account
const lina = await doctor('Lina Khoury', 'lina', { specialty: 'Dermatology', city: 'Verdun', pin: [33.8797, 35.4840], gender: 'Female' });
const rami = await doctor('Rami Haddad', 'rami', { specialty: 'Cardiology', city: 'Achrafieh', pin: [33.8869, 35.5203] });
await doctor('Hadi Saab', 'hadi', { specialty: 'Cardiology', city: 'Sidon', pin: [33.5606, 35.3756] });
await doctor('Layla Haddad', 'lang.doctor', { specialty: 'General Practice', city: 'Hamra', pin: [33.8960, 35.4830], gender: 'Female' });
// Applications waiting for the admin
for (const [name, email, specialty, city] of [['Sana Itani', 'sana', 'Pediatrics', 'Hamra'], ['Jad Moussawi', 'jad', 'Neurology', 'Tripoli'], ['Elie Haddad', 'elie', 'Orthopedics', 'Zahle']]) {
  await doctor(name, email, { specialty, city, verification: 'pending', pin: [33.85, 35.9] });
}

// Dr. Karim Nassar: two requests to accept / decline, and Rana as a patient he has already seen
await visit(omar, karim, workday(3), at(10), 'pending', 'Persistent cough for two weeks');
await visit(hiba, karim, workday(4), at(11), 'pending', 'Annual check-up');
await visit(rana, karim, day(-20), at(9), 'completed', 'Sore throat');
// Dr. Rami Haddad: one request the validation test opens (and never sends)
await visit(omar, rami, workday(7), at(14), 'pending', 'Follow-up after blood tests');
// Rana: an upcoming confirmed visit with Dr. Rami Haddad (rescheduled, then cancelled by a test)…
await visit(rana, rami, workday(5), at(10), 'confirmed', 'Palpitations when climbing stairs');
// …and a past visit with a prescription (Azithromycin) to open, print and verify
const past = await visit(rana, rami, day(-10), at(9, 30), 'completed', 'Bronchitis');
await prisma.prescription.create({
  data: {
    code: 'RX-E2E1-01', doctorId: rami.id, patientId: rana.id, appointmentId: past.id, date: day(-10), diagnosis: 'Acute bronchitis',
    items: { create: [{ medicationId: ids.medication['Azithromycin 500 mg'] ?? null, medicationName: 'Azithromycin 500 mg', dose: '1 tablet',
      frequencyId: ids.frequency['Once daily'], duration: '3 days', instructions: 'After a meal' }] },
  },
});
await visit(lea, lina, workday(6), at(15), 'confirmed', 'Skin check');   // "Prochain rendez-vous" on the French dashboard
void nadine;

console.log(`\nE2E data ready in ${dbName}. Every account's password: ${E2E_PASSWORD}`);
console.log(`  admin   ${E2E_ADMIN}`);
console.log(`  patient rana${DOMAIN} (allergic to penicillin) · doctor karim${DOMAIN}`);
await prisma.$disconnect();
