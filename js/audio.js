// ========================
// HYBRID AUDIO ENGINE (QURAN.COM v4 + MP3QURAN v3 + EVERYAYAH FALLBACK + TAHFIZ + OFFLINE CACHE)
// Imports only ./state.js (zero circular dependencies).
// ========================

import {
  state,
  isDemoMode,
  AUDIO_OFFLINE_CACHE,
  isPageNumber,
  todayStr,
  saveState,
  saveLastReadPage,
  getSurahsTable,
  getSurahName,
  getSurahsForPage,
  escapeHtml,
  escapeAttr
} from './state.js';

const getRecitersTable = () => (typeof RECITERS !== 'undefined' ? RECITERS : (globalThis.RECITERS || []));
const getAudioSpeeds = () => (typeof AUDIO_SPEEDS !== 'undefined' ? AUDIO_SPEEDS : (globalThis.AUDIO_SPEEDS || [0.75, 1, 1.25, 1.5]));
const getAudioRepeats = () => (typeof AUDIO_REPEATS !== 'undefined' ? AUDIO_REPEATS : (globalThis.AUDIO_REPEATS || [1, 3, 0]));

export const AUDIO_RANGE_REPEATS = [1, 2, 3, 5, 0]; // 0 = continuous repeat
export const AUDIO_AYAH_REPEATS = [1, 2, 3, 5, 7];

export const quranAudio = typeof Audio === 'function'
  ? new Audio()
  : { preload: 'auto', playbackRate: 1, currentTime: 0, paused: true, src: '', play: () => Promise.resolve(), pause() {}, removeAttribute() {}, load() {}, addEventListener() {} };
quranAudio.preload = 'auto';
try {
  quranAudio.playsInline = true;
  if (typeof quranAudio.setAttribute === 'function') quranAudio.setAttribute('playsinline', '');
} catch {}

// 44-byte silent WAV data URI used to synchronously unlock the reused HTMLAudioElement
// inside the initial user gesture on iOS Safari before async timestamp/page fetches run.
const SILENT_WAV_DATA_URI = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
let _iosAudioUnlocked = false;

export function unlockAudioForIOS() {
  if (_iosAudioUnlocked) return;
  if (!quranAudio || typeof quranAudio.play !== 'function') {
    _iosAudioUnlocked = true;
    return;
  }
  try {
    const prevMuted = Boolean(quranAudio.muted);
    const hasRealSrc = Boolean(quranAudio.src && !quranAudio.src.startsWith('data:audio/wav'));
    if (!hasRealSrc && quranAudio.paused) {
      quranAudio.muted = true;
      quranAudio.src = SILENT_WAV_DATA_URI;
      const p = quranAudio.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          _iosAudioUnlocked = true;
          if (quranAudio.src === SILENT_WAV_DATA_URI) {
            try { quranAudio.pause(); } catch {}
          }
          quranAudio.muted = prevMuted;
        }).catch(() => {
          quranAudio.muted = prevMuted;
        });
      } else {
        _iosAudioUnlocked = true;
        quranAudio.muted = prevMuted;
      }
    } else {
      _iosAudioUnlocked = true;
    }
  } catch {}
}

export let audioState = {
  barOpen: false,
  playing: false,
  loading: false,
  mode: 'range', // 'range' | 'ayah'
  engine: 'everyayah', // 'chapter' | 'everyayah'
  page: null,
  ayahKey: null,
  ayahIndex: -1,
  repeatLeft: 1,
  ayahRepIndex: 1,
  seqId: 0,
  catalog: [],
  queue: [],
  queueIndex: -1,
  fromKey: '',
  toKey: '',
  rangeRepeat: 1,
  rangeLoop: 1,
  chapterChunks: [],
  chapterChunkIndex: -1,
  chapterData: null,
  chapterEndSpec: null,
  chapterEndTimer: null,
  chapterStartMs: 0,
  offlineObjectUrl: null,
  offlineObjectKey: null,
  offlineDownloading: null // { reciterId, surah, pct, controller } | null
};

let audioDeps = {
  getReaderPage: () => null,
  getReaderAyahs: () => [],
  getReaderSelectedKey: () => null,
  getReaderActiveTjRule: () => null,
  getReaderMobileTray: () => null,
  setReaderMobileTray: () => {},
  getBundledMushafPages: () => null,
  isDesktopDrawerMode: () => false,
  closeAyahEditor: () => {},
  closeTajweedExplain: () => {},
  syncMobileFloatingHud: () => {},
  syncWakeLock: () => {},
  showToast: () => {},
  haptic: () => {},
  fetchQuranPage: async () => [],
  openPageReader: async () => {},
  applyAudioTurnedPage: () => {}
};

export function initAudioModule(deps = {}) {
  audioDeps = { ...audioDeps, ...deps };
}

// === EVERYAYAH STREAMING AUDIO ENGINE (RANGE + BOUNDED BLOB LOOKAHEAD + MEDIA SESSION) ===
export function pad3(n) { return String(n).padStart(3, '0'); }

export function getActiveReciter() {
  const saved = state.settings.reciter;
  return getRecitersTable().some(r => r.id === saved) ? saved : getRecitersTable()[0].id;
}

export function getActiveReciterName() {
  const id = getActiveReciter();
  return getRecitersTable().find(r => r.id === id)?.name || 'القارئ';
}

export function getAyahAudioUrl(surah, ayah, reciterId = null) {
  const rec = reciterId || getActiveReciter();
  return `https://everyayah.com/data/${rec}/${pad3(surah)}${pad3(ayah)}.mp3`;
}

// Pure bounded in-memory Blob URL prefetch cache (max 8 entries, LRU eviction with revokeObjectURL, CORS-safe fallback)
export function createAudioPrefetchCache(opts = {}) {
  const maxEntries = Math.max(1, Number(opts.maxEntries) || 8);
  const fetchFn = opts.fetchFn || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  const createUrl = opts.createObjectURL || ((blob) => (typeof URL !== 'undefined' && URL.createObjectURL ? URL.createObjectURL(blob) : null));
  const revokeUrl = opts.revokeObjectURL || ((u) => { try { if (typeof URL !== 'undefined' && URL.revokeObjectURL) URL.revokeObjectURL(u); } catch {} });
  const AbortCtrl = opts.AbortController || (typeof AbortController !== 'undefined' ? AbortController : null);

  const entries = new Map(); // cacheKey -> { blobUrl, rawUrl }
  const inFlight = new Map(); // cacheKey -> AbortController
  const failedKeys = new Set();
  let corsBlocked = false;

  function evictOldest() {
    while (entries.size >= maxEntries) {
      const oldestKey = entries.keys().next().value;
      const oldest = entries.get(oldestKey);
      entries.delete(oldestKey);
      if (oldest?.blobUrl) revokeUrl(oldest.blobUrl);
    }
  }

  async function prefetch(cacheKey, rawUrl) {
    if (!cacheKey || !rawUrl || corsBlocked || failedKeys.has(cacheKey)) return null;
    if (entries.has(cacheKey) || inFlight.has(cacheKey)) return entries.get(cacheKey)?.blobUrl || null;
    if (!fetchFn) return null;

    const controller = AbortCtrl ? new AbortCtrl() : { signal: undefined, abort() { this._aborted = true; } };
    inFlight.set(cacheKey, controller);
    try {
      const res = await fetchFn(rawUrl, controller.signal ? { signal: controller.signal } : undefined);
      if (!res || !res.ok) throw new Error(`HTTP ${res?.status || 0}`);
      const blob = await res.blob();
      const blobUrl = createUrl(blob);
      if (!blobUrl) return null;
      if (controller.signal?.aborted || controller._aborted) {
        revokeUrl(blobUrl);
        return null;
      }
      evictOldest();
      entries.set(cacheKey, { blobUrl, rawUrl });
      return blobUrl;
    } catch (err) {
      if (err && err.name === 'AbortError') return null;
      failedKeys.add(cacheKey);
      // If fetch rejects with TypeError (typical CORS / network block), silently fall back to direct <audio> src
      if (err && err.name === 'TypeError' && typeof navigator !== 'undefined' && navigator.onLine !== false) {
        corsBlocked = true;
      }
      return null;
    } finally {
      if (inFlight.get(cacheKey) === controller) inFlight.delete(cacheKey);
    }
  }

  function getPlayableSrc(cacheKey, rawUrl) {
    const entry = entries.get(cacheKey);
    if (entry && entry.blobUrl) {
      // Refresh LRU recency
      entries.delete(cacheKey);
      entries.set(cacheKey, entry);
      return { src: entry.blobUrl, isBlob: true };
    }
    return { src: rawUrl, isBlob: false };
  }

  function hasBlob(cacheKey) {
    return entries.has(cacheKey);
  }

  function abortInFlight() {
    for (const ctrl of inFlight.values()) {
      try { ctrl.abort(); } catch {}
    }
    inFlight.clear();
  }

  function clearAll() {
    abortInFlight();
    for (const entry of entries.values()) {
      if (entry?.blobUrl) revokeUrl(entry.blobUrl);
    }
    entries.clear();
    failedKeys.clear();
  }

  return {
    prefetch,
    getPlayableSrc,
    hasBlob,
    abortInFlight,
    clearAll,
    get size() { return entries.size; },
    get inFlightCount() { return inFlight.size; },
    get corsFallbackActive() { return corsBlocked; }
  };
}

export const audioPrefetchCache = createAudioPrefetchCache({ maxEntries: 8 });

// Pure Ayah Range Queue Builder (within-page, multi-Surah page, or cross-page within same Surah; auto-normalizes reversed ranges)
export function buildAyahRangeQueue(catalog, fromKey, toKey, rangeRepeat = 1) {
  if (!Array.isArray(catalog) || !catalog.length) {
    return { queue: [], fromKey: '', toKey: '', normalized: false, rangeRepeat };
  }
  let fromIdx = catalog.findIndex(a => a.key === fromKey);
  let toIdx = catalog.findIndex(a => a.key === toKey);
  if (fromIdx < 0) fromIdx = 0;
  if (toIdx < 0) toIdx = catalog.length - 1;
  let normalized = false;
  if (fromIdx > toIdx) {
    toIdx = fromIdx;
    normalized = true;
  }
  const rep = AUDIO_RANGE_REPEATS.includes(Number(rangeRepeat)) ? Number(rangeRepeat) : 1;
  const queue = catalog.slice(fromIdx, toIdx + 1);
  return {
    queue,
    fromKey: catalog[fromIdx].key,
    toKey: catalog[toIdx].key,
    normalized,
    rangeRepeat: rep
  };
}

