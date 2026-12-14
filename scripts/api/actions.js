/**
 * MemoraQ API action catalog.
 *
 * Each action is a named modular function (`tasks.create`) with a description,
 * a parameter schema (zod → JSON Schema) and the permissions it needs.
 * The same catalog powers:
 *  - the client methods (`mq.tasks.create({...})`)
 *  - dynamic calls (`mq.call('tasks.create', {...})`) and batches
 *  - the description for AI assistants (`mq.tools()`)
 */
import { z } from '../../libs/zod.js';
import {
  addDaysToKey,
  agendaCreateSchema,
  agendaUpdateSchema,
  contentInputSchema,
  dateKeySchema,
  idSchema,
  isDateKey,
  isValidTimeZone,
  LANGUAGES,
  positionSchema,
  mapLegacyPriority,
  PRIORITIES,
  PRIORITY_META,
  prioritySchema,
  PROJECT_STATUSES,
  projectCreateSchema,
  projectUpdateSchema,
  scoreMatch,
  tagCreateSchema,
  tagUpdateSchema,
  TASK_STATUSES,
  taskCreateSchema,
  taskUpdateSchema,
  timeSchema,
} from '../core/index.js';
import { badRequest, parse } from './errors.js';
import { FILTER_OPS, filterSort, paginate, parseListOptions, pick } from './query.js';

/* ───────────── types ───────────── */

/**
 * A permission is `resource:action`, e.g. `tasks:create`.
 * @typedef {object} ActionDef
 * @property {string} name          e.g. `tasks.create`
 * @property {'General'|'Settings'|'Projects'|'Tasks'|'Tags'|'Agenda'} group
 * @property {string} description
 * @property {import('../../libs/zod.js').z.ZodTypeAny} params
 * @property {string[]} needs       permissions the action always needs
 * @property {string[]} [mayNeed]   permissions it may need depending on the data (cascades, new tags…)
 * @property {any} [example]        example parameters for the docs
 * @property {string} [positional]  parameter that can be passed as a bare first argument: `mq.tasks.get('id')`
 * @property {(params: any, ctx: { brain: any, call: Function, keyInfo: Function }) => Promise<any>} run
 */

/** @returns {ActionDef} */
const action = (def) => def;

/* ───────────── input helpers ───────────── */

const str = (v) =>
  typeof v === 'string' ? v : Array.isArray(v) && v.length ? String(v[0]) : v == null ? undefined : String(v);
const strList = (v) =>
  v == null || v === ''
    ? []
    : (Array.isArray(v) ? v.flatMap((x) => String(x).split(',')) : String(v).split(','))
        .map((s) => s.trim())
        .filter(Boolean);
const oneOf = (v, allowed, name) => {
  const bad = v.filter((x) => !allowed.includes(x));
  if (bad.length) throw badRequest(`Invalid "${name}": ${bad.join(', ')}. Values: ${allowed.join(', ')}`);
  return v;
};
const expandOf = (v, defaults = []) => {
  const e = v === undefined ? defaults : strList(v);
  return new Set(e.includes('none') ? [] : e);
};
const dateParam = (v, name = 'date') => {
  const s = str(v);
  if (!s || !isDateKey(s)) throw badRequest(`"${name}" must be a valid YYYY-MM-DD date`);
  return s;
};
const tzOf = (tz) => {
  if (tz && !isValidTimeZone(tz)) throw badRequest(`Invalid time zone: "${tz}"`);
  return tz;
};

/* ───────────── reusable schemas ───────────── */

const id = idSchema.describe('Record ID');
const strs = z.union([z.string(), z.array(z.string())]);
const format = z.enum(['markdown', 'json', 'text']).optional().describe('Content format (markdown by default)');
const formatAll = z
  .enum(['markdown', 'json', 'text', 'all'])
  .optional()
  .describe('Content format (markdown by default)');
const tz = z.string().optional().describe('IANA time zone used to compute "today" (defaults to the account setting)');
const listParams = {
  filter: z
    .record(z.unknown())
    .optional()
    .describe(
      `Filter on any field: { field: value } or { field: { operator: value } }. Operators: ${FILTER_OPS.join(', ')}`,
    ),
  where: z
    .array(z.object({ field: z.string(), op: z.enum(FILTER_OPS).default('eq'), value: z.unknown().optional() }))
    .optional()
    .describe('Conditions as an array: [{ field, op, value }]'),
  sort: strs.optional().describe('Sort fields; "-" prefix for descending. E.g. "-updatedAt,name"'),
  limit: z.number().int().min(0).optional().describe('Maximum results (100 by default, max 1000)'),
  offset: z.number().int().min(0).optional().describe('Offset for pagination'),
  cursor: z.string().optional().describe('Cursor returned in meta.nextCursor'),
  fields: strs.optional().describe('Fields to return (dot paths allowed)'),
};
const projectFilters = {
  status: strs.optional().describe(`Statuses: ${PROJECT_STATUSES.join(', ')}`),
  includeArchived: z.boolean().optional().describe('false to hide archived ones'),
  priority: strs.optional().describe(`Priorities: ${PRIORITIES.join(', ')}`),
  minPriority: prioritySchema.optional().describe('Minimum priority'),
  tag: strs.optional().describe('Tag IDs or names'),
  tagMode: z.enum(['any', 'all']).optional().describe('any (default): at least one tag; all: every tag'),
  q: z.string().optional().describe('Text to search in name and description'),
  expand: strs.optional().describe('Related data: tags, stats, tasks, content'),
  format,
};
const taskFilters = {
  status: strs.optional().describe(`Statuses: ${TASK_STATUSES.join(', ')}`),
  includeDone: z.boolean().optional().describe('false to hide completed ones'),
  tag: strs.optional().describe('Tag IDs or names'),
  tagMode: z.enum(['any', 'all']).optional(),
  q: z.string().optional().describe('Text to search in title and description'),
  hasContent: z.boolean().optional().describe('With or without a description'),
  scheduled: z.boolean().optional().describe('Scheduled or not'),
  date: dateKeySchema.optional().describe('Scheduled on that day'),
  from: dateKeySchema.optional().describe('Scheduled from'),
  to: dateKeySchema.optional().describe('Scheduled until'),
  overdue: z.boolean().optional().describe('Scheduled on past days and not completed'),
  tz,
  expand: strs.optional().describe('Related data: project, tags, schedule, content'),
  format,
};
const agendaExpand = strs
  .optional()
  .describe('Related data: task, project, tags (default task,project; "none" for nothing)');

