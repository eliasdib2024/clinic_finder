// directory.service.js – the doctors patients can find: verified, active, email confirmed.
import { notFound } from '../errors/http-error.js';
import * as directoryRepository from '../repositories/directory.repository.js';
import { distanceKm } from '../utils/geo.js';
import { toPublicDoctorDto, positionOf } from '../utils/serializers.js';
import { busyFor, enginePlan, planOf } from './schedule.service.js';
import { nextAvailable } from '../utils/slots.js';

const round = (km) => Math.round(km * 100) / 100;

export async function searchDoctors({ lat, lng, withinKm, ...filters }) {
  const rows = await directoryRepository.findDoctors(filters);
  const centre = lat !== undefined ? { latitude: lat, longitude: lng } : null;
  let items = rows.map((d) => {
    const pos = positionOf(d);
    // No exact location yet (own practice without a pin): measure to the centre of the doctor's town instead
    const town = !pos && d.city?.latitude != null ? { latitude: d.city.latitude, longitude: d.city.longitude } : null;
    return { d, km: centre && (pos || town) ? distanceKm(centre, pos || town) : null, approx: !pos };
  });
  if (centre && withinKm !== undefined) items = items.filter(({ km }) => km !== null && km <= withinKm);
  // With a position: nearest first, doctors without a location last
  if (centre) items.sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity));
  const busy = await busyFor(items.map(({ d }) => d));
  return {
    total: items.length,
    centre,
    items: items.map(({ d, km, approx }) => toPublicDoctorDto(d, {
      distanceKm: km === null ? null : round(km), distanceApprox: approx,
      busy: busy[d.id], nextAvailable: nextAvailable(enginePlan(planOf(d)), busy[d.id]),
    })),
  };
}

export async function getDoctor(id) {
  const d = await directoryRepository.findVisibleById(id);
  if (!d) throw notFound(`Doctor ${id}`);
  const busy = (await busyFor([d]))[d.id];
  return toPublicDoctorDto(d, { busy, nextAvailable: nextAvailable(enginePlan(planOf(d)), busy) });
}
