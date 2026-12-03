# Architecture

How MemoraQ is put together, the conventions to follow when changing it, and the decisions behind it.

_Last updated: 2026-12-02_

## Overview

```
   browser (GitHub Pages)                         any external system
 ┌───────────────────────────┐                ┌──────────────────────────────┐
 │ index.html + style.css    │                │ scripts/api/memoraq.js       │
 │ scripts/ (React, ESM)     │                │ 58 functions + dynamic call  │
 │ live store, optimistic    │                │ tools() for AI assistants    │
 │ writes, offline cache     │                │                              │
 └─────────────┬─────────────┘                └──────────────┬───────────────┘
   Google sign-in                         anonymous sign-in + API key
               ▼                                             ▼
          ┌────────────────── Firebase (memoraq0) ──────────────────┐
          │ Firestore + firestore.rules                             │
          │  · Google account → only users/{its uid}/**             │
          │  · API session   → apiSessions/{uid} → apiKeys/{key}    │
          │    active, not expired, same account, with the permission│
          └─────────────────────────────────────────────────────────┘
```

- **No build step.** The browser loads `index.html`, which loads `style.css` and `scripts/main.js`. Every script is a native ES module that imports the others with relative paths (`'../core/index.js'`). What you see in the repository is exactly what GitHub Pages serves.
- **Third-party code** lives in `libs/` as prebuilt ES modules (React, Firebase, TipTap…). Versions and update steps: [libs/README.md](../libs/README.md).
- **Security lives in `firestore.rules`.** The app and the API check permissions only to show better messages. If someone skips them, the rules still reject anything the account or key isn't allowed to do.

## Scripts

| Folder | Contents |
|---|---|
| `main.js`, `App.js` | Entry point; hash router, sign-in gate, splash screen and global shortcuts |
| `config.js` | Public Firebase settings and URLs |
| `core/` | The data model shared by the app and the API: entity shapes and defaults, zod schemas, API permissions, Firestore paths, fractional ordering, dates, search, and Markdown ⇄ editor document ⇄ plain text. No UI, no Firebase. |
| `data/` | `firebase.js` (app, auth, offline cache), `store.js` (live Firestore subscriptions in one zustand store), `repo.js` (every write, optimistic), `hooks.js` (selectors for components), `converters.js` |
| `features/` | One folder per screen: `auth`, `projects`, `tasks`, `agenda`, `palette` (command palette and shortcuts help), `settings` (account, appearance, tags, API keys, data) |
| `layout/` | App shell: desktop sidebar and phone/tablet bottom navigation |
| `editor/` | Rich text editor on TipTap: toolbar, `/` menu, block commands, indentation |
| `ui/` | Reusable components: `Button`, `Modal` (bottom sheet on phones), `Popover`, `Menu`, `Segmented`, pickers, `TaskCheck`, toasts, confetti |
| `hooks/` | `useTheme`, `useHotkeys`, `useMediaQuery` |
| `i18n/` | `en.js`, `es.js` and `index.js` (`t()`, language detection and switching) |
| `utils/` | Small helpers: class names, dates for display, error reporting, downloads |
| `api/` | The public API: `memoraq.js` (entry), `client.js` (connect, permissions, `call`, `batch`, `tools`), `actions.js` (function catalog with schemas and permissions), `brain.js` (business rules), `query.js`, `normalize.js`, `errors.js` |

### Components without JSX

