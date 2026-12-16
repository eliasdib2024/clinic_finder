// includes.js – what to load with a user so the API can return the full profile in one query
export const USER_PROFILE_INCLUDE = {
  gender: true,
  patient: {
    include: {
      city: { include: { governorate: true } },
      bloodType: true,
      insurance: true,
      allergies: { orderBy: { id: 'asc' } },
    },
  },
  doctor: {
    include: {
      specialty: true,
      city: { include: { governorate: true } },
      clinic: { include: { city: { include: { governorate: true } } } },
      languages: { include: { language: true }, orderBy: { languageId: 'asc' } },
      insurances: { include: { insurance: true }, orderBy: { insuranceId: 'asc' } },
      educations: { orderBy: [{ year: 'desc' }, { id: 'asc' }] },
      workingHours: { include: { breaks: { orderBy: { start: 'asc' } } } },
      blockedDates: { orderBy: { date: 'asc' } },
    },
  },
};

// A doctor patients can find: approved by an administrator, active account, confirmed email
export const VISIBLE_DOCTOR = {
  verificationStatus: 'approved',
  user: { status: 'active', emailVerified: true },
};

// What the public doctor card / profile needs (see toPublicDoctorDto)
export const PUBLIC_DOCTOR_INCLUDE = {
  user: { select: { fullName: true, gender: true } },
  specialty: true,
  city: { include: { governorate: true } },
  clinic: { include: { clinicType: true, city: { include: { governorate: true } } } },
  languages: { include: { language: true }, orderBy: { languageId: 'asc' } },
  insurances: { include: { insurance: true }, orderBy: { insuranceId: 'asc' } },
  educations: { orderBy: [{ year: 'desc' }, { id: 'asc' }] },
  workingHours: { include: { breaks: { orderBy: { start: 'asc' } } } },
  blockedDates: { orderBy: { date: 'asc' } },
};
