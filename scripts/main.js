/** Entry point: mounts the app into #root. */
import { html, StrictMode, createRoot } from '../libs/react.js';
import { App } from './App.js';
import { startViewportTracking } from './ui/viewport.js';
import { initScrollHints } from './ui/scrollHints.js';
import { registerServiceWorker } from './pwa.js';

startViewportTracking();
initScrollHints();
registerServiceWorker();

createRoot(document.getElementById('root')).render(html`<${StrictMode}><${App} /></${StrictMode}>`);
