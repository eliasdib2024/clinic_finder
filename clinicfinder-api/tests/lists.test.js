// lists.test.js – pagination, searching, filtering and sorting are done by the server, for every list.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, start, stop, call, login, assertError, assertPage, sorted, DOMAIN, FIX } from './helpers.js';

const N_APPTS = 26;      // fixture visits for Dr. Karim
const N_CLINICS = 23;    // fixture clinics (7 without a map pin)

describe('server-side lists', { skip: SKIP }, () => {
  let prisma; let t; let ids; let time;
  before(async () => {
    prisma = await start();
    time = await import('../src/utils/time.js');
    t = { rana: await login('rana'), omar: await login('omar'), karim: await login('karim'), rami: await login('rami'), admin: await login('e2e.admin') };
    const user = (e) => prisma.user.findFirst({ where: { email: `${e}${DOMAIN}` }, include: { patient: true, doctor: true } });
    const [karim, rami, rana, omar, hiba, nadine] = await Promise.all(['karim', 'rami', 'rana', 'omar', 'hiba', 'nadine'].map(user));
    ids = { karim: karim.doctor.id, rami: rami.doctor.id, ranaUser: rana.id, omarUser: omar.id, hibaUser: hiba.id };
    const status = Object.fromEntries((await prisma.appointmentStatus.findMany()).map((s) => [s.name, s.id]));

    // Fixture visits for Dr. Karim: past and future, every status, both types, four patients
    const patients = [rana.patient, omar.patient, hiba.patient, nadine.patient];
    const statuses = ['completed', 'cancelled', 'declined', 'no_show', 'pending', 'confirmed'];
    const today = time.todayISO();
    for (let i = 0; i < N_APPTS; i++) {
      const offset = i < 14 ? -(i + 1) * 2 : i - 13;             // 14 in the past, 12 to come
      const s = offset < 0 ? statuses[i % 4] : statuses[4 + (i % 2)];
      await prisma.appointment.create({ data: {
        patientId: patients[i % 4].id, doctorId: karim.doctor.id, date: time.toDbDate(time.addDays(today, offset)),
        time: time.toDbTime(`${String(8 + (i % 9)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`), duration: 30,
        type: i % 3 === 0 ? 'video' : 'in_person', statusId: status[s], reason: `${FIX} visit ${String(i).padStart(2, '0')} ${i % 5 === 0 ? 'migraine' : 'check-up'}`,
      } });
    }
    // Fixture clinics in two governorates
    const [type, hamra, tripoli] = await Promise.all([prisma.clinicType.findFirst(), prisma.city.findFirst({ where: { name: 'Hamra' } }), prisma.city.findFirst({ where: { name: 'Tripoli' } })]);
    for (let i = 0; i < N_CLINICS; i++) {
      const pinned = i % 3 !== 0 || i > 20;
      await prisma.clinic.create({ data: {
        name: `${FIX} Clinic ${String.fromCharCode(65 + (i % 26))}${i}`, clinicTypeId: type.id, cityId: i % 2 ? tripoli.id : hamra.id, address: `Street ${i}`,
        ...(pinned && { latitude: i % 2 ? 34.43 : 33.89, longitude: i % 2 ? 35.83 : 35.48 }),
      } });
    }
  });
  after(async () => {
    await prisma.appointment.deleteMany({ where: { reason: { startsWith: FIX } } });
    await prisma.clinic.deleteMany({ where: { name: { startsWith: FIX } } });
    await stop();
  });

  // ------------------------------------------------------------------ appointments
  describe('GET /appointments (doctor)', () => {
    const get = (q) => call('GET', `/appointments?${q}`, { token: t.karim });
    let total;
    before(async () => { total = (await get('pageSize=1')).body.total; });

    test('first, middle and last page; metadata', async () => {
      assert.ok(total >= N_APPTS);
      const pages = Math.ceil(total / 5);
      const first = await get('pageSize=5&page=1');
      assertPage(assert, first.body, { page: 1, pageSize: 5, total });
      const middle = await get('pageSize=5&page=2');
      assertPage(assert, middle.body, { page: 2, pageSize: 5, total });
      const last = await get(`pageSize=5&page=${pages}`);
      assertPage(assert, last.body, { page: pages, pageSize: 5, total });
      assert.equal(last.body.pagination.hasNextPage, false);
      // no record appears on two pages, and together the pages hold every record exactly once
      const all = [];
      for (let p = 1; p <= pages; p++) all.push(...(await get(`pageSize=5&page=${p}`)).body.items.map((a) => a.id));
      assert.equal(new Set(all).size, total);
      assert.equal(all.length, total);
    });
    test('`limit` is accepted as the page size', async () => {
      const r = await get('limit=3&page=2');
      assertPage(assert, r.body, { page: 2, pageSize: 3, total });
    });
    test('a page past the end is empty, with the real totals', async () => {
      const r = await get('pageSize=10&page=999');
      assert.equal(r.status, 200);
      assert.deepEqual(r.body.items, []);
      assert.equal(r.body.pagination.total, total);
      assert.equal(r.body.pagination.hasNextPage, false);
      assert.equal(r.body.pagination.hasPreviousPage, true);
    });
    test('invalid page and page size are refused; 100 is the most', async () => {
      for (const q of ['page=0', 'page=-1', 'page=abc', 'page=1.5', 'pageSize=0', 'pageSize=101', 'limit=500']) {
        assertError(assert, await get(q), 422, 'APPOINTMENT_INVALID_QUERY');
      }
      const max = await get('pageSize=100');
      assert.equal(max.status, 200);
      assert.equal(max.body.pagination.pageSize, 100);
    });
    test('search: exact, partial, any case, no results, empty, special characters', async () => {
      const exact = await get('q=Rana%20Khoury&pageSize=100');
      assert.ok(exact.body.total > 0 && exact.body.items.every((a) => a.patient.name === 'Rana Khoury'));
      const partial = await get('q=khou&pageSize=100');
      assert.equal(partial.body.total, exact.body.total);
      const upper = await get('q=MIGRAINE&pageSize=100');
      assert.equal(upper.body.total, 6);   // visits 0, 5, 10, 15, 20, 25
      assert.ok(upper.body.items.every((a) => /migraine/.test(a.reason)));
      assert.equal((await get('q=zzzz-nothing')).body.total, 0);
      assert.equal((await get('q=')).body.total, total);
      for (const s of ['%25', '_', '%5C', "'%20OR%201=1--"]) assert.equal((await get(`q=${s}`)).body.total, 0, `q=${s}`);
    });
    test('filters: status, several statuses, type, date range, patient – alone and together', async () => {
      const pending = await get('status=pending&pageSize=100');
      assert.ok(pending.body.items.every((a) => a.status === 'pending'));
      const two = await get('status=completed,no-show&pageSize=100');
      assert.ok(two.body.items.every((a) => ['completed', 'no-show'].includes(a.status)));
      assert.equal(two.body.total, two.body.counts.byStatus.completed + two.body.counts.byStatus['no-show']);
      const video = await get('type=video&pageSize=100');
      assert.ok(video.body.total > 0 && video.body.items.every((a) => a.type === 'video'));
      const today = time.todayISO();
      const from = time.addDays(today, -10); const to = time.addDays(today, 5);
      const range = await get(`dateFrom=${from}&dateTo=${to}&pageSize=100`);
      assert.ok(range.body.total > 0 && range.body.items.every((a) => a.date >= from && a.date <= to));
      const omar = await get(`patientId=${ids.omarUser}&pageSize=100`);
      assert.ok(omar.body.total > 0 && omar.body.items.every((a) => a.patient.name === 'Omar Itani'));
      // everything at once, with search and pages
      const combo = await get(`patientId=${ids.omarUser}&status=pending,confirmed&dateFrom=${today}&q=fix&sortBy=date&order=asc&pageSize=2&page=1`);
      assert.equal(combo.status, 200);
      assert.ok(combo.body.items.every((a) => a.patient.name === 'Omar Itani' && ['pending', 'confirmed'].includes(a.status) && a.date >= today));
      assertPage(assert, combo.body, { page: 1, pageSize: 2 });
    });
    test('invalid filter values are refused', async () => {
      for (const q of ['status=done', 'type=phone', 'date=2026-13-40', 'dateFrom=2026-12-10&dateTo=2026-12-01', 'scope=later', 'patientId=x']) {
        assertError(assert, await get(q), 422, 'APPOINTMENT_INVALID_QUERY');
      }
    });
    test('sorting: date both ways, created date, status, upcomingFirst; invalid sort fields refused', async () => {
      const key = (a) => `${a.date}T${a.time}`;
      assert.ok(sorted((await get('sortBy=date&order=asc&pageSize=100')).body.items.map(key), 'asc'));
      assert.ok(sorted((await get('sortBy=date&order=desc&pageSize=100')).body.items.map(key), 'desc'));
      assert.ok(sorted((await get('sortBy=createdAt&order=desc&pageSize=100')).body.items.map((a) => a.createdAt), 'desc'));
      const byStatus = (await get('sortBy=status&order=asc&pageSize=100')).body.items.map((a) => a.status.replace('-', '_'));
      assert.ok(sorted(byStatus, 'asc'));
      const smart = (await get('sortBy=upcomingFirst&pageSize=100')).body.items;
      const today = time.todayISO();
      const split = smart.findIndex((a) => a.date < today);
      const coming = smart.slice(0, split); const past = smart.slice(split);
      assert.ok(coming.every((a) => a.date >= today) && past.every((a) => a.date < today));
      assert.ok(sorted(coming.map(key), 'asc') && sorted(past.map(key), 'desc'));
      // sorting holds across pages: page 2 continues where page 1 stopped
      const p1 = (await get('sortBy=date&order=asc&pageSize=4&page=1')).body.items.map(key);
      const p2 = (await get('sortBy=date&order=asc&pageSize=4&page=2')).body.items.map(key);
      assert.ok(sorted([...p1, ...p2], 'asc'));
      for (const q of ['sortBy=appointment_id', 'sortBy=date;DROP%20TABLE%20users', 'order=up']) assertError(assert, await get(q), 422, 'APPOINTMENT_INVALID_QUERY');
    });
    test('scopes and tab counts agree with the old rules (12 hours of grace after a visit ends)', async () => {
      const r = await get('pageSize=1');
      const rows = await prisma.appointment.findMany({ where: { doctorId: ids.karim }, include: { status: true } });
      const isUp = (a) => ['pending', 'confirmed'].includes(a.status.name)
        && time.minutesUntil(time.fromDbDate(a.date), time.fromDbTime(a.time)) + a.duration > -12 * 60;
      const cancelled = (a) => ['cancelled', 'declined'].includes(a.status.name);
      assert.equal(r.body.counts.byScope.upcoming, rows.filter(isUp).length);
      assert.equal(r.body.counts.byScope.past, rows.filter((a) => !isUp(a) && !cancelled(a)).length);
      assert.equal(r.body.counts.byScope.cancelled, rows.filter(cancelled).length);
      assert.equal(r.body.counts.all, rows.length);
      const up = await get('scope=upcoming&pageSize=100');
      assert.equal(up.body.total, rows.filter(isUp).length);
      assert.ok(sorted(up.body.items.map((a) => `${a.date}T${a.time}`), 'asc'));   // soonest first by default
    });
  });

  describe('GET /appointments – permissions', () => {
    test('a patient only ever sees their own visits, whatever the filters', async () => {
      const r = await call('GET', `/appointments?pageSize=100&patientId=${ids.omarUser}`, { token: t.rana });
      assert.equal(r.body.total, 0);
      const mine = await call('GET', '/appointments?pageSize=100', { token: t.rana });
      assert.ok(mine.body.items.every((a) => a.patient.name === 'Rana Khoury'));
    });
    test('a doctor only sees their own visits', async () => {
      const r = await call('GET', `/appointments?pageSize=100&doctorId=${ids.karim}`, { token: t.rami });
      assert.equal(r.body.total, 0);
    });
    test('an admin sees everyone and can filter by doctor', async () => {
      const r = await call('GET', `/appointments?pageSize=100&doctorId=${ids.karim}`, { token: t.admin });
      assert.ok(r.body.total >= N_APPTS);
    });
    test('counts.doctorsSeen = different doctors with a completed visit, whatever the page', async () => {
      const done = await call('GET', '/appointments?status=completed&pageSize=100', { token: t.rana });
      const expected = new Set(done.body.items.map((a) => a.doctor.id ?? a.doctorId)).size;
      assert.ok(expected >= 1);
      const one = await call('GET', '/appointments?pageSize=1', { token: t.rana });
      assert.equal(one.body.counts.doctorsSeen, expected);
      assert.equal(one.body.items.length, 1);
    });
  });

  // ------------------------------------------------------------------ directory
  describe('GET /directory/doctors', () => {
    const get = (q) => call('GET', `/directory/doctors?${q}`);
    test('facets=true: per-specialty counts and average rating from the database', async () => {
      const plain = await get('pageSize=1');
      assert.equal(plain.body.facets, undefined);
      const f = await get('pageSize=1&facets=true');
      assert.equal(f.status, 200);
      assert.equal(f.body.items.length, 1);
      const every = (await get('pageSize=100&sortBy=name')).body.items;
      assert.equal(every.length, f.body.total);
      const bySpec = {}; every.forEach((d) => { bySpec[d.specialty.id] = (bySpec[d.specialty.id] || 0) + 1; });
      assert.deepEqual(Object.fromEntries(f.body.facets.specialties.map((s) => [s.id, s.count])), bySpec);
      assert.ok(f.body.facets.specialties.every((s) => typeof s.name === 'string'));
      const rated = every.filter((d) => d.reviewsCount > 0);
      assert.equal(f.body.facets.ratedCount, rated.length);
      if (rated.length) assert.ok(Math.abs(f.body.facets.averageRating - rated.reduce((s, d) => s + d.rating, 0) / rated.length) <= 0.05);
      // facets follow the filters
      const spec = every[0].specialty.id;
      const one = await get(`pageSize=1&facets=true&specialtyId=${spec}`);
      assert.deepEqual(one.body.facets.specialties.map((s) => s.id), [spec]);
      assertError(assert, await get('facets=maybe'), 422, 'DOCTOR_SEARCH_INVALID_QUERY');
    });
    test('pages of the directory; defaults', async () => {
      const all = await get('');
      assert.equal(all.status, 200);
      assert.equal(all.body.pagination.pageSize, 12);
      const n = all.body.total;
      assert.ok(n >= 5);
      const pages = []; for (let p = 1; p <= Math.ceil(n / 2); p++) pages.push(...(await get(`pageSize=2&page=${p}`)).body.items.map((d) => d.id));
      assert.equal(new Set(pages).size, n);
      assertPage(assert, (await get('pageSize=2&page=2')).body, { page: 2, pageSize: 2, total: n });
    });
    test('database sorts: fee, rating, experience, name – both ways, across pages', async () => {
      const fees = async (order) => [
        ...(await get(`sortBy=fee&order=${order}&pageSize=2&page=1`)).body.items,
        ...(await get(`sortBy=fee&order=${order}&pageSize=2&page=2`)).body.items].map((d) => d.fee);
      assert.ok(sorted(await fees('asc'), 'asc', (a, b) => a - b));
      assert.ok(sorted(await fees('desc'), 'desc', (a, b) => a - b));
      assert.ok(sorted((await get('sortBy=name&order=asc')).body.items.map((d) => d.name), 'asc', (a, b) => a.localeCompare(b)));
      assert.ok(sorted((await get('sortBy=name&order=desc')).body.items.map((d) => d.name), 'desc', (a, b) => a.localeCompare(b)));
      assert.ok(sorted((await get('sortBy=rating')).body.items.map((d) => d.rating), 'desc', (a, b) => a - b));
      assert.ok(sorted((await get('sortBy=experience&order=asc')).body.items.map((d) => d.experience), 'asc', (a, b) => a - b));
    });
    test('search: name, partial, any case, specialty, city, governorate, nothing, wildcards', async () => {
      const karim = await get('q=karim');
      assert.deepEqual(karim.body.items.map((d) => d.name), ['Dr. Karim Nassar']);
      assert.ok((await get('q=NASS')).body.items.some((d) => d.name === 'Dr. Karim Nassar'));
      const cardio = await get('q=cardio');
      assert.ok(cardio.body.total >= 2 && cardio.body.items.every((d) => d.specialty.name === 'Cardiology'));
      assert.ok((await get('q=sidon')).body.items.every((d) => d.city.name === 'Sidon'));
      assert.ok((await get('q=south')).body.total >= 1);   // governorate South (Sidon)
      assert.equal((await get('q=qqqqq')).body.total, 0);
      assert.equal((await get('q=%25')).body.total, 0);
      assert.equal((await get('q=_')).body.total, 0);
    });
    test('specialties matched in the reader’s language are included (matchSpecialtyIds)', async () => {
      const cardiology = await prisma.specialty.findFirst({ where: { name: 'Cardiology' } });
      const r = await get(`q=Cardiologie&matchSpecialtyIds=${cardiology.id}`);
      assert.ok(r.body.total >= 2 && r.body.items.every((d) => d.specialty.name === 'Cardiology'));
    });
    test('filters: specialty, governorate, city, fee range, rating, experience, language, insurance, video', async () => {
      const cardiology = await prisma.specialty.findFirst({ where: { name: 'Cardiology' } });
      assert.ok((await get(`specialtyId=${cardiology.id}`)).body.items.every((d) => d.specialty.name === 'Cardiology'));
      const beirut = await prisma.governorate.findFirst({ where: { name: 'Beirut' } });
      const inBeirut = await get(`governorateId=${beirut.id}&pageSize=100`);
      assert.ok(inBeirut.body.total >= 3 && inBeirut.body.items.every((d) => d.governorate.name === 'Beirut'));
      const hamra = await prisma.city.findFirst({ where: { name: 'Hamra' } });
      assert.ok((await get(`cityId=${hamra.id}`)).body.items.every((d) => d.city.name === 'Hamra'));
      assert.ok((await get('minFee=10&maxFee=60')).body.items.every((d) => d.fee >= 10 && d.fee <= 60));
      assert.equal((await get('minFee=900')).body.total, 0);
      assert.equal((await get('minExperience=40')).body.total, 0);
      const ar = await prisma.language.findFirst({ where: { name: 'Arabic' } });
      assert.ok((await get(`languageIds=${ar.id}`)).body.total >= 5);
      assert.ok((await get('video=true')).body.items.every((d) => d.videoConsult));
      assert.equal((await get(`acceptsInsuranceId=${(await prisma.insurance.findFirst()).id}`)).body.total, 0);   // no seeded doctor lists an insurer
    });
    test('availability today / within 7 days is computed on the server', async () => {
      const today = time.todayISO();
      const week = await get('availability=week&pageSize=100');
      assert.ok(week.body.items.every((d) => d.nextAvailable && time.diffDays(d.nextAvailable.date, today) < 7));
      const all = await get('pageSize=100');
      assert.equal(week.body.total, all.body.items.filter((d) => d.nextAvailable && time.diffDays(d.nextAvailable.date, today) < 7).length);
      const now = await get('availability=today&pageSize=100');
      assert.equal(now.body.total, all.body.items.filter((d) => d.nextAvailable?.date === today).length);
    });
    test('soonest and recommended sorts', async () => {
      const today = time.todayISO();
      const soon = (await get('sortBy=soonest&pageSize=100')).body.items
        .map((d) => (d.nextAvailable ? time.diffDays(d.nextAvailable.date, today) * 1440 + time.toMinutes(d.nextAvailable.time) : Infinity));
      assert.ok(sorted(soon, 'asc', (a, b) => a - b));
      assert.equal((await get('sortBy=recommended')).status, 200);
    });
    test('position: distances, nearest first, within a radius', async () => {
      const near = await get('lat=33.8965&lng=35.4823&pageSize=100');   // Hamra
      const km = near.body.items.map((d) => d.distanceKm ?? Infinity);
      assert.ok(sorted(km, 'asc', (a, b) => a - b));
      assert.equal(near.body.items[0].name.includes('Karim') || near.body.items[0].name.includes('Layla'), true);
      const close = await get('lat=33.8965&lng=35.4823&withinKm=5&pageSize=100');
      assert.ok(close.body.total < near.body.total && close.body.items.every((d) => d.distanceKm <= 5));
      assertError(assert, await get('sortBy=nearest'), 422, 'DOCTOR_SEARCH_INVALID_QUERY');
      assertError(assert, await get('minFee=80&maxFee=20'), 422, 'DOCTOR_SEARCH_INVALID_QUERY');
    });
    test('the combined example: search + filters + sort + page', async () => {
      const beirut = await prisma.governorate.findFirst({ where: { name: 'Beirut' } });
      const r = await get(`page=1&limit=10&q=haddad&governorateId=${beirut.id}&minRating=0&sortBy=rating&order=desc`);
      assert.equal(r.status, 200);
      assert.ok(r.body.items.every((d) => /haddad/i.test(d.name) && d.governorate.name === 'Beirut'));
      assertPage(assert, r.body, { page: 1, pageSize: 10 });
    });
  });

  // ------------------------------------------------------------------ prescriptions
  describe('GET /prescriptions', () => {
    test('search by medication, filters, facets', async () => {
      const r = await call('GET', '/prescriptions?q=azithro', { token: t.rana });
      assert.equal(r.body.total, 1);
      assert.equal(r.body.items[0].code, 'RX-E2E1-01');
      assert.deepEqual(r.body.facets.doctors.map((d) => d.name), ['Dr. Rami Haddad']);
      assert.equal((await call('GET', '/prescriptions?medication=ibuprofen', { token: t.rana })).body.total, 0);
      assert.equal((await call('GET', `/prescriptions?doctorId=${ids.rami}`, { token: t.rana })).body.total, 1);
      assert.equal((await call('GET', `/prescriptions?doctorId=${ids.karim}`, { token: t.rana })).body.total, 0);
      const from = time.addDays(time.todayISO(), -5);
      assert.equal((await call('GET', `/prescriptions?dateFrom=${from}`, { token: t.rana })).body.total, 0);
      assert.equal((await call('GET', `/prescriptions?dateTo=${from}`, { token: t.rana })).body.total, 1);
      assertPage(assert, (await call('GET', '/prescriptions?pageSize=1', { token: t.rami })).body, { page: 1, pageSize: 1, total: 1 });
      assertError(assert, await call('GET', '/prescriptions?sortBy=diagnosis', { token: t.rana }), 422, 'PRESCRIPTION_INVALID_QUERY');
      assert.equal((await call('GET', '/prescriptions', { token: t.omar })).body.total, 0);   // not someone else's
    });
  });

  // ------------------------------------------------------------------ the doctor's patients
  describe('GET /doctors/me/patients', () => {
    const get = (q) => call('GET', `/doctors/me/patients?${q}`, { token: t.karim });
    test('figures, search, filters, sorting, pages', async () => {
      const all = await get('pageSize=100');
      assert.equal(all.status, 200);
      assert.equal(all.body.total, 4);
      const rana = all.body.items.find((p) => p.name === 'Rana Khoury');
      const rows = await prisma.appointment.findMany({ where: { doctorId: ids.karim, patient: { userId: ids.ranaUser } }, include: { status: true } });
      assert.equal(rana.totalAppointments, rows.length);
      assert.equal(rana.visits, rows.filter((a) => a.status.name === 'completed' && time.fromDbDate(a.date) <= time.todayISO()).length);
      assert.ok(sorted(all.body.items.map((p) => p.lastVisit ?? ''), 'desc'));   // most recent visit first
      assert.deepEqual((await get('q=omar')).body.items.map((p) => p.name), ['Omar Itani']);
      assert.deepEqual((await get('filter=allergies')).body.items.map((p) => p.name), ['Rana Khoury']);
      assert.ok((await get('filter=upcoming&pageSize=100')).body.items.every((p) => p.nextVisit));
      assert.ok(sorted((await get('sortBy=name')).body.items.map((p) => p.name), 'asc', (a, b) => a.localeCompare(b)));
      assertPage(assert, (await get('pageSize=3&page=2')).body, { page: 2, pageSize: 3, total: 4 });
      assertError(assert, await get('filter=vip'), 422, 'PATIENT_RECORD_INVALID_QUERY');
      assertError(assert, await call('GET', '/doctors/me/patients', { token: t.rana }), 403, 'DOCTOR_ONLY');
    });
  });

  // ------------------------------------------------------------------ admin lists
  describe('admin lists', () => {
    test('GET /users: roles, status, search, sort, pages', async () => {
      const get = (q) => call('GET', `/users?${q}`, { token: t.admin });
      const people = await get('role=patient,doctor&pageSize=100');
      assert.ok(people.body.items.every((u) => u.role !== 'admin'));
      // by name without the "Dr." title, capitals ignored (see tests/http.test.js)
      assert.ok(sorted((await get('sortBy=name&pageSize=100')).body.items.map((u) => u.name.replace(/^\s*(dr\.?|د\.?)\s+/i, '').toLowerCase()), 'asc'));
      assert.ok(sorted((await get('sortBy=createdAt&order=asc&pageSize=100')).body.items.map((u) => u.createdAt), 'asc'));
      assert.deepEqual((await get('search=KHOURY&role=patient')).body.items.map((u) => u.name), ['Rana Khoury']);
      assert.deepEqual((await get('q=khoury&role=patient')).body.items.map((u) => u.name), ['Rana Khoury']);
      assertPage(assert, (await get('pageSize=4&page=2')).body, { page: 2, pageSize: 4 });
      assertError(assert, await get('role=superuser'), 422, 'USER_INVALID_QUERY');
      assertError(assert, await get('sortBy=passwordHash'), 422, 'USER_INVALID_QUERY');
    });
    test('GET /doctors (applications): status tabs counts, search, sort', async () => {
      const get = (q) => call('GET', `/doctors?${q}`, { token: t.admin });
      const pending = await get('verification=pending');
      assert.equal(pending.body.total, 3);
      assert.equal(pending.body.counts.pending, 3);
      assert.equal(pending.body.counts.all, pending.body.counts.pending + pending.body.counts.approved + pending.body.counts.rejected);
      assert.deepEqual((await get('q=moussawi')).body.items.map((d) => d.user.name), ['Dr. Jad Moussawi']);
      assert.ok(sorted((await get('sortBy=name&order=desc&pageSize=100')).body.items.map((d) => d.user.name), 'desc', (a, b) => a.localeCompare(b)));
    });
    test('GET /admin/clinics: search, governorate, without a pin, sort, pages', async () => {
      const get = (q) => call('GET', `/admin/clinics?${q}`, { token: t.admin });
      const fix = await get(`q=${FIX}%20Clinic&pageSize=100`);
      assert.equal(fix.body.total, N_CLINICS);
      assert.ok(sorted(fix.body.items.map((c) => c.name.toLowerCase()), 'asc'));
      const north = await prisma.governorate.findFirst({ where: { name: 'North' } });
      const inNorth = await get(`q=${FIX}&governorateId=${north.id}&pageSize=100`);
      assert.ok(inNorth.body.total > 0 && inNorth.body.items.every((c) => c.governorate.name === 'North'));
      const noPin = await get(`q=${FIX}&hasLocation=false&pageSize=100`);
      assert.equal(noPin.body.total, 7);
      assert.ok(noPin.body.items.every((c) => !c.location));
      assert.ok(fix.body.withoutLocation >= 7);
      assertPage(assert, (await get(`q=${FIX}&pageSize=10&page=3`)).body, { page: 3, pageSize: 10, total: N_CLINICS });
      assert.ok(sorted((await get(`q=${FIX}&sortBy=name&order=desc&pageSize=100`)).body.items.map((c) => c.name.toLowerCase()), 'desc'));
      assertError(assert, await get('hasLocation=maybe'), 422, 'CLINIC_INVALID_QUERY');
    });
    test('GET /reviews (moderation): sort and rating filter', async () => {
      const r = await call('GET', '/reviews?sortBy=rating&order=desc&rating=5', { token: t.admin });
      assert.equal(r.status, 200);
      assert.ok(r.body.items.every((x) => x.rating === 5));
      assertError(assert, await call('GET', '/reviews?rating=9', { token: t.admin }), 422, 'REVIEW_INVALID_QUERY');
    });
  });
});
