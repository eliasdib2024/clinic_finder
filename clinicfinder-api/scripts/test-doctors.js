// test-doctors.js – fictional, ready-to-book doctors for testing the website locally.
//
//   npm run test-doctors:add       creates them (skips any that already exist)
//   npm run test-doctors:reviews   adds test patients with completed visits and their reviews of those doctors
//   npm run test-doctors:remove    deletes every test account again, with their visits, prescriptions and reviews
//
// Every test account has an email ending in @test.clinicfinder.invalid and a bio starting with "[Test profile]".
// They are approved and their email is confirmed, so they appear in "Find a doctor" and can be booked.
// Remove them before the website goes public: the people are invented.
import { prisma } from '../src/config/prisma.js';
import { hashPassword } from '../src/utils/password.js';
import { saveSchedule } from '../src/repositories/schedule.repository.js';
import { recomputeDoctorRating, removeReviewNotifications, REVIEW_FOR_NOTIFICATION } from '../src/repositories/reviews.repository.js';

export const TEST_DOMAIN = '@test.clinicfinder.invalid';
const PASSWORD = 'Doctor@Test2026';

const week = (days, start, end, lunch = true) => Object.fromEntries(
  ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, {
    enabled: days.includes(d), start, end, breaks: lunch && days.includes(d) && end > '14:00' ? [{ start: '13:00', end: '14:00' }] : [],
  }]),
);
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri'];

// clinic: a real clinic's name (from the OpenStreetMap import), or { governorate } = the first hospital there,
// or null = own practice at `pin` in `city`.
const DOCTORS = [
  { name: 'Karim Haddad', gender: 'Male', specialty: 'Cardiology', clinic: 'Clemenceau Medical Center', fee: 80, exp: 15, langs: ['Arabic', 'English', 'French'], ins: ['NSSF', 'AXA Middle East', 'GlobeMed'], schedule: week([...WEEKDAYS, 'sat'], '09:00', '17:00') },
  { name: 'Lina Khoury', gender: 'Female', specialty: 'Dermatology', clinic: 'Saint George Hospital', fee: 70, exp: 9, langs: ['Arabic', 'English'], ins: ['GlobeMed', 'MedNet'], schedule: week(WEEKDAYS, '10:00', '18:00'), video: true },
  { name: 'Rami Saade', gender: 'Male', specialty: 'General Practice', clinic: null, city: 'Verdun', pin: [33.8829, 35.4862], address: 'Rashid Karami Street, Bldg 12, 1st floor', phone: '+9611800112', fee: 40, exp: 7, langs: ['Arabic', 'English'], ins: ['NSSF', 'COOP', 'Fidelity Assurance'], schedule: week([...WEEKDAYS, 'sat'], '08:00', '16:00'), video: true },
  { name: 'Maya Nassar', gender: 'Female', specialty: 'Pediatrics', clinic: 'Bellevue Medical Center', fee: 55, exp: 12, langs: ['Arabic', 'French', 'English'], ins: ['NSSF', 'Allianz SNA', 'GlobeMed'], schedule: week(WEEKDAYS, '09:00', '17:00') },
  { name: 'Serge Kassabian', gender: 'Male', specialty: 'Ophthalmology', clinic: 'Abou Jaoudeh Hospital', fee: 65, exp: 20, langs: ['Arabic', 'English', 'Armenian'], ins: ['NSSF', 'AXA Middle East'], schedule: week(['mon', 'wed', 'thu', 'sat'], '09:00', '15:00') },
  { name: 'Rania Fares', gender: 'Female', specialty: 'Ear, Nose & Throat', clinic: 'Notre Dame University Hospital', fee: 60, exp: 8, langs: ['Arabic', 'French'], ins: ['NSSF', 'COOP', 'GlobeMed'], schedule: week(WEEKDAYS, '10:00', '18:00') },
  { name: 'Walid Daher', gender: 'Male', specialty: 'Dentistry', clinic: null, city: 'Tripoli', pin: [34.4361, 35.8395], address: 'Azmi Street, Dabbous Bldg, 2nd floor', phone: '+9616432210', fee: 45, exp: 17, langs: ['Arabic', 'English'], ins: ['COOP', 'MedNet'], schedule: week([...WEEKDAYS, 'sat'], '09:00', '17:00') },
  { name: 'Hala Karam', gender: 'Female', specialty: 'Gynecology & Obstetrics', clinic: 'Nini Hospital', fee: 75, exp: 14, langs: ['Arabic', 'French', 'English'], ins: ['NSSF', 'Bankers Assurance', 'GlobeMed'], schedule: week(WEEKDAYS, '09:00', '17:00') },
  { name: 'Youssef Hamdan', gender: 'Male', specialty: 'Orthopedics', clinic: 'Hammoud Hospital University Medical Center', fee: 85, exp: 18, langs: ['Arabic', 'English'], ins: ['NSSF', 'AXA Middle East', 'Bankers Assurance'], schedule: week(WEEKDAYS, '08:30', '16:30') },
  { name: 'Samar Zein', gender: 'Female', specialty: 'Endocrinology', clinic: 'Nabatieh Governmental Hospital', fee: 50, exp: 6, langs: ['Arabic', 'English'], ins: ['NSSF', 'COOP'], schedule: week(['mon', 'tue', 'thu', 'sat'], '09:00', '15:00'), video: true },
  { name: 'Antoine Ghanem', gender: 'Male', specialty: 'Neurology', clinic: { governorate: 'Bekaa' }, fee: 90, exp: 21, langs: ['Arabic', 'French', 'English'], ins: ['NSSF', 'Allianz SNA', 'Fidelity Assurance'], schedule: week(WEEKDAYS, '09:00', '17:00') },
  { name: 'Rima Younes', gender: 'Female', specialty: 'General Practice', clinic: { governorate: 'Baalbek-Hermel' }, fee: 30, exp: 9, langs: ['Arabic'], ins: ['NSSF', 'COOP'], schedule: week([...WEEKDAYS, 'sat'], '08:00', '14:00', false) },
];

