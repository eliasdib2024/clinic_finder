import { describe, it, expect } from 'vitest';
import { prescriptionFileName } from '../../src/lib/format';

describe('prescriptionFileName', () => {
  it('is PatientName_diagnosis without characters file systems refuse', () => {
    expect(prescriptionFileName({ patient: { name: 'Rana Khoury' }, diagnosis: 'Contact dermatitis / eczema?' })).toBe('Rana Khoury_Contact dermatitis eczema');
    expect(prescriptionFileName({ patient: { name: 'ريما حداد' }, diagnosis: 'التهاب الجيوب' })).toBe('ريما حداد_التهاب الجيوب');
    expect(prescriptionFileName({ patient: {}, diagnosis: '', code: 'RX-AB12-34' })).toBe('Patient_RX-AB12-34');
  });
});
