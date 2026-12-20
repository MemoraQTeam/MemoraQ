/**
 * MemoraQ service worker: keeps a copy of the app's files so it opens without a connection.
 *
 * - Online, every file comes from the network (so a new version shows up at once) and the
 *   copy is refreshed; without a connection, or when the network is too slow, the copy is used.
 * - The data itself (projects, tasks, pages) is not handled here: Firestore keeps it in
 *   IndexedDB and syncs pending changes when the connection comes back.
 * - Only this site's own files are handled. Firebase, Google sign-in and any other site
 *   go straight to the network.
 *
 * Bump VERSION to drop the old copy when the list of core files changes.
 */
const VERSION = 'v1';
const CACHE = `memoraq-${VERSION}`;

/** Files cached at install time. Everything else the app loads is cached as it is used. */
const CORE = [
  './',
  'index.html',
  'style.css',
  'scripts/main.js',
  'assets/manifest.webmanifest',
  'assets/icon.svg',
  'assets/icon-192.png',
  'assets/icon-512.png',
  'assets/icon-maskable-512.png',
  'assets/apple-touch-icon.png',
  'assets/fonts/inter-latin-wght-normal.woff2',
  'assets/fonts/inter-latin-ext-wght-normal.woff2',
];

/** A navigation that takes longer than this falls back to the cached app. */
const NAVIGATION_TIMEOUT = 3500;
/** Any other file. */
const FILE_TIMEOUT = 8000;
/** After a network failure, cached files are served first for this long. */
const OFFLINE_GRACE = 20000;

const scope = new URL(self.registration.scope);
let offlineUntil = 0;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // one by one: a missing optional file must not stop the install
      await Promise.all(
        CORE.map((path) =>
          cache.add(new Request(new URL(path, scope), { cache: 'reload' })).catch(() => {}),
        ),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n.startsWith('memoraq-') && n !== CACHE).map((n) => caches.delete(n)));
      await self.clients.claim();
    })(),
  );
});

/** The page sends the files it loaded before this worker controlled it. */
self.addEventListener('message', (event) => {
  const msg = event.data;
  if (msg?.type !== 'warm' || !Array.isArray(msg.urls)) return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.all(
        msg.urls.map(async (raw) => {
          try {
            const url = new URL(raw, scope);
            url.hash = '';
            if (!handles(url) || (await cache.match(url.href))) return;
            const res = await fetch(url.href, { credentials: 'same-origin' });
            if (cacheable(res)) await cache.put(url.href, res);
          } catch {
            /* offline or gone: skipped */
          }
        }),
      );
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!handles(url)) return;
  if (request.mode === 'navigate') event.respondWith(navigation(request, event));
  else event.respondWith(file(request, event));
});

/** Only this app's own files (not Firebase's reserved /__/ paths). */
function handles(url) {
  return url.origin === scope.origin && url.pathname.startsWith(scope.pathname) && !url.pathname.includes('/__/');
}

function cacheable(res) {
  return res && res.ok && res.type === 'basic';
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

async function navigation(request, event) {
  const cache = await caches.open(CACHE);
  const cached = async () =>
    (await cache.match(request, { ignoreSearch: true })) ||
    (await cache.match(new URL('./', scope).href)) ||
    (await cache.match(new URL('index.html', scope).href));

  if (Date.now() < offlineUntil) {
    const hit = await cached();
    if (hit) {
      event.waitUntil(refresh(cache, request));
      return hit;
    }
  }
  try {
    const res = await withTimeout(fetch(request), NAVIGATION_TIMEOUT);
    if (cacheable(res)) await cache.put(request, res.clone());
    return res;
  } catch (e) {
    offlineUntil = Date.now() + OFFLINE_GRACE;
    const hit = await cached();
    if (hit) return hit;
    throw e;
  }
}

async function file(request, event) {
  const cache = await caches.open(CACHE);
  if (Date.now() < offlineUntil) {
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) {
      event.waitUntil(refresh(cache, request));
      return hit;
    }
  }
  try {
    const res = await withTimeout(fetch(request), FILE_TIMEOUT);
    if (cacheable(res)) event.waitUntil(cache.put(request, res.clone()));
    return res;
  } catch (e) {
    offlineUntil = Date.now() + OFFLINE_GRACE;
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    throw e;
  }
}

/** Updates the copy in the background (used while the network looked down). */
async function refresh(cache, request) {
  try {
    const res = await fetch(request);
    if (cacheable(res)) {
      offlineUntil = 0;
      await cache.put(request, res);
    }
  } catch {
    /* still offline */
  }
}
