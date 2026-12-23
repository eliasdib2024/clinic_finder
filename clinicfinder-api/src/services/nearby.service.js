// nearby.service.js – "near me": the closest clinics and verified doctors to a point, sorted by distance.
import * as nearbyRepository from '../repositories/nearby.repository.js';
import { boundingBox, distanceKm } from '../utils/geo.js';
import { CLINIC_TYPE_IDS } from '../validation/nearby.schemas.js';
import { toPublicDoctorDto, placeOf } from '../utils/serializers.js';

export const ATTRIBUTION = 'Clinic data © OpenStreetMap contributors (ODbL)';

const ref = (row) => (row ? { id: row.id, name: row.name } : null);
const governorateOf = (city) => (city?.governorate ? { id: city.governorate.id, name: city.governorate.name } : null);
const round = (km) => Math.round(km * 100) / 100;

// Rows with a position, their distance from the centre, nearest first, within the radius
function sortByDistance(rows, centre, radiusKm, positionOf) {
  return rows
    .map((row) => ({ row, position: positionOf(row) }))
    .filter(({ position }) => position?.latitude != null && position?.longitude != null)
    .map((x) => ({ ...x, km: distanceKm(centre, x.position) }))
    .filter(({ km }) => km <= radiusKm)
    .sort((a, b) => a.km - b.km);
}

// A clinic's pin, or the centre of its town while it has none
const clinicPlace = (c) => (c.latitude != null && c.longitude != null
  ? { latitude: c.latitude, longitude: c.longitude, approx: false }
  : { latitude: c.city?.latitude, longitude: c.city?.longitude, approx: true });

export async function clinics({ lat, lng, radiusKm, limit, type, typeId, q }) {
  const centre = { latitude: lat, longitude: lng };
  const rows = await nearbyRepository.clinicsInBox(boundingBox(centre, radiusKm), { clinicTypeDesc: type && CLINIC_TYPE_IDS[type], clinicTypeId: typeId, q });
  const sorted = sortByDistance(rows, centre, radiusKm, clinicPlace);
  return {
    centre, radiusKm, total: sorted.length, attribution: ATTRIBUTION,
    items: sorted.slice(0, limit).map(({ row: c, km, position }) => ({
      id: c.id,
      name: c.name,
      type: c.clinicType.desc,
      address: c.address || null,
      phone: c.phone,
      website: c.website,
      openingHours: c.openingHours,
      location: { latitude: position.latitude, longitude: position.longitude },
      locationApprox: position.approx,   // true: no map position yet, shown at the centre of its town
      distanceKm: round(km),
      city: ref(c.city),
      governorate: governorateOf(c.city),
      doctors: c._count.doctors,   // verified ClinicFinder doctors who practise here
      source: c.osmId ? { name: 'OpenStreetMap', url: `https://www.openstreetmap.org/${c.osmId}` } : null,
    })),
  };
}

export async function doctors({ lat, lng, radiusKm, limit, specialtyId }) {
  const centre = { latitude: lat, longitude: lng };
  const rows = await nearbyRepository.doctorsInBox(boundingBox(centre, radiusKm), { specialtyId });
  const sorted = sortByDistance(rows, centre, radiusKm, (d) => placeOf(d).location);
  return {
    centre, radiusKm, total: sorted.length, attribution: ATTRIBUTION,
    items: sorted.slice(0, limit).map(({ row: d, km }) => toPublicDoctorDto(d, { distanceKm: round(km), distanceApprox: placeOf(d).approx })),
  };
}
