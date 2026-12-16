// nearby.repository.js – clinics and doctors inside a latitude/longitude box.
// The service then computes the exact distance and keeps only those inside the radius.
import { prisma } from '../config/prisma.js';
import { VISIBLE_DOCTOR, PUBLIC_DOCTOR_INCLUDE } from './includes.js';

const inBox = (box) => ({ latitude: { gte: box.minLat, lte: box.maxLat }, longitude: { gte: box.minLng, lte: box.maxLng } });

export function clinicsInBox(box, { clinicTypeDesc } = {}) {
  return prisma.clinic.findMany({
    where: { ...inBox(box), ...(clinicTypeDesc && { clinicType: { desc: clinicTypeDesc } }) },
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
      ],
    },
    include: PUBLIC_DOCTOR_INCLUDE,
  });
}
