// Bridge: turns API answers into the shape the pages use, and keeps them in the browser copy (services/db.js).
//
// After a sign-in, the signed-in user from the API is copied there and this tab points to that copy.
// Doctors found in a search, doctor applications (admin) and user lists are copied the same way, so the
// profile, booking and admin pages can share them. Every value comes from the API – nothing is invented.
import { request, newId, setToken, getToken } from '../db';
import { publicUser } from '../serializers';
import { defaultSchedule } from '../../lib/schedule';
import { appSpecialtyId, appInsurerId, appGovernorateId, appGender, rememberClinic, appLanguageId } from './lookups';

/** The doctor's week from the API ({ schedule, slotLength, autoConfirm, blockedDates }) in the app's shape */
export function planningFrom(planning) {
  if (!planning) return {};
  return {
    schedule: planning.schedule,
    slotLength: planning.slotLength,
    autoConfirm: !!planning.autoConfirm,
    blockedDates: (planning.blockedDates || []).map((b) => ({ date: b.date, note: b.note || '' })),
  };
}

function patientFrom(p) {
  return {
    bloodType: p?.bloodType?.name ?? '',
    allergies: p?.allergies ?? [],
    noKnownAllergies: !!p?.noKnownAllergies,
    insuranceId: appInsurerId(p?.insurance?.name),
    insuranceNumber: p?.insuranceNumber ?? '',
    dob: p?.dob ?? '',
    governorate: appGovernorateId(p?.governorate?.name),
    city: p?.city?.name ?? '',
    emergencyContact: p?.emergencyContact ?? '',
    onboarding: p?.onboarding ?? 'pending',
  };
}

/**
 * Finds (or creates) the browser copy of an API user and refreshes it. Does NOT open a session.
 *
 * Matching: by API id AND creation time (the same id can belong to another person after the database
 * was recreated – ids start again at 1), then by email. A user who is not a doctor never keeps a doctor
 * profile in the browser copy, so they can never appear in the doctors' verification list.
 */
