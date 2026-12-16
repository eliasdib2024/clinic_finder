// time.js – clinic dates and times are Lebanese wall-clock values ("2026-12-20" at "09:30"),
// stored in DATE and TIME columns. "Today" and "now" must therefore be Lebanon's, whatever
// time zone the server runs in (AWS servers run in UTC).
export const CLINIC_TIMEZONE = 'Asia/Beirut';

const parts = (date = new Date()) => Object.fromEntries(
  new Intl.DateTimeFormat('en-CA', {
    timeZone: CLINIC_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).map((p) => [p.type, p.value]),
);

/** Lebanon's date and time right now: { date: 'YYYY-MM-DD', minutes: minutes since midnight } */
export function clinicNow(at = new Date()) {
  const p = parts(at);
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

export const todayISO = () => clinicNow().date;

export const toMinutes = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };
export const toHHMM = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** 'YYYY-MM-DD' + n days */
export function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** whole days from b to a (a − b) */
export const diffDays = (a, b) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const weekdayOf = (iso) => WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()];

// ---- database ↔ API
/** DATE column → 'YYYY-MM-DD' */
export const fromDbDate = (d) => (d ? d.toISOString().slice(0, 10) : null);
/** TIME column → 'HH:MM' */
export const fromDbTime = (d) => (d ? d.toISOString().slice(11, 16) : null);
/** 'YYYY-MM-DD' → DATE column */
export const toDbDate = (iso) => new Date(`${iso}T00:00:00Z`);
/** 'HH:MM' → TIME column */
export const toDbTime = (hhmm) => new Date(`1970-01-01T${hhmm}:00Z`);

/** Minutes from now (Lebanon) until a visit starts – negative when it has started */
export function minutesUntil(iso, hhmm, at = new Date()) {
  const n = clinicNow(at);
  return diffDays(iso, n.date) * 1440 + toMinutes(hhmm) - n.minutes;
}
