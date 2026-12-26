// serializers.js – turn database rows into the JSON the API returns.
// Never returns passwordHash, reset codes or verification tokens.
import { planOf } from '../services/schedule.service.js';
import { profileCompletionOf } from './profile-completion.js';

const day = (d) => (d ? d.toISOString().slice(0, 10) : null);
const ref = (row) => (row ? { id: row.id, name: row.name } : null);
const point = (latitude, longitude) => (latitude != null && longitude != null ? { latitude, longitude } : null);
const governorateOf = (city) => (city?.governorate ? { id: city.governorate.id, name: city.governorate.name } : null);

export function toPatientDto(p) {
  if (!p) return null;
  return {
    id: p.id,
    dob: day(p.dob),
    governorate: governorateOf(p.city),
    city: ref(p.city),
    bloodType: ref(p.bloodType),
    insurance: ref(p.insurance),
    insuranceNumber: p.insuranceNumber,
    emergencyContact: p.emergencyContact,
    allergies: (p.allergies ?? []).map((a) => a.name),
    noKnownAllergies: p.noKnownAllergies,
    onboarding: p.onboarding,
  };
}

export function toDoctorDto(d) {
  if (!d) return null;
  return {
    id: d.id,
    licenseNumber: d.license,
    specialty: d.specialty ? { id: d.specialty.id, name: d.specialty.name, icon: d.specialty.icon } : null,
    governorate: governorateOf(d.city),
    city: ref(d.city),
    clinic: d.clinic ? {
      id: d.clinic.id, name: d.clinic.name, address: d.clinic.address, phone: d.clinic.phone, type: d.clinic.clinicType?.desc ?? null,
      city: ref(d.clinic.city), governorate: governorateOf(d.clinic.city), location: point(d.clinic.latitude, d.clinic.longitude),
    } : null,                                    // null = own practice (practiceName/Address/Phone below)
    practiceName: d.practiceName,
    practiceAddress: d.practiceAddress,
    practicePhone: d.practicePhone,
    location: point(d.latitude, d.longitude),    // own practice pin (null for a listed clinic, or not set yet)
    fee: Number(d.fee),
    experience: d.experience,
    bio: d.bio,
    videoConsult: d.videoConsult,
    languages: (d.languages ?? []).map((l) => ref(l.language)),
    insurances: (d.insurances ?? []).map((i) => ref(i.insurance)),
    education: (d.educations ?? []).map(({ id, degree, institution, year }) => ({ id, degree, institution, year })),
    verification: {
      status: d.verificationStatus,
      reason: d.verificationReason,
      resubmitted: d.verificationResubmitted,
      note: d.verificationNote,
      submittedAt: d.verificationSubmittedAt,
      reviewedAt: d.verificationReviewedAt,
    },
    ...(d.workingHours && { planning: planOf(d) }),   // the week, slot length, auto-confirm, blocked dates
  };
}

export function toUserDto(u) {
  if (!u) return null;
  const dto = {
    id: u.id,
    role: u.role,
    name: u.fullName,
    email: u.email,
    phone: u.phone,
    gender: u.gender ? { id: u.gender.id, name: u.gender.desc } : null,
    status: u.status,
    statusReason: u.statusReason,
    emailVerified: u.emailVerified,
    language: u.language,
    notifications: {
      email: u.notifyEmail, sms: u.notifySms, reminders: u.notifyReminders,
      newBooking: u.notifyNewBooking, marketing: u.notifyMarketing,
    },
    createdAt: u.createdAt,
    ...(u.role === 'patient' && { patient: toPatientDto(u.patient) }),
    ...(u.role === 'doctor' && { doctor: toDoctorDto(u.doctor) }),
  };
  const completion = profileCompletionOf(dto);
  if (completion) dto.profileCompletion = completion;   // what is still missing after sign-up (patients and doctors)
  return dto;
}

// Admin view of a doctor application
export function toDoctorApplicationDto(d) {
  return {
    ...toDoctorDto(d),
    user: d.user && {
      id: d.user.id, name: d.user.fullName, email: d.user.email, emailVerified: d.user.emailVerified,
      phone: d.user.phone, status: d.user.status, createdAt: d.user.createdAt,
    },
    reviewedBy: d.reviewedBy ? { id: d.reviewedBy.id, name: d.reviewedBy.fullName } : null,
  };
}

// One page of a list, with its pagination metadata (see utils/pagination.js)
export { paged as page } from './pagination.js';

// A doctor as patients and guests see them (no email, no personal phone, no license number).
// `position` is where the doctor practises: their listed clinic, or the pin of their own practice.
export const positionOf = (d) => point(d.clinic ? d.clinic.latitude : d.latitude, d.clinic ? d.clinic.longitude : d.longitude);

/**
 * Where to show a doctor on a map: the clinic's or practice's exact pin, or – when there is none yet –
 * the centre of their town, flagged approx so the website can say "approximate location".
 */
export function placeOf(d) {
  const exact = positionOf(d);
  if (exact) return { location: exact, approx: false };
  const town = d.clinic?.city ?? d.city;
  const centre = town ? point(town.latitude, town.longitude) : null;
  return { location: centre, approx: !!centre };
}

export function toPublicDoctorDto(d, { distanceKm, distanceApprox = false, busy, nextAvailable } = {}) {
  const city = d.clinic?.city ?? d.city;
  return {
    id: d.id,
    userId: d.userId,
    name: d.user.fullName,
    gender: d.user.gender ? { id: d.user.gender.id, name: d.user.gender.desc } : null,
    specialty: { id: d.specialty.id, name: d.specialty.name, icon: d.specialty.icon },
    fee: Number(d.fee),
    experience: d.experience,
    rating: Number(d.rating),
    reviewsCount: d.reviewsCount,
    videoConsult: d.videoConsult,
    bio: d.bio,
    languages: (d.languages ?? []).map((l) => ref(l.language)),
    insurances: (d.insurances ?? []).map((i) => ref(i.insurance)),
    education: (d.educations ?? []).map(({ degree, institution, year }) => ({ degree, institution, year })),
    practice: d.clinic
      ? { kind: 'clinic', clinicId: d.clinic.id, name: d.clinic.name, address: d.clinic.address || null, phone: d.clinic.phone, type: d.clinic.clinicType?.desc ?? null }
      : { kind: 'own', clinicId: null, name: d.practiceName, address: d.practiceAddress || null, phone: d.practicePhone, type: null },
    location: placeOf(d).location,      // the clinic's / practice's pin, else the centre of the doctor's town
    locationApprox: placeOf(d).approx,  // true: no exact pin yet, the town centre is shown instead
    distanceKm: distanceKm ?? null,     // only when the request gave a position
    distanceApprox: distanceKm != null && distanceApprox,   // true: measured to the centre of the doctor's town (no exact location yet)
    city: ref(city),
    governorate: governorateOf(city),
    verifiedAt: d.verificationReviewedAt,
    // Booking: the week and the times already taken (no patient details), so the website can show free slots.
    // The API checks the slot again when the booking is made.
    planning: d.workingHours ? (({ configured, ...p }) => p)(planOf(d)) : undefined,
    busy: busy?.map(({ date, time, duration }) => ({ date, time, duration })),
    nextAvailable: nextAvailable === undefined ? undefined : nextAvailable,
  };
}