const BIO = {
  Cardiology: 'Cardiologist focused on hypertension, heart rhythm and prevention.',
  Dermatology: 'Dermatologist treating acne, eczema and skin cancer screening.',
  'General Practice': 'Family physician for check-ups, chronic disease follow-up and same-week visits.',
  Pediatrics: 'Paediatrician caring for newborns to teenagers: growth, vaccines and common illnesses.',
  Ophthalmology: 'Ophthalmologist for eye exams, cataract and glaucoma follow-up.',
  'Ear, Nose & Throat': 'ENT specialist for sinusitis, hearing and voice problems.',
  Dentistry: 'Dentist offering check-ups, fillings and root-canal treatment.',
  'Gynecology & Obstetrics': 'Gynaecologist for pregnancy follow-up and women’s health check-ups.',
  Orthopedics: 'Orthopaedic surgeon for sports injuries, joint and back pain.',
  Endocrinology: 'Endocrinologist for diabetes, thyroid and hormonal disorders.',
  Neurology: 'Neurologist for migraines, epilepsy and neuropathy.',
};
const SCHOOLS = ['American University of Beirut', 'Saint Joseph University', 'Lebanese University', 'University of Balamand', 'Lebanese American University'];

const emailOf = (name) => `${name.toLowerCase().replace(/[^a-z]+/g, '.')}${TEST_DOMAIN}`;

async function lookup() {
  const by = (rows, key = 'name') => Object.fromEntries(rows.map((r) => [r[key], r.id]));
  return {
    specialty: by(await prisma.specialty.findMany()),
    language: by(await prisma.language.findMany()),
    insurance: by(await prisma.insurance.findMany()),
    gender: by(await prisma.gender.findMany(), 'desc'),
  };
}

async function findClinic(ref) {
  if (typeof ref === 'string') return prisma.clinic.findFirst({ where: { name: ref, latitude: { not: null } } });
  return prisma.clinic.findFirst({
    where: { latitude: { not: null }, clinicType: { desc: 'Hospital' }, city: { governorate: { name: ref.governorate } } },
    orderBy: { id: 'asc' },
  });
}

/** A 6-digit license number nobody uses yet */
async function freeLicense(start) {
  for (let n = start; ; n++) if (!(await prisma.doctor.count({ where: { license: String(n) } }))) return String(n);
}

