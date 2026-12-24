import { describe, it, expect } from 'vitest';
import { LIMITS, lengthError, WEB_ADDRESS_RE } from '../../src/lib/limits';
import { email, fullName, password } from '../../src/lib/validators';

// The website's checks use the same limits as clinicfinder-api (src/validation/*.schemas.js)
describe('input limits (same as the API)', () => {
  it('lengthError: min, max and a custom message', () => {
    expect(lengthError('ab', { min: 3 })).toMatch(/at least 3/);
    expect(lengthError('abc', { min: 3, max: 5 })).toBe('');
    expect(lengthError('x'.repeat(6), { max: 5 })).toMatch(/under 5/);
    expect(lengthError('', { min: 2, label: 'Enter a name (2+ characters).' })).toBe('Enter a name (2+ characters).');
    expect(lengthError('  ab  ', { max: 2 })).toBe('');            // trimmed, like the API
  });
  it('names, emails and passwords stop where the API stops', () => {
    expect(fullName('Al')).toBeTruthy();
    expect(fullName('Ali Haddad')).toBe('');
    expect(fullName('x'.repeat(101))).toBeTruthy();
    expect(email(`${'a'.repeat(251)}@x.lb`)).toBeTruthy();         // 256 characters: over 255
    expect(email(`${'a'.repeat(250)}@x.lb`)).toBe('');              // exactly 255: allowed
    expect(email('rana@example.lb')).toBe('');
    expect(password(`Aa1!${'x'.repeat(125)}`)).toBeTruthy();       // 129 characters
    expect(password('Aa1!aaaa')).toBe('');
  });
  it('web addresses must start with http:// or https://', () => {
    expect(WEB_ADDRESS_RE.test('https://clinic.lb')).toBe(true);
    expect(WEB_ADDRESS_RE.test('javascript:alert(1)')).toBe(false);
    expect(WEB_ADDRESS_RE.test('www.clinic.lb')).toBe(false);
  });
  it('limits match the API values', () => {
    expect(LIMITS.visitReason).toEqual({ min: 3, max: 500 });
    expect(LIMITS.diagnosis).toEqual({ min: 3, max: 200 });
    expect(LIMITS.rejectReason).toEqual({ min: 10, max: 500 });
    expect(LIMITS.medication.dose).toBe(50);
  });
});
