// profile-completion.js – what a patient or doctor still has to fill in after signing up.
// Works on the user JSON (toUserDto), so the website and the reminder notification use the same list.
//
// Each item: { key, label, link } – link is the website page where it is filled in.
// The order matters: right after sign-up the user is taken to the page of the FIRST missing item.

const PATIENT_ITEMS = [
  { key: 'bloodType', label: 'Blood type', link: '/patient/settings?tab=health', done: (u) => !!u.patient?.bloodType },
  { key: 'emergencyContact', label: 'Emergency contact', link: '/patient/settings?tab=health', done: (u) => !!u.patient?.emergencyContact },
  { key: 'gender', label: 'Gender', link: '/patient/settings?tab=profile', done: (u) => !!u.gender },
];

const DOCTOR_ITEMS = [
  { key: 'bio', label: 'Biography', link: '/doctor/profile', done: (u) => !!u.doctor?.bio?.trim() },
  { key: 'languages', label: 'Languages spoken', link: '/doctor/profile', done: (u) => (u.doctor?.languages?.length ?? 0) > 0 },
  { key: 'education', label: 'Education & training', link: '/doctor/profile', done: (u) => (u.doctor?.education?.length ?? 0) > 0 },
  {
    key: 'location', label: 'Where you practise', link: '/doctor/profile',
    // a listed clinic, or an own practice with an address and a pin on the map
    done: (u) => !!u.doctor?.clinic || (!!u.doctor?.practiceAddress?.trim() && !!u.doctor?.location),
  },
  { key: 'schedule', label: 'Opening hours', link: '/doctor/schedule', done: (u) => !!u.doctor?.planning?.configured },
  { key: 'gender', label: 'Gender', link: '/doctor/settings?tab=profile', done: (u) => !!u.gender },
];

/** { complete, done, total, missing: [{ key, label, link }] } – null for roles without a profile to complete */
export function profileCompletionOf(user) {
  const items = user.role === 'patient' ? PATIENT_ITEMS : user.role === 'doctor' ? DOCTOR_ITEMS : null;
  if (!items) return null;
  const missing = items.filter((i) => !i.done(user)).map(({ key, label, link }) => ({ key, label, link }));
  return { complete: missing.length === 0, done: items.length - missing.length, total: items.length, missing };
}
