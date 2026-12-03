/**
 * Generic query engine over in-memory lists (personal scale):
 * filters on any field, operators, multi-key sorting, offset or cursor
 * pagination and field projection. Every API listing uses it.
 */
import { z } from '../../libs/zod.js';
import { badRequest, parse } from './errors.js';

export const FILTER_OPS = /** @type {const} */ ([
  'eq',
  'ne',
  'gt',
  'gte',
  'lt',
  'lte',
  'in',
  'nin',
  'contains',
  'startsWith',
  'endsWith',
  'exists',
  'has',
  'hasAny',
  'hasAll',
  'empty',
]);

/**
 * @typedef {{ field: string, op: string, value?: any }} Condition
 * @typedef {{ field: string, dir: 'asc'|'desc' }} SortSpec
 * @typedef {{ where: Condition[], sort: SortSpec[], limit: number, offset: number, fields?: string[] }} ListOptions
 */

export const DEFAULT_LIMIT = 100;
export const MAX_LIMIT = 1000;

/* ───────────── helpers ───────────── */

export function getPath(obj, path) {
  let cur = obj;
  for (const key of path.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = cur[key];
  }
  return cur;
}

const fold = (s) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** Converts a value received as text to the type of the stored value. */
function coerce(raw, sample) {
  if (typeof raw !== 'string') return raw;
  if (raw === 'null') return null;
  if (typeof sample === 'number') {
    const n = Number(raw);
    return Number.isNaN(n) ? raw : n;
  }
  if (typeof sample === 'boolean') return raw === 'true' || raw === '1';
  return raw;
}

const list = (v) =>
  Array.isArray(v)
    ? v
    : typeof v === 'string'
      ? v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [v];

const truthy = (v) => v === true || v === 'true' || v === '1' || v === 1;

