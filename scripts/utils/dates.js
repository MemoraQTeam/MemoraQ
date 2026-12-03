/** Human-readable dates in the current interface language. */
import { format, formatDistanceToNow, isThisYear } from '../../libs/date-fns.js';
import { addDaysToKey, fromDateKey, todayKey } from '../core/index.js';
import { dateLocale, t } from '../i18n/index.js';

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const fmt = (d, pattern) => format(d, pattern, { locale: dateLocale() }).replace('.', '');

/** "Today", "Tomorrow", "Yesterday", "Fri 12" or "Jan 12, 2027". */
export function relativeDayLabel(key, today = todayKey()) {
  if (key === today) return t('dates.today');
  if (key === addDaysToKey(today, 1)) return t('dates.tomorrow');
  if (key === addDaysToKey(today, -1)) return t('dates.yesterday');
  const d = fromDateKey(key);
  const diff = (d.getTime() - fromDateKey(today).getTime()) / 86400000;
  if (diff > 0 && diff < 7) return cap(fmt(d, t('dates.format.weekdayDay')));
  return fmt(d, isThisYear(d) ? t('dates.format.dayMonth') : t('dates.format.dayMonthYear'));
}

/** "Friday, December 12" */
export function longDayLabel(key) {
  return cap(fmt(fromDateKey(key), t('dates.format.long')));
}

/** "December 2026" */
export function monthLabel(key) {
  return cap(fmt(fromDateKey(key), 'MMMM yyyy'));
}

/** "3 minutes ago" */
export function timeAgo(ms) {
  if (!ms) return '';
  return formatDistanceToNow(new Date(ms), { locale: dateLocale(), addSuffix: true });
}

/** Single-letter weekday names, starting on Sunday (0) or Monday (1). */
export function weekdayShort(weekStartsOn) {
  const base = t('dates.weekdayLetters').split('');
  return weekStartsOn === 1 ? [...base.slice(1), base[0]] : base;
}

/** Short date and time, e.g. for "last used". */
export function shortDateTime(ms) {
  return fmt(new Date(ms), t('dates.format.dateTime'));
}

/** Short date, e.g. for "expires on". */
export function shortDate(ms) {
  const d = new Date(ms);
  return fmt(d, isThisYear(d) ? t('dates.format.dayMonth') : t('dates.format.dayMonthYear'));
}

/** "December 12" (no weekday), e.g. for "Week of December 12". */
export function dayMonthLabel(key) {
  return fmt(fromDateKey(key), t('dates.format.dayMonthLong'));
}