export function advanceRangePlayback(currentIndex, queueLength, rangeRepeat = 1, currentLoop = 1) {
  if (!queueLength || queueLength <= 0) return { done: true, nextIndex: -1, nextLoop: currentLoop };
  if (currentIndex + 1 < queueLength) {
    return { done: false, nextIndex: currentIndex + 1, nextLoop: currentLoop };
  }
  if (rangeRepeat === 0) {
    return { done: false, nextIndex: 0, nextLoop: currentLoop + 1 };
  }
  if (currentLoop < rangeRepeat) {
    return { done: false, nextIndex: 0, nextLoop: currentLoop + 1 };
  }
  return { done: true, nextIndex: -1, nextLoop: currentLoop };
}

export function buildAudioRangeCatalogForPage(pageNum, pageAyahs) {
  if (!Array.isArray(pageAyahs) || !pageAyahs.length) return [];
  const catalog = pageAyahs.map(a => ({
    key: a.key,
    surah: a.surah,
    surahName: a.surahName,
    ayah: a.ayah,
    page: Number(pageNum)
  }));
  // Extend catalog across following pages within the SAME last Surah using bundled 604-page Mushaf data
  const lastAyah = catalog[catalog.length - 1];
  const lastSurah = SURAHS.find(s => s.id === lastAyah.surah);
  if (lastSurah && audioDeps.getBundledMushafPages() && pageNum < lastSurah.end) {
    for (let p = pageNum + 1; p <= lastSurah.end; p++) {
      const tuples = audioDeps.getBundledMushafPages()[String(p)];
      if (!Array.isArray(tuples)) break;
      for (const t of tuples) {
        const sNum = Number(t[0]);
        if (sNum !== lastAyah.surah) break;
        const aNum = Number(t[1]);
        catalog.push({
          key: `${sNum}:${aNum}`,
          surah: sNum,
          surahName: lastAyah.surahName,
          ayah: aNum,
          page: p
        });
      }
    }
  }
  return catalog;
}

export function syncAudioRangeSelectors(preserveExisting = false) {
  const fromSel = document.getElementById('audioFromSelect');
  const toSel = document.getElementById('audioToSelect');
  if (!fromSel || !toSel || !audioDeps.getReaderPage() || !audioDeps.getReaderAyahs().length) return;

  const catalog = buildAudioRangeCatalogForPage(audioDeps.getReaderPage(), audioDeps.getReaderAyahs());
  audioState.catalog = catalog;

  const surahsOnPage = new Set(audioDeps.getReaderAyahs().map(a => a.surah));
  const isMultiSurah = surahsOnPage.size > 1;
  const formatOpt = (a) => {
    const base = isMultiSurah ? `${a.surahName}: ${a.ayah}` : `آية ${a.ayah}`;
    return a.page > audioDeps.getReaderPage() ? `${base} (ص ${a.page})` : base;
  };

  // "From" shows current page ayahs cleanly; "To" includes current page + same-Surah continuation
  const fromOptions = audioDeps.getReaderAyahs().map(a => `<option value="${a.key}">${escapeHtml(formatOpt({ ...a, page: audioDeps.getReaderPage() }))}</option>`).join('');
  const toOptions = catalog.map(a => `<option value="${a.key}">${escapeHtml(formatOpt(a))}</option>`).join('');
  fromSel.innerHTML = fromOptions;
  toSel.innerHTML = toOptions;

  const defaultFrom = audioDeps.getReaderAyahs()[0].key;
  const defaultTo = audioDeps.getReaderAyahs()[audioDeps.getReaderAyahs().length - 1].key;
  const validFrom = preserveExisting && audioDeps.getReaderAyahs().some(a => a.key === audioState.fromKey) ? audioState.fromKey : defaultFrom;
  const validTo = preserveExisting && catalog.some(a => a.key === audioState.toKey) ? audioState.toKey : defaultTo;

  const built = buildAyahRangeQueue(catalog, validFrom, validTo, audioState.rangeRepeat);
  audioState.fromKey = built.fromKey;
  audioState.toKey = built.toKey;
  fromSel.value = built.fromKey;
  toSel.value = built.toKey;
}

export function onAudioRangeChange(changedEnd) {
  const fromSel = document.getElementById('audioFromSelect');
  const toSel = document.getElementById('audioToSelect');
  if (!fromSel || !toSel || !audioState.catalog.length) return;

  const built = buildAyahRangeQueue(audioState.catalog, fromSel.value, toSel.value, audioState.rangeRepeat);
  audioState.fromKey = built.fromKey;
  audioState.toKey = built.toKey;
  fromSel.value = built.fromKey;
  toSel.value = built.toKey;

  audioPrefetchCache.abortInFlight();
  if (audioState.playing || audioState.loading) {
    startRangePlayback(0, 1);
  } else {
    audioState.queue = built.queue;
    audioState.queueIndex = -1;
    audioState.rangeLoop = 1;
    syncAudioBarUI();
  }
}

export function computeTahfizSeekMs(surahNum, ayahNum, timestamps, repIndex = 1) {
  const s = Number(surahNum), a = Number(ayahNum);
  const key = `${s}:${a}`;
  const seg = timestamps?.[key];
  // Basmalah polish: on repeat #1 of Ayah 1 (non-Fatihah/non-Tawbah), start from 0ms to include Basmalah;
  // on repeats #2..N, seek directly to ayah1.fromMs so Basmalah isn't repeated awkwardly.
  if (a === 1 && s !== 1 && s !== 9) {
    if ((Number(repIndex) || 1) <= 1) return 0;
    return seg ? Math.max(0, Number(seg[0]) || 0) : 0;
  }
  if (a === 1 && s === 1) return 0;
  return seg ? Math.max(0, Number(seg[0]) || 0) : 0;
}

export function stepTahfizLoop({ ayahIndex = 0, queueLength = 1, ayahRep = 1, ayahRepeat = 1, rangeLoop = 1, rangeRepeat = 1 }) {
  const maxAyahRep = Math.max(1, Number(ayahRepeat) || 1);
  const maxRangeRep = Number(rangeRepeat); // 0 = infinite
  if (ayahRep < maxAyahRep) {
    return { action: 'repeatAyah', ayahIndex, ayahRep: ayahRep + 1, rangeLoop };
  }
  if (ayahIndex + 1 < queueLength) {
    return { action: 'nextAyah', ayahIndex: ayahIndex + 1, ayahRep: 1, rangeLoop };
  }
  if (maxRangeRep === 0 || rangeLoop < maxRangeRep) {
    return { action: 'repeatRange', ayahIndex: 0, ayahRep: 1, rangeLoop: rangeLoop + 1 };
  }
  return { action: 'done', ayahIndex, ayahRep, rangeLoop };
}

export function onAudioAyahRepeatChange(val) {
  const n = Number(val);
  const safe = AUDIO_AYAH_REPEATS.includes(n) ? n : 1;
  state.settings.audioRepeat = safe;
  audioState.repeatLeft = safe;
  audioState.ayahRepIndex = 1;
  saveState();
  syncAudioBarUI();
  if (audioState.mode === 'range' && (audioState.playing || audioState.loading) && audioState.queue.length) {
    startRangePlayback(Math.max(0, audioState.queueIndex), audioState.rangeLoop);
  }
  audioDeps.haptic(6);
}

export function onAudioRangeRepeatChange(val) {
  const n = Number(val);
  audioState.rangeRepeat = AUDIO_RANGE_REPEATS.includes(n) ? n : 1;
  if (audioState.playing) prefetchUpcomingQueueAyahs();
  syncAudioBarUI();
  audioDeps.haptic(6);
}

export function cycleAudioRangeRepeat() {
  const idx = AUDIO_RANGE_REPEATS.indexOf(Number(audioState.rangeRepeat));
  onAudioRangeRepeatChange(AUDIO_RANGE_REPEATS[(idx + 1) % AUDIO_RANGE_REPEATS.length]);
}

export function getTargetAudioSurah() {
  if (audioState.fromKey && typeof audioState.fromKey === 'string') {
    const s = Number(audioState.fromKey.split(':')[0]);
    if (Number.isInteger(s) && s >= 1 && s <= 114) return s;
  }
  return audioDeps.getReaderAyahs()[0]?.surah || getSurahsForPage(audioDeps.getReaderPage() || 1)[0]?.id || 1;
}

export function getOfflineAudioUrls(reciterId, surah) {
  const s = Number(surah);
  return {
    metaId: `${reciterId}:${s}`,
    mp3Key: `./_offline-audio/${encodeURIComponent(reciterId)}/${s}.mp3`,
    metaKey: `./_offline-audio/${encodeURIComponent(reciterId)}/${s}.json`
  };
}

export function isSurahDownloadedOffline(reciterId, surah) {
  const { metaId } = getOfflineAudioUrls(reciterId, surah);
  return Boolean(state?.offlineAudioMeta && state.offlineAudioMeta[metaId]);
}

export function revokeOfflineAudioObjectUrl() {
  if (audioState.offlineObjectUrl) {
    try { URL.revokeObjectURL(audioState.offlineObjectUrl); } catch {}
    audioState.offlineObjectUrl = null;
  }
  audioState.offlineObjectKey = null;
}

async function matchOfflineCacheEntry(cache, key, suffix) {
  let hit = await cache.match(key, { ignoreSearch: true });
  if (hit) return hit;
  if (typeof cache.keys === 'function') {
    const allKeys = await cache.keys();
    for (let i = 0; i < allKeys.length; i++) {
      try {
        const u = new URL(allKeys[i].url);
        if (u.pathname.endsWith(suffix)) {
          hit = await cache.match(allKeys[i]);
          if (hit) return hit;
        }
      } catch {}
    }
  }
  return null;
}

export async function getOfflineSurahChapterData(reciterId, surah) {
  if (typeof caches === 'undefined') return null;
  try {
    const s = Number(surah);
    const { metaId, mp3Key, metaKey } = getOfflineAudioUrls(reciterId, s);
    const mp3Suffix = `/_offline-audio/${encodeURIComponent(reciterId)}/${s}.mp3`;
    const metaSuffix = `/_offline-audio/${encodeURIComponent(reciterId)}/${s}.json`;
    const cache = await caches.open(AUDIO_OFFLINE_CACHE);
    const [mp3Res, metaRes] = await Promise.all([
      matchOfflineCacheEntry(cache, mp3Key, mp3Suffix),
      matchOfflineCacheEntry(cache, metaKey, metaSuffix)
    ]);
    if (!mp3Res || !metaRes) return null;
    const meta = await metaRes.json();

    // Reuse existing Blob URL when replaying/seeking within the same offline Surah (zero 33MB re-read)
    let objUrl = (audioState.offlineObjectUrl && audioState.offlineObjectKey === metaId)
      ? audioState.offlineObjectUrl
      : null;
    if (!objUrl) {
      const blob = await mp3Res.blob();
      revokeOfflineAudioObjectUrl();
      objUrl = URL.createObjectURL(blob);
      audioState.offlineObjectUrl = objUrl;
      audioState.offlineObjectKey = metaId;
    }
    return {
      audioUrl: objUrl,
      timestamps: meta.timestamps || {},
      totalAyahs: Number(meta.totalAyahs) || 0,
      offline: true
    };
  } catch {
    return null;
  }
}

