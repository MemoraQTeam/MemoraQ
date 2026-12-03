/**
 * MemoraQ domain service for one account.
 * Every API function goes through here, so business rules (fractional order,
 * cascades, derived content, tags) live in one place.
 * Uses Firestore Lite (plain HTTPS to Firebase, no server of our own).
 */
import {
  arrayRemove,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from '../../libs/firebase-lite.js';
import {
  addDaysToKey,
  agendaCreateSchema,
  agendaItemIdFor,
  agendaUpdateSchema,
  appendDoc,
  contentIdFor,
  contentInputToDoc,
  DEFAULT_SETTINGS,
  isValidTimeZone,
  LANGUAGES,
  moveToIndex,
  normalizeText,
  orderForPosition,
  parseDocJson,
  paths,
  prependDoc,
  projectCreateSchema,
  projectUpdateSchema,
  rebalance,
  renderDoc,
  SCHEMA_VERSION,
  scoreMatch,
  serializeDoc,
  snippetAround,
  sortByOrder,
  tagCreateSchema,
  tagUpdateSchema,
  TAG_COLORS,
  taskCreateSchema,
  taskUpdateSchema,
  todayKey,
  PRIORITY_META,
} from '../core/index.js';
import { z } from '../../libs/zod.js';
import { MemoraQError, badRequest, notFound, parse } from './errors.js';
import { iso, normalize, settingsFrom } from './normalize.js';
const ts = () => serverTimestamp();
const created = () => ({ createdAt: ts(), updatedAt: ts(), schemaVersion: SCHEMA_VERSION });
const conflict = (message, details) => new MemoraQError(409, 'conflict', message, details);
const uniq = (a) => [...new Set(a)];
export class Brain {
  cache = new Map();
  settingsCache = null;
  constructor(db, uid) {
    this.db = db;
    this.uid = uid;
  }

  /* ───────────── infrastructure ───────────── */

  col(name) {
    return collection(this.db, paths.collection(this.uid, name));
  }
  ref(name, id) {
    return doc(this.col(name), id);
  }
  newId(name) {
    return doc(this.col(name)).id;
  }
  userRef() {
    return doc(this.db, paths.user(this.uid));
  }
  async exists(name, id) {
    return (await getDoc(this.ref(name, id))).exists();
  }
  /** Forgets what was read: the next query goes back to Firestore. */
  clearCache() {
    this.cache.clear();
    this.settingsCache = null;
  }
  async commit(ops) {
    for (let i = 0; i < ops.length; i += 450) {
      const b = writeBatch(this.db);
      ops.slice(i, i + 450).forEach((op) => op(b));
      await b.commit();
    }
    this.cache.clear();
  }
  async load(name) {
    let m = this.cache.get(name);
    if (!m) {
      const snap = await getDocs(this.col(name));
      m = new Map(snap.docs.map((d) => [d.id, normalize(name, d.id, d.data())]));
      this.cache.set(name, m);
    }
    return m;
  }
  async projectsMap() {
    return this.load('projects');
  }
  async tasksMap() {
    return this.load('tasks');
  }
  async tagsMap() {
    return this.load('tags');
  }
  async agendaMap() {
    return this.load('agenda');
  }
  async listProjects() {
    return [...(await this.projectsMap()).values()];
  }
  async listTasks() {
    return [...(await this.tasksMap()).values()];
  }
  async listTags() {
    return sortByOrder([...(await this.tagsMap()).values()]);
  }
  /** Pages and descriptions (plain text) for queries. */
  async listContent() {
    const snap = await getDocs(this.col('content'));
    return snap.docs.map((d) => {
      const c = d.data();
      return {
        type: 'content',
        id: d.id,
        ownerType: c.ownerType,
        ownerId: c.ownerId,
        text: c.text ?? '',
        updatedAt: iso(c.updatedAt),
      };
    });
  }
  async getOne(name, id, label) {
    const cached = this.cache.get(name)?.get(id);
    if (cached) return cached;
    const snap = await getDoc(this.ref(name, id));
    if (!snap.exists()) throw notFound(label, id);
    return normalize(name, snap.id, snap.data());
  }
  getProject(id) {
    return this.getOne('projects', id, 'Project');
  }
  getTask(id) {
    return this.getOne('tasks', id, 'Task');
  }
  getTag(id) {
    return this.getOne('tags', id, 'Tag');
  }
  getAgendaItem(id) {
    return this.getOne('agenda', id, 'Agenda item');
  }

  /* ───────────── settings ───────────── */

  async getSettings() {
    if (!this.settingsCache) {
      const snap = await getDoc(this.userRef());
      this.settingsCache = settingsFrom(snap.data());
    }
    return this.settingsCache;
  }
  async updateSettings(raw) {
    const input = parse(
      z
        .object({
          theme: z.enum(['system', 'light', 'dark']),
          weekStartsOn: z.union([z.literal(0), z.literal(1)]),
          timezone: z.string().refine(isValidTimeZone, 'Invalid IANA time zone'),
          language: z.enum(LANGUAGES).nullable(),
        })
        .partial()
        .strict(),
      raw,
    );
    const current = await this.getSettings();
    const settings = { ...DEFAULT_SETTINGS, ...current, ...input };
    await setDoc(this.userRef(), { settings, updatedAt: ts() }, { merge: true });
    this.settingsCache = settings;
    return settings;
  }

  /** Time zone used to compute "today": the given one, the account's, or the environment's. */
  async timezone(tz) {
    if (tz && isValidTimeZone(tz)) return tz;
    try {
      return (await this.getSettings()).timezone;
    } catch {
      // the key may lack permission to read the settings
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    }
  }
  async today(tz) {
    return todayKey(await this.timezone(tz));
  }

  /* ───────────── tags (resolution) ───────────── */

  /** Checks IDs and resolves names (creating missing tags). */
  async resolveTags(ids = [], names = []) {
    if (!ids.length && !names.length) return { ids: [], ops: [] };
    const tags = await this.tagsMap();
    const unknown = ids.filter((id) => !tags.has(id));
    if (unknown.length) throw badRequest(`Unknown tags: ${unknown.join(', ')}`, { unknownTagIds: unknown });
    const out = [...ids];
    const ops = [];
    let order = Math.max(0, ...[...tags.values()].map((t) => t.order));
    for (const name of names) {
      const existing = [...tags.values()].find((t) => normalizeText(t.name) === normalizeText(name));
      if (existing) out.push(existing.id);
      else {
        const id = this.newId('tags');
        order += 1024;
        const color = TAG_COLORS[(tags.size + ops.length + 1) % TAG_COLORS.length];
        const data = { id, name: name.trim(), color, order };
        ops.push((b) => b.set(this.ref('tags', id), { ...data, ...created() }));
        tags.set(id, { type: 'tag', ...data, createdAt: null, updatedAt: null, schemaVersion: SCHEMA_VERSION });
        out.push(id);
      }
    }
    return { ids: uniq(out), ops };
  }
  async computeTagIds(current, input) {
    let ids = input.tagIds ?? current;
    if (input.addTagIds) ids = [...ids, ...input.addTagIds];
    if (input.removeTagIds) ids = ids.filter((i) => !input.removeTagIds.includes(i));
    const r = await this.resolveTags(uniq(ids), input.tagNames);
    return r;
  }

  /* ───────────── content ───────────── */

  contentOps(type, ownerId, doc) {
    const s = serializeDoc(doc);
    const id = contentIdFor(type, ownerId);
    const ops = [
      (b) =>
        b.set(this.ref('content', id), {
          id,
          ownerType: type,
          ownerId,
          json: s.json,
          text: s.text,
          updatedAt: ts(),
          schemaVersion: SCHEMA_VERSION,
        }),
    ];
    if (type === 'task') {
      ops.push((b) =>
        b.update(this.ref('tasks', ownerId), { excerpt: s.excerpt, hasContent: !s.empty, updatedAt: ts() }),
      );
    } else {
      ops.push((b) => b.update(this.ref('projects', ownerId), { updatedAt: ts() }));
    }
    return ops;
  }
  async getContentDoc(type, ownerId) {
    if (type === 'project') await this.getProject(ownerId);
    else await this.getTask(ownerId);
    const snap = await getDoc(this.ref('content', contentIdFor(type, ownerId)));
    const d = snap.data();
    return { doc: parseDocJson(d?.json), text: d?.text ?? '', updatedAt: iso(d?.updatedAt) };
  }
  async getContent(type, ownerId, format = 'markdown') {
    const { doc, text, updatedAt } = await this.getContentDoc(type, ownerId);
    const base = { ownerType: type, ownerId, updatedAt };
    if (format === 'all') return { ...base, markdown: renderDoc(doc, 'markdown'), text, json: doc };
    return { ...base, format, content: renderDoc(doc, format) };
  }
  async renderContent(type, ownerId, format) {
    return renderDoc((await this.getContentDoc(type, ownerId)).doc, format);
  }
  async setContent(type, ownerId, input, mode = 'replace') {
    const addition = contentInputToDoc(input);
    let doc = addition;
    if (mode !== 'replace') {
      const current = (await this.getContentDoc(type, ownerId)).doc;
      doc = mode === 'append' ? appendDoc(current, addition) : prependDoc(current, addition);
    } else if (type === 'project') await this.getProject(ownerId);
    else await this.getTask(ownerId);
    await this.commit(this.contentOps(type, ownerId, doc));
    return this.getContent(type, ownerId, 'markdown');
  }

  /* ───────────── projects ───────────── */

  async createProject(raw) {
    const input = parse(projectCreateSchema, raw);
    const id = input.id ?? this.newId('projects');
    if (input.id && (await this.exists('projects', id))) throw conflict(`A project with id "${id}" already exists`);
    const { ids: tagIds, ops } = await this.resolveTags(input.tagIds, input.tagNames);
    const order = orderForPosition(sortByOrder(await this.listProjects()), input.position ?? 'top');
    ops.push((b) =>
      b.set(this.ref('projects', id), {
        id,
        name: input.name,
        description: input.description,
        icon: input.icon,
        priority: input.priority,
        status: input.status,
        tagIds,
        order,
        ...created(),
      }),
    );
    if (input.content !== undefined) ops.push(...this.contentOps('project', id, contentInputToDoc(input.content)));
    await this.commit(ops);
    return this.getProject(id);
  }
  async updateProject(id, raw) {
    const input = parse(projectUpdateSchema, raw);
    const current = await this.getProject(id);
    const data = { updatedAt: ts() };
    for (const k of ['name', 'description', 'icon', 'priority', 'status']) {
      if (input[k] !== undefined) data[k] = input[k];
    }
    const ops = [];
    if (input.tagIds || input.addTagIds || input.removeTagIds || input.tagNames) {
      const r = await this.computeTagIds(current.tagIds, input);
      data.tagIds = r.ids;
      ops.push(...r.ops);
    }
    if (input.order !== undefined) data.order = input.order;
    else if (input.position !== undefined) {
      const siblings = sortByOrder((await this.listProjects()).filter((p) => p.id !== id));
      data.order = orderForPosition(siblings, input.position);
    }
    ops.push((b) => b.update(this.ref('projects', id), data));
    if (input.content !== undefined) ops.push(...this.contentOps('project', id, contentInputToDoc(input.content)));
    await this.commit(ops);
    return this.getProject(id);
  }
  async deleteProject(id, opts = {}) {
    await this.getProject(id);
    const tasks = (await this.listTasks()).filter((t) => t.projectId === id);
    const ops = [
      (b) => b.delete(this.ref('projects', id)),
      (b) => b.delete(this.ref('content', contentIdFor('project', id))),
    ];
    let agendaDeleted = 0;
    if (opts.keepTasks) {
      const generic = sortByOrder((await this.listTasks()).filter((t) => t.projectId === null));
      let order = generic.length ? generic[generic.length - 1].order : 0;
      for (const t of sortByOrder(tasks)) {
        order += 1024;
        const o = order;
        ops.push((b) => b.update(this.ref('tasks', t.id), { projectId: null, order: o, updatedAt: ts() }));
      }
    } else {
      const agenda = [...(await this.agendaMap()).values()];
      const ids = new Set(tasks.map((t) => t.id));
      for (const t of tasks) {
        ops.push((b) => b.delete(this.ref('tasks', t.id)));
        if (t.hasContent) ops.push((b) => b.delete(this.ref('content', contentIdFor('task', t.id))));
      }
      for (const a of agenda.filter((a) => ids.has(a.taskId))) {
        agendaDeleted++;
        ops.push((b) => b.delete(this.ref('agenda', a.id)));
      }
    }
    await this.commit(ops);
    return {
      deleted: true,
      id,
      tasks: opts.keepTasks ? { keptAsGeneric: tasks.length } : { deleted: tasks.length },
      agendaItemsDeleted: agendaDeleted,
    };
  }
  async duplicateProject(id, opts = {}) {
    const p = await this.getProject(id);
    const content = await this.getContentDoc('project', id);
    const copy = await this.createProject({
      name: opts.name ?? `${p.name} (copia)`,
      description: p.description,
      icon: p.icon,
      priority: p.priority,
      status: p.status === 'archived' ? 'active' : p.status,
      tagIds: p.tagIds,
      content: content.doc,
      position: { after: p.id },
    });
    if (opts.withTasks !== false) {
      const tasks = sortByOrder((await this.listTasks()).filter((t) => t.projectId === id));
      const ops = [];
      for (const t of tasks) {
        const nid = this.newId('tasks');
        ops.push((b) =>
          b.set(this.ref('tasks', nid), {
            id: nid,
            title: t.title,
            excerpt: t.excerpt,
            projectId: copy.id,
            status: 'todo',
            order: t.order,
            tagIds: t.tagIds,
            completedAt: null,
            hasContent: false,
            ...created(),
          }),
        );
        if (t.hasContent) {
          const c = await this.getContentDoc('task', t.id);
          ops.push(...this.contentOps('task', nid, c.doc));
        }
      }
      await this.commit(ops);
    }
    return copy;
  }
  async projectStats() {
    const map = new Map();
    for (const t of await this.listTasks()) {
      if (!t.projectId) continue;
      const s = map.get(t.projectId) ?? { total: 0, todo: 0, inProgress: 0, done: 0, progress: 0 };
      s.total++;
      if (t.status === 'done') s.done++;
      else if (t.status === 'in_progress') s.inProgress++;
      else s.todo++;
      map.set(t.projectId, s);
    }
    for (const s of map.values()) s.progress = s.total ? Math.round((s.done / s.total) * 1000) / 1000 : 0;
    return map;
  }

  /* ───────────── tasks ───────────── */

  async taskSiblings(projectId, excludeId) {
    return sortByOrder((await this.listTasks()).filter((t) => t.projectId === projectId && t.id !== excludeId));
  }
  async assertProject(projectId) {
    if (!projectId) return;
    const exists = (await this.projectsMap()).has(projectId);
    if (!exists) throw badRequest(`Project "${projectId}" does not exist`);
  }
  async createTask(raw, override = {}) {
    const input = parse(taskCreateSchema, raw);
    const projectId = override.projectId !== undefined ? override.projectId : (input.projectId ?? null);
    await this.assertProject(projectId);
    const id = input.id ?? this.newId('tasks');
    if (input.id && (await this.exists('tasks', id))) throw conflict(`A task with id "${id}" already exists`);
    const { ids: tagIds, ops } = await this.resolveTags(input.tagIds, input.tagNames);
    const order = orderForPosition(await this.taskSiblings(projectId), input.position ?? 'bottom');
    ops.push((b) =>
      b.set(this.ref('tasks', id), {
        id,
        title: input.title,
        excerpt: '',
        projectId,
        status: input.status,
        order,
        tagIds,
        completedAt: input.status === 'done' ? ts() : null,
        hasContent: false,
        ...created(),
      }),
    );
    if (input.description !== undefined) ops.push(...this.contentOps('task', id, contentInputToDoc(input.description)));
    const schedules =
      input.schedule === undefined ? [] : Array.isArray(input.schedule) ? input.schedule : [input.schedule];
    for (const s of schedules) ops.push(...(await this.scheduleOps(id, typeof s === 'string' ? { date: s } : s)));
    await this.commit(ops);
    return this.getTask(id);
  }
  async createTasks(raws, override = {}) {
    if (!Array.isArray(raws) || !raws.length) throw badRequest('Send a "tasks" array with at least one task');
    if (raws.length > 200) throw badRequest('At most 200 tasks per call');
    const out = [];
    for (const r of raws) out.push(await this.createTask(r, override));
    return out;
  }
  async updateTask(id, raw) {
    const input = parse(taskUpdateSchema, raw);
    const task = await this.getTask(id);
    const data = { updatedAt: ts() };
    const ops = [];
    if (input.title !== undefined) data.title = input.title;
    if (input.status !== undefined && input.status !== task.status) {
      data.status = input.status;
      data.completedAt = input.status === 'done' ? ts() : null;
    }
    let projectId = task.projectId;
    if (input.projectId !== undefined && input.projectId !== task.projectId) {
      await this.assertProject(input.projectId);
      projectId = input.projectId;
      data.projectId = projectId;
      if (input.order === undefined && input.position === undefined) {
        data.order = orderForPosition(await this.taskSiblings(projectId, id), 'bottom');
      }
    }
    if (input.tagIds || input.addTagIds || input.removeTagIds || input.tagNames) {
      const r = await this.computeTagIds(task.tagIds, input);
      data.tagIds = r.ids;
      ops.push(...r.ops);
    }
    if (input.order !== undefined) data.order = input.order;
    else if (input.position !== undefined)
      data.order = orderForPosition(await this.taskSiblings(projectId, id), input.position);
    ops.push((b) => b.update(this.ref('tasks', id), data));
    if (input.description !== undefined) ops.push(...this.contentOps('task', id, contentInputToDoc(input.description)));
    await this.commit(ops);
    return this.getTask(id);
  }
  setTaskStatus(id, status) {
    return this.updateTask(id, { status });
  }
  async deleteTask(id) {
    const task = await this.getTask(id);
    const agenda = await getDocs(query(this.col('agenda'), where('taskId', '==', id)));
    const ops = [(b) => b.delete(this.ref('tasks', id))];
    if (task.hasContent) ops.push((b) => b.delete(this.ref('content', contentIdFor('task', id))));
    agenda.docs.forEach((d) => ops.push((b) => b.delete(d.ref)));
    await this.commit(ops);
    return { deleted: true, id, agendaItemsDeleted: agenda.size };
  }

  /** Reorders the list (a project's or the standalone one) by `ids`; the rest goes after them. */
  async reorderTasks(projectId, ids) {
    if (projectId) await this.getProject(projectId);
    const siblings = await this.taskSiblings(projectId);
    const known = new Set(siblings.map((t) => t.id));
    const bad = ids.filter((i) => !known.has(i));
    if (bad.length) throw badRequest(`These tasks are not in the list: ${bad.join(', ')}`);
    const finalIds = [...uniq(ids), ...siblings.map((t) => t.id).filter((i) => !ids.includes(i))];
    const updates = rebalance(finalIds);
    await this.commit(
      updates.map((u) => (b) => b.update(this.ref('tasks', u.id), { order: u.order, updatedAt: ts() })),
    );
    return sortByOrder((await this.listTasks()).filter((t) => t.projectId === projectId));
  }
  async moveTaskToIndex(id, index) {
    const task = await this.getTask(id);
    const list = await this.taskSiblings(task.projectId);
    const updates = moveToIndex(list, id, index);
    await this.commit(
      updates.map((u) => (b) => b.update(this.ref('tasks', u.id), { order: u.order, updatedAt: ts() })),
    );
    return this.getTask(id);
  }

  /* ───────────── tags ───────────── */

  async createTag(raw) {
    const input = parse(tagCreateSchema, raw);
    const tags = await this.listTags();
    const dup = tags.find((t) => normalizeText(t.name) === normalizeText(input.name));
    if (dup) throw conflict(`The tag "${dup.name}" already exists`, { existingId: dup.id });
    const id = input.id ?? this.newId('tags');
    await this.commit([
      (b) =>
        b.set(this.ref('tags', id), {
          id,
          name: input.name,
          color: input.color,
          order: orderForPosition(tags, input.position ?? 'bottom'),
          ...created(),
        }),
    ]);
    return this.getTag(id);
  }
  async updateTag(id, raw) {
    const input = parse(tagUpdateSchema, raw);
    await this.getTag(id);
    const data = { updatedAt: ts() };
    if (input.name !== undefined) {
      const dup = (await this.listTags()).find(
        (t) => t.id !== id && normalizeText(t.name) === normalizeText(input.name),
      );
      if (dup) throw conflict(`The tag "${dup.name}" already exists`, { existingId: dup.id });
      data.name = input.name;
    }
    if (input.color !== undefined) data.color = input.color;
    if (input.order !== undefined) data.order = input.order;
    else if (input.position !== undefined)
      data.order = orderForPosition(
        (await this.listTags()).filter((t) => t.id !== id),
        input.position,
      );
    await this.commit([(b) => b.update(this.ref('tags', id), data)]);
    return this.getTag(id);
  }
  async reorderTags(ids) {
    const tags = await this.listTags();
    const known = new Set(tags.map((t) => t.id));
    const bad = ids.filter((i) => !known.has(i));
    if (bad.length) throw badRequest(`Etiquetas desconocidas: ${bad.join(', ')}`);
    const finalIds = [...uniq(ids), ...tags.map((t) => t.id).filter((i) => !ids.includes(i))];
    await this.commit(
      rebalance(finalIds).map((u) => (b) => b.update(this.ref('tags', u.id), { order: u.order, updatedAt: ts() })),
    );
    return this.listTags();
  }

  /** Accepts tag IDs or names (case- and accent-insensitive). */
  async resolveTagRefs(refs) {
    const tags = await this.tagsMap();
    return refs.map((r) => {
      if (tags.has(r)) return r;
      const byName = [...tags.values()].find((t) => normalizeText(t.name) === normalizeText(r));
      return byName?.id ?? r;
    });
  }
  async tagUsage(id) {
    await this.getTag(id);
    const projects = (await this.listProjects()).filter((p) => p.tagIds.includes(id));
    const tasks = (await this.listTasks()).filter((t) => t.tagIds.includes(id));
    return { tagId: id, projects, tasks, count: projects.length + tasks.length };
  }
  async deleteTag(id) {
    const usage = await this.tagUsage(id);
    await this.commit([
      (b) => b.delete(this.ref('tags', id)),
      ...usage.projects.map(
        (p) => (b) => b.update(this.ref('projects', p.id), { tagIds: arrayRemove(id), updatedAt: ts() }),
      ),
      ...usage.tasks.map((t) => (b) => b.update(this.ref('tasks', t.id), { tagIds: arrayRemove(id), updatedAt: ts() })),
    ]);
    return { deleted: true, id, removedFrom: usage.count };
  }

  /** Merges tag `id` into `intoId` (retags everything and deletes the source). */
  async mergeTag(id, intoId) {
    if (id === intoId) throw badRequest('A tag cannot be merged into itself');
    await this.getTag(intoId);
    const usage = await this.tagUsage(id);
    const swap = (tagIds) => uniq(tagIds.map((t) => (t === id ? intoId : t)));
    await this.commit([
      (b) => b.delete(this.ref('tags', id)),
      ...usage.projects.map(
        (p) => (b) => b.update(this.ref('projects', p.id), { tagIds: swap(p.tagIds), updatedAt: ts() }),
      ),
      ...usage.tasks.map((t) => (b) => b.update(this.ref('tasks', t.id), { tagIds: swap(t.tagIds), updatedAt: ts() })),
    ]);
    return { merged: true, from: id, into: intoId, retagged: usage.count };
  }

  /* ───────────── agenda ───────────── */

  async listAgenda(from, to) {
    if (from > to) throw badRequest('"from" must be on or before "to"');
    const cached = this.cache.get('agenda');
    let items;
    if (cached) items = [...cached.values()].filter((a) => a.date >= from && a.date <= to);
    else {
      const snap = await getDocs(query(this.col('agenda'), where('date', '>=', from), where('date', '<=', to)));
      items = snap.docs.map((d) => normalize('agenda', d.id, d.data()));
    }
    return items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.order - b.order));
  }
  async scheduleOps(taskId, s) {
    const id = agendaItemIdFor(s.date, taskId);
    const agenda = await this.agendaMap();
    const existing = agenda.get(id);
    if (existing) {
      const patch = { updatedAt: ts() };
      if (s.time !== undefined) patch.time = s.time ?? null;
      if (s.endTime !== undefined) patch.endTime = s.endTime ?? null;
      return [(b) => b.update(this.ref('agenda', id), patch)];
    }
    const day = sortByOrder([...agenda.values()].filter((a) => a.date === s.date));
    const data = {
      id,
      date: s.date,
      kind: 'task',
      taskId,
      time: s.time ?? null,
      endTime: s.endTime ?? null,
      order: orderForPosition(day, s.position ?? 'bottom'),
    };
    agenda.set(id, { type: 'agendaItem', ...data, createdAt: null, updatedAt: null, schemaVersion: SCHEMA_VERSION });
    return [(b) => b.set(this.ref('agenda', id), { ...data, ...created() })];
  }
  async scheduleTask(taskId, s) {
    await this.getTask(taskId);
    await this.commit(await this.scheduleOps(taskId, s));
    return this.getAgendaItem(agendaItemIdFor(s.date, taskId));
  }
  async createAgendaItem(raw) {
    const input = parse(agendaCreateSchema, raw);
    let taskId = input.taskId;
    if (input.task) taskId = (await this.createTask({ ...input.task, projectId: input.task.projectId ?? null })).id;
    return this.scheduleTask(taskId, {
      date: input.date,
      time: input.time ?? undefined,
      endTime: input.endTime ?? undefined,
      position: input.position,
    });
  }
  async updateAgendaItem(id, raw) {
    const input = parse(agendaUpdateSchema, raw);
    const item = await this.getAgendaItem(id);
    if (input.date && input.date !== item.date) {
      const ops = [(b) => b.delete(this.ref('agenda', id))];
      ops.push(
        ...(await this.scheduleOps(item.taskId, {
          date: input.date,
          time: input.time !== undefined ? input.time : item.time,
          endTime: input.endTime !== undefined ? input.endTime : item.endTime,
          position: input.position,
        })),
      );
      await this.commit(ops);
      return this.getAgendaItem(agendaItemIdFor(input.date, item.taskId));
    }
    const data = { updatedAt: ts() };
    if (input.time !== undefined) data.time = input.time;
    if (input.endTime !== undefined) data.endTime = input.endTime;
    if (input.order !== undefined) data.order = input.order;
    else if (input.position !== undefined) {
      const day = sortByOrder((await this.listAgenda(item.date, item.date)).filter((a) => a.id !== id));
      data.order = orderForPosition(day, input.position);
    }
    await this.commit([(b) => b.update(this.ref('agenda', id), data)]);
    return this.getAgendaItem(id);
  }
  async deleteAgendaItem(id) {
    await this.getAgendaItem(id);
    await this.commit([(b) => b.delete(this.ref('agenda', id))]);
    return { deleted: true, id };
  }
  async unscheduleTask(taskId, date) {
    return this.deleteAgendaItem(agendaItemIdFor(date, taskId));
  }
  async taskSchedule(taskId) {
    await this.getTask(taskId);
    const snap = await getDocs(query(this.col('agenda'), where('taskId', '==', taskId)));
    return snap.docs.map((d) => normalize('agenda', d.id, d.data())).sort((a, b) => a.date.localeCompare(b.date));
  }
  async reorderDay(date, ids) {
    const day = await this.listAgenda(date, date);
    const known = new Set(day.map((a) => a.id));
    // accepts item IDs or task IDs
    const norm = ids.map((i) => (known.has(i) ? i : agendaItemIdFor(date, i)));
    const bad = norm.filter((i) => !known.has(i));
    if (bad.length) throw badRequest(`Not on that day: ${bad.join(', ')}`);
    const finalIds = [...uniq(norm), ...day.map((a) => a.id).filter((i) => !norm.includes(i))];
    await this.commit(
      rebalance(finalIds).map((u) => (b) => b.update(this.ref('agenda', u.id), { order: u.order, updatedAt: ts() })),
    );
    return this.listAgenda(date, date);
  }

  /* ───────────── expansions ───────────── */

  projectRef(p) {
    return p ? { id: p.id, name: p.name, icon: p.icon, status: p.status, priority: p.priority } : null;
  }
  async expandTasks(tasks, expand, contentFormat = 'markdown') {
    if (!expand.size) return tasks;
    const [projects, tags] = await Promise.all([this.projectsMap(), this.tagsMap()]);
    const agenda = expand.has('schedule') ? [...(await this.agendaMap()).values()] : [];
    return Promise.all(
      tasks.map(async (t) => {
        const out = { ...t };
        if (expand.has('project')) out.project = this.projectRef(t.projectId ? projects.get(t.projectId) : undefined);
        if (expand.has('tags')) out.tags = t.tagIds.map((id) => tags.get(id)).filter(Boolean);
        if (expand.has('schedule'))
          out.schedule = agenda
            .filter((a) => a.taskId === t.id)
            .sort((a, b) => a.date.localeCompare(b.date))
            .map((a) => ({ itemId: a.id, date: a.date, time: a.time, endTime: a.endTime }));
        if (expand.has('content'))
          out.description = t.hasContent
            ? await this.renderContent('task', t.id, contentFormat)
            : contentFormat === 'json'
              ? null
              : '';
        return out;
      }),
    );
  }
  async expandProjects(projects, expand, contentFormat = 'markdown') {
    if (!expand.size) return projects;
    const tags = await this.tagsMap();
    const stats = expand.has('stats') ? await this.projectStats() : new Map();
    const allTasks = expand.has('tasks') ? await this.listTasks() : [];
    return Promise.all(
      projects.map(async (p) => {
        const out = { ...p };
        if (expand.has('tags')) out.tags = p.tagIds.map((id) => tags.get(id)).filter(Boolean);
        if (expand.has('stats'))
          out.stats = stats.get(p.id) ?? { total: 0, todo: 0, inProgress: 0, done: 0, progress: 0 };
        if (expand.has('tasks')) out.tasks = sortByOrder(allTasks.filter((t) => t.projectId === p.id));
        if (expand.has('content')) out.content = await this.renderContent('project', p.id, contentFormat);
        return out;
      }),
    );
  }
  async expandAgenda(items, expand) {
    if (!expand.size) return items;
    const [tasks, projects, tags] = await Promise.all([this.tasksMap(), this.projectsMap(), this.tagsMap()]);
    return items.map((a) => {
      const out = { ...a };
      const t = tasks.get(a.taskId);
      if (expand.has('task')) {
        out.task = t
          ? { ...t, ...(expand.has('tags') ? { tags: t.tagIds.map((id) => tags.get(id)).filter(Boolean) } : {}) }
          : null;
      }
      if (expand.has('project')) out.project = this.projectRef(t?.projectId ? projects.get(t.projectId) : undefined);
      return out;
    });
  }

  /* ───────────── composite views ───────────── */

  async search(q, types = ['projects', 'tasks', 'tags', 'pages'], limit = 20) {
    const query = q.trim();
    if (!query) throw badRequest('The "q" parameter is missing');
    const results = [];
    const projects = await this.projectsMap();
    if (types.includes('projects')) {
      for (const p of projects.values()) {
        const score = scoreMatch(query, [
          { text: p.name, weight: 3 },
          { text: p.description, weight: 1 },
        ]);
        if (score)
          results.push({
            kind: 'project',
            score,
            id: p.id,
            title: p.name,
            icon: p.icon,
            status: p.status,
            snippet: p.description ? snippetAround(p.description, query) : '',
          });
      }
    }
    if (types.includes('tasks')) {
      for (const t of (await this.tasksMap()).values()) {
        const score =
          scoreMatch(query, [
            { text: t.title, weight: 3 },
            { text: t.excerpt, weight: 1 },
          ]) * (t.status === 'done' ? 0.7 : 1);
        if (score)
          results.push({
            kind: 'task',
            score,
            id: t.id,
            title: t.title,
            status: t.status,
            project: this.projectRef(t.projectId ? projects.get(t.projectId) : undefined),
            snippet: t.excerpt ? snippetAround(t.excerpt, query) : '',
          });
      }
    }
    if (types.includes('tags')) {
      for (const t of (await this.tagsMap()).values()) {
        const score = scoreMatch(query, [{ text: t.name, weight: 2 }]);
        if (score) results.push({ kind: 'tag', score, id: t.id, title: t.name, color: t.color });
      }
    }
    if (types.includes('pages')) {
      const snap = await getDocs(this.col('content'));
      const tasks = await this.tasksMap();
      for (const d of snap.docs) {
        const c = d.data();
        const score = scoreMatch(query, [{ text: c.text, weight: 0.8 }]);
        if (!score) continue;
        const owner = c.ownerType === 'project' ? projects.get(c.ownerId) : tasks.get(c.ownerId);
        if (!owner) continue;
        results.push({
          kind: c.ownerType === 'project' ? 'projectPage' : 'taskDescription',
          score,
          id: c.ownerId,
          title: 'name' in owner ? owner.name : owner.title,
          snippet: snippetAround(c.text ?? '', query),
        });
      }
    }
    results.sort((a, b) => b.score - a.score);
    return { query, total: results.length, results: results.slice(0, limit) };
  }
  async summary(tz) {
    const today = await this.today(tz);
    const [projects, tasks, tags, stats] = await Promise.all([
      this.listProjects(),
      this.listTasks(),
      this.listTags(),
      this.projectStats(),
    ]);
    const agenda = await this.listAgenda(addDaysToKey(today, -60), addDaysToKey(today, 7));
    const tasksMap = await this.tasksMap();
    const expand = new Set(['task', 'project']);
    const todayItems = agenda.filter((a) => a.date === today);
    const overdue = agenda.filter(
      (a) => a.date < today && tasksMap.get(a.taskId) && tasksMap.get(a.taskId).status !== 'done',
    );
    const upcoming = agenda.filter((a) => a.date > today);
    const countBy = (arr, key) =>
      arr.reduce((acc, x) => ((acc[String(x[key])] = (acc[String(x[key])] ?? 0) + 1), acc), {});
    return {
      today,
      timezone: await this.timezone(tz),
      counts: {
        projects: { total: projects.length, ...countBy(projects, 'status') },
        tasks: { total: tasks.length, ...countBy(tasks, 'status'), generic: tasks.filter((t) => !t.projectId).length },
        tags: tags.length,
      },
      agenda: {
        today: {
          date: today,
          total: todayItems.length,
          done: todayItems.filter((a) => tasksMap.get(a.taskId)?.status === 'done').length,
          items: await this.expandAgenda(todayItems, expand),
        },
        overdue: await this.expandAgenda(overdue, expand),
        next7Days: await this.expandAgenda(upcoming, expand),
      },
      activeProjects: projects
        .filter((p) => p.status === 'active')
        .sort((a, b) => PRIORITY_META[b.priority].weight - PRIORITY_META[a.priority].weight)
        .map((p) => ({
          ...this.projectRef(p),
          stats: stats.get(p.id) ?? { total: 0, todo: 0, inProgress: 0, done: 0, progress: 0 },
        })),
      inProgressTasks: tasks.filter((t) => t.status === 'in_progress'),
      recentlyUpdated: [...projects, ...tasks]
        .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
        .slice(0, 10)
        .map((e) => ({ type: e.type, id: e.id, title: 'name' in e ? e.name : e.title, updatedAt: e.updatedAt })),
    };
  }
  async changes(sinceIso) {
    const since = Date.parse(sinceIso);
    if (Number.isNaN(since)) throw badRequest('"since" must be an ISO-8601 date');
    const after = (e) => !!e.updatedAt && Date.parse(e.updatedAt) > since;
    const [projects, tasks, tags, agenda] = await Promise.all([
      this.listProjects(),
      this.listTasks(),
      this.listTags(),
      this.agendaMap().then((m) => [...m.values()]),
    ]);
    return {
      since: new Date(since).toISOString(),
      now: new Date().toISOString(),
      changed: {
        projects: projects.filter(after),
        tasks: tasks.filter(after),
        tags: tags.filter(after),
        agenda: agenda.filter(after),
      },
      /** Current IDs: compare them with your copy to detect deletions. */
      ids: {
        projects: projects.map((p) => p.id),
        tasks: tasks.map((t) => t.id),
        tags: tags.map((t) => t.id),
        agenda: agenda.map((a) => a.id),
      },
    };
  }
  async exportAll() {
    const [projects, tasks, tags, agenda, settings, content] = await Promise.all([
      this.listProjects(),
      this.listTasks(),
      this.listTags(),
      this.agendaMap().then((m) => [...m.values()]),
      this.getSettings(),
      getDocs(this.col('content')),
    ]);
    return {
      format: 'memoraq-export',
      version: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      settings,
      projects,
      tasks,
      tags,
      agenda,
      content: content.docs.map((d) => {
        const c = d.data();
        return {
          id: d.id,
          ownerType: c.ownerType,
          ownerId: c.ownerId,
          doc: parseDocJson(c.json),
          updatedAt: iso(c.updatedAt),
        };
      }),
    };
  }

  /** Imports an export. `merge` upserts by ID; `replace` deletes everything first. */
  async importData(data, mode = 'merge') {
    if (data?.format !== 'memoraq-export' && data?.format !== 'second-brain-export')
      throw badRequest('Unknown format: a MemoraQ export is expected');
    const ops = [];
    if (mode === 'replace') {
      for (const name of ['projects', 'tasks', 'tags', 'agenda', 'content']) {
        const snap = await getDocs(this.col(name));
        snap.docs.forEach((d) => ops.push((b) => b.delete(d.ref)));
      }
    }
    const toTs = (v) => {
      const s = iso(v);
      return s ? Timestamp.fromDate(new Date(s)) : ts();
    };
    const put = (name, raw, extra) => {
      const id = String(raw.id ?? '');
      if (!id || id.includes('/')) return;
      const { type: _t, ...rest } = raw;
      void _t;
      ops.push((b) =>
        b.set(this.ref(name, id), {
          ...rest,
          ...extra(rest),
          id,
          createdAt: toTs(rest.createdAt),
          updatedAt: toTs(rest.updatedAt),
          schemaVersion: SCHEMA_VERSION,
        }),
      );
    };
    const arr = (k) => (Array.isArray(data[k]) ? data[k] : []);
    arr('projects').forEach((p) => put('projects', p, () => ({})));
    arr('tasks').forEach((t) => put('tasks', t, (r) => ({ completedAt: r.completedAt ? toTs(r.completedAt) : null })));
    arr('tags').forEach((t) => put('tags', t, () => ({})));
    arr('agenda').forEach((a) => put('agenda', a, () => ({})));
    for (const c of arr('content')) {
      const id = String(c.id ?? '');
      if (!id) continue;
      const doc = c.doc ?? parseDocJson(c.json);
      const s = serializeDoc(doc);
      ops.push((b) =>
        b.set(this.ref('content', id), {
          id,
          ownerType: c.ownerType,
          ownerId: c.ownerId,
          json: s.json,
          text: s.text,
          updatedAt: ts(),
          schemaVersion: SCHEMA_VERSION,
        }),
      );
    }
    if (data.settings && typeof data.settings === 'object') {
      ops.push((b) => b.set(this.userRef(), { settings: { ...DEFAULT_SETTINGS, ...data.settings } }, { merge: true }));
    }
    await this.commit(ops);
    return {
      imported: true,
      mode,
      counts: {
        projects: arr('projects').length,
        tasks: arr('tasks').length,
        tags: arr('tags').length,
        agenda: arr('agenda').length,
        content: arr('content').length,
      },
    };
  }
}