function compare(a, b) {
  if (a == null && b == null) return 0;
  if (a == null) return 1; // nulls last
  if (b == null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return String(a).localeCompare(String(b), undefined, { sensitivity: 'base', numeric: true });
}

export function matches(item, c) {
  const v = getPath(item, c.field);
  const val = c.value;
  switch (c.op) {
    case 'eq':
      return Array.isArray(val) ? val.some((x) => coerce(x, v) === v) : coerce(val, v) === v;
    case 'ne':
      return coerce(val, v) !== v;
    case 'gt':
      return v != null && compare(v, coerce(val, v)) > 0;
    case 'gte':
      return v != null && compare(v, coerce(val, v)) >= 0;
    case 'lt':
      return v != null && compare(v, coerce(val, v)) < 0;
    case 'lte':
      return v != null && compare(v, coerce(val, v)) <= 0;
    case 'in':
      return list(val).some((x) => coerce(x, v) === v);
    case 'nin':
      return !list(val).some((x) => coerce(x, v) === v);
    case 'contains':
      if (Array.isArray(v)) return v.includes(val);
      return typeof v === 'string' && fold(v).includes(fold(String(val)));
    case 'startsWith':
      return typeof v === 'string' && fold(v).startsWith(fold(String(val)));
    case 'endsWith':
      return typeof v === 'string' && fold(v).endsWith(fold(String(val)));
    case 'exists':
      return truthy(val ?? true) ? v !== undefined && v !== null : v === undefined || v === null;
    case 'has':
      return Array.isArray(v) && v.includes(val);
    case 'hasAny':
      return Array.isArray(v) && list(val).some((x) => v.includes(x));
    case 'hasAll':
      return Array.isArray(v) && list(val).every((x) => v.includes(x));
    case 'empty': {
      const isEmpty = v == null || v === '' || (Array.isArray(v) && v.length === 0);
      return truthy(val ?? true) ? isEmpty : !isEmpty;
    }
  }
  return false;
}

/* ───────────── input parsing ───────────── */

const isOp = (k) => FILTER_OPS.includes(k);

/**
 * `filter` as an object: `{ status: 'todo', order: { gt: 1000 }, tagIds: { has: 'abc' } }`.
 * A plain value means `eq`; an array means `in`.
 * @returns {Condition[]}
 */
export function parseFilterObject(filter) {
  if (filter == null || filter === '') return [];
  if (Array.isArray(filter)) return parseWhere(filter);
  if (typeof filter !== 'object')
    throw badRequest('"filter" must be an object: { field: value } or { field: { operator: value } }');
  const out = [];
  for (const [field, spec] of Object.entries(filter)) {
    if (spec !== null && typeof spec === 'object' && !Array.isArray(spec)) {
      for (const [op, value] of Object.entries(spec)) {
        if (!isOp(op)) throw badRequest(`Unknown operator "${op}" in filter.${field}. Valid: ${FILTER_OPS.join(', ')}`);
        out.push({ field, op, value });
      }
    } else out.push({ field, op: Array.isArray(spec) ? 'in' : 'eq', value: spec });
  }
  return out;
}

const conditionSchema = z.object({
  field: z.string().min(1),
  op: z.enum(FILTER_OPS).default('eq'),
  value: z.unknown().optional(),
});

/** `where` as JSON: an array of conditions or a `filter`-style map. */
export function parseWhere(where) {
  if (where == null) return [];
  if (Array.isArray(where)) return where.map((w) => parse(conditionSchema, w));
  return parseFilterObject(where);
}

/** `sort=-priority,name` or `[{ field, dir }]`. @returns {SortSpec[]} */
export function parseSort(sort) {
  if (sort == null || sort === '') return [];
  if (Array.isArray(sort) && sort.every((s) => typeof s === 'object')) {
    return sort.map((o) => {
      if (!o.field) throw badRequest('Each "sort" item needs a "field"');
      return { field: o.field, dir: o.dir === 'desc' ? 'desc' : 'asc' };
    });
  }
  return list(sort)
    .map(String)
    .map((s) => (s.startsWith('-') ? { field: s.slice(1), dir: 'desc' } : { field: s.replace(/^\+/, ''), dir: 'asc' }));
}

const b64url = (s) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => {
  try {
    return atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  } catch {
    return '';
  }
};

export function encodeCursor(offset) {
  return b64url(`o:${offset}`);
}
export function decodeCursor(cursor) {
  const s = unb64url(cursor);
  const n = Number(s.slice(2));
  if (!s.startsWith('o:') || !Number.isInteger(n) || n < 0) throw badRequest('Invalid cursor');
  return n;
}

const toInt = (v, name) => {
  if (v == null || v === '') return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw badRequest(`"${name}" must be an integer ≥ 0`);
  return n;
};

/** Reads limit/offset/cursor/sort/fields/filter from an object. @returns {ListOptions} */
export function parseListOptions(q, defaults = {}) {
  const limit = Math.min(toInt(q.limit, 'limit') ?? defaults.limit ?? DEFAULT_LIMIT, MAX_LIMIT);
  const offset = typeof q.cursor === 'string' && q.cursor ? decodeCursor(q.cursor) : (toInt(q.offset, 'offset') ?? 0);
  const sort = parseSort(q.sort);
  const fields = q.fields == null || q.fields === '' ? undefined : list(q.fields).map(String);
  const where = [...parseFilterObject(q.filter), ...parseWhere(q.where)];
  return { where, sort: sort.length ? sort : (defaults.sort ?? []), limit, offset, fields };
}

/* ───────────── execution ───────────── */

export function pick(item, fields) {
  if (!fields?.length) return item;
  const out = {};
  for (const f of ['id', 'type', ...fields]) {
    const v = getPath(item, f);
    if (v === undefined) continue;
    if (!f.includes('.')) out[f] = v;
    else {
      // rebuild the nested path
      const parts = f.split('.');
      let cur = out;
      parts.slice(0, -1).forEach((p) => (cur = cur[p] ??= {}));
      cur[parts[parts.length - 1]] = v;
    }
  }
  return out;
}

export function filterSort(items, where, sort) {
  let out = where.length ? items.filter((it) => where.every((c) => matches(it, c))) : [...items];
  if (sort.length) {
    out = out.sort((a, b) => {
      for (const s of sort) {
        const r = compare(getPath(a, s.field), getPath(b, s.field));
        if (r) return s.dir === 'desc' ? -r : r;
      }
      return 0;
    });
  }
  return out;
}

export function paginate(items, opts) {
  const data = items.slice(opts.offset, opts.offset + opts.limit);
  const hasMore = opts.offset + data.length < items.length;
  return {
    data,
    meta: {
      total: items.length,
      count: data.length,
      limit: opts.limit,
      offset: opts.offset,
      hasMore,
      nextCursor: hasMore ? encodeCursor(opts.offset + data.length) : null,
    },
  };
}

/** Filters, sorts and paginates; field projection is applied last. */
export function runQuery(items, opts) {
  const page = paginate(filterSort(items, opts.where, opts.sort), opts);
  return { data: opts.fields ? page.data.map((d) => pick(d, opts.fields)) : page.data, meta: page.meta };
}
