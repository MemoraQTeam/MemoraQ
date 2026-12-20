/**
 * Installs the service worker (sw.js), which keeps a copy of the app's files so MemoraQ
 * opens without a connection, and hands it the files this page already loaded.
 */
import { t } from './i18n/index.js';
import { toast } from './ui/uiStore.js';

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  const firstInstall = !navigator.serviceWorker.controller;

  const install = async () => {
    try {
      // relative to this file: the app may live in a sub-folder (GitHub Pages)
      const base = new URL('../', import.meta.url).href;
      await navigator.serviceWorker.register(new URL('sw.js', base).href, { scope: base });
      const ready = await navigator.serviceWorker.ready;
      // the files loaded before the worker took over are not in its copy yet
      const urls = [
        location.href.split('#')[0],
        ...performance
          .getEntriesByType('resource')
          .map((e) => e.name)
          .filter((u) => u.startsWith(base)),
      ];
      ready.active?.postMessage({ type: 'warm', urls });
      if (firstInstall) {
        try {
          if (localStorage.getItem('mq-offline-ready')) return;
          localStorage.setItem('mq-offline-ready', '1');
        } catch {
          return;
        }
        toast(t('offline.ready'), { tone: 'success' });
      }
    } catch (e) {
      console.warn('Service worker not installed', e);
    }
  };
  if (document.readyState === 'complete') install();
  else window.addEventListener('load', install, { once: true });
}
