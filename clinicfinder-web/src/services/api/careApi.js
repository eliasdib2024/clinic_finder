// Care endpoints of clinicfinder-api: the doctor's week, free slots, appointments, prescriptions,
// the doctor's patients and notifications. Every answer is turned into the shape the pages already use
// (the shape the pages use), so the pages do not need to know the API's field names.
import { http, queryString, pageFrom } from '../http';
import { tx } from '../../lib/i18n';
import { translated } from './authApi';
import { publicDoctorId, apiIdOfPublicDoctor, planningFrom } from './bridge';
import { appGender, appSpecialtyId } from './lookups';

// Every API call goes through here: errors come back translated, with field messages under the right inputs
const api = async (fn) => { try { return await fn(); } catch (err) { throw translated(err); } };

// ---- ids: the pages use strings (route params, <select> values); the API uses numbers
const num = (id) => Number(String(id).replace(/^\D+_?/, ''));
/** Browser doctor id ('d_api_12', or the signed-in doctor's own copy) → database id */
export const doctorApiId = (id, fallback) => apiIdOfPublicDoctor(id) ?? fallback ?? null;

// ---- mappers: API → the pages' shapes
const location = (practice) => `${practice.kind === 'clinic' ? practice.name : (practice.name || tx('Private practice'))}, ${tx(practice.city || '')}`;

const patientView = (p) => p && ({
  id: String(p.id), name: p.name, phone: p.phone, email: p.email, gender: appGender(p.gender ? { name: p.gender } : null),
  dob: p.dob || '', bloodType: p.bloodType || '', allergies: p.allergies || [],
  insurance: p.insurance ? tx(p.insurance) : null, insuranceNumber: p.insuranceNumber || '',
});

export function appointmentFromApi(a) {
  return {
    id: String(a.id),
    doctorId: publicDoctorId(a.doctor.id),
    patientId: String(a.patient.id),
    date: a.date, time: a.time, duration: a.duration, type: a.type, reason: a.reason,
    status: a.status, statusNote: a.statusNote, lateCancellation: a.lateCancellation,
    ...(a.rescheduledFrom && { rescheduledFrom: a.rescheduledFrom }),
    createdAt: a.createdAt, updatedAt: a.updatedAt,
    history: a.history.map((h) => ({ status: h.status, at: h.at, by: h.by === null ? 'system' : String(h.by), note: h.note })),
    doctor: {
      id: publicDoctorId(a.doctor.id), name: a.doctor.name, fee: a.doctor.fee, autoConfirm: a.doctor.autoConfirm,
      specialty: tx(a.doctor.specialty?.name ?? ''), specialtyId: appSpecialtyId(a.doctor.specialty?.name),
      location: location(a.doctor.practice), address: a.doctor.practice.address,
    },
    patient: patientView(a.patient),
    prescriptionId: a.prescriptionId === null ? null : String(a.prescriptionId),
  };
}

export function prescriptionFromApi(p) {
  return {
    id: String(p.id), code: p.code, date: p.date, diagnosis: p.diagnosis, notes: p.notes, followUp: p.followUp,
    medications: p.medications, createdAt: p.createdAt,
    appointmentId: p.appointmentId === null ? null : String(p.appointmentId),
    doctorId: publicDoctorId(p.doctor.id),
    patientId: String(p.patient.id),
    doctor: { ...p.doctor, id: publicDoctorId(p.doctor.id), specialty: tx(p.doctor.specialty ?? '') },
    patient: patientView(p.patient),
  };
}

// ---- the doctor's week
export const getMySchedule = () => api(async () => planningFrom(await http.get('/doctors/me/schedule')));

export const saveMySchedule = ({ schedule, slotLength, autoConfirm, blockedDates }) => api(async () => {
  const body = {
    schedule: Object.fromEntries(Object.entries(schedule).map(([day, c]) => [day, {
      enabled: !!c.enabled, start: c.start, end: c.end, breaks: (c.breaks || []).map(({ start, end }) => ({ start, end })),
    }])),
    slotLength: Number(slotLength),
    autoConfirm: !!autoConfirm,
    blockedDates: (blockedDates || []).map(({ date, note }) => ({ date, note: note || '' })),
  };
  // "schedule.mon.end" → the form shows it under Monday
  try {
    const { planning, clashes } = await http.put('/doctors/me/schedule', body);
    return { planning: planningFrom(planning), clashes };
  } catch (err) {
    if (err.fields) {   // "schedule.mon.breaks.0" → "mon": the Schedule page shows one message per day
      err.fields = Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [k.replace(/^schedule\.(\w+).*$/, '$1'), v]));
    }
    throw err;
  }
});

// ---- free slots of a public doctor
export const getSlots = (apiDoctorId, date) => api(async () => (await http.get(`/directory/doctors/${apiDoctorId}/slots?date=${date}`)).slots);
export const getAvailability = (apiDoctorId, days) => api(async () => (await http.get(`/directory/doctors/${apiDoctorId}/availability?days=${days}`)).days);

// ---- appointments
/**
 * One page of the caller's appointments, searched, filtered and sorted by the API:
 * { scope, status (one or a list), date, dateFrom, dateTo, type, doctorId, patientId, q, sortBy, order, page, pageSize }
 * → { items, total, pagination, counts: { all, byStatus, byScope } }
 */
export const listAppointments = (params = {}) => api(async () =>
  pageFrom(await http.get(`/appointments?${queryString({ ...params, q: params.q?.trim() })}`), appointmentFromApi));