export async function downloadCurrentSurahAudio() {
  if (typeof caches === 'undefined') return audioDeps.showToast('المتصفح لا يدعم التخزين أوفلاين');
  if (audioState.offlineDownloading) return;
  const surah = getTargetAudioSurah();
  const reciterId = getActiveReciter();
  const chSource = getChapterAudioSource(reciterId);
  if (!chSource) return audioDeps.showToast('هذا القارئ لا يدعم تنزيل السورة الكاملة');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return audioDeps.showToast('تحتاج اتصالاً بالإنترنت لتنزيل السورة أول مرة');
  }

  const controller = new AbortController();
  audioState.offlineDownloading = { reciterId, surah, pct: 0, controller };
  renderOfflineAudioBar();

  try {
    const chData = await fetchChapterAudioData(chSource, surah);
    if (controller.signal.aborted) return;
    const res = await fetch(chData.audioUrl, { mode: 'cors', signal: controller.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);

    const totalLen = Number(res.headers.get('content-length')) || 0;
    let blob;
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const chunks = [];
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.byteLength;
        if (audioState.offlineDownloading) {
          audioState.offlineDownloading.pct = totalLen > 0 ? Math.min(99, Math.round((received / totalLen) * 100)) : 50;
          renderOfflineAudioBar();
        }
      }
      blob = new Blob(chunks, { type: res.headers.get('content-type') || 'audio/mpeg' });
    } else {
      blob = await res.blob();
    }

    const { metaId, mp3Key, metaKey } = getOfflineAudioUrls(reciterId, surah);
    const cache = await caches.open(AUDIO_OFFLINE_CACHE);
    await cache.put(mp3Key, new Response(blob, { headers: { 'Content-Type': blob.type || 'audio/mpeg' } }));
    await cache.put(metaKey, new Response(JSON.stringify({
      reciterId,
      surah,
      totalAyahs: chData.totalAyahs,
      timestamps: chData.timestamps
    }), { headers: { 'Content-Type': 'application/json' } }));

    if (!state.offlineAudioMeta) state.offlineAudioMeta = {};
    state.offlineAudioMeta[metaId] = {
      reciterId,
      surah,
      sizeBytes: blob.size,
      downloadedAt: todayStr()
    };
    saveState();
    audioState.offlineDownloading = null;
    renderOfflineAudioBar();
    renderOfflineAudioManager();
    audioDeps.haptic(14);
    audioDeps.showToast(`تم حفظ سورة ${getSurahName(surah)} أوفلاين (${(blob.size / 1048576).toFixed(1)} م.ب) ✓`);
  } catch (err) {
    const aborted = err && err.name === 'AbortError';
    audioState.offlineDownloading = null;
    renderOfflineAudioBar();
    if (aborted) audioDeps.showToast('تم إلغاء التنزيل');
    else audioDeps.showToast('تعذر تنزيل التلاوة (قد يمنع الخادم التحميل المباشر — البث المباشر يعمل)');
  }
}

export function cancelOfflineAudioDownload() {
  if (audioState.offlineDownloading?.controller) {
    try { audioState.offlineDownloading.controller.abort(); } catch {}
  }
  audioState.offlineDownloading = null;
  renderOfflineAudioBar();
}

export async function deleteOfflineSurahAudio(reciterId, surah) {
  const { metaId, mp3Key, metaKey } = getOfflineAudioUrls(reciterId, surah);
  try {
    if (typeof caches !== 'undefined') {
      const cache = await caches.open(AUDIO_OFFLINE_CACHE);
      await Promise.all([cache.delete(mp3Key), cache.delete(metaKey)]);
    }
  } catch {}
  if (state.offlineAudioMeta) delete state.offlineAudioMeta[metaId];
  saveState();
  renderOfflineAudioBar();
  renderOfflineAudioManager();
  audioDeps.showToast(`تم حذف سورة ${getSurahName(surah)} من التلاوات المحفوظة`);
}

export async function clearAllOfflineSurahAudio() {
  try {
    if (typeof caches !== 'undefined') await caches.delete(AUDIO_OFFLINE_CACHE);
  } catch {}
  state.offlineAudioMeta = {};
  saveState();
  renderOfflineAudioBar();
  renderOfflineAudioManager();
  audioDeps.showToast('تم حذف جميع التلاوات المحفوظة أوفلاين');
}

export function renderOfflineAudioBar() {
  const host = document.getElementById('audioOfflineRow');
  if (!host) return;
  const surah = getTargetAudioSurah();
  const sName = getSurahName(surah);
  const reciterId = getActiveReciter();
  const dl = audioState.offlineDownloading;
  if (dl && dl.reciterId === reciterId && dl.surah === surah) {
    host.innerHTML = `
      <span class="audio-offline-pill">جاري تنزيل ${escapeHtml(sName)} ${dl.pct}%</span>
      <button type="button" class="btn btn-outline btn-sm" style="min-height:32px;padding:3px 7px;" onclick="cancelOfflineAudioDownload()">إلغاء</button>
    `;
    return;
  }
  const { metaId } = getOfflineAudioUrls(reciterId, surah);
  const meta = state.offlineAudioMeta?.[metaId];
  if (meta) {
    const mb = Math.max(0.1, (Number(meta.sizeBytes) || 0) / 1048576).toFixed(1);
    host.innerHTML = `
      <span class="audio-offline-pill">✓ ${escapeHtml(sName)} أوفلاين (${mb} م.ب)</span>
      <button type="button" class="btn btn-outline btn-sm" style="min-height:32px;padding:3px 7px;" onclick="deleteOfflineSurahAudio('${escapeAttr(reciterId)}', ${surah})" aria-label="حذف التلاوة المحفوظة لسورة ${escapeAttr(sName)}" title="حذف من التخزين أوفلاين">×</button>
    `;
  } else {
    host.innerHTML = `<button type="button" class="audio-chip" onclick="downloadCurrentSurahAudio()" title="تنزيل سورة ${escapeAttr(sName)} للاستماع بدون إنترنت">⬇ تنزيل سورة ${escapeHtml(sName)}</button>`;
  }
}

export async function playSavedOfflineSurah(surahNumber, reciterId) {
  const sNum = Number(surahNumber);
  if (!Number.isInteger(sNum) || sNum < 1 || sNum > 114) return;
  const surahs = getSurahsTable();
  const surahObj = surahs.find(s => Number(s.id) === sNum);
  if (!surahObj) return;

  // 1. Synchronous iOS Safari unlock BEFORE any await (stop active audio first so openPageReader won't reset src)
  if (audioState.playing || audioState.loading) stopAudioPlayback();
  unlockAudioForIOS();

  // 2. Sync active reciter to the exact downloaded reciter
  if (reciterId && getRecitersTable().some(r => r.id === reciterId)) {
    state.settings.reciter = reciterId;
    saveState();
  }
  clearChapterEndTimer();
  audioPrefetchCache.clearAll();
  const activeRec = getActiveReciter();
  document.querySelectorAll('#reciterSelect, .ayah-reciter-select').forEach(el => {
    if (el.value !== activeRec) el.value = activeRec;
  });

  // 3. Switch to Tab 1 (Mushaf) and navigate to the canonical starting page of this Surah
  let targetPage = Number(surahObj.start) || 1;
  await audioDeps.openPageReader(targetPage);
  let pageAyahs = audioDeps.getReaderAyahs();
  if (!pageAyahs.some(a => Number(a.surah) === sNum && Number(a.ayah) === 1) && targetPage < 604) {
    targetPage += 1;
    await audioDeps.openPageReader(targetPage);
    pageAyahs = audioDeps.getReaderAyahs();
  }
  if (!pageAyahs.length) {
    audioDeps.showToast('تعذر فتح صفحة السورة');
    return;
  }

  // 4. Open audio bar & select the complete Surah range starting from Ayah 1
  if (audioDeps.getReaderActiveTjRule()) audioDeps.closeTajweedExplain();
  if (audioDeps.getReaderSelectedKey()) audioDeps.closeAyahEditor();
  audioState.barOpen = true;
  if (!audioDeps.isDesktopDrawerMode()) audioDeps.setReaderMobileTray('audio');
  syncAudioRangeSelectors(false);

  const surahItems = audioState.catalog.filter(a => Number(a.surah) === sNum);
  if (surahItems.length) {
    const built = buildAyahRangeQueue(
      audioState.catalog,
      surahItems[0].key,
      surahItems[surahItems.length - 1].key,
      audioState.rangeRepeat
    );
    audioState.fromKey = built.fromKey;
    audioState.toKey = built.toKey;
    audioState.queue = built.queue;
    const fromSel = document.getElementById('audioFromSelect');
    const toSel = document.getElementById('audioToSelect');
    if (fromSel) fromSel.value = built.fromKey;
    if (toSel) toSel.value = built.toKey;
  }

  audioDeps.syncMobileFloatingHud();
  syncAudioBarUI();
  audioDeps.haptic(10);

  // 5. Start playback cleanly through existing offline Blob URL + cached timestamps path
  startRangePlayback(0, 1);
}

