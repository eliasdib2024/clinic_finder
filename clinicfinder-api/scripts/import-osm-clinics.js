// import-osm-clinics.js – loads the real hospitals, clinics, doctors' offices and dental clinics of Lebanon
// from OpenStreetMap into the clinics table.
//
//   npm run clinics:import                    download from the Overpass API, then import
//   npm run clinics:import -- --file osm.json import a file saved earlier (same JSON as Overpass returns)
//   npm run clinics:import -- --save osm.json download, keep a copy, then import
//   npm run clinics:import -- --dry-run       show what would change, write nothing
//
// Safe to run again at any time: each place is matched by its OpenStreetMap id and refreshed.
// Places that were deleted from OpenStreetMap are removed here too, unless a doctor chose them.
//
// Data © OpenStreetMap contributors, available under the Open Database License (ODbL):
// https://www.openstreetmap.org/copyright – the website shows this credit next to the map.
import { readFile, writeFile } from 'node:fs/promises';
import { prisma } from '../src/config/prisma.js';
import { normalizeLebanesePhone } from '../src/utils/phone.js';
import { nearest } from '../src/utils/geo.js';
import { LEBANON_BOUNDS } from '../prisma/data/places.js';

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];
const QUERY = `[out:json][timeout:180];
area["ISO3166-1"="LB"][admin_level=2]->.lb;
(
  nwr["amenity"~"^(hospital|clinic|doctors|dentist)$"](area.lb);
  nwr["healthcare"~"^(hospital|clinic|doctor|centre|dentist)$"](area.lb);
);
out tags center;`;

const args = process.argv.slice(2);
const option = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const dryRun = args.includes('--dry-run');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- download

async function download() {
  let delay = 5000;
  for (let attempt = 1; attempt <= 6; attempt++) {
    const url = ENDPOINTS[(attempt - 1) % ENDPOINTS.length];
    try {
      console.log(`Downloading from ${new URL(url).host} (attempt ${attempt})…`);
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'ClinicFinder-clinic-import/1.0' },
        body: new URLSearchParams({ data: QUERY }),
        signal: AbortSignal.timeout(200_000),
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = JSON.parse(text);   // a busy server can answer 200 with an HTML page
      if (!Array.isArray(json.elements)) throw new Error('unexpected answer');
      return json;
    } catch (err) {
      console.warn(`  failed: ${err.message}`);
      if (attempt < 6) { console.warn(`  retrying in ${delay / 1000}s`); await sleep(delay); delay *= 2; }
    }
  }
  throw new Error('OpenStreetMap servers are busy. Try again in a few minutes, or import a saved file with --file.');
}

// ---------------------------------------------------------------- OpenStreetMap tags → clinic row

const clip = (s, n) => (s ? String(s).trim().slice(0, n) : null);
const first = (tags, keys) => keys.map((k) => tags[k]).find((v) => v && String(v).trim());

function clinicType(tags) {
  const kind = tags.amenity || tags.healthcare;
  if (kind === 'hospital') return 'Hospital';
  if (kind === 'dentist') return 'Dental clinic';
  if (kind === 'doctors' || kind === 'doctor') return 'Private clinic';
  return /poly\s?clinic/i.test(`${tags.name ?? ''} ${tags['name:en'] ?? ''}`) ? 'Polyclinic' : 'Medical center';
}

function phoneOf(tags) {
  const raw = first(tags, ['phone', 'contact:phone', 'contact:mobile', 'mobile']);
  if (!raw) return null;
  for (const part of String(raw).split(/[;,/]/)) {   // OSM allows several numbers: keep the first valid one
    const n = normalizeLebanesePhone(part);
    if (n) return n;
  }
  return null;
}

function websiteOf(tags) {
  const raw = first(tags, ['website', 'contact:website', 'url']);
  if (!raw) return null;
  const url = /^https?:\/\//i.test(raw) ? raw.trim() : `https://${raw.trim()}`;
  try { return clip(new URL(url).href, 255); } catch { return null; }
}

function addressOf(tags) {
  const street = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ');
  const parts = [street, tags['addr:place'] || tags['addr:suburb'] || tags['addr:neighbourhood'], tags['addr:city']].filter(Boolean);
  const unique = parts.filter((p, i) => parts.findIndex((q) => q.toLowerCase() === p.toLowerCase()) === i);
  return clip(unique.join(', ') || tags['addr:full'] || '', 255) ?? '';
}

