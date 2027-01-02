// ========================
// STATE & PERSISTENCE CORE (100% BACKWARD-COMPATIBLE WITH miqyas_hifz_v3)
// Zero imports (leaf module). UI callbacks are injected via initStateModule(deps).
// ========================

export const STORAGE_KEY = 'miqyas_hifz_v3';
export const QURAN_CACHE_KEY = 'miqyas_quran_page_cache_v2';
export const TAJWEED_CACHE_KEY = 'miqyas_tajweed_cache_v2';
export const LAST_PAGE_KEY = 'miqyas_last_page_v1';
export const HINTS_STORAGE_KEY = 'atqin_hints_v1';
export const APP_VERSION = '1.1.2';
export const APP_CACHE_PREFIX = 'atqin-app-';
export const LEGACY_CACHE_PREFIX = 'atqin-cache-';
export const STATIC_MEDIA_CACHE = 'atqin-media-v1';
export const AUDIO_OFFLINE_CACHE = 'atqin-audio-offline-v1';
export const QCF_FONT_CACHE = 'atqin-qcf-v2-fonts-v1';
export const QURAN_CACHE_MAX = 65;
export const TAJWEED_CACHE_MAX = 40;
export const TAJWEED_CACHE_MS = 7 * 86400000; // Quran Foundation terms: keep their content one week at most

export const getSurahsTable = () => (typeof SURAHS !== 'undefined' ? SURAHS : (globalThis.SURAHS || []));
export const getJuzsTable = () => (typeof JUZS !== 'undefined' ? JUZS : (globalThis.JUZS || []));
export const getMutLibrary = () => (typeof MUTASHABIHAT_LIBRARY !== 'undefined' ? MUTASHABIHAT_LIBRARY : (globalThis.MUTASHABIHAT_LIBRARY || []));
export const getBookmarkReasons = () => (typeof BOOKMARK_REASONS !== 'undefined' ? BOOKMARK_REASONS : (globalThis.BOOKMARK_REASONS || {}));
export const getTajweedSubtypes = () => (typeof TAJWEED_SUBTYPES !== 'undefined' ? TAJWEED_SUBTYPES : (globalThis.TAJWEED_SUBTYPES || {}));
export const getTajweedRules = () => (typeof TAJWEED_RULES !== 'undefined' ? TAJWEED_RULES : (globalThis.TAJWEED_RULES || {}));
export const getDailyQuranQuotes = () => (typeof DAILY_QURAN_QUOTES !== 'undefined' ? DAILY_QURAN_QUOTES : (globalThis.DAILY_QURAN_QUOTES || []));

let stateDeps = {
  showToast: () => {},
  renderAll: () => {},
  applyTheme: () => {},
  syncMobileFloatingHud: () => {},
  fitMushafToViewport: () => {},
  checkDailyGoalCelebration: () => {},
  recordKhatmahPageReview: () => {},
  updateDrawerRowsInPlaceForPage: () => false,
  resetOnboardingDoneLabel: () => {}
};

export function initStateModule(deps = {}) {
  stateDeps = { ...stateDeps, ...deps };
}

// --- Pure shared date, page, text & HTML helpers ---
export const isPageNumber = p => Number.isInteger(p) && p >= 1 && p <= 604;

export function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Display-only glyph adaptation for KFGQPC Uthmanic Script HAFS v18 (fonts/uthmanic-hafs.woff2).
 * Applied strictly at render time; NEVER modifies stored data/mushaf-uthmani-604.json or clipboard text.
 * - Normalizes U+0672 -> U+0670 (Dagger Alif) and maps Tanzil sukun/rounded-zero/sajdah marks to HAFS v18 glyphs.
 * - Converts legacy me_quran open-tanween pairs (ًۭ / ٌۭ / ٍۢ) to standard Unicode Open Tanween (U+08F0/08F1/08F2)
 *   so صِدِّيقًا / نُوحٍ / سُجَّدًا render with authentic staggered tanween and zero stray small-meem marks,
 *   while preserving all 4 real Iqlab pairs (نۢ / ًۢ / ٌۢ / ٍۭ).
 * - Converts mid-word U+06E6 after dual-joining Arabic letters (e.g. ٱلنَّبِيِّۦنَ, إِبْرَٰهِۦمَ, رَبَّٰنِيِّۦنَ)
 *   to U+0640 + U+06E7 (ـۧ) so words remain connected like printed Madinah Mushaf, while leaving
 *   non-joining إِۦلَٰفِهِمْ (106:2) and word-final يَسْتَحْيِۦ (2:26) untouched.
 */
let _cachedAppleWebKit = null;

/**
 * Detects Apple WebKit / CoreText engines (all iOS/iPadOS browsers including Safari, CriOS, FxiOS,
 * plus macOS Safari). CoreText has a known shaping-run bug with Arabic Extended-A open tanween
 * codepoints (U+08F0, U+08F1, U+08F2) inside UthmanicHafs1Ver18.woff2.
 */
export function isAppleWebKitEngine(uaStr = null, platformStr = null, maxTouchPoints = null) {
  const explicit = uaStr !== null || platformStr !== null || maxTouchPoints !== null;
  if (!explicit && _cachedAppleWebKit !== null) return _cachedAppleWebKit;
  const ua = uaStr !== null ? String(uaStr) : (typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '');
  const plat = platformStr !== null ? String(platformStr) : (typeof navigator !== 'undefined' ? String(navigator.platform || '') : '');
  const mtp = maxTouchPoints !== null ? Number(maxTouchPoints) : (typeof navigator !== 'undefined' ? Number(navigator.maxTouchPoints || 0) : 0);
  const isIOS = /iP(ad|hone|od)/i.test(ua) || (/MacIntel/i.test(plat) && mtp > 1);
  const isMacSafari = /Macintosh/i.test(ua) && /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox|Android/i.test(ua);
  const result = Boolean(isIOS || isMacSafari);
  if (!explicit) _cachedAppleWebKit = result;
  return result;
}

export function adaptUthmanicHafsGlyphsHtml(htmlStr, forceStandardTanween = null) {
  const useStdTanween = forceStandardTanween !== null ? Boolean(forceStandardTanween) : isAppleWebKitEngine();
  const s = String(htmlStr || '')
    .replace(/\u0672/g, '\u0670')
    .replace(/\u0652/g, '\u06E1')
    .replace(/\u06DF/g, '\u0652')
    .replace(/\u06EB/g, '\u06EC')
    .replace(/\u06E3/g, '\u06DC');
  const tanweenFixed = useStdTanween
    ? s.replace(/\u064B\u06ED/g, '\u064B').replace(/\u064C\u06ED/g, '\u064C').replace(/\u064D\u06E2/g, '\u064D')
    : s.replace(/\u064B\u06ED/g, '\u08F0').replace(/\u064C\u06ED/g, '\u08F1').replace(/\u064D\u06E2/g, '\u08F2');
  return tanweenFixed.replace(/([\u0626\u0628\u062A-\u062E\u0633-\u063A\u0641-\u0647\u0649\u064A][\u064B-\u065F\u0670]*)\u06E6(?=[\u0621-\u064A])/g, '$1\u0640\u06E7');
}