export function renderOfflineAudioManager() {
  const host = document.getElementById('offlineAudioManagerBody');
  const pill = document.getElementById('offlineAudioSummaryPill');
  const reciterRe = /^[A-Za-z0-9_-]{2,64}$/;
  const entries = Object.values(state.offlineAudioMeta || {}).filter(e =>
    e && typeof e === 'object' && !Array.isArray(e) &&
    typeof e.reciterId === 'string' && reciterRe.test(e.reciterId) &&
    Number.isInteger(Number(e.surah)) && Number(e.surah) >= 1 && Number(e.surah) <= 114
  );
  const totalBytes = entries.reduce((sum, e) => sum + (Number(e.sizeBytes) || 0), 0);
  const totalMb = (totalBytes / 1048576).toFixed(1);
  if (pill) {
    if (!entries.length) pill.textContent = 'لا توجد تلاوات محفوظة';
    else if (entries.length === 1) pill.textContent = `سورة واحدة · ${totalMb} م.ب`;
    else if (entries.length === 2) pill.textContent = `سورتان · ${totalMb} م.ب`;
    else if (entries.length <= 10) pill.textContent = `${entries.length} سور · ${totalMb} م.ب`;
    else pill.textContent = `${entries.length} سورة · ${totalMb} م.ب`;
  }
  if (!host) return;
  if (!entries.length) {
    host.innerHTML = `<p class="help-text" style="margin:0;">لم يتم تنزيل أي سورة أوفلاين بعد. افتح شريط «استماع» في المصحف واضغط «⬇ تنزيل السورة».</p>`;
    return;
  }
  host.innerHTML = `
    <div class="storage-meta">المحفوظ أوفلاين: <b>${entries.length}</b> سورة · الإجمالي: <b>${totalMb} م.ب</b></div>
    <div class="offline-audio-list">
      ${entries.map(e => {
        const safeReciter = e.reciterId;
        const recName = getRecitersTable().find(r => r.id === safeReciter)?.name || safeReciter;
        const mb = Math.max(0.1, (Number(e.sizeBytes) || 0) / 1048576).toFixed(1);
        const sNum = Number(e.surah);
        const sName = getSurahName(sNum);
        return `
          <div class="offline-audio-row">
            <div class="offline-audio-meta">
              <div class="offline-audio-title">سورة ${escapeHtml(sName)} (${mb} م.ب)</div>
              <div class="offline-audio-sub">${escapeHtml(recName)}</div>
            </div>
            <div class="offline-audio-actions">
              <button type="button" class="btn btn-primary btn-sm offline-audio-play-btn" onclick="playSavedOfflineSurah(${sNum}, '${escapeAttr(safeReciter)}')" aria-label="تشغيل سورة ${escapeAttr(sName)} أوفلاين">▶ تشغيل</button>
              <button type="button" class="btn btn-danger btn-sm" onclick="deleteOfflineSurahAudio('${escapeAttr(safeReciter)}', ${sNum})" aria-label="حذف سورة ${escapeAttr(sName)} من التلاوات المحفوظة">حذف</button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
    <button type="button" class="btn btn-outline btn-sm" onclick="clearAllOfflineSurahAudio()">حذف جميع التلاوات المحفوظة</button>
  `;
}

export function buildReciterOptionsHtml() {
  const active = getActiveReciter();
  return getRecitersTable().map(r => `<option value="${r.id}" ${r.id === active ? 'selected' : ''}>${escapeHtml(r.name)}</option>`).join('');
}

export function initReciterSelect() {
  const sel = document.getElementById('reciterSelect');
  if (!sel) return;
  sel.innerHTML = buildReciterOptionsHtml();
  sel.value = getActiveReciter();
  syncAudioBarUI();
}

export function syncMediaSession(item) {
  try {
    if (!('mediaSession' in navigator)) return;
    if (!item) {
      navigator.mediaSession.playbackState = 'none';
      return;
    }
    if (typeof MediaMetadata !== 'undefined') {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `سورة ${item.surahName} — آية ${item.ayah}`,
        artist: getActiveReciterName(),
        album: 'أتقن — مقياس حفظ القرآن',
        artwork: [
          { src: './assets/icon-192.png?v=2', sizes: '192x192', type: 'image/png' },
          { src: './assets/icon.png?v=2', sizes: '512x512', type: 'image/png' }
        ]
      });
    }
    navigator.mediaSession.playbackState = audioState.playing ? 'playing' : 'paused';
    const handlers = [
      ['play', () => { if (!audioState.playing) toggleAudioPlay(); }],
      ['pause', () => { if (audioState.playing) toggleAudioPlay(); }],
      ['previoustrack', () => stepAudioAyah(-1)],
      ['nexttrack', () => stepAudioAyah(1)],
      ['stop', () => stopAudioPlayback()]
    ];
    handlers.forEach(([act, fn]) => {
      try { navigator.mediaSession.setActionHandler(act, fn); } catch {}
    });
  } catch {}
}

export function syncAudioBarUI() {
  const bar = document.getElementById('readerAudioBar');
  const mini = document.getElementById('readerAudioMini');
  const miniPlayBtn = document.getElementById('audioMiniPlayBtn');
  const miniStatusEl = document.getElementById('audioMiniStatusText');
  const toggleBtn = document.getElementById('btnAudioToggle');
  const playBtn = document.getElementById('audioPlayBtn');
  const statusEl = document.getElementById('audioStatusText');
  const repBtn = document.getElementById('audioRepeatBtn');
  const rangeRepBtn = document.getElementById('audioRangeRepeatBtn');
  const spdBtn = document.getElementById('audioSpeedBtn');
  const activeRec = getActiveReciter();
  const hasDetailPanel = Boolean(audioDeps.getReaderSelectedKey() || audioDeps.getReaderActiveTjRule());

  if (bar) bar.style.display = (audioState.barOpen && !hasDetailPanel) ? 'flex' : 'none';
  if (mini) mini.style.display = (audioState.barOpen && hasDetailPanel) ? 'flex' : 'none';
  if (toggleBtn) {
    toggleBtn.classList.toggle('btn-audio-on', audioState.barOpen || audioState.playing);
    toggleBtn.textContent = audioState.playing ? '⏸ استماع' : 'استماع';
  }
  const mAudioBtn = document.getElementById('mobileAudioTrayBtn');
  if (mAudioBtn) {
    mAudioBtn.classList.toggle('is-active', (!audioDeps.isDesktopDrawerMode() && audioDeps.getReaderMobileTray() === 'audio') || audioState.playing);
    mAudioBtn.setAttribute('aria-expanded', (!audioDeps.isDesktopDrawerMode() && audioDeps.getReaderMobileTray() === 'audio') ? 'true' : 'false');
  }
  const playSymbol = audioState.loading ? '…' : (audioState.playing ? '⏸' : '▶');
  if (playBtn) playBtn.textContent = playSymbol;
  if (miniPlayBtn) miniPlayBtn.textContent = playSymbol;
  document.querySelectorAll('#reciterSelect, .ayah-reciter-select').forEach(el => {
    if (el.value !== activeRec) el.value = activeRec;
  });

  const rep = state.settings.audioRepeat !== undefined ? Number(state.settings.audioRepeat) : 1;
  const ayahSel = document.getElementById('audioAyahRepeatSelect');
  if (ayahSel && ayahSel.value !== String(rep)) ayahSel.value = String(rep);
  const rRep = Number(audioState.rangeRepeat);
  const rangeSel = document.getElementById('audioRangeRepeatSelect');
  if (rangeSel && rangeSel.value !== String(rRep)) rangeSel.value = String(rRep);

  const liveBadge = document.getElementById('audioRepeatLiveBadge');
  if (liveBadge) {
    const showBadge = audioState.playing && (rep > 1 || rRep !== 1);
    if (showBadge) {
      const parts = [];
      if (rep > 1) {
        const curRep = audioState.engine === 'chapter'
          ? Math.min(rep, audioState.ayahRepIndex || 1)
          : Math.min(rep, Math.max(1, rep - (audioState.repeatLeft || 1) + 1));
        parts.push(`الآية ${curRep}/${rep}`);
      }
      if (audioState.mode === 'range' && rRep !== 1) {
        parts.push(`المقطع ${audioState.rangeLoop}/${rRep === 0 ? '∞' : rRep}`);
      }
      liveBadge.textContent = parts.join(' · ');
      liveBadge.style.display = parts.length ? 'inline-flex' : 'none';
    } else {
      liveBadge.style.display = 'none';
    }
  }
  renderOfflineAudioBar();
  const spd = Number(state.settings.audioSpeed) || 1;
  if (spdBtn) {
    spdBtn.textContent = `${spd}x`;
    spdBtn.classList.toggle('active', spd !== 1);
  }

  if (statusEl) {
    const curItem = audioState.mode === 'range'
      ? audioState.queue[audioState.queueIndex]
      : audioDeps.getReaderAyahs().find(x => x.key === audioState.ayahKey);

    if (audioState.loading) {
      statusEl.textContent = curItem ? `جاري تحميل آية ${curItem.ayah}...` : 'جاري تحميل التلاوة...';
    } else if (audioState.playing && curItem) {
      let loopTxt = '';
      if (audioState.mode === 'range') {
        if (rRep === 0) loopTxt = ` · تكرار ${audioState.rangeLoop}/∞`;
        else if (rRep > 1) loopTxt = ` · تكرار ${audioState.rangeLoop}/${rRep}`;
      } else if (rep === 0) {
        loopTxt = ' · تكرار مستمر';
      } else if (rep > 1) {
        loopTxt = ` · متبقٍ ${audioState.repeatLeft}`;
      }
      statusEl.textContent = `آية ${curItem.ayah} (${curItem.surahName})${loopTxt}`;
    } else if (audioState.ayahKey && curItem) {
      statusEl.textContent = `متوقف مؤقتاً: آية ${curItem.ayah} (${curItem.surahName})`;
    } else {
      statusEl.textContent = audioDeps.getReaderPage() ? `جاهز لتلاوة صفحة ${audioDeps.getReaderPage()}` : 'جاهز للتلاوة';
    }
    if (miniStatusEl) miniStatusEl.textContent = statusEl.textContent;
  }
}

export function expandAudioFromMini() {
  if (audioDeps.getReaderActiveTjRule()) audioDeps.closeTajweedExplain();
  if (audioDeps.getReaderSelectedKey()) audioDeps.closeAyahEditor();
  audioState.barOpen = true;
  syncAudioBarUI();
}

export function updatePlayingAyahHighlight() {
  if (typeof document === 'undefined') return;
  // Clear any stale playing-ayah highlight across ALL carousel slots (prev, curr, next)
  document.querySelectorAll('.mushaf-slot-sheet .ayah-span.playing-ayah, #mushafSheet .ayah-span.playing-ayah')
    .forEach(el => el.classList.remove('playing-ayah'));
  if (!audioState.ayahKey || audioState.page !== audioDeps.getReaderPage()) return;
  // Strictly scope active audio highlight to [data-slot="curr"]
  const currSheet = document.querySelector('#mushafCarouselTrack > .mushaf-slot[data-slot="curr"] .mushaf-slot-sheet')
    || document.getElementById('mushafSheet');
  if (!currSheet) return;
  const escapedKey = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(audioState.ayahKey) : audioState.ayahKey;
  const targets = currSheet.querySelectorAll(`.ayah-span[data-key="${escapedKey}"]`);
  if (targets.length) {
    targets.forEach(el => el.classList.add('playing-ayah'));
    if (typeof targets[0].scrollIntoView === 'function' && document.body?.classList?.contains('mushaf-manual-zoom')) {
      targets[0].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }
}

export function prefetchUpcomingQueueAyahs() {
  if (audioState.mode !== 'range' || !audioState.queue.length || audioState.queueIndex < 0) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const rec = getActiveReciter();
  const len = audioState.queue.length;
  let simIdx = audioState.queueIndex;
  let simLoop = audioState.rangeLoop;
  for (let step = 0; step < 2; step++) {
    const nxt = advanceRangePlayback(simIdx, len, audioState.rangeRepeat, simLoop);
    if (nxt.done) break;
    simIdx = nxt.nextIndex;
    simLoop = nxt.nextLoop;
    const item = audioState.queue[simIdx];
    if (!item) break;
    const cacheKey = `${rec}/${item.key}`;
    audioPrefetchCache.prefetch(cacheKey, getAyahAudioUrl(item.surah, item.ayah, rec));
  }
}

export async function turnReaderPageForAudio(targetPage) {
  const p = Number(targetPage);
  const curP = audioDeps.getReaderPage();
  if (!curP || !isPageNumber(p) || p === curP) return;
  try {
    const ayahs = await audioDeps.fetchQuranPage(p);
    if (!ayahs || !ayahs.length) return;
    if (!isDemoMode) saveLastReadPage(p);
    audioDeps.applyAudioTurnedPage(p, ayahs);
    updatePlayingAyahHighlight();
  } catch {}
}

export function _playAyahInternal(surah, ayah, key, mode, pageNum, resetRepeat = true) {
  const rep = state.settings.audioRepeat !== undefined ? Number(state.settings.audioRepeat) : 1;
  const spd = Number(state.settings.audioSpeed) || 1;
  const rec = getActiveReciter();
  const cacheKey = `${rec}/${key}`;
  const rawUrl = getAyahAudioUrl(surah, ayah, rec);

  if (typeof navigator !== 'undefined' && navigator.onLine === false && !audioPrefetchCache.hasBlob(cacheKey)) {
    audioState.loading = false;
    audioState.playing = false;
    syncAudioBarUI();
    audioDeps.syncWakeLock();
    audioDeps.showToast('التلاوة الصوتية تحتاج اتصالاً بالإنترنت — النص متاح أوفلاين');
    return;
  }

  const mySeq = ++audioState.seqId;
  audioState.mode = mode;
  audioState.page = pageNum;
  audioState.ayahKey = key;
  audioState.ayahIndex = (pageNum === audioDeps.getReaderPage() && audioDeps.getReaderAyahs().length)
    ? audioDeps.getReaderAyahs().findIndex(a => a.key === key)
    : -1;
  if (resetRepeat) audioState.repeatLeft = rep;
  audioState.loading = true;
  audioState.playing = false;

  if (audioDeps.getReaderPage() && pageNum && pageNum !== audioDeps.getReaderPage() && mode === 'range') {
    turnReaderPageForAudio(pageNum);
  }

  const playable = audioPrefetchCache.getPlayableSrc(cacheKey, rawUrl);
  quranAudio.pause();
  quranAudio.muted = false;
  quranAudio.src = playable.src;
  quranAudio.playbackRate = spd;
  syncAudioBarUI();
  updatePlayingAyahHighlight();

  const curItem = (mode === 'range' && audioState.queue[audioState.queueIndex]) || {
    key, surah, ayah, surahName: getSurahName(surah), page: pageNum
  };

  quranAudio.play().then(() => {
    if (audioState.seqId !== mySeq) return;
    audioState.loading = false;
    audioState.playing = true;
    syncAudioBarUI();
    audioDeps.syncWakeLock();
    syncMediaSession(curItem);
    prefetchUpcomingQueueAyahs();
  }).catch((err) => {
    if (audioState.seqId !== mySeq) return;
    if (err && err.name === 'AbortError') return;
    // If blob URL failed unexpectedly, retry once with direct rawUrl
    if (playable.isBlob && quranAudio.src !== rawUrl) {
      quranAudio.src = rawUrl;
      quranAudio.playbackRate = spd;
      quranAudio.play().then(() => {
        if (audioState.seqId !== mySeq) return;
        audioState.loading = false;
        audioState.playing = true;
        syncAudioBarUI();
        audioDeps.syncWakeLock();
        syncMediaSession(curItem);
      }).catch(() => {
        if (audioState.seqId !== mySeq) return;
        audioState.loading = false;
        audioState.playing = false;
        syncAudioBarUI();
        audioDeps.syncWakeLock();
        audioDeps.showToast('تعذر تشغيل التلاوة — تحقق من الاتصال بالإنترنت');
      });
      return;
    }
    audioState.loading = false;
    audioState.playing = false;
    syncAudioBarUI();
    audioDeps.syncWakeLock();
    audioDeps.showToast(typeof navigator !== 'undefined' && navigator.onLine === false
      ? 'التلاوة الصوتية تحتاج اتصالاً بالإنترنت — النص متاح أوفلاين'
      : 'تعذر تشغيل التلاوة — تحقق من الاتصال بالإنترنت');
  });
}

// === HYBRID CHAPTER AUDIO ENGINE (FULL-SURAH MP3 + TIMESTAMPS FOR TRUE WASL, WITH EVERYAYAH FALLBACK) ===
const CHAPTER_META_CACHE_MAX = 20;
const chapterAudioMetaCache = new Map(); // `${provider}:${chapterReciterId}:${surah}` -> { audioUrl, timestamps, totalAyahs }

export function getChapterAudioSource(reciterId = null) {
  const id = reciterId || getActiveReciter();
  const rec = getRecitersTable().find(r => r.id === id);
  if (!rec || !Number.isInteger(rec.chapterReciterId)) return null;
  const provider = rec.chapterProvider || 'qurancom';
  if (provider === 'mp3quran' && !rec.chapterBaseUrl) return null;
  return {
    provider,
    chapterReciterId: rec.chapterReciterId,
    baseUrl: rec.chapterBaseUrl || null
  };
}

export function getChapterReciterId(reciterId = null) {
  const src = getChapterAudioSource(reciterId);
  return src ? src.chapterReciterId : null;
}

// Normalize MP3Quran API v3 `ayat_timing` records ({ ayah, start_time, end_time } in ms).
// Ignores ayah === 0 (Basmalah entry) so computeChunkStartMs starts at 0ms while Ayah 1 stays highlighted.
export function normalizeMp3QuranTimings(surahNum, rawList, baseUrl) {
  const s = Number(surahNum);
  if (!Number.isInteger(s) || s < 1 || s > 114) return null;
  if (!Array.isArray(rawList) || !rawList.length) return null;
  if (typeof baseUrl !== 'string' || !baseUrl.trim()) return null;

  const timestamps = Object.create(null);
  let count = 0;
  for (let i = 0; i < rawList.length; i++) {
    const t = rawList[i];
    if (!t) continue;
    const ayah = Number(t.ayah);
    if (!Number.isInteger(ayah) || ayah <= 0) continue; // Ignore ayah === 0 (Basmalah) and invalid keys
    const startMs = Number(t.start_time);
    const endMs = Number(t.end_time);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs < 0 || endMs <= startMs) continue;
    timestamps[`${s}:${ayah}`] = [startMs, endMs];
    count++;
  }
  if (!count) return null;

  const cleanBase = baseUrl.replace(/\/+$/, '');
  const audioUrl = `${cleanBase}/${String(s).padStart(3, '0')}.mp3`;
  return { audioUrl, timestamps, totalAyahs: count };
}

export function chunkRangeBySurah(queue) {
  if (!Array.isArray(queue) || !queue.length) return [];
  const chunks = [];
  let cur = null;
  queue.forEach((item, idx) => {
    if (!cur || cur.surah !== item.surah) {
      cur = {
        surah: item.surah,
        surahName: item.surahName,
        fromAyah: item.ayah,
        toAyah: item.ayah,
        startIndex: idx,
        endIndex: idx,
        items: [item]
      };
      chunks.push(cur);
    } else {
      cur.toAyah = item.ayah;
      cur.endIndex = idx;
      cur.items.push(item);
    }
  });
  return chunks;
}

export function validateChapterTimestamps(chunkItems, timestampsMap) {
  if (!Array.isArray(chunkItems) || !chunkItems.length || !timestampsMap) return false;
  for (let i = 0; i < chunkItems.length; i++) {
    const entry = timestampsMap[chunkItems[i].key];
    if (!Array.isArray(entry) || entry.length < 2) return false;
    const [fromMs, toMs] = entry;
    if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs <= fromMs) return false;
  }
  return true;
}

// When starting from Ayah 1 of any Surah other than Al-Fatihah (1) and At-Tawbah (9),
// start at 0ms so the Basmalah plays naturally while Ayah 1 stays highlighted cleanly.
export function computeChunkStartMs(surahNum, firstAyahNum, timestampsMap) {
  const s = Number(surahNum);
  const a = Number(firstAyahNum);
  if (a === 1 && s !== 1 && s !== 9) return 0;
  const entry = timestampsMap?.[`${s}:${a}`];
  return Array.isArray(entry) ? Math.max(0, Number(entry[0]) || 0) : 0;
}

// Never clip the final syllable of the last ayah in a range:
// - If ending on the Surah's last ayah, wait for the native `ended` event.
// - If mid-Surah, stop at `toMs` (plus a safe tail pad up to 100ms only if silence separates it from the next ayah).
export function computeChunkEndSpec(chunk, timestampsMap, totalSurahAyahs = 0) {
  const lastKey = `${chunk.surah}:${chunk.toAyah}`;
  const entry = timestampsMap?.[lastKey];
  if (!Array.isArray(entry)) return { waitForNativeEnded: true, stopAtMs: null };
  const toMs = Number(entry[1]);
  const nextKey = `${chunk.surah}:${chunk.toAyah + 1}`;
  const nextEntry = timestampsMap?.[nextKey];
  const isEndOfSurah = !nextEntry || (totalSurahAyahs > 0 && chunk.toAyah >= totalSurahAyahs);
  if (isEndOfSurah) {
    return { waitForNativeEnded: true, stopAtMs: null };
  }
  const nextFromMs = Number(nextEntry[0]);
  const gap = nextFromMs - toMs;
  const pad = gap > 30 ? Math.min(100, gap - 20) : 0;
  return { waitForNativeEnded: false, stopAtMs: toMs + pad };
}

export function resolveAyahFromTimestamp(chunkItems, timestampsMap, currentTimeMs) {
  if (!Array.isArray(chunkItems) || !chunkItems.length || !timestampsMap) return null;
  const firstEntry = timestampsMap[chunkItems[0].key];
  if (Array.isArray(firstEntry) && currentTimeMs < firstEntry[0]) {
    // During Basmalah lead-in (0 .. firstFromMs), keep Ayah 1 highlighted cleanly
    return { item: chunkItems[0], offsetInChunk: 0 };
  }
  for (let i = 0; i < chunkItems.length; i++) {
    const entry = timestampsMap[chunkItems[i].key];
    if (Array.isArray(entry) && currentTimeMs >= entry[0] && currentTimeMs < entry[1]) {
      return { item: chunkItems[i], offsetInChunk: i };
    }
  }
  // Fallback: last ayah whose start <= currentTimeMs
  let chosen = 0;
  for (let i = 0; i < chunkItems.length; i++) {
    const entry = timestampsMap[chunkItems[i].key];
    if (Array.isArray(entry) && currentTimeMs >= entry[0]) chosen = i;
  }
  return { item: chunkItems[chosen], offsetInChunk: chosen };
}

export function shouldUseChapterAudio(reciterId, perAyahRepeat = 1) {
  return getChapterAudioSource(reciterId) !== null && Number(perAyahRepeat) === 1;
}

export async function fetchChapterAudioData(sourceOrId, surahNum) {
  const src = (sourceOrId && typeof sourceOrId === 'object')
    ? sourceOrId
    : { provider: 'qurancom', chapterReciterId: Number(sourceOrId), baseUrl: null };
  const cacheKey = `${src.provider}:${src.chapterReciterId}:${surahNum}`;
  if (chapterAudioMetaCache.has(cacheKey)) {
    const hit = chapterAudioMetaCache.get(cacheKey);
    chapterAudioMetaCache.delete(cacheKey);
    chapterAudioMetaCache.set(cacheKey, hit);
    return hit;
  }

  let data;
  if (src.provider === 'mp3quran') {
    const url = `https://www.mp3quran.net/api/v3/ayat_timing?surah=${surahNum}&read=${src.chapterReciterId}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    data = normalizeMp3QuranTimings(surahNum, json, src.baseUrl);
    if (!data) throw new Error('Missing or invalid MP3Quran timestamps');
  } else {
    const url = `https://api.quran.com/api/v4/chapter_recitations/${src.chapterReciterId}/${surahNum}?segments=true`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const af = json?.audio_file;
    const audioUrl = af?.audio_url;
    const rawTs = af?.timestamps;
    if (!audioUrl || !Array.isArray(rawTs) || !rawTs.length) {
      throw new Error('Missing chapter audio timestamps');
    }
    // Strip bulky word-level `segments` immediately; keep compact [fromMs, toMs] map
    const timestamps = Object.create(null);
    let count = 0;
    for (let i = 0; i < rawTs.length; i++) {
      const t = rawTs[i];
      if (t && t.verse_key && Number.isFinite(t.timestamp_from) && Number.isFinite(t.timestamp_to)) {
        timestamps[t.verse_key] = [Number(t.timestamp_from), Number(t.timestamp_to)];
        count++;
      }
    }
    if (!count) throw new Error('Empty chapter timestamps');
    data = { audioUrl, timestamps, totalAyahs: count };
  }

  while (chapterAudioMetaCache.size >= CHAPTER_META_CACHE_MAX) {
    const oldest = chapterAudioMetaCache.keys().next().value;
    chapterAudioMetaCache.delete(oldest);
  }
  chapterAudioMetaCache.set(cacheKey, data);
  return data;
}

