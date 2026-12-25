/* Built by vite.config.ts, which fills in the file list and the version. */
const FILES = __FILES__;
const CACHE = 'glpathlete-__VERSION__';
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('glpathlete-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// The page asks for this when someone presses "Update", so a new version never swaps in mid-workout.
self.addEventListener('message', (e) => { if (e.data === 'update') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (c) => (e.request.mode === 'navigate' ? await c.match('./', { ignoreVary: true }) : await c.match(e.request, { ignoreSearch: true, ignoreVary: true })) ?? fetch(e.request)));
});