const RUB_EL_HIZB_SVG = '<span class="rub-el-hizb" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"><rect x="5" y="5" width="14" height="14" rx="1"/><rect x="5" y="5" width="14" height="14" rx="1" transform="rotate(45 12 12)"/><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/></svg></span>';

export function formatRubElHizbHtml(htmlStr) {
  return String(htmlStr || '').replace(/\u06DE/g, RUB_EL_HIZB_SVG);
}

export function formatUthmaniHtml(rawText) {
  return formatRubElHizbHtml(adaptUthmanicHafsGlyphsHtml(escapeHtml(rawText)));
}

export function escapeAttr(s) {
  return escapeHtml(s).replace(/'/g, '&#39;');
}

export function normalizeAr(str) {
  return (str || '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\u064B-\u065F\u0670]/g, '').trim();
}

export function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function dateOffsetStr(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

let _cachedDayStr = '';
let _cachedDayMs = 0;
export function daysSince(dateStr) {
  if (!dateStr) return 9999;
  const t = todayStr();
  if (t !== _cachedDayStr) {
    _cachedDayStr = t;
    _cachedDayMs = new Date(t + 'T00:00:00').getTime();
  }
  return Math.floor((_cachedDayMs - new Date(dateStr + 'T00:00:00').getTime()) / 86400000);
}

export function dateAddDays(dateStr, deltaDays) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  const base = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  base.setDate(base.getDate() + (Number(deltaDays) || 0));
  return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`;
}

export function pruneExpiredDeferrals(deferrals, today = todayStr()) {
  const out = {};
  if (!deferrals || typeof deferrals !== 'object') return out;
  Object.entries(deferrals).forEach(([k, dateVal]) => {
    const p = Number(k);
    if (isPageNumber(p) && typeof dateVal === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateVal) && dateVal > today) {
      out[String(p)] = dateVal;
    }
  });
  return out;
}

// The API glues the basmala to ayah 1; the reader already prints it on its own line
export function stripLeadingBasmala(text, surahNum, ayahNum) {
  const clean = text.trim();
  if (surahNum === 1 || surahNum === 9 || ayahNum !== 1) return clean;
  const words = clean.split(/\s+/);
  const letters = words.slice(0, 4).join(' ').replace(/\u0671/g, 'ا').replace(/\u06CC/g, 'ي').replace(/[^\u0621-\u063A\u0641-\u064A ]/g, '');
  return letters === 'بسم الله الرحمن الرحيم' ? words.slice(4).join(' ') : clean;
}

export function getSurahsForPage(p) {
  return getSurahsTable().filter(s => p >= s.start && p <= s.end);
}

export function getSurahName(surahNum) {
  const s = getSurahsTable().find(x => x.id === Number(surahNum));
  return s ? s.name : `سورة ${surahNum}`;
}

export function pageLabel(p) {
  const ss = getSurahsForPage(p).map(s => s.name);
  if (!ss.length) return `ص ${p}`;
  return ss.length <= 2 ? `ص ${p} (${ss.join(' / ')})` : `ص ${p} (${ss[0]}..${ss[ss.length - 1]})`;
}

export function isPageMemorizedIn(pagesMap, pageNum) {
  const st = pagesMap?.[String(pageNum)]?.status || pagesMap?.[Number(pageNum)]?.status;
  return Boolean(st && st !== 'none');
}

export function toArabicIndic(n) {
  return String(n ?? '').replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

export function statusArabic(st) {
  return st === 'mastered' ? 'متقن' : st === 'shaky' ? 'تحتاج تثبيت' : st === 'weak' ? 'ضعيف' : 'غير محفوظ';
}

export function isSinglePageSurah(surahObj) {
  return Boolean(surahObj && Number(surahObj.start) === Number(surahObj.end));
}

export function clampSettingInt(rawValue, min, max, fallback) {
  const parsed = parseInt(String(rawValue ?? '').trim(), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function defaultReadingWird() {
  return {
    enabled: false,
    mode: 'pages',
    pagesPerDay: 20,
    targetDays: 30,
    currentPage: 1,
    completedKhatmahs: 0,
    lastReadDate: '',
    todayStartPage: 1,
    todayPagesRead: 0,
    history: {}
  };
}

export function sanitizeReadingWird(raw) {
  const def = defaultReadingWird();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const isDay = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
  const mode = raw.mode === 'days' ? 'days' : 'pages';
  const pagesPerDay = clampSettingInt(raw.pagesPerDay, 1, 604, def.pagesPerDay);
  const targetDays = clampSettingInt(raw.targetDays, 1, 365, def.targetDays);
  const currentPage = clampSettingInt(raw.currentPage, 1, 604, def.currentPage);
  const completedKhatmahs = clampSettingInt(raw.completedKhatmahs, 0, 999, 0);
  const lastReadDate = isDay(raw.lastReadDate) ? raw.lastReadDate : '';
  const todayStartPage = clampSettingInt(raw.todayStartPage, 1, 604, currentPage);
  const todayPagesRead = clampSettingInt(raw.todayPagesRead, 0, 604, 0);
  const history = {};
  if (raw.history && typeof raw.history === 'object' && !Array.isArray(raw.history)) {
    Object.entries(raw.history).forEach(([k, v]) => {
      if (isDay(k)) {
        const n = clampSettingInt(v, 0, 604, 0);
        if (n > 0) history[k] = n;
      }
    });
  }
  return {
    enabled: Boolean(raw.enabled),
    mode,
    pagesPerDay,
    targetDays,
    currentPage,
    completedKhatmahs,
    lastReadDate,
    todayStartPage,
    todayPagesRead,
    history
  };
}

export function sanitizeReviewSpreadPlan(raw, today = todayStr()) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const isDay = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
  const days = clampSettingInt(raw.days, 2, 60, 0);
  const pagesPerDay = clampSettingInt(raw.pagesPerDay, 1, 604, 0);
  const totalPages = clampSettingInt(raw.totalPages, 1, 604, 0);
  const startDate = isDay(raw.startDate) ? raw.startDate : '';
  const endDate = isDay(raw.endDate) ? raw.endDate : '';
  if (!days || !pagesPerDay || !totalPages || !startDate) return null;
  if (endDate && endDate < today) return null;
  const scope = raw.scope === 'memorized' ? 'memorized' : 'due';
  const schedule = {};
  if (raw.schedule && typeof raw.schedule === 'object' && !Array.isArray(raw.schedule)) {
    Object.entries(raw.schedule).forEach(([p, d]) => {
      if (isPageNumber(Number(p)) && isDay(d)) schedule[String(Number(p))] = d;
    });
  }
  return {
    days,
    totalPages,
    pagesPerDay,
    scope,
    startDate,
    endDate: endDate || dateAddDays(startDate, days - 1),
    ...(Object.keys(schedule).length ? { schedule } : {})
  };
}

export function defaultTadabburState() {
  return {
    livingAyah: null,
    completedHistory: [],
    lastMoodId: 'anxiety',
    moodCursor: {}
  };
}

export function sanitizeTadabburState(raw) {
  const def = defaultTadabburState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const isDay = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
  const validMoods = ['anxiety', 'grief', 'remorse', 'anger', 'confusion', 'burnout', 'trial', 'gratitude'];
  const sanitizeEntry = (e, requireCompleted = false) => {
    if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
    const surah = Number(e.surah);
    const ayah = Number(e.ayah);
    const page = Number(e.page);
    if (!Number.isInteger(surah) || surah < 1 || surah > 114) return null;
    if (!Number.isInteger(ayah) || ayah < 1 || ayah > 286) return null;
    if (!isPageNumber(page)) return null;
    const item = {
      surah,
      ayah,
      page,
      step: typeof e.step === 'string' ? e.step.slice(0, 240) : '',
      context: typeof e.context === 'string' ? e.context.slice(0, 40) : '',
      startedDate: isDay(e.startedDate) ? e.startedDate : todayStr()
    };
    if (requireCompleted) {
      item.completedDate = isDay(e.completedDate) ? e.completedDate : item.startedDate;
    }
    return item;
  };
  const livingAyah = sanitizeEntry(raw.livingAyah, false);
  const completedHistory = [];
  if (Array.isArray(raw.completedHistory)) {
    for (let i = 0; i < raw.completedHistory.length && completedHistory.length < 300; i++) {
      const clean = sanitizeEntry(raw.completedHistory[i], true);
      if (clean) completedHistory.push(clean);
    }
  }
  const lastMoodId = validMoods.includes(raw.lastMoodId) ? raw.lastMoodId : 'anxiety';
  const moodCursor = {};
  if (raw.moodCursor && typeof raw.moodCursor === 'object' && !Array.isArray(raw.moodCursor)) {
    for (const m of validMoods) {
      const v = Number(raw.moodCursor[m]);
      if (Number.isInteger(v) && v >= 0 && v < 100) moodCursor[m] = v;
    }
  }
  return { livingAyah, completedHistory, lastMoodId, moodCursor };
}

export const KAHF_START_PAGE = 293;
export const KAHF_END_PAGE = 304;
export const KAHF_TOTAL_PAGES = 12;

export function defaultKahfState() {
  return {
    weekKey: null,
    lastPage: KAHF_START_PAGE,
    completed: false
  };
}

export function sanitizeKahfState(raw) {
  const def = defaultKahfState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const isDay = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
  return {
    weekKey: isDay(raw.weekKey) ? raw.weekKey : null,
    lastPage: clampSettingInt(raw.lastPage, KAHF_START_PAGE, KAHF_END_PAGE, KAHF_START_PAGE),
    completed: Boolean(raw.completed)
  };
}

// --- Default state, load, repair, backup sanitize & merge ---
export function defaultState() {
  return {
    pages: {},
    mutashabihat: [],
    ayahBookmarks: {},
    settings: {
      dailyTarget: 10,
      staleDays: 30,
      theme: 'light',
      readerPaper: 'auto',
      readerFontSize: 1.56,
      readerAutoFit: true,
      radarLayerEnabled: false,
      radarScope: 'memorized',
      quizIncludeRadar: true,
      tajweedFilter: 'all',
      reciter: 'Husary_Muallim_128kbps',
      audioSpeed: 1,
      audioRepeat: 1,
      lastReadPage: 0,
      lastDailyQuoteDate: '',
      dailyQuoteEnabled: true
    },
    dailyLog: {},
    reviewDeferrals: {},
    reviewSpreadPlan: null,
    khatmahPlan: null,
    readingWird: defaultReadingWird(),
    kahf: defaultKahfState(),
    tadabbur: defaultTadabburState(),
    readingRibbon: null,
    offlineAudioMeta: {}
  };
}

// Copies of our own content saved before v15: wrong library pages, and the basmala glued to ayah 1
export function repairOldContent(st) {
  const mutLib = getMutLibrary();
  st.mutashabihat.filter(Boolean).forEach(m => {
    const fixed = mutLib.find(x => x.was && x.was[0] === m.p1 && x.was[1] === m.p2 &&
      x.note.split(' (')[0] === String(m.note).split(' (')[0]);
    if (fixed) Object.assign(m, { p1: Math.min(fixed.p1, fixed.p2), p2: Math.max(fixed.p1, fixed.p2), note: fixed.note });
  });
  Object.values(st.ayahBookmarks).forEach(b => {
    if (typeof b?.text === 'string') b.text = stripLeadingBasmala(b.text, b.surah, b.ayah);
  });
}

export function sanitizeOfflineAudioMeta(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const isDay = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
  const reciterRe = /^[A-Za-z0-9_-]{2,64}$/;
  Object.values(raw).forEach((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return;
    const reciterId = typeof entry.reciterId === 'string' ? entry.reciterId.trim() : '';
    const surah = Number(entry.surah);
    if (!reciterRe.test(reciterId) || !Number.isInteger(surah) || surah < 1 || surah > 114) return;
    const sizeBytes = Math.max(0, Math.floor(Number(entry.sizeBytes) || 0));
    const key = `${reciterId}:${surah}`;
    out[key] = {
      reciterId,
      surah,
      sizeBytes,
      downloadedAt: isDay(entry.downloadedAt) ? entry.downloadedAt : ''
    };
  });
  return out;
}

export function loadState() {
  let raw = null;
  try {
    if (typeof localStorage === 'undefined') return defaultState();
    raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    const loaded = {
      ...defaultState(),
      ...parsed,
      settings: { ...defaultState().settings, ...(parsed.settings || {}) },
      pages: parsed.pages || {},
      mutashabihat: Array.isArray(parsed.mutashabihat) ? parsed.mutashabihat : [],
      ayahBookmarks: parsed.ayahBookmarks && typeof parsed.ayahBookmarks === 'object' ? parsed.ayahBookmarks : {},
      dailyLog: parsed.dailyLog || {},
      reviewDeferrals: pruneExpiredDeferrals(parsed.reviewDeferrals, todayStr()),
      reviewSpreadPlan: sanitizeReviewSpreadPlan(parsed.reviewSpreadPlan, todayStr()),
      khatmahPlan: (parsed.khatmahPlan && typeof parsed.khatmahPlan === 'object') ? parsed.khatmahPlan : null,
      readingWird: sanitizeReadingWird(parsed.readingWird),
      kahf: sanitizeKahfState(parsed.kahf),
      tadabbur: sanitizeTadabburState(parsed.tadabbur),
      readingRibbon: (parsed.readingRibbon && typeof parsed.readingRibbon === 'object') ? parsed.readingRibbon : null,
      offlineAudioMeta: sanitizeOfflineAudioMeta(parsed.offlineAudioMeta)
    };
    repairOldContent(loaded);
    return loaded;
  } catch {
    // Keep the unreadable data: the next save would overwrite the only copy
    try { if (raw && typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY + '_corrupt', raw); } catch {}
    return defaultState();
  }
}

// A backup file is outside input: keep only known fields with valid values (they are printed into HTML)
export function sanitizeBackup(data) {
  const isObj = x => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
  if (!isObj(data) || !isObj(data.pages)) throw new Error('not a backup');
  const isDay = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
  const day = x => isDay(x) ? x : '';
  const text = x => typeof x === 'string' ? x : '';
  const status = x => ['mastered', 'shaky', 'weak'].includes(x) ? x : 'none';
  const out = { pages: {}, ayahBookmarks: {}, mutashabihat: [], dailyLog: {}, settings: {} };
  const surahs = getSurahsTable();
  const bmReasons = getBookmarkReasons();
  const tjSubtypes = getTajweedSubtypes();

  Object.entries(data.pages).forEach(([k, d]) => {
    if (!isPageNumber(Number(k)) || !isObj(d)) return;
    const page = { status: status(d.status), note: text(d.note), lastReviewed: day(d.lastReviewed) };
    if (d.prevStatus !== undefined) Object.assign(page, { prevStatus: status(d.prevStatus), prevLastReviewed: day(d.prevLastReviewed) });
    out.pages[Number(k)] = page;
  });
  Object.values(isObj(data.ayahBookmarks) ? data.ayahBookmarks : {}).forEach(b => {
    if (!isObj(b)) return;
    const surah = Number(b.surah), ayah = Number(b.ayah), page = Number(b.page);
    if (!surahs.some(x => x.id === surah) || !Number.isInteger(ayah) || ayah < 1 || ayah > 286 || !isPageNumber(page)) return;
    const key = `${surah}:${ayah}`;
    const streakNum = Number(b.cleanStreak);
    out.ayahBookmarks[key] = {
      key, surah, surahName: getSurahName(surah), ayah, page, text: text(b.text),
      reason: Object.hasOwn(bmReasons, b.reason) ? b.reason : 'general',
      note: text(b.note), updatedAt: day(b.updatedAt),
      ...(Number.isInteger(streakNum) && streakNum > 0 ? { cleanStreak: streakNum } : {}),
      ...(Object.hasOwn(tjSubtypes, b.tajweedType) ? { tajweedType: b.tajweedType } : {})
    };
  });
  (Array.isArray(data.mutashabihat) ? data.mutashabihat : []).forEach((m, i) => {
    const p1 = Number(m?.p1), p2 = Number(m?.p2);
    if (!isPageNumber(p1) || !isPageNumber(p2) || p1 === p2) return;
    const isAyahKey = k => typeof k === 'string' && /^\d{1,3}:\d{1,3}$/.test(k);
    const entry = {
      id: `m_${Date.now()}_i${i}`,
      p1: Math.min(p1, p2),
      p2: Math.max(p1, p2),
      note: text(m.note),
      createdAt: day(m.createdAt)
    };
    if (isAyahKey(m.ayah1Key) && isAyahKey(m.ayah2Key)) {
      entry.ayah1Key = p1 <= p2 ? m.ayah1Key : m.ayah2Key;
      entry.ayah2Key = p1 <= p2 ? m.ayah2Key : m.ayah1Key;
    }
    if (['solid', 'review', 'confused'].includes(m.masteryStatus)) entry.masteryStatus = m.masteryStatus;
    if (isDay(m.lastTested)) entry.lastTested = m.lastTested;
    const stNum = Number(m.streak);
    if (Number.isInteger(stNum) && stNum >= 0) entry.streak = stNum;
    out.mutashabihat.push(entry);
  });
  Object.entries(isObj(data.dailyLog) ? data.dailyLog : {}).forEach(([k, list]) => {
    if (isDay(k) && Array.isArray(list)) out.dailyLog[k] = [...new Set(list.map(Number).filter(isPageNumber))];
  });
  out.reviewDeferrals = pruneExpiredDeferrals(data.reviewDeferrals, todayStr());
  out.reviewSpreadPlan = sanitizeReviewSpreadPlan(data.reviewSpreadPlan, todayStr());
  out.readingWird = sanitizeReadingWird(data.readingWird);
  out.kahf = sanitizeKahfState(data.kahf);
  out.tadabbur = sanitizeTadabburState(data.tadabbur);
  if (isObj(data.khatmahPlan) && isDay(data.khatmahPlan.startDate) && isDay(data.khatmahPlan.targetDate)) {
    out.khatmahPlan = {
      startDate: data.khatmahPlan.startDate,
      targetDate: data.khatmahPlan.targetDate,
      scope: data.khatmahPlan.scope === 'all' ? 'all' : 'memorized',
      totalPages: Math.max(1, Math.min(604, Number(data.khatmahPlan.totalPages) || 604)),
      reviewedPages: Array.isArray(data.khatmahPlan.reviewedPages)
        ? [...new Set(data.khatmahPlan.reviewedPages.map(Number).filter(isPageNumber))]
        : []
    };
  } else {
    out.khatmahPlan = null;
  }
  if (isObj(data.readingRibbon) && isPageNumber(Number(data.readingRibbon.page)) && typeof data.readingRibbon.ayahKey === 'string' && /^\d{1,3}:\d{1,3}$/.test(data.readingRibbon.ayahKey)) {
    const [rs, ra] = data.readingRibbon.ayahKey.split(':').map(Number);
    out.readingRibbon = {
      page: Number(data.readingRibbon.page),
      ayahKey: `${rs}:${ra}`,
      surah: rs,
      ayah: ra,
      updatedAt: day(data.readingRibbon.updatedAt)
    };
  } else {
    out.readingRibbon = null;
  }
  out.offlineAudioMeta = sanitizeOfflineAudioMeta(data.offlineAudioMeta);
  const defaults = defaultState().settings;
  Object.keys(defaults).forEach(k => {
    if (isObj(data.settings) && typeof data.settings[k] === typeof defaults[k]) out.settings[k] = data.settings[k];
  });
  repairOldContent(out);
  return out;
}

// Phone + computer: for each page and bookmark the most recently touched copy wins
export function mergeBackup(cur, inc) {
  const defaults = defaultState();

  // 1. Pages: newer review wins, but NEVER overwrite a non-empty local note with an empty incoming note
  Object.entries(inc.pages || {}).forEach(([p, d]) => {
    const existing = cur.pages[p];
    if (!existing) {
      cur.pages[p] = d;
    } else if ((d.lastReviewed || '') > (existing.lastReviewed || '')) {
      cur.pages[p] = {
        ...d,
        note: (d.note && d.note.trim()) ? d.note : (existing.note || '')
      };
    } else if ((!existing.note || !existing.note.trim()) && d.note && d.note.trim()) {
      cur.pages[p] = { ...existing, note: d.note };
    }
  });

  // 2. Bookmarks & daily log
  Object.entries(inc.ayahBookmarks || {}).forEach(([k, b]) => {
    if (!cur.ayahBookmarks[k] || (b.updatedAt || '') > (cur.ayahBookmarks[k].updatedAt || '')) {
      cur.ayahBookmarks[k] = b;
    }
  });
  Object.entries(inc.dailyLog || {}).forEach(([k, list]) => {
    cur.dailyLog[k] = [...new Set([...(cur.dailyLog[k] || []), ...list])];
  });

  // 3. Mutashabihat: preserve/merge newer mastery, streak, lastTested & ayah keys on existing pairs
  (inc.mutashabihat || []).forEach(m => {
    const match = cur.mutashabihat.find(x => x.p1 === m.p1 && x.p2 === m.p2 && normalizeAr(x.note) === normalizeAr(m.note));
    if (!match) {
      cur.mutashabihat.push(m);
    } else {
      if ((m.lastTested || '') > (match.lastTested || '')) {
        if (m.masteryStatus) match.masteryStatus = m.masteryStatus;
        if (m.lastTested) match.lastTested = m.lastTested;
      } else if (!match.masteryStatus && m.masteryStatus) {
        match.masteryStatus = m.masteryStatus;
      }
      if (Number.isInteger(m.streak) && m.streak > (Number(match.streak) || 0)) {
        match.streak = m.streak;
      }
      if (!match.ayah1Key && m.ayah1Key) match.ayah1Key = m.ayah1Key;
      if (!match.ayah2Key && m.ayah2Key) match.ayah2Key = m.ayah2Key;
    }
  });

  // 4. Settings: preserve non-default incoming settings when current setting is still at default
  if (inc.settings && typeof inc.settings === 'object') {
    if (!cur.settings || typeof cur.settings !== 'object') cur.settings = { ...defaults.settings };
    Object.keys(defaults.settings).forEach(k => {
      const defVal = defaults.settings[k];
      if (inc.settings[k] !== undefined && typeof inc.settings[k] === typeof defVal &&
          cur.settings[k] === defVal && inc.settings[k] !== defVal) {
        cur.settings[k] = inc.settings[k];
      }
    });
  }

  // 5. Khatmah plan, review deferrals, spread plan & reading ribbon
  if (inc.khatmahPlan && typeof inc.khatmahPlan === 'object') {
    if (!cur.khatmahPlan) {
      cur.khatmahPlan = {
        ...inc.khatmahPlan,
        reviewedPages: [...new Set(inc.khatmahPlan.reviewedPages || [])]
      };
    } else if (cur.khatmahPlan.startDate === inc.khatmahPlan.startDate && cur.khatmahPlan.targetDate === inc.khatmahPlan.targetDate) {
      cur.khatmahPlan.reviewedPages = [...new Set([...(cur.khatmahPlan.reviewedPages || []), ...(inc.khatmahPlan.reviewedPages || [])])];
    } else if ((inc.khatmahPlan.startDate || '') > (cur.khatmahPlan.startDate || '')) {
      cur.khatmahPlan = {
        ...inc.khatmahPlan,
        reviewedPages: [...new Set(inc.khatmahPlan.reviewedPages || [])]
      };
    }
  }
  if (inc.reviewDeferrals && typeof inc.reviewDeferrals === 'object') {
    const mergedDef = { ...(cur.reviewDeferrals || {}) };
    Object.entries(inc.reviewDeferrals).forEach(([p, dt]) => {
      if (!mergedDef[p] || dt > mergedDef[p]) mergedDef[p] = dt;
    });
    cur.reviewDeferrals = pruneExpiredDeferrals(mergedDef, todayStr());
  }
  if (inc.reviewSpreadPlan && (!cur.reviewSpreadPlan || (inc.reviewSpreadPlan.createdDate || '') > (cur.reviewSpreadPlan.createdDate || ''))) {
    cur.reviewSpreadPlan = sanitizeReviewSpreadPlan(inc.reviewSpreadPlan, todayStr());
  }
  if (inc.readingRibbon && (!cur.readingRibbon || (inc.readingRibbon.updatedAt || '') > (cur.readingRibbon.updatedAt || ''))) {
    cur.readingRibbon = inc.readingRibbon;
  }

  // 6. Reading Wird: preserve active OR paused readingWird progress when merging into a fresh/default install
  if (inc.readingWird) {
    const incRw = sanitizeReadingWird(inc.readingWird);
    const curRw = sanitizeReadingWird(cur.readingWird);
    const incHasProgress = Boolean(incRw.enabled || incRw.currentPage > 1 || incRw.completedKhatmahs > 0 || incRw.lastReadDate);
    const curHasProgress = Boolean(curRw.enabled || curRw.currentPage > 1 || curRw.completedKhatmahs > 0 || curRw.lastReadDate);
    if (incHasProgress && (!curHasProgress || (incRw.lastReadDate || '') > (curRw.lastReadDate || ''))) {
      cur.readingWird = incRw;
    }
  }

  // 7. Friday Al-Kahf independent bookmark
  if (inc.kahf && inc.kahf.weekKey) {
    const curK = sanitizeKahfState(cur.kahf);
    const incK = sanitizeKahfState(inc.kahf);
    if (!curK.weekKey || incK.weekKey > curK.weekKey) {
      cur.kahf = incK;
    } else if (incK.weekKey === curK.weekKey) {
      cur.kahf = {
        weekKey: curK.weekKey,
        lastPage: Math.max(curK.lastPage, incK.lastPage),
        completed: Boolean(curK.completed || incK.completed)
      };
    }
  }

  // 8. Tadabbur & Action
  if (inc.tadabbur) {
    if (!cur.tadabbur || typeof cur.tadabbur !== 'object') cur.tadabbur = defaultTadabburState();
    if (inc.tadabbur.livingAyah && (!cur.tadabbur.livingAyah || (inc.tadabbur.livingAyah.startedDate || '') > (cur.tadabbur.livingAyah.startedDate || ''))) {
      cur.tadabbur.livingAyah = inc.tadabbur.livingAyah;
    }
    const curHist = Array.isArray(cur.tadabbur.completedHistory) ? cur.tadabbur.completedHistory : [];
    const seen = new Set(curHist.map(h => `${h.surah}:${h.ayah}|${h.completedDate}|${h.step}`));
    (inc.tadabbur.completedHistory || []).forEach(h => {
      const sig = `${h.surah}:${h.ayah}|${h.completedDate}|${h.step}`;
      if (!seen.has(sig)) {
        curHist.push(h);
        seen.add(sig);
      }
    });
    cur.tadabbur.completedHistory = curHist.slice(0, 300);
  }

  // 9. Preserve device's offlineAudioMeta & merge any valid incoming entries
  cur.offlineAudioMeta = {
    ...sanitizeOfflineAudioMeta(inc.offlineAudioMeta),
    ...sanitizeOfflineAudioMeta(cur.offlineAudioMeta)
  };
}

// --- Live shared state & dirty-tab tracking ---
export let isDemoMode = false;
export let realStateBackup = null;
export let state = loadState();
export let appStateVersion = 1;
export const dirtyTabs = {
  drawerDataDirty: true,
  drawerCurrentOnly: false,
  review: true,
  quiz: true,
  mutashabihat: true,
  backup: true
};
export const renderedMutSubVersion = { radar: 0, lib: 0, my: 0 };

let _pendingNavSaveTimer = null;
let _pendingNavPage = null;

export function getState() { return state; }
export function setState(next) { state = next; return state; }
export function isDemoModeActive() { return isDemoMode; }
export function getRealStateBackup() { return realStateBackup; }

export function markTabsDirty(tabs = null) {
  appStateVersion++;
  if (!tabs) {
    dirtyTabs.drawerDataDirty = true;
    dirtyTabs.drawerCurrentOnly = false;
    dirtyTabs.review = true;
    dirtyTabs.quiz = true;
    dirtyTabs.mutashabihat = true;
    dirtyTabs.backup = true;
  } else {
    for (let i = 0; i < tabs.length; i++) {
      if (Object.prototype.hasOwnProperty.call(dirtyTabs, tabs[i])) {
        dirtyTabs[tabs[i]] = true;
      }
    }
  }
}

export function flushPendingNavSave() {
  if (_pendingNavSaveTimer !== null) {
    clearTimeout(_pendingNavSaveTimer);
    _pendingNavSaveTimer = null;
  }
  if (_pendingNavPage !== null) {
    const p = _pendingNavPage;
    _pendingNavPage = null;
    try { localStorage.setItem(LAST_PAGE_KEY, String(p)); } catch {}
    if (!isDemoMode) saveState(false);
  }
}

export function scheduleNavSave(page, delayMs = 450) {
  _pendingNavPage = page;
  if (_pendingNavSaveTimer !== null) clearTimeout(_pendingNavSaveTimer);
  _pendingNavSaveTimer = setTimeout(() => {
    _pendingNavSaveTimer = null;
    flushPendingNavSave();
  }, delayMs);
}

export function saveState(markDirty = true, opts = null) {
  if (_pendingNavSaveTimer !== null) {
    clearTimeout(_pendingNavSaveTimer);
    _pendingNavSaveTimer = null;
  }
  if (_pendingNavPage !== null) {
    const p = _pendingNavPage;
    _pendingNavPage = null;
    try { localStorage.setItem(LAST_PAGE_KEY, String(p)); } catch {}
  }
  if (markDirty) {
    const singleP = opts && isPageNumber(opts.singlePage) ? Number(opts.singlePage) : 0;
    if (singleP && stateDeps.updateDrawerRowsInPlaceForPage(singleP)) {
      markTabsDirty(['review', 'quiz', 'mutashabihat', 'backup']);
    } else {
      markTabsDirty();
    }
  }
  if (isDemoMode) return; // Never overwrite real user localStorage while in Demo Mode!
  if (typeof localStorage === 'undefined') return;
  const payload = JSON.stringify(state);
  try {
    localStorage.setItem(STORAGE_KEY, payload);
  } catch {
    // Auto-free temporary page & tajweed caches if localStorage hits quota
    try {
      localStorage.removeItem(TAJWEED_CACHE_KEY);
      localStorage.removeItem(QURAN_CACHE_KEY);
      localStorage.setItem(STORAGE_KEY, payload);
      stateDeps.showToast('تم تفريغ ذاكرة الصفحات المؤقتة تلقائياً لحماية بياناتك');
    } catch {
      stateDeps.showToast('مساحة التخزين ممتلئة! يرجى تصدير نسخة احتياطية JSON');
    }
  }
}

// --- Demo Mode ---
export function buildDemoState() {
  const ds = defaultState();
  ds.settings.theme = state.settings.theme || 'dark';
  const recent = dateOffsetStr(4);
  const old = dateOffsetStr(36);
  ds.pages['1'] = { status: 'mastered', note: '', lastReviewed: recent };
  for (let p = 2; p <= 28; p++) {
    ds.pages[String(p)] = { status: p % 7 === 0 ? 'shaky' : 'mastered', note: p === 14 ? 'انتبه لبداية الآية 89' : '', lastReviewed: recent };
  }
  for (let p = 128; p <= 604; p++) {
    ds.pages[String(p)] = { status: 'mastered', note: '', lastReviewed: (p >= 208 && p <= 215) ? old : recent };
  }
  [158, 163, 228, 368].forEach(p => {
    ds.pages[String(p)] = { status: 'shaky', note: 'موضع متشابهات قصص الأنبياء', lastReviewed: dateOffsetStr(6) };
  });
  [164, 231, 465].forEach(p => {
    ds.pages[String(p)] = { status: 'weak', note: 'تحتاج إعادة ربط السطور الأولى', lastReviewed: dateOffsetStr(9) };
  });
  ds.ayahBookmarks = {
    '2:80': {
      key: '2:80', surah: 2, surahName: 'البقرة', ayah: 80, page: 12,
      text: 'وَقَالُوا۟ لَن تَمَسَّنَا ٱلنَّارُ إِلَّآ أَيَّامًۭا مَّعْدُودَةًۭ ۚ قُلْ أَتَّخَذْتُمْ عِندَ ٱللَّهِ عَهْدًۭا فَلَن يُخْلِفَ ٱللَّهُ عَهْدَهُۥٓ ۖ أَمْ تَقُولُونَ عَلَى ٱللَّهِ مَا لَا تَعْلَمُونَ',
      reason: 'mutashabih', note: 'في البقرة «أياماً معدودة» وفي آل عمران «أياماً معدودات»', updatedAt: recent
    },
    '7:107': {
      key: '7:107', surah: 7, surahName: 'الأعراف', ayah: 107, page: 164,
      text: 'فَأَلْقَىٰ عَصَاهُ فَإِذَا هِىَ ثُعْبَانٌۭ مُّبِينٌۭ',
      reason: 'forget', note: 'الربط مع الآية التي تليها (ونزع يده)', updatedAt: recent
    },
    '11:84': {
      key: '11:84', surah: 11, surahName: 'هود', ayah: 84, page: 231,
      text: '۞ وَإِلَىٰ مَدْيَنَ أَخَاهُمْ شُعَيْبًۭا ۚ قَالَ يَٰقَوْمِ ٱعْبُدُوا۟ ٱللَّهَ مَا لَكُم مِّنْ إِلَٰهٍ غَيْرُهُۥ ۖ وَلَا تَنقُصُوا۟ ٱلْمِكْيَالَ وَٱلْمِيزَانَ ۚ إِنِّىٓ أَرَىٰكُم بِخَيْرٍۢ وَإِنِّىٓ أَخَافُ عَلَيْكُمْ عَذَابَ يَوْمٍۢ مُّحِيطٍۢ',
      reason: 'start', note: 'التمييز بين مطلع قصة شعيب في الأعراف وهود', updatedAt: recent
    }
  };
  ds.mutashabihat = getMutLibrary().slice(5, 11).map((x, idx) => ({
    id: 'demo_' + idx, p1: Math.min(x.p1, x.p2), p2: Math.max(x.p1, x.p2), note: x.note, createdAt: recent
  }));
  ds.dailyLog[dateOffsetStr(3)] = [158, 159, 160];
  ds.dailyLog[dateOffsetStr(2)] = [163, 164];
  ds.dailyLog[dateOffsetStr(1)] = [228, 231, 368];
  ds.dailyLog[todayStr()] = [1, 2, 158];
  return ds;
}

export function enterDemoMode() {
  if (!isDemoMode) {
    realStateBackup = state;
    isDemoMode = true;
    stateDeps.resetOnboardingDoneLabel();
    state = buildDemoState();
    document.getElementById('demoBanner')?.classList.add('active');
    document.body?.classList?.add('has-demo-banner');
    stateDeps.renderAll();
    stateDeps.syncMobileFloatingHud();
    stateDeps.fitMushafToViewport(true);
    stateDeps.showToast('تم تفعيل وضع المعاينة التجريبية — بياناتك الحقيقية محفوظة');
  }
}

export function exitDemoMode() {
  if (!isDemoMode) return;
  isDemoMode = false;
  stateDeps.resetOnboardingDoneLabel();
  state = realStateBackup || loadState();
  realStateBackup = null;
  document.getElementById('demoBanner')?.classList.remove('active');
  document.body?.classList?.remove('has-demo-banner');
  stateDeps.applyTheme();
  stateDeps.renderAll();
  stateDeps.syncMobileFloatingHud();
  stateDeps.fitMushafToViewport(true);
  stateDeps.showToast('تمت العودة لبياناتك الحقيقية');
}

// --- Page CRUD, snapshots & toggle ---
export function getPage(p) {
  return state.pages[String(p)] || { status: 'none', note: '', lastReviewed: '' };
}

export function isPageOverdue(p) {
  const d = getPage(p);
  if (d.status !== 'mastered') return false;
  if (!d.lastReviewed) return false;
  return daysSince(d.lastReviewed) >= (state.settings.staleDays || 30);
}

export function getUnitStats(start, end) {
  let mastered = 0, shaky = 0, weak = 0, none = 0, overdue = 0;
  const total = end - start + 1;
  for (let p = start; p <= end; p++) {
    const st = getPage(p).status;
    if (st === 'mastered') { mastered++; if (isPageOverdue(p)) overdue++; }
    else if (st === 'shaky') shaky++;
    else if (st === 'weak') weak++;
    else none++;
  }
  const score = Math.round(((mastered * 100) + (shaky * 55) + (weak * 20)) / total);
  return { total, mastered, shaky, weak, none, overdue, memorized: mastered + shaky + weak, score };
}

export function setPageData(p, patch, logToday = false, skipSave = false) {
  const key = String(p);
  const cur = getPage(p);
  const next = { ...cur, ...patch };
  if (next.status === 'none' && !next.note && !next.lastReviewed && next.prevStatus === undefined) {
    delete state.pages[key];
  } else {
    state.pages[key] = next;
  }
  if (logToday) {
    const t = todayStr();
    if (!state.dailyLog[t]) state.dailyLog[t] = [];
    const numP = Number(p);
    if (!state.dailyLog[t].includes(numP)) {
      state.dailyLog[t].push(numP);
      if (!skipSave) stateDeps.checkDailyGoalCelebration();
    }
    stateDeps.recordKhatmahPageReview(numP);
    if (state.reviewDeferrals && state.reviewDeferrals[key]) {
      delete state.reviewDeferrals[key];
    }
  }
  if (!skipSave) saveState(true, { singlePage: Number(p) });
}

export function removePageFromTodayLog(p) {
  const t = todayStr();
  const arr = state.dailyLog[t];
  if (!arr) return;
  const idx = arr.indexOf(Number(p));
  if (idx !== -1) arr.splice(idx, 1);
}

export function snapshotPage(p) {
  const key = String(p);
  const exists = Object.prototype.hasOwnProperty.call(state.pages, key);
  const t = todayStr();
  const loggedToday = Boolean(state.dailyLog[t] && state.dailyLog[t].includes(Number(p)));
  const khatmahHadPage = Boolean(state.khatmahPlan?.reviewedPages?.includes(Number(p)));
  const prevDeferral = state.reviewDeferrals?.[key] || '';
  return { p: Number(p), data: exists ? { ...state.pages[key] } : null, loggedToday, logDate: t, khatmahHadPage, prevDeferral };
}

export function restorePageSnapshot(snap) {
  if (!snap) return;
  const key = String(snap.p);
  if (snap.data) {
    state.pages[key] = { ...snap.data };
  } else {
    delete state.pages[key];
  }
  if (!snap.loggedToday && state.dailyLog[snap.logDate]) {
    const idx = state.dailyLog[snap.logDate].indexOf(snap.p);
    if (idx !== -1) state.dailyLog[snap.logDate].splice(idx, 1);
  }
  if (!snap.khatmahHadPage && Array.isArray(state.khatmahPlan?.reviewedPages)) {
    const kIdx = state.khatmahPlan.reviewedPages.indexOf(snap.p);
    if (kIdx !== -1) state.khatmahPlan.reviewedPages.splice(kIdx, 1);
  }
  if (snap.prevDeferral) {
    if (!state.reviewDeferrals) state.reviewDeferrals = {};
    state.reviewDeferrals[key] = snap.prevDeferral;
  }
  saveState();
}

// Tapping the same status again on the same day undoes the tap; on a later day it records a new review
export function applyPageStatusToggle(p, targetStatus, logToday = true) {
  const key = String(p);
  const cur = getPage(p);
  const curStatus = cur.status || 'none';
  const t = todayStr();

  if (curStatus === 'none' && targetStatus === 'none' && cur.toggledOn !== t) {
    return { reverted: false, changed: false, from: 'none', to: 'none' };
  }
  if (curStatus === targetStatus && cur.toggledOn === t) {
    const prevStatus = cur.prevStatus || 'none';
    const prevLastReviewed = cur.prevLastReviewed || '';

    if (cur.addedLogDate === t) removePageFromTodayLog(p);

    const restored = {
      status: prevStatus,
      note: cur.note || '',
      lastReviewed: prevLastReviewed
    };
    if (restored.status === 'none' && !restored.note && !restored.lastReviewed) {
      delete state.pages[key];
    } else {
      state.pages[key] = restored;
    }
    saveState();
    return { reverted: true, changed: true, from: curStatus, to: prevStatus };
  }

  const alreadyLoggedToday = Boolean(state.dailyLog[t] && state.dailyLog[t].includes(Number(p)));
  const patch = {
    status: targetStatus,
    prevStatus: curStatus,
    prevLastReviewed: cur.lastReviewed || '',
    toggledOn: t,
    addedLogDate: (logToday && targetStatus !== 'none' && !alreadyLoggedToday) ? t : ''
  };
  patch.lastReviewed = targetStatus !== 'none' ? t : '';
  setPageData(p, patch, logToday && targetStatus !== 'none');
  return { reverted: false, changed: true, from: curStatus, to: targetStatus };
}

// --- Bookmarks & Mutashabihat lookup helpers ---
export function getBookmarksArray() {
  return Object.values(state.ayahBookmarks || {});
}

export function getBookmarksCountMap() {
  const map = Object.create(null);
  const all = getBookmarksArray();
  for (let i = 0; i < all.length; i++) {
    const pg = all[i].page;
    map[pg] = (map[pg] || 0) + 1;
  }
  return map;
}

export function getMutashabihatCountMap() {
  const map = Object.create(null);
  const list = state.mutashabihat || [];
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    map[m.p1] = (map[m.p1] || 0) + 1;
    map[m.p2] = (map[m.p2] || 0) + 1;
  }
  return map;
}

export function getBookmarksForPage(p) {
  return getBookmarksArray()
    .filter(b => Number(b.page) === Number(p))
    .sort((a, b) => (a.surah - b.surah) || (a.ayah - b.ayah));
}

export function countBookmarksInRange(start, end, bmMap = null) {
  if (bmMap) {
    let total = 0;
    for (let p = start; p <= end; p++) total += (bmMap[p] || 0);
    return total;
  }
  return getBookmarksArray().filter(b => b.page >= start && b.page <= end).length;
}

export function getSmartPageForUnit(start, end, bmMap = null) {
  let firstShaky = 0, firstBm = 0, firstOverdue = 0;
  for (let p = start; p <= end; p++) {
    const pd = getPage(p);
    if (pd.status === 'weak') return { page: p, reason: 'weak' };
    if (!firstShaky && pd.status === 'shaky') firstShaky = p;
    if (!firstBm && (bmMap ? (bmMap[p] || 0) > 0 : getBookmarksForPage(p).length > 0)) firstBm = p;
    if (!firstOverdue && isPageOverdue(p)) firstOverdue = p;
  }
  if (firstShaky) return { page: firstShaky, reason: 'shaky' };
  if (firstBm) return { page: firstBm, reason: 'bookmark' };
  if (firstOverdue) return { page: firstOverdue, reason: 'overdue' };
  return { page: start, reason: 'start' };
}

// --- Last read page & persistence protection ---
export function getLastReadPage() {
  const fromSettings = Number(state?.settings?.lastReadPage || 0);
  if (fromSettings >= 1 && fromSettings <= 604) return fromSettings;
  try {
    const p = parseInt(localStorage.getItem(LAST_PAGE_KEY) || '', 10);
    return (p >= 1 && p <= 604) ? p : 0;
  } catch { return 0; }
}

export function resolveInitialMushafPage(stateObj = state, storedLastPage = 0) {
  const fromSettings = Number(stateObj?.settings?.lastReadPage || 0);
  if (Number.isInteger(fromSettings) && fromSettings >= 1 && fromSettings <= 604) return fromSettings;
  const fromLegacy = Number(storedLastPage || 0);
  if (Number.isInteger(fromLegacy) && fromLegacy >= 1 && fromLegacy <= 604) return fromLegacy;
  const pages = stateObj?.pages || {};
  const memorizedPages = Object.entries(pages)
    .filter(([k, v]) => isPageNumber(Number(k)) && v && v.status && v.status !== 'none')
    .map(([k, v]) => ({ page: Number(k), status: v.status }))
    .sort((a, b) => a.page - b.page);
  if (memorizedPages.length) {
    const weak = memorizedPages.find(x => x.status === 'weak');
    if (weak) return weak.page;
    const shaky = memorizedPages.find(x => x.status === 'shaky');
    if (shaky) return shaky.page;
    return memorizedPages[0].page;
  }
  return 1;
}

export function saveLastReadPage(p) {
  const page = Number(p);
  if (!Number.isInteger(page) || page < 1 || page > 604) return;
  if (state && state.settings) state.settings.lastReadPage = page;
  try { localStorage.setItem(LAST_PAGE_KEY, String(page)); } catch {}
  if (!isDemoMode) scheduleNavSave(page, 450);
}

// --- LocalStorage LRU cache helpers (shared by Mushaf, Tajweed & Backup Storage UI) ---
export function _readCacheObj(storageKey) {
  try {
    if (typeof localStorage === 'undefined') return {};
    const parsed = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}

export function _writeCacheLRU(storageKey, maxEntries, pageNum, value) {
  if (typeof localStorage === 'undefined') return;
  const k = String(pageNum);
  const cache = _readCacheObj(storageKey);
  if (Object.prototype.hasOwnProperty.call(cache, k)) delete cache[k];
  cache[k] = value;
  const keys = Object.keys(cache);
  while (keys.length > maxEntries) {
    delete cache[keys.shift()];
  }
  while (keys.length >= 0) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(cache));
      return;
    } catch {
      if (!keys.length) return;
      delete cache[keys.shift()];
    }
  }
}

export function _touchCacheLRU(storageKey, pageNum) {
  try {
    if (typeof localStorage === 'undefined') return null;
    const cache = _readCacheObj(storageKey);
    const k = String(pageNum);
    if (!Object.prototype.hasOwnProperty.call(cache, k)) return null;
    const val = cache[k];
    const keys = Object.keys(cache);
    if (keys[keys.length - 1] !== k) {
      delete cache[k];
      cache[k] = val;
      try { localStorage.setItem(storageKey, JSON.stringify(cache)); } catch {}
    }
    return val;
  } catch { return null; }
}

export function savePageToCache(pageNum, ayahs) { _writeCacheLRU(QURAN_CACHE_KEY, QURAN_CACHE_MAX, pageNum, ayahs); }
export function saveTajweedToCache(pageNum, map) { _writeCacheLRU(TAJWEED_CACHE_KEY, TAJWEED_CACHE_MAX, pageNum, { at: Date.now(), map }); }
export function purgeOldCaches() {
  try {
    if (typeof localStorage === 'undefined') return;
    ['miqyas_quran_page_cache_v1', 'miqyas_tajweed_cache_v1'].forEach(k => localStorage.removeItem(k));
    const fresh = Object.entries(_readCacheObj(TAJWEED_CACHE_KEY)).filter(([, v]) => Date.now() - v.at < TAJWEED_CACHE_MS);
    localStorage.setItem(TAJWEED_CACHE_KEY, JSON.stringify(Object.fromEntries(fresh)));
  } catch {}
}

export function initStoragePersistenceGuard() {
  try {
    if (typeof localStorage === 'undefined' || !localStorage.getItem(STORAGE_KEY)) return;
    navigator.storage?.persist?.().catch(() => {});
    const last = Number(localStorage.getItem('atqin_last_backup'));
    if (!last) {
      localStorage.setItem('atqin_last_backup', String(Date.now()));
    } else if (Date.now() - last > 21 * 86400000) {
      setTimeout(() => stateDeps.showToast('تذكير: صدّر نسخة احتياطية JSON لحفظ تقدمك', null, 6000), 1500);
    }
  } catch {}
}
