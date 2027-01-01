const prefix = 'altitude-static-';
const cacheName = prefix + '__VERSION__';
const files = __FILES__;
const root = self.registration.scope;
const urls = new Set(files.map((path) => new URL(path, root).href));

self.addEventListener('install', (event) => {
  // Activate only after the whole version is available, even on flaky connections.
  // Revalidate stable names. Reuse Vite's content-hashed downloads on first launch.
  const requests = files.map(
    (path) =>
      new Request(new URL(path, root), {
        cache:
          path.startsWith('assets/') && !path.startsWith('assets/aircraft/')
            ? 'default'
            : 'no-cache',
      }),
  );
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(requests)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  // A bookmark such as #pist opens the same cached page.
  url.hash = '';
  if (request.mode === 'navigate') url.search = '';
  if (url.href === root) url.pathname += 'index.html';
  if (!urls.has(url.href)) return;
  event.respondWith(
    caches.open(cacheName).then(async (cache) => (await cache.match(url.href)) ?? fetch(request)),
  );
});
