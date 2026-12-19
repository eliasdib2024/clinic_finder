// Starting list of medicines for the `medications` table (npm run db:seed).
// [name, allergen group]. Admins edit the list in Admin → Catalog → Medications.
// The allergen group is what the allergy check uses: a patient allergic to "Penicillin" is warned
// about every medicine of the penicillin group (Amoxicillin, Penicillin V…).
export const MEDICATIONS = [
  ['Amoxicillin 500 mg', 'penicillin'], ['Amoxicillin + Clavulanic acid 1 g', 'penicillin'], ['Penicillin V 500 mg', 'penicillin'],
  ['Azithromycin 500 mg', 'macrolide'], ['Clarithromycin 500 mg', 'macrolide'], ['Cefuroxime 500 mg', 'cephalosporin'],
  ['Ciprofloxacin 500 mg', 'fluoroquinolone'], ['Doxycycline 100 mg', 'tetracycline'], ['Sulfamethoxazole + Trimethoprim', 'sulfa'],
  ['Paracetamol 500 mg', 'paracetamol'], ['Ibuprofen 400 mg', 'nsaid'], ['Diclofenac 50 mg', 'nsaid'], ['Naproxen 500 mg', 'nsaid'],
  ['Aspirin 100 mg', 'nsaid'], ['Celecoxib 200 mg', 'nsaid'], ['Tramadol 50 mg', 'opioid'], ['Codeine + Paracetamol', 'opioid'],
  ['Omeprazole 20 mg', 'ppi'], ['Esomeprazole 40 mg', 'ppi'], ['Pantoprazole 40 mg', 'ppi'], ['Metformin 850 mg', 'biguanide'],
  ['Gliclazide 60 mg', 'sulfonylurea'], ['Atorvastatin 20 mg', 'statin'], ['Rosuvastatin 10 mg', 'statin'], ['Amlodipine 5 mg', 'ccb'],
  ['Lisinopril 10 mg', 'ace-inhibitor'], ['Ramipril 5 mg', 'ace-inhibitor'], ['Losartan 50 mg', 'arb'], ['Bisoprolol 5 mg', 'beta-blocker'],
  ['Furosemide 40 mg', 'diuretic'], ['Hydrochlorothiazide 25 mg', 'sulfa'], ['Clopidogrel 75 mg', 'antiplatelet'],
  ['Levothyroxine 50 mcg', 'thyroid'], ['Salbutamol inhaler 100 mcg', 'bronchodilator'], ['Fluticasone nasal spray', 'corticosteroid'],
  ['Prednisolone 5 mg', 'corticosteroid'], ['Cetirizine 10 mg', 'antihistamine'], ['Loratadine 10 mg', 'antihistamine'],
  ['Sertraline 50 mg', 'ssri'], ['Escitalopram 10 mg', 'ssri'], ['Vitamin D3 50,000 IU', 'vitamin'], ['Ferrous sulfate 325 mg', 'iron'],
  ['Folic acid 5 mg', 'vitamin'], ['Metronidazole 500 mg', 'nitroimidazole'], ['Tamsulosin 0.4 mg', 'alpha-blocker'],
  ['Isotretinoin 20 mg', 'retinoid'], ['Latanoprost eye drops', 'prostaglandin'],
];

// The prescription form's frequency choices, in the order doctors expect (most common first).
// Rows added later (a doctor's own wording, or an admin's) come after these, alphabetically.
export const FREQUENCIES = ['Once daily', 'Twice daily', 'Three times daily', 'Four times daily', 'Every 8 hours', 'Every 12 hours', 'At bedtime', 'As needed', 'Once weekly'];
