const VERSION = 'v2-2026-12-10';           // BUMP this on every release
const CORE = ['./', 'index.html', 'style.css', 'fx.js', 'forms.js', 'app.js', 'manifest.webmanifest', 'logo.svg', 'icon-192.png', 'icon-512.png', 'config.json'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== VERSION).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return; const u = new URL(r.url); if (u.origin !== location.origin) return;
  const key = new Request(u.origin + u.pathname);            // ignore ?v= query string of data files
  e.respondWith(fetch(r, { cache: 'no-cache' }).then(res => { if (res.ok) { const cp = res.clone(); caches.open(VERSION).then(c => c.put(key, cp)); } return res; })
    .catch(() => caches.match(key).then(m => m || (r.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
