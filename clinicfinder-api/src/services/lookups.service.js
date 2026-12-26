// lookups.service.js – reference data for the forms
import * as lookupsRepository from '../repositories/lookups.repository.js';
import { FREQUENCIES } from '../../prisma/data/medications.js';
import { SLOT_LENGTHS } from '../utils/slots.js';
import { paged } from '../utils/pagination.js';

// Usual frequencies first, in their usual order; any other row after them, alphabetically
const rank = (name) => { const i = FREQUENCIES.indexOf(name); return i === -1 ? FREQUENCIES.length : i; };
const byUsualOrder = (a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name);

const point = (latitude, longitude) => (latitude != null && longitude != null ? { latitude, longitude } : null);

export async function getAll() {
  const { specialties, governorates, insurances, bloodTypes, languages, genders, clinicTypes, medications, frequencies } = await lookupsRepository.findAll();
  return {
    specialties: specialties.map(({ id, name, icon }) => ({ id, name, icon })),
    governorates: governorates.map((g) => ({ id: g.id, name: g.name, cities: g.cities.map(({ id, name, latitude, longitude }) => ({ id, name, location: point(latitude, longitude) })) })),
    insurances: insurances.map(({ id, name }) => ({ id, name })),
    bloodTypes: bloodTypes.map(({ id, name }) => ({ id, name })),
    languages: languages.map(({ id, name }) => ({ id, name })),
    genders: genders.map(({ id, desc }) => ({ id, name: desc })),
    clinicTypes: clinicTypes.map(({ id, desc }) => ({ id, name: desc })),
    // the prescription form: known medicines (with their allergen group, for the allergy warning) and frequencies
    medications: medications.map(({ id, name, allergenGroup }) => ({ id, name, allergenGroup })),
    frequencies: frequencies.map(({ id, desc }) => ({ id, name: desc })).sort(byUsualOrder),
    // the appointment lengths a doctor may choose (a rule of the booking engine, minutes)
    slotLengths: SLOT_LENGTHS,
  };
}

const clinicDto = (c) => ({
  id: c.id, name: c.name, type: c.clinicType.desc, address: c.address, phone: c.phone, location: point(c.latitude, c.longitude),
  city: { id: c.city.id, name: c.city.name }, governorate: { id: c.city.governorate.id, name: c.city.governorate.name },
});

/** GET /lookups/clinics – one page of the clinic picker */
export async function searchClinics(query) {
  const { rows, total } = await lookupsRepository.findClinics(query);
  return paged(rows.map(clinicDto), total, query);
}