export function clearChapterEndTimer() {
  if (audioState.chapterEndTimer) {
    clearTimeout(audioState.chapterEndTimer);
    audioState.chapterEndTimer = null;
  }
}

export function scheduleChapterEndTimer() {
  clearChapterEndTimer();
  if (audioState.engine !== 'chapter' || !audioState.playing) return;
  const spec = audioState.chapterEndSpec;
  if (!spec || spec.waitForNativeEnded || !Number.isFinite(spec.stopAtMs)) return;
  const currentMs = (Number(quranAudio.currentTime) || 0) * 1000;
  const spd = Number(state.settings.audioSpeed) || 1;
  const remainMs = Math.max(0, (spec.stopAtMs - currentMs) / spd);
  const mySeq = audioState.seqId;
  audioState.chapterEndTimer = setTimeout(() => {
    if (audioState.seqId !== mySeq || audioState.engine !== 'chapter' || !audioState.playing) return;
    const nowMs = (Number(quranAudio.currentTime) || 0) * 1000;
    if (nowMs + 25 < spec.stopAtMs) {
      // Audio drifted slower than wall clock (e.g. buffering); re-arm cleanly without cutting early
      scheduleChapterEndTimer();
      return;
    }
    handleChapterChunkFinished(mySeq);
  }, Math.max(20, Math.round(remainMs)));
}

