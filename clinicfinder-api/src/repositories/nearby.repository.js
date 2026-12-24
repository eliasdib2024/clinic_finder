// nearby.repository.js – clinics and doctors inside a latitude/longitude box.
// The service then computes the exact distance and keeps only those inside the radius.
import { prisma } from '../config/prisma.js';
import { like } from '../utils/pagination.js';
import { VISIBLE_DOCTOR, PUBLIC_DOCTOR_INCLUDE } from './includes.js';

const inBox = (box) => ({ latitude: { gte: box.minLat, lte: box.maxLat }, longitude: { gte: box.minLng, lte: box.maxLng } });

// Clinics in the box: by their own pin, or – for a clinic without a map position yet – by its town centre
export function clinicsInBox(box, { clinicTypeDesc, clinicTypeId, q } = {}) {
  return prisma.clinic.findMany({
    where: {
      OR: [inBox(box), { latitude: null, city: inBox(box) }],
      ...(clinicTypeDesc && { clinicType: { desc: clinicTypeDesc } }),
      ...(clinicTypeId && { clinicTypeId }),
      ...(q && { name: like(q) }),
    },
    include: {
      clinicType: true,
      city: { include: { governorate: true } },
      _count: { select: { doctors: { where: VISIBLE_DOCTOR } } },
    },
  });
}

// Doctors located in the box: through their listed clinic, or through the pin of their own practice
export function doctorsInBox(box, { specialtyId } = {}) {
  return prisma.doctor.findMany({
    where: {
      ...VISIBLE_DOCTOR,
      ...(specialtyId && { specialtyId }),
      OR: [
        { clinicId: null, ...inBox(box) },
        { clinic: inBox(box) },
        // no exact pin yet: found by the centre of their town
        { clinicId: null, latitude: null, city: inBox(box) },
        { clinic: { latitude: null, city: inBox(box) } },
      ],
    },
    include: PUBLIC_DOCTOR_INCLUDE,
  });
}
