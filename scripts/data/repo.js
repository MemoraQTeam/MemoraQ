/**
 * App write layer. Writes straight to Firestore, which applies every change to its local
 * copy first (the UI updates instantly, also offline) and sends it when it can. Nothing
 * here waits for the server: sync.js follows the pending writes. Business rules (order,
 * cascades, derived fields) match the ones the API applies.
 */
import {
  arrayRemove,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from '../../libs/firebase.js';
import {
  agendaItemIdFor,
  contentIdFor,
  DEFAULT_PRIORITY,
  DEFAULT_PROJECT_ICON,
  moveToIndex,
  ORDER_STEP,
  orderForPosition,
  paths,
  SCHEMA_VERSION,
  serializeDoc,
  sortByOrder,
} from '../core/index.js';
import { t } from '../i18n/index.js';
import { randomAlphanumeric } from '../utils/utils.js';
import { fire, reportError } from '../utils/errors.js';
import { toast } from '../ui/uiStore.js';
import { auth, db } from './firebase.js';
import { isOfflineUnavailable, isOnline, readDoc, readDocs, track } from './sync.js';
import { getData } from './store.js';
import { toContentDoc } from './converters.js';

/* ───────────── helpers ───────────── */

function uid() {
  const u = auth.currentUser;
  if (!u) throw new Error('Not signed in');
  return u.uid;
}
const col = (name) => collection(db, paths.collection(uid(), name));
const ref = (name, id) => doc(db, paths.collection(uid(), name), id);
const newId = (name) => doc(col(name)).id;
const created = () => ({ createdAt: serverTimestamp(), updatedAt: serverTimestamp(), schemaVersion: SCHEMA_VERSION });
const touched = () => ({ updatedAt: serverTimestamp() });

/**
 * Applies write operations in batches of 450 (Firestore allows 500 per batch). Resolves as
 * soon as the change is in the local copy; the server's answer is followed by sync.js and
 * a rejection is reported with `message`.
 */
async function commit(ops, message) {
  for (let i = 0; i < ops.length; i += 450) {
    const b = writeBatch(db);
    ops.slice(i, i + 450).forEach((op) => op(b));
    track(b.commit(), message);
  }
}

/** Fire-and-forget commit. */
function send(ops, message) {
  commit(ops, message).catch((e) => reportError(e, message));
}

/** Turns epoch-ms back into Timestamps to restore a record (undo). */
function restorable(entity) {
  const out = { ...entity };
  delete out.id;
  for (const k of ['createdAt', 'updatedAt', 'completedAt']) {
    if (typeof out[k] === 'number') out[k] = Timestamp.fromMillis(out[k]);
  }
  return out;
}

const taskSiblings = (projectId, excludeId) =>
  sortByOrder(getData().tasks.filter((x) => x.projectId === projectId && x.id !== excludeId));

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/* ───────────── Content (pages) ───────────── */

/* Which pages exist on the server, as of the last time this device copied them (so a page
   that is not on the device can be told apart from one that has no content yet). */
const OFFLINE_INDEX_KEY = 'mq-offline-pages';
const LOCAL_LIMIT = 300;

function readOfflineIndex() {
  try {
    const all = JSON.parse(localStorage.getItem(OFFLINE_INDEX_KEY) ?? '{}');
    return all[uid()] ?? null;
  } catch {
    return null;
  }
}

function writeOfflineIndex(patch) {
  try {
    const all = JSON.parse(localStorage.getItem(OFFLINE_INDEX_KEY) ?? '{}');
    const current = all[uid()] ?? { at: 0, ids: [], local: [] };
    all[uid()] = { ...current, ...patch };
    localStorage.setItem(OFFLINE_INDEX_KEY, JSON.stringify(all));
  } catch {
    /* storage unavailable or full */
  }
}

/** Remembers that this device created `ownerId`: its page can only be on this device. */
function rememberCreatedHere(ownerId) {
  const local = readOfflineIndex()?.local ?? [];
  writeOfflineIndex({ local: [...local.filter((x) => x !== ownerId), ownerId].slice(-LOCAL_LIMIT) });
}

/** True when a page that is not on this device is known to be empty. */
function knownEmpty(ownerType, ownerId) {
  if (ownerType === 'task') return !getData().tasks.find((x) => x.id === ownerId)?.hasContent;
  const index = readOfflineIndex();
  if (!index) return false;
  if (index.local?.includes(ownerId)) return true;
  const project = getData().projects.find((p) => p.id === ownerId);
  return !!project && project.createdAt <= index.at && !index.ids.includes(contentIdFor(ownerType, ownerId));
}

/**
 * Loads a page. Offline it comes from this device's copy; throws OfflineUnavailableError
 * when the page has content that never reached this device (never show it as empty: saving
 * would replace the real one).
 */
export async function loadContent(ownerType, ownerId) {
  try {
    return toContentDoc(await readDoc(ref('content', contentIdFor(ownerType, ownerId))));
  } catch (e) {
    if (isOfflineUnavailable(e) && knownEmpty(ownerType, ownerId)) return null;
    throw e;
  }
}

/** For copies: a page that is not on this device is left out (with a notice) instead of failing. */
async function loadContentOrSkip(ownerType, ownerId) {
  try {
    return await loadContent(ownerType, ownerId);
  } catch (e) {
    if (!isOfflineUnavailable(e)) throw e;
    toast(t('offline.pageNotCopied'));
    return null;
  }
}

let lastCopy = 0;
let copying = null;

/**
 * Copies every page to this device so they open without a connection: all of them the first
 * time, then only the ones changed since the last copy. Runs at most every 10 minutes.
 */
export function copyPagesForOffline({ force = false } = {}) {
  if (!auth.currentUser || !isOnline() || copying) return copying;
  if (!force && Date.now() - lastCopy < 10 * 60_000) return null;
  copying = (async () => {
    // a margin for clocks that are a little off
    const startedAt = Date.now() - 5 * 60_000;
    const index = readOfflineIndex();
    const q = index?.at ? query(col('content'), where('updatedAt', '>', Timestamp.fromMillis(index.at))) : col('content');
    const snap = await getDocs(q);
    const ids = new Set(index?.ids ?? []);
    snap.docs.forEach((d) => ids.add(d.id));
    writeOfflineIndex({ at: startedAt, ids: [...ids] });
    lastCopy = Date.now();
  })()
    .catch((e) => console.warn('Offline copy of the pages failed', e))
    .finally(() => {
      copying = null;
    });
  return copying;
}

function contentOps(ownerType, ownerId, docJson) {
  const s = serializeDoc(docJson);
  const id = contentIdFor(ownerType, ownerId);
  const ops = [
    (b) =>
      b.set(ref('content', id), {
        id,
        ownerType,
        ownerId,
        json: s.json,
        text: s.text,
        updatedAt: serverTimestamp(),
        schemaVersion: SCHEMA_VERSION,
      }),
  ];
  if (ownerType === 'task') {
    ops.push((b) => b.update(ref('tasks', ownerId), { excerpt: s.excerpt, hasContent: !s.empty, ...touched() }));
  } else {
    ops.push((b) => b.update(ref('projects', ownerId), touched()));
  }
  return ops;
}

export function saveContent(ownerType, ownerId, docJson) {
  return commit(contentOps(ownerType, ownerId, docJson), t('errors.savePage'));
}

/* ───────────── Projects ───────────── */

/**
 * @typedef {object} ProjectDraft
 * @property {string} name
 * @property {string} [description]
 * @property {string} [icon]
 * @property {string} [priority]
 * @property {string} [status]
 * @property {string[]} [tagIds]
 */

/** @param {ProjectDraft} draft @returns {string} the new project id */
export function createProject(draft) {
  const id = newId('projects');
  const order = orderForPosition(sortByOrder(getData().projects), 'top');
  rememberCreatedHere(id);
  track(
    setDoc(ref('projects', id), {
      id,
      name: draft.name.trim(),
      description: draft.description?.trim() ?? '',
      icon: draft.icon || DEFAULT_PROJECT_ICON,
      priority: draft.priority ?? DEFAULT_PRIORITY,
      status: draft.status ?? 'active',
      tagIds: draft.tagIds ?? [],
      order,
      ...created(),
    }),
    t('errors.createProject'),
  );
  return id;
}

export function updateProject(id, patch) {
  track(updateDoc(ref('projects', id), { ...patch, ...touched() }), t('errors.saveProject'));
}

/** Deletes the project with its tasks, pages and agenda items. Returns an undo function. */
export async function deleteProject(id) {
  const { projects, tasks } = getData();
  const project = projects.find((p) => p.id === id);
  const projectTasks = tasks.filter((x) => x.projectId === id);
  const taskIds = projectTasks.map((x) => x.id);

  const agendaSnaps = await Promise.all(
    chunk(taskIds, 30).map((ids) => readDocs(query(col('agenda'), where('taskId', 'in', ids)))),
  );
  const agendaDocs = agendaSnaps.flatMap((s) => s.docs);
  const contentIds = [contentIdFor('project', id), ...projectTasks.map((x) => contentIdFor('task', x.id))];
  // pages not on this device (offline) are deleted too, they just can't be restored by undo
  const contentSnaps = (await Promise.all(contentIds.map((cid) => readDoc(ref('content', cid)).catch(() => null)))).filter(
    (s) => s?.exists(),
  );

  await commit(
    [
      (b) => b.delete(ref('projects', id)),
      ...projectTasks.map((x) => (b) => b.delete(ref('tasks', x.id))),
      ...agendaDocs.map((d) => (b) => b.delete(d.ref)),
      ...contentIds.map((cid) => (b) => b.delete(ref('content', cid))),
    ],
    t('errors.delete'),
  );

  return async () => {
    await commit(
      [
        ...(project ? [(b) => b.set(ref('projects', id), restorable(project))] : []),
        ...projectTasks.map((x) => (b) => b.set(ref('tasks', x.id), restorable(x))),
        ...agendaDocs.map((d) => (b) => b.set(d.ref, d.data())),
        ...contentSnaps.map((s) => (b) => b.set(s.ref, s.data())),
      ],
      t('errors.restore'),
    );
  };
}

export function duplicateProject(project) {
  const id = createProject({ ...project, name: t('projects.copyName', { name: project.name }) });
  const tasks = taskSiblings(project.id);
  fire(
    (async () => {
      const content = await loadContentOrSkip('project', project.id);
      const ops = tasks.map((x) => {
        const tid = newId('tasks');
        return (b) =>
          b.set(ref('tasks', tid), {
            ...restorable(x),
            id: tid,
            projectId: id,
            status: 'todo',
            completedAt: null,
            hasContent: false,
            ...created(),
          });
      });
      if (content) {
        ops.push((b) =>
          b.set(ref('content', contentIdFor('project', id)), {
            ...content,
            id: contentIdFor('project', id),
            ownerId: id,
            updatedAt: serverTimestamp(),
          }),
        );
      }
      await commit(ops, t('errors.createProject'));
    })(),
    t('errors.createProject'),
  );
  return id;
}

/* ───────────── Tasks ───────────── */

/**
 * @typedef {object} TaskDraft
 * @property {string} title
 * @property {string|null} [projectId]
 * @property {string} [status]
 * @property {string[]} [tagIds]
 * @property {'top'|'bottom'|number} [position]
 * @property {object|null} [description] editor document
 * @property {string[]} [dates]  days to schedule the task on
 * @property {string|null} [time] HH:mm for those days
 */

/** @param {TaskDraft} draft @returns {string} the new task id */
export function createTask(draft) {
  const id = newId('tasks');
  const projectId = draft.projectId ?? null;
  const order = orderForPosition(taskSiblings(projectId), draft.position ?? 'bottom');
  const status = draft.status ?? 'todo';
  const ops = [
    (b) =>
      b.set(ref('tasks', id), {
        id,
        title: draft.title.trim(),
        excerpt: '',
        projectId,
        status,
        order,
        tagIds: draft.tagIds ?? [],
        completedAt: status === 'done' ? serverTimestamp() : null,
        hasContent: false,
        ...created(),
      }),
  ];
  if (draft.description) ops.push(...contentOps('task', id, draft.description));
  for (const date of draft.dates ?? []) ops.push(...scheduleOps(id, date, { time: draft.time }));
  send(ops, t('errors.createTask'));
  return id;
}

function taskPatchData(task, patch) {
  const data = { ...patch, ...touched() };
  if (patch.title !== undefined) data.title = patch.title.trim();
  if (patch.status && patch.status !== task.status) {
    data.completedAt = patch.status === 'done' ? serverTimestamp() : null;
  }
  if (patch.projectId !== undefined && patch.projectId !== task.projectId) {
    data.order = orderForPosition(taskSiblings(patch.projectId, task.id), 'bottom');
  }
  return data;
}

/** @param {{ title?: string, status?: string, tagIds?: string[], projectId?: string|null }} patch */
export function updateTask(task, patch) {
  track(updateDoc(ref('tasks', task.id), taskPatchData(task, patch)), t('errors.saveTask'));
}

export function setTaskStatus(task, status) {
  updateTask(task, { status });
}

/** Saves every change of a task in one batch: fields, description and scheduled days. */
export function saveTaskFull(task, patch, description, dates) {
  const ops = [(b) => b.update(ref('tasks', task.id), taskPatchData(task, patch))];
  if (description) ops.push(...contentOps('task', task.id, description));
  for (const d of dates.add) ops.push(...scheduleOps(task.id, d));
  for (const d of dates.remove) ops.push((b) => b.delete(ref('agenda', agendaItemIdFor(d, task.id))));
  return commit(ops, t('errors.saveTask'));
}

export function moveTaskToIndex(task, toIndex, list) {
  const updates = moveToIndex(list, task.id, toIndex);
  send(updates.map((u) => (b) => b.update(ref('tasks', u.id), { order: u.order, ...touched() })));
}

/** Deletes a task with its description and agenda items. Returns an undo function. */
export async function deleteTask(id) {
  const task = getData().tasks.find((x) => x.id === id);
  const agenda = await readDocs(query(col('agenda'), where('taskId', '==', id)));
  const contentRef = ref('content', contentIdFor('task', id));
  const content = task?.hasContent ? await readDoc(contentRef).catch(() => null) : null;
  await commit(
    [
      (b) => b.delete(ref('tasks', id)),
      ...agenda.docs.map((d) => (b) => b.delete(d.ref)),
      ...(task?.hasContent ? [(b) => b.delete(contentRef)] : []),
    ],
    t('errors.delete'),
  );
  return async () => {
    await commit(
      [
        ...(task ? [(b) => b.set(ref('tasks', id), restorable(task))] : []),
        ...agenda.docs.map((d) => (b) => b.set(d.ref, d.data())),
        ...(content?.exists() ? [(b) => b.set(contentRef, content.data())] : []),
      ],
      t('errors.restore'),
    );
  };
}

/** Deletes several tasks. Returns one undo function for all of them. */
export async function deleteTasks(ids) {
  const undos = await Promise.all(ids.map((id) => deleteTask(id)));
  return () => Promise.all(undos.map((undo) => undo()));
}

/**
 * `count` order values for inserting a block of items after `afterId` (or at the end).
 * @returns {number[]}
 */
function blockOrders(sorted, count, afterId) {
  const idx = afterId ? sorted.findIndex((x) => x.id === afterId) : -1;
  const prev = idx >= 0 ? sorted[idx].order : (sorted[sorted.length - 1]?.order ?? 0);
  const next = idx >= 0 ? (sorted[idx + 1]?.order ?? null) : null;
  return Array.from({ length: count }, (_, i) =>
    next == null ? prev + (i + 1) * ORDER_STEP : prev + ((next - prev) * (i + 1)) / (count + 1),
  );
}

/**
 * Copies tasks (with their pages) into a list, keeping their relative order.
 * @param {object[]} tasks
 * @param {string|null} projectId  destination list
 * @param {{ afterId?: string }} [opts]  insert right after this task (default: at the end)
 * @returns {string[]} ids of the copies
 */
export function copyTasks(tasks, projectId, { afterId } = {}) {
  const sorted = sortByOrder(tasks);
  const orders = blockOrders(taskSiblings(projectId), sorted.length, afterId);
  const ids = sorted.map(() => newId('tasks'));
  fire(
    (async () => {
      const contents = await Promise.all(sorted.map((x) => (x.hasContent ? loadContentOrSkip('task', x.id) : null)));
      const ops = sorted.flatMap((x, i) => {
        const id = ids[i];
        const list = [
          (b) =>
            b.set(ref('tasks', id), {
              ...restorable(x),
              id,
              projectId,
              order: orders[i],
              // its page did not reach this device (offline): copied without it
              ...(contents[i] ? {} : { hasContent: false, excerpt: '' }),
              ...created(),
            }),
        ];
        const content = contents[i];
        if (content) {
          const cid = contentIdFor('task', id);
          list.push((b) =>
            b.set(ref('content', cid), {
              id: cid,
              ownerType: 'task',
              ownerId: id,
              json: content.json,
              text: content.text,
              updatedAt: serverTimestamp(),
              schemaVersion: SCHEMA_VERSION,
            }),
          );
        }
        return list;
      });
      await commit(ops, t('errors.createTask'));
    })(),
    t('errors.createTask'),
  );
  return ids;
}

/**
 * Creates several tasks in one batch, in this order, after `afterId` or at the end.
 * @returns {string[]} the new ids
 */
export function createTasks(titles, projectId, { afterId } = {}) {
  const orders = blockOrders(taskSiblings(projectId), titles.length, afterId);
  const ids = titles.map(() => newId('tasks'));
  send(
    titles.map((title, i) => (b) =>
      b.set(ref('tasks', ids[i]), {
        id: ids[i],
        title: title.trim(),
        excerpt: '',
        projectId,
        status: 'todo',
        order: orders[i],
        tagIds: [],
        completedAt: null,
        hasContent: false,
        ...created(),
      }),
    ),
    t('errors.createTask'),
  );
  return ids;
}

/**
 * Moves tasks to another list (or to another place in the same one), keeping their order.
 * @returns {() => void} undo
 */
export function moveTasks(tasks, projectId, { afterId } = {}) {
  const sorted = sortByOrder(tasks);
  const movingIds = new Set(sorted.map((x) => x.id));
  const siblings = taskSiblings(projectId).filter((x) => !movingIds.has(x.id));
  const orders = blockOrders(siblings, sorted.length, afterId);
  const before = sorted.map((x) => ({ id: x.id, projectId: x.projectId, order: x.order }));
  send(
    sorted.map((x, i) => (b) => b.update(ref('tasks', x.id), { projectId, order: orders[i], ...touched() })),
    t('errors.move'),
  );
  return () =>
    send(
      before.map((x) => (b) => b.update(ref('tasks', x.id), { projectId: x.projectId, order: x.order, ...touched() })),
      t('errors.move'),
    );
}

/** Sets the status of several tasks at once. */
export function setTasksStatus(tasks, status) {
  send(
    tasks.map((x) => (b) => b.update(ref('tasks', x.id), taskPatchData(x, { status }))),
    t('errors.saveTask'),
  );
}

/* ───────────── Tags ───────────── */

export function createTag(name, color = 'gray') {
  const id = newId('tags');
  const order = orderForPosition(sortByOrder(getData().tags), 'bottom');
  track(setDoc(ref('tags', id), { id, name: name.trim(), color, order, ...created() }), t('errors.createTag'));
  return id;
}

export function updateTag(id, patch) {
  track(updateDoc(ref('tags', id), { ...patch, ...touched() }));
}

/** Deletes the tag and removes it from every project and task. */
export function deleteTag(id) {
  const { projects, tasks } = getData();
  const ops = [
    (b) => b.delete(ref('tags', id)),
    ...projects
      .filter((p) => p.tagIds.includes(id))
      .map((p) => (b) => b.update(ref('projects', p.id), { tagIds: arrayRemove(id), ...touched() })),
    ...tasks
      .filter((x) => x.tagIds.includes(id))
      .map((x) => (b) => b.update(ref('tasks', x.id), { tagIds: arrayRemove(id), ...touched() })),
  ];
  send(ops, t('errors.deleteTag'));
}

/* ───────────── Agenda ───────────── */

function scheduleOps(taskId, date, opts = {}) {
  const id = agendaItemIdFor(date, taskId);
  if (getData().agenda.some((a) => a.id === id)) return [];
  const dayItems = sortByOrder(getData().agenda.filter((a) => a.date === date));
  return [
    (b) =>
      b.set(ref('agenda', id), {
        id,
        date,
        kind: 'task',
        taskId,
        time: opts.time ?? null,
        endTime: null,
        order: orderForPosition(dayItems, opts.position ?? 'bottom'),
        ...created(),
      }),
  ];
}

export function scheduleTasks(taskIds, date) {
  send(
    taskIds.flatMap((id) => scheduleOps(id, date)),
    t('errors.schedule'),
  );
}

/** Creates a standalone task (no project) straight on a day. */
export function addGenericTaskToDay(date, title, time) {
  return createTask({ title, projectId: null, dates: [date], time });
}

/** Removes an item from the agenda. Returns an undo function. */
export async function unschedule(item) {
  await commit([(b) => b.delete(ref('agenda', item.id))], t('errors.remove'));
  return async () => {
    await commit([(b) => b.set(ref('agenda', item.id), restorable(item))], t('errors.restore'));
  };
}

export function moveAgendaItem(item, date) {
  if (date === item.date) return;
  const ops = [(b) => b.delete(ref('agenda', item.id)), ...scheduleOps(item.taskId, date, { time: item.time })];
  send(ops, t('errors.move'));
}

export function updateAgendaItem(item, patch) {
  track(updateDoc(ref('agenda', item.id), { ...patch, ...touched() }));
}

export function moveAgendaItemToIndex(item, toIndex, list) {
  const updates = moveToIndex(list, item.id, toIndex);
  send(updates.map((u) => (b) => b.update(ref('agenda', u.id), { order: u.order, ...touched() })));
}

/* ───────────── Settings ───────────── */

export function updateSettings(patch) {
  const current = getData().settings;
  if (patch.theme) {
    try {
      localStorage.setItem('mq-theme', patch.theme);
    } catch {
      /* storage unavailable */
    }
  }
  track(setDoc(doc(db, paths.user(uid())), { settings: { ...current, ...patch }, ...touched() }, { merge: true }));
}

/** Saves the profile on first sign-in and the device time zone if the account has none. */
export function ensureUserProfile() {
  const u = auth.currentUser;
  if (!u) return;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  fire(
    (async () => {
      const r = doc(db, paths.user(u.uid));
      const snap = await readDoc(r).catch((e) => {
        if (isOfflineUnavailable(e)) return null;
        throw e;
      });
      // first start offline with nothing on the device: try again next time
      if (!snap) return;
      const settings = snap.exists() ? snap.data().settings : undefined;
      track(
        setDoc(
          r,
          {
            profile: { displayName: u.displayName ?? null, email: u.email ?? null, photoURL: u.photoURL ?? null },
            ...(settings?.timezone ? {} : { settings: { ...getData().settings, ...(settings ?? {}), timezone: tz } }),
            ...touched(),
          },
          { merge: true },
        ),
      );
    })(),
  );
}

/* ───────────── API keys ───────────── */

/** Creates an API key and returns its secret (`mq_…`), which is also the document id. */
export async function createApiKey({ name, perms, expiresAt }) {
  // the key only works once the server has it
  if (!isOnline()) throw Object.assign(new Error(t('offline.needsConnection')), { code: 'offline-required' });
  const secret = `mq_${randomAlphanumeric(40)}`;
  await setDoc(doc(db, paths.apiKey(secret)), {
    uid: uid(),
    name: name.trim(),
    active: true,
    perms,
    expiresAt: expiresAt ? Timestamp.fromMillis(expiresAt) : null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    lastUsedAt: null,
  });
  return secret;
}

/** @param {{ name?: string, active?: boolean, perms?: object, expiresAt?: number|null }} patch */
export function updateApiKey(id, patch) {
  const data = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) data.name = patch.name.trim();
  if (patch.active !== undefined) data.active = patch.active;
  if (patch.perms !== undefined) data.perms = patch.perms;
  if (patch.expiresAt !== undefined) data.expiresAt = patch.expiresAt ? Timestamp.fromMillis(patch.expiresAt) : null;
  track(updateDoc(doc(db, paths.apiKey(id)), data));
}

export function deleteApiKey(id) {
  track(deleteDoc(doc(db, paths.apiKey(id))));
}

/* ───────────── Export ───────────── */

export async function exportAll() {
  const { projects, tasks, tags, settings } = getData();
  const [content, agenda] = await Promise.all([readDocs(col('content')), readDocs(col('agenda'))]);
  return {
    format: 'memoraq-export',
    version: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    settings,
    projects,
    tasks,
    tags,
    agenda: agenda.docs.map((d) => ({ id: d.id, ...d.data() })),
    content: content.docs.map((d) => ({ id: d.id, ...d.data() })),
  };
}