export function seekAndPlayChapter(audioUrl, startMs, mySeq, curItem) {
  const spd = Number(state.settings.audioSpeed) || 1;
  const targetSec = Math.max(0, startMs / 1000);
  const sameSrc = Boolean(quranAudio.src && quranAudio.src === audioUrl && quranAudio.readyState >= 1);

  const beginPlay = () => {
    if (audioState.seqId !== mySeq) return;
    quranAudio.muted = false;
    try { quranAudio.currentTime = targetSec; } catch {}
    quranAudio.playbackRate = spd;
    quranAudio.play().then(() => {
      if (audioState.seqId !== mySeq) return;
      audioState.loading = false;
      audioState.playing = true;
      syncAudioBarUI();
      audioDeps.syncWakeLock();
      syncMediaSession(curItem);
      scheduleChapterEndTimer();
    }).catch((err) => {
      if (audioState.seqId !== mySeq) return;
      if (err && err.name === 'AbortError') return;
      if (err && err.name === 'NotAllowedError') {
        audioState.loading = false;
        audioState.playing = false;
        syncAudioBarUI();
        audioDeps.syncWakeLock();
        audioDeps.showToast('اضغط زر التشغيل مرة أخرى لبدء التلاوة');
        return;
      }
      // Silent fallback to EveryAyah Blob-prefetch queue if chapter MP3 fails
      fallbackRangeToEveryAyah(Math.max(0, audioState.queueIndex));
    });
  };

  if (sameSrc) {
    beginPlay();
    return;
  }

  quranAudio.pause();
  quranAudio.src = audioUrl;
  quranAudio.playbackRate = spd;

  const onMeta = () => {
    quranAudio.removeEventListener('loadedmetadata', onMeta);
    quranAudio.removeEventListener('error', onErr);
    beginPlay();
  };
  const onErr = () => {
    quranAudio.removeEventListener('loadedmetadata', onMeta);
    quranAudio.removeEventListener('error', onErr);
    if (audioState.seqId !== mySeq) return;
    fallbackRangeToEveryAyah(Math.max(0, audioState.queueIndex));
  };
  quranAudio.addEventListener('loadedmetadata', onMeta, { once: true });
  quranAudio.addEventListener('error', onErr, { once: true });
  try { quranAudio.load(); } catch {}
}

export function fallbackRangeToEveryAyah(startIdx) {
  clearChapterEndTimer();
  audioState.engine = 'everyayah';
  audioState.chapterChunks = [];
  audioState.chapterChunkIndex = -1;
  audioState.chapterData = null;
  audioState.chapterEndSpec = null;
  if (!audioState.queue.length) return;
  audioState.queueIndex = Math.max(0, Math.min(audioState.queue.length - 1, startIdx));
  const item = audioState.queue[audioState.queueIndex];
  _playAyahInternal(item.surah, item.ayah, item.key, 'range', item.page, true);
}

export async function playChapterChunk(chunkIdx, startOffsetInChunk = 0) {
  const chunk = audioState.chapterChunks[chunkIdx];
  if (!chunk) {
    stopAudioPlayback();
    return;
  }
  const chSource = getChapterAudioSource();
  if (!chSource) {
    fallbackRangeToEveryAyah(chunk.startIndex + startOffsetInChunk);
    return;
  }

  const mySeq = ++audioState.seqId;
  clearChapterEndTimer();
  const safeOffset = Math.max(0, Math.min(chunk.items.length - 1, startOffsetInChunk));
  const curItem = chunk.items[safeOffset];
  const perAyahRep = Math.max(1, Number(state.settings.audioRepeat) || 1);

  audioState.mode = 'range';
  audioState.engine = 'chapter';
  audioState.chapterChunkIndex = chunkIdx;
  audioState.queueIndex = chunk.startIndex + safeOffset;
  audioState.ayahKey = curItem.key;
  audioState.page = curItem.page;
  audioState.ayahRepIndex = 1;
  audioState.ayahIndex = (curItem.page === audioDeps.getReaderPage() && audioDeps.getReaderAyahs().length)
    ? audioDeps.getReaderAyahs().findIndex(a => a.key === curItem.key)
    : -1;
  audioState.loading = true;
  audioState.playing = false;

  if (audioDeps.getReaderPage() && curItem.page && curItem.page !== audioDeps.getReaderPage()) {
    turnReaderPageForAudio(curItem.page);
  }
  syncAudioBarUI();
  updatePlayingAyahHighlight();

  try {
    // Check dedicated offline Surah audio cache FIRST (works 100% in Airplane Mode!)
    let data = await getOfflineSurahChapterData(getActiveReciter(), chunk.surah);
    if (audioState.seqId !== mySeq) return;
    if (!data) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        audioState.loading = false;
        audioState.playing = false;
        audioState.ayahKey = null;
        syncAudioBarUI();
        audioDeps.syncWakeLock();
        audioDeps.showToast(`سورة ${getSurahName(chunk.surah)} غير منزّلة أوفلاين — نزّلها عند توفر الإنترنت`);
        return;
      }
      data = await fetchChapterAudioData(chSource, chunk.surah);
    }
    if (audioState.seqId !== mySeq) return;
    if (!validateChapterTimestamps(chunk.items, data.timestamps)) {
      fallbackRangeToEveryAyah(chunk.startIndex + safeOffset);
      return;
    }

    audioState.chapterData = data;
    const startMs = computeTahfizSeekMs(chunk.surah, curItem.ayah, data.timestamps, audioState.ayahRepIndex);
    audioState.chapterStartMs = computeTahfizSeekMs(chunk.surah, chunk.fromAyah, data.timestamps, 1);
    if (perAyahRep > 1) {
      const singleChunk = { surah: chunk.surah, fromAyah: curItem.ayah, toAyah: curItem.ayah };
      audioState.chapterEndSpec = computeChunkEndSpec(singleChunk, data.timestamps, data.totalAyahs);
    } else {
      audioState.chapterEndSpec = computeChunkEndSpec(chunk, data.timestamps, data.totalAyahs);
    }

    // Silently prefetch next Surah chunk's metadata if multi-Surah range
    const nextChunk = audioState.chapterChunks[chunkIdx + 1];
    if (nextChunk && !isSurahDownloadedOffline(getActiveReciter(), nextChunk.surah)) {
      fetchChapterAudioData(chSource, nextChunk.surah).catch(() => {});
    }

    seekAndPlayChapter(data.audioUrl, startMs, mySeq, curItem);
  } catch {
    if (audioState.seqId !== mySeq) return;
    fallbackRangeToEveryAyah(chunk.startIndex + safeOffset);
  }
}