/* ───────────── listings ───────────── */

async function listResponse(items, q, opts = {}) {
  const lo = parseListOptions(q, { sort: opts.defaultSort });
  const page = paginate(filterSort(items, lo.where, lo.sort), lo);
  let data = page.data;
  if (opts.expand) data = await opts.expand(page.data);
  if (lo.fields) data = data.map((d) => pick(d, lo.fields));
  return { data, meta: page.meta };
}
const hasExplicitSort = (q) => q.sort != null && q.sort !== '';
async function filterProjects(brain, q) {
  let items = await brain.listProjects();
  const status = oneOf(strList(q.status), PROJECT_STATUSES, 'status');
  if (status.length) items = items.filter((p) => status.includes(p.status));
  if (q.includeArchived === false) items = items.filter((p) => p.status !== 'archived');
  const priority = oneOf(strList(q.priority).map(mapLegacyPriority), PRIORITIES, 'priority');
  if (priority.length) items = items.filter((p) => priority.includes(p.priority));
  const minPriority = str(q.minPriority);
  if (minPriority) {
    const w = PRIORITY_META[oneOf([mapLegacyPriority(minPriority)], PRIORITIES, 'minPriority')[0]].weight;
    items = items.filter((p) => PRIORITY_META[p.priority].weight >= w);
  }
  const tags = strList(q.tag).length ? await brain.resolveTagRefs(strList(q.tag)) : [];
  if (tags.length) {
    const all = q.tagMode === 'all';
    items = items.filter((p) =>
      all ? tags.every((t) => p.tagIds.includes(t)) : tags.some((t) => p.tagIds.includes(t)),
    );
  }
  const text = str(q.q);
  if (text) {
    const scored = items
      .map((p) => ({
        p,
        s: scoreMatch(text, [
          { text: p.name, weight: 3 },
          { text: p.description, weight: 1 },
        ]),
      }))
      .filter((x) => x.s > 0);
    if (!hasExplicitSort(q)) scored.sort((a, b) => b.s - a.s);
    items = scored.map((x) => x.p);
  }
  return items;
}
async function filterTasks(brain, q, fixedProjectId) {
  let items = await brain.listTasks();
  const pids =
    fixedProjectId !== undefined
      ? [fixedProjectId]
      : q.projectId === null
        ? [null]
        : strList(q.projectId).map((p) => (p === 'none' || p === 'null' || p === 'generic' ? null : p));
  if (pids.length) items = items.filter((t) => pids.includes(t.projectId));
  const status = oneOf(strList(q.status), TASK_STATUSES, 'status');
  if (status.length) items = items.filter((t) => status.includes(t.status));
  if (q.includeDone === false) items = items.filter((t) => t.status !== 'done');
  const tags = strList(q.tag).length ? await brain.resolveTagRefs(strList(q.tag)) : [];
  if (tags.length) {
    const all = q.tagMode === 'all';
    items = items.filter((t) =>
      all ? tags.every((x) => t.tagIds.includes(x)) : tags.some((x) => t.tagIds.includes(x)),
    );
  }
  if (typeof q.hasContent === 'boolean') items = items.filter((t) => t.hasContent === q.hasContent);
  const scheduled = typeof q.scheduled === 'boolean' ? q.scheduled : undefined;
  if (scheduled !== undefined || q.date || q.from || q.to || q.overdue) {
    const agenda = [...(await brain.agendaMap()).values()];
    const today = await brain.today(tzOf(str(q.tz)));
    const from = q.date ? dateParam(q.date) : q.from ? dateParam(q.from, 'from') : undefined;
    const to = q.date ? dateParam(q.date) : q.to ? dateParam(q.to, 'to') : undefined;
    const byTask = new Map();
    for (const a of agenda) byTask.set(a.taskId, [...(byTask.get(a.taskId) ?? []), a.date]);
    if (scheduled !== undefined) items = items.filter((t) => byTask.has(t.id) === scheduled);
    if (from || to)
      items = items.filter((t) => (byTask.get(t.id) ?? []).some((d) => (!from || d >= from) && (!to || d <= to)));
    if (q.overdue) items = items.filter((t) => t.status !== 'done' && (byTask.get(t.id) ?? []).some((d) => d < today));
  }
  const text = str(q.q);
  if (text) {
    const scored = items
      .map((t) => ({
        t,
        s: scoreMatch(text, [
          { text: t.title, weight: 3 },
          { text: t.excerpt, weight: 1 },
        ]),
      }))
      .filter((x) => x.s > 0);
    if (!hasExplicitSort(q)) scored.sort((a, b) => b.s - a.s);
    items = scored.map((x) => x.t);
  }
  return items;
}

/** Default order: for a single list, its manual order (= priority). */
const taskDefaultSort = (q, singleList) =>
  str(q.q)
    ? []
    : singleList
      ? [{ field: 'order', dir: 'asc' }]
      : [
          { field: 'projectId', dir: 'asc' },
          { field: 'order', dir: 'asc' },
        ];