async function add() {
  const ids = await lookup();
  const passwordHash = await hashPassword(PASSWORD);
  let created = 0;
  for (const [i, t] of DOCTORS.entries()) {
    const email = emailOf(t.name);
    if (await prisma.user.findUnique({ where: { email } })) { console.log(`  = ${t.name} already exists`); continue; }
    const clinic = t.clinic ? await findClinic(t.clinic) : null;
    if (t.clinic && !clinic) { console.log(`  ! ${t.name}: clinic not found (run npm run clinics:import) – skipped`); continue; }
    const city = clinic ? { id: clinic.cityId } : await prisma.city.findFirst({ where: { name: t.city } });
    const fullName = `Dr. ${t.name}`;
    const user = await prisma.user.create({
      data: {
        fullName, email, phone: `+9617${String(1000000 + i * 7919).slice(-7)}`, passwordHash, role: 'doctor', status: 'active',
        emailVerified: true, emailVerifiedAt: new Date(), genderId: ids.gender[t.gender] ?? null,
        doctor: {
          create: {
            specialtyId: ids.specialty[t.specialty], license: await freeLicense(990000 + i * 13), cityId: city.id, clinicId: clinic?.id ?? null,
            practiceName: clinic ? clinic.name : `${fullName} Clinic`, practiceAddress: clinic ? (clinic.address || '') : t.address,
            practicePhone: clinic ? null : t.phone, latitude: clinic ? null : t.pin[0], longitude: clinic ? null : t.pin[1],
            fee: t.fee, experience: t.exp, videoConsult: !!t.video,
            bio: `[Test profile] ${BIO[t.specialty]}`,
            verificationStatus: 'approved', verificationReviewedAt: new Date(),
            languages: { create: t.langs.map((l) => ({ languageId: ids.language[l] })) },
            insurances: { create: t.ins.map((n) => ({ insuranceId: ids.insurance[n] })) },
            educations: { create: [{ degree: 'Doctor of Medicine (MD)', institution: SCHOOLS[i % SCHOOLS.length], year: 2026 - t.exp - 4 }] },
          },
        },
      },
      include: { doctor: true },
    });
    await saveSchedule(user.doctor.id, { schedule: t.schedule, slotLength: 30, autoConfirm: i % 3 === 0, blockedDates: [] });
    created++;
    console.log(`  + ${fullName} – ${t.specialty} – ${clinic ? clinic.name : `own practice, ${t.city}`}`);
  }
  console.log(`\n${created} test doctor(s) created. Sign in as any of them with password ${PASSWORD}`);
  console.log(`  e.g. ${emailOf(DOCTORS[0].name)}`);
}

// ---------------------------------------------------------------- reviews

// Fictional patients who write the reviews (they also get a completed visit with each doctor they rate)
const PATIENTS = ['Nadine Khalil', 'Georges Abi Saab', 'Hiba Darwish', 'Omar Itani', 'Sarah Bou Khalil',
  'Tony Hanna', 'Lara Fakhoury', 'Ali Hammoud', 'Rana Saleh', 'Christelle Nehme'];

// doctor → [patient index, stars, comment (or null = stars only), days ago]
const REVIEWS = {
  'Karim Haddad': [
    [0, 5, 'Very thorough. He explained my ECG results clearly and adjusted my treatment.', 6],
    [1, 5, 'Excellent cardiologist, on time and very professional.', 18],
    [2, 4, 'Good doctor, but the wait at the clinic was about 30 minutes.', 33],
    [3, 5, null, 47],
    [4, 4, 'Médecin attentif, rendez-vous facile à obtenir.', 60],
  ],
  'Lina Khoury': [
    [5, 5, 'My acne improved a lot after two visits. Very kind.', 9],
    [6, 4, 'Good advice and a clear treatment plan.', 25],
    [7, 3, 'The consultation felt a bit rushed.', 41],
  ],
  'Rami Saade': [
    [8, 5, 'دكتور ممتاز ومتعاون جدًا، أنصح به.', 4],
    [9, 5, 'Easy to reach in Verdun, short wait, very friendly.', 15],
    [0, 4, null, 28],
    [3, 4, 'Good GP for the whole family.', 52],
  ],
  'Maya Nassar': [
    [1, 5, 'Wonderful with children, my son was not scared at all.', 7],
    [4, 5, 'Patient and gentle, answered all our questions.', 21],
    [6, 5, null, 36],
    [8, 4, 'Very good paediatrician, the clinic is busy on Mondays.', 58],
  ],
  'Serge Kassabian': [
    [2, 4, 'Careful eye exam and good explanations.', 12],
    [5, 2, 'Had to wait more than an hour past my appointment time.', 40],
  ],
  'Rania Fares': [
    [7, 5, 'Finally solved my chronic sinusitis. Thank you!', 10],
    [9, 4, 'Très professionnelle, explications claires.', 30],
  ],
  'Walid Daher': [
    [0, 5, 'Painless filling, very modern clinic.', 5],
    [2, 4, null, 19],
    [6, 5, 'Best dentist I have had in Tripoli.', 44],
  ],
  'Hala Karam': [
    [4, 5, 'She followed my whole pregnancy, always reassuring and available.', 14],
    [8, 4, 'Good follow-up, appointments sometimes run late.', 39],
  ],
  'Youssef Hamdan': [
    [1, 4, 'Helped my knee recover without surgery.', 11],
    [3, 3, 'Competent, but did not take much time to explain.', 26],
    [9, 5, null, 50],
  ],
  'Samar Zein': [
    [5, 5, 'My diabetes is finally under control. Clear diet advice.', 8],
  ],
  'Antoine Ghanem': [
    [7, 4, 'Good neurologist, the tests he ordered found the cause of my migraines.', 17],
    [2, 1, 'Appointment was cancelled twice without notice.', 45],
  ],
  // Dr. Rima Younes: no reviews on purpose – shows how a new doctor looks ("New on ClinicFinder")
};