export function handleChapterChunkFinished(expectedSeq) {
  if (audioState.seqId !== expectedSeq || audioState.engine !== 'chapter') return;
  clearChapterEndTimer();

  const perAyahRep = Math.max(1, Number(state.settings.audioRepeat) || 1);
  if (perAyahRep > 1 && audioState.chapterData) {
    const step = stepTahfizLoop({
      ayahIndex: audioState.queueIndex,
      queueLength: audioState.queue.length,
      ayahRep: audioState.ayahRepIndex || 1,
      ayahRepeat: perAyahRep,
      rangeLoop: audioState.rangeLoop,
      rangeRepeat: audioState.rangeRepeat
    });
    if (step.action === 'repeatAyah') {
      audioState.ayahRepIndex = step.ayahRep;
      const curItem = audioState.queue[audioState.queueIndex];
      const seekMs = computeTahfizSeekMs(curItem.surah, curItem.ayah, audioState.chapterData.timestamps, step.ayahRep);
      const singleChunk = { surah: curItem.surah, fromAyah: curItem.ayah, toAyah: curItem.ayah };
      audioState.chapterEndSpec = computeChunkEndSpec(singleChunk, audioState.chapterData.timestamps, audioState.chapterData.totalAyahs);
      syncAudioBarUI();
      try {
        quranAudio.currentTime = Math.max(0, seekMs / 1000);
        if (quranAudio.paused) quranAudio.play().catch(() => stopAudioPlayback());
        scheduleChapterEndTimer();
      } catch {
        playChapterChunk(audioState.chapterChunkIndex, audioState.queueIndex - audioState.chapterChunks[audioState.chapterChunkIndex].startIndex);
      }
      return;
    }
    if (step.action === 'nextAyah' || step.action === 'repeatRange') {
      audioState.rangeLoop = step.rangeLoop;
      audioState.ayahRepIndex = 1;
      const nextIdx = step.ayahIndex;
      const targetChunkIdx = audioState.chapterChunks.findIndex(c => nextIdx >= c.startIndex && nextIdx <= c.endIndex);
      if (targetChunkIdx === audioState.chapterChunkIndex && audioState.chapterData) {
        const chunk = audioState.chapterChunks[targetChunkIdx];
        const nextItem = chunk.items[nextIdx - chunk.startIndex];
        audioState.queueIndex = nextIdx;
        audioState.ayahKey = nextItem.key;
        audioState.page = nextItem.page;
        if (audioDeps.getReaderPage() && nextItem.page && nextItem.page !== audioDeps.getReaderPage()) turnReaderPageForAudio(nextItem.page);
        const seekMs = computeTahfizSeekMs(nextItem.surah, nextItem.ayah, audioState.chapterData.timestamps, 1);
        const singleChunk = { surah: nextItem.surah, fromAyah: nextItem.ayah, toAyah: nextItem.ayah };
        audioState.chapterEndSpec = computeChunkEndSpec(singleChunk, audioState.chapterData.timestamps, audioState.chapterData.totalAyahs);
        updatePlayingAyahHighlight();
        syncAudioBarUI();
        syncMediaSession(nextItem);
        try {
          quranAudio.currentTime = Math.max(0, seekMs / 1000);
          if (quranAudio.paused) quranAudio.play().catch(() => stopAudioPlayback());
          scheduleChapterEndTimer();
        } catch {
          playChapterChunk(targetChunkIdx, nextIdx - chunk.startIndex);
        }
        return;
      }
      playChapterChunk(Math.max(0, targetChunkIdx), nextIdx - (audioState.chapterChunks[Math.max(0, targetChunkIdx)]?.startIndex || 0));
      return;
    }
    stopAudioPlayback();
    audioDeps.showToast('انتهت تلاوة النطاق المحدد');
    return;
  }

  const nextChunkIdx = audioState.chapterChunkIndex + 1;
  if (nextChunkIdx < audioState.chapterChunks.length) {
    playChapterChunk(nextChunkIdx, 0);
    return;
  }

  // Last chunk finished -> evaluate Range Repeat (1x / 3x / 5x / ∞)
  const rep = Number(audioState.rangeRepeat);
  const shouldLoop = (rep === 0) || (audioState.rangeLoop < rep);
  if (shouldLoop) {
    audioState.rangeLoop++;
    if (audioState.chapterChunks.length === 1 && audioState.chapterData) {
      // Single-Surah instant loop: seek in place on already-buffered MP3 (zero re-download!)
      const chunk = audioState.chapterChunks[0];
      const firstItem = chunk.items[0];
      audioState.queueIndex = chunk.startIndex;
      audioState.ayahKey = firstItem.key;
      audioState.page = firstItem.page;
      if (audioDeps.getReaderPage() && firstItem.page && firstItem.page !== audioDeps.getReaderPage()) {
        turnReaderPageForAudio(firstItem.page);
      }
      updatePlayingAyahHighlight();
      syncAudioBarUI();
      syncMediaSession(firstItem);
      try {
        quranAudio.currentTime = Math.max(0, audioState.chapterStartMs / 1000);
        if (quranAudio.paused) quranAudio.play().catch(() => stopAudioPlayback());
        scheduleChapterEndTimer();
      } catch {
        playChapterChunk(0, 0);
      }
      return;
    }
    playChapterChunk(0, 0);
    return;
  }

  stopAudioPlayback();
  audioDeps.showToast('انتهت تلاوة النطاق المحدد');
}

export function onChapterTimeUpdate() {
  if (audioState.engine !== 'chapter' || !audioState.playing || !audioState.chapterData) return;
  const chunk = audioState.chapterChunks[audioState.chapterChunkIndex];
  if (!chunk) return;
  const currentMs = (Number(quranAudio.currentTime) || 0) * 1000;

  // Check mid-Surah range end boundary (backup alongside precision timer)
  const spec = audioState.chapterEndSpec;
  if (spec && !spec.waitForNativeEnded && Number.isFinite(spec.stopAtMs) && currentMs >= spec.stopAtMs) {
    handleChapterChunkFinished(audioState.seqId);
    return;
  }

  const resolved = resolveAyahFromTimestamp(chunk.items, audioState.chapterData.timestamps, currentMs);
  if (!resolved || !resolved.item) return;
  const { item, offsetInChunk } = resolved;
  if (item.key !== audioState.ayahKey) {
    audioState.ayahKey = item.key;
    audioState.page = item.page;
    audioState.queueIndex = chunk.startIndex + offsetInChunk;
    audioState.ayahIndex = (item.page === audioDeps.getReaderPage() && audioDeps.getReaderAyahs().length)
      ? audioDeps.getReaderAyahs().findIndex(a => a.key === item.key)
      : -1;
    if (audioDeps.getReaderPage() && item.page && item.page !== audioDeps.getReaderPage()) {
      turnReaderPageForAudio(item.page);
    } else {
      updatePlayingAyahHighlight();
    }
    syncAudioBarUI();
    syncMediaSession(item);
  }
}

quranAudio.addEventListener('timeupdate', onChapterTimeUpdate);

export function startRangePlayback(startIdx = 0, loopNum = 1) {
  if (!audioState.catalog.length && audioDeps.getReaderAyahs().length) {
    syncAudioRangeSelectors(true);
  }
  const built = buildAyahRangeQueue(audioState.catalog, audioState.fromKey, audioState.toKey, audioState.rangeRepeat);
  if (!built.queue.length) {
    audioDeps.showToast('انتظر تحميل آيات الصفحة أولاً');
    return;
  }
  audioState.barOpen = true;
  audioState.queue = built.queue;
  const clampedIdx = Math.max(0, Math.min(built.queue.length - 1, startIdx));
  audioState.queueIndex = clampedIdx;
  audioState.rangeLoop = loopNum;

  const perAyahRep = state.settings.audioRepeat !== undefined ? Number(state.settings.audioRepeat) : 1;
  const firstSurah = built.queue[clampedIdx]?.surah;
  const hasOffline = Boolean(firstSurah && isSurahDownloadedOffline(getActiveReciter(), firstSurah));
  const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (hasOffline || (isOfflineNow && getChapterAudioSource(getActiveReciter())) || shouldUseChapterAudio(getActiveReciter(), perAyahRep)) {
    const chunks = chunkRangeBySurah(built.queue);
    audioState.chapterChunks = chunks;
    let targetChunkIdx = 0;
    let offsetInChunk = 0;
    for (let i = 0; i < chunks.length; i++) {
      if (clampedIdx >= chunks[i].startIndex && clampedIdx <= chunks[i].endIndex) {
        targetChunkIdx = i;
        offsetInChunk = clampedIdx - chunks[i].startIndex;
        break;
      }
    }
    playChapterChunk(targetChunkIdx, offsetInChunk);
    return;
  }

  audioState.engine = 'everyayah';
  const item = audioState.queue[clampedIdx];
  _playAyahInternal(item.surah, item.ayah, item.key, 'range', item.page, true);
}

