import { addDaysToKey, fromDateKey, startOfMonthKey, startOfWeekKey, toDateKey } from '../core/index.js';

/** 42 day keys (6 weeks) covering the month of `monthKey`. */
export function monthMatrix(monthKey, weekStartsOn) {
  const first = startOfWeekKey(startOfMonthKey(monthKey), weekStartsOn);
  return Array.from({ length: 42 }, (_, i) => addDaysToKey(first, i));
}

export function weekDays(key, weekStartsOn) {
  const first = startOfWeekKey(key, weekStartsOn);
  return Array.from({ length: 7 }, (_, i) => addDaysToKey(first, i));
}

export function addMonthsToKey(key, months) {
  const d = fromDateKey(startOfMonthKey(key));
  d.setMonth(d.getMonth() + months);
  return toDateKey(d);
}

export const sameMonth = (a, b) => a.slice(0, 7) === b.slice(0, 7);
export const dayOfMonth = (key) => Number(key.slice(8, 10));
