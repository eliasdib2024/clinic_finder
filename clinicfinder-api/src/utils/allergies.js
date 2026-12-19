// allergies.js – does a medicine conflict with a patient's allergies?
// The medicine's allergen group comes from the `medications` table. The words below tell which allergy
// texts belong to a group ("allergic to beta-lactams" → penicillin). This is a rule, not data: groups
// that are not listed here still match on their own name ("statin" allergy ↔ "statin" group).
// The website uses the same rule (clinicfinder-web/src/lib/allergies.js) to warn while the doctor types.
export const ALLERGY_GROUP_WORDS = {
  penicillin: ['penicillin', 'amoxicillin', 'ampicillin', 'beta-lactam'],
  cephalosporin: ['cephalosporin', 'cef'],
  sulfa: ['sulfa', 'sulfonamide', 'sulphonamide'],
  nsaid: ['nsaid', 'aspirin', 'ibuprofen', 'diclofenac', 'naproxen'],
  macrolide: ['macrolide', 'azithromycin', 'erythromycin', 'clarithromycin'],
  opioid: ['opioid', 'codeine', 'morphine', 'tramadol'],
  fluoroquinolone: ['quinolone', 'ciprofloxacin', 'levofloxacin'],
  tetracycline: ['tetracycline', 'doxycycline'],
  paracetamol: ['paracetamol', 'acetaminophen'],
  'ace-inhibitor': ['ace inhibitor', 'lisinopril', 'ramipril'],
  statin: ['statin'],
};

const norm = (s) => String(s ?? '').toLowerCase().trim();
const wordsOf = (group) => [norm(group), ...(ALLERGY_GROUP_WORDS[norm(group)] ?? [])].filter(Boolean);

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
