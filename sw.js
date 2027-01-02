const APP_VERSION = '1.1.5';
const APP_CACHE = `atqin-app-${APP_VERSION}`;
const STATIC_MEDIA_CACHE = 'atqin-media-v1';
const AUDIO_OFFLINE_CACHE = 'atqin-audio-offline-v1';
const QCF_FONT_CACHE = 'atqin-qcf-v2-fonts-v1';
const QCF_V2_ORIGIN = 'https://verses.quran.foundation';
const NETWORK_TIMEOUT_MS = 3500;

const APP_SHELL_ASSETS = [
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
  './js/tadabbur.js',
  './js/backup.js',
  './js/mushaf.js',
  './js/main.js',
  './data/mushaf-uthmani-604.json',
  './data/mushaf-lines-604.json',
  './data/mushaf-qcf-v2-604.json',
  './data/mutashabihat-radar.json',
  './manifest.json'
];

const STATIC_MEDIA_ASSETS = [
  './assets/icon.png?v=2',
  './assets/icon-192.png?v=2',
  './fonts/uthmanic-hafs.woff2',
  './fonts/amiri-400-arabic.woff2',
  './fonts/amiri-400-latin.woff2',
  './fonts/amiri-700-arabic.woff2',
  './fonts/amiri-700-latin.woff2',
  './fonts/cairo-arabic.woff2',
  './fonts/cairo-latin.woff2'
];

function isStaticMediaPath(pathname) {
  return /\.(woff2|woff|ttf|otf|png|jpg|jpeg|webp|svg|ico)$/i.test(pathname);
}

async function precacheStaticMediaIfMissing() {
  const cache = await caches.open(STATIC_MEDIA_CACHE);
  // Evict legacy unversioned icon entries so old logos can never be served via ignoreSearch
  await Promise.all([
    cache.delete('./assets/icon.png').catch(() => {}),
    cache.delete('./assets/icon-192.png').catch(() => {})
  ]);
  await Promise.all(
    STATIC_MEDIA_ASSETS.map(async (url) => {
      const isIcon = url.includes('/assets/icon');
      if (!isIcon) {
        const existing = await cache.match(url, { ignoreSearch: true });
        if (existing) return;
      }
      const res = await fetch(new Request(url, { cache: 'no-cache' }));
      if (res && res.ok) await cache.put(url, res);
    })
  );
}

async function networkFirstWithTimeout(req, timeoutMs) {
  const cache = await caches.open(APP_CACHE);
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timerId = controller ? setTimeout(() => controller.abort(), timeoutMs) : 0;

  try {
    const fetchOpts = {
      cache: 'no-cache',
      credentials: 'same-origin',
      ...(controller ? { signal: controller.signal } : {})
    };
    const res = await fetch(req.url, fetchOpts);
    if (timerId) clearTimeout(timerId);
    if (res && res.ok && res.type === 'basic') {
      cache.put(req, res.clone()).catch(() => {});
      return res;
    }
    throw new Error(`HTTP ${res ? res.status : 'error'}`);
  } catch {
    if (timerId) clearTimeout(timerId);
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    if (req.mode === 'navigate') {
      const indexCached = await cache.match('./index.html', { ignoreSearch: true })
        || await cache.match('./', { ignoreSearch: true });
      if (indexCached) return indexCached;
    }
    return Response.error();
  }
}

async function cacheFirstStaticMedia(req) {
  const mediaCache = await caches.open(STATIC_MEDIA_CACHE);
  const isIconReq = String(req?.url || '').includes('/assets/icon');
  const cached = await mediaCache.match(req, isIconReq ? undefined : { ignoreSearch: true });
  if (cached) return cached;
  try {
    const res = await fetch(isIconReq ? new Request(req.url, { cache: 'no-cache' }) : req);
    if (res && res.ok && res.type === 'basic') {
      mediaCache.put(req, res.clone()).catch(() => {});
    }
    return res;
  } catch {
    const fallbackMedia = isIconReq ? await mediaCache.match(req, { ignoreSearch: true }) : null;
    if (fallbackMedia) return fallbackMedia;
    const appCache = await caches.open(APP_CACHE);
    const fallback = await appCache.match(req, { ignoreSearch: true });
    return fallback || Response.error();
  }
}

// Install: precache versioned app shell (no-cache to bypass GitHub Pages 10-min HTTP cache)
// and populate persistent static media cache without calling skipWaiting() automatically
// so active Listener/Quiz/Audio sessions are never interrupted mid-flow.
self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(APP_CACHE).then((cache) =>
        cache.addAll(APP_SHELL_ASSETS.map((url) => new Request(url, { cache: 'no-cache' })))
      ),
      precacheStaticMediaIfMissing()
    ])
  );
});

// Controlled activation when the client signals SKIP_WAITING
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Activate: remove ONLY stale atqin-app-* and legacy atqin-cache-* caches;
// strictly preserve offline Surah audio, QCF V2 page fonts, static media, and other github.io sites.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) =>
            (k.startsWith('atqin-app-') || k.startsWith('atqin-cache-')) &&
            k !== APP_CACHE &&
            k !== AUDIO_OFFLINE_CACHE &&
            k !== QCF_FONT_CACHE &&
            k !== STATIC_MEDIA_CACHE
          )
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // 1. Persistent Cache-First store for cross-origin KFGQPC QCF V2 (1441H) page fonts (.woff2 and iOS .ttf fallback)
  if (url.origin === QCF_V2_ORIGIN && /^\/fonts\/quran\/hafs\/v2\/(?:woff2\/p\d+\.woff2|ttf\/p\d+\.ttf)$/i.test(url.pathname)) {
    event.respondWith(
      caches.open(QCF_FONT_CACHE).then((cache) =>
        cache.match(url.href, { ignoreSearch: true }).then((cached) => {
          if (cached) return cached;
          return fetch(url.href, { mode: 'cors', credentials: 'omit' }).then((res) => {
            const ct = String(res?.headers?.get?.('content-type') || '').toLowerCase();
            if (res && res.status === 200 && res.type !== 'opaque' && !ct.includes('text/html') && !ct.includes('application/json')) {
              cache.put(url.href, res.clone());
            }
            return res;
          }).catch(() => Response.error());
        })
      )
    );
    return;
  }

  // 2. Never intercept other cross-origin requests, Range (206) audio seeks, or streaming audio files
  if (url.origin !== self.location.origin) return;
  if (req.headers.has('range') || /\.(mp3|m4a|ogg|wav|aac)$/i.test(url.pathname)) return;

  // 3. Cache-First for immutable local fonts & static icons
  if (isStaticMediaPath(url.pathname)) {
    event.respondWith(cacheFirstStaticMedia(req));
    return;
  }

  // 4. Network-First (3.5s timeout, cache: 'no-cache') with APP_CACHE fallback for all app-shell files
  event.respondWith(networkFirstWithTimeout(req, NETWORK_TIMEOUT_MS));
});
