/**
 * Numeric fractional indexes for manually ordered lists.
 * Moving an item only updates that item (midpoint between its neighbours);
 * when the gap gets too small the whole list is renumbered.
 */

export const ORDER_STEP = 1024;
const MIN_GAP = 1e-6;

/** @typedef {{ id: string, order: number }} Orderable */

export function orderAtEnd(items) {
  if (!items.length) return ORDER_STEP;
  return Math.max(...items.map((i) => i.order)) + ORDER_STEP;
}

export function orderAtStart(items) {
  if (!items.length) return ORDER_STEP;
  return Math.min(...items.map((i) => i.order)) - ORDER_STEP;
}

/** Value between two neighbours (either may be missing). */
export function orderBetween(prev, next) {
  if (prev == null && next == null) return ORDER_STEP;
  if (prev == null) return next - ORDER_STEP;
  if (next == null) return prev + ORDER_STEP;
  return (prev + next) / 2;
}

/** Renumbers an already sorted list with even steps. */
export function rebalance(ids) {
  return ids.map((id, i) => ({ id, order: (i + 1) * ORDER_STEP }));
}

/**
 * Updates needed to move `id` to `toIndex` inside `sorted` (already sorted).
 * Usually a single update, or the whole list when it must be renumbered.
 * @returns {Orderable[]}
 */
export function moveToIndex(sorted, id, toIndex) {
  const without = sorted.filter((i) => i.id !== id);
  const index = Math.max(0, Math.min(toIndex, without.length));
  const prev = without[index - 1]?.order ?? null;
  const next = without[index]?.order ?? null;
  if (prev != null && next != null && Math.abs(next - prev) < MIN_GAP) {
    const ids = without.map((i) => i.id);
    ids.splice(index, 0, id);
    return rebalance(ids);
  }
  return [{ id, order: orderBetween(prev, next) }];
}

/**
 * Resolves a declarative position to an `order` value (for inserts).
 * @param {Orderable[]} sorted
 * @param {'top'|'bottom'|number|{before: string}|{after: string}} [position]
 */
export function orderForPosition(sorted, position = 'bottom') {
  if (position === 'bottom') return orderAtEnd(sorted);
  if (position === 'top') return orderAtStart(sorted);
  if (typeof position === 'number') {
    const i = Math.max(0, Math.min(position, sorted.length));
    return orderBetween(sorted[i - 1]?.order ?? null, sorted[i]?.order ?? null);
  }
  const refId = 'before' in position ? position.before : position.after;
  const idx = sorted.findIndex((i) => i.id === refId);
  if (idx === -1) return orderAtEnd(sorted);
  if ('before' in position) return orderBetween(sorted[idx - 1]?.order ?? null, sorted[idx].order);
  return orderBetween(sorted[idx].order, sorted[idx + 1]?.order ?? null);
}

/** Turns a full list of ids in the desired order into updates. */
export function reorderToIds(ids) {
  return rebalance(ids);
}
