const CACHE_NAME = 'atqin-cache-v64';
const AUDIO_OFFLINE_CACHE = 'atqin-audio-offline-v1';
const QCF_FONT_CACHE = 'atqin-qcf-v2-fonts-v1';
const QCF_V2_ORIGIN = 'https://verses.quran.foundation';
const ASSETS = [
  './',
  './index.html',
  './css/styles.css',
  './js/data.js',
  './js/mutashabihat-core.js',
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
  './js/main.js',
  './data/mushaf-uthmani-604.json',
  './data/mushaf-lines-604.json',
  './data/mushaf-qcf-v2-604.json',
  './data/mutashabihat-radar.json',
  './manifest.json',
  './assets/icon.png',
  './assets/icon-192.png',
  './fonts/uthmanic-hafs.woff2',
  './fonts/amiri-400-arabic.woff2',
  './fonts/amiri-400-latin.woff2',
  './fonts/amiri-700-arabic.woff2',
  './fonts/amiri-700-latin.woff2',
  './fonts/cairo-arabic.woff2',
  './fonts/cairo-latin.woff2'
];

// Atomic Cache-First strategy keyed strictly to CACHE_NAME:
// Every shell file (index.html, css/styles.css, js/*.js, JSON, fonts, assets) is precached
// together during install with { cache: 'reload' } and served from the exact same CACHE_NAME,
// guaranteeing instant startup and zero mixed-version ES modules across updates.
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
      // github.io is shared by all of the owner's sites: only touch this app's caches (preserve offline downloaded Surahs & QCF page fonts)
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('atqin-') && k !== CACHE_NAME && k !== AUDIO_OFFLINE_CACHE && k !== QCF_FONT_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Persistent Cache-First store for cross-origin KFGQPC QCF V2 (1441H) page fonts (p1..p604.woff2)
  if (url.origin === QCF_V2_ORIGIN && /^\/fonts\/quran\/hafs\/v2\/woff2\/p\d+\.woff2$/i.test(url.pathname)) {
    event.respondWith(
      caches.open(QCF_FONT_CACHE).then((cache) =>
        cache.match(req, { ignoreSearch: true }).then((cached) => {
          if (cached) return cached;
          return fetch(req, { mode: 'cors' }).then((res) => {
            if (res && res.status === 200) {
              cache.put(req, res.clone());
            }
            return res;
          }).catch(() => Response.error());
        })
      )
    );
    return;
  }

  // Never intercept other cross-origin requests, Range (206) audio seeks, or streaming audio files
  if (url.origin !== self.location.origin) return;
  if (req.headers.has('range') || /\.(mp3|m4a|ogg|wav|aac)$/i.test(url.pathname)) return;

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(req, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        if (req.mode === 'navigate') {
          return cache.match('./index.html', { ignoreSearch: true }).then((indexCached) => {
            if (indexCached) return indexCached;
            return fetch(req).catch(() => Response.error());
          });
        }
        return fetch(req).then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            cache.put(req, res.clone());
          }
          return res;
        }).catch(() => Response.error());
      })
    )
  );
});