function upsertUserCopy(db, apiUser) {
  const email = apiUser.email.toLowerCase();
  const samePerson = (u) => u.apiId === apiUser.id
    && (u.apiCreatedAt ? u.apiCreatedAt === apiUser.createdAt : u.email.toLowerCase() === email);   // older copies: by email
  let user = db.users.find(samePerson) || db.users.find((u) => u.email.toLowerCase() === email);
  // A copy that belongs to another person (same id, different account) is retired
  for (const stale of db.users.filter((u) => u !== user && u.apiId === apiUser.id)) delete stale.apiId;
  if (!user) {
    user = { id: newId('u'), createdAt: apiUser.createdAt, passwordHash: '', gender: '' };
    db.users.push(user);
  }
  Object.assign(user, {
    apiId: apiUser.id,
    apiCreatedAt: apiUser.createdAt,
    role: apiUser.role,
    name: apiUser.name,
    email,
    phone: apiUser.phone,
    gender: appGender(apiUser.gender),
    status: apiUser.status,
    emailVerified: apiUser.emailVerified,   // false → the guards send the user to /verify-email
    profileCompletion: apiUser.profileCompletion ?? null,   // what is still missing after sign-up (decided by the API)
    settings: { ...(user.settings || {}), language: apiUser.language, notifications: { ...apiUser.notifications } },
  });
  if (apiUser.role === 'patient') user.patient = patientFrom(apiUser.patient);

  if (apiUser.role !== 'doctor') db.doctors = db.doctors.filter((d) => d.userId !== user.id);
  if (apiUser.role === 'doctor' && apiUser.doctor) {
    const d = apiUser.doctor;
    // One browser copy per database doctor: it may already exist from search results (id d_api_N)
    let doctor = db.doctors.find((x) => x.userId === user.id) || (d.id && db.doctors.find((x) => x.apiId === d.id));
    if (doctor) doctor.userId = user.id;
    if (!doctor) {
      doctor = {
        // Same id as in search results and appointment links, so /patient/doctors/d_api_N always finds it
        id: d.id ? publicDoctorId(d.id) : newId('d'), userId: user.id, clinicId: null, fee: d.fee ?? null, languages: [], insurances: [],
        experience: 0, education: [], bio: '', rating: 0, reviewsCount: 0, schedule: defaultSchedule(),
        slotLength: 30, autoConfirm: false, videoConsult: true, blockedDates: [],
        practice: { name: d.practiceName || `${apiUser.name} Clinic`, address: d.practiceAddress || '', phone: '' },
        createdAt: apiUser.createdAt,
      };
      db.doctors.push(doctor);
    }
    Object.assign(doctor, {
      apiId: d.id,
      specialtyId: appSpecialtyId(d.specialty?.name) || doctor.specialtyId,
      licenseNumber: d.licenseNumber,
      governorate: appGovernorateId(d.governorate?.name),
      city: d.city?.name ?? '',
      // Practice profile – the database is the source of truth
      clinicId: rememberClinic(db, d.clinic),
      pin: d.location ?? null,   // own-practice map pin { latitude, longitude } (a listed clinic has its own)
      practice: { name: d.practiceName || '', address: d.practiceAddress || '', phone: d.practicePhone || '' },
      fee: d.fee,
      experience: d.experience ?? 0,
      bio: d.bio || '',
      videoConsult: !!d.videoConsult,
      languages: (d.languages || []).map((l) => appLanguageId(l.name)).filter(Boolean),
      insurances: (d.insurances || []).map((i) => appInsurerId(i.name)).filter(Boolean),
      education: (d.education || []).map(({ degree, institution, year }) => ({ degree, institution, year })),
      ...planningFrom(d.planning),   // working hours, slot length, auto-confirm, days off – from the database
      verification: {
        status: d.verification.status, reason: d.verification.reason || '', resubmitted: !!d.verification.resubmitted,
        note: d.verification.note || '', submittedAt: d.verification.submittedAt, reviewedAt: d.verification.reviewedAt,
      },
    });
  }

  return user;
}

/** Copy an API user into the browser copy, point this tab to it, and return the user in the app's shape. */
export function mirrorUser(apiUser, { remember = true } = {}) {
  return request((db) => {
    const user = upsertUserCopy(db, apiUser);
    // The pointer only says which user's copy this tab shows (the real sign-in is the HttpOnly cookie), so it
    // is the same for the same user every time. A new random value on each /auth/me made two open tabs
    // change it for each other without end (each change is a "storage" event in the other tab).
    const token = `tok_api_${apiUser.id}`;   // the API id: the same in every tab (local ids are not)
    const existing = db.sessions[token];
    if (!existing || existing.remember !== remember) {
      db.sessions[token] = { userId: user.id, createdAt: existing?.createdAt ?? new Date().toISOString(), remember };
    }
    setToken(token, remember);   // writes nothing when it is already this value
    return publicUser(user);
  });
}

export function closeLocalSession() {
  return request((db) => {
    const t = getToken();
    if (t) delete db.sessions[t];
    setToken(null);
    return true;
  });
}

/**
 * Admin: copy doctor applications from the API (GET /doctors) into the browser copy, without touching
 * the admin's own session. Returns the browser ids of those doctors, in the API's order.
 */
export function mirrorDoctorApplications(applications) {
  return request((db) => applications.map((app) => {
    const user = upsertUserCopy(db, {
      id: app.user.id, role: 'doctor', name: app.user.name, email: app.user.email, phone: app.user.phone,
      status: app.user.status, emailVerified: app.user.emailVerified, createdAt: app.user.createdAt,
      language: 'en', notifications: {}, doctor: app,
    });
    return db.doctors.find((d) => d.userId === user.id).id;
  }));
}

// ---- public directory (Find a doctor) ----

/** Browser id of a doctor from the database: stable, so a profile link works in any browser. */
export const publicDoctorId = (apiDoctorId) => `d_api_${apiDoctorId}`;
export const apiIdOfPublicDoctor = (id) => { const m = /^d_api_(\d+)$/.exec(String(id)); return m ? Number(m[1]) : null; };

