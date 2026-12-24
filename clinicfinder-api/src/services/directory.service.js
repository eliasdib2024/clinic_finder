// directory.service.js – the doctors patients can find: verified, active, email confirmed.
import { notFound } from '../errors/http-error.js';
import * as directoryRepository from '../repositories/directory.repository.js';
import { distanceKm } from '../utils/geo.js';
import { toPublicDoctorDto, placeOf } from '../utils/serializers.js';
import { busyFor, enginePlan, planOf } from './schedule.service.js';
import { nextAvailable } from '../utils/slots.js';
import { paged } from '../utils/pagination.js';
import { todayISO, diffDays, toMinutes } from '../utils/time.js';
import { logger } from '../loggers/logger.js';

const log = logger.child({ module: 'directory' });

const round = (km) => Math.round(km * 100) / 100;

// The most doctors a search that needs free slots or distances looks at (they are computed on the server for
// each match). The directory holds far fewer verified doctors today; past this the search is still answered,
// on the best-rated MAX_COMPUTED matches, and a warning is logged.
const MAX_COMPUTED = 2000;

// "Recommended": good ratings backed by many reviews, and an appointment soon (the same score the website used)
const recommendScore = (x, today) => Number(x.d.rating) * 20 + Math.min(x.d.reviewsCount, 200) / 10
  - (x.next ? diffDays(x.next.date, today) : 30);
const soonKey = (x, today) => (x.next ? diffDays(x.next.date, today) * 1440 + toMinutes(x.next.time) : Infinity);
const COMPUTED_SORTS = {
  recommended: (today) => (a, b) => recommendScore(b, today) - recommendScore(a, today) || a.d.id - b.d.id,
  soonest: (today) => (a, b) => soonKey(a, today) - soonKey(b, today) || a.d.id - b.d.id,
  // nearest first, doctors without a location last
  nearest: () => (a, b) => (a.km ?? Infinity) - (b.km ?? Infinity) || a.d.id - b.d.id,
};

/** Distance from the search position. No exact pin yet (own practice, or a clinic without a map position): to the town centre. */
function measure(d, centre) {
  const { location, approx } = placeOf(d);
  return { km: centre && location ? distanceKm(centre, location) : null, approx };
}

/**
 * GET /directory/doctors – searched, filtered, sorted and paged on the server.
 * • Sorting by rating, fee, experience or name, without an availability or distance filter: the database
 *   counts the matches and returns only the requested page.
 * • Recommended / soonest / nearest, availability (today, 7 days) and withinKm depend on each doctor's free slots
 *   or distance, which the database does not store: the database applies every other filter and the text search,
 *   then the server computes those values for the matches, filters, sorts and cuts the page.
 */
export async function searchDoctors({ lat, lng, withinKm, availability, sortBy, order, page, pageSize, facets, ...filters }) {
  const where = directoryRepository.whereOf(filters);
  const extra = { centre: lat !== undefined ? { latitude: lat, longitude: lng } : null, ...(facets && { facets: await directoryRepository.facetsOf(where) }) };
  const centre = lat !== undefined ? { latitude: lat, longitude: lng } : null;
  const paging = { page, pageSize };
  const today = todayISO();
  const dto = (d, { km, approx }, busy, next) => toPublicDoctorDto(d, {
    distanceKm: km === null ? null : round(km), distanceApprox: approx, busy, nextAvailable: next,
  });

  const computed = availability || withinKm !== undefined || COMPUTED_SORTS[sortBy];
  if (!computed) {
    const { items, total } = await directoryRepository.findPage(where, { sortBy, order }, paging);
    const busy = await busyFor(items);
    return paged(items.map((d) => dto(d, measure(d, centre), busy[d.id], nextAvailable(enginePlan(planOf(d)), busy[d.id]))), total, paging, extra);
  }

  const rows = await directoryRepository.findAll(where, MAX_COMPUTED);
  if (rows.length === MAX_COMPUTED) log.warn({ max: MAX_COMPUTED }, 'directory search reached its limit of computed matches');
  let matches = rows.map((d) => ({ d, ...measure(d, centre) }));
  if (centre && withinKm !== undefined) matches = matches.filter(({ km }) => km !== null && km <= withinKm);
  const busy = await busyFor(matches.map(({ d }) => d));
  for (const m of matches) m.next = nextAvailable(enginePlan(planOf(m.d)), busy[m.d.id]);
  if (availability === 'today') matches = matches.filter(({ next }) => next?.date === today);
  if (availability === 'week') matches = matches.filter(({ next }) => next && diffDays(next.date, today) < 7);
  if (COMPUTED_SORTS[sortBy]) matches.sort(COMPUTED_SORTS[sortBy](today));
  else {
    // a database sort (rating, fee…) with an availability or distance filter: the same order, applied here
    const key = { rating: (x) => Number(x.d.rating) * 1e6 + x.d.reviewsCount, fee: (x) => Number(x.d.fee), experience: (x) => x.d.experience };
    const dir = order === 'desc' ? -1 : 1;
    matches.sort(sortBy === 'name'
      ? (a, b) => dir * a.d.user.fullName.localeCompare(b.d.user.fullName) || a.d.id - b.d.id
      : (a, b) => dir * (key[sortBy](a) - key[sortBy](b)) || a.d.id - b.d.id);
  }
  const start = (page - 1) * pageSize;
  const items = matches.slice(start, start + pageSize).map((m) => dto(m.d, m, busy[m.d.id], m.next));
  return paged(items, matches.length, paging, extra);
}

export async function getDoctor(id) {
  const d = await directoryRepository.findVisibleById(id);
  if (!d) throw notFound(`Doctor ${id}`);
  const busy = (await busyFor([d]))[d.id];
  return toPublicDoctorDto(d, { busy, nextAvailable: nextAvailable(enginePlan(planOf(d)), busy) });
}
