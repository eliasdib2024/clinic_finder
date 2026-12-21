import { describe, it, expect } from 'vitest';
import { allergyConflicts } from '../../src/lib/allergies';

const catalog = [
  { name: 'Amoxicillin 500 mg', group: 'penicillin' },
  { name: 'Ibuprofen 400 mg', group: 'nsaid' },
  { name: 'Paracetamol 500 mg', group: 'paracetamol' },
];

describe('allergy conflicts in every language patients write in', () => {
  it.each([
    ['Penicillin', 'Amoxicillin 500 mg'],
    ['Pénicilline', 'Amoxicillin 500 mg'],
    ['allergie à la PÉNICILLINE', 'Amoxicillin 500 mg'],
    ['بنسلين', 'Amoxicillin 500 mg'],
    ['حساسية من البنسلين', 'Amoxicillin 500 mg'],
    ['بِنِسِلِين', 'Amoxicillin 500 mg'],            // with vowel marks
    ['Aspirine', 'Ibuprofen 400 mg'],
    ['أسبرين', 'Ibuprofen 400 mg'],
    ['اسبرين', 'Ibuprofen 400 mg'],                 // written without the hamza
    ['Paracétamol', 'Paracetamol 500 mg'],
    ['باراسيتامول', 'Paracetamol 500 mg'],
  ])('allergy "%s" warns for %s', (allergy, med) => {
    expect(allergyConflicts(med, [allergy], catalog)).toEqual([allergy]);
  });

  it('does not warn for unrelated allergies', () => {
    expect(allergyConflicts('Amoxicillin 500 mg', ['Pollen', 'Arachides', 'الفول السوداني', 'nièce', 'graines'], catalog)).toEqual([]);
    expect(allergyConflicts('Paracetamol 500 mg', ['Pénicilline', 'بنسلين'], catalog)).toEqual([]);
  });
});
