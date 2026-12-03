# MemoraQ

A project manager and agenda that works as a second brain. Minimal, black and white, built for touch first, with keyboard shortcuts everywhere.

**It runs entirely in the browser.** MemoraQ is a static website (HTML, CSS and JavaScript modules) with no build step. Data is stored in Firebase (Firestore), so there are no servers to maintain.

**App:** https://memoraqteam.github.io/MemoraQ/

- **Projects**
  - Each project is a page with an emoji, description, priority, status and shared tags.
  - The rich text editor supports headings, bold, italic, strikethrough, highlight, alignment, indentation, lists, checklists, tables, dividers, links, images by URL, YouTube videos and a `/` block menu.
  - Each project has a TO-DO list of mini pages with Save and Discard. Drag tasks to set their priority, like a playback queue.
- **Agenda**
  - Month and week calendar with swipe gestures.
  - Each day holds generic to-dos (with an optional time: `15:30 Call Ana`) and tasks attached from any project.
  - The same task can be scheduled on several days.
- **Accounts:** sign in with Google only. The session stays open on the device.
- **Languages:** English and Spanish. Pick one in **Settings → Account → Language**, or leave it on automatic to follow the browser. The sign-in screen has its own switch.
- **API**
  - 58 modular functions so external systems or an AI assistant can manage an account's data. They run in the browser.
  - Each API key is created, enabled, disabled and configured (permissions per resource and action, expiry) in **Settings → API**.
  - See [docs/API.md](docs/API.md).

## Project structure

```
index.html            The only page. Loads style.css and scripts/main.js
style.css             All the styles, in one file with a table of contents
scripts/              The app, as plain ES modules (no compiling)
  main.js             Entry point: mounts the app
  App.js              Router, sign-in gate and global shortcuts
  config.js           Firebase project settings and public URLs
  core/               Data model shared by the app and the API: schemas, ordering, dates, search, Markdown ⇄ document
  data/               Firestore connection, live store, reads and writes
  features/           One folder per screen: auth, projects, tasks, agenda, palette, settings
  layout/             App shell: sidebar and bottom navigation
  editor/             Rich text editor (TipTap): toolbar, slash menu, commands
  ui/                 Reusable components: buttons, modals, popovers, menus, pickers…
  hooks/              Small React hooks (theme, shortcuts, media queries)
  i18n/               Translations: en.js, es.js and the t() helper
  utils/              Helpers for dates, errors, downloads…
  api/                The MemoraQ API (memoraq.js is its entry point)
libs/                 Third-party libraries, prebuilt as ES modules (see libs/README.md)
assets/               Icon, web app manifest and fonts
docs/                 API reference and architecture notes
firestore.rules       All the security: per-account isolation and API key checks
.nojekyll             Tells GitHub Pages to serve the files as they are
```

## Run it locally

Browsers don't load JavaScript modules from `file://`, so serve the folder over HTTP. Any static server works. For example, with Python:

```powershell
python -m http.server 8000
```

Then open http://localhost:8000. The local copy uses the real Firebase project (`localhost` is an authorized domain by default), so you sign in with your own Google account and see your own data.

There's nothing to install or compile: edit a file and reload the page.

## Setup (once)

Everything happens in the Firebase console of the **memoraq0** project and in GitHub.

### 1. Firebase

1. **Firestore Database:** create it (production mode) if it doesn't exist yet.
2. **Firestore rules:** open **Firestore → Rules**, paste the contents of [`firestore.rules`](firestore.rules) and click **Publish**. Without these rules the app can't read or write and the API won't work.
3. **Authentication → Sign-in method:** enable **Google** (to sign in to the app) and **Anonymous** (the API uses it to open sessions with a key; on its own it gives access to nothing).
4. **Authentication → Settings → Authorized domains:** add `memoraqteam.github.io`.

### 2. GitHub Pages

1. Push the repository to `memoraqteam/MemoraQ`, branch `main`.
2. In the repository, open **Settings → Pages → Build and deployment**. Set **Source** to **Deploy from a branch**, then pick **`main`** and **`/ (root)`**.
3. Each push to `main` publishes the site as it is; there's no build.

The app is served at https://memoraqteam.github.io/MemoraQ/ and the API module at https://memoraqteam.github.io/MemoraQ/scripts/api/memoraq.js.

## Keyboard shortcuts

`Mod` is `Ctrl` on Windows and Linux and `⌘` on macOS. Press `?` in the app to see them all.

| Shortcut | Action |
|---|---|
| `Mod K` | Search and command palette |
| `?` | Keyboard shortcuts |
| `G P` · `G A` · `G S` | Go to Projects · Agenda · Settings |
| `N` | New project or new task, depending on the screen |
| `/` | Search projects · block menu in the editor |
| `1` · `2` | Project Page tab · Tasks tab |
| `←` `→` · `↑` `↓` · `PgUp` `PgDn` | Agenda: previous/next day · week · period |
| `T` · `M` · `W` | Agenda: today · month view · week view |
| `Mod S` or `Mod Enter` | Save the open task |
| `Esc` | Close or discard |

## Data in Firestore

```
users/{uid}                    profile and settings (theme, week start, time zone, language)
users/{uid}/projects/{id}      projects
users/{uid}/tasks/{id}         tasks (projectId null = generic); order = priority
users/{uid}/tags/{id}          shared tags
users/{uid}/agenda/{date_task} a task scheduled on a day (optional time)
users/{uid}/content/{type_id}  project page or task description (editor JSON + plain text)
apiKeys/{key}                  API keys: owner, name, active, permissions, expiry, last use
apiSessions/{anonymous uid}    API session linked to a key
```

Timestamps are Firestore timestamps. Days are `YYYY-MM-DD`. Ordering uses fractional indexes, so reordering writes a single document.

## More

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the pieces fit, conventions, decisions and status.
- [docs/API.md](docs/API.md): API reference.
- [libs/README.md](libs/README.md): library versions, licenses and how to update them.
