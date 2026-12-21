// allergies.js – does a medicine conflict with a patient's allergies?
// The medicine's allergen group comes from the `medications` table. The words below tell which allergy
// texts belong to a group ("allergic to beta-lactams" → penicillin). This is a rule, not data: groups
// that are not listed here still match on their own name ("statin" allergy ↔ "statin" group).
// The website uses the same rule (clinicfinder-web/src/lib/allergies.js) to warn while the doctor types.
// Patients type their allergies in English, French or Arabic, so each group lists the words in all three.
// French needs no extra words for most groups: once accents are removed, "pénicilline" contains "penicillin".
export const ALLERGY_GROUP_WORDS = {
  penicillin: ['penicillin', 'amoxicillin', 'ampicillin', 'beta-lactam', 'augmentin',
    'بنسلين', 'بنيسلين', 'بنسيلين', 'بنيسيلين', 'أموكسيسيلين', 'اموكسيسلين', 'أمبيسيلين', 'أوغمنتين', 'بيتا لاكتام'],
  cephalosporin: ['cephalosporin', 'cef', 'سيفالوسبورين', 'سيفوروكسيم', 'سيفترياكسون'],
  sulfa: ['sulfa', 'sulfonamide', 'sulphonamide', 'sulfamide', 'سلفا', 'سلفوناميد'],
  nsaid: ['nsaid', 'aspirin', 'ibuprofen', 'diclofenac', 'naproxen', 'anti-inflammatoire', 'voltaren', 'brufen',
    'مضادات الالتهاب', 'مضاد الالتهاب', 'مضاد للالتهاب', 'أسبرين', 'إيبوبروفين', 'بروفين', 'ديكلوفيناك', 'فولتارين', 'نابروكسين'],
  macrolide: ['macrolide', 'azithromycin', 'erythromycin', 'clarithromycin',
    'ماكروليد', 'أزيثرومايسين', 'أزيثروميسين', 'إريثرومايسين', 'إريثروميسين', 'كلاريثرومايسين', 'كلاريثروميسين'],
  opioid: ['opioid', 'codeine', 'morphine', 'tramadol', 'opiace', 'أفيون', 'مورفين', 'كودايين', 'كودين', 'ترامادول'],
  fluoroquinolone: ['quinolone', 'ciprofloxacin', 'levofloxacin', 'كينولون', 'سيبروفلوكساسين', 'ليفوفلوكساسين'],
  tetracycline: ['tetracycline', 'doxycycline', 'تتراسيكلين', 'دوكسيسيكلين'],
  paracetamol: ['paracetamol', 'acetaminophen', 'panadol', 'doliprane', 'باراسيتامول', 'أسيتامينوفين', 'بنادول'],
  'ace-inhibitor': ['ace inhibitor', 'lisinopril', 'ramipril', 'inhibiteur de l enzyme de conversion',
    'مثبطات الإنزيم المحول', 'مثبط الإنزيم المحول', 'ليزينوبريل', 'راميبريل'],
  statin: ['statin', 'ستاتين'],
};

// Comparable form of a text: lower case, no accents (é → e), apostrophes as spaces, and Arabic without
// vowel marks or tatweel, with the alef / hamza / taa marbuta / yaa variants written one way.
export const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/[’'`]/g, ' ').replace(/\s+/g, ' ').trim();
const wordsOf = (group) => [group, ...(ALLERGY_GROUP_WORDS[group] ?? [])].map(norm).filter(Boolean);

/**
 * The patient's allergies that conflict with a medicine.
 * medications: rows of the medications table [{ name, allergenGroup }] (to find the typed medicine's group).
 */
export function allergyConflicts(medName, allergies = [], medications = []) {
  const name = norm(medName);
  if (!name) return [];
  const group = medications.find((m) => norm(m.name) === name)?.allergenGroup ?? null;
  const groups = new Set([...Object.keys(ALLERGY_GROUP_WORDS), ...medications.map((m) => norm(m.allergenGroup)).filter(Boolean)]);
  return allergies.filter((raw) => {
    const a = norm(raw);
    if (!a) return false;
    if (name.includes(a)) return true;                                     // "Penicillin V" vs allergy "penicillin"
    for (const g of groups) {
      const words = wordsOf(g);
      if (!words.some((w) => a.includes(w))) continue;                     // this allergy belongs to group g
      if (norm(group) === g) return true;                                  // the medicine is in group g
      if (words.some((w) => name.includes(w))) return true;                // or its name says so
    }
    return false;
  });
}
