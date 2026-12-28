// http.test.js – exact status codes, 404/405, conditional requests (ETag → 304), the clinic picker's
// server-side pages, and parameterized SQL (injection attempts are plain text).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, start, stop, call, login, assertError, assertPage, revalidate, FIX } from './helpers.js';

describe('HTTP behaviour', { skip: SKIP }, () => {
  let prisma; let t; let typeId; let cityId;
  before(async () => {
    prisma = await start();
    t = { patient: await login('rana'), doctor: await login('karim'), admin: await login('e2e.admin') };
    typeId = (await prisma.clinicType.findFirst()).id;
    cityId = (await prisma.city.findFirst({ where: { name: 'Hamra' } })).id;
  });
  after(async () => {
    await prisma.clinic.deleteMany({ where: { name: { startsWith: `${FIX} Http` } } });
    await stop();
  });

  describe('404 and 405', () => {
    test('an unknown address → 404 ROUTE_NOT_FOUND (also outside /api/v1)', async () => {
      assertError(assert, await call('GET', '/no-such-page'), 404, 'ROUTE_NOT_FOUND');
      assertError(assert, await call('GET', '/appointments/12/nothing', { token: t.patient }), 404, 'ROUTE_NOT_FOUND');
    });
    test('records that do not exist → 404 with the resource code', async () => {
      assertError(assert, await call('GET', '/appointments/999999', { token: t.patient }), 404, 'APPOINTMENT_NOT_FOUND');
      assertError(assert, await call('GET', '/prescriptions/999999', { token: t.patient }), 404, 'PRESCRIPTION_NOT_FOUND');
      assertError(assert, await call('GET', '/directory/doctors/999999'), 404, 'DOCTOR_NOT_FOUND');
      assertError(assert, await call('GET', '/users/999999', { token: t.admin }), 404, 'USER_NOT_FOUND');
      assertError(assert, await call('DELETE', '/admin/clinics/999999', { token: t.admin }), 404, 'CLINIC_NOT_FOUND');
    });
    test('a known address with the wrong method → 405 with an Allow header', async () => {
      const r = await call('PUT', '/auth/me', { token: t.patient });
      assertError(assert, r, 405, 'METHOD_NOT_ALLOWED');
      assert.equal(r.headers.get('allow'), 'GET, HEAD');
      const l = await call('DELETE', '/lookups');
      assertError(assert, l, 405, 'METHOD_NOT_ALLOWED');
      assert.match(l.headers.get('allow'), /GET/);
    });
  });

  describe('exact status codes', () => {
    test('create → 201 + Location, read → 200, update → 200, delete → 204, again → 404', async () => {
      const body = { name: `${FIX} Http Clinic`, typeId, cityId, address: 'Hamra Street 12', location: { latitude: 33.896, longitude: 35.483 } };
      const c = await call('POST', '/admin/clinics', { token: t.admin, body });
      assert.equal(c.status, 201, c.text);
      assert.match(c.headers.get('location'), new RegExp(`/admin/clinics/${c.body.id}$`));
      const u = await call('PUT', `/admin/clinics/${c.body.id}`, { token: t.admin, body: { ...body, address: 'Hamra Street 14' } });
      assert.equal(u.status, 200, u.text);
      assert.equal(u.body.address, 'Hamra Street 14');
      const dup = await call('POST', '/admin/clinics', { token: t.admin, body });
      assertError(assert, dup, 409, 'CLINIC_DUPLICATE_NAME');
      const d = await call('DELETE', `/admin/clinics/${c.body.id}`, { token: t.admin });
      assert.equal(d.status, 204);
      assert.equal(d.text, '');
      assertError(assert, await call('DELETE', `/admin/clinics/${c.body.id}`, { token: t.admin }), 404, 'CLINIC_NOT_FOUND');
    });
    test('401 without sign-in, 403 for the wrong role, 422 for bad input', async () => {
      assertError(assert, await call('GET', '/users'), 401, 'AUTH_TOKEN_MISSING');
      assertError(assert, await call('GET', '/users', { token: t.patient }), 403, 'ADMIN_ONLY');
      assertError(assert, await call('GET', '/users?pageSize=0', { token: t.admin }), 422, 'USER_INVALID_QUERY');
    });
  });

  describe('caching: ETag and 304 Not Modified', () => {
    const conditional = async (path, token) => {
      const first = await call('GET', path, { token });
      assert.equal(first.status, 200, first.text);
      const etag = first.headers.get('etag');
      assert.ok(etag, `${path} has an ETag`);
      const again = await revalidate(path, { token, etag });
      return { first, again, etag };
    };
    test('signed-in data: private, no-cache; unchanged → 304 with no body', async () => {
      for (const path of ['/auth/me', '/appointments?page=1&pageSize=5', '/notifications', '/prescriptions']) {
        const { first, again } = await conditional(path, t.patient);
        assert.equal(first.headers.get('cache-control'), 'private, no-cache', path);
        assert.match(first.headers.get('vary') ?? '', /Cookie/i, path);
        assert.equal(again.status, 304, path);
        assert.equal(again.text, '', path);
      }
    });
    test('changed data → 200 with the new data and a new ETag', async () => {
      const { etag } = await conditional('/auth/me', t.patient);
      const fr = await call('PATCH', '/users/me', { token: t.patient, body: { language: 'fr' } });
      assert.equal(fr.status, 200, fr.text);
      const after = await revalidate('/auth/me', { token: t.patient, etag });
      assert.equal(after.status, 200);
      assert.notEqual(after.headers.etag, etag);
      await call('PATCH', '/users/me', { token: t.patient, body: { language: 'en' } });
    });
    test('another user never gets the first user\'s copy', async () => {
      const { etag } = await conditional('/auth/me', t.patient);
      const other = await revalidate('/auth/me', { token: t.doctor, etag });
      assert.equal(other.status, 200);
      assert.equal(JSON.parse(other.text).role, 'doctor');
    });
    test('public lists: lookups, clinic picker, directory → 304 when unchanged', async () => {
      for (const path of ['/lookups', '/lookups/clinics?q=a', '/directory/doctors?page=1', '/nearby/clinics?lat=33.89&lng=35.5']) {
        const { again } = await conditional(path);
        assert.equal(again.status, 304, path);
      }
    });
    test('changes and errors are never stored', async () => {
      const r = await call('PATCH', '/users/me', { token: t.patient, body: { language: 'en' } });
      assert.equal(r.headers.get('cache-control'), 'no-store');
      const e = await call('GET', '/appointments/999999', { token: t.patient });
      assert.equal(e.headers.get('cache-control'), 'no-store');
    });
  });

  describe('the clinic picker loads one page at a time', () => {
    before(async () => {
      for (let i = 1; i <= 25; i += 1) {
        const r = await call('POST', '/admin/clinics', { token: t.admin, body: { name: `${FIX} Http Picker ${String(i).padStart(2, '0')}`, typeId, cityId, address: 'Bliss Street 1', location: { latitude: 33.9, longitude: 35.48 } } });
        assert.equal(r.status, 201, r.text);
      }
    });
    test('/lookups no longer carries clinics', async () => {
      const r = await call('GET', '/lookups');
      assert.equal(r.body.clinics, undefined);
      assert.ok(r.body.specialties.length && r.body.governorates.length);
    });
    test('pages, totals and search are done by the database', async () => {
      const p1 = await call('GET', `/lookups/clinics?q=${FIX}%20Http%20Picker&pageSize=10`);
      assertPage(assert, p1.body, { page: 1, pageSize: 10, total: 25 });
      const p3 = await call('GET', `/lookups/clinics?q=${FIX}%20Http%20Picker&pageSize=10&page=3`);
      assertPage(assert, p3.body, { page: 3, pageSize: 10, total: 25 });
      assert.deepEqual(p3.body.items.map((c) => c.name.slice(-2)), ['21', '22', '23', '24', '25']);
      const one = await call('GET', `/lookups/clinics?q=picker%2007`);
      assert.equal(one.body.total, 1);
      assert.equal(one.body.items[0].city.name, 'Hamra');
      assertError(assert, await call('GET', '/lookups/clinics?pageSize=51'), 422, 'LOOKUP_INVALID_QUERY');
      assertError(assert, await call('GET', '/lookups/clinics?sortBy=name'), 422, 'LOOKUP_INVALID_QUERY');
    });
  });

  describe('admin users sorted by name, 10 per page', () => {
    const plain = (n) => n.replace(/^\s*(dr\.?|د\.?)\s+/i, '').toLowerCase();
    const collect = async (qs) => {
      const all = []; let page = 1; let r;
      do {
        r = await call('GET', `/users?${qs}&sortBy=name&limit=10&page=${page}`, { token: t.admin });
        assert.equal(r.status, 200, r.text);
        assert.ok(r.body.items.length <= 10);
        all.push(...r.body.items.map((u) => u.name));
        page += 1;
      } while (r.body.pagination.hasNextPage);
      return { all, total: r.body.total };
    };
    test('A–Z ignores the "Dr." title and capital letters; pages never overlap; Z–A is the reverse', async () => {
      const { all, total } = await collect('role=patient,doctor&order=asc');
      assert.equal(all.length, total);
      assert.equal(new Set(all).size, all.length, 'no name twice across pages');
      const keys = all.map(plain);
      assert.deepEqual(keys, [...keys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
      assert.ok(all.some((n) => /^Dr\./.test(n)) && all.some((n) => !/^Dr\./.test(n)), 'doctors and patients mixed');
      const firstDoctor = all.findIndex((n) => /^Dr\./.test(n));
      assert.ok(firstDoctor > 0 || plain(all[0]) <= plain(all.find((n) => !/^Dr\./.test(n))), 'doctors are not all grouped under D');
      const desc = await collect('role=patient,doctor&order=desc');
      assert.deepEqual(desc.all.map(plain), [...keys].reverse().map((k) => k));
    });
    test('the name sort keeps the filters and search', async () => {
      const docs = await collect('role=doctor&order=asc');
      assert.ok(docs.all.every((n) => /^Dr\./.test(n)));
      const r = await call('GET', '/users?search=haddad&sortBy=name&order=asc&limit=10', { token: t.admin });
      assert.ok(r.body.total >= 2);
      assert.ok(r.body.items.every((u) => /haddad/i.test(u.name) || /haddad/i.test(u.email)));
    });
  });

  describe('page size: pageSize or limit, on every list', () => {
    test('limit=3 and pageSize=3 give the same page of 3', async () => {
      const doctorId = (await call('GET', '/directory/doctors?pageSize=1')).body.items[0].id;
      const lists = [['/appointments', t.patient], ['/prescriptions', t.patient], ['/doctors/me/patients', t.doctor],
        ['/reviews/received', t.doctor], ['/users', t.admin], ['/doctors', t.admin], ['/admin/clinics', t.admin], ['/reviews', t.admin],
        ['/directory/doctors', undefined], [`/directory/doctors/${doctorId}/reviews`, undefined], ['/lookups/clinics', undefined]];
      for (const [path, token] of lists) {
        const a = await call('GET', `${path}?page=1&limit=3`, { token });
        const b = await call('GET', `${path}?page=1&pageSize=3`, { token });
        assert.equal(a.status, 200, `${path}?limit=3: ${a.text.slice(0, 200)}`);
        assert.equal(a.body.pagination.pageSize, 3, path);
        assert.deepEqual(a.body, b.body, path);
      }
    });
  });

  describe('parameterized SQL: injection attempts are only text', () => {
    const attempts = ["' OR '1'='1", "'; DROP TABLE users; --", '%', '_', '\\', "1) OR (1=1", '" OR ""="'];
    test('search boxes', async () => {
      const users = await prisma.user.count();
      for (const q of attempts) {
        for (const [path, token] of [['/appointments', t.patient], ['/users', t.admin], ['/doctors/me/patients', t.doctor],
          ['/directory/doctors', undefined], ['/lookups/clinics', undefined], ['/admin/clinics', t.admin], ['/prescriptions', t.doctor]]) {
          const r = await call('GET', `${path}?q=${encodeURIComponent(q)}`, { token });
          assert.equal(r.status, 200, `${path} q=${q}: ${r.text}`);
          // nothing matched: the text is compared literally (the people search also compares phone digits,
          // so "1) OR (1=1" may find a number containing 111 – never every row)
          assert.ok(r.body.total <= 1, `${path} q=${q} matched ${r.body.total}`);
        }
      }
      assert.equal(await prisma.user.count(), users, 'nothing was changed');
    });
    test('sort fields and ids cannot carry SQL', async () => {
      assertError(assert, await call('GET', `/appointments?sortBy=${encodeURIComponent('date; DROP TABLE users')}`, { token: t.patient }), 422, 'APPOINTMENT_INVALID_QUERY');
      assertError(assert, await call('GET', `/appointments?order=${encodeURIComponent('asc, (SELECT 1)')}`, { token: t.patient }), 422, 'APPOINTMENT_INVALID_QUERY');
      assertError(assert, await call('GET', `/appointments/${encodeURIComponent('1 OR 1=1')}`, { token: t.patient }), 422, 'APPOINTMENT_INVALID_PATH_PARAMETER');
    });
  });
});