const inLebanon = ({ latitude, longitude }) =>
  latitude >= LEBANON_BOUNDS.minLat && latitude <= LEBANON_BOUNDS.maxLat && longitude >= LEBANON_BOUNDS.minLng && longitude <= LEBANON_BOUNDS.maxLng;

function toRow(el, cities, typeIds) {
  const tags = el.tags ?? {};
  const name = clip(first(tags, ['name:en', 'name', 'name:fr', 'name:ar', 'official_name']), 150);
  const latitude = el.lat ?? el.center?.lat;
  const longitude = el.lon ?? el.center?.lon;
  if (!name || latitude == null || longitude == null) return null;   // no name or no position: not useful to patients
  if (!inLebanon({ latitude, longitude })) return null;
  return {
    osmId: `${el.type}/${el.id}`,
    name,
    clinicTypeId: typeIds[clinicType(tags)],
    cityId: nearest({ latitude, longitude }, cities).id,
    address: addressOf(tags),
    phone: phoneOf(tags),
    website: websiteOf(tags),
    openingHours: clip(tags.opening_hours, 255),
    latitude,
    longitude,
  };
}

// ---------------------------------------------------------------- import

async function main() {
  const file = option('--file');
  const data = file ? JSON.parse(await readFile(file, 'utf8')) : await download();
  if (option('--save')) { await writeFile(option('--save'), JSON.stringify(data)); console.log(`Saved a copy to ${option('--save')}`); }

  const cities = (await prisma.city.findMany()).filter((c) => c.latitude != null);
  if (!cities.length) throw new Error('Cities have no coordinates yet. Run  npm run db:seed  first.');
  const typeIds = Object.fromEntries((await prisma.clinicType.findMany()).map((t) => [t.desc, t.id]));
  if (!typeIds['Dental clinic']) throw new Error('Clinic types are missing. Run  npm run db:seed  first.');

  const rows = [];
  const seen = new Set();
  let skipped = 0;
  for (const el of data.elements) {
    const row = toRow(el, cities, typeIds);
    if (!row || seen.has(row.osmId)) { skipped++; continue; }
    seen.add(row.osmId);
    rows.push(row);
  }

  const existing = await prisma.clinic.findMany({ where: { osmId: { not: null } }, select: { id: true, osmId: true, _count: { select: { doctors: true } } } });
  const existingIds = new Set(existing.map((c) => c.osmId));
  const gone = existing.filter((c) => !seen.has(c.osmId));
  const removable = gone.filter((c) => c._count.doctors === 0);

  const byType = rows.reduce((acc, r) => {
    const t = Object.keys(typeIds).find((k) => typeIds[k] === r.clinicTypeId);
    acc[t] = (acc[t] ?? 0) + 1; return acc;
  }, {});
  console.log(`OpenStreetMap places: ${data.elements.length} (skipped ${skipped} without a name or position)`);
  console.log('By type:', byType);
  console.log(`With phone: ${rows.filter((r) => r.phone).length}, with address: ${rows.filter((r) => r.address).length}, `
    + `with opening hours: ${rows.filter((r) => r.openingHours).length}, with website: ${rows.filter((r) => r.website).length}`);
  console.log(`New: ${rows.filter((r) => !existingIds.has(r.osmId)).length}, updated: ${rows.filter((r) => existingIds.has(r.osmId)).length}, `
    + `removed from OpenStreetMap: ${gone.length} (${gone.length - removable.length} kept because a doctor chose them)`);
  if (dryRun) { console.log('Dry run – nothing written.'); return; }

  const importedAt = new Date();
  for (let i = 0; i < rows.length; i += 100) {
    await prisma.$transaction(rows.slice(i, i + 100).map(({ osmId, ...row }) => prisma.clinic.upsert({
      where: { osmId },
      update: { ...row, importedAt },
      create: { osmId, ...row, importedAt },
    })));
  }
  if (removable.length) await prisma.clinic.deleteMany({ where: { id: { in: removable.map((c) => c.id) } } });
  console.log(`Done. Clinics in the database: ${await prisma.clinic.count()}`);
}

try {
  await main();
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