export const getAppointment = (id) => api(async () => appointmentFromApi(await http.get(`/appointments/${num(id)}`)));
export const createAppointment = ({ apiDoctorId, date, time, type, reason }) => api(async () =>
  appointmentFromApi(await http.post('/appointments', { doctorId: apiDoctorId, date, time, type, reason: String(reason).trim() })));
export const rescheduleAppointment = (id, { date, time }) => api(async () => appointmentFromApi(await http.patch(`/appointments/${num(id)}/reschedule`, { date, time })));
export const cancelAppointment = (id, reason = '') => api(async () => appointmentFromApi(await http.post(`/appointments/${num(id)}/cancel`, { reason: String(reason || '').trim() })));
export const updateAppointmentStatus = (id, status, note = '') => api(async () =>
  appointmentFromApi(await http.patch(`/appointments/${num(id)}/status`, { status, note: String(note || '').trim() })));

// ---- prescriptions
// "Possible allergy conflict: patient is allergic to Penicillin." → shown in the reader's language
const allergyText = (msg) => {
  const m = /^Possible allergy conflict: patient is allergic to (.+)\.$/.exec(String(msg));
  return m ? tx('Possible allergy conflict: patient is allergic to {0}.', { 0: m[1] }) : msg;
};
/**
 * One page of prescriptions: { q, doctorId, patientId, medication, dateFrom, dateTo, sortBy, order, page, pageSize }
 * → { items, total, pagination, facets: { doctors: [{ id, name }] } }
 */
export const listPrescriptions = (params = {}) => api(async () =>
  pageFrom(await http.get(`/prescriptions?${queryString({ ...params, q: params.q?.trim() })}`), prescriptionFromApi));
export const getPrescription = (id) => api(async () => prescriptionFromApi(await http.get(`/prescriptions/${num(id)}`)));
export const verifyPrescription = (code) => api(async () => {
  const v = await http.get(`/prescriptions/verify/${encodeURIComponent(code)}`);
  return { ...v, doctor: { ...v.doctor, specialty: tx(v.doctor.specialty ?? '') } };
});
export const createPrescription = ({ patientId, appointmentId, diagnosis, medications, notes, followUp, acknowledgeAllergies = false }) => api(async () => {
  const all = medications.map((m, row) => ({ row, name: String(m.name || '').trim(), dose: String(m.dose || '').trim(), frequency: String(m.frequency || '').trim(), duration: String(m.duration || '').trim(), notes: String(m.notes || '').trim() }))
    .filter((m) => m.name || m.dose || m.frequency || m.duration);
  const rows = all.map(({ row, ...m }) => m);
  const formRow = (i) => all[Number(i)]?.row ?? i;   // the API counts only filled rows; the form counts every row
  const body = {
    patientId: num(patientId),
    appointmentId: appointmentId ? num(appointmentId) : null,
    diagnosis: String(diagnosis || '').trim(),
    medications: rows,
    notes: String(notes || '').trim(),
    followUp: followUp && (followUp.date || followUp.note) ? { date: followUp.date, note: String(followUp.note || '').trim() } : null,
    acknowledgeAllergies: !!acknowledgeAllergies,
  };
  let rx;
  try {
    rx = await http.post('/prescriptions', body, { fieldMap: { 'followUp.date': 'followUpDate' } });
  } catch (err) {
    // "medications.1.name" → "m1name": the form shows the message under that row's field
    if (err.fields) err.fields = Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [k.replace(/^medications\.(\d+)\.(\w+)$/, (_, i, f) => `m${formRow(i)}${f}`), allergyText(v)]));
    if (err.code === 'PRESCRIPTION_ALLERGY_CONFLICT' || (err.status === 409 && /^Possible allergy conflict/.test(err.message))) err.message = tx('Possible allergy conflict. Review the medications, or confirm to prescribe anyway.');
    throw err;
  }
  return { ...prescriptionFromApi(rx), appointmentCompleted: rx.appointmentCompleted };
});

/** The doctor emails the prescription to the patient (a PDF built by the API) → { sentTo, fileName, code } */
export const emailPrescription = (id, { language } = {}) => api(() => http.post(`/prescriptions/${num(id)}/email`, language ? { language } : {}));

// ---- the doctor's patients
/** One page of the doctor's patients: { q, filter ('upcoming' | 'allergies'), sortBy, order, page, pageSize } */
export const listMyPatients = (params = {}) => api(async () => pageFrom(await http.get(`/doctors/me/patients?${queryString({ ...params, q: params.q?.trim() })}`), (p) => ({
  ...patientView(p), status: p.status, visits: p.visits, lastVisit: p.lastVisit, nextVisit: p.nextVisit, totalAppointments: p.totalAppointments,
})));
export const getPatientRecord = (patientId) => api(async () => {
  const r = await http.get(`/doctors/me/patients/${num(patientId)}`);
  return { patient: patientView(r.patient), appointments: r.appointments.map(appointmentFromApi), prescriptions: r.prescriptions.map(prescriptionFromApi) };
});

// ---- notifications
// { background: true } when the bell checks on its own every 20 s (does not count as using the account)
export const listNotifications = ({ background = false } = {}) => api(async () => (await http.get('/notifications', { background })).items);
export const markNotificationRead = (id) => api(() => http.patch(`/notifications/${num(id)}/read`));
export const markAllNotificationsRead = () => api(() => http.post('/notifications/read-all'));
