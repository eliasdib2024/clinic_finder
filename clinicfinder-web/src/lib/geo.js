// Location helpers for "near me": the device position, distances and links to directions.
import { getLocale } from './i18n';

// Rough bounding box of Lebanon (the API refuses points outside it)
export const LEBANON_BOUNDS = { minLat: 33.0, maxLat: 34.75, minLng: 35.05, maxLng: 36.7 };
export const LEBANON_CENTER = { latitude: 33.8938, longitude: 35.5018 };   // Beirut

/**
 * Is a point in Lebanon? The rough box above lets through Damascus, the Golan and the sea off Cyprus, so the
 * point is also tested against a simplified outline of the country ([longitude, latitude] corners). The sea side
 * runs a few km offshore so coastal towns are never refused; land borders follow the real border within ~2–3 km.
 */
export const LEBANON_OUTLINE = [
  [35.05, 33.05], [35.10, 33.40], [35.30, 33.75], [35.40, 33.95], [35.55, 34.25], [35.70, 34.50], [35.90, 34.70],   // coast (offshore)
  [36.00, 34.65], [36.45, 34.60], [36.55, 34.45], [36.63, 34.30], [36.62, 34.20],                                     // north and Hermel
  [36.12, 33.83], [36.06, 33.62], [35.82, 33.28],                                                                     // Anti-Lebanon, Hermon
  [35.55, 33.26], [35.47, 33.07], [35.10, 33.07],                                                                     // south
];

export function isInLebanon(latitude, longitude) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;
  let inside = false;
  for (let i = 0, j = LEBANON_OUTLINE.length - 1; i < LEBANON_OUTLINE.length; j = i++) {
    const [xi, yi] = LEBANON_OUTLINE[i];
    const [xj, yj] = LEBANON_OUTLINE[j];
    if ((yi > latitude) !== (yj > latitude) && longitude < ((xj - xi) * (latitude - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Same rule as the API (clinicfinder-api/prisma/data/places.js) */
export const inLebanon = (p) => !!p && isInLebanon(Number(p.latitude), Number(p.longitude));

const rad = (d) => (d * Math.PI) / 180;

/** Great-circle distance in km between two { latitude, longitude } points (same formula as the API). */
export function distanceKm(a, b) {
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 0.35 → "350 m", 2.44 → "2.4 km", 17.6 → "18 km" (number format follows the active language). */
export function formatDistance(km) {
  if (km == null || Number.isNaN(km)) return '';
  const nf = (n, digits) => new Intl.NumberFormat(getLocale(), { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n);
  if (km < 1) return `${nf(Math.max(10, Math.round((km * 1000) / 10) * 10), 0)} m`;
  if (km < 10) return `${nf(km, 1)} km`;
  return `${nf(Math.round(km), 0)} km`;
}

/** Opens turn-by-turn directions in Google Maps (app on phones, website elsewhere). */
export const directionsUrl = ({ latitude, longitude }) =>
  `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;

/**
 * The device's current position. Rejects with an Error whose `code` is
 * 'unsupported' | 'insecure' | 'denied' | 'unavailable' | 'timeout'.
 */
export function getCurrentPosition({ timeout = 15000 } = {}) {
  return new Promise((resolve, reject) => {
    const fail = (code) => { const e = new Error(code); e.code = code; reject(e); };
    if (typeof window !== 'undefined' && window.isSecureContext === false) return fail('insecure');   // browsers only allow it on https / localhost
    if (typeof navigator === 'undefined' || !navigator.geolocation) return fail('unsupported');
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy }),
      (err) => fail(err.code === 1 ? 'denied' : err.code === 3 ? 'timeout' : 'unavailable'),
      { enableHighAccuracy: true, timeout, maximumAge: 60_000 },
    );
  });
}

/** 'granted' | 'denied' | 'prompt' | 'unknown' – lets the page locate the user at once when they already allowed it. */
export async function locationPermission() {
  try {
    const status = await navigator.permissions?.query({ name: 'geolocation' });
    return status?.state ?? 'unknown';
  } catch { return 'unknown'; }
}