async function filterAgenda(brain, q) {
  const today = await brain.today(tzOf(str(q.tz)));
  let from, to;
  if (q.date) from = to = dateParam(q.date);
  else {
    from = q.from ? dateParam(q.from, 'from') : today;
    const days = typeof q.days === 'number' ? Math.min(Math.max(0, q.days), 3660) : 30;
    to = q.to ? dateParam(q.to, 'to') : addDaysToKey(from, days);
  }
  if (from > to) throw badRequest('"from" must be on or before "to"');
  let items = await brain.listAgenda(from, to);
  const tasks = await brain.tasksMap();
  const status = oneOf(strList(q.status), TASK_STATUSES, 'status');
  if (status.length) items = items.filter((a) => status.includes(tasks.get(a.taskId)?.status));
  if (q.includeDone === false) items = items.filter((a) => tasks.get(a.taskId)?.status !== 'done');
  const pids = strList(q.projectId).map((p) => (p === 'none' || p === 'null' || p === 'generic' ? null : p));
  if (pids.length) items = items.filter((a) => pids.includes(tasks.get(a.taskId)?.projectId ?? null));
  return { from, to, today, items };
}
function groupByDay(items) {
  const days = new Map();
  for (const it of items) {
    const d = it.date;
    days.set(d, [...(days.get(d) ?? []), it]);
  }
  return [...days.entries()].map(([date, list]) => ({ date, items: list }));
}
async function dayView(brain, date, expand) {
  const items = await brain.listAgenda(date, date);
  const tasks = await brain.tasksMap();
  return {
    date,
    total: items.length,
    done: items.filter((a) => tasks.get(a.taskId)?.status === 'done').length,
    items: await brain.expandAgenda(items, expandOf(expand, ['task', 'project'])),
  };
}
const contentOf = (v) => parse(contentInputSchema, v);

/* ───────────── common permissions ───────────── */

const READ_ALL = ['projects:read', 'tasks:read', 'tags:read', 'agenda:read'];
const EXPAND_READS = ['projects:read', 'tasks:read', 'tags:read', 'agenda:read', 'content:read'];
const TAG_AUTO_CREATE = ['tags:read', 'tags:create'];

/* ───────────── the catalog ───────────── */

