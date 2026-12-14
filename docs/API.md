# MemoraQ API

The MemoraQ API is a set of **modular functions** that run wherever you call them: in a web page, a browser extension or inside your AI assistant. **There are no servers of our own**: the functions talk straight to Firebase, and the Firestore security rules check the key on every read and write.

- **One key = one account.** A key can only see and change the data of the account that created it.
- **Permissions per resource and action.** For projects, tasks, pages, agenda, tags and settings you choose *read*, *create*, *edit* and *delete*.
- **Full control.** In **Settings → API** you can disable, re-enable, change permissions, set an expiry date or delete a key. Changes apply instantly, including to open connections.

## Contents

- [Getting started](#getting-started)
- [How it works](#how-it-works)
- [Calling functions](#calling-functions)
- [Lists, filters and pagination](#lists-filters-and-pagination)
- [Page content](#page-content)
- [Errors](#errors)
- [AI assistants](#ai-assistants)
- [Function reference](#function-reference)
- [Data model](#data-model)
- [Limits](#limits)

## Getting started

1. In MemoraQ, open **Settings → API → New API key**, give it a name, choose its permissions and copy the key (`mq_…`).
2. Import the module and connect:

```js
import MemoraQ from 'https://memoraqteam.github.io/MemoraQ/scripts/api/memoraq.js';

const mq = await MemoraQ.connect('mq_…');

const today = await mq.agenda.today();
const project = await mq.projects.create({ name: 'Moving house', icon: '📦', priority: 'urgent' });
await mq.tasks.create({ title: 'Ask for quotes', projectId: project.id, schedule: '2026-12-10' });
```

The module is plain JavaScript (ES modules), served next to the app, and it's built for the browser. It has no dependencies to install: it loads Firebase from `libs/` in the same site.

> Treat the key as a secret: whoever has it can use your account with the permissions you gave it. Don't put it in the code of a public website. If you must, use a read-only key and disable it when you're not using it.

## How it works

```
 your code ──► memoraq.js (API) ──HTTPS──► Firebase Auth (anonymous session)
                     │                   └► Firestore ── security rules
                     │                                     ├ does the key exist and is it active?
                     └ checks parameters and permissions   ├ has it expired?
                       before sending anything             ├ does it belong to the owner of this data?
                                                           └ does it allow this action on this resource?
```

1. `connect(key)` opens an anonymous Firebase Authentication session and links it to the key (`apiSessions/{session}`). The rules only accept the link if the key exists and is active.
2. Every read or write goes through the Firestore rules, which check the key **at that moment**. Disabling the key, changing its permissions or deleting it takes effect immediately.
3. The module also checks permissions before calling. That way a permission error says exactly what's missing, and no requests are wasted.

In the browser the session is remembered (IndexedDB), so reloading the page doesn't create a new one. `mq.disconnect()` closes it.

## Calling functions

Each function is named `group.action`. These calls are equivalent:

```js
await mq.tasks.get('TASK_ID');                                     // ID as the first argument
await mq.tasks.update('TASK_ID', { status: 'done' });              // ID + changes
await mq.tasks.update({ id: 'TASK_ID', status: 'done' });          // everything in one object
await mq.call('tasks.update', { id: 'TASK_ID', status: 'done' });  // dynamic call by name
```

The general functions sit directly on the client: `mq.me()`, `mq.summary()`, `mq.search('text')`, `mq.query({...})`, `mq.changes(since)`, `mq.export()` and `mq.import({...})`.

Client helpers:

| Method | What it does |
|---|---|
| `mq.key` | Key details: name, permissions, state, expiry and last use |
| `mq.can('tasks:create')` | Does the key have that permission? |
| `mq.canRun('projects.delete')` | Can the key run that function? |
| `mq.actions()` | Every function with its description, permissions and parameters (JSON Schema) |
| `mq.batch([{ action, params }], { stopOnError })` | Up to 100 functions in sequence, each with its result or error |
| `mq.tools({ format })` / `mq.runTool(name, input)` | Tools for AI assistants (see below) |
| `mq.refresh()` | Reads the key again (permissions and state) |
| `mq.disconnect()` | Closes the connection |
| `MemoraQ.describe()` | The function catalog, no key needed |

Options of `connect(key, options)`:

| Option | Default | Purpose |
|---|---|---|
| `persistSession` | `true` in browsers | Remember the session between page loads |
| `firebaseConfig` | MemoraQ's project | Use another Firebase project |

## Lists, filters and pagination

Every `*.list` function, `projects.tasks` and `query` return `{ data, meta }`:

```js
const r = await mq.tasks.list({
  status: ['todo', 'in_progress'],   // filters specific to each function
  tag: 'Work',                       // tags by ID or by name
  filter: { title: { contains: 'report' }, order: { lt: 5000 } }, // any field
  sort: '-updatedAt,title',          // "-" = descending
  fields: 'title,status,projectId',  // projection
  expand: 'project,schedule',        // related data
  limit: 20,
});
r.meta; // { total, count, limit, offset, hasMore, nextCursor }
await mq.tasks.list({ limit: 20, cursor: r.meta.nextCursor }); // next page
```

**`filter` operators:** `eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `in`, `nin`, `contains`, `startsWith`, `endsWith`, `exists`, `has`, `hasAny`, `hasAll` and `empty`. A plain value means `eq` and an array means `in`. Text is compared ignoring case and accents. You can also use `where: [{ field, op, value }]`.

**`query`** reads any collection (`projects`, `tasks`, `tags`, `agenda`, `content`) with the same options:

```js
await mq.query({
  collection: 'tasks',
  where: [{ field: 'tagIds', op: 'has', value: 'TAG_ID' }],
  expand: 'project,tags',
  sort: '-updatedAt',
});
```

**Task priority** is the task's position in its list (`order`), like a queue. To change it, use `position` (`'top'`, `'bottom'`, an index, `{ before: id }` or `{ after: id }`), `tasks.move` with `index`, or `projects.reorderTasks` with the IDs in the order you want.

## Page content

A project's page and a task's description accept:

- **Markdown** (text): `'# Title\n\n- [ ] to do\n- [x] done'`. Supports headings, bold, italic, strikethrough, `==highlight==`, lists, checklists, tables, dividers, links and images.
- `{ format: 'text', value: '…' }` for plain text.
- An editor document (JSON with `type: 'doc'`).

To read, pass `format`: `markdown` (default), `text`, `json` or `all`.

```js
await mq.projects.setPage({ id, content: '## Notes\n\nMeeting on **Monday**.' });
await mq.projects.appendPage({ id, content: '- [ ] Book the room' });
const { content } = await mq.projects.getPage(id, { format: 'text' });
```

## Errors

Every function throws `MemoraQError` with `status`, `code`, `message` and `details`:

| status | code | When |
|---|---|---|
| 400 | `validation_error` / `bad_request` | Invalid parameters (`details` says which field) |
| 401 | `unauthorized` | On connect: malformed, unknown, disabled or expired key |
| 403 | `forbidden` | A permission is missing (`details.missing`), or the key was disabled or expired |
| 404 | `not_found` / `unknown_action` | The record or the function doesn't exist |
| 409 | `conflict` | Duplicate tag name or custom ID already in use |
| 429 / 503 | `rate_limited` / `unavailable` | Firebase quota exhausted, or no connection |

```js
try {
  await mq.projects.delete(id);
} catch (e) {
  if (e.status === 403) console.log('Missing:', e.details.missing);
}
```

## AI assistants

`mq.tools()` returns the functions the key can use as tool definitions with their JSON Schema. Formats: `anthropic` (default), `openai` and `mcp`. `mq.runTool(name, input)` runs the one the model picked and always returns `{ ok, data }` or `{ ok: false, error }`, ready to hand back to the model.

```js
import Anthropic from 'https://esm.sh/@anthropic-ai/sdk';
import MemoraQ from 'https://memoraqteam.github.io/MemoraQ/scripts/api/memoraq.js';

const mq = await MemoraQ.connect(MEMORAQ_KEY);
const claude = new Anthropic({ apiKey: ANTHROPIC_KEY, dangerouslyAllowBrowser: true });
const tools = mq.tools();
const messages = [{ role: 'user', content: "What's on today? Add “call Ana” for tomorrow at 10." }];

for (;;) {
  const res = await claude.messages.create({ model: 'claude-sonnet-5-5', max_tokens: 2048, tools, messages });
  messages.push({ role: 'assistant', content: res.content });
  const calls = res.content.filter((b) => b.type === 'tool_use');
  if (!calls.length) break;
  const results = [];
  for (const c of calls) {
    results.push({ type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(await mq.runTool(c.name, c.input)) });
  }
  messages.push({ role: 'user', content: results });
}
```

Keep both keys out of public pages: this pattern fits a personal tool, an extension or a page only you open.

Tip: start with `summary` so the assistant has context (today's agenda, overdue tasks and active projects).

## Function reference

The permissions column shows the essential ones. Some functions may need more depending on the data. For example, creating tags by name needs *create tags*, and deleting a project with scheduled tasks needs *delete agenda*. The full parameters of each function, with types and descriptions, are in `mq.actions()` and `MemoraQ.describe()`.

#### General

| Function | What it does | Permissions |
|---|---|---|
| `me` | Info about the connected key: name, permissions, expiry and today's date. | — |
| `summary` | Daily summary: today's agenda, overdue tasks, the next 7 days, active projects with progress and recent changes. Ideal as an assistant's first call. | read projects, tasks, tags and agenda |
| `search` | Text search (ignoring accents) in projects, tasks, tags and page content. | read what's searched |
| `query` | Flexible query over any collection: conditions on any field, sorting, pagination, projection and related data. | read the collection |
| `batch` | Runs up to 100 functions in sequence; each checks its own permissions. Returns each result or error. | those of each function |
| `changes` | Records changed since a date (incremental sync) and the current IDs to detect deletions. | read projects, tasks, tags and agenda |
| `export` | Exports all the account's data (re-importable JSON). | read everything |
| `import` | Imports a MemoraQ export. `merge` creates or updates by ID; `replace` deletes everything first. | create and edit everything (and delete with `replace`) |

#### Settings

| Function | What it does | Permissions |
|---|---|---|
| `settings.get` | Account settings: theme, week start, time zone and language. | read settings |
| `settings.update` | Changes account settings. `language` is `'en'`, `'es'` or `null` (follow the browser). | read and edit settings |

#### Projects

| Function | What it does | Permissions |
|---|---|---|
| `projects.list` | Lists projects with filters (status, priority, tags, text) and generic filters on any field. | read projects |
| `projects.get` | Gets a project (with tags and progress by default). | read projects |
| `projects.create` | Creates a project, with an optional first page in Markdown. Tags given by name that don't exist are created. | read and create projects |
| `projects.update` | Updates a project: fields, tags (`tagIds`, `addTagIds`, `removeTagIds`, `tagNames`), position or page. | read and edit projects |
| `projects.delete` | Deletes a project and its tasks (or keeps them as generic tasks with `keepTasks`). | read and delete projects, read tasks, delete pages |
| `projects.duplicate` | Duplicates a project with its page and, optionally, its tasks. | read and create projects, read and create pages |
| `projects.getPage` | The project's page as Markdown, JSON (editor document) or plain text. | read projects and pages |
| `projects.setPage` | Replaces the project's page. | read and edit projects, create and edit pages |
| `projects.appendPage` | Adds content to the end (or start) of the project's page. | read and edit projects, read, create and edit pages |
| `projects.tasks` | A project's TO-DO list in priority order (the first one is the most important). | read projects and tasks |
| `projects.reorderTasks` | Reorders the project's TO-DO: `ids` in the order you want (the rest go after). | read projects, read and edit tasks |

#### Tasks

| Function | What it does | Permissions |
|---|---|---|
| `tasks.list` | Lists tasks with filters for project, status, tags, agenda and text. | read tasks |
| `tasks.get` | Gets a task (with project, tags and scheduled days by default). | read tasks |
| `tasks.create` | Creates a project task (`projectId`) or a generic one, with optional description and schedule. | read and create tasks |
| `tasks.createMany` | Creates up to 200 tasks at once (optionally all in the same project). | read and create tasks |
| `tasks.update` | Updates a task: title, status, description, project, tags or position. | read and edit tasks |
| `tasks.updateMany` | Applies the same change to several tasks. | read and edit tasks |
| `tasks.delete` | Deletes a task, its description and its agenda entries. | read and delete tasks, read agenda |
| `tasks.deleteMany` | Deletes several tasks (and their agenda entries). | read and delete tasks, read agenda |
| `tasks.complete` | Marks the task as done. | read and edit tasks |
| `tasks.start` | Marks the task as in progress. | read and edit tasks |
| `tasks.reopen` | Reopens the task (to do). | read and edit tasks |
| `tasks.move` | Moves the task to another project (`null` = generic) and/or another position (`index` 0 = top priority). | read and edit tasks |
| `tasks.reorder` | Reorders a list of tasks (`projectId: null` = generic to-dos). | read and edit tasks |
| `tasks.getDescription` | The task's description (mini page) as Markdown, JSON or text. | read tasks and pages |
| `tasks.setDescription` | Replaces the task's description. | read and edit tasks, create and edit pages |
| `tasks.appendDescription` | Adds content to the end (or start) of the description. | read and edit tasks, read, create and edit pages |
| `tasks.schedule` | Schedules the task on one (`date`) or several days (`dates`), with an optional time. Scheduling it twice on the same day doesn't duplicate it. | read tasks, read and create agenda |
| `tasks.unschedule` | Removes the task from a day of the agenda (the task is kept). | read and delete agenda |
| `tasks.schedules` | The agenda days the task appears on. | read tasks and agenda |

#### Tags

| Function | What it does | Permissions |
|---|---|---|
| `tags.list` | Lists the tags (shared by projects and tasks). With `expand: 'usage'` it adds how many records use them. | read tags |
| `tags.get` | Gets a tag. | read tags |
| `tags.create` | Creates a tag (names must be unique). | read and create tags |
| `tags.update` | Renames, recolors or moves a tag. | read and edit tags |
| `tags.delete` | Deletes a tag and removes it from every project and task. | read and delete tags, read projects and tasks |
| `tags.usage` | Projects and tasks that use the tag. | read tags, projects and tasks |
| `tags.merge` | Merges a tag into another (`into`): retags everything and deletes the original. | read and delete tags, read projects and tasks |
| `tags.reorder` | Reorders the tags: `ids` in the order you want. | read and edit tags |

#### Agenda

| Function | What it does | Permissions |
|---|---|---|
| `agenda.list` | Agenda items in a range (by default, today to 30 days ahead), with their tasks. `groupBy: 'date'` groups them by day. | read agenda and tasks |
| `agenda.today` | Today's agenda with its tasks. | read agenda and tasks |
| `agenda.day` | A specific day of the agenda. | read agenda and tasks |
| `agenda.upcoming` | The next days, grouped (7 by default, including today). | read agenda and tasks |
| `agenda.overdue` | Tasks scheduled on past days that are still not done. | read agenda and tasks |
| `agenda.add` | Adds to a day an existing task (`taskId`) or a new generic task (`task`), with an optional time. | read tasks, read and create agenda |
| `agenda.get` | Gets an agenda item (its ID is `{date}_{taskId}`). | read agenda |
| `agenda.update` | Changes an item's time, position or day (moving it to another day changes its ID). | read and edit agenda |
| `agenda.remove` | Removes an item from the agenda (the task is kept). | read and delete agenda |
| `agenda.reorderDay` | Reorders the items of a day (item IDs or task IDs). | read and edit agenda |

## Data model

Audit dates are ISO-8601 and days are `YYYY-MM-DD`.

| Entity | Fields |
|---|---|
| Project (`project`) | `id`, `name`, `description`, `icon`, `priority` (`postpone`, `pending`, `urgent`; the old values `none`, `low`, `medium` and `high` are still accepted and mapped), `status` (`active`, `paused`, `completed`, `archived`), `tagIds`, `order`, `createdAt`, `updatedAt` |
| Task (`task`) | `id`, `title`, `projectId` (`null` = generic), `status` (`todo`, `in_progress`, `done`), `order` (= priority in its list), `tagIds`, `excerpt`, `hasContent`, `completedAt`, `createdAt`, `updatedAt` |
| Tag (`tag`) | `id`, `name`, `color`, `order` |
| Agenda item (`agendaItem`) | `id` (`{date}_{taskId}`), `date`, `taskId`, `time`, `endTime`, `order` |
| Settings | `theme`, `weekStartsOn` (0 Sunday, 1 Monday), `timezone`, `language` (`en`, `es` or `null`) |

## Limits

- Queries read the account's whole collection and filter in memory. That's fast for personal use (thousands of records), but every read counts toward the Firestore quota.
- A key's last use is recorded at most once every 5 minutes per connection.
- There's no request limit of our own; the quotas of the project's Firebase plan apply.
