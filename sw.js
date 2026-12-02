// Service worker: makes the site installable, keeps the last loaded board for when the phone loses signal,
// and shows nearby flood notifications when enabled.
//
// Pages and data are always fetched fresh first ("network first"). Only when the network fails, or is so slow
// that a saved copy is better than a blank screen, the last good copy is shown. Saved data responses carry an
// X-Offline header so the page can say it's showing old data, and X-Cached-At so it can say how old.

const CACHE = 'pa-offline-v1';
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/favicon.ico'];
// Public, read-only data worth keeping for offline viewing. Nothing signed-in or private is ever saved.
const DATA = new Set(['/api/reports', '/api/met-warnings', '/api/hotspots', '/api/river-levels']);
// The map library is a pinned version, so a saved copy never goes stale.
const LIBS = /^https:\/\/unpkg\.com\/maplibre-gl@[\d.]+\/dist\//;
const SLOW_MS = 6000;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
});
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));

function stamp(res) {
  const headers = new Headers(res.headers);
  headers.set('X-Cached-At', new Date().toISOString());
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
function markOffline(res) {
  const headers = new Headers(res.headers);
  headers.set('X-Offline', '1');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

// Network first; save good answers under `key`. Falls back to the saved copy when the network fails, or after
// SLOW_MS when a saved copy exists (the network answer still updates the cache when it arrives).
async function networkFirst(event, key, { offlineHeader }) {
  const cache = await caches.open(CACHE);
  const network = fetch(event.request).then(async (res) => {
    if (res.ok) await cache.put(key, stamp(res.clone()));
    return res;
  });
  event.waitUntil(network.catch(() => {}));
  const saved = () => cache.match(key).then((r) => (r && offlineHeader ? markOffline(r) : r));
  let timer;
  const slow = new Promise((resolve) => { timer = setTimeout(async () => resolve(await saved()), SLOW_MS); });
  try {
    const res = await Promise.race([network, slow.then((r) => r || network)]);
    return res;
  } catch (err) {
    const r = await saved();
    if (r) return r;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    // The board page: one saved copy, whatever ?r= link opened it.
    if (req.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html')) {
      event.respondWith(networkFirst(event, '/', { offlineHeader: false }));
      return;
    }
    if (DATA.has(url.pathname) && !req.headers.has('Authorization')) {
      event.respondWith(networkFirst(event, url.pathname, { offlineHeader: true }));
    }
    return;
  }

  if (LIBS.test(req.url)) {
    event.respondWith(caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req.url);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req.url, res.clone());
      return res;
    }));
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  const title = data.title || 'Jiran Puncak Alam';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: data.tag,
    renotify: !!data.tag,
    data: { url: data.url || '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
        await client.navigate(url);
        return client.focus();
      }
    }
    return self.clients.openWindow(url);
  })());
});
