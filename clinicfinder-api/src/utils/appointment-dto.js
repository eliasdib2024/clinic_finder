// appointment-dto.js – what the API returns for an appointment
import { fromDbDate, fromDbTime } from './time.js';

const fromDbStatus = (s) => (s === 'no_show' ? 'no-show' : s);

/** The doctor's practice: a listed clinic, or their own address */
export const practiceOf = (d) => (d.clinic
  ? { kind: 'clinic', clinicId: d.clinic.id, name: d.clinic.name, address: d.clinic.address, phone: d.clinic.phone, city: d.clinic.city?.name ?? d.city?.name }
  : { kind: 'own', clinicId: null, name: d.practiceName, address: d.practiceAddress, phone: d.practicePhone, city: d.city?.name });

export const patientSummary = (p) => ({
  id: p.user.id,               // the patient's user id – the one used everywhere else in the API
  patientId: p.id,
  name: p.user.fullName,
  phone: p.user.phone,
  email: p.user.email,
  gender: p.user.gender?.desc ?? null,
  dob: fromDbDate(p.dob),
  bloodType: p.bloodType?.name ?? null,
  allergies: (p.allergies ?? []).map((a) => a.name),
  insurance: p.insurance?.name ?? null,
  insuranceNumber: p.insuranceNumber ?? null,
});

export function toAppointmentDto(a) {
  const d = a.doctor;
  return {
    id: a.id,
    date: fromDbDate(a.date),
    time: fromDbTime(a.time),
    duration: a.duration,
    type: a.type === 'video' ? 'video' : 'in-person',
    reason: a.reason ?? '',
    status: fromDbStatus(a.status.name),
    statusNote: a.statusNote ?? '',
    lateCancellation: a.lateCancellation,
    rescheduledFrom: a.rescheduledFromDate ? { date: fromDbDate(a.rescheduledFromDate), time: fromDbTime(a.rescheduledFromTime) } : null,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
    history: (a.history ?? []).map((h) => ({ status: fromDbStatus(h.status.name), at: h.changedAt, by: h.changedById, note: h.note ?? '' })),
    prescriptionId: a.prescription?.id ?? null,
    doctor: {
      id: d.id,
      userId: d.userId,
      name: d.user.fullName,
      fee: Number(d.fee),
      autoConfirm: d.autoConfirm,
      specialty: d.specialty ? { id: d.specialty.id, name: d.specialty.name } : null,
      practice: practiceOf(d),
    },
    patient: patientSummary(a.patient),
  };
}
