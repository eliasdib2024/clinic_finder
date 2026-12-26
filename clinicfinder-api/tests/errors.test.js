// errors.test.js – every failure has the same envelope, an operation-specific code, the right status,
// and never leaks internals.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { SKIP, start, stop, call, login, assertError, DOMAIN, FIX } from './helpers.js';

describe('error shaping', { skip: SKIP }, () => {
  let prisma; let tokens; let ids;
  before(async () => {
    prisma = await start();
    tokens = { rana: await login('rana'), omar: await login('omar'), karim: await login('karim'), admin: await login('e2e.admin') };
    const doc = (email) => prisma.doctor.findFirst({ where: { user: { email: `${email}${DOMAIN}` } } });
    ids = { karim: (await doc('karim')).id, lina: (await doc('lina')).id };
  });
  after(async () => {
    await prisma.clinic.deleteMany({ where: { name: { startsWith: FIX } } });
    await prisma.appointment.deleteMany({ where: { reason: { startsWith: FIX } } });
    await stop();
  });

  describe('routing, body and authentication', () => {
    test('unknown route → 404 ROUTE_NOT_FOUND', async () => {
      assertError(assert, await call('GET', '/no-such-thing'), 404, 'ROUTE_NOT_FOUND');
    });
    test('invalid JSON body → 400 REQUEST_BODY_INVALID_JSON', async () => {
      assertError(assert, await call('POST', '/auth/login', { raw: '{"email": ' }), 400, 'REQUEST_BODY_INVALID_JSON');
    });
    test('no token → 401 AUTH_TOKEN_MISSING', async () => {
      assertError(assert, await call('GET', '/appointments'), 401, 'AUTH_TOKEN_MISSING');
    });
    test('garbage token → 401 AUTH_TOKEN_INVALID', async () => {
      assertError(assert, await call('GET', '/appointments', { token: 'abc.def.ghi' }), 401, 'AUTH_TOKEN_INVALID');
    });
    test('expired token → 401 AUTH_TOKEN_EXPIRED', async () => {
      const { config } = await import('../src/config/env.js');
      const expired = jwt.sign({ role: 'patient', pwv: 'x' }, config.jwt.secret, { subject: '1', issuer: 'clinicfinder-api', expiresIn: -10 });
      const r = await call('GET', '/appointments', { token: expired });
      assertError(assert, r, 401, 'AUTH_TOKEN_EXPIRED');
      assert.equal(r.body.error.message, 'Your session has expired. Please sign in again.');
    });
    test('wrong password → 401 LOGIN_INVALID_CREDENTIALS', async () => {
      const r = await call('POST', '/auth/login', { body: { email: `rana${DOMAIN}`, password: 'Wrong#Pass1' } });
      assertError(assert, r, 401, 'LOGIN_INVALID_CREDENTIALS');
      assert.doesNotMatch(r.text, /Wrong#Pass1/);   // the password is never echoed
    });
    test('login form errors → 422 LOGIN_VALIDATION_FAILED with field details', async () => {
      const r = await call('POST', '/auth/login', { body: { email: 'not-an-email' } });
      assertError(assert, r, 422, 'LOGIN_VALIDATION_FAILED');
      assert.ok(r.body.error.details.some((d) => d.field === 'email' && d.in === 'body'));
      assert.deepEqual(r.body.errors, r.body.error.details);
    });
  });

  describe('role checks say who the action is for', () => {
    test('patient on an admin list → 403 ADMIN_ONLY', async () => {
      const r = await call('GET', '/users', { token: tokens.rana });
      assertError(assert, r, 403, 'ADMIN_ONLY');
      assert.equal(r.body.error.message, 'This area is for administrators only.');
    });
    test('doctor booking an appointment → 403 PATIENT_ONLY', async () => {
      assertError(assert, await call('POST', '/appointments', { token: tokens.karim, body: {} }), 403, 'PATIENT_ONLY');
    });
    test('patient writing a prescription → 403 DOCTOR_ONLY', async () => {
      assertError(assert, await call('POST', '/prescriptions', { token: tokens.rana, body: {} }), 403, 'DOCTOR_ONLY');
    });
    test('admin changing their own account status → 403 USER_CANNOT_CHANGE_SELF', async () => {
      const me = await call('GET', '/users/me', { token: tokens.admin });
      const r = await call('PATCH', `/users/${me.body.id}/status`, { token: tokens.admin, body: { status: 'suspended', reason: 'testing it' } });
      assertError(assert, r, 403, 'USER_CANNOT_CHANGE_SELF');
    });
  });

  describe('validation codes name the resource and the part of the request', () => {
    test('booking body → 422 APPOINTMENT_VALIDATION_FAILED', async () => {
      const r = await call('POST', '/appointments', { token: tokens.rana, body: { doctorId: 'x' } });
      assertError(assert, r, 422, 'APPOINTMENT_VALIDATION_FAILED');
      assert.ok(r.body.error.details.length >= 1);
    });
    test('list query → 422 APPOINTMENT_INVALID_QUERY', async () => {
      const r = await call('GET', '/appointments?page=0&sortBy=password', { token: tokens.rana });
      assertError(assert, r, 422, 'APPOINTMENT_INVALID_QUERY');
      const fields = r.body.error.details.map((d) => d.field).sort();
      assert.deepEqual(fields, ['page', 'sortBy']);
      assert.ok(r.body.error.details.every((d) => d.in === 'query'));
    });
    test('path id → 422 PRESCRIPTION_INVALID_PATH_PARAMETER', async () => {
      assertError(assert, await call('GET', '/prescriptions/abc', { token: tokens.rana }), 422, 'PRESCRIPTION_INVALID_PATH_PARAMETER');
    });
    test('directory filter → 422 DOCTOR_SEARCH_INVALID_QUERY', async () => {
      const r = await call('GET', '/directory/doctors?minRating=9&sortBy=nearest');
      assertError(assert, r, 422, 'DOCTOR_SEARCH_INVALID_QUERY');
      assert.deepEqual(r.body.error.details.map((d) => d.field).sort(), ['minRating', 'sortBy']);
    });
    test('unknown query field is refused', async () => {
      const r = await call('GET', '/directory/doctors?orderBy=id');
      assertError(assert, r, 422, 'DOCTOR_SEARCH_INVALID_QUERY');
      assert.equal(r.body.error.details[0].message, 'This request contains a field that is not allowed.');
    });
  });

  describe('not found is specific to the resource', () => {
    for (const [path, who, code] of [
      ['/appointments/999999', 'rana', 'APPOINTMENT_NOT_FOUND'],
      ['/prescriptions/999999', 'rana', 'PRESCRIPTION_NOT_FOUND'],
      ['/directory/doctors/999999', null, 'DOCTOR_NOT_FOUND'],
      ['/users/999999', 'admin', 'USER_NOT_FOUND'],
      ['/admin/patients/999999', 'admin', 'PATIENT_NOT_FOUND'],
      ['/notifications/999999/read', 'rana', 'NOTIFICATION_NOT_FOUND'],
    ]) {
      test(`${path} → 404 ${code}`, async () => {
        const method = path.endsWith('/read') ? 'PATCH' : 'GET';
        assertError(assert, await call(method, path, { token: who && tokens[who] }), 404, code);
      });
    }
    test('another patient’s appointment looks like it does not exist (no leak)', async () => {
      const theirs = await prisma.appointment.findFirst({ where: { patient: { user: { email: `omar${DOMAIN}` } } } });
      assertError(assert, await call('GET', `/appointments/${theirs.id}`, { token: tokens.rana }), 404, 'APPOINTMENT_NOT_FOUND');
    });
    test('prescription verification of an unknown code → 404 PRESCRIPTION_NOT_FOUND', async () => {
      assertError(assert, await call('GET', '/prescriptions/verify/RX-ZZZZ-99'), 404, 'PRESCRIPTION_NOT_FOUND');
    });
  });

  describe('conflicts and duplicates', () => {
    test('sign-up with a used email → 409 PATIENT_SIGNUP_EMAIL_TAKEN', async () => {
      const r = await call('POST', '/patients', { body: { name: 'Someone Else', email: `rana${DOMAIN}`, phone: '03 123 456', password: 'Strong#Pass1', acceptTerms: true } });
      assertError(assert, r, 409, 'PATIENT_SIGNUP_EMAIL_TAKEN');
      assert.equal(r.body.error.details[0].field, 'email');
    });
    test('the same clinic twice in one city → 409 CLINIC_DUPLICATE_NAME; a "_" is not a wildcard', async () => {
      const [type, city] = await Promise.all([prisma.clinicType.findFirst(), prisma.city.findFirst({ where: { name: 'Hamra' } })]);
      const body = { name: `${FIX} Dup_Clinic`, typeId: type.id, cityId: city.id, address: 'Bliss Street 1', location: { latitude: 33.8966, longitude: 35.4823 } };
      assert.equal((await call('POST', '/admin/clinics', { token: tokens.admin, body })).status, 201);
      assertError(assert, await call('POST', '/admin/clinics', { token: tokens.admin, body }), 409, 'CLINIC_DUPLICATE_NAME');
      // "Dup_Clinic" must not count as a duplicate of "DupXClinic"
      assert.equal((await call('POST', '/admin/clinics', { token: tokens.admin, body: { ...body, name: `${FIX} DupXClinic` } })).status, 201);
    });
    test('rating a doctor without a completed visit → 409 REVIEW_NO_COMPLETED_VISIT', async () => {
      const r = await call('PUT', `/reviews/doctors/${ids.karim}`, { token: tokens.omar, body: { rating: 5, comment: 'Great' } });
      assertError(assert, r, 409, 'REVIEW_NO_COMPLETED_VISIT');
    });
    test('re-deciding an approved application → 409 VERIFICATION_ALREADY_DECIDED', async () => {
      const r = await call('PATCH', `/doctors/${ids.karim}/verification`, { token: tokens.admin, body: { status: 'approved' } });
      assertError(assert, r, 409, 'VERIFICATION_ALREADY_DECIDED');
    });
    test('booking a slot taken a moment ago → 409 APPOINTMENT_SLOT_UNAVAILABLE (double-booking prevented)', async () => {
      const slot = await firstFreeSlot(ids.lina);
      const body = { doctorId: ids.lina, ...slot, type: 'in-person', reason: `${FIX} first booking` };
      const first = await call('POST', '/appointments', { token: tokens.rana, body });
      assert.equal(first.status, 201, first.text);
      const second = await call('POST', '/appointments', { token: tokens.omar, body: { ...body, reason: `${FIX} second booking` } });
      assertError(assert, second, 409, 'APPOINTMENT_SLOT_UNAVAILABLE');
      assert.equal(second.body.error.message, 'Sorry — that time was just taken or is no longer available. Please pick another slot.');
      // and a finished appointment cannot change any more
      const cancelled = await call('POST', `/appointments/${first.body.id}/cancel`, { token: tokens.rana, body: {} });
      assert.equal(cancelled.status, 200);
      assertError(assert, await call('POST', `/appointments/${first.body.id}/cancel`, { token: tokens.rana, body: {} }), 409, 'APPOINTMENT_STATUS_FINAL');
    });
    test('booking outside the 14-day window → 422 APPOINTMENT_DATE_TOO_FAR', async () => {
      const far = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      const r = await call('POST', '/appointments', { token: tokens.rana, body: { doctorId: ids.lina, date: far, time: '10:00', type: 'in-person', reason: `${FIX} far` } });
      assertError(assert, r, 422, 'APPOINTMENT_DATE_TOO_FAR');
    });
  });

  async function firstFreeSlot(doctorId) {
    for (let i = 1; i < 14; i++) {
      const date = new Date(Date.now() + i * 86400000).toISOString().slice(0, 10);
      const r = await call('GET', `/directory/doctors/${doctorId}/slots?date=${date}`);
      if (r.body.slots?.length) return { date, time: r.body.slots.at(-1).time };
    }
    throw new Error('no free slot');
  }
});

describe('error handler (unit)', () => {
  const run = async (err, url = '/api/v1/appointments', method = 'GET') => {
    const { errorHandler } = await import('../src/middleware/error-handler.js');
    const out = {};
    const res = { status(s) { out.status = s; return this; }, set(k, v) { (out.headers ??= {})[k] = v; return this; }, type() { return this; }, json(b) { out.body = b; return this; } };
    errorHandler(err, { originalUrl: url, url, method, id: 'req-1' }, res, () => {});
    return out;
  };

  test('an unexpected failure → 500 with a resource code and message, no internals', async () => {
    const err = new Error('relation "appointments" violates SELECT secret at /srv/app.js:12');
    const { status, body } = await run(err);
    assert.equal(status, 500);
    assert.equal(body.error.code, 'APPOINTMENT_INTERNAL_ERROR');
    assert.equal(body.error.message, 'We could not process this appointment request right now. Please try again in a moment.');
    assert.doesNotMatch(JSON.stringify(body), /secret|SELECT|app\.js|stack/);
  });
  test('500 on another resource has its own message', async () => {
    const { body } = await run(new Error('x'), '/api/v1/prescriptions/3/email', 'POST');
    assert.equal(body.error.code, 'PRESCRIPTION_EMAIL_INTERNAL_ERROR');
    assert.match(body.error.message, /email this prescription/);
  });
  test('database unique violation → 409 <RESOURCE>_DUPLICATE without the database wording', async () => {
    const err = Object.assign(new Error('Unique constraint failed on the fields: (`clinic_name`)'), { code: 'P2002', meta: { target: ['name'] } });
    const { status, body } = await run(err, '/api/v1/admin/clinics', 'POST');
    assert.equal(status, 409);
    assert.equal(body.error.code, 'CLINIC_DUPLICATE');
    assert.equal(body.error.details[0].field, 'name');
    assert.doesNotMatch(JSON.stringify(body), /constraint|clinic_name/);
  });
  test('doctor sign-up and the admin applications list are told apart', async () => {
    assert.equal((await run(new Error('x'), '/api/v1/doctors', 'POST')).body.error.code, 'DOCTOR_SIGNUP_INTERNAL_ERROR');
    assert.equal((await run(new Error('x'), '/api/v1/doctors?page=2', 'GET')).body.error.code, 'DOCTOR_APPLICATION_INTERNAL_ERROR');
  });
  test('HttpError needs a proper code', async () => {
    const { HttpError } = await import('../src/errors/http-error.js');
    assert.throws(() => new HttpError(400, 'bad code', 'x'), TypeError);
  });
});