/**
 * Copies public doctors (GET /directory/doctors) into the browser store so the profile and booking pages,
 * which still read it, show the same doctors. Never touches the signed-in user's own session.
 * Returns the browser ids, in the same order.
 */
export function mirrorPublicDoctors(items) {
  return request((db) => items.map((p) => {
    let doctor = db.doctors.find((d) => d.apiId === p.id);
    let user = doctor && db.users.find((u) => u.id === doctor.userId);
    if (!user) user = db.users.find((u) => u.apiId === p.userId && u.role === 'doctor');
    if (!user) {
      user = { id: `u_api_${p.userId}`, apiId: p.userId, role: 'doctor', email: '', phone: '', passwordHash: '', createdAt: p.verifiedAt || new Date().toISOString(), settings: { language: 'en', notifications: {} } };
      db.users.push(user);
    }
    Object.assign(user, { name: p.name, status: 'active', emailVerified: true, gender: appGender(p.gender) || user.gender || '' });
    if (!doctor) {
      doctor = {
        id: publicDoctorId(p.id), userId: user.id, schedule: defaultSchedule(), slotLength: 30, autoConfirm: false, blockedDates: [],
        createdAt: p.verifiedAt || new Date().toISOString(),
      };
      db.doctors.push(doctor);
    }
    Object.assign(doctor, {
      apiId: p.id,
      specialtyId: appSpecialtyId(p.specialty?.name),
      governorate: appGovernorateId(p.governorate?.name),
      city: p.city?.name ?? '',
      clinicId: p.practice.kind === 'clinic'
        ? rememberClinic(db, { id: p.practice.clinicId, name: p.practice.name, address: p.practice.address, phone: p.practice.phone, type: p.practice.type }, { city: p.city, governorate: p.governorate })
        : null,
      practice: { name: p.practice.name || '', address: p.practice.address || '', phone: p.practice.phone || '' },
      fee: p.fee, experience: p.experience ?? 0, bio: p.bio || '', videoConsult: !!p.videoConsult,
      rating: p.rating ?? 0, reviewsCount: p.reviewsCount ?? 0,
      languages: (p.languages || []).map((l) => appLanguageId(l.name)).filter(Boolean),
      insurances: (p.insurances || []).map((i) => appInsurerId(i.name)).filter(Boolean),
      education: p.education || [],
      pin: p.practice.kind === 'own' ? p.location : null,
      position: p.location,                     // where the doctor practises (clinic or own pin), else the town centre
      positionApprox: !!p.locationApprox,       // true: no exact pin yet, shown at the centre of the doctor's town
      ...planningFrom(p.planning),
      // Times already booked (no patient details): the profile and cards compute free slots from them
      busy: (p.busy || []).map((b) => ({ ...b, doctorId: doctor.id, status: 'confirmed' })),
      verification: { ...(doctor.verification || {}), status: 'approved' },
    });
    return doctor.id;
  }));
}

/** A database doctor who is no longer public (suspended, not approved…): hide the browser copy too. */
export function hidePublicDoctor(apiDoctorId) {
  return request((db) => {
    const me = db.sessions[getToken()]?.userId;
    const d = db.doctors.find((x) => x.apiId === apiDoctorId);
    if (d && d.userId !== me) d.verification = { ...(d.verification || {}), status: 'hidden' };
  });
}


/** Admin: copy users from GET /users into the browser store (never touches the admin's session). Returns them in the app's shape. */
export function mirrorUsers(apiUsers) {
  return request((db) => apiUsers.map((u) => publicUser(upsertUserCopy(db, u))));
}

/** Removes the browser copy of a deleted account (and its doctor profile) */
export function forgetUser(userId) {
  return request((db) => {
    db.doctors = db.doctors.filter((d) => d.userId !== userId);
    db.users = db.users.filter((u) => u.id !== userId);
  });
}
