// doctor-title.js – doctors' names are stored with their title.
// A name that already starts with one keeps it: "Dr. ", or in Arabic script "د. ", "دكتور", "الدكتورة"…
// Otherwise an Arabic-script name gets "د. " and any other name "Dr. ", so "سامي حداد" never becomes
// "Dr. سامي حداد" (mixed scripts that also display out of order in right-to-left text).
// The website uses the same rule (clinicfinder-web/src/lib/format.js).
const DOCTOR_TITLE = /^(?:dr\.?\s+|د\.\s*|(?:ال)?دكتور(?:ة)?\s+)/i;

export const hasDoctorTitle = (name = '') => DOCTOR_TITLE.test(String(name).trim());

export function withDoctorTitle(name = '') {
  const n = String(name).trim();
  if (!n || hasDoctorTitle(n)) return n;
  return /^[\u0600-\u06FF]/.test(n) ? `د. ${n}` : `Dr. ${n}`;
}
