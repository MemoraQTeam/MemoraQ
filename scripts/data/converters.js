/** Firestore snapshots → plain app objects (dates as epoch ms). */
import { Timestamp } from '../../libs/firebase.js';
import {
  API_RESOURCES,
  DEFAULT_PROJECT_ICON,
  DEFAULT_SETTINGS,
  emptyApiPermissions,
  normalizePriority,
  SCHEMA_VERSION,
} from '../core/index.js';

export function toMillis(v) {
  if (v == null) return null;
  if (v instanceof Timestamp) return v.toMillis();
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return Date.parse(v) || null;
  return typeof v.toMillis === 'function' ? v.toMillis() : null;
}

const data = (s) => s.data({ serverTimestamps: 'estimate' }) ?? {};
const num = (v) => (typeof v === 'number' ? v : 0);
const list = (v) => (Array.isArray(v) ? v : []);

const base = (s, d) => ({
  id: s.id,
  createdAt: toMillis(d.createdAt) ?? Date.now(),
  updatedAt: toMillis(d.updatedAt) ?? Date.now(),
  schemaVersion: d.schemaVersion ?? SCHEMA_VERSION,
});

export function toProject(s) {
  const d = data(s);
  return {
    ...base(s, d),
    name: d.name ?? '',
    description: d.description ?? '',
    icon: d.icon || DEFAULT_PROJECT_ICON,
    priority: normalizePriority(d.priority),
    status: d.status ?? 'active',
    tagIds: list(d.tagIds),
    order: num(d.order),
  };
}

export function toTask(s) {
  const d = data(s);
  return {
    ...base(s, d),
    title: d.title ?? '',
    excerpt: d.excerpt ?? '',
    projectId: d.projectId ?? null,
    status: d.status ?? 'todo',
    order: num(d.order),
    tagIds: list(d.tagIds),
    completedAt: toMillis(d.completedAt),
    hasContent: !!d.hasContent,
  };
}

export function toTag(s) {
  const d = data(s);
  return { ...base(s, d), name: d.name ?? '', color: d.color ?? 'gray', order: d.order ?? 0 };
}

export function toAgendaItem(s) {
  const d = data(s);
  return {
    ...base(s, d),
    date: d.date,
    kind: d.kind ?? 'task',
    taskId: d.taskId,
    time: d.time ?? null,
    endTime: d.endTime ?? null,
    order: num(d.order),
  };
}

export function toContentDoc(s) {
  if (!s.exists()) return null;
  const d = data(s);
  return {
    id: s.id,
    ownerType: d.ownerType,
    ownerId: d.ownerId,
    json: d.json ?? '',
    text: d.text ?? '',
    updatedAt: toMillis(d.updatedAt) ?? 0,
    schemaVersion: d.schemaVersion ?? SCHEMA_VERSION,
  };
}

export function toApiKey(s) {
  const d = data(s);
  const perms = emptyApiPermissions();
  for (const r of API_RESOURCES) if (Array.isArray(d.perms?.[r])) perms[r] = d.perms[r];
  return {
    id: s.id,
    uid: d.uid,
    name: d.name ?? '',
    active: d.active === true,
    perms,
    createdAt: toMillis(d.createdAt) ?? 0,
    updatedAt: toMillis(d.updatedAt) ?? 0,
    lastUsedAt: toMillis(d.lastUsedAt),
    expiresAt: toMillis(d.expiresAt),
  };
}

export function toSettings(s) {
  const d = data(s);
  return { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) };
}