export const ACTIONS = [
  /* ── General ── */
  action({
    name: 'me',
    group: 'General',
    description: 'Info about the connected key: name, permissions, expiry and today\'s date.',
    params: z.object({ tz }),
    needs: [],
    mayNeed: ['settings:read'],
    run: async (p, { brain, keyInfo }) => ({
      ...keyInfo(),
      timezone: await brain.timezone(p.tz),
      today: await brain.today(p.tz),
    }),
  }),
  action({
    name: 'summary',
    group: 'General',
    description:
      'Daily summary: today\'s agenda, overdue items, the next 7 days, active projects with progress and recent changes. A good first call for an assistant.',
    params: z.object({ tz }),
    needs: READ_ALL,
    mayNeed: ['settings:read'],
    run: (p, { brain }) => brain.summary(tzOf(p.tz)),
  }),
  action({
    name: 'search',
    group: 'General',
    description:
      'Accent-insensitive text search across projects, tasks, tags and page content.',
    params: z.object({
      q: z.string().min(1).describe('Texto a buscar'),
      types: z
        .array(z.enum(['projects', 'tasks', 'tags', 'pages']))
        .optional()
        .describe('Types to include (all by default)'),
      limit: z.number().int().min(1).max(200).optional().describe('Maximum results (20)'),
    }),
    needs: [],
    mayNeed: ['projects:read', 'tasks:read', 'tags:read', 'content:read'],
    positional: 'q',
    example: { q: 'presupuesto', types: ['tasks', 'pages'] },
    run: async (p, { brain }) => {
      const r = await brain.search(p.q, p.types, p.limit ?? 20);
      return { data: r.results, meta: { query: r.query, total: r.total, count: r.results.length } };
    },
  }),
  action({
    name: 'query',
    group: 'General',
    description:
      'Flexible query over any collection: conditions on any field, sorting, pagination, projection and related data.',
    params: z.object({
      collection: z.enum(['projects', 'tasks', 'tags', 'agenda', 'content']),
      ...listParams,
      expand: strs
        .optional()
        .describe(
          'projects: tags,stats,tasks,content · tasks: project,tags,schedule,content · agenda: task,project,tags',
        ),
      format,
      from: dateKeySchema.optional().describe('Agenda only: from'),
      to: dateKeySchema.optional().describe('Agenda only: until'),
    }),
    needs: [],
    mayNeed: EXPAND_READS,
    example: {
      collection: 'tasks',
      where: [
        { field: 'status', op: 'in', value: ['todo', 'in_progress'] },
        { field: 'tagIds', op: 'has', value: 'TAG_ID' },
      ],
      sort: '-updatedAt',
      limit: 20,
      expand: 'project,tags,schedule',
    },
    run: async (p, { brain }) => {
      const q = p;
      const expand = expandOf(p.expand);
      const fmt = p.format ?? 'markdown';
      switch (p.collection) {
        case 'projects':
          return listResponse(await brain.listProjects(), q, {
            defaultSort: [{ field: 'order', dir: 'asc' }],
            expand: (page) => brain.expandProjects(page, expand, fmt),
          });
        case 'tasks':
          return listResponse(await brain.listTasks(), q, {
            defaultSort: [
              { field: 'projectId', dir: 'asc' },
              { field: 'order', dir: 'asc' },
            ],
            expand: (page) => brain.expandTasks(page, expand, fmt),
          });
        case 'tags':
          return listResponse(await brain.listTags(), q, { defaultSort: [{ field: 'order', dir: 'asc' }] });
        case 'agenda': {
          const items =
            p.from || p.to
              ? await brain.listAgenda(p.from ?? '0000-01-01', p.to ?? '9999-12-31')
              : [...(await brain.agendaMap()).values()];
          return listResponse(items, q, {
            defaultSort: [
              { field: 'date', dir: 'asc' },
              { field: 'order', dir: 'asc' },
            ],
            expand: (page) => brain.expandAgenda(page, expand),
          });
        }
        case 'content':
          return listResponse(await brain.listContent(), q, { defaultSort: [{ field: 'updatedAt', dir: 'desc' }] });
      }
    },
  }),
  action({
    name: 'batch',
    group: 'General',
    description:
      'Runs up to 100 actions in sequence; each checks its own permissions. Returns the result or error of each one.',
    params: z.object({
      operations: z
        .array(z.object({ id: z.string().optional(), action: z.string(), params: z.unknown().optional() }))
        .min(1)
        .max(100),
      stopOnError: z.boolean().default(false),
    }),
    needs: [],
    example: {
      operations: [
        { id: 'p', action: 'projects.create', params: { name: 'Trip', icon: '✈️' } },
        { action: 'agenda.today' },
      ],
    },
    run: async (p, { call }) => {
      const results = [];
      let failed = 0;
      for (const op of p.operations) {
        try {
          if (op.action === 'batch') throw badRequest('Nested batches are not allowed');
          results.push({ id: op.id, action: op.action, ok: true, data: await call(op.action, op.params) });
        } catch (e) {
          failed++;
          const err = e;
          results.push({ id: op.id, action: op.action, ok: false, error: err.toJSON?.() ?? { message: err.message } });
          if (p.stopOnError) break;
        }
      }
      return {
        data: results,
        meta: { total: p.operations.length, executed: results.length, succeeded: results.length - failed, failed },
      };
    },
  }),
  action({
    name: 'changes',
    group: 'General',
    description:
      'Records changed since a date (incremental sync) plus the current IDs to detect deletions.',
    params: z.object({ since: z.string().describe('ISO-8601 date') }),
    needs: READ_ALL,
    positional: 'since',
    run: (p, { brain }) => brain.changes(p.since),
  }),
  action({
    name: 'export',
    group: 'General',
    description: 'Exports all the account data (re-importable JSON).',
    params: z.object({}),
    needs: [...READ_ALL, 'content:read', 'settings:read'],
    run: (_p, { brain }) => brain.exportAll(),
  }),
  action({
    name: 'import',
    group: 'General',
    description: 'Imports a MemoraQ export. merge = create or update by ID; replace = delete everything first.',
    params: z.object({ data: z.record(z.unknown()), mode: z.enum(['merge', 'replace']).default('merge') }),
    needs: [
      'projects:create',
      'projects:update',
      'tasks:create',
      'tasks:update',
      'tags:create',
      'tags:update',
      'agenda:create',
      'agenda:update',
      'content:create',
      'content:update',
    ],
    mayNeed: [
      ...READ_ALL,
      'content:read',
      'projects:delete',
      'tasks:delete',
      'tags:delete',
      'agenda:delete',
      'content:delete',
      'settings:update',
    ],
    run: (p, { brain }) => brain.importData(p.data, p.mode),
  }),

  /* ── Settings ── */
  action({
    name: 'settings.get',
    group: 'Settings',
    description: 'Account settings: theme, week start, time zone and language.',
    params: z.object({}),
    needs: ['settings:read'],
    run: (_p, { brain }) => brain.getSettings(),
  }),
  action({
    name: 'settings.update',
    group: 'Settings',
    description: 'Changes account settings.',
    params: z
      .object({
        theme: z.enum(['system', 'light', 'dark']),
        weekStartsOn: z.union([z.literal(0), z.literal(1)]),
        timezone: z.string(),
        language: z.enum(LANGUAGES).nullable().describe('Interface language; null follows the browser'),
      })
      .partial(),
    needs: ['settings:read', 'settings:update'],
    example: { timezone: 'America/Mexico_City', language: 'es' },
    run: (p, { brain }) => brain.updateSettings(p),
  }),

  /* ── Projects ── */
  action({
    name: 'projects.list',
    group: 'Projects',
    description:
      'Lists projects with filters (status, priority, tags, text) and generic filters on any field.',
    params: z.object({ ...projectFilters, ...listParams }),
    needs: ['projects:read'],
    mayNeed: ['tags:read', 'tasks:read', 'content:read'],
    example: { status: 'active', minPriority: 'high', expand: 'stats' },
    run: async (p, { brain }) =>
      listResponse(await filterProjects(brain, p), p, {
        defaultSort: p.q ? [] : [{ field: 'order', dir: 'asc' }],
        expand: (page) => brain.expandProjects(page, expandOf(p.expand), p.format ?? 'markdown'),
      }),
  }),
  action({
    name: 'projects.get',
    group: 'Projects',
    description: 'Gets a project (with tags and progress by default).',
    params: z.object({
      id,
      expand: strs.optional().describe('tags, stats, tasks, content (default tags,stats)'),
      format,
    }),
    needs: ['projects:read'],
    mayNeed: ['tags:read', 'tasks:read', 'content:read'],
    positional: 'id',
    run: async (p, { brain }) => {
      const [project] = await brain.expandProjects(
        [await brain.getProject(p.id)],
        expandOf(p.expand, ['tags', 'stats']),
        p.format ?? 'markdown',
      );
      return project;
    },
  }),
  action({
    name: 'projects.create',
    group: 'Projects',
    description:
      'Creates a project, with an optional initial page in Markdown. Tags given by name are created if missing.',
    params: projectCreateSchema,
    needs: ['projects:read', 'projects:create'],
    mayNeed: [...TAG_AUTO_CREATE, 'content:create'],
    example: {
      name: 'Website launch',
      icon: '🚀',
      priority: 'urgent',
      tagNames: ['Work'],
      content: '# Goal\n\nShip before **March**.',
    },
    run: (p, { brain }) => brain.createProject(p),
  }),
  action({
    name: 'projects.update',
    group: 'Projects',
    description:
      'Updates a project: fields, tags (tagIds, addTagIds, removeTagIds, tagNames), position or page.',
    params: projectUpdateSchema.extend({ id }),
    needs: ['projects:read', 'projects:update'],
    mayNeed: [...TAG_AUTO_CREATE, 'content:create', 'content:update'],
    example: { id: 'PROJECT_ID', status: 'paused', addTagIds: ['TAG_ID'], position: 'top' },
    run: ({ id: pid, ...patch }, { brain }) => brain.updateProject(pid, patch),
  }),
  action({
    name: 'projects.delete',
    group: 'Projects',
    description: 'Deletes a project and its tasks (or keeps them as standalone tasks with keepTasks).',
    params: z.object({ id, keepTasks: z.boolean().default(false).describe('Keep the tasks as standalone tasks') }),
    needs: ['projects:read', 'projects:delete', 'tasks:read', 'content:delete'],
    mayNeed: ['tasks:delete', 'tasks:update', 'agenda:read', 'agenda:delete'],
    positional: 'id',
    run: (p, { brain }) => brain.deleteProject(p.id, { keepTasks: p.keepTasks }),
  }),
  action({
    name: 'projects.duplicate',
    group: 'Projects',
    description: 'Duplicates a project with its page and, optionally, its tasks.',
    params: z.object({ id, name: z.string().trim().min(1).max(200).optional(), withTasks: z.boolean().default(true) }),
    needs: ['projects:read', 'projects:create', 'content:read', 'content:create'],
    mayNeed: ['tasks:read', 'tasks:create'],
    positional: 'id',
    run: (p, { brain }) => brain.duplicateProject(p.id, p),
  }),
  action({
    name: 'projects.getPage',
    group: 'Projects',
    description: 'The project page as Markdown, JSON (editor document) or plain text.',
    params: z.object({ id, format: formatAll }),
    needs: ['projects:read', 'content:read'],
    positional: 'id',
    run: (p, { brain }) => brain.getContent('project', p.id, p.format ?? 'markdown'),
  }),
  action({
    name: 'projects.setPage',
    group: 'Projects',
    description:
      'Replaces the project page. Accepts Markdown, { format: "text", value } or an editor document.',
    params: z.object({ id, content: contentInputSchema }),
    needs: ['projects:read', 'projects:update', 'content:create', 'content:update'],
    example: { id: 'PROJECT_ID', content: '## Notes\n\n- [ ] Review the budget\n- [x] Call the supplier' },
    run: (p, { brain }) => brain.setContent('project', p.id, contentOf(p.content)),
  }),
  action({
    name: 'projects.appendPage',
    group: 'Projects',
    description: 'Adds content to the end (or start) of the project page.',
    params: z.object({ id, content: contentInputSchema, mode: z.enum(['append', 'prepend']).default('append') }),
    needs: ['projects:read', 'projects:update', 'content:read', 'content:create', 'content:update'],
    run: (p, { brain }) => brain.setContent('project', p.id, contentOf(p.content), p.mode),
  }),
  action({
    name: 'projects.tasks',
    group: 'Projects',
    description: 'A project\'s TO-DO list in priority order (the first one is the most important).',
    params: z.object({ id, ...taskFilters, ...listParams }),
    needs: ['projects:read', 'tasks:read'],
    mayNeed: ['tags:read', 'agenda:read', 'content:read'],
    positional: 'id',
    run: async (p, { brain }) => {
      await brain.getProject(p.id);
      return listResponse(await filterTasks(brain, p, p.id), p, {
        defaultSort: taskDefaultSort(p, true),
        expand: (page) => brain.expandTasks(page, expandOf(p.expand), p.format ?? 'markdown'),
      });
    },
  }),
  action({
    name: 'projects.reorderTasks',
    group: 'Projects',
    description: 'Reorders the project TO-DO: ids in the desired order (the rest goes after them).',
    params: z.object({ id, ids: z.array(idSchema).min(1).max(2000) }),
    needs: ['projects:read', 'tasks:read', 'tasks:update'],
    run: (p, { brain }) => brain.reorderTasks(p.id, p.ids).then((data) => ({ data })),
  }),

  /* ── Tasks ── */
  action({
    name: 'tasks.list',
    group: 'Tasks',
    description: 'Lists tasks with filters for project, status, tags, agenda and text.',
    params: z.object({
      projectId: z
        .union([z.string(), z.array(z.string()), z.null()])
        .optional()
        .describe('Project IDs; null or "none" for standalone tasks'),
      ...taskFilters,
      ...listParams,
    }),
    needs: ['tasks:read'],
    mayNeed: ['projects:read', 'tags:read', 'agenda:read', 'content:read', 'settings:read'],
    example: { status: ['todo', 'in_progress'], tag: 'Work', expand: 'project,schedule' },
    run: async (p, { brain }) =>
      listResponse(await filterTasks(brain, p), p, {
        defaultSort: taskDefaultSort(p, p.projectId === null || strList(p.projectId).length === 1),
        expand: (page) => brain.expandTasks(page, expandOf(p.expand), p.format ?? 'markdown'),
      }),
  }),
  action({
    name: 'tasks.get',
    group: 'Tasks',
    description: 'Gets a task (with project, tags and scheduled days by default).',
    params: z.object({
      id,
      expand: strs.optional().describe('project, tags, schedule, content (default project,tags,schedule)'),
      format,
    }),
    needs: ['tasks:read'],
    mayNeed: ['projects:read', 'tags:read', 'agenda:read', 'content:read'],
    positional: 'id',
    run: async (p, { brain }) => {
      const [t] = await brain.expandTasks(
        [await brain.getTask(p.id)],
        expandOf(p.expand, ['project', 'tags', 'schedule']),
        p.format ?? 'markdown',
      );
      return t;
    },
  }),
  action({
    name: 'tasks.create',
    group: 'Tasks',
    description: 'Creates a project task (projectId) or a standalone one, with optional description and schedule.',
    params: taskCreateSchema,
    needs: ['tasks:read', 'tasks:create'],
    mayNeed: ['projects:read', ...TAG_AUTO_CREATE, 'content:create', 'agenda:read', 'agenda:create'],
    example: {
      title: 'Call the dentist',
      description: 'Book a **cleaning** appointment.',
      tagNames: ['Personal'],
      schedule: { date: '2026-12-03', time: '10:00' },
    },
    run: (p, { brain }) => brain.createTask(p),
  }),
  action({
    name: 'tasks.createMany',
    group: 'Tasks',
    description: 'Creates up to 200 tasks at once (optionally all in the same project).',
    params: z.object({ tasks: z.array(taskCreateSchema).min(1).max(200), projectId: idSchema.nullish() }),
    needs: ['tasks:read', 'tasks:create'],
    mayNeed: ['projects:read', ...TAG_AUTO_CREATE, 'content:create', 'agenda:read', 'agenda:create'],
    example: { projectId: 'PROJECT_ID', tasks: [{ title: 'One' }, { title: 'Two', position: 'top' }] },
    run: async (p, { brain }) => ({
      data: await brain.createTasks(p.tasks, p.projectId !== undefined ? { projectId: p.projectId } : {}),
    }),
  }),
  action({
    name: 'tasks.update',
    group: 'Tasks',
    description: 'Updates a task: title, status, description, project, tags or position.',
    params: taskUpdateSchema.extend({ id }),
    needs: ['tasks:read', 'tasks:update'],
    mayNeed: ['projects:read', ...TAG_AUTO_CREATE, 'content:create', 'content:update'],
    example: { id: 'TASK_ID', status: 'in_progress', position: 'top' },
    run: ({ id: tid, ...patch }, { brain }) => brain.updateTask(tid, patch),
  }),
  action({
    name: 'tasks.updateMany',
    group: 'Tasks',
    description: 'Applies the same change to several tasks.',
    params: z.object({ ids: z.array(idSchema).min(1).max(500), patch: taskUpdateSchema }),
    needs: ['tasks:read', 'tasks:update'],
    mayNeed: ['projects:read', ...TAG_AUTO_CREATE],
    example: { ids: ['A', 'B'], patch: { status: 'done' } },
    run: async (p, { brain }) => {
      const out = [];
      for (const tid of p.ids) out.push(await brain.updateTask(tid, p.patch));
      return { data: out };
    },
  }),
  action({
    name: 'tasks.delete',
    group: 'Tasks',
    description: 'Deletes a task, its description and its agenda entries.',
    params: z.object({ id }),
    needs: ['tasks:read', 'tasks:delete', 'agenda:read'],
    mayNeed: ['agenda:delete', 'content:delete'],
    positional: 'id',
    run: (p, { brain }) => brain.deleteTask(p.id),
  }),
  action({
    name: 'tasks.deleteMany',
    group: 'Tasks',
    description: 'Deletes several tasks (and their agenda entries).',
    params: z.object({ ids: z.array(idSchema).min(1).max(500) }),
    needs: ['tasks:read', 'tasks:delete', 'agenda:read'],
    mayNeed: ['agenda:delete', 'content:delete'],
    run: async (p, { brain }) => {
      const out = [];
      for (const tid of p.ids) out.push(await brain.deleteTask(tid));
      return { data: out };
    },
  }),
  action({
    name: 'tasks.complete',
    group: 'Tasks',
    description: 'Marks the task as done.',
    params: z.object({ id }),
    needs: ['tasks:read', 'tasks:update'],
    positional: 'id',
    run: (p, { brain }) => brain.setTaskStatus(p.id, 'done'),
  }),
  action({
    name: 'tasks.start',
    group: 'Tasks',
    description: 'Marks the task as in progress.',
    params: z.object({ id }),
    needs: ['tasks:read', 'tasks:update'],
    positional: 'id',
    run: (p, { brain }) => brain.setTaskStatus(p.id, 'in_progress'),
  }),
  action({
    name: 'tasks.reopen',
    group: 'Tasks',
    description: 'Reopens the task (to do).',
    params: z.object({ id }),
    needs: ['tasks:read', 'tasks:update'],
    positional: 'id',
    run: (p, { brain }) => brain.setTaskStatus(p.id, 'todo'),
  }),
  action({
    name: 'tasks.move',
    group: 'Tasks',
    description: 'Moves the task to another project (null = standalone) and/or position (index 0 = top priority).',
    params: z.object({
      id,
      projectId: idSchema.nullable().optional(),
      index: z.number().int().min(0).optional(),
      position: positionSchema.optional(),
    }),
    needs: ['tasks:read', 'tasks:update'],
    mayNeed: ['projects:read'],
    example: { id: 'TASK_ID', projectId: 'PROJECT_ID', position: 'top' },
    run: async (p, { brain }) => {
      if (p.projectId === undefined && p.index === undefined && p.position === undefined)
        throw badRequest('Provide projectId, index or position');
      if (p.projectId !== undefined || p.position !== undefined) {
        await brain.updateTask(p.id, {
          ...(p.projectId !== undefined ? { projectId: p.projectId } : {}),
          ...(p.position !== undefined ? { position: p.position } : {}),
        });
      }
      if (p.index !== undefined) return brain.moveTaskToIndex(p.id, p.index);
      return brain.getTask(p.id);
    },
  }),
  action({
    name: 'tasks.reorder',
    group: 'Tasks',
    description: 'Reorders a task list (projectId null = standalone tasks): ids in the desired order.',
    params: z.object({ projectId: idSchema.nullable().default(null), ids: z.array(idSchema).min(1).max(2000) }),
    needs: ['tasks:read', 'tasks:update'],
    mayNeed: ['projects:read'],
    run: async (p, { brain }) => ({ data: await brain.reorderTasks(p.projectId, p.ids) }),
  }),
  action({
    name: 'tasks.getDescription',
    group: 'Tasks',
    description: 'The task description (mini page) as Markdown, JSON or text.',
    params: z.object({ id, format: formatAll }),
    needs: ['tasks:read', 'content:read'],
    positional: 'id',
    run: (p, { brain }) => brain.getContent('task', p.id, p.format ?? 'markdown'),
  }),
  action({
    name: 'tasks.setDescription',
    group: 'Tasks',
    description: 'Replaces the task description.',
    params: z.object({ id, content: contentInputSchema }),
    needs: ['tasks:read', 'tasks:update', 'content:create', 'content:update'],
    run: (p, { brain }) => brain.setContent('task', p.id, contentOf(p.content)),
  }),
  action({
    name: 'tasks.appendDescription',
    group: 'Tasks',
    description: 'Adds content to the end (or start) of the task description.',
    params: z.object({ id, content: contentInputSchema, mode: z.enum(['append', 'prepend']).default('append') }),
    needs: ['tasks:read', 'tasks:update', 'content:read', 'content:create', 'content:update'],
    run: (p, { brain }) => brain.setContent('task', p.id, contentOf(p.content), p.mode),
  }),
  action({
    name: 'tasks.schedule',
    group: 'Tasks',
    description: 'Schedules the task on one or more days, with an optional time (idempotent per day).',
    params: z.object({
      id,
      date: dateKeySchema.optional(),
      dates: z.array(dateKeySchema).min(1).max(366).optional(),
      time: timeSchema.nullish(),
      endTime: timeSchema.nullish(),
      position: positionSchema.optional(),
    }),
    needs: ['tasks:read', 'agenda:read', 'agenda:create'],
    mayNeed: ['agenda:update'],
    example: { id: 'TASK_ID', date: '2026-12-04', time: '09:30', endTime: '10:00' },
    run: async (p, { brain }) => {
      const dates = p.dates ?? (p.date ? [p.date] : []);
      if (!dates.length) throw badRequest('Provide "date" or "dates"');
      const out = [];
      for (const date of dates)
        out.push(await brain.scheduleTask(p.id, { date, time: p.time, endTime: p.endTime, position: p.position }));
      return p.dates ? { data: out } : out[0];
    },
  }),
  action({
    name: 'tasks.unschedule',
    group: 'Tasks',
    description: 'Removes the task from a day of the agenda (the task is kept).',
    params: z.object({ id, date: dateKeySchema }),
    needs: ['agenda:read', 'agenda:delete'],
    run: (p, { brain }) => brain.unscheduleTask(p.id, p.date),
  }),
  action({
    name: 'tasks.schedules',
    group: 'Tasks',
    description: 'Agenda days on which the task appears.',
    params: z.object({ id }),
    needs: ['tasks:read', 'agenda:read'],
    positional: 'id',
    run: async (p, { brain }) => ({ data: await brain.taskSchedule(p.id) }),
  }),

  /* ── Tags ── */
  action({
    name: 'tags.list',
    group: 'Tags',
    description:
      'Lists the tags (shared by projects and tasks). expand: "usage" adds how many records use each one.',
    params: z.object({ expand: strs.optional().describe('usage'), ...listParams }),
    needs: ['tags:read'],
    mayNeed: ['projects:read', 'tasks:read'],
    run: async (p, { brain }) => {
      const expand = expandOf(p.expand);
      return listResponse(await brain.listTags(), p, {
        defaultSort: [{ field: 'order', dir: 'asc' }],
        expand: async (page) => {
          if (!expand.has('usage')) return page;
          const [projects, tasks] = await Promise.all([brain.listProjects(), brain.listTasks()]);
          return page.map((t) => ({
            ...t,
            usage: {
              projects: projects.filter((x) => x.tagIds.includes(t.id)).length,
              tasks: tasks.filter((x) => x.tagIds.includes(t.id)).length,
            },
          }));
        },
      });
    },
  }),
  action({
    name: 'tags.get',
    group: 'Tags',
    description: 'Gets a tag.',
    params: z.object({ id }),
    needs: ['tags:read'],
    positional: 'id',
    run: (p, { brain }) => brain.getTag(p.id),
  }),
  action({
    name: 'tags.create',
    group: 'Tags',
    description: 'Creates a tag (names must be unique).',
    params: tagCreateSchema,
    needs: ['tags:read', 'tags:create'],
    example: { name: 'Urgent', color: 'red' },
    run: (p, { brain }) => brain.createTag(p),
  }),
  action({
    name: 'tags.update',
    group: 'Tags',
    description: 'Renames, recolors or moves a tag.',
    params: tagUpdateSchema.extend({ id }),
    needs: ['tags:read', 'tags:update'],
    run: ({ id: tid, ...patch }, { brain }) => brain.updateTag(tid, patch),
  }),
  action({
    name: 'tags.delete',
    group: 'Tags',
    description: 'Deletes a tag and removes it from every project and task.',
    params: z.object({ id }),
    needs: ['tags:read', 'tags:delete', 'projects:read', 'tasks:read'],
    mayNeed: ['projects:update', 'tasks:update'],
    positional: 'id',
    run: (p, { brain }) => brain.deleteTag(p.id),
  }),
  action({
    name: 'tags.usage',
    group: 'Tags',
    description: 'Projects and tasks that use the tag.',
    params: z.object({ id }),
    needs: ['tags:read', 'projects:read', 'tasks:read'],
    positional: 'id',
    run: (p, { brain }) => brain.tagUsage(p.id),
  }),
  action({
    name: 'tags.merge',
    group: 'Tags',
    description: 'Merges one tag into another: retags everything and deletes the original.',
    params: z.object({ id, into: idSchema.describe('Tag that is kept') }),
    needs: ['tags:read', 'tags:delete', 'projects:read', 'tasks:read'],
    mayNeed: ['projects:update', 'tasks:update'],
    run: (p, { brain }) => brain.mergeTag(p.id, p.into),
  }),
  action({
    name: 'tags.reorder',
    group: 'Tags',
    description: 'Reorders the tags: ids in the desired order.',
    params: z.object({ ids: z.array(idSchema).min(1).max(2000) }),
    needs: ['tags:read', 'tags:update'],
    run: async (p, { brain }) => ({ data: await brain.reorderTags(p.ids) }),
  }),

  /* ── Agenda ── */
  action({
    name: 'agenda.list',
    group: 'Agenda',
    description: 'Agenda items in a range (by default today to 30 days ahead), with their tasks.',
    params: z.object({
      date: dateKeySchema.optional().describe('A single day'),
      from: dateKeySchema.optional().describe('From (today by default)'),
      to: dateKeySchema.optional().describe('Until'),
      days: z.number().int().min(0).max(3660).optional().describe('Days after "from" when there is no "to" (30)'),
      status: strs.optional().describe('Task status: todo, in_progress, done'),
      includeDone: z.boolean().optional(),
      projectId: strs.optional().describe('Project IDs; "none" for standalone tasks'),
      groupBy: z.enum(['date']).optional().describe('Group by day'),
      expand: agendaExpand,
      tz,
      ...listParams,
    }),
    needs: ['agenda:read', 'tasks:read'],
    mayNeed: ['projects:read', 'tags:read', 'settings:read'],
    example: { from: '2026-12-01', to: '2026-12-31', groupBy: 'date' },
    run: async (p, { brain }) => {
      const { from, to, items } = await filterAgenda(brain, p);
      const expand = expandOf(p.expand, ['task', 'project']);
      if (p.groupBy === 'date')
        return { data: groupByDay(await brain.expandAgenda(items, expand)), meta: { from, to, total: items.length } };
      const r = await listResponse(items, p, {
        defaultSort: [
          { field: 'date', dir: 'asc' },
          { field: 'order', dir: 'asc' },
        ],
        expand: (page) => brain.expandAgenda(page, expand),
      });
      return { data: r.data, meta: { ...r.meta, from, to } };
    },
  }),
  action({
    name: 'agenda.today',
    group: 'Agenda',
    description: 'Today\'s agenda with its tasks.',
    params: z.object({ tz, expand: agendaExpand }),
    needs: ['agenda:read', 'tasks:read'],
    mayNeed: ['projects:read', 'tags:read', 'settings:read'],
    run: async (p, { brain }) => dayView(brain, await brain.today(tzOf(p.tz)), p.expand),
  }),
  action({
    name: 'agenda.day',
    group: 'Agenda',
    description: 'One specific day of the agenda.',
    params: z.object({ date: dateKeySchema, expand: agendaExpand }),
    needs: ['agenda:read', 'tasks:read'],
    mayNeed: ['projects:read', 'tags:read'],
    positional: 'date',
    run: (p, { brain }) => dayView(brain, p.date, p.expand),
  }),
  action({
    name: 'agenda.upcoming',
    group: 'Agenda',
    description: 'The next days, grouped (7 by default, including today).',
    params: z.object({
      days: z.number().int().min(1).max(366).optional(),
      includeDone: z.boolean().optional(),
      tz,
      expand: agendaExpand,
    }),
    needs: ['agenda:read', 'tasks:read'],
    mayNeed: ['projects:read', 'tags:read', 'settings:read'],
    run: async (p, { brain }) => {
      const today = await brain.today(tzOf(p.tz));
      const to = addDaysToKey(today, Math.max(0, (p.days ?? 7) - 1));
      const { items } = await filterAgenda(brain, { includeDone: p.includeDone, tz: p.tz, from: today, to });
      return {
        data: groupByDay(await brain.expandAgenda(items, expandOf(p.expand, ['task', 'project']))),
        meta: { from: today, to, total: items.length },
      };
    },
  }),
  action({
    name: 'agenda.overdue',
    group: 'Agenda',
    description: 'Tasks scheduled on past days that are still not done.',
    params: z.object({
      days: z.number().int().min(1).max(3660).optional().describe('Days to look back (365)'),
      tz,
      expand: agendaExpand,
    }),
    needs: ['agenda:read', 'tasks:read'],
    mayNeed: ['projects:read', 'tags:read', 'settings:read'],
    run: async (p, { brain }) => {
      const today = await brain.today(tzOf(p.tz));
      const items = await brain.listAgenda(addDaysToKey(today, -(p.days ?? 365)), addDaysToKey(today, -1));
      const tasks = await brain.tasksMap();
      const pending = items.filter((a) => tasks.get(a.taskId) && tasks.get(a.taskId).status !== 'done');
      return {
        data: await brain.expandAgenda(pending, expandOf(p.expand, ['task', 'project'])),
        meta: { today, total: pending.length },
      };
    },
  }),
  action({
    name: 'agenda.add',
    group: 'Agenda',
    description: 'Adds an existing task (taskId) or a new standalone task (task) to a day, with an optional time.',
    params: agendaCreateSchema,
    needs: ['tasks:read', 'agenda:read', 'agenda:create'],
    mayNeed: ['tasks:create', 'agenda:update', ...TAG_AUTO_CREATE, 'content:create', 'projects:read'],
    example: { date: '2026-12-03', time: '18:00', task: { title: 'Buy a present', tagNames: ['Personal'] } },
    run: async (p, { brain }) => {
      const item = await brain.createAgendaItem(p);
      const [expanded] = await brain.expandAgenda([item], new Set(['task', 'project']));
      return expanded;
    },
  }),
  action({
    name: 'agenda.get',
    group: 'Agenda',
    description: 'Gets an agenda item (its ID is "{date}_{taskId}").',
    params: z.object({ id, expand: agendaExpand }),
    needs: ['agenda:read'],
    mayNeed: ['tasks:read', 'projects:read', 'tags:read'],
    positional: 'id',
    run: async (p, { brain }) => {
      const [a] = await brain.expandAgenda([await brain.getAgendaItem(p.id)], expandOf(p.expand, ['task', 'project']));
      return a;
    },
  }),
  action({
    name: 'agenda.update',
    group: 'Agenda',
    description: 'Changes the time, position or day of an item (moving it to another day changes its ID).',
    params: agendaUpdateSchema.extend({ id }),
    needs: ['agenda:read', 'agenda:update'],
    mayNeed: ['agenda:create', 'agenda:delete'],
    example: { id: '2026-12-03_TASK_ID', date: '2026-12-05', time: '12:00' },
    run: ({ id: aid, ...patch }, { brain }) => brain.updateAgendaItem(aid, patch),
  }),
  action({
    name: 'agenda.remove',
    group: 'Agenda',
    description: 'Removes an item from the agenda (the task is kept).',
    params: z.object({ id }),
    needs: ['agenda:read', 'agenda:delete'],
    positional: 'id',
    run: (p, { brain }) => brain.deleteAgendaItem(p.id),
  }),
  action({
    name: 'agenda.reorderDay',
    group: 'Agenda',
    description: 'Reorders the items of a day (item or task IDs).',
    params: z.object({ date: dateKeySchema, ids: z.array(idSchema).min(1).max(500) }),
    needs: ['agenda:read', 'agenda:update'],
    run: async (p, { brain }) => ({ data: await brain.reorderDay(p.date, p.ids) }),
  }),
];
export const ACTIONS_BY_NAME = new Map(ACTIONS.map((a) => [a.name, a]));

/** Names are also accepted with an underscore (`tasks_create`) for AI tools. */
export function findAction(name) {
  return (
    ACTIONS_BY_NAME.get(name) ??
    ACTIONS_BY_NAME.get(name.replace(/_/g, '.')) ??
    ACTIONS_BY_NAME.get(name.replace('_', '.'))
  );
}
