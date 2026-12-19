// Does a medicine conflict with a patient's allergies? The same rule as the API
// (clinicfinder-api/src/utils/allergies.js), so the warning shown while the doctor types matches the
// check the API makes when the prescription is issued.
// The medicine's allergen group comes from the medicines list (the database's `medications` table, via
// /lookups – Admin → Catalog → Medications). The words below say which allergy texts belong to a group.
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
const groupOfRow = (m) => norm(m.group ?? m.allergenGroup);
const wordsOf = (group) => [norm(group), ...(ALLERGY_GROUP_WORDS[norm(group)] ?? [])].filter(Boolean);

/**
 * Returns the patient allergies that conflict with a medication name.
 * medications: the medicines list [{ name, group }] (catalog.medications).
 */
export function allergyConflicts(medName, allergies = [], medications = []) {
  const name = norm(medName);
  if (!name) return [];
  const group = groupOfRow(medications.find((m) => norm(m.name) === name) ?? {});
  const groups = new Set([...Object.keys(ALLERGY_GROUP_WORDS), ...medications.map(groupOfRow).filter(Boolean)]);
  return allergies.filter((raw) => {
    const a = norm(raw);
    if (!a) return false;
    if (name.includes(a)) return true;
    for (const g of groups) {
      const words = wordsOf(g);
      if (!words.some((w) => a.includes(w))) continue;
      if (group === g) return true;
      if (words.some((w) => name.includes(w))) return true;
    }
    return false;
  });
}
