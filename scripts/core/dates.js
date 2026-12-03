/** Helpers for local `YYYY-MM-DD` day keys and `HH:mm` times. */

export const DATE_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const isDateKey = (s) => typeof s === 'string' && DATE_KEY_RE.test(s);
export const isTime = (s) => typeof s === 'string' && TIME_RE.test(s);

const pad = (n) => String(n).padStart(2, '0');

/** Local date → `YYYY-MM-DD` */
export function toDateKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** `YYYY-MM-DD` → Date at local midnight */
export function fromDateKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDaysToKey(key, days) {
  const d = fromDateKey(key);
  d.setDate(d.getDate() + days);
  return toDateKey(d);
}

/** Inclusive list of keys between `from` and `to`. */
export function dateKeysBetween(from, to) {
  const out = [];
  let cur = from;
  let guard = 0;
  while (cur <= to && guard++ < 3700) {
    out.push(cur);
    cur = addDaysToKey(cur, 1);
  }
  return out;
}

/** "Today" in an IANA time zone (defaults to the current environment's). */
export function todayKey(timeZone) {
  if (!timeZone) return toDateKey(new Date());
  try {
    // en-CA formats as YYYY-MM-DD
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
      new Date(),
    );
  } catch {
    return toDateKey(new Date());
  }
}

export function isValidTimeZone(tz) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Compares `HH:mm` times (null last). */
export function compareTimes(a, b) {
  if (a === b) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return a < b ? -1 : 1;
}

/** First day (Monday or Sunday) of the week that contains `key`. */
export function startOfWeekKey(key, weekStartsOn = 1) {
  const d = fromDateKey(key);
  const diff = (d.getDay() - weekStartsOn + 7) % 7;
  d.setDate(d.getDate() - diff);
  return toDateKey(d);
}

export function startOfMonthKey(key) {
  return `${key.slice(0, 7)}-01`;
}

export function endOfMonthKey(key) {
  const d = fromDateKey(startOfMonthKey(key));
  d.setMonth(d.getMonth() + 1);
  d.setDate(0);
  return toDateKey(d);
}
