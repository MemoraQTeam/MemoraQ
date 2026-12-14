import { DEFAULT_PROJECT_ICON, DEFAULT_SETTINGS, normalizePriority, SCHEMA_VERSION } from '../core/index.js';

/**
 * How entities look in the API: plain objects with ISO-8601 dates.
 *
 * project    { type: 'project', id, name, description, icon, priority, status, tagIds, order, createdAt, updatedAt, schemaVersion }
 * task       { type: 'task', id, title, excerpt, projectId, status, order, tagIds, completedAt, hasContent, ... }
 * tag        { type: 'tag', id, name, color, order, ... }
 * agendaItem { type: 'agendaItem', id, date, kind, taskId, time, endTime, order, ... }
 */

export function iso(v) {
  if (v == null) return null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'number') return new Date(v).toISOString();
  if (typeof v === 'string') return v;
  if (typeof v.toDate === 'function') return v.toDate().toISOString();
  if (typeof v._seconds === 'number') return new Date(v._seconds * 1000).toISOString();
  return null;
}

const base = (id, d) => ({
  id,
  createdAt: iso(d.createdAt),
  updatedAt: iso(d.updatedAt),
  schemaVersion: d.schemaVersion ?? SCHEMA_VERSION,
});

const num = (v) => (typeof v === 'number' ? v : 0);
const list = (v) => (Array.isArray(v) ? v : []);

export function normalize(name, id, d) {
  switch (name) {
    case 'projects':
      return {
        type: 'project',
        ...base(id, d),
        name: d.name ?? '',
        description: d.description ?? '',
        icon: d.icon || DEFAULT_PROJECT_ICON,
        priority: normalizePriority(d.priority),
        status: d.status ?? 'active',
        tagIds: list(d.tagIds),
        order: num(d.order),
      };
    case 'tasks':
      return {
        type: 'task',
        ...base(id, d),
        title: d.title ?? '',
        excerpt: d.excerpt ?? '',
        projectId: d.projectId ?? null,
        status: d.status ?? 'todo',
        order: num(d.order),
        tagIds: list(d.tagIds),
        completedAt: iso(d.completedAt),
        hasContent: !!d.hasContent,
      };
    case 'tags':
      return { type: 'tag', ...base(id, d), name: d.name ?? '', color: d.color ?? 'gray', order: num(d.order) };
    case 'agenda':
      return {
        type: 'agendaItem',
        ...base(id, d),
        date: d.date,
        kind: d.kind ?? 'task',
        taskId: d.taskId,
        time: d.time ?? null,
        endTime: d.endTime ?? null,
        order: num(d.order),
      };
    default:
      return { id, ...d, updatedAt: iso(d.updatedAt) };
  }
}

export function settingsFrom(d) {
  return { ...DEFAULT_SETTINGS, ...(d?.settings ?? {}) };
}
