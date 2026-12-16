// places.js – the governorates and cities used across ClinicFinder, with the approximate centre of each town.
// The names match the frontend list (clinicfinder-web/src/lib/constants.js).
//
// The coordinates are used for two things only:
//   • the starting point of "near me" when a user picks a city instead of sharing their location;
//   • giving each imported clinic the nearest listed city, for the city / governorate filters.
// The exact position of a clinic always comes from its own coordinates (OpenStreetMap), never from these.
//
// [city, latitude, longitude]
export const GOVERNORATES = {
  Beirut: [
    ['Achrafieh', 33.8886, 35.5200], ['Hamra', 33.8961, 35.4828], ['Verdun', 33.8828, 35.4858],
    ['Ras Beirut', 33.9000, 35.4780], ['Mar Mikhael', 33.8975, 35.5265], ['Mazraa', 33.8790, 35.5000],
  ],
  'Mount Lebanon': [
    ['Baabda', 33.8339, 35.5442], ['Hazmieh', 33.8550, 35.5420], ['Jdeideh', 33.8939, 35.5636], ['Antelias', 33.9147, 35.5900],
    ['Dbayeh', 33.9425, 35.5930], ['Broummana', 33.8828, 35.6206], ['Aley', 33.8100, 35.6000], ['Beiteddine', 33.6950, 35.5800],
  ],
  'Keserwan-Jbeil': [
    ['Jounieh', 33.9808, 35.6178], ['Kaslik', 33.9740, 35.6080], ['Zouk Mosbeh', 33.9500, 35.6050],
    ['Ajaltoun', 33.9850, 35.6900], ['Byblos', 34.1230, 35.6519],
  ],
  North: [
    ['Tripoli', 34.4367, 35.8497], ['Zgharta', 34.3975, 35.8950], ['Batroun', 34.2553, 35.6581],
    ['Amioun', 34.3000, 35.8000], ['Bcharre', 34.2508, 36.0106], ['Minieh', 34.4700, 35.9300],
  ],
  Akkar: [['Halba', 34.5428, 36.0797], ['Qobayat', 34.5700, 36.2800], ['Bebnine', 34.5000, 35.9800], ['Andaket', 34.5970, 36.2950]],
  South: [['Sidon', 33.5631, 35.3689], ['Tyre', 33.2705, 35.2038], ['Jezzine', 33.5428, 35.5847], ['Damour', 33.7300, 35.4500]],
  Nabatieh: [['Nabatieh', 33.3779, 35.4839], ['Marjayoun', 33.3600, 35.5917], ['Bint Jbeil', 33.1203, 35.4339], ['Hasbaya', 33.3986, 35.6853]],
  Bekaa: [
    ['Zahle', 33.8467, 35.9020], ['Chtaura', 33.8150, 35.8500], ['Bar Elias', 33.7750, 35.9000],
    ['Jeb Jannine', 33.6300, 35.7800], ['Rashaya', 33.5000, 35.8433],
  ],
  'Baalbek-Hermel': [['Baalbek', 34.0047, 36.2110], ['Hermel', 34.3942, 36.3847], ['Ras Baalbek', 34.2600, 36.4200]],
};

// Rough bounding box of Lebanon, used to reject coordinates that cannot be in the country
export const LEBANON_BOUNDS = { minLat: 33.0, maxLat: 34.75, minLng: 35.05, maxLng: 36.7 };

export const CLINIC_TYPES = ['Private clinic', 'Medical center', 'Hospital', 'Polyclinic', 'Dental clinic'];
