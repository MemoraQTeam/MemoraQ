/** Lightweight fuzzy search (accent-insensitive, term based) shared by the app and the API. */

export function normalizeText(s) {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

export function queryTerms(query) {
  return normalizeText(query).split(/\s+/).filter(Boolean);
}

/**
 * Scores a record against a query. 0 = no match.
 * Every term must appear in some field.
 * @param {string|string[]} query
 * @param {{ text: string|null|undefined, weight?: number }[]} fields  weight: title > description > content
 */
export function scoreMatch(query, fields) {
  const terms = Array.isArray(query) ? query : queryTerms(query);
  if (!terms.length) return 1;
  const norm = fields.map((f) => ({ text: normalizeText(f.text ?? ''), weight: f.weight ?? 1 }));
  let score = 0;
  for (const term of terms) {
    let best = 0;
    for (const f of norm) {
      const idx = f.text.indexOf(term);
      if (idx === -1) continue;
      // bonus when the term starts a word or the whole field
      const wordStart = idx === 0 || /\W/.test(f.text[idx - 1]);
      best = Math.max(best, f.weight * (idx === 0 ? 3 : wordStart ? 2 : 1));
    }
    if (!best) return 0;
    score += best;
  }
  return score;
}

/** Text fragment around the first match. */
export function snippetAround(text, query, radius = 60) {
  const terms = queryTerms(query);
  const norm = normalizeText(text);
  const idx = terms.length ? Math.min(...terms.map((t) => norm.indexOf(t)).filter((i) => i >= 0), Infinity) : 0;
  if (!isFinite(idx)) return text.slice(0, radius * 2);
  const start = Math.max(0, idx - radius);
  const end = Math.min(text.length, idx + radius);
  return `${start > 0 ? '…' : ''}${text.slice(start, end).replace(/\s+/g, ' ').trim()}${end < text.length ? '…' : ''}`;
}
