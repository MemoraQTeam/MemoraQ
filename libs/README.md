# Third-party libraries

MemoraQ has no build step, so its dependencies live here as **prebuilt, minified ES modules**. The app imports them with relative paths, for example:

```js
import { html, useState } from '../libs/react.js';
```

Don't edit these files by hand. To update one, rebuild it as described below.

## What's inside

| File | Packages | Version | License |
|---|---|---|---|
| `react.js` | react, react-dom, htm | 19.3.1, 19.3.1, 3.1.1 | MIT, MIT, Apache-2.0 |
| `react-router.js` | react-router (hash router) | 7.18.7 | MIT |
| `motion.js` | motion (`motion/react`) | 12.43.0 | MIT |
| `zustand.js` | zustand | 5.1.0 | MIT |
| `dnd-kit.js` | @dnd-kit/core, sortable, modifiers, utilities | 6.3.1, 10.0.0, 9.0.0, 3.2.2 | MIT |
| `tiptap.js` | @tiptap/* (core, react, starter kit and extensions), @floating-ui/dom | 3.35.1, 1.8.0 | MIT |
| `firebase.js` | firebase: app, auth, firestore | 12.19.0 | Apache-2.0 |
| `firebase-lite.js` | firebase: app, auth, firestore/lite (used by the API) | 12.19.0 | Apache-2.0 |
| `zod.js` | zod, zod-to-json-schema | 3.25.76, 3.25.2 | MIT, ISC |
| `marked.js` | marked | 16.4.2 | MIT |
| `date-fns.js` | date-fns with the `en-US` and `es` locales | 4.4.0 | MIT |
| `icons.js` | lucide-react (only the icons MemoraQ uses) | 0.500.0 | ISC |
| `chunks/` | Code shared by the bundles above (React internals, scheduler…) | — | — |

The bundles also contain the dependencies of these packages, such as ProseMirror (MIT), scheduler (MIT), linkifyjs (MIT), idb (ISC) and tslib (0BSD). All of them allow redistribution; their full license texts are in each package's repository on npm.

`react.js` adds one helper of its own: `html`, which is [htm](https://github.com/developit/htm) bound to `React.createElement`. It lets components use JSX-like templates without compiling:

```js
html`<${Button} variant="primary" onClick=${save}>${t('common.save')}</${Button}>`
```

## Updating a library

Do this in a temporary folder **outside** the repository, so `node_modules` never ends up in it.

1. See which names the current bundle exports. Every one must still be exported after the update:

   ```powershell
   node --input-type=module -e "import('file:///C:/path/to/MemoraQ/libs/motion.js').then((m) => console.log(Object.keys(m).join(', ')))"
   ```

2. Install the new versions together with esbuild:

   ```powershell
   npm install esbuild motion@latest
   ```

3. Write an entry file that re-exports those names, for example `motion.js`:

   ```js
   export { AnimatePresence, LayoutGroup, MotionConfig, motion, useDragControls, useReducedMotion, useAnimate, animate } from 'motion/react';
   ```

4. Bundle it as a browser ES module with a small script, `build.mjs`:

   ```js
   import { build } from 'esbuild';

   await build({
     entryPoints: ['motion.js'],
     outdir: 'out',
     bundle: true,
     format: 'esm',
     platform: 'browser',
     target: 'es2022',
     minify: true,
     legalComments: 'none',
     define: { 'process.env.NODE_ENV': '"production"' },
   });
   ```

   ```powershell
   node build.mjs
   ```

5. Copy `out/motion.js` into `libs/`, update the table above, reload the app and check the screens that use the library.

The bundles that share code (React, ProseMirror) were built together in one call, with every entry in `entryPoints` plus `splitting: true` and `chunkNames: 'chunks/[name]-[hash]'`. That is what creates `chunks/`. When you update React, rebuild every bundle that depends on it (`react`, `react-router`, `motion`, `dnd-kit`, `tiptap`, `zustand`) in a single call, so they keep sharing one copy of React. Then replace `libs/` completely, including `chunks/`.