Components are written with `html` tagged templates ([htm](https://github.com/developit/htm)), exported by `libs/react.js`. They read like JSX and need no compiler:

```js
import { html, useState } from '../../libs/react.js';

export function Counter() {
  const [n, setN] = useState(0);
  return html`<button className="btn btn--secondary" onClick=${() => setN(n + 1)}>${n}</button>`;
}
```

Components are used as `<${Name} prop=${value} />` and closed with `</${Name}>`. Void elements must be self-closed (`<input />`).

### Data flow

1. On sign-in, `store.js` subscribes to the user's projects, tasks, tags, agenda (from a few weeks back) and settings. Components read them through `data/hooks.js`.
2. Writes go through `repo.js`. Firestore applies them to the local cache first, so the screen updates at once, and syncs in the background. The cache is shared between tabs and works offline.
3. Ordering (task priority, tags, agenda items) uses fractional indexes from `core/ordering.js`: moving an item writes one document.

## Languages

- Every visible text goes through `t('section.key', params)` from `scripts/i18n/index.js`. `{name}` placeholders are filled from `params`. With a `count` param, `key.one` / `key.other` are used for plurals.
- `en.js` is the reference dictionary. `es.js` must have exactly the same keys.
- Date formats are part of the dictionaries (`dates.format.*`), and date-fns gets the matching locale.
- The language is chosen in **Settings → Account → Language** and saved in the account (`settings.language`: `'en'`, `'es'` or `null` to follow the browser). The last language used is also remembered on the device (`localStorage` `mq-language`) so the sign-in screen opens in it.
- Changing the language re-renders the whole app (the root element is keyed by language).
- **Adding a language:** copy `en.js` to `xx.js`, translate the values, register it in `DICTIONARIES`, `DATE_LOCALES` and `LANGUAGE_NAMES` in `i18n/index.js`, and add the code to `LANGUAGES` in `core/model.js` (the API validates the setting against that list).

## Styles

`style.css` is the only stylesheet. Its header has a table of contents. Its sections go from general to specific:

1. **Fonts and design tokens.** Colors, type scale, spacing, radii, shadows and motion are CSS variables on `:root`. The dark theme redefines the colors under `:root[data-theme='dark']`. To change the look, change the tokens; to add a theme, add another `[data-theme]` block.
2. **Base and utilities.** A small reset and a deliberate set of helpers (`.row`, `.stack`, `.grow`, `.muted`, `.truncate`, `.hide-phone`…).
3. **Components and controls.** Generic pieces used by any screen.
4. **Layout, editor and screens.** Styles that belong to one area of the app.

Conventions:

- BEM names: `.block`, `.block__element`, `.block--modifier`.
- States are separate classes set from JavaScript: `.is-active`, `.is-open`, `.is-selected`, `.is-done`, `.is-today`, `.is-on`…
- Components use tokens, never raw colors.
- Breakpoints (in `min-width`/`max-width` media queries): phone < 640px ≤ tablet < 1024px ≤ desktop.
- The theme is applied before the first paint by a small script in `index.html` (`localStorage` `mq-theme`), then kept in sync by `hooks/useTheme.js`.

## Decisions

| Topic | Decision |
|---|---|
| No build | Plain ES modules and one stylesheet. Dependencies are prebuilt once into `libs/`. There's nothing to install to run, edit or deploy the app. |
| No servers | No Cloud Functions or backend. The API is a JavaScript module; the Firestore rules act as the security backend. |
| Routing | Hash routes (`#/projects/ID`) so any URL works on GitHub Pages after a reload, without a 404 fallback page. |
| App session | Google only (popup, which works on GitHub Pages with Firebase's `authDomain`). The session is stored in IndexedDB, with localStorage as a fallback. |
| API authentication | The API opens an anonymous Firebase session and links it to the key in `apiSessions/{uid}`. On every operation the rules read the session and the key (2 rule reads, cached per request). |
| API key | The ID of its document in `apiKeys`: 40 random characters (≈238 bits), impossible to guess. The owner can see it again in Settings. Nobody can list other people's keys. |
| Permissions | `perms` holds, for each resource (`projects`, `tasks`, `tags`, `agenda`, `content`, `settings`), the allowed actions (`read`, `create`, `update`, `delete`). The rules validate its shape when a key is created or edited. |
| Disable or expire | `active` and `expiresAt` are checked on every operation: the cut-off is immediate, also for open connections. |
| AI assistants | Instead of an MCP server (it would need a server), `mq.tools()` returns the functions as tools in Anthropic, OpenAI or MCP format, and `mq.runTool()` runs them. |

## Status

Checked after the move to the no-build structure:

- Every module loads and resolves its imports (bundling `scripts/main.js` with esbuild reports no errors).
- Every `t()` key used in the code exists in both `en.js` and `es.js`, with the same keys and placeholders in both.
- Every class name used in the scripts has a rule in `style.css`.
- Served by a plain static server, the app renders with no console errors in both languages, both themes, on phone and desktop sizes: the sign-in screen, and (with sample data loaded in memory, without Firebase) Projects, a project's tasks, Agenda in month and week view, Settings and the command palette.

Not checked yet: signing in with Google and reading or writing real data after this change, and the publication on GitHub Pages. Before that, follow the setup steps in the [README](../README.md#setup-once).

The automated API test that ran against the Firebase emulators was removed together with the Node tooling.

## Ideas for the future

- Recurring tasks in the agenda.
- Image uploads to Cloud Storage (today images go by URL).
- Nested subtasks.
- Activity log per API key.
