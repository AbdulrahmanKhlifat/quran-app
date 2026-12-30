const CACHE_NAME = 'atqin-cache-v46';
const AUDIO_OFFLINE_CACHE = 'atqin-audio-offline-v1';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './data.js',
  './scripts/mutashabihat-core.js',
  './js/state.js',
  './js/ui.js',
  './js/tajweed.js',
  './js/search.js',
  './js/audio.js',
  './js/radar.js',
  './js/quiz.js',
  './js/wird.js',
  './js/backup.js',
  './js/mushaf.js',
  './app.js',
  './data/mushaf-uthmani-604.json',
  './data/mutashabihat-radar.json',
  './manifest.json',
  './icon.png',
  './icon-192.png',
  './fonts/amiri-400-arabic.woff2',
  './fonts/amiri-400-latin.woff2',
  './fonts/amiri-700-arabic.woff2',
  './fonts/amiri-700-latin.woff2',
  './fonts/cairo-arabic.woff2',
  './fonts/cairo-latin.woff2'
];

// Core shell files use Network-First with offline cache fallback so index.html,
// styles.css, app.js, and data.js never get stuck in a mismatched half-updated state.
function isCoreShellRequest(req, url) {
  if (req.mode === 'navigate') return true;
  const p = url.pathname;
  return p.endsWith('/') ||
    /\/js\/[^/]+\.js$/i.test(p) ||
    /\/(index\.html|styles\.css|app\.js|data\.js|mutashabihat-core\.js|manifest\.json)$/i.test(p);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // github.io is shared by all of the owner's sites: only touch this app's caches (preserve offline downloaded Surahs)
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('atqin-') && k !== CACHE_NAME && k !== AUDIO_OFFLINE_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Never intercept cross-origin requests, Range (206) audio seeks, or streaming audio files
  if (url.origin !== self.location.origin) return;
  if (req.headers.has('range') || /\.(mp3|m4a|ogg|wav|aac)$/i.test(url.pathname)) return;

  if (isCoreShellRequest(req, url)) {
    event.respondWith(
      fetch(req, { cache: 'no-cache' }).then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      }).catch(() => caches.match(req, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        if (req.mode === 'navigate') return caches.match('./index.html', { ignoreSearch: true });
        return Response.error();
      }))
    );
    return;
  }

  // Heavy static assets (bundled 604-page Mushaf JSON, self-hosted fonts, icons): Cache-First
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      }).catch(() => Response.error());
    })
  );
});