const daysAgo = (n) => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() - n); return d; };

async function addReviews() {
  const status = await prisma.appointmentStatus.findUnique({ where: { name: 'completed' } });
  const city = await prisma.city.findFirst({ where: { name: 'Hamra' } });
  const passwordHash = await hashPassword(PASSWORD.replace('Doctor', 'Patient'));

  // 1. Test patients (health profile done, so they can use the app)
  const patients = [];
  for (const [i, name] of PATIENTS.entries()) {
    const email = emailOf(name);
    const user = await prisma.user.findUnique({ where: { email }, include: { patient: true } })
      ?? await prisma.user.create({
        data: {
          fullName: name, email, phone: `+9617${String(2000000 + i * 4243).slice(-7)}`, passwordHash, role: 'patient', status: 'active',
          emailVerified: true, emailVerifiedAt: new Date(),
          patient: { create: { onboarding: 'done', noKnownAllergies: true, dob: new Date(Date.UTC(1975 + i * 2, i % 12, 10)), cityId: city.id } },
        },
        include: { patient: true },
      });
    patients.push(user.patient);
  }

  // 2. A completed visit with each doctor they rate, then the review; 3. the doctors' scores
  let written = 0;
  for (const [doctorName, list] of Object.entries(REVIEWS)) {
    const doctor = await prisma.doctor.findFirst({ where: { user: { email: emailOf(doctorName) } } });
    if (!doctor) { console.log(`  ! ${doctorName} not found – run npm run test-doctors:add first`); continue; }
    for (const [p, rating, comment, ago] of list) {
      const patientId = patients[p].id;
      const visitDay = daysAgo(ago + 1);
      const hasVisit = await prisma.appointment.count({ where: { patientId, doctorId: doctor.id, statusId: status.id } });
      if (!hasVisit) {
        await prisma.appointment.create({
          data: { patientId, doctorId: doctor.id, date: visitDay, time: new Date(Date.UTC(1970, 0, 1, 9 + (p % 7), 0)), duration: 30, statusId: status.id, reason: 'Consultation' },
        });
      }
      const at = new Date(daysAgo(ago).getTime() + (10 + p) * 3600e3);
      await prisma.review.upsert({
        where: { patientId_doctorId: { patientId, doctorId: doctor.id } },
        create: { patientId, doctorId: doctor.id, rating, comment, createdAt: at, updatedAt: at },
        update: { rating, comment },
      });
      written++;
    }
    const score = await prisma.$transaction((tx) => recomputeDoctorRating(tx, doctor.id));
    console.log(`  ★ Dr. ${doctorName.padEnd(18)} ${score.rating.toFixed(1)} (${score.reviewsCount} review${score.reviewsCount === 1 ? '' : 's'})`);
  }
  console.log(`\n${written} review(s) by ${patients.length} test patients.`);
  console.log(`Sign in as a test patient with password ${PASSWORD.replace('Doctor', 'Patient')}, e.g. ${emailOf(PATIENTS[0])}`);
}

async function remove() {
  const users = await prisma.user.findMany({ where: { email: { endsWith: TEST_DOMAIN } }, include: { doctor: true, patient: true } });
  const doctorIds = users.map((u) => u.doctor?.id).filter(Boolean);
  const patientIds = users.map((u) => u.patient?.id).filter(Boolean);
  await prisma.$transaction(async (tx) => {
    const mine = { OR: [{ doctorId: { in: doctorIds } }, { patientId: { in: patientIds } }] };
    // Reviews written by test patients about real doctors: remove them, the doctors' notifications about them,
    // and fix those doctors' scores
    const onReal = await tx.review.findMany({ where: { patientId: { in: patientIds }, doctorId: { notIn: doctorIds } }, select: REVIEW_FOR_NOTIFICATION });
    const touched = onReal.map((r) => r.doctorId);
    await removeReviewNotifications(tx, onReal);
    await tx.review.deleteMany({ where: mine });
    for (const id of new Set(touched)) await recomputeDoctorRating(tx, id);
    await tx.prescription.deleteMany({ where: mine });
    await tx.appointment.deleteMany({ where: mine });
    await tx.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
  });
  console.log(`${users.length} test account(s) removed.`);
}

const cmd = process.argv[2];
try {
  if (cmd === 'add') await add();
  else if (cmd === 'reviews') await addReviews();
  else if (cmd === 'remove') await remove();
  else console.log('Usage: node scripts/test-doctors.js add | reviews | remove');
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