export function playSingleAyah(surah, ayah, key, openBar = true) {
  unlockAudioForIOS();
  clearChapterEndTimer();
  const sNum = Number(surah);
  const aNum = Number(ayah);
  const ayahKey = key || `${sNum}:${aNum}`;
  if (openBar && audioDeps.getReaderPage()) {
    audioState.barOpen = true;
    if (!audioDeps.isDesktopDrawerMode()) {
      audioDeps.setReaderMobileTray('audio');
      audioDeps.syncMobileFloatingHud();
    }
  }
  // If this Surah is already downloaded offline (or we are offline with a chapter reciter), play via offline Blob URL + timestamps!
  const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (isSurahDownloadedOffline(getActiveReciter(), sNum) || (isOfflineNow && getChapterAudioSource(getActiveReciter()))) {
    const singleItem = {
      key: ayahKey,
      surah: sNum,
      surahName: getSurahName(sNum),
      ayah: aNum,
      page: audioDeps.getReaderPage()
    };
    audioState.queue = [singleItem];
    audioState.queueIndex = 0;
    audioState.rangeLoop = 1;
    audioState.chapterChunks = chunkRangeBySurah([singleItem]);
    playChapterChunk(0, 0);
    return;
  }
  audioState.engine = 'everyayah';
  audioState.chapterChunks = [];
  audioState.chapterChunkIndex = -1;
  audioState.chapterData = null;
  audioState.chapterEndSpec = null;
  audioState.queue = [];
  audioState.queueIndex = -1;
  _playAyahInternal(sNum, aNum, ayahKey, 'ayah', audioDeps.getReaderPage(), true);
}

export function toggleAudioBar() {
  audioState.barOpen = !audioState.barOpen;
  if (!audioDeps.isDesktopDrawerMode()) {
    audioDeps.setReaderMobileTray(audioState.barOpen ? 'audio' : (audioDeps.getReaderMobileTray() === 'audio' ? null : audioDeps.getReaderMobileTray()));
  }
  if (audioState.barOpen) {
    if (audioDeps.getReaderActiveTjRule()) audioDeps.closeTajweedExplain();
    if (audioDeps.getReaderSelectedKey()) audioDeps.closeAyahEditor();
    if (audioDeps.getReaderAyahs().length) syncAudioRangeSelectors(true);
    audioDeps.syncMobileFloatingHud();
    syncAudioBarUI();
  } else if (audioState.playing) {
    stopAudioPlayback();
    audioDeps.syncMobileFloatingHud();
  } else {
    audioDeps.syncMobileFloatingHud();
    syncAudioBarUI();
  }
}

export function toggleAudioPlay() {
  if (audioState.playing) {
    clearChapterEndTimer();
    quranAudio.pause();
    audioState.playing = false;
    audioState.loading = false;
    syncAudioBarUI();
    audioDeps.syncWakeLock();
    syncMediaSession(audioState.queue[audioState.queueIndex] || null);
    return;
  }
  if (audioState.ayahKey && quranAudio.src && !quranAudio.src.startsWith('data:audio/wav')) {
    const mySeq = ++audioState.seqId;
    quranAudio.muted = false;
    quranAudio.playbackRate = Number(state.settings.audioSpeed) || 1;
    quranAudio.play().then(() => {
      _iosAudioUnlocked = true;
      if (audioState.seqId !== mySeq) return;
      audioState.playing = true;
      syncAudioBarUI();
      audioDeps.syncWakeLock();
      syncMediaSession(audioState.queue[audioState.queueIndex] || null);
      if (audioState.engine === 'chapter') scheduleChapterEndTimer();
      else prefetchUpcomingQueueAyahs();
    }).catch(() => {
      if (audioState.seqId !== mySeq) return;
      audioState.loading = false;
      audioState.playing = false;
      syncAudioBarUI();
      audioDeps.showToast('تعذر استئناف التلاوة');
    });
    return;
  }
  if (!audioDeps.getReaderAyahs().length) {
    audioDeps.showToast('انتظر تحميل آيات الصفحة أولاً');
    return;
  }
  unlockAudioForIOS();
  startRangePlayback(0, 1);
}

export function stepAudioAyah(delta) {
  unlockAudioForIOS();
  if (audioState.mode === 'range' && audioState.queue.length) {
    const nextIdx = audioState.queueIndex + delta;
    if (nextIdx < 0 || nextIdx >= audioState.queue.length) {
      audioDeps.showToast(delta > 0 ? 'وصلت لآخر آية في النطاق' : 'أنت عند أول آية في النطاق');
      return;
    }
    if (audioState.engine === 'chapter' && audioState.chapterChunks.length) {
      const curChunk = audioState.chapterChunks[audioState.chapterChunkIndex];
      if (curChunk && nextIdx >= curChunk.startIndex && nextIdx <= curChunk.endIndex && audioState.chapterData) {
        const item = audioState.queue[nextIdx];
        const targetMs = computeChunkStartMs(curChunk.surah, item.ayah, audioState.chapterData.timestamps);
        audioState.queueIndex = nextIdx;
        audioState.ayahKey = item.key;
        audioState.page = item.page;
        if (audioDeps.getReaderPage() && item.page && item.page !== audioDeps.getReaderPage()) turnReaderPageForAudio(item.page);
        else updatePlayingAyahHighlight();
        try { quranAudio.currentTime = Math.max(0, targetMs / 1000); } catch {}
        syncAudioBarUI();
        syncMediaSession(item);
        scheduleChapterEndTimer();
        return;
      }
      startRangePlayback(nextIdx, audioState.rangeLoop);
      return;
    }
    audioState.queueIndex = nextIdx;
    const item = audioState.queue[nextIdx];
    _playAyahInternal(item.surah, item.ayah, item.key, 'range', item.page, true);
    return;
  }
  if (!audioDeps.getReaderAyahs().length) return;
  let idx = audioState.ayahIndex;
  if (idx < 0) idx = delta > 0 ? 0 : audioDeps.getReaderAyahs().length - 1;
  else idx += delta;
  if (idx < 0 || idx >= audioDeps.getReaderAyahs().length) {
    audioDeps.showToast(delta > 0 ? 'وصلت لآخر آية في الصفحة' : 'أنت عند أول آية في الصفحة');
    return;
  }
  const target = audioDeps.getReaderAyahs()[idx];
  _playAyahInternal(target.surah, target.ayah, target.key, 'ayah', audioDeps.getReaderPage(), true);
}

export function stopAudioPlayback() {
  audioState.seqId++;
  clearChapterEndTimer();
  revokeOfflineAudioObjectUrl();
  audioPrefetchCache.clearAll();
  try { quranAudio.pause(); quranAudio.removeAttribute('src'); quranAudio.load(); } catch {}
  audioState.playing = false;
  audioState.loading = false;
  audioState.engine = 'everyayah';
  audioState.ayahKey = null;
  audioState.ayahIndex = -1;
  audioState.queueIndex = -1;
  audioState.ayahRepIndex = 1;
  audioState.rangeLoop = 1;
  audioState.chapterChunks = [];
  audioState.chapterChunkIndex = -1;
  audioState.chapterData = null;
  audioState.chapterEndSpec = null;
  updatePlayingAyahHighlight();
  syncAudioBarUI();
  syncMediaSession(null);
  audioDeps.syncWakeLock();
}

export function changeReciter(reciterId) {
  if (!getRecitersTable().some(r => r.id === reciterId)) return;
  state.settings.reciter = reciterId;
  saveState();
  clearChapterEndTimer();
  audioPrefetchCache.clearAll();
  syncAudioBarUI();
  if (audioState.ayahKey && (audioState.playing || audioState.loading)) {
    if (audioState.mode === 'range' && audioState.queue.length) {
      startRangePlayback(Math.max(0, audioState.queueIndex), audioState.rangeLoop);
    } else {
      const parts = audioState.ayahKey.split(':');
      _playAyahInternal(Number(parts[0]), Number(parts[1]), audioState.ayahKey, audioState.mode, audioState.page, true);
    }
  }
}

export function cycleAudioSpeed() {
  const cur = Number(state.settings.audioSpeed) || 1;
  const idx = getAudioSpeeds().indexOf(cur);
  const next = getAudioSpeeds()[(idx + 1) % getAudioSpeeds().length];
  state.settings.audioSpeed = next;
  quranAudio.playbackRate = next;
  saveState();
  if (audioState.engine === 'chapter' && audioState.playing) scheduleChapterEndTimer();
  syncAudioBarUI();
}

export function cycleAudioRepeat() {
  const cur = state.settings.audioRepeat !== undefined ? Number(state.settings.audioRepeat) : 1;
  const idx = getAudioRepeats().indexOf(cur);
  const next = getAudioRepeats()[(idx + 1) % getAudioRepeats().length];
  state.settings.audioRepeat = next;
  audioState.repeatLeft = next;
  saveState();
  syncAudioBarUI();
  // If actively playing a range, switch cleanly between Chapter Wasl (1x) and EveryAyah per-ayah repeat (3x/∞)
  if (audioState.mode === 'range' && (audioState.playing || audioState.loading) && audioState.queue.length) {
    startRangePlayback(Math.max(0, audioState.queueIndex), audioState.rangeLoop);
  }
}

quranAudio.addEventListener('ended', () => {
  if (!audioState.ayahKey) return;
  if (audioState.engine === 'chapter') {
    handleChapterChunkFinished(audioState.seqId);
    return;
  }
  const rep = state.settings.audioRepeat !== undefined ? Number(state.settings.audioRepeat) : 1;
  if (rep === 0) {
    quranAudio.currentTime = 0;
    quranAudio.play().catch(() => stopAudioPlayback());
    return;
  }
  if (audioState.repeatLeft > 1) {
    audioState.repeatLeft--;
    syncAudioBarUI();
    quranAudio.currentTime = 0;
    quranAudio.play().catch(() => stopAudioPlayback());
    return;
  }
  if (audioState.mode === 'range' && audioState.queue.length && audioState.queueIndex >= 0) {
    const nxt = advanceRangePlayback(audioState.queueIndex, audioState.queue.length, audioState.rangeRepeat, audioState.rangeLoop);
    if (!nxt.done) {
      audioState.queueIndex = nxt.nextIndex;
      audioState.rangeLoop = nxt.nextLoop;
      const item = audioState.queue[nxt.nextIndex];
      _playAyahInternal(item.surah, item.ayah, item.key, 'range', item.page, true);
      return;
    }
    stopAudioPlayback();
    audioDeps.showToast('انتهت تلاوة النطاق المحدد');
    return;
  }
  stopAudioPlayback();
});

quranAudio.addEventListener('error', () => {
  if (!audioState.ayahKey || (!audioState.loading && !audioState.playing)) return;
  audioState.playing = false;
  audioState.loading = false;
  syncAudioBarUI();
  audioDeps.syncWakeLock();
  audioDeps.showToast(typeof navigator !== 'undefined' && navigator.onLine === false
    ? 'التلاوة الصوتية تحتاج اتصالاً بالإنترنت — النص متاح أوفلاين'
    : 'تعذر تحميل ملف الصوت لهذه الآية');
});

