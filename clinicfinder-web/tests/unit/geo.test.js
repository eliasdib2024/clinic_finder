import { describe, it, expect, afterEach } from 'vitest';
import { distanceKm, formatDistance, directionsUrl, inLebanon } from '../../src/lib/geo';
import { setCurrentLang } from '../../src/lib/i18n';

afterEach(() => setCurrentLang('en'));

const BEIRUT = { latitude: 33.8938, longitude: 35.5018 };
const TRIPOLI = { latitude: 34.4367, longitude: 35.8497 };

describe('geo', () => {
  it('measures great-circle distances', () => {
    expect(distanceKm(BEIRUT, BEIRUT)).toBe(0);
    expect(distanceKm(BEIRUT, TRIPOLI)).toBeGreaterThan(67);   // ≈ 68 km as the crow flies
    expect(distanceKm(BEIRUT, TRIPOLI)).toBeLessThan(69);
    expect(distanceKm(BEIRUT, TRIPOLI)).toBeCloseTo(distanceKm(TRIPOLI, BEIRUT), 10);
  });

  it('formats distances in metres, then km', () => {
    expect(formatDistance(0.004)).toBe('10 m');
    expect(formatDistance(0.347)).toBe('350 m');
    expect(formatDistance(2.44)).toBe('2.4 km');
    expect(formatDistance(17.6)).toBe('18 km');
    setCurrentLang('fr');
    expect(formatDistance(2.44)).toBe('2,4 km');
  });

  it('only accepts points in Lebanon', () => {
    expect(inLebanon(BEIRUT)).toBe(true);
    expect(inLebanon({ latitude: 48.8566, longitude: 2.3522 })).toBe(false);   // Paris
    expect(inLebanon(null)).toBe(false);
  });

  it('links to directions', () => {
    expect(directionsUrl(BEIRUT)).toBe('https://www.google.com/maps/dir/?api=1&destination=33.8938,35.5018');
  });
});
