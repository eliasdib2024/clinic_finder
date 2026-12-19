// npm run db:check – is the database in step with this code?
//   1. every migration folder is applied (and nothing failed half-way)
//   2. the generated Prisma client can read every table (a stale client fails here)
//   3. the reference data the app needs is there (npm run db:seed)
// Exit code 1 when something needs fixing, with the command to run.
import { readdirSync } from 'node:fs';
import { prisma } from '../src/config/prisma.js';

let problems = 0;
const ok = (msg) => console.log(`  ✔ ${msg}`);
const bad = (msg, fix) => { problems++; console.log(`  ✘ ${msg}${fix ? `\n      → ${fix}` : ''}`); };

console.log('\nMigrations');
const folders = readdirSync(new URL('../prisma/migrations/', import.meta.url), { withFileTypes: true })
  .filter((d) => d.isDirectory()).map((d) => d.name).sort();
let applied = [];
try {
  applied = await prisma.$queryRaw`SELECT migration_name, finished_at, rolled_back_at FROM _prisma_migrations ORDER BY migration_name`;
} catch { bad('No _prisma_migrations table – the tables were never created', 'npx prisma migrate dev'); }
for (const name of folders) {
  const row = applied.find((r) => r.migration_name === name && !r.rolled_back_at);
  if (!row) bad(`${name} is not applied`, 'npx prisma migrate dev   (then npx prisma generate)');
  else if (!row.finished_at) bad(`${name} started but did not finish`, 'npx prisma migrate status – then fix and run npx prisma migrate resolve');
  else ok(name);
}
for (const r of applied) if (!folders.includes(r.migration_name)) bad(`${r.migration_name} is in the database but not in prisma/migrations`, 'copy the missing migration folder, or recreate the database');

console.log('\nTables (read through the generated Prisma client)');
const models = ['user', 'patient', 'doctor', 'specialty', 'insurance', 'language', 'bloodType', 'gender', 'governorate', 'city', 'clinicType', 'clinic',
  'workingHours', 'blockedDate', 'appointmentStatus', 'appointment', 'appointmentHistory', 'frequency', 'medication', 'prescription', 'prescriptionItem',
  'notification', 'activityLog'];
const counts = {};
for (const m of models) {
  try { counts[m] = await prisma[m].count(); ok(`${m.padEnd(19)} ${counts[m]}`); } catch (e) {
    bad(`${m}: ${e.message.split('\n').find((l) => l.trim()) ?? e.message}`, 'npx prisma generate   (or apply the missing migration)');
  }
}
try {
  await prisma.city.findFirst({ select: { latitude: true } });
  await prisma.clinic.findFirst({ select: { osmId: true, openingHours: true } });
  ok('location columns (cities, clinics, doctors) are readable');
} catch { bad('Location columns are missing from the client or the database', 'npx prisma migrate dev && npx prisma generate'); }

console.log('\nReference data');
const need = { specialty: 1, insurance: 1, language: 1, bloodType: 8, gender: 2, governorate: 8, city: 1, clinicType: 5, appointmentStatus: 6, frequency: 1, medication: 1 };
for (const [m, min] of Object.entries(need)) {
  if (counts[m] === undefined) continue;
  if (counts[m] < min) bad(`${m}: ${counts[m]} rows (expected at least ${min})`, 'npm run db:seed'); else ok(`${m} ok`);
}
const statuses = (await prisma.appointmentStatus.findMany().catch(() => [])).map((s) => s.name);
const missing = ['pending', 'confirmed', 'declined', 'cancelled', 'completed', 'no_show'].filter((s) => !statuses.includes(s));
if (missing.length) bad(`appointment statuses missing: ${missing.join(', ')}`, 'npm run db:seed'); else ok('all 6 appointment statuses');
const noCoords = await prisma.city.count({ where: { latitude: null } }).catch(() => null);
if (noCoords) bad(`${noCoords} cities have no coordinates`, 'npm run db:seed'); else if (noCoords === 0) ok('every city has coordinates');
if (await prisma.user.count({ where: { role: 'admin' } }).catch(() => 0)) ok('an administrator account exists');
else bad('No administrator account', 'npm run db:seed   (uses ADMIN_EMAIL / ADMIN_PASSWORD from .env)');
if (counts.clinic === 0) console.log('  ! no clinics yet – optional: npm run clinics:import (see README)');

const [{ tz }] = await prisma.$queryRaw`SELECT current_setting('TimeZone') AS tz`;
console.log(`\nDatabase time zone: ${tz} (timestamps are stored in UTC; the app uses Asia/Beirut for "today")`);

await prisma.$disconnect();
console.log(problems ? `\n${problems} problem(s) – run the commands shown above.` : '\nEverything is up to date.');
process.exit(problems ? 1 : 0);
