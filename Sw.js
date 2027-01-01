const CACHE_NAME = 'madrisa-khadija-v20';
const OFFLINE_AUDIO_CACHE = 'mkk-audio-offline-v1';
const OFFLINE_DATA_CACHE = 'mkk-data-offline-v1';
const KEEP_CACHES = new Set([CACHE_NAME, OFFLINE_AUDIO_CACHE, OFFLINE_DATA_CACHE]);
const APP_SHELL = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => !KEEP_CACHES.has(k)).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Offline-first caching for Quran Audio (everyayah.com & cdn.islamic.network)
  if (url.hostname === 'everyayah.com' || url.hostname === 'cdn.islamic.network' || url.hostname === 'www.hisnmuslim.com' || url.hostname === 'hisnmuslim.com') {
    // Let the browser handle HTTP Range requests natively so <audio> streaming & seeking never break
    if (req.headers.has('range')) return;
    event.respondWith(
      caches.open(OFFLINE_AUDIO_CACHE).then((cache) =>
        cache.match(req, { ignoreSearch: false }).then((cached) => {
          if (cached) return cached;
          return fetch(req)
            .then((res) => {
              if (res && res.status === 200 && res.type !== 'opaque') {
                cache.put(req, res.clone()).catch(() => {});
              }
              return res;
            })
            .catch(() => cached || new Response('', { status: 503, statusText: 'Offline' }));
        })
      )
    );
    return;
  }

  // Offline-first caching for Quran Text, Urdu Tarjuma, Tafheem & Dr. Israr Bayan-ul-Quran
  if (url.hostname === 'api.alquran.cloud' || url.hostname === 'api.quran.com') {
    event.respondWith(
      caches.open(OFFLINE_DATA_CACHE).then((cache) =>
        cache.match(req, { ignoreSearch: false }).then((cached) => {
          if (cached) {
            return cached;
          }
          return fetch(req)
            .then((res) => {
              if (res && res.status === 200) {
                cache.put(req, res.clone()).catch(() => {});
              }
              return res;
            })
            .catch(() => new Response(JSON.stringify({ offline: true }), {
              status: 503,
              headers: { 'Content-Type': 'application/json' }
            }));
        })
      )
    );
    return;
  }

  // Skip other cross-origin requests (e.g., YouTube streams)
  if (url.origin !== self.location.origin) return;

  // App Shell: Network-first with offline fallback
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
  );
});