// geo.js – distances on the Earth's surface (good to a few metres at Lebanon's scale)
const EARTH_RADIUS_KM = 6371.0088;
const rad = (deg) => (deg * Math.PI) / 180;

/** Great-circle distance in km between two { latitude, longitude } points (haversine formula). */
export function distanceKm(a, b) {
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Latitude/longitude box that contains every point within radiusKm of the centre.
 * Used to let the database skip far-away rows before the exact distance is computed.
 */
export function boundingBox({ latitude, longitude }, radiusKm) {
  const dLat = radiusKm / 111.32;
  const dLng = radiusKm / (111.32 * Math.max(0.01, Math.cos(rad(latitude))));
  return { minLat: latitude - dLat, maxLat: latitude + dLat, minLng: longitude - dLng, maxLng: longitude + dLng };
}

/** Nearest item of a list of { latitude, longitude } (null for an empty list). */
export function nearest(point, items) {
  let best = null;
  let bestKm = Infinity;
  for (const item of items) {
    const km = distanceKm(point, item);
    if (km < bestKm) { best = item; bestKm = km; }
  }
  return best;
}
