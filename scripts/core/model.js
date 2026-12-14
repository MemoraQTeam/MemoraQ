/**
 * MemoraQ data model.
 *
 * Every entity lives under `users/{uid}/<collection>/{id}` in Firestore.
 * Audit dates are stored as Firestore Timestamps and exposed as epoch-ms
 * numbers in the app and as ISO-8601 strings in the API.
 * Calendar days are local `YYYY-MM-DD` keys (no time zone).
 */

export const SCHEMA_VERSION = 1;

/* ───────────────────────── Enumerations ───────────────────────── */

/** Three levels, from least to most pressing. Each has its own color. */
export const PRIORITIES = /** @type {const} */ (['postpone', 'pending', 'urgent']);

export const DEFAULT_PRIORITY = 'pending';

export const PRIORITY_META = {
  postpone: { label: 'Postpone', weight: 1, color: 'green' },
  pending: { label: 'Pending', weight: 2, color: 'yellow' },
  urgent: { label: 'Urgent', weight: 3, color: 'red' },
};

/** Values from the old five-level scale, mapped to the current three. */
export const LEGACY_PRIORITIES = { none: 'pending', low: 'postpone', medium: 'pending', high: 'urgent' };

/** Maps an old five-level value to the current scale; anything else is returned unchanged. */
export const mapLegacyPriority = (value) =>
  typeof value === 'string' && Object.hasOwn(LEGACY_PRIORITIES, value) ? LEGACY_PRIORITIES[value] : value;

/** Any stored priority → one of PRIORITIES (unknown values become the default). */
export function normalizePriority(value) {
  const v = mapLegacyPriority(value);
  return typeof v === 'string' && Object.hasOwn(PRIORITY_META, v) ? v : DEFAULT_PRIORITY;
}

export const PROJECT_STATUSES = /** @type {const} */ (['active', 'paused', 'completed', 'archived']);

export const TASK_STATUSES = /** @type {const} */ (['todo', 'in_progress', 'done']);

export const TAG_COLORS = /** @type {const} */ (['gray', 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink']);

/** Kinds of item a calendar day can hold (extensible). */
export const AGENDA_ITEM_KINDS = /** @type {const} */ (['task']);

/** Entities that can own a rich-text body (page). */
export const CONTENT_OWNER_TYPES = /** @type {const} */ (['project', 'task']);

export const ENTITY_TYPES = /** @type {const} */ (['project', 'task', 'tag', 'agendaItem', 'content']);

/** Interface languages. */
export const LANGUAGES = /** @type {const} */ (['en', 'es']);

/* ───────────────────────── API permissions ───────────────────────── */

/** Account resources an API key can be granted access to. */
export const API_RESOURCES = /** @type {const} */ (['projects', 'tasks', 'tags', 'agenda', 'content', 'settings']);

export const API_ACTIONS = /** @type {const} */ (['read', 'create', 'update', 'delete']);

/** Actions each resource supports. */
export const API_RESOURCE_ACTIONS = {
  projects: API_ACTIONS,
  tasks: API_ACTIONS,
  content: API_ACTIONS,
  agenda: API_ACTIONS,
  tags: API_ACTIONS,
  settings: ['read', 'update'],
};

/** @typedef {Record<string, string[]>} ApiPermissions  e.g. `{ tasks: ['read', 'create'], ... }` */

/** @returns {ApiPermissions} */
export const emptyApiPermissions = () => Object.fromEntries(API_RESOURCES.map((r) => [r, []]));

/** @returns {ApiPermissions} */
export const fullApiPermissions = () => Object.fromEntries(API_RESOURCES.map((r) => [r, [...API_RESOURCE_ACTIONS[r]]]));

/** @returns {ApiPermissions} */
export const readOnlyApiPermissions = () => Object.fromEntries(API_RESOURCES.map((r) => [r, ['read']]));

/** Key format: `mq_` + 40 alphanumeric characters. */
export const API_KEY_RE = /^mq_[A-Za-z0-9]{40}$/;

/* ───────────────────────── Entities ─────────────────────────
 *
 * Project   { id, name, description, icon (emoji), priority, status, tagIds[], order, createdAt, updatedAt, schemaVersion }
 * Task      { id, title, excerpt, projectId|null, status, order, tagIds[], completedAt|null, hasContent, ... }
 *             projectId null = standalone task (created from the agenda or the API).
 *             `order` is its priority inside its list: top = most important.
 * Tag       { id, name, color, order, ... }
 * AgendaItem{ id = `${date}_${taskId}`, date, kind, taskId, time|null, endTime|null, order, ... }
 *             A task can appear on several days, at most once per day.
 * ContentDoc{ id = `${ownerType}_${ownerId}`, ownerType, ownerId, json, text, updatedAt, schemaVersion }
 *             Rich body of a project or task, stored apart so lists stay light.
 *             `json` is the serialized TipTap/ProseMirror document, `text` its plain-text version.
 * ApiKey    { id = the secret key, uid, name, active, perms, expiresAt|null, lastUsedAt|null, createdAt, updatedAt }
 */

/**
 * @typedef {object} UserSettings
 * @property {'system'|'light'|'dark'} theme
 * @property {0|1} weekStartsOn 0 = Sunday, 1 = Monday
 * @property {string} timezone IANA time zone, used by the API to resolve "today"
 * @property {'en'|'es'|null} language null = follow the browser
 */

/** @type {UserSettings} */
export const DEFAULT_SETTINGS = {
  theme: 'system',
  weekStartsOn: 1,
  timezone: 'UTC',
  language: null,
};

/* ───────────────────────── Firestore paths ───────────────────────── */

export const COLLECTIONS = {
  projects: 'projects',
  tasks: 'tasks',
  tags: 'tags',
  agenda: 'agenda',
  content: 'content',
};

export const ROOT_COLLECTIONS = {
  users: 'users',
  apiKeys: 'apiKeys',
  apiSessions: 'apiSessions',
};

export const paths = {
  user: (uid) => `users/${uid}`,
  collection: (uid, name) => `users/${uid}/${COLLECTIONS[name]}`,
  apiKey: (key) => `apiKeys/${key}`,
  apiSession: (sessionUid) => `apiSessions/${sessionUid}`,
};

export const contentIdFor = (ownerType, ownerId) => `${ownerType}_${ownerId}`;
export const agendaItemIdFor = (date, taskId) => `${date}_${taskId}`;

/* ───────────────────────── Defaults ───────────────────────── */

export const DEFAULT_PROJECT_ICON = '📁';

const timeOf = (v) => (typeof v === 'number' ? v : v ? Date.parse(v) || 0 : 0);

/** Sorts by `order`, then by creation date (epoch ms or ISO). */
export function sortByOrder(items) {
  return [...items].sort((a, b) => a.order - b.order || timeOf(a.createdAt) - timeOf(b.createdAt));
}
