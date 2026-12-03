/** Entry point: mounts the app into #root. */
import { html, StrictMode, createRoot } from '../libs/react.js';
import { App } from './App.js';
import { startViewportTracking } from './ui/viewport.js';

startViewportTracking();

createRoot(document.getElementById('root')).render(html`<${StrictMode}><${App} /></${StrictMode}>`);
