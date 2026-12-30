// ========================
// 2. STATE & STORAGE (100% BACKWARD-COMPATIBLE WITH miqyas_hifz_v3)
// ========================
const STORAGE_KEY = 'miqyas_hifz_v3';
const QURAN_CACHE_KEY = 'miqyas_quran_page_cache_v2';
const TAJWEED_CACHE_KEY = 'miqyas_tajweed_cache_v2';
const LAST_PAGE_KEY = 'miqyas_last_page_v1';
const HINTS_STORAGE_KEY = 'atqin_hints_v1';
// ضع رابط نموذج الملاحظات هنا (Google Form أو Tally) — سطر واحد يحدّث جميع أزرار الملاحظات في التطبيق
const FEEDBACK_URL = 'https://forms.gle/REPLACE_WITH_YOUR_FORM_ID';
const BUNDLED_MUSHAF_URL = './data/mushaf-uthmani-604.json';
const RADAR_DATA_URL = './data/mutashabihat-radar.json';
const QURAN_CACHE_MAX = 65;
const TAJWEED_CACHE_MAX = 40;
const TAJWEED_CACHE_MS = 7 * 86400000; // Quran Foundation terms: keep their content one week at most
let bundledMushafPages = null;
let bundledMushafPromise = null;
const hydratedPageCache = new Map();

function defaultState() {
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
    khatmahPlan: null,
    readingRibbon: null,
    offlineAudioMeta: {}
  };
}

let isDemoMode = false;
let realStateBackup = null;
let state = loadState();
let mushafMode = 'surahs';
let currentFilter = 'all';
let currentBmFilter = 'all';
let activeUnit = null;
let unitTool = 'brush';
let currentBrush = 'mastered';
let selectedDetailPage = null;
let quizState = null;
let previewMutItems = [];

// Reader & Feature State
let readerPage = null;
let readerAyahs = [];
let readerSelectedKey = null;
let readerSelectedReason = 'forget';
let readerSelectedTajweedType = '';
let readerMaskMode = false;
let readerRevealStage = Object.create(null); // 0=hidden, 1=first 2 words hint, 2=full
let readerMutExpanded = false;
let readerTajweedMode = false;
let readerTajweedMap = null;
let readerTajweedLoading = false;
let readerActiveTjRule = null;
let readerMobileTray = null; // null | 'audio' | 'grade' | 'wird'
let readerToolsOpen = false;
let readerToolsOpener = null;
let lastAutoFittedFontRem = 1.38;

// Mutashabihat Radar offline graph & UI state
let radarGraphData = null;
let radarLoadPromise = null;
let radarModalState = { open: false, ayahKey: '', twinIdx: 0, links: [] };
let radarTabState = { type: 'all', query: '', limit: 25 };
let _radarTabSearchTimer = null;

// Unified shared audio engine (single persistent <audio> + bounded Blob lookahead prefetch)
const AUDIO_RANGE_REPEATS = [1, 2, 3, 5, 0]; // 0 = continuous repeat
const AUDIO_AYAH_REPEATS = [1, 2, 3, 5, 7];
const AUDIO_OFFLINE_CACHE = 'atqin-audio-offline-v1';
const quranAudio = new Audio();
quranAudio.preload = 'auto';
let audioState = {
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
  offlineDownloading: null // { reciterId, surah, pct, controller } | null
};
let quizMode = 'passage'; // 'passage' | 'bridges' | 'cleanup' | 'pages'
let quizShowSurah = true;
let tafsirReqId = 0;
let listenerSession = {
  active: false,
  page: null,
  visitedPages: [],
  pageMarks: Object.create(null), // pageNum -> { [ayahKey]: { mark: 'hesitation'|'mistake', ayah } }
  pageRatings: Object.create(null), // pageNum -> 'mastered'|'shaky'|'weak'|'skip'
  saveToCleanup: true
};
let fullMapFilter = 'all';
let fullMapSelectedPage = null;
let wakeLockSentinel = null;
let celebratedGoalDate = '';
let onboardingDoneLabel = '';
let onboardingFirstPage = 1;
let onboardingBannerDismissed = false;
let readerReturnOrigin = null; // { tab, label } | null
let mushafFocusMode = false;
let mushafDrawerOpen = false;
let desktopSidebarCollapsed = false;
let mushafDrawerOpener = null;

function dismissOnboardingBanner() {
  onboardingBannerDismissed = true;
  onboardingDoneLabel = '';
  const el = document.getElementById('heroOnboarding');
  if (el) el.style.display = 'none';
}

function getDismissedHints() {
  try { return JSON.parse(localStorage.getItem(HINTS_STORAGE_KEY) || '{}') || {}; }
  catch { return {}; }
}

function dismissHint(name) {
  const map = getDismissedHints();
  map[name] = 1;
  try { localStorage.setItem(HINTS_STORAGE_KEY, JSON.stringify(map)); } catch {}
  const el = document.getElementById('hint-' + name);
  if (el) el.style.display = 'none';
}

function syncHintVisibility(name) {
  const el = document.getElementById('hint-' + name);
  if (!el) return;
  const dismissed = Boolean(getDismissedHints()[name]);
  el.style.display = dismissed ? 'none' : 'flex';
}

function formatMasteredInterval() {
  const d = Math.max(1, Number(state.settings.staleDays) || 30);
  if (d === 1) return 'بعد يوم';
  if (d === 2) return 'بعد يومين';
  if (d <= 10) return `بعد ${d} أيام`;
  return `بعد ${d} يوماً`;
}

function buildRatingButtonsHtml(handlerName, argPrefix = '', activeStatus = '') {
  const pfx = argPrefix ? `${argPrefix}, ` : '';
  const items = [
    { key: 'mastered', title: 'متقن', sub: formatMasteredInterval() },
    { key: 'shaky', title: 'تحتاج تثبيت', sub: 'تُراجع غداً' },
    { key: 'weak', title: 'ضعيف', sub: 'تبقى لليوم' }
  ];
  return items.map(it => {
    const active = activeStatus === it.key;
    return `
      <button type="button" class="grade-btn st-${it.key} ${active ? 'is-active' : ''}" title="اضغط مرة ثانية للتراجع" onclick="${handlerName}(${pfx}'${it.key}')">
        <span class="grade-btn-title">${active ? '✓ ' : ''}${it.title}</span>
        <span class="grade-btn-sub">${it.sub}</span>
      </button>
    `;
  }).join('');
}

function onboardingQuickPick(startP, endP, label) {
  const before = JSON.stringify(state);
  for (let p = startP; p <= endP; p++) {
    const cur = getPage(p);
    if (cur.status === 'none') {
      setPageData(p, { status: 'mastered', lastReviewed: '', prevStatus: 'none', prevLastReviewed: '' }, false, true);
    }
  }
  saveState();
  onboardingDoneLabel = label;
  onboardingFirstPage = startP;
  renderAll();
  toastWithUndo(`تم تسجيل «${label}» في محفوظك`, before);
}

function onboardingStartReview() {
  const firstP = onboardingFirstPage || 1;
  onboardingDoneLabel = '';
  renderGlobalStats();
  const queue = buildReviewQueue();
  if (queue.length) {
    switchTab('review');
  } else {
    openPageReader(firstP);
  }
}

function haptic(pattern = 10) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch {}
}

async function acquireWakeLock() {
  try {
    if ('wakeLock' in navigator && !wakeLockSentinel) {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
      wakeLockSentinel.addEventListener('release', () => { wakeLockSentinel = null; });
    }
  } catch {}
}

function releaseWakeLock() {
  try {
    if (wakeLockSentinel) {
      const s = wakeLockSentinel;
      wakeLockSentinel = null;
      s.release().catch(() => {});
    }
  } catch {}
}

function syncWakeLock() {
  const readerOpen = Boolean(readerPage);
  const listenerOn = Boolean(listenerSession && listenerSession.active);
  const quizOpen = Boolean(quizState && (
    quizState.mode === 'cleanup'
      ? quizState.index < (quizState.cleanupQueue?.length || 0)
      : quizState.mode === 'mutashabihat'
        ? quizState.index < (quizState.mutQueue?.length || 0)
        : quizState.mode === 'endings'
          ? quizState.index < (quizState.endingsQueue?.length || 0)
          : quizState.index < (quizState.pages?.length || 0)
  ));
  const audioPlaying = Boolean(audioState && audioState.playing);
  if (readerOpen || listenerOn || quizOpen || audioPlaying) acquireWakeLock();
  else releaseWakeLock();
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') syncWakeLock();
});

function checkDailyGoalCelebration() {
  const t = todayStr();
  const doneToday = (state.dailyLog[t] || []).length;
  const target = state.settings.dailyTarget || 10;
  if (doneToday >= target && celebratedGoalDate !== t) {
    celebratedGoalDate = t;
    haptic([15, 45, 20]);
    setTimeout(() => {
      showToast(`ما شاء الله! أتممت وردك اليومي (${doneToday} / ${target} صفحة)`);
    }, 350);
  }
}

function getStreakData() {
  const days = [];
  const arAbbr = ['أح', 'اث', 'ثل', 'أر', 'خم', 'جم', 'سب'];
  const today = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    const count = (state.dailyLog[key] || []).length;
    days.push({ key, letter: i === 0 ? 'اليوم' : arAbbr[d.getDay()], done: count > 0, count, isToday: i === 0 });
  }
  // Calculate consecutive streak ending today (or yesterday if today hasn't started yet)
  let streak = 0;
  const check = new Date(today);
  const todayKey = todayStr();
  if (!((state.dailyLog[todayKey] || []).length > 0)) {
    check.setDate(check.getDate() - 1);
  }
  for (let i = 0; i < 365; i++) {
    const k = `${check.getFullYear()}-${String(check.getMonth()+1).padStart(2,'0')}-${String(check.getDate()).padStart(2,'0')}`;
    if ((state.dailyLog[k] || []).length > 0) {
      streak++;
      check.setDate(check.getDate() - 1);
    } else {
      break;
    }
  }
  return { days, streak };
}

function formatArabicDays(n) {
  const v = Math.max(0, Math.floor(Number(n) || 0));
  if (v === 1) return 'يوم واحد';
  if (v === 2) return 'يومان';
  if (v === 0 || (v >= 3 && v <= 10)) return `${v} أيام`;
  return `${v} يوماً`;
}

function formatShareRatio(val, total) {
  return `${val} من ${total}`;
}

function toArabicIndic(n) {
  return String(n ?? '').replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

function getJuzForPage(p) {
  const num = Number(p);
  const j = JUZS.find(x => num >= x.start && num <= x.end);
  return j ? j.id : 1;
}

function isSinglePageSurah(surahObj) {
  return Boolean(surahObj && Number(surahObj.start) === Number(surahObj.end));
}

function clampSettingInt(rawValue, min, max, fallback) {
  const parsed = parseInt(String(rawValue ?? '').trim(), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function shouldLogBrushPaint(prevStatus, targetStatus) {
  return Boolean(prevStatus && prevStatus !== 'none' && targetStatus !== 'none');
}

function isFeedbackConfigured() {
  return typeof FEEDBACK_URL === 'string' && FEEDBACK_URL.trim().length > 0 && !FEEDBACK_URL.includes('REPLACE_WITH_YOUR_FORM_ID');
}

function syncFeedbackVisibility() {
  const show = isFeedbackConfigured();
  const backupRow = document.getElementById('backupFeedbackRow');
  const guideBtn = document.getElementById('guideFeedbackBtn');
  if (backupRow) backupRow.style.display = show ? 'flex' : 'none';
  if (guideBtn) guideBtn.style.display = show ? '' : 'none';
}

function renderStreakStrip() {
  const el = document.getElementById('streakStrip');
  if (!el) return;
  const { days, streak } = getStreakData();
  const unit = streak === 1 ? 'يوم' : streak === 2 ? 'يومان' : (streak >= 3 && streak <= 10) || streak === 0 ? 'أيام' : 'يوماً';
  el.innerHTML = `
    <div class="streak-head">
      <div class="streak-info">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--gold)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
        <span>الالتزام الأسبوعي</span>
      </div>
      <span class="streak-count-muted">${streak} ${unit}</span>
    </div>
    <div class="streak-days" title="آخر 7 أيام">
      ${days.map(d => `
        <div class="sday ${d.done ? 'done' : ''} ${d.isToday ? 'today' : ''}" title="${d.key}: ${d.count} صفحة">
          <span class="sday-dot">${d.done ? '✓' : '<span class="sday-dot-idle"></span>'}</span>
          <span>${d.letter}</span>
        </div>
      `).join('')}
    </div>
  `;
}

function splitFirstTwoWords(text) {
  const words = String(text || '').trim().split(/\s+/);
  if (words.length <= 2) return { head: text, rest: '' };
  return { head: words.slice(0, 2).join(' '), rest: words.slice(2).join(' ') };
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function dateOffsetStr(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

let _cachedDayStr = '';
let _cachedDayMs = 0;
function daysSince(dateStr) {
  if (!dateStr) return 9999;
  const t = todayStr();
  if (t !== _cachedDayStr) {
    _cachedDayStr = t;
    _cachedDayMs = new Date(t + 'T00:00:00').getTime();
  }
  return Math.floor((_cachedDayMs - new Date(dateStr + 'T00:00:00').getTime()) / 86400000);
}

function dateAddDays(dateStr, deltaDays) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  const base = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  base.setDate(base.getDate() + (Number(deltaDays) || 0));
  return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`;
}

function pruneExpiredDeferrals(deferrals, today = todayStr()) {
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

function buildBacklogSpreadPlan(queue, dailyTarget = 10, days = 5, today = todayStr()) {
  const items = Array.isArray(queue) ? queue : [];
  const totalDays = Math.max(2, Math.min(14, Math.floor(Number(days) || 5)));
  const keepToday = Math.max(1, Math.min(items.length, Math.max(1, Number(dailyTarget) || 10)));
  const deferrals = {};
  const deferredItems = items.slice(keepToday);
  const futureDays = totalDays - 1;
  deferredItems.forEach((entry, idx) => {
    const p = typeof entry === 'number' ? entry : Number(entry?.p);
    if (!isPageNumber(p)) return;
    const dayOffset = 1 + Math.floor((idx * futureDays) / deferredItems.length);
    deferrals[String(p)] = dateAddDays(today, Math.min(futureDays, dayOffset));
  });
  return {
    keepTodayCount: keepToday,
    deferredCount: Object.keys(deferrals).length,
    deferrals
  };
}

function createWirdSession(queue, cap = 10, startPage = null) {
  const seen = new Set();
  const allPages = [];
  (Array.isArray(queue) ? queue : []).forEach(x => {
    const p = typeof x === 'number' ? x : Number(x?.p);
    if (isPageNumber(p) && !seen.has(p)) {
      seen.add(p);
      allPages.push(p);
    }
  });
  const limit = Math.max(1, Number(cap) || 10);
  const pages = allPages.slice(0, limit);
  const sp = Number(startPage);
  let startIdx = 0;
  if (isPageNumber(sp)) {
    const inPages = pages.indexOf(sp);
    if (inPages !== -1) {
      startIdx = inPages;
    } else if (allPages.includes(sp)) {
      pages.push(sp);
      startIdx = pages.length - 1;
    } else {
      pages.unshift(sp);
      startIdx = 0;
    }
  }
  return {
    active: pages.length > 0,
    queue: pages,
    index: startIdx,
    completedPages: [],
    completedCount: 0,
    total: pages.length
  };
}

function findNextUncompletedWirdIndex(session, fromIndex = session?.index ?? 0) {
  if (!session || !Array.isArray(session.queue) || !session.queue.length) return -1;
  const done = new Set(Array.isArray(session.completedPages) ? session.completedPages : []);
  const n = session.queue.length;
  const start = Math.max(0, Math.min(n - 1, Number(fromIndex) || 0));
  for (let i = start + 1; i < n; i++) {
    if (!done.has(session.queue[i])) return i;
  }
  for (let i = 0; i < start; i++) {
    if (!done.has(session.queue[i])) return i;
  }
  return -1;
}

function stepWirdQueueNav(session, delta) {
  if (!session || !session.active || !session.queue?.length) {
    return { moved: false, finished: false, page: null };
  }
  const nextIdx = (session.index || 0) + (Number(delta) || 0);
  if (delta > 0 && nextIdx >= session.queue.length) {
    return { moved: false, finished: true, page: null };
  }
  if (nextIdx < 0) {
    return { moved: false, finished: false, page: session.queue[0] };
  }
  session.index = nextIdx;
  return { moved: true, finished: false, page: session.queue[nextIdx] };
}

function advanceWirdSession(session, markCompleted = true) {
  if (!session || !session.active) return { done: true, nextPage: null };
  if (!Array.isArray(session.completedPages)) session.completedPages = [];
  const curP = session.queue[session.index];
  if (markCompleted) {
    if (isPageNumber(curP) && !session.completedPages.includes(curP)) {
      session.completedPages.push(curP);
    }
    session.completedCount = Math.min(session.total, (session.completedCount || 0) + 1);
  }
  session.index = (session.index || 0) + 1;
  if (session.index >= session.queue.length) {
    session.active = false;
    return { done: true, nextPage: null };
  }
  return { done: false, nextPage: session.queue[session.index] };
}

function calculateKhatmahPace(plan, today = todayStr()) {
  if (!plan || !plan.startDate || !plan.targetDate) return null;
  const totalPages = Math.max(1, Math.min(604, Number(plan.totalPages) || 604));
  const reviewedSet = new Set(Array.isArray(plan.reviewedPages) ? plan.reviewedPages.map(Number).filter(isPageNumber) : []);
  const reviewedCount = Math.min(totalPages, reviewedSet.size);
  const remainingPages = Math.max(0, totalPages - reviewedCount);

  const toDayMs = s => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : Date.UTC(2026, 0, 1);
  };
  const startMs = toDayMs(plan.startDate);
  const targetMs = toDayMs(plan.targetDate);
  const todayMs = toDayMs(today);

  const totalDays = Math.max(1, Math.round((targetMs - startMs) / 86400000));
  const daysLeft = Math.max(1, Math.round((targetMs - todayMs) / 86400000));
  const elapsedDays = Math.max(0, Math.min(totalDays, Math.round((todayMs - startMs) / 86400000)));
  const pagesPerDay = remainingPages === 0 ? 0 : Math.ceil(remainingPages / daysLeft);
  const expectedByToday = Math.min(totalPages, Math.round((totalPages * elapsedDays) / totalDays));
  const delta = reviewedCount - expectedByToday;
  const pct = Math.min(100, Math.round((reviewedCount / totalPages) * 100));

  let status = 'onTrack';
  if (remainingPages === 0) status = 'completed';
  else if (delta >= 2) status = 'ahead';
  else if (delta <= -2) status = 'behind';

  return {
    totalPages,
    reviewedCount,
    remainingPages,
    totalDays,
    elapsedDays,
    daysLeft,
    pagesPerDay,
    expectedByToday,
    delta,
    pct,
    status
  };
}

function recordKhatmahPageReview(p) {
  const plan = state?.khatmahPlan;
  if (!plan || !isPageNumber(Number(p))) return;
  if (!Array.isArray(plan.reviewedPages)) plan.reviewedPages = [];
  const numP = Number(p);
  if (!plan.reviewedPages.includes(numP)) {
    plan.reviewedPages.push(numP);
  }
}

function loadState() {
  let raw = null;
  try {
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
      khatmahPlan: (parsed.khatmahPlan && typeof parsed.khatmahPlan === 'object') ? parsed.khatmahPlan : null,
      readingRibbon: (parsed.readingRibbon && typeof parsed.readingRibbon === 'object') ? parsed.readingRibbon : null,
      offlineAudioMeta: (parsed.offlineAudioMeta && typeof parsed.offlineAudioMeta === 'object') ? parsed.offlineAudioMeta : {}
    };
    repairOldContent(loaded);
    return loaded;
  } catch {
    // Keep the unreadable data: the next save would overwrite the only copy
    try { if (raw) localStorage.setItem(STORAGE_KEY + '_corrupt', raw); } catch {}
    return defaultState();
  }
}

// Copies of our own content saved before v15: wrong library pages, and the basmala glued to ayah 1
function repairOldContent(st) {
  st.mutashabihat.filter(Boolean).forEach(m => {
    const fixed = MUTASHABIHAT_LIBRARY.find(x => x.was && x.was[0] === m.p1 && x.was[1] === m.p2 &&
      x.note.split(' (')[0] === String(m.note).split(' (')[0]);
    if (fixed) Object.assign(m, { p1: Math.min(fixed.p1, fixed.p2), p2: Math.max(fixed.p1, fixed.p2), note: fixed.note });
  });
  Object.values(st.ayahBookmarks).forEach(b => {
    if (typeof b?.text === 'string') b.text = stripLeadingBasmala(b.text, b.surah, b.ayah);
  });
}

const isPageNumber = p => Number.isInteger(p) && p >= 1 && p <= 604;

// A backup file is outside input: keep only known fields with valid values (they are printed into HTML)
function sanitizeBackup(data) {
  const isObj = x => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
  if (!isObj(data) || !isObj(data.pages)) throw new Error('not a backup');
  const isDay = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
  const day = x => isDay(x) ? x : '';
  const text = x => typeof x === 'string' ? x : '';
  const status = x => ['mastered', 'shaky', 'weak'].includes(x) ? x : 'none';
  const out = { pages: {}, ayahBookmarks: {}, mutashabihat: [], dailyLog: {}, settings: {} };

  Object.entries(data.pages).forEach(([k, d]) => {
    if (!isPageNumber(Number(k)) || !isObj(d)) return;
    const page = { status: status(d.status), note: text(d.note), lastReviewed: day(d.lastReviewed) };
    if (d.prevStatus !== undefined) Object.assign(page, { prevStatus: status(d.prevStatus), prevLastReviewed: day(d.prevLastReviewed) });
    out.pages[Number(k)] = page;
  });
  Object.values(isObj(data.ayahBookmarks) ? data.ayahBookmarks : {}).forEach(b => {
    if (!isObj(b)) return;
    const surah = Number(b.surah), ayah = Number(b.ayah), page = Number(b.page);
    if (!SURAHS.some(x => x.id === surah) || !Number.isInteger(ayah) || ayah < 1 || ayah > 286 || !isPageNumber(page)) return;
    const key = `${surah}:${ayah}`;
    const streakNum = Number(b.cleanStreak);
    out.ayahBookmarks[key] = {
      key, surah, surahName: getSurahName(surah), ayah, page, text: text(b.text),
      reason: Object.hasOwn(BOOKMARK_REASONS, b.reason) ? b.reason : 'general',
      note: text(b.note), updatedAt: day(b.updatedAt),
      ...(Number.isInteger(streakNum) && streakNum > 0 ? { cleanStreak: streakNum } : {}),
      ...(Object.hasOwn(TAJWEED_SUBTYPES, b.tajweedType) ? { tajweedType: b.tajweedType } : {})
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
  out.offlineAudioMeta = isObj(data.offlineAudioMeta) ? data.offlineAudioMeta : {};
  const defaults = defaultState().settings;
  Object.keys(defaults).forEach(k => {
    if (isObj(data.settings) && typeof data.settings[k] === typeof defaults[k]) out.settings[k] = data.settings[k];
  });
  repairOldContent(out);
  return out;
}

// Phone + computer: for each page and bookmark the most recently touched copy wins
function mergeBackup(cur, inc) {
  Object.entries(inc.pages).forEach(([p, d]) => {
    if (!cur.pages[p] || d.lastReviewed > (cur.pages[p].lastReviewed || '')) cur.pages[p] = d;
  });
  Object.entries(inc.ayahBookmarks).forEach(([k, b]) => {
    if (!cur.ayahBookmarks[k] || b.updatedAt > (cur.ayahBookmarks[k].updatedAt || '')) cur.ayahBookmarks[k] = b;
  });
  Object.entries(inc.dailyLog).forEach(([k, list]) => {
    cur.dailyLog[k] = [...new Set([...(cur.dailyLog[k] || []), ...list])];
  });
  inc.mutashabihat.forEach(m => {
    if (!cur.mutashabihat.some(x => x.p1 === m.p1 && x.p2 === m.p2 && normalizeAr(x.note) === normalizeAr(m.note))) cur.mutashabihat.push(m);
  });
}

let appStateVersion = 1;
const dirtyTabs = {
  drawerDataDirty: true,
  drawerCurrentOnly: false,
  review: true,
  quiz: true,
  mutashabihat: true,
  backup: true
};
const renderedMutSubVersion = { radar: 0, lib: 0, my: 0 };
let _pendingNavSaveTimer = null;
let _pendingNavPage = null;
let _drawerRowsMeta = [];

function markTabsDirty(tabs = null) {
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

function flushPendingNavSave() {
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

function scheduleNavSave(page, delayMs = 450) {
  _pendingNavPage = page;
  if (_pendingNavSaveTimer !== null) clearTimeout(_pendingNavSaveTimer);
  _pendingNavSaveTimer = setTimeout(() => {
    _pendingNavSaveTimer = null;
    flushPendingNavSave();
  }, delayMs);
}

function saveState(markDirty = true, opts = null) {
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
    if (singleP && updateDrawerRowsInPlaceForPage(singleP)) {
      markTabsDirty(['review', 'quiz', 'mutashabihat', 'backup']);
    } else {
      markTabsDirty();
    }
  }
  if (isDemoMode) return; // Never overwrite real user localStorage while in Demo Mode!
  const payload = JSON.stringify(state);
  try {
    localStorage.setItem(STORAGE_KEY, payload);
  } catch (err) {
    // Auto-free temporary page & tajweed caches if localStorage hits quota
    try {
      localStorage.removeItem(TAJWEED_CACHE_KEY);
      localStorage.removeItem(QURAN_CACHE_KEY);
      localStorage.setItem(STORAGE_KEY, payload);
      showToast('تم تفريغ ذاكرة الصفحات المؤقتة تلقائياً لحماية بياناتك');
    } catch {
      showToast('مساحة التخزين ممتلئة! يرجى تصدير نسخة احتياطية JSON');
    }
  }
}

function buildDemoState() {
  const ds = defaultState();
  ds.settings.theme = state.settings.theme || 'dark';
  const recent = dateOffsetStr(4);
  const old = dateOffsetStr(36);
  // Al-Fatiha + half of Al-Baqarah + Surahs 6..114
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
  ds.mutashabihat = MUTASHABIHAT_LIBRARY.slice(5, 11).map((x, idx) => ({
    id: 'demo_' + idx, p1: Math.min(x.p1, x.p2), p2: Math.max(x.p1, x.p2), note: x.note, createdAt: recent
  }));
  ds.dailyLog[dateOffsetStr(3)] = [158, 159, 160];
  ds.dailyLog[dateOffsetStr(2)] = [163, 164];
  ds.dailyLog[dateOffsetStr(1)] = [228, 231, 368];
  ds.dailyLog[todayStr()] = [1, 2, 158];
  return ds;
}

function enterDemoMode() {
  if (!isDemoMode) {
    realStateBackup = state;
    isDemoMode = true;
    onboardingDoneLabel = '';
    state = buildDemoState();
    document.getElementById('demoBanner')?.classList.add('active');
    document.body?.classList?.add('has-demo-banner');
    renderAll();
    syncMobileFloatingHud();
    fitMushafToViewport(true);
    showToast('تم تفعيل وضع المعاينة التجريبية — بياناتك الحقيقية محفوظة');
  }
}

function exitDemoMode() {
  if (!isDemoMode) return;
  isDemoMode = false;
  onboardingDoneLabel = '';
  state = realStateBackup || loadState();
  realStateBackup = null;
  document.getElementById('demoBanner')?.classList.remove('active');
  document.body?.classList?.remove('has-demo-banner');
  applyTheme();
  renderAll();
  syncMobileFloatingHud();
  fitMushafToViewport(true);
  showToast('تمت العودة لبياناتك الحقيقية');
}

function getPage(p) {
  return state.pages[String(p)] || { status: 'none', note: '', lastReviewed: '' };
}

function setPageData(p, patch, logToday = false, skipSave = false) {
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
      if (!skipSave) checkDailyGoalCelebration();
    }
    recordKhatmahPageReview(numP);
    if (state.reviewDeferrals && state.reviewDeferrals[key]) {
      delete state.reviewDeferrals[key];
    }
  }
  if (!skipSave) saveState(true, { singlePage: Number(p) });
}

function removePageFromTodayLog(p) {
  const t = todayStr();
  const arr = state.dailyLog[t];
  if (!arr) return;
  const idx = arr.indexOf(Number(p));
  if (idx !== -1) arr.splice(idx, 1);
}

function snapshotPage(p) {
  const key = String(p);
  const exists = Object.prototype.hasOwnProperty.call(state.pages, key);
  const t = todayStr();
  const loggedToday = Boolean(state.dailyLog[t] && state.dailyLog[t].includes(Number(p)));
  const khatmahHadPage = Boolean(state.khatmahPlan?.reviewedPages?.includes(Number(p)));
  const prevDeferral = state.reviewDeferrals?.[key] || '';
  return { p: Number(p), data: exists ? { ...state.pages[key] } : null, loggedToday, logDate: t, khatmahHadPage, prevDeferral };
}

function restorePageSnapshot(snap) {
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
function applyPageStatusToggle(p, targetStatus, logToday = true) {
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

function getBookmarksArray() {
  return Object.values(state.ayahBookmarks || {});
}

function getBookmarksCountMap() {
  const map = Object.create(null);
  const all = getBookmarksArray();
  for (let i = 0; i < all.length; i++) {
    const pg = all[i].page;
    map[pg] = (map[pg] || 0) + 1;
  }
  return map;
}

function getMutashabihatCountMap() {
  const map = Object.create(null);
  const list = state.mutashabihat || [];
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    map[m.p1] = (map[m.p1] || 0) + 1;
    map[m.p2] = (map[m.p2] || 0) + 1;
  }
  return map;
}

function getBookmarksForPage(p) {
  return getBookmarksArray()
    .filter(b => Number(b.page) === Number(p))
    .sort((a, b) => (a.surah - b.surah) || (a.ayah - b.ayah));
}

function countBookmarksInRange(start, end, bmMap = null) {
  if (bmMap) {
    let total = 0;
    for (let p = start; p <= end; p++) total += (bmMap[p] || 0);
    return total;
  }
  return getBookmarksArray().filter(b => b.page >= start && b.page <= end).length;
}

function getSmartPageForUnit(start, end, bmMap = null) {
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

function getLastReadPage() {
  const fromSettings = Number(state?.settings?.lastReadPage || 0);
  if (fromSettings >= 1 && fromSettings <= 604) return fromSettings;
  try {
    const p = parseInt(localStorage.getItem(LAST_PAGE_KEY) || '', 10);
    return (p >= 1 && p <= 604) ? p : 0;
  } catch { return 0; }
}

function resolveInitialMushafPage(stateObj = state, storedLastPage = 0) {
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

function saveLastReadPage(p) {
  const page = Number(p);
  if (!Number.isInteger(page) || page < 1 || page > 604) return;
  if (state && state.settings) state.settings.lastReadPage = page;
  try { localStorage.setItem(LAST_PAGE_KEY, String(page)); } catch {}
  if (!isDemoMode) scheduleNavSave(page, 450);
}

function continueLastRead() {
  const p = resolveInitialMushafPage(state, getLastReadPage());
  openPageReader(p);
}

const TAB_RETURN_LABELS = {
  review: 'العودة إلى ورد اليوم',
  quiz: 'العودة إلى اختبرني',
  mutashabihat: 'العودة إلى المتشابهات',
  backup: 'العودة إلى بياناتي'
};

function buildReaderReturnOrigin(fromTab) {
  if (!fromTab || fromTab === 'mushaf') return null;
  const label = TAB_RETURN_LABELS[fromTab];
  return label ? { tab: fromTab, label } : null;
}

function getActiveTabName() {
  const activeSec = document.querySelector('.view-section.active');
  return (typeof activeSec?.id === 'string' && activeSec.id.startsWith('tab-')) ? activeSec.id.slice(4) : 'mushaf';
}

function syncReaderReturnBar() {
  const bar = document.getElementById('readerReturnBar');
  const chip = document.getElementById('readerReturnChip');
  if (!bar || !chip) return;
  if (readerReturnOrigin && getActiveTabName() === 'mushaf' && !(wirdSession && wirdSession.active)) {
    chip.textContent = `← ${readerReturnOrigin.label}`;
    bar.style.display = 'flex';
  } else {
    bar.style.display = 'none';
  }
}

function returnFromMushafReader() {
  if (!readerReturnOrigin) return;
  const origin = readerReturnOrigin;
  readerReturnOrigin = null;
  syncReaderReturnBar();
  if (origin.type === 'page' && isPageNumber(origin.page)) {
    openPageReader(origin.page, origin.ayahKey || null, 0);
    return;
  }
  if (origin.tab) switchTab(origin.tab, true);
}

let _cachedDesktopMode = null;
let _cachedViewportW = 0;
let _cachedViewportH = 0;

function refreshViewportMetricsCache() {
  _cachedDesktopMode = Boolean(window.matchMedia && window.matchMedia('(min-width: 1024px)').matches);
  _cachedViewportW = Math.round(window.innerWidth || 0);
  _cachedViewportH = Math.round(window.innerHeight || 0);
}

function isDesktopDrawerMode() {
  if (_cachedDesktopMode === null) refreshViewportMetricsCache();
  return _cachedDesktopMode;
}

function syncMushafDrawerA11y() {
  const drawer = document.getElementById('mushafDrawer');
  const backdrop = document.getElementById('mushafDrawerBackdrop');
  const shell = document.getElementById('mushafShell');
  const trigger = document.getElementById('mushafDrawerTriggerBtn');
  if (!drawer) return;

  const isDesktop = isDesktopDrawerMode();
  if (isDesktop) {
    mushafDrawerOpen = false;
    drawer.classList.remove('open');
    backdrop?.classList.remove('open');
    drawer.setAttribute('role', 'complementary');
    drawer.removeAttribute('aria-modal');
    if (shell) shell.classList.toggle('sidebar-collapsed', desktopSidebarCollapsed);
    if (trigger) trigger.setAttribute('aria-expanded', desktopSidebarCollapsed ? 'false' : 'true');
  } else {
    if (shell) shell.classList.remove('sidebar-collapsed');
    drawer.classList.toggle('open', mushafDrawerOpen);
    backdrop?.classList.toggle('open', mushafDrawerOpen);
    if (mushafDrawerOpen) {
      drawer.setAttribute('role', 'dialog');
      drawer.setAttribute('aria-modal', 'true');
    } else {
      drawer.removeAttribute('role');
      drawer.removeAttribute('aria-modal');
    }
    if (trigger) trigger.setAttribute('aria-expanded', mushafDrawerOpen ? 'true' : 'false');
    const mobileTrigger = document.getElementById('mobileDrawerBtn');
    if (mobileTrigger) mobileTrigger.setAttribute('aria-expanded', mushafDrawerOpen ? 'true' : 'false');
  }
  if (typeof syncLayerInertState === 'function') syncLayerInertState();
}

function scrollCurrentRowIntoView() {
  const listWrap = document.getElementById('mushafDrawerList');
  if (!listWrap) return;
  let activeIdx = -1;
  for (let i = 0; i < _drawerRowsMeta.length; i++) {
    if (_drawerRowsMeta[i].isCurrent) {
      activeIdx = i;
      break;
    }
  }
  if (activeIdx < 0) return;
  // Direct scrollTop calculation avoids synchronous layout reads & smooth-scroll animation jank during slide-in
  const ROW_STRIDE_PX = 71;
  const targetTop = Math.max(0, activeIdx * ROW_STRIDE_PX - 150);
  listWrap.scrollTop = targetTop;
}

const HUD_TAP_HINT_KEY = 'atqin_hud_tap_hint_seen';
let _readerSuppressClickUntil = 0;

function isMushafDrawerVisible() {
  return isDesktopDrawerMode() ? !desktopSidebarCollapsed : mushafDrawerOpen;
}

function updateDrawerCurrentRowHighlight(pageNum) {
  dirtyTabs.drawerCurrentOnly = false;
  if (!pageNum) return;
  if (_drawerRowsMeta.length) {
    for (let i = 0; i < _drawerRowsMeta.length; i++) {
      const m = _drawerRowsMeta[i];
      const isCur = pageNum >= m.start && pageNum <= m.end;
      if (isCur !== m.isCurrent) {
        m.isCurrent = isCur;
        m.el.classList.toggle('is-current', isCur);
      }
    }
    return;
  }
  const grid = document.getElementById('mushafGrid');
  if (!grid) return;
  const rows = grid.children;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const s = Number(row.dataset.start);
    const e = Number(row.dataset.end);
    if (!s || !e) continue;
    const isCur = pageNum >= s && pageNum <= e;
    if (isCur !== row.classList.contains('is-current')) {
      row.classList.toggle('is-current', isCur);
    }
  }
}

function openMushafDrawer(focusTargetId = 'mushafDrawerCloseBtn') {
  if (mushafFocusMode) toggleFocusMode(false);
  if (readerToolsOpen) closeReaderToolsSheet();
  const grid = document.getElementById('mushafGrid');
  const needsFullRender = dirtyTabs.drawerDataDirty || !grid || !grid.children.length;

  if (isDesktopDrawerMode()) {
    desktopSidebarCollapsed = false;
    if (needsFullRender) renderMushaf();
    else if (dirtyTabs.drawerCurrentOnly) updateDrawerCurrentRowHighlight(readerPage);
    syncMushafDrawerA11y();
    scrollCurrentRowIntoView();
    if (focusTargetId === 'searchInput') {
      document.getElementById('searchInput')?.focus({ preventScroll: true });
    }
    return;
  }
  if (mushafDrawerOpen) {
    if (focusTargetId) document.getElementById(focusTargetId)?.focus({ preventScroll: true });
    return;
  }
  mushafDrawerOpener = document.activeElement;
  mushafDrawerOpen = true;

  if (!needsFullRender) {
    // Instant O(1) path: 0 innerHTML rebuild, 0 layout reads, pure GPU slide-in!
    if (dirtyTabs.drawerCurrentOnly) updateDrawerCurrentRowHighlight(readerPage);
    syncMushafDrawerA11y();
    requestAnimationFrame(() => {
      if (!mushafDrawerOpen) return;
      scrollCurrentRowIntoView();
      document.getElementById(focusTargetId || 'mushafDrawerCloseBtn')?.focus({ preventScroll: true });
    });
  } else {
    // Unwarmed / bulk-mutated fallback: open drawer shell first so slide-in starts on frame 1, then populate
    syncMushafDrawerA11y();
    requestAnimationFrame(() => {
      if (!mushafDrawerOpen) return;
      renderMushaf();
      scrollCurrentRowIntoView();
      document.getElementById(focusTargetId || 'mushafDrawerCloseBtn')?.focus({ preventScroll: true });
    });
  }
}

function openDrawerAndFocusSearch() {
  openMushafDrawer('searchInput');
}

function closeMushafDrawer() {
  if (isDesktopDrawerMode()) {
    desktopSidebarCollapsed = true;
    syncMushafDrawerA11y();
    return;
  }
  if (!mushafDrawerOpen) return;
  mushafDrawerOpen = false;
  syncMushafDrawerA11y();
  const prev = mushafDrawerOpener;
  mushafDrawerOpener = null;
  if (prev && !prev.closest?.('[inert]')) prev.focus?.({ preventScroll: true });
}

function toggleMushafDrawer(force) {
  if (isDesktopDrawerMode()) {
    desktopSidebarCollapsed = typeof force === 'boolean' ? !force : !desktopSidebarCollapsed;
    if (!desktopSidebarCollapsed) {
      if (dirtyTabs.drawerDataDirty || !document.getElementById('mushafGrid')?.children?.length) {
        renderMushaf();
      } else if (dirtyTabs.drawerCurrentOnly) {
        updateDrawerCurrentRowHighlight(readerPage);
      }
    }
    syncMushafDrawerA11y();
    if (!desktopSidebarCollapsed) scrollCurrentRowIntoView();
    return;
  }
  const shouldOpen = typeof force === 'boolean' ? force : !mushafDrawerOpen;
  if (shouldOpen) openMushafDrawer();
  else closeMushafDrawer();
}

function selectDrawerUnit(pageNum) {
  if (!isDesktopDrawerMode() && mushafDrawerOpen) closeMushafDrawer();
  openPageReader(pageNum);
}

function toggleFocusMode(force, fromCanvasTap = false) {
  const next = typeof force === 'boolean' ? force : !mushafFocusMode;
  mushafFocusMode = next;
  document.body?.classList?.toggle('mushaf-focus-mode', next);
  const btn = document.getElementById('btnFocusToggle');
  if (btn) {
    btn.setAttribute('aria-pressed', next ? 'true' : 'false');
    const lbl = document.getElementById('focusToggleLabel');
    if (lbl) lbl.textContent = next ? 'إنهاء' : 'تركيز';
  }
  const mZen = document.getElementById('mobileZenBtn');
  if (mZen) mZen.setAttribute('aria-pressed', next ? 'true' : 'false');
  if (next) {
    if (mushafDrawerOpen) closeMushafDrawer();
    if (readerToolsOpen) closeReaderToolsSheet();
    if (readerMobileTray) closeMobileReaderTray();
    if (fromCanvasTap && !isDesktopDrawerMode()) {
      try {
        if (!localStorage.getItem(HUD_TAP_HINT_KEY)) {
          localStorage.setItem(HUD_TAP_HINT_KEY, '1');
          showToast('اضغط مطوّلاً على الآية أو على رقمها ﴿١﴾ للتفسير والعلامات', null, 3800);
        }
      } catch {}
    }
  }
  syncMobileFloatingHud();
  if (typeof syncLayerInertState === 'function') syncLayerInertState();
  // Re-run cached Auto-Fit so hidden-HUD fills printed-Mushaf viewport (~86-90%) instantly (<2ms)
  fitMushafToViewport();
}

function handleMobileMushafCanvasTap() {
  if (isDesktopDrawerMode() || listenerSession.active || getActiveTopDialog()) return false;
  if (readerSelectedKey || readerActiveTjRule || readerToolsOpen) {
    closeReaderSheets();
    return true;
  }
  if (readerMobileTray) {
    closeMobileReaderTray();
    return true;
  }
  toggleFocusMode(undefined, true);
  return true;
}

function isPageOverdue(p) {
  const d = getPage(p);
  if (d.status !== 'mastered') return false;
  if (!d.lastReviewed) return false;
  return daysSince(d.lastReviewed) >= (state.settings.staleDays || 30);
}

function getSurahsForPage(p) {
  return SURAHS.filter(s => p >= s.start && p <= s.end);
}

function getSurahName(surahNum) {
  const s = SURAHS.find(x => x.id === Number(surahNum));
  return s ? s.name : `سورة ${surahNum}`;
}

function pageLabel(p) {
  const ss = getSurahsForPage(p).map(s => s.name);
  if (!ss.length) return `ص ${p}`;
  return ss.length <= 2 ? `ص ${p} (${ss.join(' / ')})` : `ص ${p} (${ss[0]}..${ss[ss.length-1]})`;
}

function getUnitStats(start, end) {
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

function buildReviewQueue(bmMap = getBookmarksCountMap(), opts = {}) {
  const t = todayStr();
  const includeDeferred = Boolean(opts?.includeDeferred);
  const deferrals = state?.reviewDeferrals || {};
  const queue = [];
  for (let p = 1; p <= 604; p++) {
    const pd = getPage(p);
    if (pd.status === 'none') continue;
    if (pd.lastReviewed === t && pd.status !== 'weak') continue;
    if (!includeDeferred) {
      const defDate = deferrals[String(p)];
      if (defDate && defDate > t) continue;
    }
    const days = daysSince(pd.lastReviewed);
    const bms = bmMap[p] || 0;
    let priority = 0;
    let reason = '';
    if (pd.status === 'weak') { priority = 1000 + Math.min(days, 300) + bms * 20; reason = 'ضعيفة'; }
    else if (pd.status === 'shaky') { priority = 600 + Math.min(days, 300) + bms * 20; reason = 'تحتاج تثبيت'; }
    else if (bms > 0) { priority = 420 + Math.min(days, 300) + bms * 25; reason = `آيات معلّمة: ${bms}`; }
    else if (isPageOverdue(p)) { priority = 300 + Math.min(days, 300); reason = `متأخرة (${days} يوم)`; }
    else if (!pd.lastReviewed) { priority = 150; reason = 'لم تُراجع بعد'; }
    else continue;
    queue.push({ p, pd, priority, reason, bms });
  }
  return queue.sort((a, b) => b.priority - a.priority);
}

// Bulk changes and deletions: one tap on «تراجع» restores everything
function toastWithUndo(msg, before) {
  showToast(msg, () => {
    state = JSON.parse(before);
    saveState();
    applyTheme();
    renderAll();
    if (activeUnit) renderUnitModal();
    if (readerPage) { syncReaderHeader(); renderReaderSheet(); }
    showToast('تم التراجع');
  }, 7000);
}

window._toastUndoFn = null;
function showToast(msg, undoFn = null, duration = 2600) {
  const el = document.getElementById('toast');
  window._toastUndoFn = typeof undoFn === 'function' ? undoFn : null;
  if (window._toastUndoFn) {
    el.innerHTML = `<span class="toast-msg">${escapeHtml(msg)}</span><button type="button" class="toast-undo" onclick="runToastUndo()">تراجع</button>`;
    duration = Math.max(duration, 4200);
  } else {
    el.innerHTML = `<span class="toast-msg">${escapeHtml(msg)}</span>`;
  }
  el.classList.add('show');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => {
    el.classList.remove('show');
    window._toastUndoFn = null;
  }, duration);
}
function runToastUndo() {
  haptic(15);
  const fn = window._toastUndoFn;
  window._toastUndoFn = null;
  document.getElementById('toast').classList.remove('show');
  clearTimeout(window._toastTimer);
  if (fn) fn();
}

// ========================
// 3. THEME & NAVIGATION
// ========================
function applyTheme() {
  const t = state.settings.theme || 'light';
  document.documentElement.setAttribute('data-theme', t);
  document.getElementById('metaThemeColor')?.setAttribute('content', t === 'dark' ? '#0E1412' : '#FFFFFF');
  const themeBtn = document.getElementById('themeBtn');
  const nextLabel = t === 'dark' ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الداكن';
  if (themeBtn) {
    themeBtn.setAttribute('aria-label', nextLabel);
    themeBtn.setAttribute('title', nextLabel);
    themeBtn.innerHTML = t === 'dark'
      ? `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`
      : `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;
  }
  syncReaderPaperUI();
}

function syncReaderPaperUI() {
  const isDark = (state.settings.theme || 'light') === 'dark';
  const useCream = isDark && state.settings.readerPaper === 'cream';
  const sheet = document.getElementById('mushafSheet');
  const btn = document.getElementById('btnPaperToggle');
  if (sheet) sheet.classList.toggle('paper-cream', useCream);
  document.body?.classList?.toggle('mushaf-paper-cream', useCream);
  if (btn) {
    btn.style.display = isDark ? 'inline-flex' : 'none';
    btn.textContent = useCream ? 'ورق داكن' : 'ورق مصحف';
  }
  syncReaderToolsSheetUI();
}

function toggleReaderPaper() {
  state.settings.readerPaper = state.settings.readerPaper === 'cream' ? 'auto' : 'cream';
  saveState();
  syncReaderPaperUI();
  haptic(8);
}

function toggleTheme() {
  state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
  saveState(false);
  applyTheme();
}

function switchTab(tab, skipScroll = false, preserveReturn = false) {
  if (tab !== 'mushaf') {
    if (audioState && audioState.playing) stopAudioPlayback();
    if (mushafFocusMode) toggleFocusMode(false);
    if (mushafDrawerOpen) closeMushafDrawer();
    if (readerToolsOpen) closeReaderToolsSheet();
    if (readerMobileTray) { readerMobileTray = null; audioState.barOpen = false; }
  }
  if (!preserveReturn) readerReturnOrigin = null;

  document.querySelectorAll('.view-section').forEach(s => s.classList.remove('active'));
  document.getElementById('tab-' + tab)?.classList.add('active');
  document.body?.classList?.toggle('tab-mushaf-active', tab === 'mushaf');
  document.querySelectorAll('.dtab, .mtab').forEach(b => {
    const isAct = b.dataset.tab === tab;
    b.classList.toggle('active', isAct);
    if (isAct) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });

  syncReaderReturnBar();
  syncMobileFloatingHud();

  if (tab === 'mushaf') {
    if (isMushafDrawerVisible()) {
      if (dirtyTabs.drawerDataDirty || !document.getElementById('mushafGrid')?.children?.length) renderMushaf();
      else if (dirtyTabs.drawerCurrentOnly) updateDrawerCurrentRowHighlight(readerPage);
    }
    if (!readerPage) openPageReader(resolveInitialMushafPage(state, getLastReadPage()));
    else fitMushafToViewport();
  }
  if (tab === 'review') {
    if (dirtyTabs.review) renderReview(true);
    syncHintVisibility('review');
  }
  if (tab === 'quiz') {
    syncHintVisibility('quiz');
    if (dirtyTabs.quiz) {
      syncQuizSetupUI();
      dirtyTabs.quiz = false;
    }
  }
  if (tab === 'mutashabihat') {
    const activeSub = document.getElementById('mSubMy')?.classList.contains('active')
      ? 'my'
      : (document.getElementById('mSubLib')?.classList.contains('active') ? 'lib' : 'radar');
    if (renderedMutSubVersion[activeSub] !== appStateVersion || dirtyTabs.mutashabihat) {
      if (activeSub === 'radar') renderRadarTab(false);
      else if (activeSub === 'lib') renderMutLibrary();
      else renderMyMutashabihat();
    }
  }
  if (tab === 'backup') {
    if (dirtyTabs.backup) {
      refreshReportPreview();
      renderOfflineAudioManager();
      dirtyTabs.backup = false;
    }
  }
  if (!skipScroll && tab !== 'mushaf') {
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  }
}

function openBookmarksView() {
  const alreadyOnMushaf = getActiveTabName() === 'mushaf';
  switchTab('mushaf', alreadyOnMushaf);
  setMushafMode('bookmarks');
  openMushafDrawer();
  const fold = document.getElementById('mushafFiltersFold');
  if (fold) fold.open = true;
  requestAnimationFrame(() => {
    const listWrap = document.getElementById('mushafDrawerList');
    if (listWrap) listWrap.scrollTop = 0;
  });
}

// ========================
// 4. GLOBAL STATS (COMPACT SNAPSHOT + COLLAPSIBLE DETAILS)
// ========================
function renderGlobalStats() {
  const st = getUnitStats(1, 604);
  let completedSurahs = 0;
  for (let i = 0; i < SURAHS.length; i++) {
    const s = SURAHS[i];
    let mem = true;
    for (let p = s.start; p <= s.end; p++) {
      if (getPage(p).status === 'none') { mem = false; break; }
    }
    if (mem) completedSurahs++;
  }
  const bmMap = getBookmarksCountMap();
  const bmCount = getBookmarksArray().length;
  const dueCount = buildReviewQueue(bmMap).length;
  const { streak } = getStreakData();
  const streakUnit = streak === 1 ? 'يوم' : streak === 2 ? 'يومان' : (streak >= 3 && streak <= 10) || streak === 0 ? 'أيام' : 'يوماً';

  // New user: calm, non-blocking inline onboarding banner above Page 1
  const isFresh = !isDemoMode && st.memorized === 0 && !onboardingBannerDismissed;
  const showStep2 = !isDemoMode && Boolean(onboardingDoneLabel) && st.memorized > 0;
  const showOnboarding = isFresh || showStep2;
  const onbBox = document.getElementById('heroOnboarding');

  if (onbBox) {
    onbBox.style.display = showOnboarding ? 'block' : 'none';
    if (showOnboarding) {
      const s1 = document.getElementById('onbStep1');
      const s2 = document.getElementById('onbStep2');
      if (s1) s1.style.display = showStep2 ? 'none' : 'block';
      if (s2) s2.style.display = showStep2 ? 'block' : 'none';
      const confirmEl = document.getElementById('onbConfirmText');
      if (confirmEl && showStep2) {
        confirmEl.textContent = `تم حفظ «${onboardingDoneLabel}» (${st.memorized} صفحة). وردك اليومي جاهز للبدء.`;
      }
    }
  }

  // Compact top snapshot + collapsible secondary details inside Drawer (hidden when fresh)
  const hideStats = !isDemoMode && st.memorized === 0;
  const compactBar = document.getElementById('homeCompactBar');
  const moreFold = document.getElementById('homeProgressDetails');
  if (compactBar) {
    compactBar.style.display = hideStats ? 'none' : 'block';
    const mEl = document.getElementById('compactMemText');
    const pEl = document.getElementById('compactPctText');
    const sEl = document.getElementById('compactStreakText');
    const fEl = document.getElementById('compactBarFill');
    if (mEl) mEl.textContent = `المحفوظ ${st.memorized}/604`;
    if (pEl) pEl.textContent = `الإتقان ${st.score}%`;
    if (sEl) sEl.textContent = `التزام ${streak} ${streakUnit}`;
    if (fEl) fEl.style.width = `${st.score}%`;
  }
  if (moreFold) moreFold.style.display = hideStats ? 'none' : 'block';
  const statsGridEl = document.getElementById('statsGrid');
  const overallWrapEl = document.getElementById('overallBarWrap');
  if (statsGridEl) statsGridEl.style.display = hideStats ? 'none' : '';
  if (overallWrapEl) overallWrapEl.style.display = hideStats ? 'none' : '';

  // Badges
  const topBm = document.getElementById('topBmCount');
  topBm.textContent = bmCount;
  topBm.classList.toggle('empty', bmCount === 0);
  const topBmBtn = document.getElementById('topBmBtn');
  if (topBmBtn) {
    topBmBtn.setAttribute('aria-label', bmCount > 0 ? `الآيات المعلّمة (${bmCount})` : 'الآيات المعلّمة');
  }
  const toolsBmBtn = document.getElementById('toolsBmBtn');
  if (toolsBmBtn) {
    toolsBmBtn.textContent = bmCount > 0 ? `الآيات المعلّمة (${bmCount})` : 'الآيات المعلّمة';
  }

  const navDue = document.getElementById('navDueBadge');
  navDue.textContent = dueCount > 99 ? '99+' : dueCount;
  navDue.classList.toggle('empty', dueCount === 0);

  const qCleanBadge = document.getElementById('quizCleanupBadge');
  if (qCleanBadge) {
    qCleanBadge.textContent = bmCount > 99 ? '99+' : bmCount;
    qCleanBadge.classList.toggle('empty', bmCount === 0);
  }
  syncQuizSetupUI();

  const grid = document.getElementById('statsGrid');
  grid.innerHTML = `
    <button type="button" class="stat-card clickable" onclick="switchTab('mushaf'); setMushafMode('surahs'); setFilter('all');" title="${completedSurahs} / 114 سورة كاملة">
      <div class="stat-lbl">إجمالي<br>المحفوظ</div>
      <div class="stat-val">${st.memorized}</div>
    </button>

    <button type="button" class="stat-card clickable is-accent" onclick="switchTab('mushaf'); setMushafMode('surahs'); setFilter('mastered');" title="نسبة الإتقان: ${st.score}%">
      <div class="stat-lbl">الصفحات<br>المتقنة</div>
      <div class="stat-val">${st.mastered}</div>
    </button>

    <button type="button" class="stat-card clickable" onclick="switchTab('review')" title="اضغط لبدء المراجعة">
      <div class="stat-lbl">ورد اليوم<br>المستحق</div>
      <div class="stat-val">${dueCount}</div>
    </button>

    <button type="button" class="stat-card clickable" onclick="openBookmarksView()" title="ضعيف ${st.weak} · تحتاج تثبيت ${st.shaky}">
      <div class="stat-lbl">الآيات<br>المعلّمة</div>
      <div class="stat-val">${bmCount}</div>
    </button>
  `;

  document.getElementById('overallPctText').textContent = `${st.score}%`;
  const countEl = document.getElementById('overallCountText');
  if (countEl) countEl.textContent = `${st.mastered} من 604 صفحة متقنة`;
  document.getElementById('segM').style.width = (st.mastered / 604 * 100) + '%';
  document.getElementById('segS').style.width = (st.shaky / 604 * 100) + '%';
  document.getElementById('segW').style.width = (st.weak / 604 * 100) + '%';
  renderStreakStrip();
}

// ========================
// 5. MUSHAF VIEW (SURAHS / JUZS / BOOKMARKS)
// ========================
function setMushafMode(mode) {
  mushafMode = mode;
  document.getElementById('modeSurahs').classList.toggle('active', mode === 'surahs');
  document.getElementById('modeJuzs').classList.toggle('active', mode === 'juzs');
  document.getElementById('modeBookmarks').classList.toggle('active', mode === 'bookmarks');
  document.getElementById('filterPills').style.display = mode === 'bookmarks' ? 'none' : 'flex';
  document.getElementById('bmFilterPills').style.display = mode === 'bookmarks' ? 'flex' : 'none';
  document.getElementById('mushafGrid').style.display = mode === 'bookmarks' ? 'none' : 'flex';
  document.getElementById('bookmarksListContainer').style.display = mode === 'bookmarks' ? 'block' : 'none';
  renderMushaf();
}

function setFilter(f) {
  currentFilter = f;
  document.querySelectorAll('#filterPills .pill').forEach(p => p.classList.toggle('active', p.dataset.f === f));
  const fold = document.getElementById('mushafFiltersFold');
  const sum = document.getElementById('mushafFilterSummary');
  if (fold && f !== 'all') fold.open = true;
  if (sum) {
    const activePill = document.querySelector(`#filterPills .pill[data-f="${f}"]`);
    sum.textContent = f === 'all' ? 'تصفية النتائج' : `التصفية: ${activePill ? activePill.textContent : ''}`;
  }
  renderMushaf();
}

function setBmFilter(f) {
  currentBmFilter = f;
  document.querySelectorAll('#bmFilterPills .pill').forEach(p => p.classList.toggle('active', p.dataset.bf === f));
  const sum = document.getElementById('mushafFilterSummary');
  if (sum && mushafMode === 'bookmarks') {
    const activePill = document.querySelector(`#bmFilterPills .pill[data-bf="${f}"]`);
    sum.textContent = f === 'all' ? 'تصفية العلامات' : `التصفية: ${activePill ? activePill.textContent : ''}`;
  }
  renderBookmarksList();
}

function normalizeAr(str) {
  return (str || '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\u064B-\u065F\u0670]/g, '').trim();
}

let _searchTimer;
let drawerAyahSearchState = { scope: 'all', limit: 25, lastQuery: '' };

function clearDrawerSearch() {
  const inp = document.getElementById('searchInput');
  if (inp) {
    inp.value = '';
    inp.focus({ preventScroll: true });
  }
  drawerAyahSearchState.limit = 25;
  drawerAyahSearchState.lastQuery = '';
  renderMushaf();
}

function onSearchInput() {
  const raw = document.getElementById('searchInput')?.value || '';
  const clr = document.getElementById('searchClearBtn');
  if (clr) clr.style.display = raw.length > 0 ? 'inline-flex' : 'none';
  drawerAyahSearchState.limit = 25;
  clearTimeout(_searchTimer);
  _searchTimer = setTimeout(renderMushaf, 120);
}

function parseSurahAyahRef(rawQ) {
  const digits = String(rawQ || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
  const m = /^(\d{1,3})\s*[:：/]\s*(\d{1,3})$/.exec(digits);
  if (!m) return null;
  const surah = parseInt(m[1], 10);
  const ayah = parseInt(m[2], 10);
  if (surah < 1 || surah > 114 || ayah < 1) return null;
  return { surah, ayah, key: `${surah}:${ayah}` };
}

function updateQuickJumpBar(rawQ) {
  const bar = document.getElementById('quickJumpBar');
  if (!bar) return;
  const digits = String(rawQ || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();

  // 1. Surah:Ayah reference jump (e.g., 2:255 or 16:31)
  const ref = parseSurahAyahRef(digits);
  if (ref) {
    const rec = findOfflineAyahByKey(ref.key);
    if (rec) {
      bar.innerHTML = `<span>انتقال مباشر: <b>سورة ${escapeHtml(rec.surahName)} · آية ${rec.ayah}</b> (ص ${rec.page})</span><button type="button" class="btn btn-primary btn-sm" onclick="jumpToSearchAyah(${rec.page}, '${escapeAttr(rec.key)}')">فتح</button>`;
      bar.classList.add('show');
      return;
    }
    if (!bundledMushafPages && typeof fetch === 'function') {
      loadBundledMushaf().then(() => {
        if ((document.getElementById('searchInput')?.value || '').trim() === rawQ.trim()) {
          updateQuickJumpBar(rawQ);
        }
      }).catch(() => {});
    }
    bar.classList.remove('show');
    return;
  }

  // 2. Pure page number jump (1–604)
  const isPureNum = /^[0-9]+$/.test(digits);
  const p = isPureNum ? parseInt(digits, 10) : 0;
  if (p >= 1 && p <= 604) {
    const names = getSurahsForPage(p).map(s => s.name).join(' / ');
    bar.innerHTML = `<span>الانتقال إلى صفحة <b>${p}</b> (${escapeHtml(names)})</span><button type="button" class="btn btn-primary btn-sm" onclick="selectDrawerUnit(${p})">فتح</button>`;
    bar.classList.add('show');
  } else {
    bar.classList.remove('show');
  }
}

function setDrawerAyahSearchScope(scope) {
  drawerAyahSearchState.scope = scope === 'memorized' ? 'memorized' : 'all';
  drawerAyahSearchState.limit = 25;
  renderDrawerAyahSearch(document.getElementById('searchInput')?.value || '');
}

function loadMoreDrawerAyahSearch() {
  drawerAyahSearchState.limit += 25;
  renderDrawerAyahSearch(document.getElementById('searchInput')?.value || '');
}

function highlightMatchedAyahWords(rawText, queryTokens, surah = 0, ayah = 0) {
  const core = getRadarCore();
  const rawWords = core
    ? core.tokenizeAyah(rawText, surah, ayah).rawWords
    : String(rawText || '').trim().split(/\s+/);
  const qToks = (queryTokens || []).filter(Boolean);
  if (!qToks.length) return escapeHtml(rawWords.join(' '));
  return rawWords.map(w => {
    const n1 = normalizeQuranSearch(w, true);
    const n2 = normalizeQuranSearch(w, false);
    const hit = qToks.some(qt => (n1 && n1.includes(qt)) || (n2 && n2.includes(qt)));
    return hit ? `<mark class="qs-match">${escapeHtml(w)}</mark>` : escapeHtml(w);
  }).join(' ');
}

function searchAllOfflineAyahs(query, opts = {}) {
  const raw = String(query || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
  const normQ = normalizeQuranSearch(raw, true);
  const normQAlt = normalizeQuranSearch(raw, false);
  if (normQ.length < 2 && normQAlt.length < 2) return { matches: [], tokens: [] };

  const { index } = getOfflineAyahSearchIndex(opts.pagesMap || null);
  if (!index.length) return { matches: [], tokens: [] };

  const scope = opts.scope === 'memorized' ? 'memorized' : 'all';
  const pagesStatus = opts.pagesStatus || state?.pages || {};
  const tokens = (normQ || normQAlt).split(' ').filter(Boolean);
  const tokensAlt = (normQAlt || normQ).split(' ').filter(Boolean);

  const exactMatches = [];
  const tokenMatches = [];
  for (let i = 0; i < index.length; i++) {
    const rec = index[i];
    if (scope === 'memorized' && !isPageMemorizedIn(pagesStatus, rec.page)) continue;
    const exactHit = (normQ.length >= 2 && (rec.normText.includes(normQ) || rec.normAlt.includes(normQ))) ||
      (normQAlt.length >= 2 && (rec.normText.includes(normQAlt) || rec.normAlt.includes(normQAlt)));
    if (exactHit) {
      exactMatches.push(rec);
    } else if (tokens.length > 1) {
      const allHit = tokens.every((tok, idx) => {
        const altTok = tokensAlt[idx] || tok;
        return rec.normText.includes(tok) || rec.normAlt.includes(tok) ||
          rec.normText.includes(altTok) || rec.normAlt.includes(altTok);
      });
      if (allHit) tokenMatches.push(rec);
    }
  }
  return { matches: exactMatches.concat(tokenMatches), tokens };
}

async function renderDrawerAyahSearch(rawQ) {
  const host = document.getElementById('drawerAyahSearchResults');
  if (!host) return;
  const trimmed = String(rawQ || '').trim();
  const digits = trimmed.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  const isPureNum = /^[0-9]+$/.test(digits);
  const isRef = Boolean(parseSurahAyahRef(digits));
  const normQ = normalizeQuranSearch(trimmed, true);

  if (mushafMode === 'bookmarks' || isPureNum || isRef || normQ.length < 2) {
    host.style.display = 'none';
    host.innerHTML = '';
    return;
  }

  host.style.display = 'block';
  if (!bundledMushafPages) {
    host.innerHTML = `<div class="drawer-ayah-search-section"><div class="empty-state" style="padding:14px 8px;">جاري تجهيز فهرس الآيات أوفلاين...</div></div>`;
    await loadBundledMushaf().catch(() => {});
    if ((document.getElementById('searchInput')?.value || '').trim() !== trimmed) return;
  }

  const scope = drawerAyahSearchState.scope;
  const { matches, tokens } = searchAllOfflineAyahs(trimmed, { scope, pagesStatus: state.pages });
  const visible = matches.slice(0, drawerAyahSearchState.limit);
  const rem = matches.length - visible.length;

  const listHtml = visible.length
    ? visible.map(rec => `
        <button type="button" class="drawer-ayah-result" onclick="jumpToSearchAyah(${rec.page}, '${escapeAttr(rec.key)}')">
          <div class="drawer-ayah-res-head">
            <span class="drawer-ayah-res-ref">سورة ${escapeHtml(rec.surahName)} · آية ${rec.ayah}</span>
            <span class="drawer-ayah-res-page">ص ${rec.page}</span>
          </div>
          <div class="drawer-ayah-res-text">${highlightMatchedAyahWords(rec.text, tokens, rec.surah, rec.ayah)}</div>
        </button>
      `).join('')
    : `<div class="empty-state" style="padding:14px 8px;">${scope === 'memorized' ? 'لا توجد آيات مطابقة ضمن محفوظك — جرّب «المصحف كاملاً».' : 'لا توجد آيات مطابقة لهذا البحث.'}</div>`;

  host.innerHTML = `
    <div class="drawer-ayah-search-section">
      <div class="drawer-ayah-search-head">
        <span class="drawer-ayah-search-title">نتائج الآيات (${matches.length.toLocaleString('en-US')})</span>
        <div class="radar-scope-pills" role="group" aria-label="نطاق بحث الآيات">
          <button type="button" class="pill ${scope === 'all' ? 'active' : ''}" id="searchScopeAllBtn" onclick="setDrawerAyahSearchScope('all')">المصحف كاملاً</button>
          <button type="button" class="pill ${scope === 'memorized' ? 'active' : ''}" id="searchScopeMemBtn" onclick="setDrawerAyahSearchScope('memorized')">محفوظي فقط</button>
        </div>
      </div>
      <div class="drawer-ayah-search-list">${listHtml}</div>
      ${rem > 0 ? `<button type="button" class="btn btn-outline btn-sm" style="width:100%;margin-top:8px;" onclick="loadMoreDrawerAyahSearch()">عرض المزيد (${rem} متبقٍ)</button>` : ''}
    </div>
  `;
}

async function jumpToSearchAyah(pageNum, ayahKey) {
  if (!isDesktopDrawerMode() && mushafDrawerOpen) closeMushafDrawer();
  await openPageReader(pageNum, null, 0);
  requestAnimationFrame(() => {
    const el = document.querySelector(`#mushafSheet .ayah-span[data-key="${CSS.escape(ayahKey)}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.remove('search-hit-pulse');
      void el.offsetWidth;
      el.classList.add('search-hit-pulse');
      setTimeout(() => el.classList.remove('search-hit-pulse'), 2500);
    }
  });
}

function renderDrawerRibbon() {
  const host = document.getElementById('drawerRibbonBanner');
  if (!host) return;
  const r = state?.readingRibbon;
  if (!r || !isPageNumber(Number(r.page))) {
    host.innerHTML = '';
    return;
  }
  const sName = getSurahName(r.surah);
  host.innerHTML = `
    <button type="button" class="drawer-ribbon-pill" id="drawerRibbonJumpBtn" onclick="jumpToReadingRibbon()">
      <span class="drawer-ribbon-label">🔖 وصلتُ هنا: سورة ${escapeHtml(sName)} · آية ${r.ayah} (ص ${r.page})</span>
      <span class="drawer-ribbon-go" aria-hidden="true">←</span>
    </button>
  `;
}

function setReadingRibbon(ayahObj) {
  if (!ayahObj || !ayahObj.key || !isPageNumber(Number(ayahObj.page))) return;
  state.readingRibbon = {
    page: Number(ayahObj.page),
    ayahKey: String(ayahObj.key),
    surah: Number(ayahObj.surah),
    ayah: Number(ayahObj.ayah),
    updatedAt: todayStr()
  };
}

function toggleReadingRibbon(key) {
  const ayahObj = readerAyahs.find(a => a.key === key);
  if (!ayahObj) return;
  const before = JSON.stringify(state);
  const isSame = state.readingRibbon && state.readingRibbon.ayahKey === key;
  if (isSame) {
    state.readingRibbon = null;
    saveState();
    renderReaderSheet();
    renderDrawerRibbon();
    renderAyahEditor(ayahObj, state.ayahBookmarks[key]);
    toastWithUndo('تمت إزالة فاصل «وصلتُ هنا»', before);
  } else {
    setReadingRibbon({ ...ayahObj, page: readerPage });
    saveState();
    renderReaderSheet();
    renderDrawerRibbon();
    renderAyahEditor(ayahObj, state.ayahBookmarks[key]);
    haptic(10);
    toastWithUndo(`تم وضع فاصل «وصلتُ هنا» عند ${ayahObj.surahName} (${ayahObj.ayah})`, before);
  }
}

async function jumpToReadingRibbon() {
  const r = state?.readingRibbon;
  if (!r || !isPageNumber(Number(r.page))) return;
  if (!isDesktopDrawerMode() && mushafDrawerOpen) closeMushafDrawer();
  await openPageReader(r.page, null, 0);
  requestAnimationFrame(() => {
    const el = document.querySelector(`#mushafSheet .ayah-span[data-key="${r.ayahKey}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.remove('ribbon-pulse');
      void el.offsetWidth;
      el.classList.add('ribbon-pulse');
    }
  });
}

function buildDrawerRowInnerHtml(item, type, bmMap) {
  const st = getUnitStats(item.start, item.end);
  const bmInUnit = countBookmarksInRange(item.start, item.end, bmMap);
  const mPct = (st.mastered / st.total * 100).toFixed(1);
  const sPct = (st.shaky / st.total * 100).toFixed(1);
  const wPct = (st.weak / st.total * 100).toFixed(1);
  const pctColor = st.score >= 85 ? 'var(--mastered)' : st.score >= 50 ? 'var(--shaky)' : st.score > 0 ? 'var(--weak)' : 'var(--muted)';
  const smart = getSmartPageForUnit(item.start, item.end, bmMap);
  const titlePrefix = type === 'surah' ? 'سورة ' : '';
  const unitDisplayName = `${titlePrefix}${item.name}`;
  const pageRangeTxt = `ص ${item.start}${item.end > item.start ? '–' + item.end : ''}`;
  return `
        <button type="button" class="mushaf-row-main" onclick="selectDrawerUnit(${smart.page})">
          <span class="mushaf-row-num" aria-hidden="true">${item.id}</span>
          <span class="mushaf-row-info">
            <span class="mushaf-row-title-line">
              <span class="mushaf-row-name">${escapeHtml(unitDisplayName)}</span>
              ${bmInUnit > 0 ? `<span class="mushaf-row-bm-dot" title="${bmInUnit} آية معلّمة" aria-label="${bmInUnit} آية معلّمة"></span>` : ''}
            </span>
            <span class="mushaf-row-sub">
              <span>${pageRangeTxt}</span>
              ${st.weak > 0 ? `<span style="color:var(--weak);">· ضعيف ${st.weak}</span>` : (st.shaky > 0 ? `<span style="color:var(--shaky);">· تثبيت ${st.shaky}</span>` : '')}
            </span>
          </span>
          <span class="mushaf-row-pct" style="color:${pctColor}">${st.score}%</span>
        </button>
        <button type="button" class="mushaf-row-manage" onclick="openUnitModal('${type}', ${item.id})"
          aria-label="إدارة صفحات ${escapeAttr(unitDisplayName)}" title="إدارة الصفحات والفرشاة">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="7" height="7" rx="1" />
            <rect x="14" y="3" width="7" height="7" rx="1" />
            <rect x="14" y="14" width="7" height="7" rx="1" />
            <rect x="3" y="14" width="7" height="7" rx="1" />
          </svg>
        </button>
        <div class="mushaf-row-bar" aria-hidden="true">
          <div class="seg-m" style="width:${mPct}%"></div>
          <div class="seg-s" style="width:${sPct}%"></div>
          <div class="seg-w" style="width:${wPct}%"></div>
        </div>`;
}

function updateDrawerRowsInPlaceForPage(pageNum) {
  if (dirtyTabs.drawerDataDirty || !_drawerRowsMeta.length) return false;
  if (mushafMode === 'bookmarks' || currentFilter !== 'all') return false;
  const searchEl = document.getElementById('searchInput');
  if (searchEl && searchEl.value.trim()) return false;
  const list = mushafMode === 'surahs' ? SURAHS : JUZS;
  const type = mushafMode === 'surahs' ? 'surah' : 'juz';
  const bmMap = getBookmarksCountMap();
  let updatedAny = false;
  for (let i = 0; i < _drawerRowsMeta.length; i++) {
    const m = _drawerRowsMeta[i];
    if (pageNum >= m.start && pageNum <= m.end) {
      const item = list[m.listIdx];
      if (item && m.el) {
        m.el.innerHTML = buildDrawerRowInnerHtml(item, type, bmMap);
        updatedAny = true;
      }
    }
  }
  return updatedAny;
}

function renderMushaf() {
  renderDrawerRibbon();
  const searchEl = document.getElementById('searchInput');
  const rawQ = searchEl ? searchEl.value : '';
  const clr = document.getElementById('searchClearBtn');
  if (clr) clr.style.display = rawQ.length > 0 ? 'inline-flex' : 'none';
  updateQuickJumpBar(rawQ);
  if (mushafMode === 'bookmarks') {
    _drawerRowsMeta = [];
    const ayahHost = document.getElementById('drawerAyahSearchResults');
    if (ayahHost) { ayahHost.style.display = 'none'; ayahHost.innerHTML = ''; }
    renderBookmarksList();
    dirtyTabs.drawerDataDirty = false;
    dirtyTabs.drawerCurrentOnly = false;
    return;
  }
  const qNormDigits = rawQ.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  const q = normalizeAr(qNormDigits);
  const qNum = parseInt(q, 10);
  const list = mushafMode === 'surahs' ? SURAHS : JUZS;
  const type = mushafMode === 'surahs' ? 'surah' : 'juz';
  const bmMap = getBookmarksCountMap();
  const container = document.getElementById('mushafGrid');
  if (!container) return;
  const curPage = readerPage || resolveInitialMushafPage(state, getLastReadPage());
  let html = '';
  const renderedMeta = [];

  list.forEach((item, listIdx) => {
    const st = getUnitStats(item.start, item.end);
    const bmInUnit = countBookmarksInRange(item.start, item.end, bmMap);

    if (currentFilter === 'needsWork' && (st.weak + st.shaky === 0)) return;
    if (currentFilter === 'bookmarks' && bmInUnit === 0) return;
    if (currentFilter === 'overdue' && st.overdue === 0) return;
    if (currentFilter === 'mastered' && !(st.mastered === st.total)) return;
    if (currentFilter === 'unmemorized' && st.none === 0) return;

    if (q) {
      const matchName = normalizeAr(item.name).includes(q);
      const matchId = !isNaN(qNum) && item.id === qNum;
      const matchPage = !isNaN(qNum) && qNum >= item.start && qNum <= item.end;
      if (!matchName && !matchId && !matchPage) return;
    }

    const isCurrent = curPage >= item.start && curPage <= item.end;
    renderedMeta.push({ start: item.start, end: item.end, isCurrent, listIdx });

    html += `
      <div class="mushaf-row ${isCurrent ? 'is-current' : ''}" data-start="${item.start}" data-end="${item.end}">
        ${buildDrawerRowInnerHtml(item, type, bmMap)}
      </div>
    `;
  });

  const hasAyahTextQuery = normalizeQuranSearch(rawQ, true).length >= 2 || Boolean(parseSurahAyahRef(rawQ));
  container.innerHTML = html || (hasAyahTextQuery ? '' : `<div class="empty-state">لا توجد نتائج مطابقة للبحث أو الفلتر الحالي.</div>`);
  _drawerRowsMeta = [];
  if (renderedMeta.length && container.children.length === renderedMeta.length) {
    for (let i = 0; i < renderedMeta.length; i++) {
      _drawerRowsMeta.push({ ...renderedMeta[i], el: container.children[i] });
    }
  }
  renderDrawerAyahSearch(rawQ);
  dirtyTabs.drawerDataDirty = false;
  dirtyTabs.drawerCurrentOnly = false;
}

function renderBookmarksList() {
  const q = normalizeAr(document.getElementById('searchInput').value);
  const container = document.getElementById('bookmarksListContainer');
  const all = getBookmarksArray().sort((a, b) => (a.page - b.page) || (a.surah - b.surah) || (a.ayah - b.ayah));

  const filtered = all.filter(b => {
    if (currentBmFilter !== 'all' && b.reason !== currentBmFilter) return false;
    if (q) {
      const hay = normalizeAr(`${b.surahName} ${b.text} ${b.note} ${b.page} ${b.ayah}`);
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    container.innerHTML = `
      <div class="card empty-state">
        <div style="font-weight:800;font-size:0.96rem;color:var(--text);margin-bottom:4px;">لا توجد آيات معلّمة بعد</div>
        <p class="help-text">افتح أي صفحة من المصحف واضغط على الآية التي تتردد فيها لتظهر هنا.</p>
        <div style="margin-top:12px;">
          <button type="button" class="btn btn-primary btn-sm" onclick="continueLastRead()">افتح المصحف الآن</button>
        </div>
      </div>
    `;
    return;
  }

  const countWord = all.length === 1 ? 'آية واحدة' : all.length === 2 ? 'آيتان' : `${all.length} آيات`;
  const cleanupBanner = `
    <div class="cleanup-cta-card">
      <div style="min-width:0;">
        <div style="font-weight:900;font-size:0.94rem;color:var(--text);">جلسة تنظيف الأخطاء</div>
        <div class="help-text" style="margin-top:2px;">لديك ${countWord} معلّمة جاهزة للتثبيت والتصفية.</div>
      </div>
      <button type="button" class="btn btn-primary btn-sm" onclick="startErrorCleaningSession()">ابدأ جلسة تنظيف الأخطاء</button>
    </div>
  `;

  container.innerHTML = cleanupBanner + filtered.map(b => {
    const r = BOOKMARK_REASONS[b.reason] || BOOKMARK_REASONS.general;
    const tjLbl = (b.reason === 'tajweed' && b.tajweedType && TAJWEED_SUBTYPES[b.tajweedType])
      ? ` · ${TAJWEED_SUBTYPES[b.tajweedType]}` : '';
    const streak = Math.max(0, Number(b.cleanStreak) || 0);
    return `
      <div class="list-item">
        <div class="list-item-head">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <b>سورة ${escapeHtml(b.surahName || getSurahName(b.surah))} — آية ${b.ayah}</b>
            <span class="tag ${r.tagClass}">${r.label}${tjLbl}</span>
            <span class="surah-num">ص ${b.page}</span>
            ${streak > 0 ? `<span class="cleanup-streak-pill">تثبيت: ${streak} / 2</span>` : ''}
          </div>
          <button type="button" class="btn btn-danger btn-sm" onclick="removeBookmark('${escapeAttr(b.key)}')">إزالة</button>
        </div>
        ${b.text ? `<div class="ayah-quote">${escapeHtml(b.text)} <span class="ayah-end">﴿${b.ayah}﴾</span></div>` : ''}
        ${b.note ? `<div style="font-size:0.84rem;color:var(--muted);">ملاحظة: ${escapeHtml(b.note)}</div>` : ''}
        <div class="actions-row">
          <button type="button" class="btn btn-primary btn-sm" onclick="openPageReader(${b.page}, '${escapeAttr(b.key)}')">فتح الصفحة</button>
          <button type="button" class="btn btn-soft btn-sm" onclick="markBookmarkFixed('${escapeAttr(b.key)}')">أتقنتها</button>
        </div>
      </div>
    `;
  }).join('');
}

function removeBookmark(key) {
  const before = JSON.stringify(state);
  delete state.ayahBookmarks[key];
  saveState();
  renderGlobalStats();
  renderMushaf();
  if (activeUnit) renderUnitModal();
  if (readerPage) renderReaderSheet();
  toastWithUndo('تمت إزالة علامة الآية', before);
}

function markBookmarkFixed(key) {
  const before = JSON.stringify(state);
  const b = state.ayahBookmarks[key];
  if (b && getPage(b.page).status !== 'none') setPageData(b.page, { lastReviewed: todayStr() }, true);
  delete state.ayahBookmarks[key];
  saveState();
  renderGlobalStats();
  renderMushaf();
  toastWithUndo('ما شاء الله! أُزيلت العلامة وسُجّلت المراجعة', before);
}

// ========================
// 6. UNIT MODAL (BRUSH & PAGE DETAILS)
// ========================
function openUnitModal(type, id, focusPage = null) {
  if (!isDesktopDrawerMode() && mushafDrawerOpen) closeMushafDrawer();
  const item = type === 'surah' ? SURAHS.find(s => s.id === id) : JUZS.find(j => j.id === id);
  if (!item) return;
  activeUnit = { type, item };
  selectedDetailPage = focusPage;
  if (focusPage) unitTool = 'detail';
  document.getElementById('unitModal').classList.add('open');
  syncUnitToolUI();
  renderUnitModal();
}

function closeUnitModal() {
  document.getElementById('unitModal').classList.remove('open');
  activeUnit = null;
  renderGlobalStats();
  if (isMushafDrawerVisible()) renderMushaf();
  else dirtyTabs.drawerDataDirty = true;
}

function setUnitTool(tool) {
  unitTool = tool;
  syncUnitToolUI();
  renderUnitModal();
}

function syncUnitToolUI() {
  document.getElementById('toolBrushBtn').classList.toggle('active', unitTool === 'brush');
  document.getElementById('toolReadBtn').classList.toggle('active', unitTool === 'read');
  document.getElementById('toolDetailBtn').classList.toggle('active', unitTool === 'detail');
  document.getElementById('brushPanel').style.display = unitTool === 'brush' ? 'block' : 'none';
  document.getElementById('readToolHint').style.display = unitTool === 'read' ? 'block' : 'none';
}

function selectBrush(st) {
  currentBrush = st;
  document.querySelectorAll('.brush-btn').forEach(b => b.classList.toggle('selected', b.dataset.st === st));
}

function renderUnitModal() {
  if (!activeUnit) return;
  const { type, item } = activeUnit;
  const st = getUnitStats(item.start, item.end);
  document.getElementById('unitModalTitle').textContent = (type === 'surah' ? 'سورة ' : '') + item.name;
  document.getElementById('unitModalSub').textContent = `الصفحات ${item.start} – ${item.end} (${st.total} صفحة) · نسبة الإتقان: ${st.score}%`;

  const bmMap = getBookmarksCountMap();
  const mutMap = getMutashabihatCountMap();
  const grid = document.getElementById('unitPagesGrid');
  let html = '';
  for (let p = item.start; p <= item.end; p++) {
    const pd = getPage(p);
    const overdue = isPageOverdue(p);
    const hasMut = (mutMap[p] || 0) > 0;
    const hasBm = (bmMap[p] || 0) > 0;
    const sel = (unitTool === 'detail' && selectedDetailPage === p) ? 'selected-detail' : '';
    html += `
      <button type="button" class="page-tile st-${pd.status} ${sel}" aria-label="صفحة ${p}: ${statusArabic(pd.status)}" onclick="handlePageTileClick(${p}, this)">
        ${overdue ? '<span class="overdue-dot" title="متأخرة المراجعة"></span>' : ''}
        <div class="page-num">${p}</div>
        <div class="page-icons">
          ${hasBm ? '<span style="color:var(--blue);" title="آيات معلّمة">●</span>' : ''}
          ${pd.note ? '<span style="color:var(--gold);" title="ملاحظة">●</span>' : ''}
          ${hasMut ? '<span style="color:var(--primary);" title="متشابهات">⇄</span>' : ''}
        </div>
      </button>
    `;
  }
  grid.innerHTML = html;

  const detailBox = document.getElementById('pageDetailBox');
  if (unitTool === 'detail' && selectedDetailPage && selectedDetailPage >= item.start && selectedDetailPage <= item.end) {
    renderPageDetail(selectedDetailPage);
    detailBox.style.display = 'block';
  } else if (unitTool === 'detail') {
    detailBox.innerHTML = `<div class="empty-state" style="padding:12px;">اضغط على أي صفحة أعلاه لعرض تفاصيلها.</div>`;
    detailBox.style.display = 'block';
  } else {
    detailBox.style.display = 'none';
  }
}

function handlePageTileClick(p, el) {
  if (unitTool === 'read') {
    openPageReader(p);
    return;
  }
  if (unitTool === 'brush') {
    const prevStatus = getPage(p).status || 'none';
    const res = applyPageStatusToggle(p, currentBrush, shouldLogBrushPaint(prevStatus, currentBrush));
    if (!res.changed) return;
    haptic(res.reverted ? 15 : 10);
    if (el) {
      el.classList.remove('st-mastered', 'st-shaky', 'st-weak', 'st-none');
      el.classList.add('st-' + res.to);
      el.setAttribute('aria-label', `صفحة ${p}: ${statusArabic(res.to)}`);
      const dot = el.querySelector('.overdue-dot');
      if (dot && !isPageOverdue(p)) dot.remove();
      else if (!dot && isPageOverdue(p)) {
        const s = document.createElement('span');
        s.className = 'overdue-dot';
        s.title = 'متأخرة المراجعة';
        el.prepend(s);
      }
    }
    const { item } = activeUnit;
    const st = getUnitStats(item.start, item.end);
    document.getElementById('unitModalSub').textContent = `الصفحات ${item.start} – ${item.end} (${st.total} صفحة) · نسبة الإتقان: ${st.score}%`;
    renderGlobalStats();
    if (res.reverted) {
      showToast(`ص ${p}: تراجع إلى «${statusArabic(res.to)}»`);
    }
  } else {
    selectedDetailPage = p;
    renderUnitModal();
    const box = document.getElementById('pageDetailBox');
    if (box) box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function renderPageDetail(p) {
  const pd = getPage(p);
  const linked = state.mutashabihat.filter(m => m.p1 === p || m.p2 === p);
  const pageBms = getBookmarksForPage(p);
  const surahNames = getSurahsForPage(p).map(s => s.name).join('، ');
  const revText = pd.lastReviewed ? `آخر مراجعة: ${pd.lastReviewed} (منذ ${daysSince(pd.lastReviewed)} يوم)` : 'لم تُسجَّل لها مراجعة بعد';

  let bmHtml = pageBms.map(b => {
    const r = BOOKMARK_REASONS[b.reason] || BOOKMARK_REASONS.general;
    const tjLbl = (b.reason === 'tajweed' && b.tajweedType && TAJWEED_SUBTYPES[b.tajweedType])
      ? ` · ${TAJWEED_SUBTYPES[b.tajweedType]}` : '';
    return `
      <div style="background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:8px 10px;margin-top:6px;font-size:0.8rem;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
          <span><b>${escapeHtml(b.surahName)} (${b.ayah})</b> <span class="tag ${r.tagClass}">${r.label}${tjLbl}</span></span>
          <button type="button" class="btn btn-soft btn-sm" onclick="openPageReader(${p}, '${escapeAttr(b.key)}')">عرض الآية</button>
        </div>
        ${b.note ? `<div style="color:var(--muted);margin-top:4px;">${escapeHtml(b.note)}</div>` : ''}
      </div>
    `;
  }).join('');

  let linkedHtml = linked.map(m => {
    const other = m.p1 === p ? m.p2 : m.p1;
    return `
      <div style="background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:8px 10px;margin-top:6px;font-size:0.8rem;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <b>مع ${pageLabel(other)}</b>
          <button type="button" class="btn btn-soft btn-sm" onclick="jumpToPage(${other})">انتقال ↗</button>
        </div>
        <div style="color:var(--muted);margin-top:3px;">${escapeHtml(m.note || 'بدون وصف')}</div>
      </div>
    `;
  }).join('');

  document.getElementById('pageDetailBox').innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
      <div>
        <div style="font-weight:800;font-size:1rem;">صفحة ${p} <span style="font-size:0.8rem;color:var(--muted);">(${surahNames})</span></div>
        <div style="font-size:0.75rem;color:var(--muted);">${revText}</div>
      </div>
      <div class="actions-row">
        <button type="button" class="btn btn-primary btn-sm" onclick="openPageReader(${p})">عرض نص الصفحة</button>
        <button type="button" class="btn btn-soft btn-sm" onclick="markSinglePageReviewed(${p})">راجعتها اليوم</button>
      </div>
    </div>

    <div class="help-text" style="margin-bottom:4px;">اضغط مرة ثانية على التقييم نفسه للتراجع:</div>
    <div class="brush-row" style="margin-bottom:12px;margin-top:4px;">
      <button type="button" class="brush-btn st-mastered ${pd.status==='mastered'?'selected':''}" onclick="setSinglePageStatus(${p},'mastered')">متقن</button>
      <button type="button" class="brush-btn st-shaky ${pd.status==='shaky'?'selected':''}" onclick="setSinglePageStatus(${p},'shaky')">تحتاج تثبيت</button>
      <button type="button" class="brush-btn st-weak ${pd.status==='weak'?'selected':''}" onclick="setSinglePageStatus(${p},'weak')">ضعيف</button>
      <button type="button" class="brush-btn st-none ${pd.status==='none'?'selected':''}" onclick="setSinglePageStatus(${p},'none')">غير محفوظ</button>
    </div>

    <label for="detailNoteInput" style="font-size:0.78rem;font-weight:700;color:var(--muted);">ملاحظة عامة للصفحة:</label>
    <div style="display:flex;gap:6px;margin-top:4px;margin-bottom:12px;">
      <input type="text" id="detailNoteInput" class="input" style="flex:1;" value="${escapeAttr(pd.note || '')}" placeholder="مثلاً: بداية السطر الخامس - متشابه..." />
      <button type="button" class="btn btn-primary btn-sm" onclick="savePageNote(${p})">حفظ</button>
    </div>

    <div style="border-top:1px solid var(--border);padding-top:10px;margin-bottom:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
        <span style="font-size:0.82rem;font-weight:800;">الآيات المعلّمة في هذه الصفحة (${pageBms.length})</span>
        <button type="button" class="btn btn-outline btn-sm" onclick="openPageReader(${p})">+ تحديد آية</button>
      </div>
      ${bmHtml || '<div class="help-text">لم تُعلّم أي آية بعد. افتح نص الصفحة واضغط على أي آية لتمييزها.</div>'}
    </div>

    <div style="border-top:1px solid var(--border);padding-top:10px;">
      <div style="font-size:0.82rem;font-weight:800;">المتشابهات المرتبطة (${linked.length})</div>
      ${linkedHtml || '<div class="help-text">لا توجد متشابهات مرتبطة بعد.</div>'}
      <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;">
        <input type="number" id="quickLinkPage" class="input" aria-label="رقم الصفحة المشابهة" style="width:110px;" min="1" max="604" placeholder="صفحة مشابهة" />
        <input type="text" id="quickLinkNote" class="input" aria-label="الضابط أو وجه التشابه" style="flex:1;min-width:140px;" placeholder="الضابط أو وجه التشابه..." />
        <button type="button" class="btn btn-outline btn-sm" onclick="quickLinkMutashabih(${p})">+ ربط</button>
      </div>
    </div>
  `;
}

function setSinglePageStatus(p, st) {
  const res = applyPageStatusToggle(p, st, true);
  if (!res.changed) return;
  haptic(res.reverted ? 15 : 10);
  renderUnitModal();
  renderGlobalStats();
  if (res.reverted) {
    showToast(`ص ${p}: تراجع إلى «${statusArabic(res.to)}»`);
  }
}

function markSinglePageReviewed(p) {
  if (getPage(p).status === 'none') return showToast('حدّد حالة الصفحة أولاً (متقن / تحتاج تثبيت / ضعيف)');
  setPageData(p, { lastReviewed: todayStr() }, true);
  renderUnitModal();
  renderGlobalStats();
  showToast(`تم تسجيل مراجعة صفحة ${p} اليوم`);
}

function savePageNote(p) {
  const val = document.getElementById('detailNoteInput').value.trim();
  setPageData(p, { note: val }, false);
  renderUnitModal();
  showToast('تم حفظ الملاحظة');
}

function quickLinkMutashabih(p1) {
  const p2 = parseInt(document.getElementById('quickLinkPage').value, 10);
  const note = document.getElementById('quickLinkNote').value.trim();
  if (!p2 || p2 < 1 || p2 > 604 || p2 === p1) return showToast('أدخل رقم صفحة صحيح ومختلف (1–604)');
  addMutashabihRecord(p1, p2, note);
  renderUnitModal();
  showToast(`تم ربط صفحة ${p1} مع صفحة ${p2}`);
}

function markUnitAllMastered() {
  if (!activeUnit) return;
  const before = JSON.stringify(state);
  const { start, end } = activeUnit.item;
  const t = todayStr();
  for (let p = start; p <= end; p++) {
    const cur = getPage(p);
    const patch = { status: 'mastered', lastReviewed: t };
    if (cur.status !== 'mastered') {
      patch.prevStatus = cur.status || 'none';
      patch.prevLastReviewed = cur.lastReviewed || '';
    }
    setPageData(p, patch, false, true);
  }
  saveState();
  renderUnitModal();
  renderGlobalStats();
  toastWithUndo('تم تعيين جميع الصفحات كـ «متقن»', before);
}

function markUnitReviewedToday() {
  if (!activeUnit) return;
  const before = JSON.stringify(state);
  const { start, end } = activeUnit.item;
  const t = todayStr();
  for (let p = start; p <= end; p++) {
    const cur = getPage(p);
    if (cur.status !== 'none') setPageData(p, { lastReviewed: t }, true, true);
  }
  saveState();
  renderUnitModal();
  renderGlobalStats();
  toastWithUndo('سُجّلت مراجعة الصفحات المحفوظة اليوم', before);
}

function jumpToPage(p) {
  const s = getSurahsForPage(p)[0];
  if (!s) return;
  switchTab('mushaf');
  if (mushafMode === 'bookmarks') setMushafMode('surahs');
  openUnitModal('surah', s.id, p);
}

// ========================
// 7. QURAN PAGE READER (API + OFFLINE CACHE + AYAH BOOKMARKS)
// ========================
function _readCacheObj(storageKey) {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}

function _writeCacheLRU(storageKey, maxEntries, pageNum, value) {
  const k = String(pageNum);
  const cache = _readCacheObj(storageKey);
  if (Object.prototype.hasOwnProperty.call(cache, k)) delete cache[k];
  cache[k] = value;
  let keys = Object.keys(cache);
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

function _touchCacheLRU(storageKey, pageNum) {
  try {
    const cache = _readCacheObj(storageKey);
    const k = String(pageNum);
    if (!Object.prototype.hasOwnProperty.call(cache, k)) return null;
    const val = cache[k];
    // Refresh recency only when needed (avoid unnecessary writes if already last)
    const keys = Object.keys(cache);
    if (keys[keys.length - 1] !== k) {
      delete cache[k];
      cache[k] = val;
      try { localStorage.setItem(storageKey, JSON.stringify(cache)); } catch {}
    }
    return val;
  } catch { return null; }
}

function savePageToCache(pageNum, ayahs) { _writeCacheLRU(QURAN_CACHE_KEY, QURAN_CACHE_MAX, pageNum, ayahs); }
function saveTajweedToCache(pageNum, map) { _writeCacheLRU(TAJWEED_CACHE_KEY, TAJWEED_CACHE_MAX, pageNum, { at: Date.now(), map }); }
function purgeOldCaches() {
  try {
    ['miqyas_quran_page_cache_v1', 'miqyas_tajweed_cache_v1'].forEach(k => localStorage.removeItem(k));
    const fresh = Object.entries(_readCacheObj(TAJWEED_CACHE_KEY)).filter(([, v]) => Date.now() - v.at < TAJWEED_CACHE_MS);
    localStorage.setItem(TAJWEED_CACHE_KEY, JSON.stringify(Object.fromEntries(fresh)));
  } catch {}
}

function getStorageBytes(str) {
  if (!str) return 0;
  try { return new Blob([str]).size; } catch { return str.length * 2; }
}

function updateStorageUsageUI() {
  const el = document.getElementById('storageUsageText');
  if (!el) return;
  try {
    const dataRaw = localStorage.getItem(STORAGE_KEY) || '';
    const qRaw = localStorage.getItem(QURAN_CACHE_KEY) || '';
    const tRaw = localStorage.getItem(TAJWEED_CACHE_KEY) || '';
    const dataKB = (getStorageBytes(dataRaw) / 1024).toFixed(1);
    const tjPages = Object.keys(_readCacheObj(TAJWEED_CACHE_KEY)).length;
    const cacheKB = ((getStorageBytes(qRaw) + getStorageBytes(tRaw)) / 1024).toFixed(0);
    const totalKB = ((getStorageBytes(dataRaw) + getStorageBytes(qRaw) + getStorageBytes(tRaw)) / 1024).toFixed(0);
    const mushafStatus = bundledMushafPages ? 'المصحف كاملاً (604 صفحة) جاهز أوفلاين ✓' : 'المصحف المدمج (604 صفحة) متاح أوفلاين';
    el.textContent = `${mushafStatus} · بياناتك: ${dataKB} KB · كاش التجويد: ${tjPages} ص (${cacheKB} KB) · الإجمالي المحلي: ~${totalKB} KB · الصوتيات: بث مباشر`;
  } catch {
    el.textContent = 'المصحف كاملاً (604 صفحة) جاهز أوفلاين · المساحة المحلية خفيفة وآمنة.';
  }
}

function clearQuranCache() {
  localStorage.removeItem(QURAN_CACHE_KEY);
  localStorage.removeItem(TAJWEED_CACHE_KEY);
  readerTajweedMap = null;
  updateStorageUsageUI();
  showToast('تم مسح ذاكرة الصفحات والتجويد المؤقتة بنجاح');
}

// === TAJWEED NORMALIZATION, SANITIZER (DOMParser ALLOWLIST) & FETCHER ===
function normalizeTajweedClass(rawCls) {
  if (!rawCls) return '';
  const cls = String(rawCls).trim().split(/\s+/)[0].toLowerCase();
  const aliases = {
    qalaqah: 'qalqalah',
    qalqala: 'qalqalah',
    qalqalah: 'qalqalah',
    madda_obligatory_mottasel: 'madda_obligatory',
    madda_obligatory_monfasel: 'madda_permissible',
    madda_obligatory: 'madda_obligatory',
    madda_necessary: 'madda_necessary',
    madda_permissible: 'madda_permissible',
    madda_normal: 'madda_normal',
    ikhafa: 'ikhafa',
    ikhfa: 'ikhafa',
    ikhfa_shafawi: 'ikhafa_shafawi',
    ikhafa_shafawi: 'ikhafa_shafawi',
    idgham_bighunnah: 'idgham_ghunnah',
    iqlab: 'iqlab',
    ghunnah: 'ghunnah',
    idgham_ghunnah: 'idgham_ghunnah',
    idgham_wo_ghunnah: 'idgham_wo_ghunnah',
    idgham_shafawi: 'idgham_shafawi',
    idgham_mutajanisayn: 'idgham_mutajanisayn',
    idgham_mutaqaribayn: 'idgham_mutaqaribayn',
    ham_wasl: 'ham_wasl',
    laam_shamsiyah: 'laam_shamsiyah',
    slnt: 'slnt'
  };
  const mapped = aliases[cls] || '';
  return (mapped && Object.prototype.hasOwnProperty.call(TAJWEED_RULES, mapped)) ? mapped : '';
}

function sanitizeTajweedNode(node) {
  if (node.nodeType === 3) return escapeHtml(node.nodeValue || '');
  if (node.nodeType !== 1) return '';
  const tag = node.tagName.toLowerCase();
  if (tag === 'script' || tag === 'style') return '';
  if (node.classList && node.classList.contains('end')) return '';
  let inner = '';
  for (let i = 0; i < node.childNodes.length; i++) {
    inner += sanitizeTajweedNode(node.childNodes[i]);
  }
  if (tag === 'tajweed') {
    const norm = normalizeTajweedClass(node.getAttribute('class'));
    if (norm) {
      const ruleName = TAJWEED_RULES[norm]?.name || '';
      return `<tajweed class="${norm}" data-tj="${norm}" role="button" tabindex="0" aria-label="${escapeAttr(ruleName)}">${inner}</tajweed>`;
    }
  }
  return inner;
}

function sanitizeTajweedHtml(rawHtml) {
  try {
    const doc = new DOMParser().parseFromString(`<div>${String(rawHtml || '')}</div>`, 'text/html');
    const root = doc.body.firstElementChild;
    if (!root) return '';
    return sanitizeTajweedNode(root).trim();
  } catch {
    return '';
  }
}

function convertAlQuranCloudTajweed(rawStr) {
  const codeMap = {
    h: 'ham_wasl',
    s: 'slnt',
    l: 'laam_shamsiyah',
    n: 'madda_normal',
    p: 'madda_permissible',
    m: 'madda_necessary',
    o: 'madda_obligatory',
    q: 'qalqalah',
    c: 'ikhafa_shafawi',
    f: 'ikhafa',
    w: 'idgham_shafawi',
    i: 'iqlab',
    a: 'idgham_ghunnah',
    u: 'idgham_wo_ghunnah',
    d: 'idgham_mutajanisayn',
    b: 'idgham_mutaqaribayn',
    g: 'ghunnah'
  };
  let out = String(rawStr || '');
  for (let pass = 0; pass < 4; pass++) {
    const next = out.replace(/\[([a-z])(?::\d+)?\[([^\[\]]*)\]/gi, (_, code, content) => {
      const cls = codeMap[String(code).toLowerCase()];
      if (!cls) return content;
      return `<tajweed class="${cls}">${content}</tajweed>`;
    });
    if (next === out) break;
    out = next;
  }
  // This edition writes the dagger alef as U+0672 (shows as a wrong letter) and has stray brackets in 32:3
  return sanitizeTajweedHtml(out.replace(/\u0672/g, '\u0670').replace(/[\[\]]/g, ''));
}

function stripLeadingBasmalaFromTajweed(cleanHtml, surahNum, ayahNum) {
  if (surahNum === 1 || surahNum === 9 || ayahNum !== 1) return cleanHtml;
  try {
    const doc = new DOMParser().parseFromString(`<div>${cleanHtml}</div>`, 'text/html');
    const root = doc.body.firstElementChild;
    if (!root) return cleanHtml;
    const plain = (root.textContent || '').trim();
    const normPlain = plain.replace(/[\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/g, '').replace(/[ٱأإآ]/g, 'ا').replace(/[ىی]/g, 'ي');
    if (!normPlain.startsWith('بسم الله الرحمن الرحيم')) return cleanHtml;
    // Consume characters until the end of "الرحيم" (4 words)
    let wordCount = 0;
    let inWord = false;
    function consume(node) {
      if (wordCount >= 4) return false;
      if (node.nodeType === 3) {
        const s = node.nodeValue || '';
        let idx = 0;
        while (idx < s.length && wordCount < 4) {
          const ch = s[idx];
          const isWs = /\s/.test(ch);
          if (!isWs && !inWord) inWord = true;
          else if (isWs && inWord) { wordCount++; inWord = false; }
          idx++;
        }
        while (idx < s.length && /\s/.test(s[idx])) idx++;
        node.nodeValue = s.slice(idx);
        return node.nodeValue.length === 0;
      }
      if (node.nodeType === 1) {
        const children = Array.from(node.childNodes);
        for (const child of children) {
          if (wordCount >= 4) break;
          if (consume(child)) child.remove();
        }
        return node.childNodes.length === 0;
      }
      return false;
    }
    consume(root);
    return sanitizeTajweedNode(root).trim();
  } catch {
    return cleanHtml;
  }
}

async function fetchTajweedPage(pageNum) {
  const cached = _touchCacheLRU(TAJWEED_CACHE_KEY, pageNum);
  if (cached && Date.now() - cached.at < TAJWEED_CACHE_MS) return cached.map;
  // Primary: Quran.com API v4 (clean HTML tajweed tags)
  try {
    const res = await fetch(`https://api.quran.com/api/v4/verses/by_page/${pageNum}?fields=text_uthmani_tajweed&per_page=50`);
    if (res.ok) {
      const json = await res.json();
      const verses = json?.verses || [];
      if (verses.length) {
        const map = {};
        verses.forEach(v => {
          const cleaned = sanitizeTajweedHtml(v.text_uthmani_tajweed || '');
          if (cleaned) map[v.verse_key] = cleaned;
        });
        if (Object.keys(map).length) {
          saveTajweedToCache(pageNum, map);
          return map;
        }
      }
    }
  } catch {}

  // Fallback: AlQuran Cloud (quran-tajweed bracket codes)
  const res2 = await fetch(`https://api.alquran.cloud/v1/page/${pageNum}/quran-tajweed`);
  if (!res2.ok) throw new Error('تعذر جلب بيانات التجويد');
  const json2 = await res2.json();
  const rawAyahs = json2?.data?.ayahs || [];
  if (!rawAyahs.length) throw new Error('لم تتوفر بيانات تجويد لهذه الصفحة');
  const map2 = {};
  rawAyahs.forEach(a => {
    const sNum = a.surah.number;
    const aNum = a.numberInSurah;
    const converted = convertAlQuranCloudTajweed(a.text || '');
    map2[`${sNum}:${aNum}`] = stripLeadingBasmalaFromTajweed(converted, sNum, aNum);
  });
  saveTajweedToCache(pageNum, map2);
  return map2;
}

// === EVERYAYAH STREAMING AUDIO ENGINE (RANGE + BOUNDED BLOB LOOKAHEAD + MEDIA SESSION) ===
function pad3(n) { return String(n).padStart(3, '0'); }

function getActiveReciter() {
  const saved = state.settings.reciter;
  return RECITERS.some(r => r.id === saved) ? saved : RECITERS[0].id;
}

function getActiveReciterName() {
  const id = getActiveReciter();
  return RECITERS.find(r => r.id === id)?.name || 'القارئ';
}

function getAyahAudioUrl(surah, ayah, reciterId = null) {
  const rec = reciterId || getActiveReciter();
  return `https://everyayah.com/data/${rec}/${pad3(surah)}${pad3(ayah)}.mp3`;
}

// Pure bounded in-memory Blob URL prefetch cache (max 8 entries, LRU eviction with revokeObjectURL, CORS-safe fallback)
function createAudioPrefetchCache(opts = {}) {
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

const audioPrefetchCache = createAudioPrefetchCache({ maxEntries: 8 });

// Pure Ayah Range Queue Builder (within-page, multi-Surah page, or cross-page within same Surah; auto-normalizes reversed ranges)
function buildAyahRangeQueue(catalog, fromKey, toKey, rangeRepeat = 1) {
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

function advanceRangePlayback(currentIndex, queueLength, rangeRepeat = 1, currentLoop = 1) {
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

function buildAudioRangeCatalogForPage(pageNum, pageAyahs) {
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
  if (lastSurah && bundledMushafPages && pageNum < lastSurah.end) {
    for (let p = pageNum + 1; p <= lastSurah.end; p++) {
      const tuples = bundledMushafPages[String(p)];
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

function syncAudioRangeSelectors(preserveExisting = false) {
  const fromSel = document.getElementById('audioFromSelect');
  const toSel = document.getElementById('audioToSelect');
  if (!fromSel || !toSel || !readerPage || !readerAyahs.length) return;

  const catalog = buildAudioRangeCatalogForPage(readerPage, readerAyahs);
  audioState.catalog = catalog;

  const surahsOnPage = new Set(readerAyahs.map(a => a.surah));
  const isMultiSurah = surahsOnPage.size > 1;
  const formatOpt = (a) => {
    const base = isMultiSurah ? `${a.surahName}: ${a.ayah}` : `آية ${a.ayah}`;
    return a.page > readerPage ? `${base} (ص ${a.page})` : base;
  };

  // "From" shows current page ayahs cleanly; "To" includes current page + same-Surah continuation
  const fromOptions = readerAyahs.map(a => `<option value="${a.key}">${escapeHtml(formatOpt({ ...a, page: readerPage }))}</option>`).join('');
  const toOptions = catalog.map(a => `<option value="${a.key}">${escapeHtml(formatOpt(a))}</option>`).join('');
  fromSel.innerHTML = fromOptions;
  toSel.innerHTML = toOptions;

  const defaultFrom = readerAyahs[0].key;
  const defaultTo = readerAyahs[readerAyahs.length - 1].key;
  const validFrom = preserveExisting && readerAyahs.some(a => a.key === audioState.fromKey) ? audioState.fromKey : defaultFrom;
  const validTo = preserveExisting && catalog.some(a => a.key === audioState.toKey) ? audioState.toKey : defaultTo;

  const built = buildAyahRangeQueue(catalog, validFrom, validTo, audioState.rangeRepeat);
  audioState.fromKey = built.fromKey;
  audioState.toKey = built.toKey;
  fromSel.value = built.fromKey;
  toSel.value = built.toKey;
}

function onAudioRangeChange(changedEnd) {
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

function computeTahfizSeekMs(surahNum, ayahNum, timestamps, repIndex = 1) {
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

function stepTahfizLoop({ ayahIndex = 0, queueLength = 1, ayahRep = 1, ayahRepeat = 1, rangeLoop = 1, rangeRepeat = 1 }) {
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

function onAudioAyahRepeatChange(val) {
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
  haptic(6);
}

function onAudioRangeRepeatChange(val) {
  const n = Number(val);
  audioState.rangeRepeat = AUDIO_RANGE_REPEATS.includes(n) ? n : 1;
  if (audioState.playing) prefetchUpcomingQueueAyahs();
  syncAudioBarUI();
  haptic(6);
}

function cycleAudioRangeRepeat() {
  const idx = AUDIO_RANGE_REPEATS.indexOf(Number(audioState.rangeRepeat));
  onAudioRangeRepeatChange(AUDIO_RANGE_REPEATS[(idx + 1) % AUDIO_RANGE_REPEATS.length]);
}

function getOfflineAudioUrls(reciterId, surah) {
  const s = Number(surah);
  return {
    metaId: `${reciterId}:${s}`,
    mp3Key: `./_offline-audio/${encodeURIComponent(reciterId)}/${s}.mp3`,
    metaKey: `./_offline-audio/${encodeURIComponent(reciterId)}/${s}.json`
  };
}

function isSurahDownloadedOffline(reciterId, surah) {
  const { metaId } = getOfflineAudioUrls(reciterId, surah);
  return Boolean(state?.offlineAudioMeta && state.offlineAudioMeta[metaId]);
}

function revokeOfflineAudioObjectUrl() {
  if (audioState.offlineObjectUrl) {
    try { URL.revokeObjectURL(audioState.offlineObjectUrl); } catch {}
    audioState.offlineObjectUrl = null;
  }
}

async function getOfflineSurahChapterData(reciterId, surah) {
  if (typeof caches === 'undefined') return null;
  try {
    const { mp3Key, metaKey } = getOfflineAudioUrls(reciterId, surah);
    const cache = await caches.open(AUDIO_OFFLINE_CACHE);
    const [mp3Res, metaRes] = await Promise.all([cache.match(mp3Key), cache.match(metaKey)]);
    if (!mp3Res || !metaRes) return null;
    const meta = await metaRes.json();
    const blob = await mp3Res.blob();
    revokeOfflineAudioObjectUrl();
    const objUrl = URL.createObjectURL(blob);
    audioState.offlineObjectUrl = objUrl;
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

async function downloadCurrentSurahAudio() {
  if (typeof caches === 'undefined') return showToast('المتصفح لا يدعم التخزين أوفلاين');
  if (audioState.offlineDownloading) return;
  const surah = readerAyahs[0]?.surah || getSurahsForPage(readerPage || 1)[0]?.id || 1;
  const reciterId = getActiveReciter();
  const chSource = getChapterAudioSource(reciterId);
  if (!chSource) return showToast('هذا القارئ لا يدعم تنزيل السورة الكاملة');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return showToast('تحتاج اتصالاً بالإنترنت لتنزيل السورة أول مرة');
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
    haptic(14);
    showToast(`تم حفظ سورة ${getSurahName(surah)} أوفلاين (${(blob.size / 1048576).toFixed(1)} م.ب) ✓`);
  } catch (err) {
    const aborted = err && err.name === 'AbortError';
    audioState.offlineDownloading = null;
    renderOfflineAudioBar();
    if (aborted) showToast('تم إلغاء التنزيل');
    else showToast('تعذر تنزيل التلاوة (قد يمنع الخادم التحميل المباشر — البث المباشر يعمل)');
  }
}

function cancelOfflineAudioDownload() {
  if (audioState.offlineDownloading?.controller) {
    try { audioState.offlineDownloading.controller.abort(); } catch {}
  }
  audioState.offlineDownloading = null;
  renderOfflineAudioBar();
}

async function deleteOfflineSurahAudio(reciterId, surah) {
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
  showToast(`تم حذف سورة ${getSurahName(surah)} من التلاوات المحفوظة`);
}

async function clearAllOfflineSurahAudio() {
  try {
    if (typeof caches !== 'undefined') await caches.delete(AUDIO_OFFLINE_CACHE);
  } catch {}
  state.offlineAudioMeta = {};
  saveState();
  renderOfflineAudioBar();
  renderOfflineAudioManager();
  showToast('تم حذف جميع التلاوات المحفوظة أوفلاين');
}

function renderOfflineAudioBar() {
  const host = document.getElementById('audioOfflineRow');
  if (!host) return;
  const surah = readerAyahs[0]?.surah || getSurahsForPage(readerPage || 1)[0]?.id || 1;
  const reciterId = getActiveReciter();
  const dl = audioState.offlineDownloading;
  if (dl && dl.reciterId === reciterId && dl.surah === surah) {
    host.innerHTML = `
      <span class="audio-offline-pill">جاري التنزيل ${dl.pct}%</span>
      <button type="button" class="btn btn-outline btn-sm" style="min-height:32px;padding:3px 7px;" onclick="cancelOfflineAudioDownload()">إلغاء</button>
    `;
    return;
  }
  const { metaId } = getOfflineAudioUrls(reciterId, surah);
  const meta = state.offlineAudioMeta?.[metaId];
  if (meta) {
    const mb = Math.max(0.1, (Number(meta.sizeBytes) || 0) / 1048576).toFixed(1);
    host.innerHTML = `
      <span class="audio-offline-pill">✓ أوفلاين (${mb} م.ب)</span>
      <button type="button" class="btn btn-outline btn-sm" style="min-height:32px;padding:3px 7px;" onclick="deleteOfflineSurahAudio('${escapeAttr(reciterId)}', ${surah})" aria-label="حذف التلاوة المحفوظة للسورة" title="حذف من التخزين أوفلاين">×</button>
    `;
  } else {
    host.innerHTML = `<button type="button" class="audio-chip" onclick="downloadCurrentSurahAudio()" title="تنزيل سورة ${escapeAttr(getSurahName(surah))} للاستماع بدون إنترنت">⬇ تنزيل السورة</button>`;
  }
}

function renderOfflineAudioManager() {
  const host = document.getElementById('offlineAudioManagerBody');
  if (!host) return;
  const entries = Object.values(state.offlineAudioMeta || {});
  if (!entries.length) {
    host.innerHTML = `<p class="help-text" style="margin:0;">لم يتم تنزيل أي سورة أوفلاين بعد. افتح شريط «استماع» في المصحف واضغط «⬇ تنزيل السورة».</p>`;
    return;
  }
  const totalBytes = entries.reduce((sum, e) => sum + (Number(e.sizeBytes) || 0), 0);
  const totalMb = (totalBytes / 1048576).toFixed(1);
  host.innerHTML = `
    <div class="storage-meta">المحفوظ أوفلاين: <b>${entries.length}</b> سورة · الإجمالي: <b>${totalMb} م.ب</b></div>
    <div class="offline-audio-list">
      ${entries.map(e => {
        const recName = RECITERS.find(r => r.id === e.reciterId)?.name || e.reciterId;
        const mb = Math.max(0.1, (Number(e.sizeBytes) || 0) / 1048576).toFixed(1);
        return `
          <div class="offline-audio-row">
            <div class="offline-audio-meta">
              <div class="offline-audio-title">سورة ${escapeHtml(getSurahName(e.surah))} (${mb} م.ب)</div>
              <div class="offline-audio-sub">${escapeHtml(recName)}</div>
            </div>
            <button type="button" class="btn btn-danger btn-sm" onclick="deleteOfflineSurahAudio('${escapeAttr(e.reciterId)}', ${Number(e.surah)})">حذف</button>
          </div>
        `;
      }).join('')}
    </div>
    <button type="button" class="btn btn-outline btn-sm" onclick="clearAllOfflineSurahAudio()">حذف جميع التلاوات المحفوظة</button>
  `;
}

function buildReciterOptionsHtml() {
  const active = getActiveReciter();
  return RECITERS.map(r => `<option value="${r.id}" ${r.id === active ? 'selected' : ''}>${escapeHtml(r.name)}</option>`).join('');
}

function initReciterSelect() {
  const sel = document.getElementById('reciterSelect');
  if (!sel) return;
  sel.innerHTML = buildReciterOptionsHtml();
  sel.value = getActiveReciter();
  syncAudioBarUI();
}

function syncMediaSession(item) {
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
          { src: './icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: './icon.png', sizes: '512x512', type: 'image/png' }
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

function syncAudioBarUI() {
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
  const hasDetailPanel = Boolean(readerSelectedKey || readerActiveTjRule);

  if (bar) bar.style.display = (audioState.barOpen && !hasDetailPanel) ? 'flex' : 'none';
  if (mini) mini.style.display = (audioState.barOpen && hasDetailPanel) ? 'flex' : 'none';
  if (toggleBtn) {
    toggleBtn.classList.toggle('btn-audio-on', audioState.barOpen || audioState.playing);
    toggleBtn.textContent = audioState.playing ? '⏸ استماع' : 'استماع';
  }
  const mAudioBtn = document.getElementById('mobileAudioTrayBtn');
  if (mAudioBtn) {
    mAudioBtn.classList.toggle('is-active', (!isDesktopDrawerMode() && readerMobileTray === 'audio') || audioState.playing);
    mAudioBtn.setAttribute('aria-expanded', (!isDesktopDrawerMode() && readerMobileTray === 'audio') ? 'true' : 'false');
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
      : readerAyahs.find(x => x.key === audioState.ayahKey);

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
      statusEl.textContent = readerPage ? `جاهز لتلاوة صفحة ${readerPage}` : 'جاهز للتلاوة';
    }
    if (miniStatusEl) miniStatusEl.textContent = statusEl.textContent;
  }
}

function expandAudioFromMini() {
  if (readerActiveTjRule) closeTajweedExplain();
  if (readerSelectedKey) closeAyahEditor();
  audioState.barOpen = true;
  syncAudioBarUI();
}

function updatePlayingAyahHighlight() {
  const sheet = document.getElementById('mushafSheet');
  if (!sheet) return;
  sheet.querySelectorAll('.ayah-span.playing-ayah').forEach(el => el.classList.remove('playing-ayah'));
  if (!audioState.ayahKey || audioState.page !== readerPage) return;
  const target = sheet.querySelector(`.ayah-span[data-key="${audioState.ayahKey}"]`);
  if (target) {
    target.classList.add('playing-ayah');
    target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function prefetchUpcomingQueueAyahs() {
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

async function turnReaderPageForAudio(targetPage) {
  const p = Number(targetPage);
  if (!readerPage || !isPageNumber(p) || p === readerPage) return;
  try {
    const ayahs = await fetchQuranPage(p);
    if (!ayahs || !ayahs.length) return;
    readerPage = p;
    if (!isDemoMode) saveLastReadPage(p);
    readerAyahs = ayahs;
    readerSelectedKey = null;
    readerActiveTjRule = null;
    readerTajweedMap = null;
    document.getElementById('ayahEditorContainer').innerHTML = '';
    document.getElementById('tajweedExplainContainer').innerHTML = '';
    syncReaderHeader();
    syncTajweedUI();
    renderReaderMutBar();
    renderReaderSheet();
    if (readerTajweedMode) loadTajweedForCurrentPage(true);
    updatePlayingAyahHighlight();
  } catch {}
}

function _playAyahInternal(surah, ayah, key, mode, pageNum, resetRepeat = true) {
  const rep = state.settings.audioRepeat !== undefined ? Number(state.settings.audioRepeat) : 1;
  const spd = Number(state.settings.audioSpeed) || 1;
  const rec = getActiveReciter();
  const cacheKey = `${rec}/${key}`;
  const rawUrl = getAyahAudioUrl(surah, ayah, rec);

  if (typeof navigator !== 'undefined' && navigator.onLine === false && !audioPrefetchCache.hasBlob(cacheKey)) {
    audioState.loading = false;
    audioState.playing = false;
    syncAudioBarUI();
    syncWakeLock();
    showToast('التلاوة الصوتية تحتاج اتصالاً بالإنترنت — النص متاح أوفلاين');
    return;
  }

  const mySeq = ++audioState.seqId;
  audioState.mode = mode;
  audioState.page = pageNum;
  audioState.ayahKey = key;
  audioState.ayahIndex = (pageNum === readerPage && readerAyahs.length)
    ? readerAyahs.findIndex(a => a.key === key)
    : -1;
  if (resetRepeat) audioState.repeatLeft = rep;
  audioState.loading = true;
  audioState.playing = false;

  if (readerPage && pageNum && pageNum !== readerPage && mode === 'range') {
    turnReaderPageForAudio(pageNum);
  }

  const playable = audioPrefetchCache.getPlayableSrc(cacheKey, rawUrl);
  quranAudio.pause();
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
    syncWakeLock();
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
        syncWakeLock();
        syncMediaSession(curItem);
      }).catch(() => {
        if (audioState.seqId !== mySeq) return;
        audioState.loading = false;
        audioState.playing = false;
        syncAudioBarUI();
        syncWakeLock();
        showToast('تعذر تشغيل التلاوة — تحقق من الاتصال بالإنترنت');
      });
      return;
    }
    audioState.loading = false;
    audioState.playing = false;
    syncAudioBarUI();
    syncWakeLock();
    showToast(typeof navigator !== 'undefined' && navigator.onLine === false
      ? 'التلاوة الصوتية تحتاج اتصالاً بالإنترنت — النص متاح أوفلاين'
      : 'تعذر تشغيل التلاوة — تحقق من الاتصال بالإنترنت');
  });
}

// === HYBRID CHAPTER AUDIO ENGINE (FULL-SURAH MP3 + TIMESTAMPS FOR TRUE WASL, WITH EVERYAYAH FALLBACK) ===
const CHAPTER_META_CACHE_MAX = 20;
const chapterAudioMetaCache = new Map(); // `${provider}:${chapterReciterId}:${surah}` -> { audioUrl, timestamps, totalAyahs }

function getChapterAudioSource(reciterId = null) {
  const id = reciterId || getActiveReciter();
  const rec = RECITERS.find(r => r.id === id);
  if (!rec || !Number.isInteger(rec.chapterReciterId)) return null;
  const provider = rec.chapterProvider || 'qurancom';
  if (provider === 'mp3quran' && !rec.chapterBaseUrl) return null;
  return {
    provider,
    chapterReciterId: rec.chapterReciterId,
    baseUrl: rec.chapterBaseUrl || null
  };
}

function getChapterReciterId(reciterId = null) {
  const src = getChapterAudioSource(reciterId);
  return src ? src.chapterReciterId : null;
}

// Normalize MP3Quran API v3 `ayat_timing` records ({ ayah, start_time, end_time } in ms).
// Ignores ayah === 0 (Basmalah entry) so computeChunkStartMs starts at 0ms while Ayah 1 stays highlighted.
function normalizeMp3QuranTimings(surahNum, rawList, baseUrl) {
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

function chunkRangeBySurah(queue) {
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

function validateChapterTimestamps(chunkItems, timestampsMap) {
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
function computeChunkStartMs(surahNum, firstAyahNum, timestampsMap) {
  const s = Number(surahNum);
  const a = Number(firstAyahNum);
  if (a === 1 && s !== 1 && s !== 9) return 0;
  const entry = timestampsMap?.[`${s}:${a}`];
  return Array.isArray(entry) ? Math.max(0, Number(entry[0]) || 0) : 0;
}

// Never clip the final syllable of the last ayah in a range:
// - If ending on the Surah's last ayah, wait for the native `ended` event.
// - If mid-Surah, stop at `toMs` (plus a safe tail pad up to 100ms only if silence separates it from the next ayah).
function computeChunkEndSpec(chunk, timestampsMap, totalSurahAyahs = 0) {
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

function resolveAyahFromTimestamp(chunkItems, timestampsMap, currentTimeMs) {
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

function shouldUseChapterAudio(reciterId, perAyahRepeat = 1) {
  return getChapterAudioSource(reciterId) !== null && Number(perAyahRepeat) === 1;
}

async function fetchChapterAudioData(sourceOrId, surahNum) {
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

function clearChapterEndTimer() {
  if (audioState.chapterEndTimer) {
    clearTimeout(audioState.chapterEndTimer);
    audioState.chapterEndTimer = null;
  }
}

function scheduleChapterEndTimer() {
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

function seekAndPlayChapter(audioUrl, startMs, mySeq, curItem) {
  const spd = Number(state.settings.audioSpeed) || 1;
  const targetSec = Math.max(0, startMs / 1000);
  const sameSrc = Boolean(quranAudio.src && quranAudio.src === audioUrl && quranAudio.readyState >= 1);

  const beginPlay = () => {
    if (audioState.seqId !== mySeq) return;
    try { quranAudio.currentTime = targetSec; } catch {}
    quranAudio.playbackRate = spd;
    quranAudio.play().then(() => {
      if (audioState.seqId !== mySeq) return;
      audioState.loading = false;
      audioState.playing = true;
      syncAudioBarUI();
      syncWakeLock();
      syncMediaSession(curItem);
      scheduleChapterEndTimer();
    }).catch((err) => {
      if (audioState.seqId !== mySeq) return;
      if (err && err.name === 'AbortError') return;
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

function fallbackRangeToEveryAyah(startIdx) {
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

async function playChapterChunk(chunkIdx, startOffsetInChunk = 0) {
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
  audioState.ayahIndex = (curItem.page === readerPage && readerAyahs.length)
    ? readerAyahs.findIndex(a => a.key === curItem.key)
    : -1;
  audioState.loading = true;
  audioState.playing = false;

  if (readerPage && curItem.page && curItem.page !== readerPage) {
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
        syncAudioBarUI();
        syncWakeLock();
        showToast('التلاوة الصوتية تحتاج اتصالاً بالإنترنت (أو نزّل السورة أوفلاين)');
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

function handleChapterChunkFinished(expectedSeq) {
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
        if (readerPage && nextItem.page && nextItem.page !== readerPage) turnReaderPageForAudio(nextItem.page);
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
    showToast('انتهت تلاوة النطاق المحدد');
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
      if (readerPage && firstItem.page && firstItem.page !== readerPage) {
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
  showToast('انتهت تلاوة النطاق المحدد');
}

function onChapterTimeUpdate() {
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
    audioState.ayahIndex = (item.page === readerPage && readerAyahs.length)
      ? readerAyahs.findIndex(a => a.key === item.key)
      : -1;
    if (readerPage && item.page && item.page !== readerPage) {
      turnReaderPageForAudio(item.page);
    } else {
      updatePlayingAyahHighlight();
    }
    syncAudioBarUI();
    syncMediaSession(item);
  }
}

quranAudio.addEventListener('timeupdate', onChapterTimeUpdate);

function startRangePlayback(startIdx = 0, loopNum = 1) {
  if (!audioState.catalog.length && readerAyahs.length) {
    syncAudioRangeSelectors(true);
  }
  const built = buildAyahRangeQueue(audioState.catalog, audioState.fromKey, audioState.toKey, audioState.rangeRepeat);
  if (!built.queue.length) {
    showToast('انتظر تحميل آيات الصفحة أولاً');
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
  if (hasOffline || shouldUseChapterAudio(getActiveReciter(), perAyahRep)) {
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

function playSingleAyah(surah, ayah, key, openBar = true) {
  clearChapterEndTimer();
  audioState.engine = 'everyayah';
  audioState.chapterChunks = [];
  audioState.chapterChunkIndex = -1;
  audioState.chapterData = null;
  audioState.chapterEndSpec = null;
  if (openBar && readerPage) {
    audioState.barOpen = true;
    if (!isDesktopDrawerMode()) {
      readerMobileTray = 'audio';
      syncMobileFloatingHud();
    }
  }
  audioState.queue = [];
  audioState.queueIndex = -1;
  _playAyahInternal(Number(surah), Number(ayah), key || `${surah}:${ayah}`, 'ayah', readerPage, true);
}

function toggleAudioBar() {
  audioState.barOpen = !audioState.barOpen;
  if (!isDesktopDrawerMode()) {
    readerMobileTray = audioState.barOpen ? 'audio' : (readerMobileTray === 'audio' ? null : readerMobileTray);
  }
  if (audioState.barOpen) {
    if (readerActiveTjRule) closeTajweedExplain();
    if (readerSelectedKey) closeAyahEditor();
    if (readerAyahs.length) syncAudioRangeSelectors(true);
    syncMobileFloatingHud();
    syncAudioBarUI();
  } else if (audioState.playing) {
    stopAudioPlayback();
    syncMobileFloatingHud();
  } else {
    syncMobileFloatingHud();
    syncAudioBarUI();
  }
}

function toggleAudioPlay() {
  if (audioState.playing) {
    clearChapterEndTimer();
    quranAudio.pause();
    audioState.playing = false;
    audioState.loading = false;
    syncAudioBarUI();
    syncWakeLock();
    syncMediaSession(audioState.queue[audioState.queueIndex] || null);
    return;
  }
  if (audioState.ayahKey && quranAudio.src) {
    const mySeq = ++audioState.seqId;
    quranAudio.playbackRate = Number(state.settings.audioSpeed) || 1;
    quranAudio.play().then(() => {
      if (audioState.seqId !== mySeq) return;
      audioState.playing = true;
      syncAudioBarUI();
      syncWakeLock();
      syncMediaSession(audioState.queue[audioState.queueIndex] || null);
      if (audioState.engine === 'chapter') scheduleChapterEndTimer();
      else prefetchUpcomingQueueAyahs();
    }).catch(() => {
      showToast('تعذر استئناف التلاوة');
    });
    return;
  }
  if (!readerAyahs.length) {
    showToast('انتظر تحميل آيات الصفحة أولاً');
    return;
  }
  startRangePlayback(0, 1);
}

function stepAudioAyah(delta) {
  if (audioState.mode === 'range' && audioState.queue.length) {
    const nextIdx = audioState.queueIndex + delta;
    if (nextIdx < 0 || nextIdx >= audioState.queue.length) {
      showToast(delta > 0 ? 'وصلت لآخر آية في النطاق' : 'أنت عند أول آية في النطاق');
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
        if (readerPage && item.page && item.page !== readerPage) turnReaderPageForAudio(item.page);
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
  if (!readerAyahs.length) return;
  let idx = audioState.ayahIndex;
  if (idx < 0) idx = delta > 0 ? 0 : readerAyahs.length - 1;
  else idx += delta;
  if (idx < 0 || idx >= readerAyahs.length) {
    showToast(delta > 0 ? 'وصلت لآخر آية في الصفحة' : 'أنت عند أول آية في الصفحة');
    return;
  }
  const target = readerAyahs[idx];
  _playAyahInternal(target.surah, target.ayah, target.key, 'ayah', readerPage, true);
}

function stopAudioPlayback() {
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
  syncWakeLock();
}

function changeReciter(reciterId) {
  if (!RECITERS.some(r => r.id === reciterId)) return;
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

function cycleAudioSpeed() {
  const cur = Number(state.settings.audioSpeed) || 1;
  const idx = AUDIO_SPEEDS.indexOf(cur);
  const next = AUDIO_SPEEDS[(idx + 1) % AUDIO_SPEEDS.length];
  state.settings.audioSpeed = next;
  quranAudio.playbackRate = next;
  saveState();
  if (audioState.engine === 'chapter' && audioState.playing) scheduleChapterEndTimer();
  syncAudioBarUI();
}

function cycleAudioRepeat() {
  const cur = state.settings.audioRepeat !== undefined ? Number(state.settings.audioRepeat) : 1;
  const idx = AUDIO_REPEATS.indexOf(cur);
  const next = AUDIO_REPEATS[(idx + 1) % AUDIO_REPEATS.length];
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
    showToast('انتهت تلاوة النطاق المحدد');
    return;
  }
  stopAudioPlayback();
});

quranAudio.addEventListener('error', () => {
  if (!audioState.ayahKey || (!audioState.loading && !audioState.playing)) return;
  audioState.playing = false;
  audioState.loading = false;
  syncAudioBarUI();
  syncWakeLock();
  showToast(typeof navigator !== 'undefined' && navigator.onLine === false
    ? 'التلاوة الصوتية تحتاج اتصالاً بالإنترنت — النص متاح أوفلاين'
    : 'تعذر تحميل ملف الصوت لهذه الآية');
});

// The API glues the basmala to ayah 1; the reader already prints it on its own line
function stripLeadingBasmala(text, surahNum, ayahNum) {
  const clean = text.trim();
  if (surahNum === 1 || surahNum === 9 || ayahNum !== 1) return clean;
  const words = clean.split(/\s+/);
  const letters = words.slice(0, 4).join(' ').replace(/\u0671/g, 'ا').replace(/\u06CC/g, 'ي').replace(/[^\u0621-\u063A\u0641-\u064A ]/g, '');
  return letters === 'بسم الله الرحمن الرحيم' ? words.slice(4).join(' ') : clean;
}

function mapBundledPageAyahs(pageNum, tuples) {
  const pNum = Number(pageNum);
  return tuples.map(t => {
    const sNum = Number(t[0]);
    const aNum = Number(t[1]);
    const rawText = String(t[2] || '');
    const juz = Number(t[3]) || 0;
    const hizbQuarter = Number(t[4]) || 0;
    return {
      key: `${sNum}:${aNum}`,
      surah: sNum,
      surahName: getSurahName(sNum),
      ayah: aNum,
      page: pNum,
      juz,
      hizbQuarter,
      text: stripLeadingBasmala(rawText, sNum, aNum)
    };
  });
}

async function loadBundledMushaf() {
  if (bundledMushafPages) return bundledMushafPages;
  if (bundledMushafPromise) return bundledMushafPromise;
  bundledMushafPromise = (async () => {
    try {
      const res = await fetch(BUNDLED_MUSHAF_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const pages = json?.pages;
      if (!pages || typeof pages !== 'object' || Object.keys(pages).length < 604) {
        throw new Error('Invalid bundled mushaf data');
      }
      bundledMushafPages = pages;
      updateStorageUsageUI();
      return bundledMushafPages;
    } catch {
      bundledMushafPromise = null;
      return null;
    }
  })();
  return bundledMushafPromise;
}

function getSyncQuranPage(pageNum) {
  const p = Number(pageNum);
  if (!isPageNumber(p)) return null;
  const mem = hydratedPageCache.get(p);
  if (mem) return mem;
  const tuples = bundledMushafPages?.[String(p)];
  if (Array.isArray(tuples) && tuples.length) {
    const mapped = mapBundledPageAyahs(p, tuples);
    hydratedPageCache.set(p, mapped);
    return mapped;
  }
  return null;
}

async function fetchQuranPage(pageNum) {
  const p = Number(pageNum);
  if (!isPageNumber(p)) throw new Error('رقم صفحة غير صالح');

  // 1. Fast path: already hydrated in memory or in bundled JSON (0ms, zero localStorage churn)
  const syncMem = getSyncQuranPage(p);
  if (syncMem) return syncMem;

  // 2. Primary offline-first source: bundled 604-page Tanzil Uthmani JSON (precached by SW)
  const bundled = await loadBundledMushaf();
  const tuples = bundled?.[String(p)];
  if (Array.isArray(tuples) && tuples.length) {
    const mapped = mapBundledPageAyahs(p, tuples);
    hydratedPageCache.set(p, mapped);
    return mapped;
  }

  // 3. Fallback: existing localStorage LRU cache
  const cached = _touchCacheLRU(QURAN_CACHE_KEY, p);
  if (Array.isArray(cached) && cached.length) {
    hydratedPageCache.set(p, cached);
    return cached;
  }

  // 4. Tertiary network fallback: AlQuran Cloud -> Quran.com
  try {
    const res = await fetch(`https://api.alquran.cloud/v1/page/${p}/quran-uthmani`);
    if (res.ok) {
      const json = await res.json();
      const rawAyahs = json?.data?.ayahs || [];
      if (rawAyahs.length) {
        const mapped = rawAyahs.map(a => {
          const sNum = a.surah.number;
          const aNum = a.numberInSurah;
          return {
            key: `${sNum}:${aNum}`,
            surah: sNum,
            surahName: getSurahName(sNum),
            ayah: aNum,
            page: p,
            text: stripLeadingBasmala(a.text, sNum, aNum)
          };
        });
        hydratedPageCache.set(p, mapped);
        savePageToCache(p, mapped);
        return mapped;
      }
    }
  } catch {}

  const res2 = await fetch(`https://api.quran.com/api/v4/verses/by_page/${p}?fields=text_uthmani&per_page=50`);
  if (!res2.ok) throw new Error('تعذر جلب الصفحة من الإنترنت');
  const json2 = await res2.json();
  const verses = json2?.verses || [];
  if (!verses.length) throw new Error('لم يتم العثور على آيات لهذه الصفحة');
  return verses.map(v => {
    const [sStr, aStr] = String(v.verse_key).split(':');
    const sNum = Number(sStr), aNum = Number(aStr);
    return {
      key: v.verse_key,
      surah: sNum,
      surahName: getSurahName(sNum),
      ayah: aNum,
      page: p,
      text: v.text_uthmani.trim()
    };
  }); // not saved: Quran Foundation content may not be stored for longer than a week
}

const MUSHAF_FIT_BOUNDS = { minRem: 0.95, maxRem: 2.15, precision: 0.02 };
const MUSHAF_FIT_CACHE_MAX = 120;
const mushafFitCache = new Map();

function computeAutoFitLineHeight(fontRem) {
  const f = Math.max(MUSHAF_FIT_BOUNDS.minRem, Math.min(MUSHAF_FIT_BOUNDS.maxRem, Number(fontRem) || 1.35));
  const t = (f - MUSHAF_FIT_BOUNDS.minRem) / (MUSHAF_FIT_BOUNDS.maxRem - MUSHAF_FIT_BOUNDS.minRem);
  return Math.round((1.78 + t * 0.56) * 100) / 100;
}

function makeMushafFitCacheKey(page, vw, vh, extraFlags = '') {
  return `${Number(page) || 0}:${Math.round(Number(vw) || 0)}x${Math.round(Number(vh) || 0)}:${String(extraFlags || '')}`;
}

function binarySearchFitSize(minRem, maxRem, precision, fitsFn) {
  let lo = Number(minRem);
  let hi = Number(maxRem);
  const step = Math.max(0.005, Number(precision) || 0.02);
  if (typeof fitsFn !== 'function' || !Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) {
    return Math.round((Number.isFinite(lo) ? lo : MUSHAF_FIT_BOUNDS.minRem) * 100) / 100;
  }
  if (fitsFn(hi)) return Math.round(hi * 100) / 100;
  if (!fitsFn(lo)) return Math.round(lo * 100) / 100;
  let best = lo;
  let guard = 0;
  while ((hi - lo) > step && guard < 18) {
    guard++;
    const mid = (lo + hi) / 2;
    if (fitsFn(mid)) {
      best = mid;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return Math.round(best * 100) / 100;
}

function isMobileAutoFitActive() {
  return !isDesktopDrawerMode() &&
    getActiveTabName() === 'mushaf' &&
    !listenerSession.active &&
    state.settings.readerAutoFit !== false;
}

function applyReaderFontSize() {
  const sheet = document.getElementById('mushafSheet');
  if (!sheet) return;
  if (isMobileAutoFitActive()) {
    document.body?.classList?.remove('mushaf-manual-zoom');
    fitMushafToViewport();
    return;
  }
  const sz = Math.max(1.2, Math.min(2.25, Number(state.settings.readerFontSize) || 1.56));
  sheet.style.setProperty('--reader-font', sz.toFixed(2) + 'rem');
  sheet.style.removeProperty('--reader-lh');
  if (!isDesktopDrawerMode() && getActiveTabName() === 'mushaf' && !listenerSession.active) {
    document.body?.classList?.add('mushaf-manual-zoom');
  } else {
    document.body?.classList?.remove('mushaf-manual-zoom');
  }
}

function estimateMushafFitRem(ayahs, availW, availH) {
  if (!Array.isArray(ayahs) || !ayahs.length || availW <= 0 || availH <= 0) return 1.32;
  let units = 0;
  let lastS = null;
  for (let i = 0; i < ayahs.length; i++) {
    const a = ayahs[i];
    if (a.ayah === 1 && a.surah !== lastS) {
      units += 95;
      if (a.surah !== 1 && a.surah !== 9) units += 65;
    }
    lastS = a.surah;
    // Strip combining Arabic marks for visual width estimate
    const stripped = String(a.text || '').replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '');
    units += stripped.length + 5;
  }
  // Empirical Amiri glyph area coefficient calibrated on 360-430px Mushaf viewports
  const usableArea = Math.max(20000, (availW - 24) * availH);
  const rawPx = Math.sqrt(usableArea / Math.max(120, units * 0.88));
  const rem = Math.round((rawPx / 16) * 50) / 50;
  return Math.max(MUSHAF_FIT_BOUNDS.minRem, Math.min(MUSHAF_FIT_BOUNDS.maxRem, rem));
}

function seededBinarySearchFitSize(minRem, maxRem, precision, seedRem, fitsFn) {
  let lo = Number(minRem);
  let hi = Number(maxRem);
  const step = Math.max(0.01, Number(precision) || 0.025);
  if (typeof fitsFn !== 'function' || !Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) {
    return Math.round((Number.isFinite(lo) ? lo : MUSHAF_FIT_BOUNDS.minRem) * 100) / 100;
  }
  const seed = Math.max(lo, Math.min(hi, Number(seedRem) || (lo + hi) / 2));
  const bracket = 0.14;
  let best = lo;

  if (fitsFn(seed)) {
    best = seed;
    lo = seed;
    const probeUp = Math.min(hi, Math.round((seed + bracket) * 100) / 100);
    if (probeUp > lo + step) {
      if (fitsFn(probeUp)) {
        best = probeUp;
        lo = probeUp;
      } else {
        hi = probeUp;
      }
    }
  } else {
    hi = seed;
    const probeDown = Math.max(lo, Math.round((seed - bracket) * 100) / 100);
    if (probeDown < hi - step) {
      if (fitsFn(probeDown)) {
        best = probeDown;
        lo = probeDown;
      } else {
        hi = probeDown;
        if (!fitsFn(lo)) return Math.round(lo * 100) / 100;
      }
    } else if (!fitsFn(lo)) {
      return Math.round(lo * 100) / 100;
    }
  }

  let guard = 0;
  while ((hi - lo) > step && guard < 12) {
    guard++;
    const mid = (lo + hi) / 2;
    if (fitsFn(mid)) {
      best = mid;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return Math.round(best * 100) / 100;
}

function fitMushafToViewport(forceRecalc = false) {
  const sheet = document.getElementById('mushafSheet');
  const body = document.getElementById('readerBody');
  if (!sheet || !body || !readerPage || !readerAyahs.length) return null;

  if (!isMobileAutoFitActive()) {
    applyReaderFontSize();
    return null;
  }

  if (!_cachedViewportW || !_cachedViewportH) refreshViewportMetricsCache();
  const vw = _cachedViewportW;
  const vh = _cachedViewportH;
  if (vw <= 0 || vh <= 0) return null;

  const tajweedOn = Boolean(readerTajweedMode && !readerMaskMode);
  const mutOn = Boolean(document.getElementById('readerMutBar')?.childElementCount);
  const flags = [
    tajweedOn ? 'tj' : '',
    mutOn ? (readerMutExpanded ? 'mutX' : 'mut') : '',
    isDemoMode ? 'demo' : '',
    mushafFocusMode ? 'hudHidden' : 'hudShown'
  ].filter(Boolean).join(',');
  const cacheKey = makeMushafFitCacheKey(readerPage, vw, vh, flags);

  document.body?.classList?.remove('mushaf-manual-zoom');

  // FAST PATH (ZERO layout reads / ZERO forced reflows on cache hit!)
  if (!forceRecalc && mushafFitCache.has(cacheKey)) {
    const cached = mushafFitCache.get(cacheKey);
    sheet.style.setProperty('--reader-font', cached.fontRem.toFixed(2) + 'rem');
    sheet.style.setProperty('--reader-lh', String(cached.lineHeight));
    lastAutoFittedFontRem = cached.fontRem;
    return cached;
  }

  if (body.clientHeight <= 0) return null;

  const cs = typeof getComputedStyle === 'function' ? getComputedStyle(body) : null;
  const padTop = cs ? (parseFloat(cs.paddingTop) || 0) : 54;
  const padBottom = cs ? (parseFloat(cs.paddingBottom) || 0) : 120;
  let siblingsH = 0;
  for (let i = 0; i < body.children.length; i++) {
    const ch = body.children[i];
    if (ch === sheet) continue;
    const h = ch.offsetHeight;
    if (h > 0) {
      const chCs = typeof getComputedStyle === 'function' ? getComputedStyle(ch) : null;
      const mb = chCs ? (parseFloat(chCs.marginBottom) || 0) : 0;
      const mt = chCs ? (parseFloat(chCs.marginTop) || 0) : 0;
      siblingsH += h + mt + mb;
    }
  }

  const bodyRect = body.getBoundingClientRect();
  let safeBottomLimit = bodyRect.bottom - padBottom;
  if (!mushafFocusMode) {
    const locEl = document.getElementById('mushafFloatingLocation');
    const locRect = locEl ? locEl.getBoundingClientRect() : null;
    if (locRect && locRect.height > 0 && locRect.top > 100) {
      safeBottomLimit = Math.min(safeBottomLimit, locRect.top - 4);
    } else {
      const navEl = document.getElementById('mobileNav');
      const navRect = navEl ? navEl.getBoundingClientRect() : null;
      if (navRect && navRect.height > 0 && navRect.top > 100) {
        safeBottomLimit = Math.min(safeBottomLimit, navRect.top - 4);
      }
    }
  }
  const availableH = Math.max(160, Math.floor((safeBottomLimit - (bodyRect.top + padTop)) - siblingsH));

  const fitsAt = (rem) => {
    const lh = computeAutoFitLineHeight(rem);
    sheet.style.setProperty('--reader-font', rem.toFixed(2) + 'rem');
    sheet.style.setProperty('--reader-lh', String(lh));
    const sheetH = Math.max(sheet.scrollHeight, sheet.offsetHeight);
    if (sheetH > availableH) return false;
    const lastEl = sheet.lastElementChild;
    if (lastEl && lastEl.getBoundingClientRect().bottom > safeBottomLimit) return false;
    return true;
  };

  const seedRem = estimateMushafFitRem(readerAyahs, vw, availableH);
  const bestRem = seededBinarySearchFitSize(
    MUSHAF_FIT_BOUNDS.minRem,
    MUSHAF_FIT_BOUNDS.maxRem,
    0.04,
    seedRem,
    fitsAt
  );
  let bestLh = computeAutoFitLineHeight(bestRem);
  sheet.style.setProperty('--reader-font', bestRem.toFixed(2) + 'rem');
  sheet.style.setProperty('--reader-lh', String(bestLh));

  if (bestRem <= MUSHAF_FIT_BOUNDS.minRem && Math.max(sheet.scrollHeight, sheet.offsetHeight) > availableH) {
    bestLh = 1.62;
    sheet.style.setProperty('--reader-lh', String(bestLh));
  }

  lastAutoFittedFontRem = bestRem;
  if (mushafFitCache.size >= MUSHAF_FIT_CACHE_MAX) {
    const firstKey = mushafFitCache.keys().next().value;
    mushafFitCache.delete(firstKey);
  }
  const result = { fontRem: bestRem, lineHeight: bestLh };
  mushafFitCache.set(cacheKey, result);
  return result;
}

function resetMushafAutoFit() {
  state.settings.readerAutoFit = true;
  saveState();
  mushafFitCache.clear();
  document.body?.classList?.remove('mushaf-manual-zoom');
  fitMushafToViewport(true);
  syncReaderToolsSheetUI();
  syncMobileFloatingHud();
  haptic(8);
  showToast('تمت ملاءمة الصفحة للشاشة ✓');
}

function adjustReaderFont(delta) {
  const wasAutoFit = !isDesktopDrawerMode() && state.settings.readerAutoFit !== false;
  const baseCur = wasAutoFit ? lastAutoFittedFontRem : (Number(state.settings.readerFontSize) || 1.56);
  const next = Math.max(1.05, Math.min(2.25, Math.round((baseCur + delta * 0.14) * 100) / 100));
  state.settings.readerFontSize = next;
  if (!isDesktopDrawerMode()) {
    state.settings.readerAutoFit = false;
  }
  saveState();
  applyReaderFontSize();
  syncReaderToolsSheetUI();
  syncMobileFloatingHud();
  haptic(8);
}

function toggleMobileReaderTray(mode) {
  if (isDesktopDrawerMode()) return;
  const target = mode === 'audio' ? 'audio' : (wirdSession.active ? 'wird' : 'grade');
  if (readerMobileTray === target) {
    closeMobileReaderTray();
    return;
  }
  if (readerToolsOpen) closeReaderToolsSheet();
  if (readerSelectedKey) closeAyahEditor();
  if (readerActiveTjRule) closeTajweedExplain();
  readerMobileTray = target;
  if (target === 'audio') {
    audioState.barOpen = true;
    if (readerAyahs.length) syncAudioRangeSelectors(true);
  } else {
    audioState.barOpen = false;
  }
  syncMobileFloatingHud();
  syncAudioBarUI();
  syncWirdSessionBar();
  haptic(8);
}

function closeMobileReaderTray() {
  if (!readerMobileTray && !audioState.barOpen) return;
  readerMobileTray = null;
  if (!isDesktopDrawerMode()) audioState.barOpen = false;
  syncMobileFloatingHud();
  syncAudioBarUI();
}

function onMobileLocationPillClick() {
  if (wirdSession.active) {
    toggleMobileReaderTray('wird');
  } else {
    openMushafDrawer();
  }
}

function openReaderToolsSheet() {
  if (readerToolsOpen) return;
  if (readerMobileTray) closeMobileReaderTray();
  if (readerSelectedKey) closeAyahEditor();
  if (readerActiveTjRule) closeTajweedExplain();
  readerToolsOpener = document.activeElement;
  readerToolsOpen = true;
  const sheet = document.getElementById('readerToolsSheet');
  if (sheet) {
    sheet.classList.add('sheet-open');
    sheet.removeAttribute('aria-hidden');
  }
  syncReaderSheetBackdrop();
  syncReaderToolsSheetUI();
  const btn = document.getElementById('mobileToolsBtn');
  if (btn) btn.setAttribute('aria-expanded', 'true');
  if (typeof syncLayerInertState === 'function') syncLayerInertState();
  document.getElementById('readerToolsCloseBtn')?.focus({ preventScroll: true });
}

function closeReaderToolsSheet() {
  if (!readerToolsOpen) return;
  readerToolsOpen = false;
  const sheet = document.getElementById('readerToolsSheet');
  if (sheet) {
    sheet.classList.remove('sheet-open');
    sheet.setAttribute('aria-hidden', 'true');
  }
  syncReaderSheetBackdrop();
  const btn = document.getElementById('mobileToolsBtn');
  if (btn) btn.setAttribute('aria-expanded', 'false');
  if (typeof syncLayerInertState === 'function') syncLayerInertState();
  const prev = readerToolsOpener;
  readerToolsOpener = null;
  if (prev && !prev.closest?.('[inert]')) prev.focus?.({ preventScroll: true });
}

function toggleReaderToolsSheet(force) {
  const next = typeof force === 'boolean' ? force : !readerToolsOpen;
  if (next) openReaderToolsSheet();
  else closeReaderToolsSheet();
}

function syncReaderToolsSheetUI() {
  const maskBtn = document.getElementById('toolsMaskBtn');
  if (maskBtn) {
    maskBtn.textContent = readerMaskMode ? 'إظهار الآيات' : 'إخفاء الآيات';
    maskBtn.classList.toggle('btn-primary', readerMaskMode);
    maskBtn.classList.toggle('btn-soft', !readerMaskMode);
  }
  const tjBtn = document.getElementById('toolsTajweedBtn');
  if (tjBtn) {
    tjBtn.classList.toggle('btn-tajweed-on', readerTajweedMode);
    tjBtn.textContent = readerTajweedLoading ? 'تجويد...' : 'تجويد';
  }
  const fitBtn = document.getElementById('toolsAutoFitBtn');
  if (fitBtn) {
    const isAuto = state.settings.readerAutoFit !== false;
    fitBtn.textContent = isAuto ? 'ملاءمة الشاشة ✓' : 'ملاءمة الشاشة';
    fitBtn.classList.toggle('btn-soft', isAuto);
    fitBtn.classList.toggle('btn-outline', !isAuto);
  }
  const isDark = (state.settings.theme || 'light') === 'dark';
  const themeBtn = document.getElementById('toolsThemeBtn');
  if (themeBtn) themeBtn.textContent = isDark ? 'المظهر الفاتح' : 'المظهر الداكن';
  const paperBtn = document.getElementById('toolsPaperBtn');
  if (paperBtn) {
    const useCream = isDark && state.settings.readerPaper === 'cream';
    paperBtn.style.display = isDark ? 'inline-flex' : 'none';
    paperBtn.textContent = useCream ? 'ورق داكن' : 'ورق مصحف';
  }
}

function syncMobileFloatingHud() {
  const isMushaf = getActiveTabName() === 'mushaf';
  document.body?.classList?.toggle('tab-mushaf-active', isMushaf);
  document.body?.classList?.toggle('has-demo-banner', Boolean(isDemoMode));
  const isMobile = !isDesktopDrawerMode();
  const trayActive = Boolean(isMobile && isMushaf && !listenerSession.active && readerMobileTray);
  document.body?.classList?.toggle('mobile-tray-expanded', trayActive);

  const foot = document.getElementById('readerFoot');
  if (foot) {
    foot.classList.toggle('mobile-tray-open', trayActive);
    if (trayActive) foot.dataset.mobileTray = readerMobileTray;
    else delete foot.dataset.mobileTray;
  }
  const trayTitle = document.getElementById('readerTrayTitle');
  if (trayTitle && readerMobileTray) {
    trayTitle.textContent = readerMobileTray === 'audio'
      ? 'التلاوة والاستماع'
      : (wirdSession.active ? 'جلسة الورد المتصلة' : 'تقييم الصفحة والتقليب');
  }

  if (readerPage) {
    const surahs = getSurahsForPage(readerPage);
    const sName = surahs.length ? surahs[0].name : `ص ${readerPage}`;
    const juzNum = (readerAyahs[0]?.juz) || getJuzForPage(readerPage);
    const runSurah = document.getElementById('mushafRunSurah');
    const runJuz = document.getElementById('mushafRunJuz');
    const runPage = document.getElementById('mushafRunPage');
    if (runSurah) runSurah.textContent = surahs.length ? `سورة ${sName}` : `صفحة ${toArabicIndic(readerPage)}`;
    if (runJuz) runJuz.textContent = `الجزء ${toArabicIndic(juzNum)}`;
    if (runPage) runPage.textContent = toArabicIndic(readerPage);
    const hqLabel = formatHizbQuarter(readerAyahs[0]?.hizbQuarter);
    const locEl = document.getElementById('mobileLocText');
    if (locEl) {
      if (wirdSession.active && wirdSession.total) {
        const curNum = Math.min(wirdSession.total, wirdSession.index + 1);
        locEl.textContent = `الورد ${curNum}/${wirdSession.total} · ${sName} · ص ${readerPage}`;
      } else {
        locEl.textContent = `${sName} · ص ${readerPage}${hqLabel ? ` · ${hqLabel}` : ''}`;
      }
    }
    const pd = getPage(readerPage);
    const dot = document.getElementById('mobileStatusDot');
    if (dot) {
      dot.className = `mhud-status-dot ${pd.status && pd.status !== 'none' ? 'st-' + pd.status : ''}`;
    }
    const gradeBtn = document.getElementById('mobileGradeTrayBtn');
    const gradeLbl = document.getElementById('mobileGradeTrayLabel');
    if (gradeBtn && gradeLbl) {
      const isWird = Boolean(wirdSession.active && wirdSession.total);
      gradeBtn.classList.toggle('is-wird', isWird);
      gradeBtn.classList.toggle('is-active', !isWird && readerMobileTray === 'grade');
      gradeBtn.setAttribute('aria-expanded', (readerMobileTray === 'grade' || readerMobileTray === 'wird') ? 'true' : 'false');
      if (isWird) {
        const curNum = Math.min(wirdSession.total, wirdSession.index + 1);
        gradeLbl.textContent = `ورد ${curNum}/${wirdSession.total}`;
      } else {
        gradeLbl.textContent = 'تقييم';
      }
    }
    const prevBtn = document.getElementById('mobilePrevPageBtn');
    const nextBtn = document.getElementById('mobileNextPageBtn');
    if (prevBtn && nextBtn) {
      if (wirdSession.active && wirdSession.queue.length) {
        prevBtn.disabled = wirdSession.index <= 0;
        nextBtn.disabled = false;
      } else {
        prevBtn.disabled = readerPage <= 1;
        nextBtn.disabled = readerPage >= 604;
      }
    }
  }

  const audioBtn = document.getElementById('mobileAudioTrayBtn');
  if (audioBtn) {
    audioBtn.classList.toggle('is-active', (isMobile && readerMobileTray === 'audio') || audioState.playing);
    audioBtn.setAttribute('aria-expanded', (isMobile && readerMobileTray === 'audio') ? 'true' : 'false');
  }
  const toolsDot = document.getElementById('mobileToolsActiveDot');
  if (toolsDot) {
    toolsDot.classList.toggle('is-on', Boolean(readerMaskMode || readerTajweedMode || state.settings.radarLayerEnabled || state.settings.readerAutoFit === false));
  }
  const zenBtn = document.getElementById('mobileZenBtn');
  if (zenBtn) zenBtn.setAttribute('aria-pressed', mushafFocusMode ? 'true' : 'false');
  syncReaderToolsSheetUI();
  syncRadarUI();
}

function normalizeQuranSearch(str, keepDaggerAsAlif = true) {
  const core = getRadarCore();
  if (core && typeof core.normalizeSearchText === 'function') {
    return core.normalizeSearchText(str, keepDaggerAsAlif);
  }
  let s = String(str || '');
  if (keepDaggerAsAlif) s = s.replace(/\u0670/g, 'ا');
  return s
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ئ(?=ي)/g, '')
    .replace(/ئ/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ء/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

let offlineAyahSearchIndex = null;
let offlineAyahByKeyMap = null;

function buildOfflineAyahSearchIndex(pagesMap) {
  const index = [];
  const byKey = new Map();
  if (!pagesMap || typeof pagesMap !== 'object') return { index, byKey };
  for (let p = 1; p <= 604; p++) {
    const tuples = pagesMap[String(p)];
    if (!Array.isArray(tuples)) continue;
    for (let i = 0; i < tuples.length; i++) {
      const t = tuples[i];
      const surah = Number(t[0]);
      const ayah = Number(t[1]);
      const text = stripLeadingBasmala(String(t[2] || '').trim(), surah, ayah);
      const surahName = getSurahName(surah);
      const key = `${surah}:${ayah}`;
      const rec = {
        key,
        surah,
        ayah,
        page: p,
        surahName,
        text,
        normText: normalizeQuranSearch(text, true),
        normAlt: normalizeQuranSearch(text, false),
        normSurah: normalizeQuranSearch(surahName, true)
      };
      index.push(rec);
      byKey.set(key, rec);
    }
  }
  return { index, byKey };
}

function getOfflineAyahSearchIndex(pagesMap = null) {
  if (pagesMap) return buildOfflineAyahSearchIndex(pagesMap);
  if (!offlineAyahSearchIndex && bundledMushafPages) {
    const built = buildOfflineAyahSearchIndex(bundledMushafPages);
    offlineAyahSearchIndex = built.index;
    offlineAyahByKeyMap = built.byKey;
  }
  return { index: offlineAyahSearchIndex || [], byKey: offlineAyahByKeyMap || new Map() };
}

function searchOfflineAyahs(query, excludeKey = '', limit = 6, pagesMap = null) {
  const raw = String(query || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
  const normQ = normalizeQuranSearch(raw, true);
  if (normQ.length < 2) return [];
  const { index } = getOfflineAyahSearchIndex(pagesMap);
  if (!index.length) return [];
  const tokens = normQ.split(' ').filter(Boolean);
  const exactMatches = [];
  const tokenMatches = [];
  for (let i = 0; i < index.length; i++) {
    const rec = index[i];
    if (rec.key === excludeKey) continue;
    if (rec.normText.includes(normQ) || rec.normAlt.includes(normQ)) {
      exactMatches.push(rec);
      if (exactMatches.length >= limit) break;
    } else if (tokens.length > 1 && tokens.every(tok => rec.normText.includes(tok) || rec.normAlt.includes(tok) || rec.normSurah.includes(tok))) {
      if (tokenMatches.length < limit) tokenMatches.push(rec);
    } else if (tokens.length === 1 && rec.normSurah.includes(normQ)) {
      if (tokenMatches.length < limit) tokenMatches.push(rec);
    }
  }
  return exactMatches.concat(tokenMatches).slice(0, limit);
}

function findOfflineAyahByKey(key, pagesMap = null) {
  if (!key) return null;
  const { byKey } = getOfflineAyahSearchIndex(pagesMap);
  return byKey.get(String(key)) || null;
}

function formatMutAyahLabel(page, ayahKey) {
  if (ayahKey && /^\d+:\d+$/.test(ayahKey)) {
    const [s, a] = ayahKey.split(':').map(Number);
    return `سورة ${getSurahName(s)} · آية ${a} (ص ${page})`;
  }
  return pageLabel(page);
}

function upsertAyahMutashabihPair(list, ayah1, ayah2, note = '') {
  if (!Array.isArray(list) || !ayah1 || !ayah2 || ayah1.key === ayah2.key) return { added: false, updated: false, item: null };
  const p1 = Number(ayah1.page), p2 = Number(ayah2.page);
  const first = (p1 < p2 || (p1 === p2 && ayah1.key < ayah2.key)) ? ayah1 : ayah2;
  const second = first === ayah1 ? ayah2 : ayah1;
  const existing = list.find(m =>
    (m.ayah1Key === first.key && m.ayah2Key === second.key) ||
    (m.ayah1Key === second.key && m.ayah2Key === first.key)
  );
  const cleanNote = String(note || '').trim();
  if (existing) {
    if (cleanNote && !existing.note) existing.note = cleanNote;
    else if (cleanNote) existing.note = cleanNote;
    return { added: false, updated: true, item: existing };
  }
  const item = {
    id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    p1: Number(first.page),
    p2: Number(second.page),
    ayah1Key: first.key,
    ayah2Key: second.key,
    note: cleanNote || `${first.surahName} (${first.ayah}) ⇄ ${second.surahName} (${second.ayah})`,
    createdAt: todayStr()
  };
  list.unshift(item);
  return { added: true, updated: false, item };
}

function renderReaderMutBar() {
  const bar = document.getElementById('readerMutBar');
  if (!bar || !readerPage) return;
  const linked = state.mutashabihat.filter(m => m.p1 === readerPage || m.p2 === readerPage);
  if (!linked.length) {
    bar.innerHTML = '';
    return;
  }
  const itemsHtml = readerMutExpanded ? `
    <div class="reader-mut-panel">
      ${linked.map(m => {
        const isFirst = m.p1 === readerPage;
        const other = isFirst ? m.p2 : m.p1;
        const otherKey = isFirst ? (m.ayah2Key || '') : (m.ayah1Key || '');
        const otherLbl = formatMutAyahLabel(other, otherKey);
        return `
          <div class="reader-mut-item">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <b style="font-size:0.82rem;color:var(--primary);">مع ${escapeHtml(otherLbl)}</b>
              <div class="actions-row">
                <button type="button" class="btn btn-soft btn-sm" onclick="loadMutComparePage(${other}, 'cmp-${m.id}', '${escapeAttr(otherKey)}')">عرض نص ${otherKey ? 'الآية' : `ص ${other}`}</button>
                <button type="button" class="btn btn-outline btn-sm" onclick="openPageReader(${other}${otherKey ? `, '${escapeAttr(otherKey)}'` : ''})">الانتقال ↗</button>
              </div>
            </div>
            ${m.note ? `<div style="font-size:0.78rem;color:var(--muted);margin-top:4px;">${escapeHtml(m.note)}</div>` : ''}
            <div id="cmp-${m.id}"></div>
          </div>
        `;
      }).join('')}
    </div>
  ` : '';

  bar.innerHTML = `
    <div class="reader-mut-bar">
      <div class="reader-mut-head">
        <span>⇄ هذه الصفحة مرتبطة بـ ${linked.length} متشابه في دليلك</span>
        <button type="button" class="btn btn-gold btn-sm" onclick="toggleReaderMutPanel()">${readerMutExpanded ? 'إخفاء المقارنة' : 'مقارنة فورية'}</button>
      </div>
      ${itemsHtml}
    </div>
  `;
}

function toggleReaderMutPanel() {
  readerMutExpanded = !readerMutExpanded;
  renderReaderMutBar();
  fitMushafToViewport(true);
}

async function loadMutComparePage(pageNum, targetId, highlightKey = '') {
  const host = document.getElementById(targetId);
  if (!host) return;
  if (host.dataset.loaded === '1') {
    host.innerHTML = '';
    host.dataset.loaded = '0';
    return;
  }
  host.innerHTML = `<div class="help-text" style="margin-top:6px;">جاري تحميل نص صفحة ${pageNum}...</div>`;
  try {
    const ayahs = await fetchQuranPage(pageNum);
    const list = highlightKey ? ayahs.filter(a => a.key === highlightKey) : ayahs;
    const finalAyahs = list.length ? list : ayahs;
    const textHtml = finalAyahs.map(a => `${escapeHtml(a.text)} <span class="ayah-end">﴿${toArabicIndic(a.ayah)}﴾</span>`).join(' ');
    host.innerHTML = `<div class="compare-sheet">${textHtml}</div>`;
    host.dataset.loaded = '1';
  } catch {
    host.innerHTML = `<div class="help-text" style="color:var(--weak);margin-top:6px;">تعذر جلب صفحة ${pageNum} (تحتاج اتصالاً بالإنترنت في المرة الأولى).</div>`;
  }
}

let _slideAnimParity = false;

async function openPageReader(pageNum, highlightAyahKey = null, slideDir = 0) {
  if (audioState && audioState.playing) stopAudioPlayback();
  if (listenerSession && listenerSession.active) resetListenerSessionState();

  const prevTab = getActiveTabName();
  readerPage = Math.max(1, Math.min(604, Number(pageNum)));
  const currentReqPage = readerPage;

  if (prevTab !== 'mushaf') {
    readerReturnOrigin = buildReaderReturnOrigin(prevTab);
    if (document.getElementById('unitModal')?.classList.contains('open')) closeUnitModal();
    if (document.getElementById('fullMapModal')?.classList.contains('open')) closeFullMapModal();
    switchTab('mushaf', false, true);
  } else {
    if (document.getElementById('unitModal')?.classList.contains('open')) closeUnitModal();
    if (document.getElementById('fullMapModal')?.classList.contains('open')) closeFullMapModal();
    if (!isDesktopDrawerMode() && mushafDrawerOpen) closeMushafDrawer();
  }

  if (!isDemoMode) saveLastReadPage(readerPage);
  readerSelectedKey = highlightAyahKey;
  readerActiveTjRule = null;
  readerMaskMode = false;
  readerRevealStage = Object.create(null);
  readerMutExpanded = false;
  readerTajweedMap = null;

  const ayahBox = document.getElementById('ayahEditorContainer');
  const tjBox = document.getElementById('tajweedExplainContainer');
  if (ayahBox && ayahBox.classList.contains('sheet-open')) { ayahBox.innerHTML = ''; ayahBox.classList.remove('sheet-open'); }
  if (tjBox && tjBox.classList.contains('sheet-open')) { tjBox.innerHTML = ''; tjBox.classList.remove('sheet-open'); }
  document.getElementById('readerSheetBackdrop')?.classList.remove('open');

  syncReaderPaperUI();
  syncReaderReturnBar();
  syncTajweedUI();
  if (audioState.barOpen) syncAudioBarUI();
  renderReaderMutBar();
  if (isMushafDrawerVisible()) {
    if (dirtyTabs.drawerDataDirty || !document.getElementById('mushafGrid')?.children?.length) renderMushaf();
    else updateDrawerCurrentRowHighlight(readerPage);
  } else {
    dirtyTabs.drawerCurrentOnly = true;
  }
  syncWakeLock();

  const sheet = document.getElementById('mushafSheet');
  if (!isMobileAutoFitActive()) {
    const readerBody = document.getElementById('readerBody');
    if (readerBody) readerBody.scrollTop = 0;
  }
  sheet.classList.remove('slide-next', 'slide-prev', 'slide-next-a', 'slide-next-b', 'slide-prev-a', 'slide-prev-b');

  // Synchronous memory fast-path: skip loading placeholder flash & async microtask hop!
  let ayahs = getSyncQuranPage(currentReqPage);
  if (!ayahs) {
    readerAyahs = [];
    syncReaderHeader();
    sheet.innerHTML = `<div class="empty-state" style="font-family:'Cairo',sans-serif;font-size:0.92rem;">جاري تحميل نص صفحة ${readerPage} من المصحف...</div>`;
    try {
      ayahs = await fetchQuranPage(currentReqPage);
      if (readerPage !== currentReqPage) return;
    } catch (err) {
      if (readerPage !== currentReqPage) return;
      sheet.innerHTML = `
        <div class="empty-state" style="font-family:'Cairo',sans-serif;font-size:0.88rem;">
          <div>تعذر تحميل نص الصفحة (تأكد من الاتصال بالإنترنت في المرة الأولى لفتح الصفحة).</div>
          <button type="button" class="btn btn-primary btn-sm" style="margin-top:10px;" onclick="openPageReader(${readerPage})">إعادة المحاولة</button>
        </div>
      `;
      return;
    }
  }

  readerAyahs = ayahs;
  syncReaderHeader();
  if (audioState.barOpen) syncAudioRangeSelectors(false);
  if (readerTajweedMode) {
    loadTajweedForCurrentPage(true);
  }
  renderReaderSheet();
  if (slideDir) {
    _slideAnimParity = !_slideAnimParity;
    const cls = slideDir > 0
      ? (_slideAnimParity ? 'slide-next-a' : 'slide-next-b')
      : (_slideAnimParity ? 'slide-prev-a' : 'slide-prev-b');
    sheet.classList.add(cls);
  }
  if (highlightAyahKey) selectReaderAyah(highlightAyahKey);

  // Lightweight pre-hydration of adjacent pages in memory (no DOM/reflow)
  if (currentReqPage < 604) {
    if (!getSyncQuranPage(currentReqPage + 1)) fetchQuranPage(currentReqPage + 1).catch(() => {});
    if (readerTajweedMode) fetchTajweedPage(currentReqPage + 1).catch(() => {});
  }
  if (currentReqPage > 1) {
    getSyncQuranPage(currentReqPage - 1);
  }
}

function closePageReader() {
  if (listenerSession.active) {
    cancelListenerMode();
    return;
  }
  if (mushafFocusMode) toggleFocusMode(false);
  if (readerReturnOrigin) {
    returnFromMushafReader();
    return;
  }
  stopAudioPlayback();
  closeAyahEditor();
  closeTajweedExplain();
  syncWakeLock();
}

function navigateReaderPage(delta) {
  if (!readerPage) return;
  const next = readerPage + delta;
  if (next < 1 || next > 604) return;
  haptic(8);
  openPageReader(next, null, delta);
}

function formatHizbQuarter(hq) {
  const n = Number(hq);
  if (!Number.isInteger(n) || n < 1 || n > 240) return '';
  const hizb = Math.floor((n - 1) / 4) + 1;
  const q = (n - 1) % 4;
  if (q === 0) return `الحزب ${hizb}`;
  if (q === 1) return `ربع ح ${hizb}`;
  if (q === 2) return `نصف ح ${hizb}`;
  return `¾ ح ${hizb}`;
}

function syncReaderHeader() {
  if (!readerPage) return;
  const surahs = getSurahsForPage(readerPage);
  const surahText = surahs.length ? ('سورة ' + surahs[0].name + (surahs.length > 1 ? ` +${surahs.length - 1}` : '')) : `صفحة ${readerPage}`;
  const pd = getPage(readerPage);
  const juzNum = (readerAyahs[0]?.juz) || getJuzForPage(readerPage);
  const hqLabel = formatHizbQuarter(readerAyahs[0]?.hizbQuarter);
  const titleEl = document.getElementById('readerTitle');
  if (titleEl) titleEl.textContent = `${surahText} · ص ${readerPage} · ج ${juzNum}${hqLabel ? ` · ${hqLabel}` : ''}`;
  const subEl = document.getElementById('readerSub');
  if (subEl) {
    subEl.textContent = statusArabic(pd.status);
    subEl.className = `mushaf-status-chip ${pd.status && pd.status !== 'none' ? 'st-' + pd.status : ''}`;
  }

  const maskBtn = document.getElementById('btnMaskToggle');
  if (maskBtn) {
    maskBtn.textContent = readerMaskMode ? 'إظهار الآيات' : 'إخفاء الآيات';
    maskBtn.classList.toggle('btn-primary', readerMaskMode);
    maskBtn.classList.toggle('btn-soft', !readerMaskMode);
  }

  const hintBox = document.getElementById('hint-reader');
  const hintTxt = document.getElementById('readerHintText');
  if (readerMaskMode) {
    if (hintBox) hintBox.style.display = 'flex';
    if (hintTxt) hintTxt.innerHTML = 'اضغط على أي آية لكشف <b>أول كلمتين</b>، ثم مرة ثانية لكشفها <b>كاملة</b>.';
  } else {
    if (hintTxt) hintTxt.innerHTML = 'اضغط على <b>أي آية</b> لتعليمها وقراءة تفسيرها، أو اضغط <b>«إخفاء الآيات»</b> بالأسفل لاختبار حفظك.';
    syncHintVisibility('reader');
  }

  document.getElementById('readerStatusBtns').innerHTML = buildRatingButtonsHtml('setReaderPageStatus', '', pd.status);
  const pb = document.getElementById('readerPrevBottom');
  const nb = document.getElementById('readerNextBottom');
  const pageLbl = document.getElementById('readerBottomPageLabel');
  if (pageLbl) pageLbl.textContent = `ص ${readerPage}`;
  if (pb) pb.disabled = readerPage <= 1;
  if (nb) nb.disabled = readerPage >= 604;
  syncWirdSessionBar();
  syncMobileFloatingHud();
}

let wirdSession = { active: false, queue: [], index: 0, completedPages: [], completedCount: 0, total: 0 };

function syncWirdSessionBar() {
  const bar = document.getElementById('wirdSessionBar');
  const promptEl = document.getElementById('wirdGradePrompt');
  const navRow = document.getElementById('readerBottomNav');
  const pb = document.getElementById('readerPrevBottom');
  const nb = document.getElementById('readerNextBottom');
  const pageLbl = document.getElementById('readerBottomPageLabel');

  if (!bar) return;
  if (!wirdSession.active || !wirdSession.total) {
    bar.style.display = 'none';
    if (promptEl) promptEl.style.display = 'none';
    if (navRow) navRow.classList.remove('is-wird-mode');
    if (pb) {
      pb.innerHTML = '→ <span class="nav-word">السابقة</span>';
      pb.setAttribute('aria-label', 'الصفحة السابقة');
      pb.disabled = !readerPage || readerPage <= 1;
    }
    if (nb) {
      nb.innerHTML = '<span class="nav-word">التالية</span> ←';
      nb.setAttribute('aria-label', 'الصفحة التالية');
      nb.disabled = !readerPage || readerPage >= 604;
      nb.classList.remove('btn-primary');
      nb.classList.add('btn-outline');
    }
    if (pageLbl && readerPage) pageLbl.textContent = `ص ${readerPage}`;
    return;
  }

  // If the user landed directly on another page inside the Wird queue, sync index cleanly
  const idxInQueue = wirdSession.queue.indexOf(readerPage);
  if (idxInQueue !== -1 && idxInQueue !== wirdSession.index) {
    wirdSession.index = idxInQueue;
  }

  const expectedPage = wirdSession.queue[wirdSession.index];
  const isOnQueuePage = readerPage === expectedPage;
  const doneSet = new Set(wirdSession.completedPages || []);
  const curNum = Math.min(wirdSession.total, wirdSession.index + 1);
  const pct = Math.min(100, Math.round((doneSet.size / Math.max(1, wirdSession.total)) * 100));

  const lbl = document.getElementById('wirdSessionLabel');
  const fill = document.getElementById('wirdSessionFill');
  if (lbl) lbl.textContent = `جلسة الورد: ${curNum} من ${wirdSession.total}`;
  if (fill) fill.style.width = `${pct}%`;

  // Render horizontal clickable page chips
  const chipsEl = document.getElementById('wirdChipsStrip');
  if (chipsEl) {
    chipsEl.innerHTML = wirdSession.queue.map((p, i) => {
      const isAct = i === wirdSession.index && isOnQueuePage;
      const isDone = doneSet.has(p);
      return `<button type="button" class="wird-chip ${isAct ? 'is-active' : (isDone ? 'is-done' : '')}" aria-current="${isAct ? 'true' : 'false'}" onclick="jumpToWirdIndex(${i})">${p}${isDone ? ' ✓' : ''}</button>`;
    }).join('');
    requestAnimationFrame(() => {
      const actChip = chipsEl.querySelector('.wird-chip.is-active');
      if (actChip && typeof actChip.scrollIntoView === 'function') {
        actChip.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      }
    });
  }

  // Off-queue drift pill (when user swipes to peek at an adjacent Mushaf page)
  const driftEl = document.getElementById('wirdDriftBanner');
  if (driftEl) {
    if (!isOnQueuePage && isPageNumber(expectedPage)) {
      driftEl.style.display = 'block';
      driftEl.innerHTML = `<button type="button" class="wird-drift-btn" id="wirdReturnToQueueBtn" onclick="returnToCurrentWirdPage()">العودة إلى صفحة الورد (ص ${expectedPage})</button>`;
    } else {
      driftEl.style.display = 'none';
      driftEl.innerHTML = '';
    }
  }

  // Micro-label above grading buttons
  if (promptEl) {
    if (isOnQueuePage) {
      const nextUncompIdx = findNextUncompletedWirdIndex(wirdSession, wirdSession.index);
      promptEl.textContent = nextUncompIdx !== -1
        ? `قيّم للانتقال التلقائي إلى ص ${wirdSession.queue[nextUncompIdx]}:`
        : 'قيّم لإتمام جلسة الورد:';
      promptEl.style.display = 'block';
    } else {
      promptEl.style.display = 'none';
    }
  }

  // Switch bottom navigation row into Dedicated Wird Queue Mode
  if (navRow) navRow.classList.add('is-wird-mode');
  const prevP = wirdSession.index > 0 ? wirdSession.queue[wirdSession.index - 1] : null;
  const nextP = wirdSession.index + 1 < wirdSession.queue.length ? wirdSession.queue[wirdSession.index + 1] : null;
  if (pb) {
    pb.disabled = !prevP;
    pb.innerHTML = prevP ? `→ السابقة (ص ${prevP})` : '→ السابقة';
    pb.setAttribute('aria-label', prevP ? `الصفحة السابقة بالورد ص ${prevP}` : 'لا توجد صفحة سابقة بالورد');
  }
  if (pageLbl) {
    pageLbl.textContent = isOnQueuePage
      ? `ص ${expectedPage} (${curNum}/${wirdSession.total})`
      : `ص ${readerPage} (خارج الورد)`;
  }
  if (nb) {
    nb.disabled = false;
    if (nextP) {
      nb.innerHTML = `التالية بالورد (ص ${nextP}) ←`;
      nb.setAttribute('aria-label', `الصفحة التالية بالورد ص ${nextP}`);
      nb.classList.remove('btn-primary');
      nb.classList.add('btn-outline');
    } else {
      nb.innerHTML = 'إنهاء الورد ✓';
      nb.setAttribute('aria-label', 'إنهاء جلسة الورد');
      nb.classList.remove('btn-outline');
      nb.classList.add('btn-primary');
    }
  }

  bar.style.display = 'flex';
}

function startWirdSession(startPage = null) {
  const queue = buildReviewQueue();
  if (!queue.length && !isPageNumber(Number(startPage))) {
    return showToast('لا توجد صفحات مستحقة للورد الآن');
  }
  const target = state.settings.dailyTarget || 10;
  const doneToday = (state.dailyLog[todayStr()] || []).length;
  const remainingTarget = doneToday < target ? (target - doneToday) : target;
  const cap = Math.min(Math.max(queue.length, 1), Math.max(1, remainingTarget));
  wirdSession = createWirdSession(queue, cap, startPage);
  if (!wirdSession.active) return showToast('لا توجد صفحات مستحقة للورد الآن');
  haptic(10);
  if (!isDesktopDrawerMode()) readerMobileTray = 'wird';
  openPageReader(wirdSession.queue[wirdSession.index], null, 0);
  syncWirdSessionBar();
  syncMobileFloatingHud();
}

function jumpToWirdIndex(idx) {
  if (!wirdSession.active) return;
  const safe = Math.max(0, Math.min(wirdSession.queue.length - 1, Number(idx) || 0));
  const dir = safe === wirdSession.index ? 0 : (safe > wirdSession.index ? 1 : -1);
  wirdSession.index = safe;
  haptic(6);
  openPageReader(wirdSession.queue[safe], null, dir);
  syncWirdSessionBar();
}

function returnToCurrentWirdPage() {
  if (!wirdSession.active) return;
  const targetP = wirdSession.queue[wirdSession.index];
  if (!isPageNumber(targetP)) return;
  haptic(6);
  openPageReader(targetP, null, 0);
  syncWirdSessionBar();
}

function navigateWirdOrMushaf(delta) {
  if (wirdSession.active && wirdSession.queue.length) {
    const step = stepWirdQueueNav(wirdSession, delta);
    if (step.finished) {
      const doneN = (wirdSession.completedPages || []).length;
      endWirdSession(false);
      showToast(doneN > 0 ? `تم إنهاء جلسة الورد (${doneN} من ${wirdSession.total})` : 'تم إنهاء جلسة الورد');
      return;
    }
    if (step.moved && isPageNumber(step.page)) {
      haptic(8);
      openPageReader(step.page, null, delta);
      syncWirdSessionBar();
    }
    return;
  }
  navigateReaderPage(delta);
}

function skipWirdSessionPage() {
  navigateWirdOrMushaf(1);
}

function endWirdSession(showMsg = false) {
  wirdSession.active = false;
  if (readerMobileTray === 'wird') readerMobileTray = null;
  syncWirdSessionBar();
  syncMobileFloatingHud();
  renderGlobalStats();
  if (showMsg) showToast('تم إنهاء جلسة الورد');
}

function setReaderPageStatus(st) {
  if (wirdSession.active && wirdSession.queue.includes(readerPage)) {
    const gradedPage = readerPage;
    const prevIdx = wirdSession.queue.indexOf(gradedPage);
    wirdSession.index = prevIdx;
    const prevCompletedPages = [...(wirdSession.completedPages || [])];
    const prevCompletedCount = wirdSession.completedCount || 0;
    const snap = snapshotPage(gradedPage);
    const prevStatus = snap.data ? (snap.data.status || 'none') : 'none';

    // Always confirm today's review even when re-tapping an already-active status (never toggle to 'none')
    setPageData(gradedPage, {
      status: st,
      lastReviewed: todayStr(),
      prevStatus: prevStatus !== st ? prevStatus : (snap.data?.prevStatus || 'none'),
      prevLastReviewed: prevStatus !== st ? (snap.data?.lastReviewed || '') : (snap.data?.prevLastReviewed || '')
    }, true);
    haptic(10);

    if (!Array.isArray(wirdSession.completedPages)) wirdSession.completedPages = [];
    if (!wirdSession.completedPages.includes(gradedPage)) {
      wirdSession.completedPages.push(gradedPage);
    }
    wirdSession.completedCount = wirdSession.completedPages.length;

    const nextIdx = findNextUncompletedWirdIndex(wirdSession, prevIdx);
    renderGlobalStats();

    const undoFn = () => {
      restorePageSnapshot(snap);
      wirdSession.active = true;
      wirdSession.index = prevIdx;
      wirdSession.completedPages = prevCompletedPages;
      wirdSession.completedCount = prevCompletedCount;
      openPageReader(gradedPage, null, -1);
      syncWirdSessionBar();
      renderGlobalStats();
      showToast(`تم التراجع عن تقييم ص ${gradedPage}`);
    };

    if (nextIdx === -1) {
      const doneTotal = wirdSession.completedCount;
      wirdSession.active = false;
      if (readerMobileTray === 'wird') readerMobileTray = null;
      const pWord = doneTotal === 1 ? 'صفحة واحدة' : doneTotal === 2 ? 'صفحتان' : doneTotal <= 10 ? `${doneTotal} صفحات` : `${doneTotal} صفحة`;
      syncWirdSessionBar();
      syncReaderHeader();
      showToast(`ما شاء الله! أتممت جلسة وردك اليوم (${pWord})`, undoFn, 5000);
    } else {
      wirdSession.index = nextIdx;
      const nextP = wirdSession.queue[nextIdx];
      openPageReader(nextP, null, 1);
      showToast(`ص ${gradedPage}: ${statusArabic(st)} ← التالي ص ${nextP}`, undoFn, 4500);
    }
    return;
  }

  const res = applyPageStatusToggle(readerPage, st, true);
  if (!res.changed) return;
  haptic(res.reverted ? 15 : 10);
  syncReaderHeader();
  renderGlobalStats();
  if (res.reverted) {
    showToast(`ص ${readerPage}: تراجع إلى «${statusArabic(res.to)}»`);
  } else {
    showToast(`ص ${readerPage}: ${statusArabic(res.to)} (اضغط مرة ثانية للتراجع)`);
  }
}

const TAJWEED_FILTER_GROUPS = ['ghunnah', 'ikhafa', 'qalqalah', 'madd'];

function parseTajweedFilters(filterVal) {
  const raw = String(filterVal ?? 'all').trim();
  if (!raw || raw === 'none') return new Set();
  const tokens = raw.split(/[\s,]+/).filter(Boolean);
  if (tokens.includes('all')) return new Set(['all']);
  const valid = tokens.filter(t => TAJWEED_FILTER_GROUPS.includes(t));
  return new Set(valid);
}

function toggleTajweedFilterValue(currentVal, clickedGroup) {
  if (clickedGroup === 'all') return 'all';
  if (!TAJWEED_FILTER_GROUPS.includes(clickedGroup)) return currentVal || 'all';
  const active = parseTajweedFilters(currentVal);
  if (active.has('all')) {
    return clickedGroup;
  }
  if (active.has(clickedGroup)) {
    active.delete(clickedGroup);
  } else {
    active.add(clickedGroup);
  }
  if (active.size === 0) return 'none';
  return TAJWEED_FILTER_GROUPS.filter(g => active.has(g)).join(' ');
}

function syncTajweedUI() {
  const btn = document.getElementById('btnTajweedToggle');
  const bar = document.getElementById('tajweedBar');
  const note = document.getElementById('tajweedStatusNote');
  const sheet = document.getElementById('mushafSheet');
  const filterStr = state.settings.tajweedFilter || 'all';
  const activeSet = parseTajweedFilters(filterStr);

  if (btn) {
    btn.classList.toggle('btn-tajweed-on', readerTajweedMode);
    btn.textContent = readerTajweedLoading ? 'تجويد...' : 'تجويد';
  }
  if (bar) bar.style.display = (readerTajweedMode && !readerMaskMode) ? 'block' : 'none';
  if (note) {
    if (readerTajweedLoading) {
      note.textContent = 'جاري التحميل...';
    } else if (activeSet.size === 0) {
      note.textContent = 'اختر حكماً أو «الكل»';
    } else if (readerTajweedMap) {
      note.textContent = activeSet.has('all') ? 'الكل ✓' : `${activeSet.size} محدد ✓`;
    } else {
      note.textContent = '';
    }
  }
  document.querySelectorAll('#tajweedFilterPills .tajweed-pill').forEach(p => {
    const key = p.dataset.tjf;
    const isOn = key === 'all' ? activeSet.has('all') : (!activeSet.has('all') && activeSet.has(key));
    p.classList.toggle('active', isOn);
    p.setAttribute('aria-pressed', isOn ? 'true' : 'false');
  });
  if (sheet) {
    sheet.dataset.tajweedFilter = activeSet.size ? [...activeSet].join(' ') : 'none';
    sheet.classList.toggle('tajweed-on', readerTajweedMode && Boolean(readerTajweedMap));
    sheet.classList.toggle('mask-active', readerMaskMode);
  }
}

async function loadTajweedForCurrentPage(silent = false) {
  if (!readerPage) return;
  const targetPage = readerPage;
  readerTajweedLoading = true;
  syncTajweedUI();
  try {
    const map = await fetchTajweedPage(targetPage);
    if (readerPage !== targetPage) return;
    readerTajweedMap = map;
    readerTajweedLoading = false;
    syncTajweedUI();
    renderReaderSheet();
    if (targetPage < 604) fetchTajweedPage(targetPage + 1).catch(() => {});
  } catch {
    if (readerPage !== targetPage) return;
    readerTajweedLoading = false;
    readerTajweedMap = null;
    readerTajweedMode = false;
    syncTajweedUI();
    if (!silent) showToast('تعذر تحميل أحكام التجويد (تأكد من الاتصال بالإنترنت في المرة الأولى)');
  }
}

function toggleTajweedMode() {
  if (readerMaskMode) {
    showToast('أوقف وضع الاختبار أولاً لعرض ألوان التجويد');
    return;
  }
  haptic(8);
  readerTajweedMode = !readerTajweedMode;
  readerActiveTjRule = null;
  document.getElementById('tajweedExplainContainer').innerHTML = '';
  if (readerTajweedMode) {
    if (readerTajweedMap) {
      syncTajweedUI();
      renderReaderSheet();
    } else {
      loadTajweedForCurrentPage(false);
    }
  } else {
    syncTajweedUI();
    renderReaderSheet();
  }
}

function setTajweedFilter(group) {
  state.settings.tajweedFilter = toggleTajweedFilterValue(state.settings.tajweedFilter, group);
  saveState();
  haptic(8);
  // Pure CSS switch — zero DOM rebuild!
  syncTajweedUI();
  closeTajweedExplain();
}

function doesRuleMatchFilter(ruleKey, filter) {
  const info = TAJWEED_RULES[ruleKey];
  if (!info) return false;
  const active = parseTajweedFilters(filter);
  if (active.has('all')) return true;
  return active.has(info.group);
}

function syncReaderSheetBackdrop() {
  const ayahOpen = document.getElementById('ayahEditorContainer')?.classList.contains('sheet-open');
  const tjOpen = document.getElementById('tajweedExplainContainer')?.classList.contains('sheet-open');
  const toolsOpen = document.getElementById('readerToolsSheet')?.classList.contains('sheet-open');
  document.getElementById('readerSheetBackdrop')?.classList.toggle('open', Boolean(ayahOpen || tjOpen || toolsOpen));
  if (typeof syncLayerInertState === 'function') syncLayerInertState();
}

function closeReaderSheets() {
  if (readerToolsOpen) closeReaderToolsSheet();
  if (readerActiveTjRule) closeTajweedExplain();
  if (readerSelectedKey) closeAyahEditor();
  syncReaderSheetBackdrop();
}

function closeTajweedExplain() {
  readerActiveTjRule = null;
  const box = document.getElementById('tajweedExplainContainer');
  if (box) {
    box.innerHTML = '';
    box.classList.remove('sheet-open');
  }
  syncReaderSheetBackdrop();
  syncAudioBarUI();
}

function renderTajweedExplain(ayahObj, ruleKey, sampleText) {
  const info = TAJWEED_RULES[ruleKey];
  const box = document.getElementById('tajweedExplainContainer');
  if (!info || !box || !ayahObj) return;
  if (readerToolsOpen) closeReaderToolsSheet();
  if (!isDesktopDrawerMode() && readerMobileTray) closeMobileReaderTray();
  readerActiveTjRule = { key: ayahObj.key, ruleKey };
  // Close bookmark editor so screen stays focused and clean
  readerSelectedKey = null;
  const ayahBox = document.getElementById('ayahEditorContainer');
  if (ayahBox) {
    ayahBox.innerHTML = '';
    ayahBox.classList.remove('sheet-open');
  }

  box.innerHTML = `
    <div class="tj-explain-card">
      <div class="tj-explain-head">
        <div class="tj-rule-title" style="color:var(${info.colorVar});">
          <span class="tj-dot" style="background:var(${info.colorVar});"></span>
          <span>${escapeHtml(info.name)}</span>
          ${sampleText ? `<span class="tj-sample" style="color:var(${info.colorVar});">${escapeHtml(sampleText)}</span>` : ''}
        </div>
        <button type="button" class="close-btn" onclick="closeTajweedExplain()" aria-label="إغلاق شرح التجويد">×</button>
      </div>
      <div style="font-size:0.84rem;color:var(--text);margin-bottom:10px;line-height:1.6;">${escapeHtml(info.desc)}</div>
      <div style="font-size:0.74rem;color:var(--muted);margin-bottom:8px;">سورة ${escapeHtml(ayahObj.surahName)} — آية ${ayahObj.ayah}</div>
      <div class="ayah-audio-row">
        <button type="button" class="btn btn-primary btn-sm" onclick="playSingleAyah(${ayahObj.surah}, ${ayahObj.ayah}, '${escapeAttr(ayahObj.key)}', true)">▶ سماع الآية</button>
        <select class="audio-select ayah-reciter-select" aria-label="اختيار القارئ" onchange="changeReciter(this.value)">${buildReciterOptionsHtml()}</select>
      </div>
      <div class="actions-row" style="margin-top:6px;">
        <button type="button" class="btn btn-soft btn-sm" onclick="closeTajweedExplain(); selectReaderAyah('${escapeAttr(ayahObj.key)}', 'tajweed', '${escapeAttr(TAJWEED_SUBTYPES[info.group] ? info.group : '')}');">تعليم الآية (ملاحظة تجويد)</button>
      </div>
    </div>
  `;
  box.classList.add('sheet-open');
  box.scrollTop = 0;
  syncReaderSheetBackdrop();
  syncAudioBarUI();
}

function toggleReaderMask() {
  readerMaskMode = !readerMaskMode;
  readerRevealStage = Object.create(null);
  if (readerMaskMode) closeTajweedExplain();
  haptic(8);
  syncReaderHeader();
  syncTajweedUI();
  renderReaderSheet();
}

// === LISTENER / PEER RECITATION MODE (وضع المُسمّع متعدد الصفحات) ===
function cycleListenerMark(currentMark) {
  if (!currentMark) return 'hesitation';
  if (currentMark === 'hesitation') return 'mistake';
  return '';
}

function recommendListenerRating(mistakes, hesitations) {
  const m = Math.max(0, Number(mistakes) || 0);
  const h = Math.max(0, Number(hesitations) || 0);
  const total = m + h;
  if (m === 0 && h === 0) return 'mastered';
  if (m <= 1 && total <= 2) return 'shaky';
  return 'weak';
}

function createListenerSessionState(startPage = null) {
  const p = isPageNumber(Number(startPage)) ? Number(startPage) : null;
  return {
    active: Boolean(p),
    page: p,
    visitedPages: p ? [p] : [],
    pageMarks: Object.create(null), // pageNum -> { [ayahKey]: { mark, ayah } }
    pageRatings: Object.create(null), // pageNum -> 'mastered'|'shaky'|'weak'|'skip'
    saveToCleanup: true
  };
}

function recordListenerVisit(session, pageNum) {
  const p = Number(pageNum);
  if (!session || !isPageNumber(p)) return session;
  session.page = p;
  if (!session.visitedPages.includes(p)) {
    session.visitedPages.push(p);
    session.visitedPages.sort((a, b) => a - b);
  }
  return session;
}

function toggleListenerAyahMark(session, pageNum, ayahObj) {
  const p = Number(pageNum);
  if (!session || !isPageNumber(p) || !ayahObj?.key) return '';
  recordListenerVisit(session, p);
  if (!session.pageMarks[p]) session.pageMarks[p] = Object.create(null);
  const cur = session.pageMarks[p][ayahObj.key]?.mark || '';
  const next = cycleListenerMark(cur);
  if (next) {
    session.pageMarks[p][ayahObj.key] = { mark: next, ayah: ayahObj };
  } else {
    delete session.pageMarks[p][ayahObj.key];
  }
  return next;
}

function summarizeListenerSession(session) {
  const visited = Array.isArray(session?.visitedPages) && session.visitedPages.length
    ? [...session.visitedPages].sort((a, b) => a - b)
    : (session?.page ? [Number(session.page)] : []);
  let totalMistakes = 0;
  let totalHesitations = 0;
  const pages = visited.map(p => {
    const map = session?.pageMarks?.[p] || {};
    const markedItems = Object.values(map);
    let mistakes = 0, hesitations = 0;
    markedItems.forEach(item => {
      if (item.mark === 'mistake') mistakes++;
      else if (item.mark === 'hesitation') hesitations++;
    });
    totalMistakes += mistakes;
    totalHesitations += hesitations;
    const recommended = recommendListenerRating(mistakes, hesitations);
    return { page: p, mistakes, hesitations, recommended, markedItems };
  });
  return {
    pages,
    totalMistakes,
    totalHesitations,
    totalMarked: totalMistakes + totalHesitations,
    firstPage: visited[0] || 0,
    lastPage: visited[visited.length - 1] || 0,
    isMultiPage: pages.length > 1
  };
}

function getListenerCounts(session = listenerSession) {
  const s = summarizeListenerSession(session);
  return { mistakes: s.totalMistakes, hesitations: s.totalHesitations, total: s.totalMarked };
}

function resetListenerSessionState() {
  listenerSession = createListenerSessionState(null);
  document.getElementById('mushafReaderWorkspace')?.classList.remove('listener-active');
  document.body?.classList?.remove('listener-fullscreen');
}

function syncListenerUI() {
  const summary = summarizeListenerSession(listenerSession);
  const el = document.getElementById('listenerCounters');
  if (el) {
    el.innerHTML = `<span class="lc-mistake">أخطاء: <b>${summary.totalMistakes}</b></span><span class="lc-sep" aria-hidden="true">·</span><span class="lc-hesitation">تردد: <b>${summary.totalHesitations}</b></span>`;
  }
  const badge = document.getElementById('listenerScopeBadge');
  if (badge) {
    const surahLbl = getSurahsForPage(readerPage || 1).map(s => s.name).join(' / ');
    if (summary.pages.length > 1) {
      const pWord = summary.pages.length === 2 ? 'صفحتان' : `${summary.pages.length} صفحات`;
      badge.textContent = `سورة ${surahLbl} · ص ${readerPage} (${pWord})`;
    } else {
      badge.textContent = `سورة ${surahLbl} · ص ${readerPage || 1}`;
    }
    badge.style.display = 'inline';
  }
  const ind = document.getElementById('listenerPageIndicator');
  if (ind) ind.textContent = `ص ${readerPage || 1}`;
  const prevBtn = document.getElementById('listenerPrevBtn');
  const nextBtn = document.getElementById('listenerNextBtn');
  if (prevBtn) prevBtn.disabled = !readerPage || readerPage <= 1;
  if (nextBtn) nextBtn.disabled = !readerPage || readerPage >= 604;
}

function startListenerMode() {
  if (!readerPage || !readerAyahs.length) {
    showToast('انتظر تحميل آيات الصفحة أولاً');
    return;
  }
  stopAudioPlayback();
  audioState.barOpen = false;
  readerMaskMode = false;
  readerRevealStage = Object.create(null);
  readerSelectedKey = null;
  readerActiveTjRule = null;
  const ayahBox = document.getElementById('ayahEditorContainer');
  const tjBox = document.getElementById('tajweedExplainContainer');
  if (ayahBox) { ayahBox.innerHTML = ''; ayahBox.classList.remove('sheet-open'); }
  if (tjBox) { tjBox.innerHTML = ''; tjBox.classList.remove('sheet-open'); }
  document.getElementById('readerSheetBackdrop')?.classList.remove('open');

  if (!isDesktopDrawerMode() && mushafDrawerOpen) closeMushafDrawer();
  if (readerToolsOpen) closeReaderToolsSheet();
  if (readerMobileTray) closeMobileReaderTray();
  listenerSession = createListenerSessionState(readerPage);
  document.getElementById('mushafReaderWorkspace')?.classList.add('listener-active');
  document.body?.classList?.add('listener-fullscreen');
  syncListenerUI();
  syncReaderHeader();
  syncTajweedUI();
  syncAudioBarUI();
  renderReaderSheet();
  syncWakeLock();
  haptic(12);
}

async function navigateListenerPage(delta) {
  if (!listenerSession.active || !readerPage) return;
  const targetP = readerPage + delta;
  if (targetP < 1 || targetP > 604) return;
  try {
    const ayahs = await fetchQuranPage(targetP);
    if (!listenerSession.active || !ayahs || !ayahs.length) return;
    readerPage = targetP;
    readerAyahs = ayahs;
    recordListenerVisit(listenerSession, targetP);
    if (!isDemoMode) saveLastReadPage(targetP);
    syncListenerUI();
    syncReaderHeader();
    renderReaderSheet();
    const body = document.getElementById('readerBody');
    if (body) body.scrollTop = 0;
    syncWakeLock();
    haptic(8);
  } catch {
    showToast(`تعذر تحميل صفحة ${targetP}`);
  }
}

function cancelListenerMode(force = false) {
  const { total } = getListenerCounts();
  if (!force && total > 0) {
    const msg = listenerSession.visitedPages.length > 1
      ? 'لديك ملاحظات مسجّلة على عدة صفحات. هل تريد الخروج دون حفظ؟'
      : 'لديك ملاحظات مسجّلة في هذه الجلسة. هل تريد الخروج دون حفظ؟';
    if (!confirm(msg)) return;
  }
  closeListenerSummary();
  resetListenerSessionState();
  syncAudioRangeSelectors(false);
  syncReaderHeader();
  syncTajweedUI();
  renderReaderSheet();
  syncWakeLock();
  showToast('تم الخروج من وضع المُسمّع دون حفظ');
}

function closeListenerSummary() {
  document.getElementById('listenerSummaryModal')?.classList.remove('open');
}

function toggleListenerSaveFlag(checked) {
  listenerSession.saveToCleanup = Boolean(checked);
}

function setListenerPageRating(pageNum, rating) {
  const p = Number(pageNum);
  if (!listenerSession.active || !isPageNumber(p)) return;
  listenerSession.pageRatings[p] = rating;
  haptic(8);
  renderListenerSummaryContent();
}

function openListenerSummary() {
  if (!listenerSession.active) return;
  const summary = summarizeListenerSession(listenerSession);
  // Pre-populate auto-suggested ratings for any visited page not manually overridden yet
  summary.pages.forEach(pg => {
    if (!listenerSession.pageRatings[pg.page]) {
      listenerSession.pageRatings[pg.page] = pg.recommended;
    }
  });
  renderListenerSummaryContent();
  document.getElementById('listenerSummaryModal')?.classList.add('open');
}

function renderListenerSummaryContent() {
  const sub = document.getElementById('listenerSummarySub');
  const body = document.getElementById('listenerSummaryBody');
  if (!body) return;

  const summary = summarizeListenerSession(listenerSession);
  const { totalMistakes, totalHesitations, totalMarked, isMultiPage } = summary;

  // Single-page session: preserve the clean single-page summary flow
  if (!isMultiPage) {
    const pg = summary.pages[0];
    const p = pg ? pg.page : readerPage;
    const rec = pg ? pg.recommended : 'mastered';
    const ss = getSurahsForPage(p).map(s => 'سورة ' + s.name).join(' / ');
    if (sub) sub.textContent = `صفحة ${p} · ${ss}`;

    const markedItems = pg?.markedItems || [];
    const markedListHtml = markedItems.length ? `
      <div style="font-size:0.8rem;font-weight:800;color:var(--muted);margin-bottom:6px;">الآيات المحدّدة (${markedItems.length}):</div>
      <div class="listener-marked-list">
        ${markedItems.map(({ mark, ayah: a }) => {
          const tagCls = mark === 'mistake' ? 'tag-w' : 'tag-s';
          const tagLbl = mark === 'mistake' ? 'خطأ' : 'تردد';
          const snippet = extractAyahOpening(a.text).opening;
          return `
            <div class="listener-marked-item">
              <div style="min-width:0;">
                <b>${escapeHtml(a.surahName)} (${a.ayah})</b>
                <div style="font-size:0.76rem;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(snippet)}...</div>
              </div>
              <span class="tag ${tagCls}">${tagLbl}</span>
            </div>
          `;
        }).join('')}
      </div>
      <label class="quiz-opt-row" style="margin-bottom:14px;">
        <input type="checkbox" id="listenerSaveCleanupCheck" ${listenerSession.saveToCleanup ? 'checked' : ''} onchange="toggleListenerSaveFlag(this.checked)" />
        <span>حفظ الآيات المعلّمة لجلسة تنظيف الأخطاء (${markedItems.length})</span>
      </label>
    ` : `
      <div class="card" style="background:var(--mastered-bg);border-color:var(--mastered-border);text-align:center;margin-bottom:14px;">
        <div style="font-weight:900;color:var(--mastered);font-size:0.94rem;">تسميع متقن بلا أخطاء أو تردد!</div>
        <div class="help-text">ما شاء الله، بارك الله في حفظك.</div>
      </div>
    `;

    const ratingItems = [
      { key: 'mastered', title: 'متقن', sub: formatMasteredInterval() },
      { key: 'shaky', title: 'تحتاج تثبيت', sub: 'تُراجع غداً' },
      { key: 'weak', title: 'ضعيف', sub: 'تبقى لليوم' }
    ];
    const ratingBtnsHtml = ratingItems.map(it => {
      const isRec = it.key === rec;
      return `
        <button type="button" class="grade-btn st-${it.key} ${isRec ? 'is-recommended' : ''}" onclick="finishListenerSession('${it.key}')">
          ${isRec ? `<span class="rec-pill"><span>الموصى به</span></span>` : ''}
          <span class="grade-btn-title">${it.title}</span>
          <span class="grade-btn-sub">${it.sub}</span>
        </button>
      `;
    }).join('');

    body.innerHTML = `
      <div class="listener-stat-row">
        <div class="listener-stat-box is-mistake">
          <div class="listener-stat-val">${totalMistakes}</div>
          <div class="listener-stat-lbl">أخطاء</div>
        </div>
        <div class="listener-stat-box is-hesitation">
          <div class="listener-stat-val">${totalHesitations}</div>
          <div class="listener-stat-lbl">تردد</div>
        </div>
      </div>
      ${markedListHtml}
      <div style="font-size:0.84rem;font-weight:800;text-align:center;margin-bottom:8px;">اختر تقييم صفحة ${p} للحفظ والإنهاء:</div>
      <div class="reader-rating-row">${ratingBtnsHtml}</div>
      <button type="button" class="btn btn-outline quiz-next-btn" onclick="cancelListenerMode(true)">إغلاق دون حفظ</button>
    `;
    return;
  }

  // Multi-page session summary
  const pCountWord = summary.pages.length === 2 ? 'صفحتان' : `${summary.pages.length} صفحات`;
  if (sub) sub.textContent = `${pCountWord} (ص ${summary.firstPage} – ص ${summary.lastPage})`;

  const pagesHtml = summary.pages.map(pg => {
    const chosen = listenerSession.pageRatings[pg.page] || pg.recommended;
    const isSkipped = chosen === 'skip';
    const surahLbl = getSurahsForPage(pg.page).map(s => s.name).join(' / ');
    const issueTxt = (pg.mistakes === 0 && pg.hesitations === 0)
      ? `<span class="tag tag-m">بلا أخطاء ✓</span>`
      : `${pg.mistakes ? `<span class="tag tag-w">أخطاء ${pg.mistakes}</span>` : ''} ${pg.hesitations ? `<span class="tag tag-s">تردد ${pg.hesitations}</span>` : ''}`;

    return `
      <div class="listener-page-card ${isSkipped ? 'is-skipped' : ''}">
        <div class="listener-page-card-head">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0;">
            <b>ص ${pg.page}</b>
            <span style="font-size:0.78rem;color:var(--muted);">${escapeHtml(surahLbl)}</span>
            ${issueTxt}
          </div>
          <button type="button" class="lpp-skip-btn ${isSkipped ? 'active' : ''}" onclick="setListenerPageRating(${pg.page}, '${isSkipped ? pg.recommended : 'skip'}')">${isSkipped ? 'مُتخطاة' : 'تخطي'}</button>
        </div>
        ${!isSkipped ? `
          <div class="listener-page-pills">
            <button type="button" class="lpp-btn st-mastered ${chosen === 'mastered' ? 'selected' : ''}" onclick="setListenerPageRating(${pg.page}, 'mastered')">متقن</button>
            <button type="button" class="lpp-btn st-shaky ${chosen === 'shaky' ? 'selected' : ''}" onclick="setListenerPageRating(${pg.page}, 'shaky')">تحتاج تثبيت</button>
            <button type="button" class="lpp-btn st-weak ${chosen === 'weak' ? 'selected' : ''}" onclick="setListenerPageRating(${pg.page}, 'weak')">ضعيف</button>
          </div>
        ` : ''}
      </div>
    `;
  }).join('');

  const markedWord = totalMarked === 1 ? 'آية واحدة' : totalMarked === 2 ? 'آيتان' : `${totalMarked} آيات`;
  const cleanupToggleHtml = totalMarked > 0 ? `
    <label class="quiz-opt-row" style="margin-bottom:12px;">
      <input type="checkbox" id="listenerSaveCleanupCheck" ${listenerSession.saveToCleanup ? 'checked' : ''} onchange="toggleListenerSaveFlag(this.checked)" />
      <span>حفظ الآيات المعلّمة لجلسة تنظيف الأخطاء (${markedWord})</span>
    </label>
  ` : '';

  body.innerHTML = `
    <div class="listener-stat-row">
      <div class="listener-stat-box is-mistake">
        <div class="listener-stat-val">${totalMistakes}</div>
        <div class="listener-stat-lbl">إجمالي الأخطاء</div>
      </div>
      <div class="listener-stat-box is-hesitation">
        <div class="listener-stat-val">${totalHesitations}</div>
        <div class="listener-stat-lbl">إجمالي التردد</div>
      </div>
    </div>
    <div class="listener-pages-summary">${pagesHtml}</div>
    ${cleanupToggleHtml}
    <button type="button" class="btn btn-primary" style="width:100%;min-height:48px;" onclick="finishMultiPageListenerSession()">اعتماد التقييمات وحفظ الأخطاء</button>
    <button type="button" class="btn btn-outline quiz-next-btn" onclick="cancelListenerMode(true)">إغلاق دون حفظ</button>
  `;
}

function mergeListenerMarkedAyahs(summary) {
  let savedMarks = 0;
  summary.pages.forEach(pg => {
    const rating = listenerSession.pageRatings[pg.page];
    if (rating === 'skip') return;
    pg.markedItems.forEach(({ mark, ayah: a }) => {
      const existing = state.ayahBookmarks[a.key];
      const defaultNote = mark === 'mistake' ? 'خطأ في التسميع' : 'تردد في التسميع';
      state.ayahBookmarks[a.key] = {
        key: a.key,
        surah: a.surah,
        surahName: a.surahName,
        ayah: a.ayah,
        page: pg.page,
        text: a.text,
        reason: existing ? existing.reason : 'forget',
        note: (existing && existing.note) ? existing.note : defaultNote,
        updatedAt: todayStr(),
        cleanStreak: 0,
        ...(existing?.tajweedType ? { tajweedType: existing.tajweedType } : {})
      };
      savedMarks++;
    });
  });
  return savedMarks;
}

function finishListenerSession(chosenRating) {
  if (!readerPage) return;
  listenerSession.pageRatings[readerPage] = chosenRating;
  finishMultiPageListenerSession();
}

function finishMultiPageListenerSession() {
  const summary = summarizeListenerSession(listenerSession);
  if (!summary.pages.length) return;
  const before = JSON.stringify(state);
  let ratedPages = 0;

  summary.pages.forEach(pg => {
    const rating = listenerSession.pageRatings[pg.page] || pg.recommended;
    if (rating === 'skip') return;
    const cur = getPage(pg.page);
    const prevStatus = cur.status || 'none';
    setPageData(pg.page, {
      status: rating,
      lastReviewed: todayStr(),
      prevStatus: prevStatus !== rating ? prevStatus : (cur.prevStatus || 'none'),
      prevLastReviewed: prevStatus !== rating ? (cur.lastReviewed || '') : (cur.prevLastReviewed || '')
    }, true, true);
    ratedPages++;
  });

  const savedMarks = listenerSession.saveToCleanup ? mergeListenerMarkedAyahs(summary) : 0;
  saveState();

  closeListenerSummary();
  resetListenerSessionState();
  syncAudioRangeSelectors(false);
  syncReaderHeader();
  syncTajweedUI();
  renderReaderSheet();
  renderGlobalStats();
  if (activeUnit) renderUnitModal();
  syncWakeLock();

  let msg;
  if (ratedPages === 1 && summary.pages.length === 1) {
    const p = summary.pages[0].page;
    const r = getPage(p).status;
    msg = savedMarks > 0
      ? `تم تقييم ص ${p} («${statusArabic(r)}») وحفظ ${savedMarks} آيات لتنظيف الأخطاء`
      : `تم تقييم ص ${p} كـ «${statusArabic(r)}»`;
  } else {
    msg = savedMarks > 0
      ? `تم اعتماد تقييم ${ratedPages} صفحات وحفظ ${savedMarks} آيات لتنظيف الأخطاء`
      : `تم اعتماد تقييم ${ratedPages} صفحات بنجاح`;
  }
  toastWithUndo(msg, before);
}

function renderReaderSheet() {
  const sheet = document.getElementById('mushafSheet');
  if (!readerAyahs.length) return;
  let html = '';
  let lastSurah = null;

  const radarLayerOn = Boolean(state.settings.radarLayerEnabled && !readerMaskMode && !listenerSession.active && radarGraphData);
  const effectiveRadarScope = radarLayerOn ? resolveEffectiveRadarScope(state.settings, state.pages) : 'all';

  readerAyahs.forEach(a => {
    if (a.ayah === 1 && a.surah !== lastSurah) {
      html += `<div class="surah-banner">سورة ${escapeHtml(a.surahName)}</div>`;
      if (a.surah !== 1 && a.surah !== 9) {
        html += `<div class="basmala-line">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</div>`;
      }
    }
    lastSurah = a.surah;

    const bm = state.ayahBookmarks[a.key];
    const bmClass = listenerSession.active ? '' : (bm ? `bm-${bm.reason || 'general'}` : '');
    const listenerMark = listenerSession.active ? (listenerSession.pageMarks[readerPage]?.[a.key]?.mark || '') : '';
    const listenerClass = listenerMark === 'mistake' ? 'listener-mistake' : (listenerMark === 'hesitation' ? 'listener-hesitation' : '');
    const activeClass = (!listenerSession.active && readerSelectedKey === a.key) ? 'active-ayah' : '';
    const playClass = (!listenerSession.active && audioState.ayahKey === a.key && audioState.page === readerPage) ? 'playing-ayah' : '';
    const isRibbon = !listenerSession.active && state.readingRibbon && state.readingRibbon.ayahKey === a.key;
    const ribbonClass = isRibbon ? 'has-reading-ribbon' : '';
    const ribbonMark = isRibbon ? '<span class="ribbon-inline-mark" title="وصلتُ هنا" aria-label="فاصل وصلتُ هنا">🔖</span>' : '';
    const hasRadar = radarLayerOn ? hasAyahRadarLinks(a.key, radarGraphData, state.pages, effectiveRadarScope) : false;
    const radarClass = hasRadar ? 'has-radar-link' : '';
    const radarDot = hasRadar ? '<span class="radar-end-dot" aria-hidden="true"></span>' : '';
    const stage = (readerMaskMode && !listenerSession.active) ? (readerRevealStage[a.key] || 0) : 2;
    const ayahNumAr = toArabicIndic(a.ayah);

    if (stage === 0) {
      html += `<span class="ayah-span ${bmClass} ${ribbonClass} ${activeClass} ${playClass} masked-ayah" data-key="${a.key}" role="button" tabindex="0" onclick="handleReaderAyahClick('${a.key}', event)">${escapeHtml(a.text)}<span class="ayah-end">﴿${ayahNumAr}﴾</span></span> `;
    } else if (stage === 1) {
      const parts = splitFirstTwoWords(a.text);
      html += `<span class="ayah-span ${bmClass} ${ribbonClass} ${activeClass} ${playClass} hinted-ayah" data-key="${a.key}" role="button" tabindex="0" onclick="handleReaderAyahClick('${a.key}', event)">${ribbonMark}${escapeHtml(parts.head)}${parts.rest ? ` <span class="ayah-hint-rest">${escapeHtml(parts.rest)}</span>` : ''}<span class="ayah-end">﴿${ayahNumAr}﴾</span></span> `;
    } else {
      const innerHtml = (!listenerSession.active && readerTajweedMode && !readerMaskMode && readerTajweedMap && readerTajweedMap[a.key])
        ? readerTajweedMap[a.key]
        : escapeHtml(a.text);
      html += `<span class="ayah-span ${bmClass} ${ribbonClass} ${radarClass} ${listenerClass} ${activeClass} ${playClass}" data-key="${a.key}" role="button" tabindex="0" onclick="handleReaderAyahClick('${a.key}', event)">${ribbonMark}${innerHtml}<span class="ayah-end">﴿${ayahNumAr}﴾${radarDot}</span></span> `;
    }
  });

  sheet.innerHTML = html;
  fitMushafToViewport();
}

function handleReaderAyahClick(key, ev, fromKeyboard = false) {
  if (!fromKeyboard && Date.now() < _readerSuppressClickUntil) return;
  if (listenerSession.active) {
    const ayahObj = readerAyahs.find(a => a.key === key);
    if (!ayahObj) return;
    toggleListenerAyahMark(listenerSession, readerPage, ayahObj);
    haptic(15);
    syncListenerUI();
    renderReaderSheet();
    return;
  }
  if (readerMaskMode) {
    const stage = readerRevealStage[key] || 0;
    if (stage === 0) {
      const ayahObj = readerAyahs.find(a => a.key === key);
      const parts = splitFirstTwoWords(ayahObj ? ayahObj.text : '');
      readerRevealStage[key] = parts.rest ? 1 : 2;
      haptic(8);
      renderReaderSheet();
      return;
    }
    if (stage === 1) {
      readerRevealStage[key] = 2;
      haptic(8);
      renderReaderSheet();
      return;
    }
  }
  // Tap-to-explain when Tajweed mode is active and user tapped a highlighted rule
  if (readerTajweedMode && !readerMaskMode && ev && ev.target) {
    const tjEl = ev.target.closest('tajweed');
    if (tjEl) {
      const ruleKey = tjEl.dataset.tj || normalizeTajweedClass(tjEl.getAttribute('class'));
      const activeFilter = state.settings.tajweedFilter || 'all';
      if (ruleKey && doesRuleMatchFilter(ruleKey, activeFilter)) {
        const ayahObj = readerAyahs.find(a => a.key === key);
        if (ayahObj) {
          haptic(8);
          renderTajweedExplain(ayahObj, ruleKey, tjEl.textContent || '');
          return;
        }
      }
    }
  }
  // When Radar Layer is ON, tapping a Radar-flagged ayah opens Grapheme Diff Sheet directly
  if (state.settings.radarLayerEnabled && !readerMaskMode && !listenerSession.active && radarGraphData) {
    const effScope = resolveEffectiveRadarScope(state.settings, state.pages);
    const links = getAyahRadarLinks(key, radarGraphData, state.pages, effScope);
    if (links.length) {
      ev?.stopPropagation?.();
      haptic(8);
      openRadarDiffModal(key);
      return;
    }
  }
  // Mobile (< 1024px) Normal Reading Mode:
  // - Tap directly on ayah marker ﴿١﴾ -> opens #ayahEditor immediately
  // - Keyboard Enter/Space -> opens #ayahEditor immediately
  // - Tap anywhere else on verse text -> overlay-first dismiss or smooth Tap-to-Toggle HUD
  const tappedMarker = Boolean(ev?.target?.closest?.('.ayah-end'));
  if (!isDesktopDrawerMode() && !fromKeyboard && !readerMaskMode && !tappedMarker) {
    const selText = typeof window !== 'undefined' && typeof window.getSelection === 'function'
      ? String(window.getSelection() || '').trim()
      : '';
    if (selText) return;
    ev?.stopPropagation?.();
    handleMobileMushafCanvasTap();
    return;
  }
  if (tappedMarker) ev?.stopPropagation?.();
  selectReaderAyah(key);
}

let readerMutLinkTwin = null; // { key, surah, ayah, page, surahName, text } | null
let readerMutLinkSearchText = '';
let readerMutLinkManualOpen = false;
let _mutLinkSearchTimer = null;

function selectReaderAyah(key, forcedReason = null, forcedTjType = '') {
  closeTajweedExplain();
  if (readerToolsOpen) closeReaderToolsSheet();
  if (!isDesktopDrawerMode() && readerMobileTray) closeMobileReaderTray();
  readerSelectedKey = key;
  readerMutLinkTwin = null;
  readerMutLinkSearchText = '';
  readerMutLinkManualOpen = false;
  const ayahObj = readerAyahs.find(a => a.key === key);
  if (!ayahObj) return;
  const existing = state.ayahBookmarks[key];
  readerSelectedReason = forcedReason || (existing ? existing.reason : 'forget');
  if (forcedTjType && Object.prototype.hasOwnProperty.call(TAJWEED_SUBTYPES, forcedTjType)) {
    readerSelectedTajweedType = forcedTjType;
  } else {
    readerSelectedTajweedType = (existing && existing.reason === 'tajweed') ? (existing.tajweedType || '') : '';
  }
  renderReaderSheet();
  renderAyahEditor(ayahObj, existing);
}

function onMutLinkSearchInput(val) {
  readerMutLinkSearchText = val;
  clearTimeout(_mutLinkSearchTimer);
  _mutLinkSearchTimer = setTimeout(async () => {
    await loadBundledMushaf().catch(() => {});
    renderMutLinkResults();
  }, 110);
}

function renderMutLinkResults() {
  const box = document.getElementById('mutLinkResultsBox');
  if (!box) return;
  const q = readerMutLinkSearchText.trim();
  if (q.length < 2) {
    box.innerHTML = '';
    return;
  }
  const matches = searchOfflineAyahs(q, readerSelectedKey || '', 6);
  if (!matches.length) {
    box.innerHTML = `<div class="help-text" style="padding:4px 2px;">لم يتم العثور على آية مطابقة — جرّب كلمة أخرى أو الاختيار اليدوي.</div>`;
    return;
  }
  box.innerHTML = matches.map(m => `
    <button type="button" class="mut-link-suggestion" onclick="pickMutLinkTwin('${escapeAttr(m.key)}')">
      <span class="mut-link-sug-meta">سورة ${escapeHtml(m.surahName)} · آية ${m.ayah} (ص ${m.page})</span>
      <span class="mut-link-sug-text">${escapeHtml(m.text)}</span>
    </button>
  `).join('');
}

async function pickMutLinkTwin(key) {
  await loadBundledMushaf().catch(() => {});
  const found = findOfflineAyahByKey(key);
  if (!found) return showToast('تعذر العثور على الآية المختارة');
  if (found.key === readerSelectedKey) return showToast('اختر آية مختلفة عن الآية الحالية');
  readerMutLinkTwin = found;
  readerMutLinkSearchText = '';
  const ayahObj = readerAyahs.find(a => a.key === readerSelectedKey);
  if (!ayahObj) return;
  const curNote = document.getElementById('bmNoteInput')?.value || '';
  const existing = state.ayahBookmarks[readerSelectedKey];
  renderAyahEditor(ayahObj, existing ? { ...existing, note: curNote } : { note: curNote });
}

function clearMutLinkTwin() {
  readerMutLinkTwin = null;
  const ayahObj = readerAyahs.find(a => a.key === readerSelectedKey);
  if (!ayahObj) return;
  const curNote = document.getElementById('bmNoteInput')?.value || '';
  const existing = state.ayahBookmarks[readerSelectedKey];
  renderAyahEditor(ayahObj, existing ? { ...existing, note: curNote } : { note: curNote });
}

function toggleMutLinkManual() {
  readerMutLinkManualOpen = !readerMutLinkManualOpen;
  const ayahObj = readerAyahs.find(a => a.key === readerSelectedKey);
  if (!ayahObj) return;
  const curNote = document.getElementById('bmNoteInput')?.value || '';
  const existing = state.ayahBookmarks[readerSelectedKey];
  renderAyahEditor(ayahObj, existing ? { ...existing, note: curNote } : { note: curNote });
}

async function pickMutLinkManual() {
  const s = Number(document.getElementById('mutLinkSurahSelect')?.value || 0);
  const a = Number(document.getElementById('mutLinkAyahInput')?.value || 0);
  if (!s || !a) return showToast('أدخل السورة ورقم الآية أولاً');
  await loadBundledMushaf().catch(() => {});
  const found = findOfflineAyahByKey(`${s}:${a}`);
  if (!found) return showToast('رقم الآية غير موجود في هذه السورة');
  pickMutLinkTwin(found.key);
}

function renderAyahEditor(ayahObj, existing) {
  const box = document.getElementById('ayahEditorContainer');
  const chipsHtml = Object.entries(BOOKMARK_REASONS).map(([k, info]) => `
    <button type="button" class="reason-chip ${readerSelectedReason === k ? 'selected' : ''}" onclick="pickBookmarkReason('${k}')">${info.label}</button>
  `).join('');

  const tjChipsHtml = readerSelectedReason === 'tajweed' ? `
    <div class="tj-subtype-wrap">
      <div style="font-size:0.74rem;font-weight:700;color:var(--muted);margin-bottom:6px;">نوع الخطأ التجويدي (اختياري — يُحسب في تقريرك):</div>
      <div class="reason-chips" style="margin:0;">
        ${Object.entries(TAJWEED_SUBTYPES).map(([k, lbl]) => `
          <button type="button" class="reason-chip ${readerSelectedTajweedType === k ? 'selected' : ''}" onclick="pickTajweedSubtype('${k}')">${lbl}</button>
        `).join('')}
      </div>
    </div>
  ` : '';

  const existingLinkedMuts = state.mutashabihat.filter(m => m.ayah1Key === ayahObj.key || m.ayah2Key === ayahObj.key);
  const mutLinkPanelHtml = readerSelectedReason === 'mutashabih' ? `
    <div class="mut-link-panel">
      <div class="mut-link-head">
        <span>⇄ ربط بآية متشابهة (اختياري)</span>
        <button type="button" class="qf-link-btn" style="min-height:30px;padding:2px 4px;" onclick="toggleMutLinkManual()">${readerMutLinkManualOpen ? 'بحث بالكلمة' : 'اختيار بالسورة والآية'}</button>
      </div>
      ${readerMutLinkTwin ? `
        <div class="mut-twin-pill">
          <div class="mut-twin-pill-info">
            <div class="mut-twin-pill-title">سورة ${escapeHtml(readerMutLinkTwin.surahName)} · آية ${readerMutLinkTwin.ayah} (ص ${readerMutLinkTwin.page})</div>
            <div class="mut-twin-pill-snippet">${escapeHtml(readerMutLinkTwin.text)}</div>
          </div>
          <button type="button" class="close-btn" style="width:32px;height:32px;" onclick="clearMutLinkTwin()" aria-label="إلغاء الآية المختارة">×</button>
        </div>
      ` : (readerMutLinkManualOpen ? `
        <div class="mut-link-manual-row">
          <select id="mutLinkSurahSelect" class="select" aria-label="اختر سورة الآية المتشابهة">
            ${SURAHS.map(s => `<option value="${s.id}">${s.id}. ${s.name}</option>`).join('')}
          </select>
          <input type="number" id="mutLinkAyahInput" class="input" min="1" max="286" placeholder="آية" aria-label="رقم الآية المتشابهة" />
          <button type="button" class="btn btn-soft btn-sm" onclick="pickMutLinkManual()">اختيار</button>
        </div>
      ` : `
        <input type="search" id="mutLinkSearchInput" class="input" style="width:100%;"
          aria-label="ابحث بكلمة من الآية المتشابهة أو اسم السورة"
          placeholder="ابحث بكلمة من الآية المتشابهة أو اختر السورة..."
          value="${escapeAttr(readerMutLinkSearchText)}"
          oninput="onMutLinkSearchInput(this.value)" />
        <div class="mut-link-results" id="mutLinkResultsBox"></div>
      `)}
      ${existingLinkedMuts.length ? `
        <div class="mut-existing-links">
          <div style="font-size:0.72rem;font-weight:800;color:var(--muted);">متشابهات مرتبطة بهذه الآية:</div>
          ${existingLinkedMuts.map(m => {
            const isFirst = m.ayah1Key === ayahObj.key;
            const otherP = isFirst ? m.p2 : m.p1;
            const otherK = isFirst ? m.ayah2Key : m.ayah1Key;
            return `
              <div class="mut-existing-row">
                <span>${escapeHtml(formatMutAyahLabel(otherP, otherK))}</span>
                <button type="button" class="btn btn-outline btn-sm" onclick="closeAyahEditor(); readerMutExpanded=true; renderReaderMutBar(); document.getElementById('readerMutBar')?.scrollIntoView({block:'nearest'});">مقارنة</button>
              </div>
            `;
          }).join('')}
        </div>
      ` : ''}
    </div>
  ` : '';

  const isRibbonHere = Boolean(state.readingRibbon && state.readingRibbon.ayahKey === ayahObj.key);
  box.innerHTML = `
    <div class="ayah-editor-card">
      <div class="ayah-editor-head">
        <div style="font-weight:800;font-size:0.92rem;min-width:0;">سورة ${escapeHtml(ayahObj.surahName)} · آية ${ayahObj.ayah}</div>
        <div class="ayah-editor-quick-actions">
          <button type="button" class="btn ${isRibbonHere ? 'btn-primary' : 'btn-outline'} btn-sm" id="btnReadingRibbonToggle" onclick="toggleReadingRibbon('${escapeAttr(ayahObj.key)}')">${isRibbonHere ? 'إزالة الفاصل' : 'فاصل وصلتُ هنا'}</button>
          <button type="button" class="btn btn-gold btn-sm" onclick="showTafsir('${escapeAttr(ayahObj.key)}', ${Number(ayahObj.surah)}, ${Number(ayahObj.ayah)})">التفسير</button>
          <button type="button" class="btn btn-soft btn-sm" onclick="playSingleAyah(${ayahObj.surah}, ${ayahObj.ayah}, '${escapeAttr(ayahObj.key)}', true)">▶ سماع</button>
          <button type="button" class="btn btn-outline btn-sm" id="btnCopyAyah" onclick="copyReaderAyah('${escapeAttr(ayahObj.key)}')">نسخ</button>
          <button type="button" class="close-btn" onclick="closeAyahEditor()" aria-label="إغلاق تفاصيل الآية">×</button>
        </div>
      </div>
      <div class="ayah-audio-row">
        <select id="ayahReciterSelect" class="audio-select ayah-reciter-select" aria-label="اختيار القارئ" onchange="changeReciter(this.value)">${buildReciterOptionsHtml()}</select>
      </div>
      <div id="ayahEditorRadarSlot"></div>
      <div class="ayah-quote">${escapeHtml(ayahObj.text)} <span class="ayah-end">﴿${toArabicIndic(ayahObj.ayah)}﴾</span></div>
      <div style="font-size:0.78rem;font-weight:700;color:var(--muted);margin-top:8px;">سبب التحديد:</div>
      <div class="reason-chips">${chipsHtml}</div>
      ${tjChipsHtml}
      ${mutLinkPanelHtml}
      <input type="text" id="bmNoteInput" class="input" aria-label="ملاحظة سريعة للآية" style="width:100%;margin-bottom:10px;" value="${escapeAttr(existing?.note || '')}" placeholder="ملاحظة سريعة (مثلاً: نهاية الآية عليماً حكيماً، أو أخلطها مع...)" />
      <div class="actions-row">
        <button type="button" class="btn btn-primary btn-sm" onclick="saveCurrentAyahBookmark()">${existing ? 'تحديث العلامة' : 'حفظ العلامة'}</button>
        ${readerMaskMode ? `<button type="button" class="btn btn-soft btn-sm" onclick="rehideReaderAyah('${escapeAttr(ayahObj.key)}')">إخفاء هذه الآية مجدداً</button>` : ''}
        ${existing ? `<button type="button" class="btn btn-danger btn-sm" onclick="removeCurrentAyahBookmark()">إزالة العلامة</button>` : ''}
      </div>
    </div>
  `;
  box.classList.add('sheet-open');
  box.scrollTop = 0;
  if (readerSelectedReason === 'mutashabih' && readerMutLinkSearchText.trim().length >= 2) {
    renderMutLinkResults();
  }
  syncReaderSheetBackdrop();
  syncAudioBarUI();
  populateAyahEditorRadarSlot(ayahObj.key);
  document.querySelector('#mushafSheet .active-ayah')?.scrollIntoView({ block: 'nearest' });
}

function copyReaderAyah(key) {
  const ayahObj = readerAyahs.find(a => a.key === key) || findOfflineAyahByKey(key);
  if (!ayahObj) return;
  const surahName = ayahObj.surahName || getSurahName(ayahObj.surah);
  const textToCopy = `"${ayahObj.text}" — سورة ${surahName} (${ayahObj.ayah})`;
  haptic(8);
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    navigator.clipboard.writeText(textToCopy).then(() => {
      showToast('تم نسخ الآية ✓');
    }).catch(() => {
      fallbackCopyText(textToCopy, 'تم نسخ الآية ✓');
    });
  } else {
    fallbackCopyText(textToCopy, 'تم نسخ الآية ✓');
  }
}

function fallbackCopyText(text, successMsg = 'تم النسخ ✓') {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast(successMsg);
  } catch {
    showToast('تعذر النسخ على هذا المتصفح');
  }
}

function pickBookmarkReason(r) {
  readerSelectedReason = r;
  if (r !== 'tajweed') readerSelectedTajweedType = '';
  if (r === 'mutashabih') loadBundledMushaf().catch(() => {});
  const ayahObj = readerAyahs.find(a => a.key === readerSelectedKey);
  if (!ayahObj) return;
  const curNote = document.getElementById('bmNoteInput')?.value || '';
  const existing = state.ayahBookmarks[readerSelectedKey];
  renderAyahEditor(ayahObj, existing ? { ...existing, note: curNote } : { note: curNote });
}

function pickTajweedSubtype(sub) {
  readerSelectedTajweedType = readerSelectedTajweedType === sub ? '' : sub;
  const ayahObj = readerAyahs.find(a => a.key === readerSelectedKey);
  if (!ayahObj) return;
  const curNote = document.getElementById('bmNoteInput')?.value || '';
  const existing = state.ayahBookmarks[readerSelectedKey];
  renderAyahEditor(ayahObj, existing ? { ...existing, note: curNote } : { note: curNote });
}

function saveCurrentAyahBookmark() {
  const ayahObj = readerAyahs.find(a => a.key === readerSelectedKey);
  if (!ayahObj) return;
  const note = (document.getElementById('bmNoteInput')?.value || '').trim();
  const record = {
    key: ayahObj.key,
    surah: ayahObj.surah,
    surahName: ayahObj.surahName,
    ayah: ayahObj.ayah,
    page: readerPage,
    text: ayahObj.text,
    reason: readerSelectedReason,
    note,
    updatedAt: todayStr()
  };
  if (readerSelectedReason === 'tajweed' && readerSelectedTajweedType) {
    record.tajweedType = readerSelectedTajweedType;
  }
  state.ayahBookmarks[ayahObj.key] = record;

  let linkedPair = false;
  if (readerSelectedReason === 'mutashabih' && readerMutLinkTwin) {
    const res = upsertAyahMutashabihPair(state.mutashabihat, { ...ayahObj, page: readerPage }, readerMutLinkTwin, note);
    linkedPair = Boolean(res.added || res.updated);
    readerMutLinkTwin = null;
  }

  saveState();
  haptic(14);
  renderReaderSheet();
  renderReaderMutBar();
  renderGlobalStats();
  if (activeUnit) renderUnitModal();
  showToast(linkedPair ? 'تم حفظ العلامة وربط المتشابه ✓' : `تم حفظ علامة على ${ayahObj.surahName} (${ayahObj.ayah})`);
  closeAyahEditor();
}

function removeCurrentAyahBookmark() {
  if (!readerSelectedKey) return;
  const before = JSON.stringify(state);
  delete state.ayahBookmarks[readerSelectedKey];
  saveState();
  renderReaderSheet();
  renderGlobalStats();
  if (activeUnit) renderUnitModal();
  toastWithUndo('تمت إزالة العلامة', before);
  closeAyahEditor();
}

// تفسير السعدي من Quran.com (رقم 91) — نافذة مستقلة برأس ثابت وزر إغلاق ظاهر دائماً
const tafsirMemory = new Map();

function closeTafsirModal() {
  tafsirReqId++;
  const modal = document.getElementById('tafsirModal');
  if (modal) modal.classList.remove('open');
}

async function showTafsir(key, surah, ayah) {
  const modal = document.getElementById('tafsirModal');
  const subEl = document.getElementById('tafsirModalSub');
  const quoteEl = document.getElementById('tafsirAyahQuote');
  const contentEl = document.getElementById('tafsirModalContent');
  const bodyEl = document.getElementById('tafsirModalBody');
  if (!modal || !contentEl) return;

  const reqId = ++tafsirReqId;
  const ayahObj = readerAyahs.find(a => a.key === key) || state.ayahBookmarks[key];
  const sName = ayahObj?.surahName || getSurahName(surah);

  if (subEl) subEl.textContent = `سورة ${sName} — آية ${ayah}`;
  if (quoteEl) {
    quoteEl.style.display = ayahObj?.text ? 'block' : 'none';
    if (ayahObj?.text) quoteEl.innerHTML = `${escapeHtml(ayahObj.text)} <span class="ayah-end">﴿${ayah}﴾</span>`;
  }
  contentEl.textContent = 'جاري تحميل التفسير...';
  modal.classList.add('open');
  if (bodyEl) bodyEl.scrollTop = 0;

  try {
    let text = tafsirMemory.get(key);
    if (!text) {
      const res = await fetch(`https://api.quran.com/api/v4/tafsirs/91/by_ayah/${surah}:${ayah}`);
      if (!res.ok) throw new Error(res.status);
      const html = (await res.json()).tafsir?.text || '';
      const spaced = html.replace(/<\/(p|div|h\d)>|<br\s*\/?>/gi, '$&\n');
      text = new DOMParser().parseFromString(spaced, 'text/html').body.textContent.trim();
      if (!text) throw new Error('empty');
      tafsirMemory.set(key, text);
    }
    if (reqId === tafsirReqId && modal.classList.contains('open')) {
      contentEl.textContent = text;
    }
  } catch (err) {
    if (reqId === tafsirReqId && modal.classList.contains('open')) {
      contentEl.textContent = 'تعذر تحميل التفسير. تأكد من الاتصال بالإنترنت ثم حاول مرة أخرى.';
    }
  }
}

function rehideReaderAyah(key) {
  if (!key || !readerMaskMode) return;
  readerRevealStage[key] = 0;
  haptic(8);
  closeAyahEditor();
}

function closeAyahEditor() {
  readerSelectedKey = null;
  const box = document.getElementById('ayahEditorContainer');
  if (box) {
    box.innerHTML = '';
    box.classList.remove('sheet-open');
  }
  syncReaderSheetBackdrop();
  syncAudioBarUI();
  renderReaderSheet();
}

// ========================
// 8. QUICK FILL MODAL (MULTI-SELECT JUZS & SURAHS)
// ========================
let qfActiveTab = 'juzs';
let qfSelectedJuzs = new Set();
let qfSelectedSurahs = new Set();

function collectQuickFillPages(mode, selectedIds) {
  const pages = new Set();
  const list = mode === 'juzs' ? JUZS : SURAHS;
  const ids = selectedIds instanceof Set ? [...selectedIds] : (Array.isArray(selectedIds) ? selectedIds : []);
  ids.forEach(rawId => {
    const id = Number(rawId);
    const unit = list.find(u => u.id === id);
    if (!unit) return;
    for (let p = unit.start; p <= unit.end; p++) pages.add(p);
  });
  return [...pages].sort((a, b) => a - b);
}

function initQuickFillSelects() {
  const mf = document.getElementById('mutSurahFilter');
  if (mf) {
    mf.innerHTML = `<option value="all">كل السور</option>` +
      SURAHS.map(s => `<option value="${s.id}">${s.id}. ${s.name}</option>`).join('');
  }

  const qs = document.getElementById('quizSurahSelect');
  if (qs) {
    qs.innerHTML = SURAHS.map(s => `<option value="${s.id}">${s.id}. سورة ${s.name} (ص ${s.start}${s.end > s.start ? '–' + s.end : ''})</option>`).join('');
    qs.value = '2';
  }
  const qj = document.getElementById('quizJuzSelect');
  if (qj) {
    qj.innerHTML = JUZS.map(j => `<option value="${j.id}">${j.name} (ص ${j.start}–${j.end})</option>`).join('');
    qj.value = '30';
  }
}

function setQuickFillTab(tab) {
  qfActiveTab = tab === 'surahs' ? 'surahs' : 'juzs';
  document.getElementById('qfTabJuzs')?.classList.toggle('active', qfActiveTab === 'juzs');
  document.getElementById('qfTabSurahs')?.classList.toggle('active', qfActiveTab === 'surahs');
  const jPanel = document.getElementById('qfJuzsPanel');
  const sPanel = document.getElementById('qfSurahsPanel');
  if (jPanel) jPanel.style.display = qfActiveTab === 'juzs' ? 'block' : 'none';
  if (sPanel) sPanel.style.display = qfActiveTab === 'surahs' ? 'block' : 'none';
  if (qfActiveTab === 'juzs') renderQuickFillJuzs();
  else renderQuickFillSurahs();
  updateQuickFillSummary();
}

function renderQuickFillJuzs() {
  const grid = document.getElementById('qfJuzsGrid');
  if (!grid) return;
  grid.innerHTML = JUZS.map(j => {
    const sel = qfSelectedJuzs.has(j.id);
    return `
      <button type="button" class="qf-juz-btn ${sel ? 'is-selected' : ''}" aria-pressed="${sel ? 'true' : 'false'}"
        onclick="toggleQuickFillId('juzs', ${j.id})">
        <strong>ج ${j.id}</strong>
        <span>${j.start}–${j.end}</span>
      </button>
    `;
  }).join('');
}

function renderQuickFillSurahs() {
  const listEl = document.getElementById('qfSurahsList');
  if (!listEl) return;
  const q = normalizeAr((document.getElementById('qfSurahSearch')?.value || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const qNum = parseInt(q, 10);
  const filtered = SURAHS.filter(s => {
    if (!q) return true;
    return normalizeAr(s.name).includes(q) || (!isNaN(qNum) && s.id === qNum);
  });
  listEl.innerHTML = filtered.map(s => {
    const sel = qfSelectedSurahs.has(s.id);
    const range = s.end > s.start ? `ص ${s.start}–${s.end}` : `ص ${s.start}`;
    return `
      <label class="qf-surah-item ${sel ? 'is-selected' : ''}">
        <input type="checkbox" ${sel ? 'checked' : ''} onchange="toggleQuickFillId('surahs', ${s.id})" />
        <span class="qf-surah-name">${s.id}. سورة ${escapeHtml(s.name)}</span>
        <span class="qf-surah-pages">${range}</span>
      </label>
    `;
  }).join('') || `<div class="empty-state" style="padding:18px;">لا توجد سورة مطابقة للبحث.</div>`;
}

function toggleQuickFillId(mode, id) {
  const set = mode === 'juzs' ? qfSelectedJuzs : qfSelectedSurahs;
  if (set.has(id)) set.delete(id);
  else set.add(id);
  if (mode === 'juzs') renderQuickFillJuzs();
  else renderQuickFillSurahs();
  updateQuickFillSummary();
}

function selectAllQuickFill(mode) {
  if (mode === 'juzs') {
    JUZS.forEach(j => qfSelectedJuzs.add(j.id));
    renderQuickFillJuzs();
  } else {
    SURAHS.forEach(s => qfSelectedSurahs.add(s.id));
    renderQuickFillSurahs();
  }
  updateQuickFillSummary();
}

function clearQuickFillSelection(mode) {
  if (mode === 'juzs') {
    qfSelectedJuzs.clear();
    renderQuickFillJuzs();
  } else {
    qfSelectedSurahs.clear();
    renderQuickFillSurahs();
  }
  updateQuickFillSummary();
}

function updateQuickFillSummary() {
  const badge = document.getElementById('qfSurahCountBadge');
  if (badge) badge.textContent = qfSelectedSurahs.size > 0 ? `(${qfSelectedSurahs.size})` : '';
  const box = document.getElementById('qfSummaryBox');
  const btn = document.getElementById('qfApplyBtn');
  if (!box || !btn) return;
  const activeSet = qfActiveTab === 'juzs' ? qfSelectedJuzs : qfSelectedSurahs;
  const pages = collectQuickFillPages(qfActiveTab, activeSet);
  const st = document.getElementById('qfStatus')?.value || 'mastered';
  if (!pages.length) {
    box.textContent = qfActiveTab === 'juzs'
      ? 'اختر جزءاً واحداً على الأقل للتطبيق.'
      : 'اختر سورة واحدة على الأقل للتطبيق.';
    btn.disabled = true;
    return;
  }
  const unitCount = activeSet.size;
  const unitWord = qfActiveTab === 'juzs'
    ? (unitCount === 1 ? 'جزء واحد' : unitCount === 2 ? 'جزءان' : unitCount <= 10 ? `${unitCount} أجزاء` : `${unitCount} جزءاً`)
    : (unitCount === 1 ? 'سورة واحدة' : unitCount === 2 ? 'سورتان' : unitCount <= 10 ? `${unitCount} سور` : `${unitCount} سورة`);
  const pageWord = pages.length === 1 ? 'صفحة واحدة' : pages.length === 2 ? 'صفحتان' : pages.length <= 10 ? `${pages.length} صفحات` : `${pages.length} صفحة`;
  box.textContent = `المحدد: ${unitWord} (${pageWord}) → سيتم حفظها كـ «${statusArabic(st)}»`;
  btn.disabled = false;
}

function openQuickFill() {
  if (!isDesktopDrawerMode() && mushafDrawerOpen) closeMushafDrawer();
  qfSelectedJuzs.clear();
  qfSelectedSurahs.clear();
  const sInput = document.getElementById('qfSurahSearch');
  if (sInput) sInput.value = '';
  setQuickFillTab('juzs');
  document.getElementById('quickFillModal').classList.add('open');
}
function closeQuickFill() { document.getElementById('quickFillModal').classList.remove('open'); }

function applyMultiQuickFill() {
  const activeSet = qfActiveTab === 'juzs' ? qfSelectedJuzs : qfSelectedSurahs;
  const pages = collectQuickFillPages(qfActiveTab, activeSet);
  if (!pages.length) return;
  const before = JSON.stringify(state);
  const wasFresh = !isDemoMode && getUnitStats(1, 604).memorized === 0;
  const st = document.getElementById('qfStatus')?.value || 'mastered';
  const revDate = (st === 'none' || wasFresh) ? '' : todayStr();
  pages.forEach(p => {
    const cur = getPage(p);
    const patch = { status: st, lastReviewed: revDate };
    if (cur.status !== st) {
      patch.prevStatus = cur.status || 'none';
      patch.prevLastReviewed = cur.lastReviewed || '';
    }
    setPageData(p, patch, false, true);
  });
  saveState();
  const unitCount = activeSet.size;
  const label = qfActiveTab === 'juzs'
    ? (unitCount === 1 ? JUZS.find(j => j.id === [...activeSet][0])?.name || 'جزء واحد' : `${unitCount} أجزاء`)
    : (unitCount === 1 ? `سورة ${SURAHS.find(s => s.id === [...activeSet][0])?.name || ''}` : `${unitCount} سور`);
  if (wasFresh && st !== 'none') {
    onboardingDoneLabel = label;
    onboardingFirstPage = pages[0];
  }
  closeQuickFill();
  renderAll();
  if (readerPage) syncReaderHeader();
  toastWithUndo(`تم تحديث ${label} (${pages.length} صفحة) إلى «${statusArabic(st)}»`, before);
}

function applyPresetRange(startP, endP, label) {
  const before = JSON.stringify(state);
  const wasFresh = !isDemoMode && getUnitStats(1, 604).memorized === 0;
  const revDate = wasFresh ? '' : todayStr();
  for (let p = startP; p <= endP; p++) {
    const cur = getPage(p);
    if (cur.status === 'none') {
      setPageData(p, { status: 'mastered', lastReviewed: revDate, prevStatus: 'none', prevLastReviewed: '' }, false, true);
    }
  }
  saveState();
  if (wasFresh) {
    onboardingDoneLabel = label;
    onboardingFirstPage = startP;
  }
  closeQuickFill();
  renderAll();
  toastWithUndo(`تمت تعبئة ${label} كـ «متقن»`, before);
}

function applyPreset110() {
  const before = JSON.stringify(state);
  const wasFresh = !isDemoMode && getUnitStats(1, 604).memorized === 0;
  const revDate = wasFresh ? '' : todayStr();
  const p1 = getPage(1);
  if (p1.status === 'none') {
    setPageData(1, { status: 'mastered', lastReviewed: revDate, prevStatus: 'none', prevLastReviewed: '' }, false, true);
  }
  for (let p = 128; p <= 604; p++) {
    const cur = getPage(p);
    if (cur.status === 'none') {
      setPageData(p, { status: 'mastered', lastReviewed: revDate, prevStatus: 'none', prevLastReviewed: '' }, false, true);
    }
  }
  saveState();
  if (wasFresh) {
    onboardingDoneLabel = '110 سور';
    onboardingFirstPage = 1;
  }
  closeQuickFill();
  renderAll();
  toastWithUndo('تمت تعبئة 110 سور كـ «متقن»', before);
}

function applyCustomRange() {
  const before = JSON.stringify(state);
  const wasFresh = !isDemoMode && getUnitStats(1, 604).memorized === 0;
  let a = parseInt(document.getElementById('qfFrom').value, 10);
  let b = parseInt(document.getElementById('qfTo').value, 10);
  if (a > b) [a, b] = [b, a];
  const st = document.getElementById('qfStatus').value;
  const revDate = (st === 'none' || wasFresh) ? '' : todayStr();
  const startP = SURAHS[a - 1].start;
  const endP = SURAHS[b - 1].end;
  for (let p = startP; p <= endP; p++) {
    const cur = getPage(p);
    const patch = { status: st, lastReviewed: revDate };
    if (cur.status !== st) {
      patch.prevStatus = cur.status || 'none';
      patch.prevLastReviewed = cur.lastReviewed || '';
    }
    setPageData(p, patch, false, true);
  }
  saveState();
  if (wasFresh && st !== 'none') {
    onboardingDoneLabel = a === b ? `سورة ${SURAHS[a - 1].name}` : `من ${SURAHS[a - 1].name} إلى ${SURAHS[b - 1].name}`;
    onboardingFirstPage = startP;
  }
  closeQuickFill();
  renderAll();
  toastWithUndo(`تم تطبيق الحالة على الصفحات ${startP} – ${endP}`, before);
}

// ========================
// 9. SMART REVIEW WIRD
// ========================
function updateSettings() {
  state.settings.dailyTarget = clampSettingInt(document.getElementById('dailyTargetInput').value, 1, 100, 10);
  state.settings.staleDays = clampSettingInt(document.getElementById('staleDaysInput').value, 3, 120, 30);
  saveState();
  renderGlobalStats();
  renderReview();
}

function applyBacklogSpread(days) {
  const queue = buildReviewQueue();
  const target = state.settings.dailyTarget || 10;
  if (!queue.length) return;
  const before = JSON.stringify(state);
  const plan = buildBacklogSpreadPlan(queue, target, days, todayStr());
  state.reviewDeferrals = {
    ...pruneExpiredDeferrals(state.reviewDeferrals, todayStr()),
    ...plan.deferrals
  };
  saveState();
  renderGlobalStats();
  renderReview();
  haptic(12);
  toastWithUndo(`تم توزيع ${plan.deferredCount} صفحة بهدوء على ${days} أيام — ورد اليوم ${plan.keepTodayCount} صفحات`, before);
}

function clearReviewDeferrals() {
  const before = JSON.stringify(state);
  state.reviewDeferrals = {};
  saveState();
  renderGlobalStats();
  renderReview();
  toastWithUndo('تم إلغاء التوزيع المؤقت واستعادة جميع الصفحات المستحقة', before);
}

// ========================
// TARGET-DATE KHATMAH / REVISION PLANNER («مخطط الختمة»)
// ========================
let khatmahEditing = false;
let khatmahDraftScope = 'memorized';

function renderKhatmahPlanner() {
  const body = document.getElementById('khatmahPlannerBody');
  const pill = document.getElementById('khatmahSummaryPill');
  const fold = document.getElementById('khatmahPlannerFold');
  if (!body) return;

  const plan = state.khatmahPlan;
  const memCount = getUnitStats(1, 604).memorized;

  if (plan && !khatmahEditing) {
    const pace = calculateKhatmahPace(plan, todayStr());
    if (pace) {
      const statusTxt = pace.status === 'completed'
        ? 'أتممت الختمة ما شاء الله ✓'
        : pace.status === 'ahead'
          ? `سابق الجدول بـ ${pace.delta} صفحات`
          : pace.status === 'behind'
            ? `متأخر بـ ${Math.abs(pace.delta)} صفحات`
            : 'على المسار الصحيح';
      const statusCls = pace.status === 'completed' ? 'is-completed'
        : pace.status === 'ahead' ? 'is-ahead'
          : pace.status === 'behind' ? 'is-behind' : 'is-ontrack';

      if (pill) {
        pill.style.display = 'inline-flex';
        pill.textContent = pace.status === 'completed'
          ? 'مكتملة ✓'
          : `${pace.pagesPerDay} ص/يوم · ${statusTxt}`;
      }

      const dayWord = pace.daysLeft === 1 ? 'يوم واحد' : pace.daysLeft === 2 ? 'يومان' : pace.daysLeft <= 10 ? `${pace.daysLeft} أيام` : `${pace.daysLeft} يوماً`;
      const currentTarget = state.settings.dailyTarget || 10;
      const showSyncBtn = pace.pagesPerDay > 0 && pace.pagesPerDay !== currentTarget;

      body.innerHTML = `
        <div class="khatmah-active-box">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="khatmah-status-pill ${statusCls}">${statusTxt}</span>
            <span style="font-size:0.76rem;font-weight:700;color:var(--muted);">الموعد: ${escapeHtml(plan.targetDate)}</span>
          </div>
          <div class="seg-bar" style="height:8px;">
            <div class="seg-m" style="width:${pace.pct}%"></div>
          </div>
          <div class="khatmah-stats-row">
            <div class="khatmah-stat-cell">
              <div class="khatmah-stat-val">${pace.reviewedCount} / ${pace.totalPages}</div>
              <div class="khatmah-stat-lbl">صفحة مُراجعة</div>
            </div>
            <div class="khatmah-stat-cell">
              <div class="khatmah-stat-val">${pace.pagesPerDay}</div>
              <div class="khatmah-stat-lbl">صفحة / يومياً</div>
            </div>
            <div class="khatmah-stat-cell">
              <div class="khatmah-stat-val">${dayWord}</div>
              <div class="khatmah-stat-lbl">متبقية</div>
            </div>
          </div>
          <div class="actions-row">
            ${showSyncBtn ? `<button type="button" class="btn btn-primary btn-sm" onclick="syncKhatmahToDailyTarget(${pace.pagesPerDay})">اعتماد (${pace.pagesPerDay}) صفحات كهدف يومي</button>` : ''}
            <button type="button" class="btn btn-outline btn-sm" onclick="editKhatmahPlan()">تعديل الخطة</button>
            <button type="button" class="btn btn-danger btn-sm" onclick="endKhatmahPlan()">إنهاء الخطة</button>
          </div>
        </div>
      `;
      return;
    }
  }

  if (pill) pill.style.display = 'none';
  const minDate = dateAddDays(todayStr(), 1);
  const defaultDate = plan?.targetDate && plan.targetDate >= minDate ? plan.targetDate : dateAddDays(todayStr(), 30);
  khatmahDraftScope = plan?.scope || (memCount > 0 ? 'memorized' : 'all');

  body.innerHTML = `
    <div class="khatmah-form">
      <div>
        <label for="khatmahDateInput" style="font-size:0.8rem;font-weight:700;color:var(--muted);">تاريخ إتمام الختمة أو المراجعة:</label>
        <input type="date" id="khatmahDateInput" class="input" style="width:100%;margin-top:5px;" min="${minDate}" value="${defaultDate}" onchange="updateKhatmahPreview()" />
      </div>
      <div class="khatmah-chips">
        <button type="button" class="khatmah-chip" onclick="setKhatmahQuickDays(14)">14 يوماً</button>
        <button type="button" class="khatmah-chip" onclick="setKhatmahQuickDays(30)">30 يوماً</button>
        <button type="button" class="khatmah-chip" onclick="setKhatmahQuickDays(60)">60 يوماً</button>
      </div>
      <div class="khatmah-scope-row">
        <label class="khatmah-scope-opt">
          <input type="radio" name="khatmahScope" value="memorized" ${khatmahDraftScope === 'memorized' ? 'checked' : ''} ${memCount === 0 ? 'disabled' : ''} onchange="setKhatmahScope('memorized')" />
          <span>كل محفوظي الحالي (${memCount} صفحة)</span>
        </label>
        <label class="khatmah-scope-opt">
          <input type="radio" name="khatmahScope" value="all" ${khatmahDraftScope === 'all' ? 'checked' : ''} onchange="setKhatmahScope('all')" />
          <span>المصحف كاملاً (604 صفحة)</span>
        </label>
      </div>
      <div class="khatmah-preview-box" id="khatmahPreviewBox"></div>
      <div class="actions-row">
        <button type="button" class="btn btn-primary" style="flex:1;" onclick="saveKhatmahPlan()">${plan ? 'حفظ تعديل الخطة' : 'ابدأ خطة الختمة'}</button>
        ${plan ? `<button type="button" class="btn btn-outline" onclick="khatmahEditing=false;renderKhatmahPlanner();">إلغاء</button>` : ''}
      </div>
    </div>
  `;
  updateKhatmahPreview();
}

function setKhatmahQuickDays(days) {
  const inp = document.getElementById('khatmahDateInput');
  if (inp) inp.value = dateAddDays(todayStr(), days);
  updateKhatmahPreview();
}

function setKhatmahScope(scope) {
  khatmahDraftScope = scope === 'all' ? 'all' : 'memorized';
  updateKhatmahPreview();
}

function updateKhatmahPreview() {
  const box = document.getElementById('khatmahPreviewBox');
  const inp = document.getElementById('khatmahDateInput');
  if (!box || !inp) return;
  const targetDate = inp.value;
  const memCount = getUnitStats(1, 604).memorized;
  const totalPages = khatmahDraftScope === 'all' ? 604 : Math.max(1, memCount);
  const pace = calculateKhatmahPace({
    startDate: todayStr(),
    targetDate,
    scope: khatmahDraftScope,
    totalPages,
    reviewedPages: []
  }, todayStr());
  if (!pace || targetDate <= todayStr()) {
    box.textContent = 'اختر تاريخاً مستقبلياً لحساب الورد اليومي المطلوب.';
    return;
  }
  box.textContent = `لإتمام ${totalPages} صفحة خلال ${pace.daysLeft} يوماً تحتاج حوالي ${pace.pagesPerDay} صفحة يومياً.`;
}

function saveKhatmahPlan() {
  const inp = document.getElementById('khatmahDateInput');
  const targetDate = inp?.value || '';
  const today = todayStr();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate) || targetDate <= today) {
    return showToast('اختر تاريخاً مستقبلياً صالحاً للختمة');
  }
  const memCount = getUnitStats(1, 604).memorized;
  const scope = (khatmahDraftScope === 'memorized' && memCount > 0) ? 'memorized' : 'all';
  const totalPages = scope === 'all' ? 604 : memCount;
  const existingReviewed = (state.khatmahPlan && khatmahEditing && Array.isArray(state.khatmahPlan.reviewedPages))
    ? state.khatmahPlan.reviewedPages : [];
  state.khatmahPlan = {
    startDate: (state.khatmahPlan && khatmahEditing) ? state.khatmahPlan.startDate : today,
    targetDate,
    scope,
    totalPages,
    reviewedPages: existingReviewed
  };
  khatmahEditing = false;
  saveState();
  renderKhatmahPlanner();
  const fold = document.getElementById('khatmahPlannerFold');
  if (fold) fold.open = false;
  haptic(12);
  showToast('تم تفعيل مخطط الختمة بنجاح ✓');
}

function syncKhatmahToDailyTarget(pagesPerDay) {
  const n = clampSettingInt(pagesPerDay, 1, 100, 10);
  state.settings.dailyTarget = n;
  saveState();
  renderGlobalStats();
  renderReview();
  haptic(10);
  showToast(`تم اعتماد ${n} صفحات كهدف مراجعة يومي ✓`);
}

function editKhatmahPlan() {
  khatmahEditing = true;
  renderKhatmahPlanner();
  const fold = document.getElementById('khatmahPlannerFold');
  if (fold) fold.open = true;
}

function endKhatmahPlan() {
  const before = JSON.stringify(state);
  state.khatmahPlan = null;
  khatmahEditing = false;
  saveState();
  renderKhatmahPlanner();
  toastWithUndo('تم إنهاء خطة الختمة', before);
}

let reviewListLimit = 20;
let _lastReviewQueue = [];
let _lastReviewMutMap = null;

function buildReviewQueueCardsHtml(slice, mutMap) {
  return slice.map(({ p, pd, reason, bms }) => {
    const mutCount = mutMap[p] || 0;
    return `
      <div class="list-item">
        <div class="list-item-head">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <b>${pageLabel(p)}</b>
            <span class="tag ${pd.status==='weak'?'tag-w':pd.status==='shaky'?'tag-s':bms?'tag-b':'tag-o'}">${reason}</span>
          </div>
          <button type="button" class="btn btn-primary btn-sm" onclick="startWirdSession(${p})">اقرأ الصفحة</button>
        </div>
        ${pd.note ? `<div style="font-size:0.8rem;color:var(--muted);">ملاحظة: ${escapeHtml(pd.note)}</div>` : ''}
        ${mutCount ? `<div style="font-size:0.78rem;color:var(--primary);font-weight:700;">مرتبطة بـ ${mutCount} متشابه</div>` : ''}
        <div class="grade-row">
          ${buildRatingButtonsHtml('quickReviewGrade', String(p), '')}
        </div>
      </div>
    `;
  }).join('');
}

function loadMoreReviewQueue() {
  const container = document.getElementById('reviewQueueList');
  if (!container || !_lastReviewQueue.length) return;
  const prevLimit = reviewListLimit;
  reviewListLimit += 20;
  const nextSlice = _lastReviewQueue.slice(prevLimit, reviewListLimit);
  const moreBtnWrap = container.querySelector('.review-more-wrap');
  if (moreBtnWrap) moreBtnWrap.remove();
  if (nextSlice.length) {
    container.insertAdjacentHTML('beforeend', buildReviewQueueCardsHtml(nextSlice, _lastReviewMutMap || {}));
  }
  const rem = _lastReviewQueue.length - reviewListLimit;
  if (rem > 0) {
    container.insertAdjacentHTML('beforeend', `
      <div class="review-more-wrap" style="text-align:center;margin-top:8px;">
        <button type="button" class="btn btn-outline" onclick="loadMoreReviewQueue()">عرض المزيد (+${Math.min(20, rem)} · متبقي ${rem})</button>
      </div>
    `);
  }
}

function renderReview(resetLimit = false) {
  if (resetLimit) reviewListLimit = 20;
  document.getElementById('dailyTargetInput').value = state.settings.dailyTarget || 10;
  document.getElementById('staleDaysInput').value = state.settings.staleDays || 30;

  const t = todayStr();
  // Auto-prune expired deferrals silently
  state.reviewDeferrals = pruneExpiredDeferrals(state.reviewDeferrals, t);
  const activeDeferralCount = Object.keys(state.reviewDeferrals).length;

  const doneToday = (state.dailyLog[t] || []).length;
  const target = state.settings.dailyTarget || 10;
  document.getElementById('reviewDoneBadge').textContent = `أنجزت اليوم: ${doneToday} / ${target} صفحة`;
  document.getElementById('dailyProgressBar').style.width = Math.min(100, Math.round(doneToday / target * 100)) + '%';

  const defNotice = document.getElementById('reviewDeferralNotice');
  if (defNotice) {
    defNotice.innerHTML = activeDeferralCount > 0 ? `
      <div class="deferral-active-row">
        <span>التوزيع المؤقت نشط (${activeDeferralCount} صفحة موزّعة على الأيام القادمة)</span>
        <button type="button" class="btn btn-outline btn-sm" onclick="clearReviewDeferrals()">إلغاء التوزيع المؤقت</button>
      </div>
    ` : '';
  }

  renderKhatmahPlanner();

  const mutMap = getMutashabihatCountMap();
  const queue = buildReviewQueue();
  _lastReviewQueue = queue;
  _lastReviewMutMap = mutMap;

  // Feature 1: Continuous Wird Session CTA
  const wirdWrap = document.getElementById('reviewWirdStartWrap');
  if (wirdWrap) {
    if (queue.length > 0) {
      const remainingTarget = doneToday < target ? (target - doneToday) : target;
      const sessionCount = Math.min(queue.length, Math.max(1, remainingTarget));
      const pWord = sessionCount === 1 ? 'صفحة واحدة' : sessionCount === 2 ? 'صفحتان' : sessionCount <= 10 ? `${sessionCount} صفحات` : `${sessionCount} صفحة`;
      wirdWrap.innerHTML = `
        <button type="button" class="btn btn-primary wird-start-cta" id="startWirdSessionBtn" onclick="startWirdSession()">
          <span>ابدأ جلسة الورد في المصحف (${pWord})</span>
          <span aria-hidden="true">←</span>
        </button>
      `;
    } else {
      wirdWrap.innerHTML = '';
    }
  }

  // Feature 2: One-Tap Backlog Relief Card (when dueCount > dailyTarget * 1.5)
  const backlogWrap = document.getElementById('reviewBacklogCard');
  if (backlogWrap) {
    if (queue.length > target * 1.5) {
      backlogWrap.innerHTML = `
        <div class="backlog-relief-card" role="region" aria-label="توزيع التراكم">
          <div class="backlog-relief-title">لديك ${queue.length} صفحة مستحقة — هل تريد توزيعها بهدوء على عدة أيام؟</div>
          <p class="backlog-relief-sub">لا يتغيّر تقييم أي صفحة؛ نُبقي لك ${target} صفحات لليوم ونوزّع البقية تلقائياً.</p>
          <div class="backlog-relief-actions">
            <button type="button" class="btn btn-gold btn-sm" onclick="applyBacklogSpread(5)">وزّعها على 5 أيام</button>
            <button type="button" class="btn btn-outline btn-sm" onclick="applyBacklogSpread(7)">وزّعها على 7 أيام</button>
          </div>
        </div>
      `;
    } else {
      backlogWrap.innerHTML = '';
    }
  }

  const gb = document.getElementById('reviewGoalBanner');
  if (gb) {
    gb.innerHTML = doneToday >= target ? `
      <div class="goal-celebration">
        <div>
          <h3>ما شاء الله! أتممت وردك اليومي (${doneToday} / ${target} صفحة)</h3>
          <p>بارك الله في حفظك ووقتك. يمكنك الاستمرار في التثبيت أو الانتقال إلى «اختبرني».</p>
        </div>
        <button type="button" class="btn btn-soft btn-sm" onclick="switchTab('quiz')">اختبر حفظك الآن</button>
      </div>
    ` : '';
  }

  const visibleCount = Math.min(queue.length, Math.max(20, reviewListLimit));
  const top = queue.slice(0, visibleCount);
  const container = document.getElementById('reviewQueueList');
  dirtyTabs.review = false;

  if (getUnitStats(1, 604).memorized === 0) {
    container.innerHTML = `<div class="card empty-state">حدّد ما تحفظه أولاً، وسيظهر وردك هنا كل يوم.<div style="margin-top:12px;"><button type="button" class="btn btn-primary" onclick="openQuickFill()">حدّد محفوظك</button></div></div>`;
    return;
  }
  if (!top.length) {
    container.innerHTML = `<div class="card empty-state"><div style="font-weight:800;font-size:0.95rem;color:var(--text);margin-bottom:4px;">أنهيت مراجعتك لليوم</div><p class="help-text">كل صفحاتك مثبّتة ولا توجد صفحات متأخرة اليوم.</p><div style="margin-top:12px;"><button type="button" class="btn btn-primary btn-sm" onclick="switchTab('quiz')">اختبر حفظك الآن</button></div></div>`;
    return;
  }

  const rem = queue.length - top.length;
  container.innerHTML = buildReviewQueueCardsHtml(top, mutMap) + (rem > 0 ? `
    <div class="review-more-wrap" style="text-align:center;margin-top:8px;">
      <button type="button" class="btn btn-outline" onclick="loadMoreReviewQueue()">عرض المزيد (+${Math.min(20, rem)} · متبقي ${rem})</button>
    </div>
  ` : '');
}

function quickReviewGrade(p, st) {
  haptic(10);
  const snap = snapshotPage(p);
  const prevStatus = snap.data ? (snap.data.status || 'none') : 'none';
  setPageData(p, {
    status: st,
    lastReviewed: todayStr(),
    prevStatus: prevStatus !== st ? prevStatus : (snap.data?.prevStatus || 'none'),
    prevLastReviewed: prevStatus !== st ? (snap.data?.lastReviewed || '') : (snap.data?.prevLastReviewed || '')
  }, true);
  renderGlobalStats();
  renderReview();
  showToast(`تم تحديث صفحة ${p} إلى «${statusArabic(st)}»`, () => {
    restorePageSnapshot(snap);
    renderGlobalStats();
    renderReview();
    showToast(`تم التراجع عن تعديل ص ${p}`);
  });
}

// ========================
// 10. SMART EXAMINER (QUIZ)
// ========================
function onQuizScopeChange() {
  const scope = document.getElementById('quizScope').value;
  const wrap = document.getElementById('quizUnitWrap');
  const lbl = document.getElementById('quizUnitLabel');
  const sSel = document.getElementById('quizSurahSelect');
  const jSel = document.getElementById('quizJuzSelect');
  if (!wrap) return;
  if (scope === 'surah') {
    wrap.style.display = 'block';
    lbl.textContent = 'اختر السورة للاختبار:';
    lbl.setAttribute('for', 'quizSurahSelect');
    sSel.style.display = 'block';
    jSel.style.display = 'none';
  } else if (scope === 'juz') {
    wrap.style.display = 'block';
    lbl.textContent = 'اختر الجزء للاختبار:';
    lbl.setAttribute('for', 'quizJuzSelect');
    sSel.style.display = 'none';
    jSel.style.display = 'block';
  } else {
    wrap.style.display = 'none';
  }
  syncQuizSetupUI();
}

function setQuizShowSurah(show) {
  quizShowSurah = Boolean(show);
  const cb = document.getElementById('quizShowSurahToggle');
  if (cb) cb.checked = quizShowSurah;
  if (quizState) renderQuizCard();
}

function setQuizMode(mode) {
  const normalized = (mode === 'ayah') ? 'passage' : (mode === 'pageturn' ? 'bridges' : mode);
  quizMode = normalized;
  const map = {
    passage: 'qModePassage',
    bridges: 'qModeBridges',
    cleanup: 'qModeCleanup',
    pages: 'qModePages',
    mutashabihat: 'qModeMutashabihat',
    endings: 'qModeEndings'
  };
  Object.entries(map).forEach(([k, id]) => {
    const el = document.getElementById(id);
    if (el) {
      const isAct = k === normalized;
      el.classList.toggle('active', isAct);
      el.setAttribute('aria-checked', isAct ? 'true' : 'false');
      el.setAttribute('tabindex', isAct ? '0' : '-1');
    }
  });
  syncQuizSetupUI();
}

function syncQuizSurahOptionsForMode() {
  const qs = document.getElementById('quizSurahSelect');
  if (!qs) return;
  const isBridges = quizMode === 'bridges';
  for (let i = 0; i < qs.options.length; i++) {
    const opt = qs.options[i];
    const s = SURAHS.find(x => x.id === Number(opt.value));
    if (!s) continue;
    const baseLabel = `${s.id}. سورة ${s.name} (ص ${s.start}${s.end > s.start ? '–' + s.end : ''})`;
    const single = isSinglePageSurah(s);
    opt.disabled = isBridges && single;
    opt.textContent = (isBridges && single) ? `${baseLabel} — صفحة واحدة` : baseLabel;
  }
  if (isBridges) {
    const curS = SURAHS.find(x => x.id === Number(qs.value));
    if (isSinglePageSurah(curS)) qs.value = '2';
  }
}

function syncQuizSetupUI() {
  const optWrap = document.getElementById('quizOptionsWrap');
  const surahRow = document.getElementById('quizSurahToggleRow');
  const noticeEl = document.getElementById('quizCleanupNotice');
  const startBtn = document.getElementById('quizStartBtn');
  const countLbl = document.getElementById('quizCountLabel');
  const descEl = document.getElementById('quizModeDesc');
  if (!descEl) return;

  const isCleanup = quizMode === 'cleanup';
  const isBridges = quizMode === 'bridges';
  const isPassage = quizMode === 'passage';
  const isMut = quizMode === 'mutashabihat';
  const isEndings = quizMode === 'endings';
  syncQuizSurahOptionsForMode();

  if (optWrap) optWrap.style.display = isCleanup ? 'none' : 'block';
  if (surahRow) surahRow.style.display = (isPassage || isBridges || isEndings) ? 'flex' : 'none';
  const radarQuizRow = document.getElementById('quizIncludeRadarRow');
  const radarQuizChk = document.getElementById('quizIncludeRadarToggle');
  if (radarQuizRow) radarQuizRow.style.display = isMut ? 'flex' : 'none';
  if (radarQuizChk) radarQuizChk.checked = state.settings.quizIncludeRadar !== false;

  if (countLbl) {
    countLbl.textContent = isPassage
      ? 'عدد المقاطع في الاختبار'
      : isBridges
        ? 'عدد الجسور في الاختبار'
        : isMut
          ? 'عدد المتشابهات في الاختبار'
          : isEndings
            ? 'عدد الآيات في الاختبار'
            : 'عدد الصفحات في الاختبار';
  }
  descEl.textContent = isPassage
    ? 'يعرض لك بداية آية من محفوظك لتكمل التسميع (~نصف صفحة / 5–6 آيات)، مع دعم الاستمرار للصفحة التالية تلقائياً.'
    : isBridges
      ? 'يعرض آخر آية في صفحة لتسمّع بداية الصفحة التالية، وتتقن أصعب موضع في التلاوة (الانتقال بين الصفحات).'
      : isMut
        ? 'اختبار مركّز للتمييز بين المواضع المتشابهة من متشابهاتك الشخصية والمكتبة، مع مقارنة مباشرة للآيتين والضابط.'
        : isEndings
          ? 'يعرض لك آية من محفوظك ويخفي آخر كلمتين–3 كلمات لتختبر إتقان خواتيم الآيات وتثبيتها.'
          : isCleanup
            ? 'جلسة مركّزة لتثبيت الآيات المعلّمة من القراءة أو وضع المُسمّع أو جسور الصفحات حتى تتقنها وتزيل العلامة.'
            : 'يعرض رقم الصفحة واسم السورة لتسمّعها من ذاكرتك ثم تقيّم إتقانك (يعمل أوفلاين).';

  const bmCount = getBookmarksArray().length;
  const includeRadar = state.settings.quizIncludeRadar !== false;
  const hasAnyMemPages = Object.values(state.pages || {}).some(v => v && v.status && v.status !== 'none');
  const radarExtras = (isMut && includeRadar && radarGraphData)
    ? buildRadarQuizEntries(radarGraphData, state.pages, null, 20)
    : [];
  const mutPreviewPool = isMut
    ? buildMutashabihatQuizQueue(state.mutashabihat, MUTASHABIHAT_LIBRARY, state.pages, null, 20, radarExtras)
    : [];
  const mutHasPotentialRadar = Boolean(isMut && includeRadar && hasAnyMemPages && !radarGraphData);
  if (noticeEl) {
    if (isCleanup && bmCount === 0) {
      noticeEl.style.display = 'block';
      noticeEl.innerHTML = `
        <div class="empty-state" style="padding:14px 8px;">
          <div style="font-weight:800;color:var(--text);margin-bottom:4px;">لا توجد آيات معلّمة حالياً</div>
          <div class="help-text">الآيات التي تعلّمها أثناء القراءة، أو في <b>«وضع المُسمّع»</b>، أو في <b>«جسور الصفحات»</b> ستظهر هنا لتثبيتها وتصفيتها.</div>
        </div>
      `;
    } else if (isMut && mutPreviewPool.length === 0 && !mutHasPotentialRadar) {
      noticeEl.style.display = 'block';
      noticeEl.innerHTML = `
        <div class="empty-state" style="padding:14px 8px;">
          <div style="font-weight:800;color:var(--text);margin-bottom:4px;">لا توجد متشابهات جاهزة للاختبار بعد</div>
          <div class="help-text">حدّد محفوظك أو أضف متشابهات من تبويب «المتشابهات» لتبدأ التمييز بينها.</div>
          <button type="button" class="btn btn-outline btn-sm" style="margin-top:8px;" onclick="switchTab('mutashabihat')">فتح المتشابهات</button>
        </div>
      `;
    } else if (isBridges && buildConsecutiveBridgePairs(state.pages).length === 0 && (document.getElementById('quizScope')?.value !== 'surah' && document.getElementById('quizScope')?.value !== 'juz')) {
      noticeEl.style.display = 'block';
      noticeEl.innerHTML = `
        <div class="empty-state" style="padding:12px 8px;">
          <div style="font-weight:800;color:var(--text);margin-bottom:4px;">تحتاج صفحتين متتاليتين محفوظتين على الأقل</div>
          <div class="help-text">حدّد محفوظك أولاً (أو اختر سورة/جزءاً من النطاق) لتظهر جسور الانتقال بين الصفحات.</div>
        </div>
      `;
    } else {
      noticeEl.style.display = 'none';
      noticeEl.innerHTML = '';
    }
  }

  if (startBtn) {
    if (isCleanup) {
      const w = bmCount === 1 ? 'آية واحدة' : bmCount === 2 ? 'آيتان' : `${bmCount} آيات`;
      startBtn.textContent = bmCount > 0 ? `ابدأ جلسة تنظيف الأخطاء (${w})` : 'لا توجد آيات للتنظيف بعد';
      startBtn.disabled = bmCount === 0;
    } else if (isMut) {
      const canStartMut = mutPreviewPool.length > 0 || mutHasPotentialRadar;
      startBtn.textContent = canStartMut ? 'ابدأ اختبار المتشابهات' : 'أضف متشابهات أولاً';
      startBtn.disabled = !canStartMut;
    } else {
      startBtn.textContent = isBridges ? 'ابدأ جسور الصفحات' : 'ابدأ الاختبار الآن';
      startBtn.disabled = false;
    }
  }
}

// === PURE HELPERS: PAGE BRIDGES & ERROR CLEANING ===
function buildConsecutiveBridgePairs(pagesObj, scopePages = null, bmMap = null) {
  const scopeSet = scopePages ? (scopePages instanceof Set ? scopePages : new Set(scopePages)) : null;
  const pairs = [];
  for (let p = 1; p <= 603; p++) {
    const nextP = p + 1;
    if (scopeSet && (!scopeSet.has(p) || !scopeSet.has(nextP))) continue;
    const d1 = pagesObj?.[String(p)] || pagesObj?.[p];
    const d2 = pagesObj?.[String(nextP)] || pagesObj?.[nextP];
    const s1 = d1?.status || 'none';
    const s2 = d2?.status || 'none';
    if (!scopeSet && (s1 === 'none' || s2 === 'none')) continue;

    let weight = 2;
    let priority = 0; // 2=weak, 1=shaky, 0=mastered/other
    if (s1 === 'weak' || s2 === 'weak') { weight = 12; priority = 2; }
    else if (s1 === 'shaky' || s2 === 'shaky') { weight = 7; priority = 1; }
    else if (bmMap && ((bmMap[p] || 0) > 0 || (bmMap[nextP] || 0) > 0)) { weight = 5; }
    pairs.push({ p, nextP, weight, priority });
  }
  pairs.sort((a, b) => b.priority - a.priority || a.p - b.p);
  return pairs;
}

function buildBridgePrompt(curAyahs, nextAyahs, p, nextP) {
  if (!Array.isArray(curAyahs) || !curAyahs.length || !Array.isArray(nextAyahs) || !nextAyahs.length) return null;
  const lastAyah = curAyahs[curAyahs.length - 1];
  const promptAyahs = (countWords(lastAyah.text) < 4 && curAyahs.length >= 2)
    ? curAyahs.slice(-2)
    : [lastAyah];

  // Show first 2-3 ayahs of page N+1 when fully revealed (cap at 2 if already long)
  const answerAyahs = [];
  let words = 0;
  for (let i = 0; i < Math.min(3, nextAyahs.length); i++) {
    const a = nextAyahs[i];
    if (answerAyahs.length >= 2 && words >= 36) break;
    answerAyahs.push(a);
    words += countWords(a.text);
  }
  return {
    p,
    nextP,
    promptAyahs,
    answerAyahs,
    openingAyah: answerAyahs[0]
  };
}

function applyErrorCleaningOutcome(bookmark, passed, threshold = 2) {
  const prev = Math.max(0, Number(bookmark?.cleanStreak) || 0);
  if (!passed) return { nextStreak: 0, graduated: false };
  const nextStreak = prev + 1;
  return { nextStreak, graduated: nextStreak >= threshold };
}

function countWords(text) {
  const s = String(text || '').trim();
  return s ? s.split(/\s+/).length : 0;
}

function extractAyahOpening(text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { opening: '', rest: '', totalWords: 0 };
  let take;
  if (words.length <= 2) take = 1;
  else if (words.length <= 4) take = 2;
  else if (words.length <= 7) take = 3;
  else if (words.length <= 12) take = 4;
  else take = 5;
  return {
    opening: words.slice(0, take).join(' '),
    rest: words.slice(take).join(' '),
    totalWords: words.length
  };
}

// Pure passage builder (~half a Mushaf page / 5-6 ayahs), seamlessly spanning page N -> N+1 only when N+1 is memorized
function buildRecitationPassage(pageAyahsMap, startPage, memorizedPages, options = {}) {
  const memSet = memorizedPages instanceof Set ? memorizedPages : new Set(memorizedPages || []);
  const rawCur = Array.isArray(pageAyahsMap?.[startPage]) ? pageAyahsMap[startPage] : [];
  if (!rawCur.length) return null;

  const curAyahs = rawCur.map(a => ({ ...a, page: startPage }));
  const nextPage = startPage + 1;
  const rawNext = (startPage < 604 && memSet.has(nextPage) && Array.isArray(pageAyahsMap?.[nextPage]))
    ? pageAyahsMap[nextPage]
    : [];
  const canCrossNext = rawNext.length > 0;
  const nextAyahs = canCrossNext ? rawNext.map(a => ({ ...a, page: nextPage })) : [];
  const stream = canCrossNext ? [...curAyahs, ...nextAyahs] : curAyahs;

  const targetMinWords = options.targetMinWords ?? 60;
  const targetMaxWords = options.targetMaxWords ?? 85;
  const targetAyahs = options.targetAyahs ?? 5;
  const maxAyahs = options.maxAyahs ?? 8;
  const rand = typeof options.randomFn === 'function' ? options.randomFn : Math.random;

  // Determine start index inside startPage
  let startIdx;
  if (Number.isInteger(options.preferredStartIndex)) {
    startIdx = Math.max(0, Math.min(curAyahs.length - 1, options.preferredStartIndex));
  } else {
    let candidates = [];
    for (let i = 0; i < curAyahs.length; i++) {
      const remAyahs = stream.length - i;
      const wFirst = countWords(curAyahs[i].text);
      if (wFirst <= 1 && curAyahs.length > 1) continue;
      if (!canCrossNext && remAyahs < 3 && curAyahs.length >= 4) {
        let remWords = 0;
        for (let k = i; k < stream.length; k++) remWords += countWords(stream[k].text);
        if (remWords < 45) continue;
      }
      candidates.push(i);
    }
    if (!candidates.length) {
      for (let i = 0; i < curAyahs.length; i++) candidates.push(i);
    }
    startIdx = candidates[Math.floor(rand() * candidates.length)];
  }

  // Boundary guard: if !canCrossNext and startIdx leaves too little text at page end, shift slightly earlier on startPage
  if (!canCrossNext && !options.strictStartIndex && startIdx > 0) {
    while (startIdx > 0) {
      const remCount = curAyahs.length - startIdx;
      let remWords = 0;
      for (let k = startIdx; k < curAyahs.length; k++) remWords += countWords(curAyahs[k].text);
      if (remCount >= 3 || remWords >= 45) break;
      startIdx--;
    }
  }

  // Collect continuous passage of ~5-6 ayahs or ~60-85 words (~half a Mushaf page)
  const passageAyahs = [];
  let totalWords = 0;
  for (let i = startIdx; i < stream.length; i++) {
    const a = stream[i];
    const w = countWords(a.text);
    if (passageAyahs.length > 0) {
      if (passageAyahs.length >= maxAyahs) break;
      if (passageAyahs.length >= 2 && totalWords >= targetMaxWords) break;
      if (passageAyahs.length === 1 && totalWords >= targetMaxWords) break;
      if (passageAyahs.length >= targetAyahs && totalWords >= targetMinWords) break;
      if (passageAyahs.length >= 2 && totalWords >= targetMinWords && totalWords + w > targetMaxWords + 35) break;
    }
    passageAyahs.push(a);
    totalWords += w;
  }

  const pagesSpanned = [...new Set(passageAyahs.map(a => a.page))];
  const surahNames = [...new Set(passageAyahs.map(a => a.surahName).filter(Boolean))];
  const opening = extractAyahOpening(passageAyahs[0].text);

  return {
    startPage,
    endPage: pagesSpanned[pagesSpanned.length - 1],
    pagesSpanned,
    crossesPage: pagesSpanned.length > 1,
    opening,
    passageAyahs,
    ayahCount: passageAyahs.length,
    totalWords,
    surahNames,
    startIndexInPage: startIdx
  };
}

function getQuizScopeAllowedPages(scope) {
  const allowed = new Set();
  if (scope === 'surah' || scope === 'juz') {
    const unitId = parseInt(document.getElementById(scope === 'surah' ? 'quizSurahSelect' : 'quizJuzSelect')?.value, 10);
    const unit = scope === 'surah' ? SURAHS.find(s => s.id === unitId) : JUZS.find(j => j.id === unitId);
    if (unit) {
      for (let p = unit.start; p <= unit.end; p++) allowed.add(p);
    }
  } else {
    for (let p = 1; p <= 604; p++) {
      if (getPage(p).status !== 'none') allowed.add(p);
    }
  }
  return allowed;
}

function startErrorCleaningSession() {
  const bms = getBookmarksArray().sort((a, b) =>
    ((Number(a.cleanStreak) || 0) - (Number(b.cleanStreak) || 0)) ||
    (a.page - b.page) || (a.surah - b.surah) || (a.ayah - b.ayah)
  );
  switchTab('quiz');
  setQuizMode('cleanup');
  if (!bms.length) {
    resetQuiz();
    showToast('لا توجد آيات معلّمة للتنظيف حالياً');
    return;
  }
  quizState = {
    mode: 'cleanup',
    pages: [],
    cleanupQueue: bms.map(b => b.key),
    index: 0,
    results: [],
    cleanupQ: null,
    cleanupRevealed: false,
    cleanupGraduating: false,
    cleanupLoading: false,
    cleanupCleanedCount: 0,
    cleanupKeptCount: 0,
    cleanupRetryCount: 0
  };
  document.getElementById('quizSetupCard').style.display = 'none';
  document.getElementById('quizStage').style.display = 'block';
  const qHint = document.getElementById('hint-quiz');
  if (qHint) qHint.style.display = 'none';
  syncWakeLock();
  loadCleanupQuestion();
}

async function loadCleanupQuestion() {
  stopAudioPlayback();
  if (!quizState || quizState.mode !== 'cleanup') return;
  while (quizState.index < quizState.cleanupQueue.length && !state.ayahBookmarks[quizState.cleanupQueue[quizState.index]]) {
    quizState.index++;
  }
  if (quizState.index >= quizState.cleanupQueue.length) {
    renderQuizCard();
    return;
  }
  const key = quizState.cleanupQueue[quizState.index];
  const bm = state.ayahBookmarks[key];
  quizState.cleanupRevealed = false;
  quizState.cleanupGraduating = false;
  quizState.cleanupLoading = true;
  quizState.cleanupQ = { bm, prevAyah: null, openingCue: extractAyahOpening(bm.text || '') };
  renderQuizCard();

  // Try to load previous ayah on the same page/Surah (bundled 604-page offline-first)
  try {
    const ayahs = await fetchQuranPage(bm.page).catch(() => null);
    if (!quizState || quizState.mode !== 'cleanup' || quizState.cleanupQueue[quizState.index] !== key) return;
    let prevAyah = null;
    if (Array.isArray(ayahs) && ayahs.length) {
      const idx = ayahs.findIndex(a => a.key === key);
      if (idx > 0 && ayahs[idx - 1].surah === bm.surah) {
        prevAyah = ayahs[idx - 1];
      }
      if (!bm.text && idx >= 0 && ayahs[idx].text) {
        bm.text = ayahs[idx].text;
      }
    }
    quizState.cleanupQ = { bm, prevAyah, openingCue: extractAyahOpening(bm.text || '') };
    quizState.cleanupLoading = false;
    renderQuizCard();
  } catch {
    if (!quizState || quizState.mode !== 'cleanup') return;
    quizState.cleanupLoading = false;
    renderQuizCard();
  }
}

function revealCleanupAyah() {
  if (!quizState || quizState.mode !== 'cleanup') return;
  quizState.cleanupRevealed = true;
  haptic(8);
  renderQuizCard();
}

function gradeCleanupAyah(passed) {
  if (!quizState || quizState.mode !== 'cleanup' || !quizState.cleanupQ) return;
  stopAudioPlayback();
  const key = quizState.cleanupQ.bm.key;
  const bm = state.ayahBookmarks[key];
  if (!bm) {
    quizState.index++;
    loadCleanupQuestion();
    return;
  }
  const outcome = applyErrorCleaningOutcome(bm, passed, 2);
  bm.cleanStreak = outcome.nextStreak;
  bm.updatedAt = todayStr();
  saveState();
  haptic(passed ? 12 : 18);

  if (outcome.graduated) {
    quizState.cleanupGraduating = true;
    renderGlobalStats();
    renderQuizCard();
    return;
  }

  if (!passed) quizState.cleanupRetryCount++;
  quizState.index++;
  renderGlobalStats();
  loadCleanupQuestion();
}

function graduateCleanupAyah(removeFlag) {
  if (!quizState || quizState.mode !== 'cleanup' || !quizState.cleanupQ) return;
  stopAudioPlayback();
  const key = quizState.cleanupQ.bm.key;
  const before = JSON.stringify(state);
  if (removeFlag) {
    delete state.ayahBookmarks[key];
    quizState.cleanupCleanedCount++;
    saveState();
    toastWithUndo('ما شاء الله! تمت إزالة العلامة بعد التثبيت', before);
  } else {
    if (state.ayahBookmarks[key]) {
      state.ayahBookmarks[key].cleanStreak = 0;
      state.ayahBookmarks[key].updatedAt = todayStr();
    }
    quizState.cleanupKeptCount++;
    saveState();
    showToast('أُبقيت الآية للمراجعة لاحقاً');
  }
  quizState.cleanupGraduating = false;
  quizState.index++;
  renderGlobalStats();
  loadCleanupQuestion();
}

function buildMutashabihatQuizQueue(personalList = [], libraryList = [], pagesMap = {}, scopeSet = null, count = 10, radarEntries = []) {
  const rankMap = { confused: 0, review: 1, undefined: 2, '': 2, solid: 3 };
  const inScope = (p1, p2) => !scopeSet || scopeSet.has(p1) || scopeSet.has(p2);
  const isMem = p => {
    const st = pagesMap?.[p]?.status;
    return Boolean(st && st !== 'none');
  };
  const hasAnyMem = Object.values(pagesMap || {}).some(v => v && v.status && v.status !== 'none');

  const seenPairs = new Set();
  const pairSig = (p1, p2, k1, k2) => (k1 && k2) ? [k1, k2].sort().join('|') : `${Math.min(p1, p2)}-${Math.max(p1, p2)}`;

  const personal = (Array.isArray(personalList) ? personalList : [])
    .filter(m => m && isPageNumber(m.p1) && isPageNumber(m.p2) && inScope(m.p1, m.p2))
    .map(m => ({
      id: m.id,
      source: 'personal',
      p1: Number(m.p1),
      p2: Number(m.p2),
      ayah1Key: m.ayah1Key || '',
      ayah2Key: m.ayah2Key || '',
      note: m.note || '',
      masteryStatus: m.masteryStatus || '',
      streak: Number(m.streak) || 0
    }))
    .sort((a, b) => (rankMap[a.masteryStatus] ?? 2) - (rankMap[b.masteryStatus] ?? 2));

  const queue = [];
  personal.forEach(item => {
    const sig = pairSig(item.p1, item.p2, item.ayah1Key, item.ayah2Key);
    if (!seenPairs.has(sig)) {
      seenPairs.add(sig);
      queue.push(item);
    }
  });

  // Supplement with curated library items matching memorized pages (or scope)
  const libFiltered = (Array.isArray(libraryList) ? libraryList : []).filter(m => {
    if (!inScope(m.p1, m.p2)) return false;
    if (scopeSet) return true;
    return hasAnyMem ? (isMem(m.p1) || isMem(m.p2)) : false;
  });

  libFiltered.forEach((m, idx) => {
    const sig = pairSig(m.p1, m.p2, '', '');
    if (seenPairs.has(sig)) return;
    seenPairs.add(sig);
    queue.push({
      id: `lib_${idx}_${m.p1}_${m.p2}`,
      source: 'library',
      p1: Number(m.p1),
      p2: Number(m.p2),
      ayah1Key: '',
      ayah2Key: '',
      note: m.note || '',
      masteryStatus: '',
      streak: 0
    });
  });

  // Supplement with high-signal offline Radar pairs (diff & exact traps) when enabled
  if (Array.isArray(radarEntries) && radarEntries.length) {
    radarEntries.forEach(r => {
      if (!r || !isPageNumber(r.p1) || !isPageNumber(r.p2) || !inScope(r.p1, r.p2)) return;
      const sig = pairSig(r.p1, r.p2, r.ayah1Key, r.ayah2Key);
      if (seenPairs.has(sig)) return;
      seenPairs.add(sig);
      queue.push({
        id: r.id || `radar_${r.ayah1Key}_${r.ayah2Key}`,
        source: 'radar',
        p1: Number(r.p1),
        p2: Number(r.p2),
        ayah1Key: r.ayah1Key || '',
        ayah2Key: r.ayah2Key || '',
        radarType: r.radarType || 'diff',
        spanA: r.spanA || null,
        spanB: r.spanB || null,
        note: r.note || '',
        masteryStatus: '',
        streak: 0
      });
    });
  }

  return queue.slice(0, Math.max(1, Number(count) || 10));
}

function startQuiz() {
  if (quizMode === 'cleanup') {
    startErrorCleaningSession();
    return;
  }

  const count = parseInt(document.getElementById('quizCount').value, 10) || 5;
  const scope = document.getElementById('quizScope').value;
  const bmMap = getBookmarksCountMap();

  if (quizMode === 'mutashabihat') {
    startMutashabihatQuiz(count, scope);
    return;
  }
  if (quizMode === 'endings') {
    startEndingsQuiz(count, scope);
    return;
  }

  if (quizMode === 'bridges') {
    let scopeSet = null;
    if (scope === 'surah' || scope === 'juz') {
      const unitId = parseInt(document.getElementById(scope === 'surah' ? 'quizSurahSelect' : 'quizJuzSelect').value, 10);
      const unit = scope === 'surah' ? SURAHS.find(s => s.id === unitId) : JUZS.find(j => j.id === unitId);
      if (!unit) return showToast('اختر نطاقاً صالحاً');
      if (scope === 'surah' && isSinglePageSurah(unit)) {
        return showToast('هذه السورة في صفحة واحدة فقط — اختر سورة من صفحتين فأكثر أو جزءاً');
      }
      scopeSet = new Set();
      for (let p = unit.start; p <= unit.end; p++) scopeSet.add(p);
    }

    let pairs = buildConsecutiveBridgePairs(state.pages, scopeSet, bmMap);
    if (scope === 'weakShaky') {
      pairs = pairs.filter(pair => pair.priority >= 1);
    } else if (scope === 'bookmarked') {
      pairs = pairs.filter(pair => (bmMap[pair.p] || 0) > 0 || (bmMap[pair.nextP] || 0) > 0);
    }

    if (!pairs.length) {
      syncQuizSetupUI();
      return showToast('تحتاج صفحتين متتاليتين محفوظتين على الأقل لجسور الصفحات');
    }

    // Prioritize weak/shaky pairs first, then weighted random sampling
    const selected = [];
    const temp = [...pairs];
    while (selected.length < count && temp.length > 0) {
      const totalW = temp.reduce((sum, x) => sum + x.weight, 0);
      let r = Math.random() * totalW;
      let idx = 0;
      for (let i = 0; i < temp.length; i++) {
        r -= temp[i].weight;
        if (r <= 0) { idx = i; break; }
      }
      selected.push(temp[idx].p);
      temp.splice(idx, 1);
    }

    quizState = {
      mode: 'bridges',
      pages: selected,
      allowedPages: getQuizScopeAllowedPages(scope),
      index: 0,
      results: [],
      showHint: false,
      bridgeQ: null,
      bridgeStage: 0, // 0=hidden, 1=first ayah of N+1, 2=full opening (2-3 ayahs)
      ayahLoading: false,
      ayahError: ''
    };
    document.getElementById('quizSetupCard').style.display = 'none';
    document.getElementById('quizStage').style.display = 'block';
    const qHint = document.getElementById('hint-quiz');
    if (qHint) qHint.style.display = 'none';
    syncWakeLock();
    loadBridgeQuestion();
    return;
  }

  const maxPage = 604;
  const pool = [];
  const allowedPages = getQuizScopeAllowedPages(scope);

  if (scope === 'surah' || scope === 'juz') {
    const unitId = parseInt(document.getElementById(scope === 'surah' ? 'quizSurahSelect' : 'quizJuzSelect').value, 10);
    const unit = scope === 'surah' ? SURAHS.find(s => s.id === unitId) : JUZS.find(j => j.id === unitId);
    if (!unit) return showToast('اختر نطاقاً صالحاً');
    const endP = Math.min(unit.end, maxPage);
    for (let p = unit.start; p <= endP; p++) {
      const pd = getPage(p);
      const bms = bmMap[p] || 0;
      let weight = 2;
      if (pd.status === 'weak') weight = 10;
      else if (pd.status === 'shaky') weight = 6;
      else if (bms > 0) weight = 5;
      pool.push({ p, weight });
    }
  } else {
    for (let p = 1; p <= maxPage; p++) {
      const pd = getPage(p);
      const bms = bmMap[p] || 0;
      if (scope === 'bookmarked') {
        if (bms === 0) continue;
        pool.push({ p, weight: 2 + bms * 3 });
        continue;
      }
      if (pd.status === 'none') continue;
      if (scope === 'weakShaky' && pd.status === 'mastered') continue;

      let weight = 1;
      if (scope === 'weighted') {
        if (pd.status === 'weak') weight = 12;
        else if (pd.status === 'shaky') weight = 7;
        else if (bms > 0) weight = 6;
        else if (isPageOverdue(p)) weight = 5;
        else weight = 1 + Math.min(3, Math.floor(daysSince(pd.lastReviewed) / 10));
      }
      pool.push({ p, weight });
    }
  }

  if (!pool.length) return showToast('لا توجد صفحات في هذا النطاق بعد!');

  const selected = [];
  const temp = [...pool];
  while (selected.length < count && temp.length > 0) {
    const totalW = temp.reduce((sum, x) => sum + x.weight, 0);
    let r = Math.random() * totalW;
    let idx = 0;
    for (let i = 0; i < temp.length; i++) {
      r -= temp[i].weight;
      if (r <= 0) { idx = i; break; }
    }
    selected.push(temp[idx].p);
    temp.splice(idx, 1);
  }

  quizState = {
    mode: quizMode,
    pages: selected,
    allowedPages,
    index: 0,
    results: [],
    showHint: false,
    ayahQ: null,
    passageQ: null,
    revealedCount: 0,
    ayahLoading: false,
    ayahError: '',
    answerStage: 0
  };
  document.getElementById('quizSetupCard').style.display = 'none';
  document.getElementById('quizStage').style.display = 'block';
  const qHint = document.getElementById('hint-quiz');
  if (qHint) qHint.style.display = 'none';
  syncWakeLock();
  if (quizMode === 'passage') loadPassageQuizQuestion();
  else renderQuizCard();
}

async function loadBridgeQuestion() {
  stopAudioPlayback();
  if (!quizState || quizState.index >= quizState.pages.length) {
    renderQuizCard();
    return;
  }
  const p = quizState.pages[quizState.index];
  const nextP = p + 1;
  quizState.ayahLoading = true;
  quizState.ayahError = '';
  quizState.bridgeQ = null;
  quizState.bridgeStage = 0;
  renderQuizCard();

  try {
    const [curAyahs, nextAyahs] = await Promise.all([fetchQuranPage(p), fetchQuranPage(nextP)]);
    if (!quizState || quizState.pages[quizState.index] !== p) return;
    const bridge = buildBridgePrompt(curAyahs, nextAyahs, p, nextP);
    if (!bridge) throw new Error('صفحة فارغة');

    quizState.bridgeQ = bridge;
    quizState.ayahLoading = false;
    renderQuizCard();

    const upcomingP = quizState.pages[quizState.index + 1];
    if (upcomingP && upcomingP < 604) {
      fetchQuranPage(upcomingP).catch(() => {});
      fetchQuranPage(upcomingP + 1).catch(() => {});
    }
  } catch (err) {
    if (!quizState) return;
    quizState.ayahLoading = false;
    quizState.ayahError = 'تعذر تحميل الصفحتين (تأكد من الاتصال بالإنترنت، أو جرّب الاختبار برقم الصفحة أوفلاين).';
    renderQuizCard();
  }
}

function revealBridgeStep() {
  if (!quizState || !quizState.bridgeQ) return;
  quizState.bridgeStage = Math.min(2, (quizState.bridgeStage || 0) + 1);
  haptic(8);
  renderQuizCard();
}

function revealBridgeFull() {
  if (!quizState || !quizState.bridgeQ) return;
  quizState.bridgeStage = 2;
  haptic(10);
  renderQuizCard();
}

function flagBridgeOpeningAyah() {
  if (!quizState || !quizState.bridgeQ) return;
  const { p, nextP, openingAyah } = quizState.bridgeQ;
  if (!openingAyah) return;
  const existing = state.ayahBookmarks[openingAyah.key];
  state.ayahBookmarks[openingAyah.key] = {
    key: openingAyah.key,
    surah: openingAyah.surah,
    surahName: openingAyah.surahName,
    ayah: openingAyah.ayah,
    page: nextP,
    text: openingAyah.text,
    reason: 'start',
    note: (existing && existing.note) ? existing.note : `بداية ص ${nextP} (بعد ص ${p})`,
    updatedAt: todayStr(),
    cleanStreak: 0
  };
  saveState();
  haptic(14);
  renderGlobalStats();
  renderQuizCard();
  showToast(`تم تعليم بداية ص ${nextP} للمراجعة في «تنظيف الأخطاء»`);
}

async function loadPassageQuizQuestion(forceRandom = false) {
  stopAudioPlayback();
  if (!quizState || quizState.index >= quizState.pages.length) {
    renderQuizCard();
    return;
  }
  const p = quizState.pages[quizState.index];
  const allowed = quizState.allowedPages || new Set([p]);
  const wantsNext = p < 604 && allowed.has(p + 1);
  quizState.ayahLoading = true;
  quizState.ayahError = '';
  quizState.passageQ = null;
  quizState.revealedCount = 0;
  renderQuizCard();

  try {
    const [curAyahs, nextAyahs] = await Promise.all([
      fetchQuranPage(p),
      wantsNext ? fetchQuranPage(p + 1).catch(() => null) : Promise.resolve(null)
    ]);
    if (!quizState || quizState.pages[quizState.index] !== p) return;
    if (!curAyahs || !curAyahs.length) throw new Error('صفحة فارغة');

    const map = { [p]: curAyahs };
    if (nextAyahs && nextAyahs.length) map[p + 1] = nextAyahs;

    let preferredStartIndex;
    const pageBms = getBookmarksForPage(p);
    if (!forceRandom && pageBms.length && curAyahs.length > 1) {
      const bmKeys = new Set(pageBms.map(b => b.key));
      const bmPos = curAyahs.findIndex(a => bmKeys.has(a.key));
      if (bmPos >= 0) preferredStartIndex = bmPos;
    }

    const passage = buildRecitationPassage(map, p, allowed, { preferredStartIndex });
    if (!passage) throw new Error('تعذر تجهيز المقطع');

    quizState.passageQ = passage;
    quizState.ayahLoading = false;
    renderQuizCard();

    // Prefetch upcoming question's page(s) silently
    const upcomingP = quizState.pages[quizState.index + 1];
    if (upcomingP) {
      fetchQuranPage(upcomingP).catch(() => {});
      if (upcomingP < 604 && allowed.has(upcomingP + 1)) fetchQuranPage(upcomingP + 1).catch(() => {});
    }
  } catch (err) {
    if (!quizState) return;
    quizState.ayahLoading = false;
    quizState.ayahError = 'تعذر تحميل آيات هذه الصفحة (تأكد من الاتصال بالإنترنت، أو جرّب الاختبار برقم الصفحة أوفلاين).';
    renderQuizCard();
  }
}

function advancePassageReveal(currentRevealed, totalAyahs, mode = 'next') {
  const max = Math.max(0, Number(totalAyahs) || 0);
  const cur = Math.max(0, Number(currentRevealed) || 0);
  if (mode === 'full') return max;
  return Math.min(max, cur + 1);
}

function revealNextPassageAyah() {
  if (!quizState || !quizState.passageQ) return;
  quizState.revealedCount = advancePassageReveal(quizState.revealedCount || 0, quizState.passageQ.ayahCount, 'next');
  haptic(8);
  renderQuizCard();
}

function revealFullPassage() {
  if (!quizState || !quizState.passageQ) return;
  quizState.revealedCount = advancePassageReveal(quizState.revealedCount || 0, quizState.passageQ.ayahCount, 'full');
  haptic(10);
  renderQuizCard();
}

function setQuizIncludeRadar(enabled) {
  state.settings.quizIncludeRadar = Boolean(enabled);
  saveState();
  if (state.settings.quizIncludeRadar && !radarGraphData) {
    loadMutashabihatRadar().then(() => syncQuizSetupUI());
  } else {
    syncQuizSetupUI();
  }
}

async function startMutashabihatQuiz(count = 5, scope = 'weighted') {
  let scopeSet = null;
  if (scope === 'surah' || scope === 'juz') {
    const unitId = parseInt(document.getElementById(scope === 'surah' ? 'quizSurahSelect' : 'quizJuzSelect').value, 10);
    const unit = scope === 'surah' ? SURAHS.find(s => s.id === unitId) : JUZS.find(j => j.id === unitId);
    if (!unit) return showToast('اختر نطاقاً صالحاً');
    scopeSet = new Set();
    for (let p = unit.start; p <= unit.end; p++) scopeSet.add(p);
  }
  const includeRadar = state.settings.quizIncludeRadar !== false;
  let radarExtras = [];
  if (includeRadar) {
    await loadMutashabihatRadar();
    if (radarGraphData) {
      radarExtras = buildRadarQuizEntries(radarGraphData, state.pages, scopeSet, Math.max(25, count * 3));
    }
  }
  const queue = buildMutashabihatQuizQueue(state.mutashabihat, MUTASHABIHAT_LIBRARY, state.pages, scopeSet, count, radarExtras);
  if (!queue.length) {
    syncQuizSetupUI();
    return showToast('لا توجد متشابهات مطابقة للنطاق الحالي');
  }
  quizState = {
    mode: 'mutashabihat',
    mutQueue: queue,
    pages: queue.map(x => x.p1),
    index: 0,
    results: [],
    mutRevealed: false,
    mutQ: null,
    ayahLoading: false,
    ayahError: ''
  };
  document.getElementById('quizSetupCard').style.display = 'none';
  document.getElementById('quizStage').style.display = 'block';
  const qHint = document.getElementById('hint-quiz');
  if (qHint) qHint.style.display = 'none';
  syncWakeLock();
  loadMutQuizQuestion();
}

async function loadMutQuizQuestion() {
  stopAudioPlayback();
  if (!quizState || quizState.mode !== 'mutashabihat' || quizState.index >= quizState.mutQueue.length) {
    renderQuizCard();
    return;
  }
  const item = quizState.mutQueue[quizState.index];
  quizState.ayahLoading = true;
  quizState.ayahError = '';
  quizState.mutRevealed = false;
  quizState.mutQ = null;
  renderQuizCard();

  try {
    await loadBundledMushaf().catch(() => {});
    const [p1Ayahs, p2Ayahs] = await Promise.all([fetchQuranPage(item.p1), fetchQuranPage(item.p2)]);
    if (!quizState || quizState.mode !== 'mutashabihat' || quizState.mutQueue[quizState.index]?.id !== item.id) return;

    const a1 = item.ayah1Key ? (p1Ayahs.find(a => a.key === item.ayah1Key) || findOfflineAyahByKey(item.ayah1Key)) : null;
    const a2 = item.ayah2Key ? (p2Ayahs.find(a => a.key === item.ayah2Key) || findOfflineAyahByKey(item.ayah2Key)) : null;

    const s1Name = a1 ? a1.surahName : (getSurahsForPage(item.p1)[0]?.name || `ص ${item.p1}`);
    const s2Name = a2 ? a2.surahName : (getSurahsForPage(item.p2)[0]?.name || `ص ${item.p2}`);
    const opening = a1 ? extractAyahOpening(a1.text) : { opening: (item.note || `مقارنة ص ${item.p1} مع ص ${item.p2}`).slice(0, 75) };

    quizState.mutQ = {
      item,
      a1,
      a2,
      s1Name,
      s2Name,
      opening: opening.opening,
      p1Snippet: p1Ayahs.slice(0, 2),
      p2Snippet: p2Ayahs.slice(0, 2)
    };
    quizState.ayahLoading = false;
    renderQuizCard();
  } catch {
    if (!quizState) return;
    quizState.ayahLoading = false;
    quizState.ayahError = 'تعذر تحميل نص المتشابه.';
    renderQuizCard();
  }
}

function revealMutQuizAnswer() {
  if (!quizState || quizState.mode !== 'mutashabihat') return;
  quizState.mutRevealed = true;
  haptic(8);
  renderQuizCard();
}

function gradeMutQuiz(level) {
  if (!quizState || quizState.mode !== 'mutashabihat' || !quizState.mutQ) return;
  stopAudioPlayback();
  haptic(10);
  const item = quizState.mutQ.item;
  const before = JSON.stringify(state);
  const prevIdx = quizState.index;

  if (item.source === 'personal') {
    const rec = state.mutashabihat.find(m => m.id === item.id);
    if (rec) {
      rec.masteryStatus = level;
      rec.lastTested = todayStr();
      rec.streak = level === 'solid' ? ((Number(rec.streak) || 0) + 1) : 0;
      saveState();
    }
  } else if (level === 'confused') {
    // Save confused library/radar pair into personal mutashabihat so it resurfaces
    const exists = state.mutashabihat.some(m =>
      (item.ayah1Key && item.ayah2Key && ((m.ayah1Key === item.ayah1Key && m.ayah2Key === item.ayah2Key) || (m.ayah1Key === item.ayah2Key && m.ayah2Key === item.ayah1Key))) ||
      (!item.ayah1Key && ((m.p1 === item.p1 && m.p2 === item.p2) || (m.p1 === item.p2 && m.p2 === item.p1)))
    );
    if (!exists) {
      const rec = {
        id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        p1: Math.min(item.p1, item.p2),
        p2: Math.max(item.p1, item.p2),
        note: item.note || `${formatMutAyahLabel(item.p1, item.ayah1Key)} ⇄ ${formatMutAyahLabel(item.p2, item.ayah2Key)}`,
        createdAt: todayStr(),
        masteryStatus: 'confused',
        lastTested: todayStr(),
        streak: 0
      };
      if (item.ayah1Key && item.ayah2Key) {
        rec.ayah1Key = item.p1 <= item.p2 ? item.ayah1Key : item.ayah2Key;
        rec.ayah2Key = item.p1 <= item.p2 ? item.ayah2Key : item.ayah1Key;
      }
      state.mutashabihat.unshift(rec);
      saveState();
    }
  }

  quizState.results.push({ id: item.id, grade: level });
  quizState.index++;
  quizState.mutRevealed = false;
  loadMutQuizQuestion();

  const label = level === 'solid' ? 'ثابت لدي ✓' : level === 'review' ? 'يحتاج مراجعة' : 'ما زلت أخلط';
  showToast(`تم التقييم: ${label}`, () => {
    try {
      state = JSON.parse(before);
      saveState();
      if (quizState && quizState.mode === 'mutashabihat') {
        quizState.results.pop();
        quizState.index = prevIdx;
        loadMutQuizQuestion();
      }
      renderAll();
    } catch {}
  });
}

const WAQF_STANDALONE_RE = /^[\u06D6-\u06ED\u06DE\u06E9]+$/;

function splitAyahEnding(text) {
  const rawTokens = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!rawTokens.length) return null;
  const words = [];
  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    if (WAQF_STANDALONE_RE.test(tok) && words.length > 0) {
      words[words.length - 1] += ' ' + tok;
    } else if (!WAQF_STANDALONE_RE.test(tok)) {
      words.push(tok);
    }
  }
  if (words.length < 6) return null;
  const hideCount = words.length >= 10 ? 3 : 2;
  const prefix = words.slice(0, words.length - hideCount).join(' ');
  const ending = words.slice(words.length - hideCount).join(' ');
  return { prefix, ending, wordCount: words.length, hiddenWordCount: hideCount };
}

async function startEndingsQuiz(count = 5, scope = 'weighted') {
  const scopePages = [];
  if (scope === 'surah' || scope === 'juz') {
    const unitId = parseInt(document.getElementById(scope === 'surah' ? 'quizSurahSelect' : 'quizJuzSelect').value, 10);
    const unit = scope === 'surah' ? SURAHS.find(s => s.id === unitId) : JUZS.find(j => j.id === unitId);
    if (!unit) return showToast('اختر نطاقاً صالحاً');
    for (let p = unit.start; p <= unit.end; p++) scopePages.push(p);
  } else {
    for (let p = 1; p <= 604; p++) {
      const pd = getPage(p);
      if (pd.status === 'none') continue;
      if (scope === 'weakShaky' && pd.status !== 'weak' && pd.status !== 'shaky') continue;
      scopePages.push(p);
    }
  }
  if (!scopePages.length) {
    return showToast('لا توجد صفحات محفوظة مطابقة للنطاق المختار');
  }

  await loadBundledMushaf().catch(() => {});
  const candidates = [];
  for (let i = 0; i < scopePages.length; i++) {
    const p = scopePages[i];
    try {
      const ayahs = await fetchQuranPage(p);
      ayahs.forEach(a => {
        const split = splitAyahEnding(a.text);
        if (split) candidates.push({ ...a, page: p, split });
      });
    } catch {}
  }
  if (!candidates.length) {
    return showToast('لم يتم العثور على آيات طويلة كافية (6 كلمات فأكثر) في هذا النطاق');
  }

  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  const picked = candidates.slice(0, Math.min(count, candidates.length));

  quizState = {
    mode: 'endings',
    endingsQueue: picked,
    pages: picked.map(x => x.page),
    index: 0,
    results: [],
    endingRevealed: false
  };
  document.getElementById('quizSetupCard').style.display = 'none';
  document.getElementById('quizStage').style.display = 'block';
  const qHint = document.getElementById('hint-quiz');
  if (qHint) qHint.style.display = 'none';
  syncWakeLock();
  renderQuizCard();
}

function revealEndingsAnswer() {
  if (!quizState || quizState.mode !== 'endings') return;
  quizState.endingRevealed = true;
  haptic(8);
  renderQuizCard();
}

function gradeEndingsQuiz(grade) {
  if (!quizState || quizState.mode !== 'endings') return;
  stopAudioPlayback();
  haptic(10);
  const item = quizState.endingsQueue[quizState.index];
  if (!item) return;
  const p = item.page;
  const snap = snapshotPage(p);
  const prevStatus = snap.data ? (snap.data.status || 'none') : 'none';
  const prevIdx = quizState.index;
  setPageData(p, {
    status: grade,
    lastReviewed: todayStr(),
    prevStatus: prevStatus !== grade ? prevStatus : (snap.data?.prevStatus || 'none'),
    prevLastReviewed: prevStatus !== grade ? (snap.data?.lastReviewed || '') : (snap.data?.prevLastReviewed || '')
  }, true);
  quizState.results.push({ p, grade });
  quizState.index++;
  quizState.endingRevealed = false;
  renderQuizCard();
  renderGlobalStats();
  showToast(`تم التقييم: ${statusArabic(grade)}`, () => {
    restorePageSnapshot(snap);
    if (quizState && quizState.mode === 'endings') {
      quizState.results.pop();
      quizState.index = prevIdx;
      quizState.endingRevealed = true;
      renderQuizCard();
    }
    renderGlobalStats();
    showToast(`تم التراجع عن تقييم ص ${p}`);
  });
}

function skipQuizQuestion() {
  if (!quizState) return;
  stopAudioPlayback();
  quizState.index++;
  quizState.showHint = false;
  quizState.revealedCount = 0;
  quizState.bridgeStage = 0;
  quizState.mutRevealed = false;
  quizState.endingRevealed = false;
  if (quizState.mode === 'passage' && quizState.index < quizState.pages.length) {
    loadPassageQuizQuestion();
  } else if (quizState.mode === 'bridges' && quizState.index < quizState.pages.length) {
    loadBridgeQuestion();
  } else if (quizState.mode === 'cleanup' && quizState.index < quizState.cleanupQueue.length) {
    loadCleanupQuestion();
  } else if (quizState.mode === 'mutashabihat' && quizState.index < quizState.mutQueue.length) {
    loadMutQuizQuestion();
  } else if (quizState.mode === 'pageturn' && quizState.index < quizState.pages.length) {
    loadPageTurnQuestion();
  } else {
    renderQuizCard();
  }
}

async function loadPageTurnQuestion() {
  stopAudioPlayback();
  if (!quizState || quizState.index >= quizState.pages.length) {
    renderQuizCard();
    return;
  }
  const p = quizState.pages[quizState.index];
  const nextP = p + 1;
  quizState.ayahLoading = true;
  quizState.ayahError = '';
  quizState.ayahQ = null;
  quizState.answerStage = 0;
  renderQuizCard();

  try {
    const [curAyahs, nextAyahs] = await Promise.all([fetchQuranPage(p), fetchQuranPage(nextP)]);
    if (!quizState || quizState.pages[quizState.index] !== p) return;
    if (!curAyahs?.length || !nextAyahs?.length) throw new Error('صفحة فارغة');

    const promptAyah = curAyahs[curAyahs.length - 1];
    const followAyahs = nextAyahs.slice(0, 2);
    quizState.ayahQ = { p, nextP, promptAyah, followAyahs };
    quizState.ayahLoading = false;
    renderQuizCard();

    // Prefetch next question's pair silently
    const upcomingP = quizState.pages[quizState.index + 1];
    if (upcomingP && upcomingP < 604) {
      fetchQuranPage(upcomingP).catch(() => {});
      fetchQuranPage(upcomingP + 1).catch(() => {});
    }
  } catch (err) {
    if (!quizState) return;
    quizState.ayahLoading = false;
    quizState.ayahError = 'تعذر تحميل الصفحتين (تأكد من الاتصال بالإنترنت، أو جرّب اختبار الصفحات أوفلاين).';
    renderQuizCard();
  }
}

async function loadAyahQuizQuestion(forceRandom = false) {
  stopAudioPlayback();
  if (!quizState || quizState.index >= quizState.pages.length) {
    renderQuizCard();
    return;
  }
  const p = quizState.pages[quizState.index];
  quizState.ayahLoading = true;
  quizState.ayahError = '';
  quizState.ayahQ = null;
  quizState.answerStage = 0;
  renderQuizCard();

  try {
    const ayahs = await fetchQuranPage(p);
    if (!quizState || quizState.pages[quizState.index] !== p) return;
    if (!ayahs || !ayahs.length) throw new Error('صفحة فارغة');

    let startIdx = 0;
    const pageBms = getBookmarksForPage(p);
    if (!forceRandom && pageBms.length && ayahs.length > 1) {
      const bmKeys = new Set(pageBms.map(b => b.key));
      const bmPos = ayahs.findIndex(a => bmKeys.has(a.key));
      if (bmPos > 0) startIdx = bmPos - 1;
      else if (bmPos === 0) startIdx = 0;
      else startIdx = Math.floor(Math.random() * (ayahs.length - 1));
    } else if (ayahs.length > 1) {
      startIdx = Math.floor(Math.random() * (ayahs.length - 1));
    }

    const promptAyah = ayahs[startIdx];
    const followAyahs = ayahs.slice(startIdx + 1, startIdx + 3);
    quizState.ayahQ = { p, promptAyah, followAyahs };
    quizState.ayahLoading = false;
    renderQuizCard();

    // Prefetch next question's page silently
    const nextP = quizState.pages[quizState.index + 1];
    if (nextP) fetchQuranPage(nextP).catch(() => {});
  } catch (err) {
    if (!quizState) return;
    quizState.ayahLoading = false;
    quizState.ayahError = 'تعذر تحميل آيات هذه الصفحة (تأكد من الاتصال بالإنترنت، أو جرّب اختبار الصفحات أوفلاين).';
    renderQuizCard();
  }
}

function advanceAyahQuizReveal() {
  if (!quizState || !quizState.ayahQ) return;
  quizState.answerStage = Math.min(2, (quizState.answerStage || 0) + 1);
  haptic(8);
  renderQuizCard();
}

function renderQuizCard() {
  const stage = document.getElementById('quizStage');
  if (!quizState) return;

  // === FEATURE 5: AYAH ENDINGS QUIZ (اختبار خواتيم الآيات) ===
  if (quizState.mode === 'endings') {
    const total = quizState.endingsQueue.length;
    if (quizState.index >= total) {
      syncWakeLock();
      const mC = quizState.results.filter(r => r.grade === 'mastered').length;
      const sC = quizState.results.filter(r => r.grade === 'shaky').length;
      const wC = quizState.results.filter(r => r.grade === 'weak').length;
      stage.innerHTML = `
        <div class="card" style="text-align:center;">
          <h3 style="margin:6px 0;font-size:1.18rem;">انتهى اختبار خواتيم الآيات</h3>
          <p class="help-text">أحسنت! مواصلة تثبيت الخواتيم تقوّي دقّة حفظك.</p>
          <div style="display:flex;justify-content:center;gap:8px;margin:14px 0;flex-wrap:wrap;">
            <span class="tag tag-m" style="font-size:0.84rem;padding:6px 12px;">متقن: ${mC}</span>
            <span class="tag tag-s" style="font-size:0.84rem;padding:6px 12px;">تحتاج تثبيت: ${sC}</span>
            <span class="tag tag-w" style="font-size:0.84rem;padding:6px 12px;">ضعيف: ${wC}</span>
          </div>
          <div class="actions-row" style="justify-content:center;">
            <button type="button" class="btn btn-primary" onclick="resetQuiz()">العودة للاختبارات</button>
          </div>
        </div>
      `;
      renderGlobalStats();
      return;
    }

    const item = quizState.endingsQueue[quizState.index];
    const pctDone = Math.round(((quizState.index + 1) / Math.max(1, total)) * 100);
    const revealed = Boolean(quizState.endingRevealed);
    const hideLoc = !quizShowSurah && !revealed;

    const bodyHtml = !revealed ? `
      <div class="pq-card-head">
        ${quizShowSurah
          ? `<span class="passage-surah-pill">سورة ${escapeHtml(item.surahName)}</span>`
          : `<span class="passage-surah-pill" style="opacity:0.78;">السورة مخفية</span>`}
        <button type="button" class="pq-text-link" onclick="setQuizShowSurah(!quizShowSurah)">${quizShowSurah ? 'إخفاء السورة' : 'إظهار السورة'}</button>
      </div>
      <div class="passage-reveal-box" style="margin-top:0;">
        ${escapeHtml(item.split.prefix)} <span class="ending-blank">... ــــــــــ</span>
      </div>
      <button type="button" class="btn btn-primary pq-reveal-cta" id="endingsRevealBtn" onclick="revealEndingsAnswer()">كشف خاتمة الآية</button>
      <div class="pq-secondary-links">
        <button type="button" class="pq-text-link" onclick="skipQuizQuestion()">تخطّي السؤال</button>
        <span aria-hidden="true" style="color:var(--border-strong);">·</span>
        <button type="button" class="pq-text-link" onclick="openPageReader(${item.page}, '${escapeAttr(item.key)}')">${hideLoc ? 'فتح في المصحف' : `فتح ص ${item.page} في المصحف`}</button>
      </div>
    ` : `
      <div class="pq-card-head">
        <span class="passage-surah-pill">سورة ${escapeHtml(item.surahName)} · آية ${item.ayah} · ص ${item.page}</span>
        <button type="button" class="btn btn-soft btn-sm" onclick="playSingleAyah(${item.surah}, ${item.ayah}, '${escapeAttr(item.key)}', false)">▶ سماع</button>
      </div>
      <div class="passage-reveal-box" style="margin-top:0;">
        ${escapeHtml(item.split.prefix)} <span class="ending-highlight">${escapeHtml(item.split.ending)}</span> <span class="ayah-end">﴿${toArabicIndic(item.ayah)}﴾</span>
      </div>
      <div class="pq-grade-wrap">
        <div class="pq-grade-title">كيف كان تسميعك؟</div>
        <div class="pq-grade-bar">
          ${buildRatingButtonsHtml('gradeEndingsQuiz', '', '')}
        </div>
      </div>
      <div class="pq-secondary-links">
        <button type="button" class="pq-text-link" onclick="skipQuizQuestion()">تخطّي دون تقييم</button>
        <span aria-hidden="true" style="color:var(--border-strong);">·</span>
        <button type="button" class="pq-text-link" onclick="openPageReader(${item.page}, '${escapeAttr(item.key)}')">فتح ص ${item.page} في المصحف</button>
      </div>
    `;

    stage.innerHTML = `
      <div class="card">
        <div class="pq-topbar">
          <span class="pq-progress-label">خاتمة ${quizState.index + 1} من ${total}</span>
          <button type="button" class="btn btn-outline btn-sm" onclick="resetQuiz()">إنهاء</button>
        </div>
        <div class="pq-progress-track" aria-hidden="true">
          <div class="pq-progress-fill" style="width:${pctDone}%"></div>
        </div>
        <div class="quiz-card" style="padding:14px 12px;">
          ${bodyHtml}
        </div>
      </div>
    `;
    return;
  }

  // === UPGRADE 3: MUTASHABIHAT QUIZ (اختبار المتشابهات) ===
  if (quizState.mode === 'mutashabihat') {
    const total = quizState.mutQueue.length;
    if (quizState.index >= total) {
      syncWakeLock();
      const solidC = quizState.results.filter(r => r.grade === 'solid').length;
      const revC = quizState.results.filter(r => r.grade === 'review').length;
      const confC = quizState.results.filter(r => r.grade === 'confused').length;
      stage.innerHTML = `
        <div class="card" style="text-align:center;">
          <h3 style="margin:6px 0;font-size:1.18rem;">انتهى اختبار المتشابهات</h3>
          <p class="help-text">المواضع التي تحتاج مراجعة أو خلطاً ستعود لك أولاً في الجلسة القادمة.</p>
          <div style="display:flex;justify-content:center;gap:8px;margin:14px 0;flex-wrap:wrap;">
            <span class="tag tag-m" style="font-size:0.84rem;padding:6px 12px;">ثابت: ${solidC}</span>
            <span class="tag tag-s" style="font-size:0.84rem;padding:6px 12px;">يحتاج مراجعة: ${revC}</span>
            <span class="tag tag-w" style="font-size:0.84rem;padding:6px 12px;">ما زلت أخلط: ${confC}</span>
          </div>
          <div class="actions-row" style="justify-content:center;">
            <button type="button" class="btn btn-primary" onclick="resetQuiz()">العودة للاختبارات</button>
            <button type="button" class="btn btn-outline" onclick="switchTab('mutashabihat')">فتح المتشابهات</button>
          </div>
        </div>
      `;
      renderGlobalStats();
      return;
    }

    const pctDone = Math.round(((quizState.index + 1) / Math.max(1, total)) * 100);
    let bodyHtml = '';
    if (quizState.ayahLoading || !quizState.mutQ) {
      bodyHtml = `<div class="empty-state">جاري تجهيز المتشابه...</div>`;
    } else if (quizState.ayahError) {
      bodyHtml = `<div class="empty-state">${escapeHtml(quizState.ayahError)}</div>`;
    } else {
      const mq = quizState.mutQ;
      const item = mq.item;
      if (!quizState.mutRevealed) {
        // Step 1 — Recall & Distinguish
        const srcLbl = item.source === 'personal' ? 'من متشابهاتي' : (item.source === 'radar' ? 'من رادار محفوظك' : 'من المكتبة');
        bodyHtml = `
          <div class="pq-card-head">
            <span class="passage-surah-pill">سورة ${escapeHtml(mq.s1Name)}</span>
            <span class="tag tag-b" style="font-size:0.74rem;">${srcLbl}</span>
          </div>
          <div class="mutq-cue">ميّز موضع <b>سورة ${escapeHtml(mq.s1Name)}</b> عن <b>سورة ${escapeHtml(mq.s2Name)}</b></div>
          <div class="passage-prompt-box">
            <div class="passage-opening">${escapeHtml(mq.opening)}<span class="passage-dots">...</span></div>
          </div>
          <button type="button" class="btn btn-primary pq-reveal-cta" id="mutqRevealBtn" onclick="revealMutQuizAnswer()">كشف الموضعين والمقارنة</button>
          <div class="pq-secondary-links">
            <button type="button" class="pq-text-link" onclick="skipQuizQuestion()">تخطّي السؤال</button>
            <span aria-hidden="true" style="color:var(--border-strong);">·</span>
            <button type="button" class="pq-text-link" onclick="openPageReader(${item.p1}${item.ayah1Key ? `, '${escapeAttr(item.ayah1Key)}'` : ''})">فتح في المصحف</button>
          </div>
        `;
      } else {
        // Step 2 — Side-by-Side Grapheme Diff Comparison & Grading
        let v1Html = '';
        let v2Html = '';
        let nextCue1 = '';
        let nextCue2 = '';
        let isExactPair = item.radarType === 'exact';
        if (mq.a1 && mq.a2 && getRadarCore()) {
          const diffRendered = renderRadarDiffPairHtml(mq.a1.text, mq.a2.text, item.spanA, item.spanB, mq.a1.surah, mq.a1.ayah, mq.a2.surah, mq.a2.ayah);
          v1Html = `${diffRendered.htmlA} <span class="ayah-end">﴿${toArabicIndic(mq.a1.ayah)}﴾</span>`;
          v2Html = `${diffRendered.htmlB} <span class="ayah-end">﴿${toArabicIndic(mq.a2.ayah)}﴾</span>`;
          if (diffRendered.isExact) isExactPair = true;
          if (isExactPair) {
            nextCue1 = getNextAyahContinuation(mq.a1.key, null, 5);
            nextCue2 = getNextAyahContinuation(mq.a2.key, null, 5);
          }
        } else {
          v1Html = mq.a1
            ? `${escapeHtml(mq.a1.text)} <span class="ayah-end">﴿${toArabicIndic(mq.a1.ayah)}﴾</span>`
            : mq.p1Snippet.map(a => `${escapeHtml(a.text)} <span class="ayah-end">﴿${toArabicIndic(a.ayah)}﴾</span>`).join(' ');
          v2Html = mq.a2
            ? `${escapeHtml(mq.a2.text)} <span class="ayah-end">﴿${toArabicIndic(mq.a2.ayah)}﴾</span>`
            : mq.p2Snippet.map(a => `${escapeHtml(a.text)} <span class="ayah-end">﴿${toArabicIndic(a.ayah)}﴾</span>`).join(' ');
        }

        bodyHtml = `
          ${isExactPair ? `<div class="radar-exact-banner" style="margin-bottom:8px;">تطابق تام في اللفظ — ميّزهما بما يأتي بعد كل آية</div>` : ''}
          <div class="mutq-compare-stack">
            <div class="mutq-verse-card">
              <div class="mutq-verse-badge">${escapeHtml(formatMutAyahLabel(item.p1, item.ayah1Key))}</div>
              <div class="mutq-verse-text">${v1Html}</div>
              ${nextCue1 ? `<div class="radar-next-ayah-cue">ما بعدها: <span class="radar-next-text">${escapeHtml(nextCue1)}</span></div>` : ''}
            </div>
            <div class="mutq-verse-card">
              <div class="mutq-verse-badge">${escapeHtml(formatMutAyahLabel(item.p2, item.ayah2Key))}</div>
              <div class="mutq-verse-text">${v2Html}</div>
              ${nextCue2 ? `<div class="radar-next-ayah-cue">ما بعدها: <span class="radar-next-text">${escapeHtml(nextCue2)}</span></div>` : ''}
            </div>
          </div>
          ${item.note ? `<div class="mutq-note-box"><strong>الفرق / الضابط:</strong> ${escapeHtml(item.note)}</div>` : ''}
          <div class="pq-grade-wrap">
            <div class="pq-grade-title">كيف كان تمييزك بين الموضعين؟</div>
            <div class="pq-grade-bar">
              <button type="button" class="grade-btn st-mastered" onclick="gradeMutQuiz('solid')"><span class="grade-btn-title">ثابت لدي ✓</span></button>
              <button type="button" class="grade-btn st-shaky" onclick="gradeMutQuiz('review')"><span class="grade-btn-title">يحتاج مراجعة</span></button>
              <button type="button" class="grade-btn st-weak" onclick="gradeMutQuiz('confused')"><span class="grade-btn-title">ما زلت أخلط</span></button>
            </div>
          </div>
          <div class="pq-secondary-links">
            <button type="button" class="pq-text-link" onclick="skipQuizQuestion()">تخطّي دون تقييم</button>
            <span aria-hidden="true" style="color:var(--border-strong);">·</span>
            <button type="button" class="pq-text-link" onclick="openPageReader(${item.p1}${item.ayah1Key ? `, '${escapeAttr(item.ayah1Key)}'` : ''})">فتح ص ${item.p1}</button>
            <span aria-hidden="true" style="color:var(--border-strong);">·</span>
            <button type="button" class="pq-text-link" onclick="openPageReader(${item.p2}${item.ayah2Key ? `, '${escapeAttr(item.ayah2Key)}'` : ''})">فتح ص ${item.p2}</button>
          </div>
        `;
      }
    }

    stage.innerHTML = `
      <div class="card">
        <div class="pq-topbar">
          <span class="pq-progress-label">متشابه ${quizState.index + 1} من ${total}</span>
          <button type="button" class="btn btn-outline btn-sm" onclick="resetQuiz()">إنهاء</button>
        </div>
        <div class="pq-progress-track" aria-hidden="true">
          <div class="pq-progress-fill" style="width:${pctDone}%"></div>
        </div>
        <div class="quiz-card" style="padding:14px 12px;">
          ${bodyHtml}
        </div>
      </div>
    `;
    return;
  }

  // === FEATURE 3: ERROR CLEANING SESSION (تنظيف الأخطاء) ===
  if (quizState.mode === 'cleanup') {
    const total = quizState.cleanupQueue.length;
    if (quizState.index >= total) {
      syncWakeLock();
      const remaining = getBookmarksArray().length;
      stage.innerHTML = `
        <div class="card" style="text-align:center;">
          <h3 style="margin:6px 0;font-size:1.18rem;">انتهت جلسة تنظيف الأخطاء</h3>
          <p class="help-text">أحسنت! واصل التثبيت حتى تصفو صفحاتك تماماً.</p>
          <div style="display:flex;justify-content:center;gap:8px;margin:14px 0;flex-wrap:wrap;">
            <span class="tag tag-m" style="font-size:0.84rem;padding:6px 12px;">أُزيلت بعد التثبيت: ${quizState.cleanupCleanedCount}</span>
            <span class="tag tag-s" style="font-size:0.84rem;padding:6px 12px;">تحتاج إعادة: ${quizState.cleanupRetryCount}</span>
            <span class="tag tag-b" style="font-size:0.84rem;padding:6px 12px;">المتبقي المعلّم: ${remaining}</span>
          </div>
          <div class="actions-row" style="justify-content:center;">
            ${remaining > 0 ? `<button type="button" class="btn btn-primary" onclick="startErrorCleaningSession()">جولة جديدة (${remaining})</button>` : ''}
            <button type="button" class="btn btn-outline" onclick="resetQuiz()">العودة للاختبارات</button>
          </div>
        </div>
      `;
      renderGlobalStats();
      return;
    }

    const q = quizState.cleanupQ;
    if (!q || !q.bm) {
      stage.innerHTML = `<div class="card empty-state">جاري تجهيز الآية...</div>`;
      return;
    }
    const bm = state.ayahBookmarks[q.bm.key] || q.bm;
    const r = BOOKMARK_REASONS[bm.reason] || BOOKMARK_REASONS.general;
    const tjLbl = (bm.reason === 'tajweed' && bm.tajweedType && TAJWEED_SUBTYPES[bm.tajweedType])
      ? ` · ${TAJWEED_SUBTYPES[bm.tajweedType]}` : '';
    const streak = Math.max(0, Number(bm.cleanStreak) || 0);
    const revealed = quizState.cleanupRevealed;
    const graduating = quizState.cleanupGraduating;

    let cueHtml = '';
    if (!revealed) {
      if (q.prevAyah) {
        cueHtml = `
          <div class="cleanup-context-box">
            <div class="cleanup-context-lbl">الآية السابقة (سياق التسميع):</div>
            <div>${escapeHtml(q.prevAyah.text)} <span class="ayah-end">﴿${q.prevAyah.ayah}﴾</span></div>
          </div>
          <div class="cleanup-blurred-box" role="button" tabindex="0" aria-label="اضغط لإظهار الآية" onclick="revealCleanupAyah()" onkeydown="if(event.key==='Enter'||event.code==='Space'){event.preventDefault();revealCleanupAyah();}">
            <span class="ayah-span masked-ayah">${escapeHtml(bm.text || 'الآية المطلوبة')}<span class="ayah-end">﴿${bm.ayah}﴾</span></span>
          </div>
        `;
      } else {
        const opening = q.openingCue?.opening || '';
        const rest = q.openingCue?.rest || '';
        cueHtml = `
          <div class="cleanup-blurred-box" role="button" tabindex="0" aria-label="اضغط لإظهار الآية" onclick="revealCleanupAyah()" onkeydown="if(event.key==='Enter'||event.code==='Space'){event.preventDefault();revealCleanupAyah();}">
            <span>${escapeHtml(opening)}${rest ? ' ' : ''}<span class="passage-dots">...</span></span>
            ${rest ? `<span class="ayah-hint-rest"> ${escapeHtml(rest)}</span>` : ''}
            <span class="ayah-end">﴿${bm.ayah}﴾</span>
          </div>
        `;
      }
    } else {
      cueHtml = `
        <div class="passage-reveal-box">
          ${escapeHtml(bm.text || '')} <span class="ayah-end">﴿${bm.ayah}﴾</span>
        </div>
      `;
    }

    stage.innerHTML = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.82rem;color:var(--muted);font-weight:700;">
          <span>تنظيف الأخطاء · ${quizState.index + 1} من ${total}</span>
          <button type="button" class="btn btn-outline btn-sm" onclick="resetQuiz()">إنهاء</button>
        </div>

        <div class="quiz-card" style="padding:16px 13px;">
          <div class="cleanup-meta-row">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <span class="passage-surah-pill">سورة ${escapeHtml(bm.surahName || getSurahName(bm.surah))} · ص ${bm.page}</span>
              <span class="tag ${r.tagClass}">${r.label}${tjLbl}</span>
            </div>
            <span class="cleanup-streak-pill">تثبيت: ${Math.min(2, streak)} / 2</span>
          </div>

          ${bm.note ? `<div class="cleanup-note-box"><b>ملاحظتك:</b> ${escapeHtml(bm.note)}</div>` : ''}

          ${cueHtml}

          ${!revealed ? `
            <button type="button" class="btn btn-primary" style="width:100%;min-height:46px;" onclick="revealCleanupAyah()">إظهار الآية</button>
          ` : graduating ? `
            <div class="cleanup-graduation-box">
              <div class="cleanup-graduation-title">تثبّتت الآية! هل نزيل العلامة عنها؟</div>
              <div class="cleanup-action-row" style="margin-top:8px;">
                <button type="button" class="btn btn-primary" onclick="graduateCleanupAyah(true)">إزالة العلامة ✓</button>
                <button type="button" class="btn btn-outline" onclick="graduateCleanupAyah(false)">إبقاؤها للمراجعة</button>
              </div>
            </div>
          ` : `
            <div class="actions-row" style="justify-content:center;margin-bottom:8px;">
              <button type="button" class="btn btn-soft btn-sm" onclick="playSingleAyah(${bm.surah}, ${bm.ayah}, '${escapeAttr(bm.key)}', false)">▶ سماع الآية</button>
              <button type="button" class="btn btn-outline btn-sm" onclick="openPageReader(${bm.page}, '${escapeAttr(bm.key)}')">فتح ص ${bm.page}</button>
            </div>
            <div class="cleanup-action-row">
              <button type="button" class="btn btn-primary" onclick="gradeCleanupAyah(true)">أتممتها صح ✓</button>
              <button type="button" class="btn btn-danger" onclick="gradeCleanupAyah(false)">أخطأت / ترددت</button>
            </div>
          `}
        </div>
      </div>
    `;
    return;
  }

  if (quizState.index >= quizState.pages.length) {
    syncWakeLock();
    const m = quizState.results.filter(r => r.grade === 'mastered').length;
    const s = quizState.results.filter(r => r.grade === 'shaky').length;
    const w = quizState.results.filter(r => r.grade === 'weak').length;
    stage.innerHTML = `
      <div class="card" style="text-align:center;">
        <h3 style="margin:6px 0;font-size:1.2rem;">انتهى الاختبار بنجاح</h3>
        <p class="help-text">تم تحديث حالة وتاريخ مراجعة جميع الصفحات المختبرة تلقائياً.</p>
        <div style="display:flex;justify-content:center;gap:10px;margin:16px 0;flex-wrap:wrap;">
          <span class="tag tag-m" style="font-size:0.86rem;padding:6px 13px;">متقن: ${m}</span>
          <span class="tag tag-s" style="font-size:0.86rem;padding:6px 13px;">تحتاج تثبيت: ${s}</span>
          <span class="tag tag-w" style="font-size:0.86rem;padding:6px 13px;">ضعيف: ${w}</span>
        </div>
        <div class="actions-row" style="justify-content:center;">
          <button type="button" class="btn btn-primary" onclick="resetQuiz()">اختبار جديد</button>
          <button type="button" class="btn btn-outline" onclick="switchTab('review')">الذهاب لورد المراجعة</button>
        </div>
      </div>
    `;
    renderGlobalStats();
    return;
  }

  const p = quizState.pages[quizState.index];
  const pd = getPage(p);
  const surahs = getSurahsForPage(p).map(s => 'سورة ' + s.name).join(' / ');
  const muts = state.mutashabihat.filter(m => m.p1 === p || m.p2 === p);
  const bms = getBookmarksForPage(p);

  // === FEATURE 1: PAGE BRIDGES (جسور الصفحات) ===
  if (quizState.mode === 'bridges') {
    const nextP = p + 1;
    let bodyHtml = '';
    if (quizState.ayahLoading) {
      bodyHtml = `<div class="empty-state">جاري تجهيز الجسر (ص ${p} ← ص ${nextP})...</div>`;
    } else if (quizState.ayahError || !quizState.bridgeQ) {
      bodyHtml = `
        <div class="empty-state">
          <div>${escapeHtml(quizState.ayahError || 'تعذر تجهيز الجسر')}</div>
          <div class="actions-row" style="justify-content:center;margin-top:12px;">
            <button type="button" class="btn btn-primary btn-sm" onclick="loadBridgeQuestion()">إعادة المحاولة</button>
            <button type="button" class="btn btn-outline btn-sm" onclick="quizState.mode='pages';renderQuizCard();">إكمال برقم الصفحة (أوفلاين)</button>
          </div>
        </div>
      `;
    } else {
      const bq = quizState.bridgeQ;
      const bStage = quizState.bridgeStage || 0;
      const opening = bq.openingAyah;
      const isFlagged = Boolean(state.ayahBookmarks[opening.key]);
      const promptSurah = bq.promptAyahs[bq.promptAyahs.length - 1]?.surahName || '';

      let revealHtml = '';
      if (bStage === 1) {
        revealHtml = `
          <div class="passage-reveal-box">
            <div class="passage-page-divider" style="margin-top:0;"><span class="passage-page-badge">بداية ص ${nextP}</span></div>
            ${escapeHtml(opening.text)} <span class="ayah-end">﴿${opening.ayah}﴾</span>
          </div>
        `;
      } else if (bStage >= 2) {
        let prevS = opening.surah;
        const ansHtml = bq.answerAyahs.map((a, idx) => {
          let chip = '';
          if (idx > 0 && a.surah !== prevS) {
            chip = `<span class="passage-surah-chip">سورة ${escapeHtml(a.surahName)}</span>`;
            prevS = a.surah;
          }
          return `${chip}${escapeHtml(a.text)} <span class="ayah-end">﴿${a.ayah}﴾</span>`;
        }).join(' ');
        revealHtml = `
          <div class="passage-reveal-box">
            <div class="passage-page-divider" style="margin-top:0;"><span class="passage-page-badge">بداية ص ${nextP} (${escapeHtml(opening.surahName)})</span></div>
            ${ansHtml}
          </div>
        `;
      }

      bodyHtml = `
        <div class="passage-surah-row">
          <span class="bridge-header-pill">نهاية ص ${p} ← بداية ص ${nextP}</span>
          <button type="button" class="btn btn-outline btn-sm" onclick="setQuizShowSurah(!quizShowSurah)">${quizShowSurah ? 'إخفاء السورة' : 'إظهار السورة'}</button>
        </div>
        ${quizShowSurah && promptSurah ? `<div style="margin-bottom:6px;"><span class="passage-surah-pill">سورة ${escapeHtml(promptSurah)}</span></div>` : ''}

        <div class="bridge-prompt-box">
          ${bq.promptAyahs.map(a => `${escapeHtml(a.text)} <span class="ayah-end">﴿${a.ayah}﴾</span>`).join(' ')}
        </div>

        <div class="passage-cue">أكمل بداية <b>صفحة ${nextP}</b></div>

        ${revealHtml}

        ${bStage < 2 ? `
          <div class="passage-controls">
            ${bStage === 0 ? `<button type="button" class="btn btn-gold" onclick="revealBridgeStep()">أظهر أول آية من ص ${nextP}</button>` : ''}
            <button type="button" class="btn btn-soft" onclick="revealBridgeFull()">إظهار البداية كاملة</button>
          </div>
        ` : ''}

        ${bStage >= 1 ? `
          <div class="actions-row" style="justify-content:center;margin-top:10px;">
            <button type="button" class="btn btn-soft btn-sm" onclick="playSingleAyah(${opening.surah}, ${opening.ayah}, '${escapeAttr(opening.key)}', false)">▶ سماع بداية ص ${nextP}</button>
            <button type="button" class="btn ${isFlagged ? 'btn-outline' : 'btn-gold'} btn-sm" onclick="flagBridgeOpeningAyah()">${isFlagged ? 'معلّمة كبداية آية ✓' : 'علّم كبداية آية / ربط'}</button>
            <button type="button" class="btn btn-outline btn-sm" onclick="openPageReader(${nextP}, '${escapeAttr(opening.key)}')">فتح ص ${nextP}</button>
          </div>
        ` : ''}
      `;
    }

    stage.innerHTML = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.82rem;color:var(--muted);font-weight:700;">
          <span>جسور الصفحات · ${quizState.index + 1} من ${quizState.pages.length}</span>
          <button type="button" class="btn btn-outline btn-sm" onclick="resetQuiz()">إنهاء</button>
        </div>
        <div class="quiz-card" style="padding:16px 13px;">
          ${bodyHtml}
          <div style="font-size:0.78rem;font-weight:700;color:var(--muted);margin-top:16px;">قيّم تسميعك لبداية ص ${nextP}:</div>
          <div class="quiz-grade-row">
            ${buildRatingButtonsHtml('gradeQuiz', '', '')}
          </div>
          <button type="button" class="btn btn-outline quiz-next-btn" onclick="skipQuizQuestion()">جسر جديد دون تغيير التقييم ←</button>
        </div>
      </div>
    `;
    return;
  }

  if (quizState.mode === 'passage') {
    const pctDone = Math.round(((quizState.index + 1) / Math.max(1, quizState.pages.length)) * 100);
    let bodyHtml = '';
    if (quizState.ayahLoading) {
      bodyHtml = `<div class="empty-state">جاري تجهيز مقطع التسميع...</div>`;
    } else if (quizState.ayahError || !quizState.passageQ) {
      bodyHtml = `
        <div class="empty-state">
          <div>${escapeHtml(quizState.ayahError || 'تعذر تجهيز السؤال')}</div>
          <div class="actions-row" style="justify-content:center;margin-top:12px;">
            <button type="button" class="btn btn-primary btn-sm" onclick="loadPassageQuizQuestion()">إعادة المحاولة</button>
            <button type="button" class="btn btn-outline btn-sm" onclick="quizState.mode='pages';renderQuizCard();">إكمال برقم الصفحة (أوفلاين)</button>
          </div>
        </div>
      `;
    } else {
      const pq = quizState.passageQ;
      const firstAyah = pq.passageAyahs[0];
      const revealed = quizState.revealedCount || 0;
      const isFullyRevealed = revealed >= pq.ayahCount;
      const pageMeta = pq.crossesPage ? `ص ${pq.startPage} ← ص ${pq.endPage}` : `ص ${pq.startPage}`;
      const hideLocation = !quizShowSurah && revealed === 0;

      let revealedHtml = '';
      if (revealed > 0) {
        const shown = pq.passageAyahs.slice(0, revealed);
        let prevPage = pq.startPage;
        let prevSurah = firstAyah.surah;
        const partsHtml = shown.map((a, idx) => {
          let prefix = '';
          if (idx > 0 && a.page !== prevPage) {
            prefix += `<div class="passage-page-divider"><span class="passage-page-badge">ص ${prevPage} ← ص ${a.page}</span></div>`;
            prevPage = a.page;
          }
          if (idx > 0 && a.surah !== prevSurah) {
            prefix += `<span class="passage-surah-chip">سورة ${escapeHtml(a.surahName)}</span>`;
            prevSurah = a.surah;
          }
          return `${prefix}${escapeHtml(a.text)} <span class="ayah-end">﴿${toArabicIndic(a.ayah)}﴾</span>`;
        }).join(' ');
        revealedHtml = `<div class="passage-reveal-box">${partsHtml}</div>`;
      }

      const nextBtnLabel = revealed === 0
        ? (pq.ayahCount <= 1 ? 'كشف الآية' : `كشف الآية الأولى (0/${pq.ayahCount})`)
        : (revealed === pq.ayahCount - 1
          ? `كشف الآية الأخيرة (${revealed}/${pq.ayahCount})`
          : `كشف الآية التالية (${revealed}/${pq.ayahCount})`);

      bodyHtml = `
        <div class="pq-card-head">
          ${revealed > 0
            ? `<span class="passage-surah-pill">سورة ${escapeHtml(firstAyah.surahName)} · ${pageMeta}</span>`
            : (quizShowSurah
              ? `<span class="passage-surah-pill">سورة ${escapeHtml(firstAyah.surahName)}</span>`
              : `<span class="passage-surah-pill" style="opacity:0.78;">السورة مخفية</span>`)}
          ${revealed > 0
            ? `<button type="button" class="btn btn-soft btn-sm" onclick="playSingleAyah(${firstAyah.surah}, ${firstAyah.ayah}, '${escapeAttr(firstAyah.key)}', false)">▶ سماع</button>`
            : `<button type="button" class="pq-text-link" onclick="setQuizShowSurah(!quizShowSurah)">${quizShowSurah ? 'إخفاء السورة' : 'إظهار السورة'}</button>`}
        </div>

        ${revealed === 0 ? `
          <div class="passage-prompt-box">
            <div class="passage-opening">${escapeHtml(pq.opening.opening)}<span class="passage-dots">...</span></div>
          </div>
        ` : revealedHtml}

        ${!isFullyRevealed ? `
          <div class="pq-reveal-row">
            <button type="button" class="btn btn-primary" id="pqNextAyahBtn" onclick="revealNextPassageAyah()">${nextBtnLabel}</button>
            <button type="button" class="btn btn-soft" id="pqFullRevealBtn" onclick="revealFullPassage()">كشف المقطع كاملاً</button>
          </div>
        ` : ''}

        ${revealed > 0 ? `
          <div class="pq-grade-wrap">
            <div class="pq-grade-title">كيف كان تسميعك؟</div>
            <div class="pq-grade-bar">
              ${buildRatingButtonsHtml('gradeQuiz', '', '')}
            </div>
          </div>
        ` : ''}

        <div class="pq-secondary-links">
          <button type="button" class="pq-text-link" onclick="skipQuizQuestion()">${revealed > 0 ? 'تخطّي دون تقييم' : 'تخطّي السؤال'}</button>
          <span aria-hidden="true" style="color:var(--border-strong);">·</span>
          <button type="button" class="pq-text-link" onclick="openPageReader(${pq.startPage}, '${escapeAttr(firstAyah.key)}')">${hideLocation ? 'فتح في المصحف' : `فتح ص ${pq.startPage} في المصحف`}</button>
        </div>
      `;
    }

    stage.innerHTML = `
      <div class="card">
        <div class="pq-topbar">
          <span class="pq-progress-label">سؤال ${quizState.index + 1} من ${quizState.pages.length}</span>
          <button type="button" class="btn btn-outline btn-sm" onclick="resetQuiz()">إنهاء</button>
        </div>
        <div class="pq-progress-track" aria-hidden="true">
          <div class="pq-progress-fill" style="width:${pctDone}%"></div>
        </div>
        <div class="quiz-card" style="padding:14px 12px;">
          ${bodyHtml}
        </div>
      </div>
    `;
    return;
  }

  if (quizState.mode === 'ayah' || quizState.mode === 'pageturn') {
    const isTurn = quizState.mode === 'pageturn';
    let bodyHtml = '';
    if (quizState.ayahLoading) {
      bodyHtml = `<div class="empty-state">${isTurn ? `جاري تجهيز قلب الصفحة (${p} ← ${p + 1})...` : `جاري سحب آية من صفحة ${p}...`}</div>`;
    } else if (quizState.ayahError || !quizState.ayahQ) {
      bodyHtml = `
        <div class="empty-state">
          <div>${escapeHtml(quizState.ayahError || 'تعذر تجهيز السؤال')}</div>
          <div class="actions-row" style="justify-content:center;margin-top:12px;">
            <button type="button" class="btn btn-primary btn-sm" onclick="${isTurn ? 'loadPageTurnQuestion()' : 'loadAyahQuizQuestion()'}">إعادة المحاولة</button>
            <button type="button" class="btn btn-outline btn-sm" onclick="quizState.mode='pages';renderQuizCard();">إكمال كاختبار صفحات</button>
          </div>
        </div>
      `;
    } else {
      const { promptAyah, followAyahs, nextP } = quizState.ayahQ;
      const ansStage = quizState.answerStage || 0;
      let ansHtml = '';
      if (!followAyahs.length) {
        ansHtml = `<div class="help-text" style="margin:10px 0;">هذه آخر آية في صفحة ${p} — سمّع بداية الصفحة التالية (${Math.min(604, p + 1)}) ثم افتحها للتحقق.</div>`;
      } else if (ansStage === 0) {
        ansHtml = `
          <div class="quiz-answer-box" role="button" tabindex="0" aria-label="اضغط لكشف الإجابة" onclick="advanceAyahQuizReveal()" onkeydown="if(event.key==='Enter'||event.code==='Space'){event.preventDefault();advanceAyahQuizReveal();}" style="cursor:pointer;">
            <span class="ayah-span masked-ayah">${followAyahs.map(a => `${escapeHtml(a.text)}<span class="ayah-end">﴿${a.ayah}﴾</span>`).join(' ')}</span>
          </div>
        `;
      } else if (ansStage === 1) {
        ansHtml = `
          <div class="quiz-answer-box" role="button" tabindex="0" aria-label="اضغط لكشف الإجابة كاملة" onclick="advanceAyahQuizReveal()" onkeydown="if(event.key==='Enter'||event.code==='Space'){event.preventDefault();advanceAyahQuizReveal();}" style="cursor:pointer;">
            ${followAyahs.map((a, idx) => {
              if (idx === 0) {
                const parts = splitFirstTwoWords(a.text);
                return `<span class="ayah-span hinted-ayah">${escapeHtml(parts.head)}${parts.rest ? ` <span class="ayah-hint-rest">${escapeHtml(parts.rest)}</span>` : ''}<span class="ayah-end">﴿${a.ayah}﴾</span></span>`;
              }
              return ` <span class="ayah-span masked-ayah">${escapeHtml(a.text)}<span class="ayah-end">﴿${a.ayah}﴾</span></span>`;
            }).join('')}
          </div>
        `;
      } else {
        ansHtml = `
          <div class="quiz-answer-box">
            ${isTurn ? `<div style="font-family:'Cairo',sans-serif;font-size:0.76rem;color:var(--primary);font-weight:800;margin-bottom:4px;">بداية صفحة ${nextP} (${escapeHtml(followAyahs[0].surahName)}):</div>` : ''}
            ${followAyahs.map(a => `${escapeHtml(a.text)}<span class="ayah-end">﴿${a.ayah}﴾</span>`).join(' ')}
          </div>
        `;
      }

      const revealBtnLabel = ansStage === 0 ? 'تلميح (أول كلمتين)' : ansStage === 1 ? 'كشف الإجابة كاملة' : '';
      const promptHeading = isTurn
        ? `آخر آية في <b>ص ${p}</b> (${escapeHtml(promptAyah.surahName)}) — سمّع بداية <b>صفحة ${nextP}</b>:`
        : `أكمل من بعد هذه الآية — <b>سورة ${escapeHtml(promptAyah.surahName)}</b> (ص ${p}):`;

      bodyHtml = `
        <div style="font-size:0.82rem;color:var(--muted);font-weight:700;">${promptHeading}</div>
        <div class="quiz-ayah-box">${escapeHtml(promptAyah.text)}<span class="ayah-end">﴿${promptAyah.ayah}﴾</span></div>
        ${ansHtml}
        <div class="actions-row" style="justify-content:center;margin-top:10px;">
          ${revealBtnLabel && followAyahs.length ? `<button type="button" class="btn btn-gold btn-sm" onclick="advanceAyahQuizReveal()">${revealBtnLabel}</button>` : ''}
          <button type="button" class="btn btn-soft btn-sm" onclick="playSingleAyah(${promptAyah.surah}, ${promptAyah.ayah}, '${escapeAttr(promptAyah.key)}', false)">▶ سماع الآية</button>
          <button type="button" class="btn btn-soft btn-sm" onclick="openPageReader(${isTurn ? nextP : p}, '${escapeAttr(isTurn ? (followAyahs[0]?.key || '') : promptAyah.key)}')">${isTurn ? `فتح ص ${nextP}` : 'فتح الصفحة كاملة'}</button>
          ${!isTurn ? `<button type="button" class="btn btn-outline btn-sm" onclick="loadAyahQuizQuestion(true)">آية أخرى من الصفحة</button>` : ''}
        </div>
      `;
    }

    stage.innerHTML = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.82rem;color:var(--muted);font-weight:700;">
          <span>${isTurn ? 'تحدّي قلب الصفحة' : 'تحدّي أكمل الآية'} · ${quizState.index + 1} من ${quizState.pages.length}</span>
          <button type="button" class="btn btn-outline btn-sm" onclick="resetQuiz()">إنهاء</button>
        </div>
        <div class="quiz-card" style="padding:18px 14px;">
          ${bodyHtml}
          <div style="font-size:0.82rem;font-weight:700;margin-top:16px;">قيّم إتقانك لهذه الصفحة (ص ${p}):</div>
          <div class="quiz-grade-row">
            ${buildRatingButtonsHtml('gradeQuiz', '', '')}
          </div>
        </div>
      </div>
    `;
    return;
  }

  stage.innerHTML = `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.82rem;color:var(--muted);font-weight:700;">
        <span>السؤال ${quizState.index + 1} من ${quizState.pages.length}</span>
        <button type="button" class="btn btn-outline btn-sm" onclick="resetQuiz()">إنهاء</button>
      </div>

      <div class="quiz-card">
        <div style="font-size:0.82rem;color:var(--muted);font-weight:700;">سمّع من ذاكرتك الصفحة رقم:</div>
        <div class="quiz-page-big">${p}</div>
        <div class="quiz-surah">${surahs}</div>
        <div style="font-size:0.78rem;color:var(--muted);">الحالة السابقة: ${statusArabic(pd.status)}</div>

        <div class="actions-row" style="justify-content:center;margin-top:14px;">
          <button type="button" class="btn btn-soft btn-sm" onclick="openPageReader(${p})">فتح نص الصفحة للتحقق وتحديد الأخطاء</button>
          ${(pd.note || muts.length || bms.length) && !quizState.showHint ? `<button type="button" class="btn btn-outline btn-sm" onclick="quizState.showHint=true;renderQuizCard();">إظهار ملاحظاتي</button>` : ''}
        </div>

        ${quizState.showHint ? `
          <div style="background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:10px;text-align:right;font-size:0.82rem;margin-top:12px;">
            ${pd.note ? `<div><b>ملاحظتك:</b> ${escapeHtml(pd.note)}</div>` : ''}
            ${bms.map(b => `<div><b>آية ${b.ayah}:</b> ${escapeHtml(b.note || BOOKMARK_REASONS[b.reason]?.label || '')}</div>`).join('')}
            ${muts.map(m => `<div><b>متشابه مع ص ${m.p1===p?m.p2:m.p1}:</b> ${escapeHtml(m.note)}</div>`).join('')}
          </div>
        ` : ''}

        <div style="font-size:0.82rem;font-weight:700;margin-top:18px;">كيف كان أداؤك في التسميع؟</div>
        <div class="quiz-grade-row">
          ${buildRatingButtonsHtml('gradeQuiz', '', '')}
        </div>
        <button type="button" class="btn btn-outline quiz-next-btn" onclick="skipQuizQuestion()">سؤال جديد دون تغيير التقييم ←</button>
      </div>
    </div>
  `;
}

function gradeQuiz(grade) {
  stopAudioPlayback();
  haptic(10);
  const baseP = quizState.pages[quizState.index];
  const targetP = quizState.mode === 'bridges' ? Math.min(604, baseP + 1) : baseP;
  const snap = snapshotPage(targetP);
  const prevStatus = snap.data ? (snap.data.status || 'none') : 'none';
  const prevIdx = quizState.index;
  const prevAyahQ = quizState.ayahQ;
  const prevPassageQ = quizState.passageQ;
  const prevBridgeQ = quizState.bridgeQ;
  const prevRevealed = quizState.revealedCount || 0;
  setPageData(targetP, {
    status: grade,
    lastReviewed: todayStr(),
    prevStatus: prevStatus !== grade ? prevStatus : (snap.data?.prevStatus || 'none'),
    prevLastReviewed: prevStatus !== grade ? (snap.data?.lastReviewed || '') : (snap.data?.prevLastReviewed || '')
  }, true);
  quizState.results.push({ p: targetP, grade });
  quizState.index++;
  quizState.showHint = false;
  quizState.revealedCount = 0;
  quizState.bridgeStage = 0;
  if (quizState.mode === 'passage' && quizState.index < quizState.pages.length) {
    loadPassageQuizQuestion();
  } else if (quizState.mode === 'bridges' && quizState.index < quizState.pages.length) {
    loadBridgeQuestion();
  } else if (quizState.mode === 'ayah' && quizState.index < quizState.pages.length) {
    loadAyahQuizQuestion();
  } else if (quizState.mode === 'pageturn' && quizState.index < quizState.pages.length) {
    loadPageTurnQuestion();
  } else {
    renderQuizCard();
  }
  showToast(`ص ${targetP}: ${statusArabic(grade)}`, () => {
    if (!quizState) return;
    restorePageSnapshot(snap);
    quizState.results.pop();
    quizState.index = prevIdx;
    quizState.showHint = false;
    quizState.ayahQ = prevAyahQ;
    quizState.passageQ = prevPassageQ;
    quizState.bridgeQ = prevBridgeQ;
    quizState.revealedCount = prevRevealed;
    quizState.bridgeStage = 2;
    quizState.answerStage = 2;
    syncWakeLock();
    renderGlobalStats();
    renderQuizCard();
  });
}

function resetQuiz() {
  stopAudioPlayback();
  quizState = null;
  syncWakeLock();
  document.getElementById('quizSetupCard').style.display = 'block';
  document.getElementById('quizStage').style.display = 'none';
  syncHintVisibility('quiz');
  syncQuizSetupUI();
}

// Radiogroup arrow-key navigation for Quiz Mode selector (6 modes in 2x3 grid)
document.getElementById('quizModeGrid')?.addEventListener('keydown', (e) => {
  const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
  if (!keys.includes(e.key)) return;
  const order = ['passage', 'bridges', 'cleanup', 'pages', 'mutashabihat', 'endings'];
  const idMap = {
    passage: 'qModePassage',
    bridges: 'qModeBridges',
    cleanup: 'qModeCleanup',
    pages: 'qModePages',
    mutashabihat: 'qModeMutashabihat',
    endings: 'qModeEndings'
  };
  const idx = order.indexOf(quizMode);
  if (idx < 0) return;
  e.preventDefault();
  let nextIdx = idx;
  if (e.key === 'ArrowLeft') nextIdx = (idx + 1) % order.length;
  else if (e.key === 'ArrowRight') nextIdx = (idx - 1 + order.length) % order.length;
  else if (e.key === 'ArrowDown') nextIdx = (idx + 2) % order.length;
  else if (e.key === 'ArrowUp') nextIdx = (idx - 2 + order.length) % order.length;
  const nextMode = order[nextIdx];
  setQuizMode(nextMode);
  document.getElementById(idMap[nextMode])?.focus();
});

// ========================
// 11. MUTASHABIHAT & OFFLINE RADAR («رادار المتشابهات»)
// ========================
const RADAR_TYPE_LABELS = {
  diff: 'اختلاف لفظي',
  opening: 'تشابه بداية',
  exact: 'تطابق تام'
};

function getRadarCore() {
  return (typeof globalThis !== 'undefined' && globalThis.MutashabihatCore)
    ? globalThis.MutashabihatCore
    : (typeof window !== 'undefined' ? window.MutashabihatCore : null);
}

function hasAnyMemorizedPages(pagesMap = state?.pages) {
  return Object.values(pagesMap || {}).some(v => v && v.status && v.status !== 'none');
}

function resolveEffectiveRadarScope(settings = state?.settings, pagesMap = state?.pages) {
  const pref = settings?.radarScope || 'memorized';
  if (pref === 'all') return 'all';
  return hasAnyMemorizedPages(pagesMap) ? 'memorized' : 'all';
}

function isPageMemorizedIn(pagesMap, pageNum) {
  const st = pagesMap?.[String(pageNum)]?.status || pagesMap?.[Number(pageNum)]?.status;
  return Boolean(st && st !== 'none');
}

const _decodedRadarCache = new WeakMap();
let _offlineAyahPageMap = null;
let _offlineAyahRawMap = null;

function getOfflineAyahQuickMaps() {
  if (!_offlineAyahPageMap && bundledMushafPages) {
    const pageMap = new Map();
    const rawMap = new Map();
    for (let p = 1; p <= 604; p++) {
      const tuples = bundledMushafPages[String(p)];
      if (!Array.isArray(tuples)) continue;
      for (let i = 0; i < tuples.length; i++) {
        const [sNum, aNum, txt] = tuples[i];
        const key = `${sNum}:${aNum}`;
        pageMap.set(key, p);
        rawMap.set(key, { key, surah: sNum, surahName: getSurahName(sNum), ayah: aNum, page: p, text: txt });
      }
    }
    _offlineAyahPageMap = pageMap;
    _offlineAyahRawMap = rawMap;
  }
  return { pageMap: _offlineAyahPageMap || new Map(), rawMap: _offlineAyahRawMap || new Map() };
}

function getDecodedRadarMap(radarData = radarGraphData) {
  if (!radarData || !radarData.graph || typeof radarData.graph !== 'object') return null;
  let cached = _decodedRadarCache.get(radarData);
  if (cached) return cached;
  const core = getRadarCore();
  if (!core) return null;
  const map = new Map();
  const entries = Object.entries(radarData.graph);
  for (let i = 0; i < entries.length; i++) {
    const [k, rawList] = entries[i];
    if (Array.isArray(rawList) && rawList.length) {
      map.set(k, core.decodeRadarLinks(rawList));
    }
  }
  _decodedRadarCache.set(radarData, map);
  return map;
}

function hasAyahRadarLinks(ayahKey, radarData = radarGraphData, pagesMap = state?.pages, scope = 'all') {
  const decodedMap = getDecodedRadarMap(radarData);
  if (!decodedMap || !ayahKey) return false;
  const links = decodedMap.get(String(ayahKey));
  if (!links || !links.length) return false;
  if (scope !== 'memorized') return true;
  const { pageMap } = getOfflineAyahQuickMaps();
  for (let i = 0; i < links.length; i++) {
    const tp = pageMap.get(links[i].targetKey);
    if (tp && isPageMemorizedIn(pagesMap, tp)) return true;
  }
  return false;
}

function getAyahRadarLinks(ayahKey, radarData = radarGraphData, pagesMap = state?.pages, scope = 'all', byKeyMap = null) {
  const decodedMap = getDecodedRadarMap(radarData);
  if (!decodedMap || !ayahKey) return [];
  const decoded = decodedMap.get(String(ayahKey));
  if (!decoded || !decoded.length) return [];
  const lookup = byKeyMap || getOfflineAyahQuickMaps().rawMap;
  const enriched = [];
  for (let i = 0; i < decoded.length; i++) {
    const ln = decoded[i];
    const targetRec = lookup && typeof lookup.get === 'function' ? lookup.get(ln.targetKey) : null;
    const targetPage = targetRec ? Number(targetRec.page) : 0;
    const isMemorized = targetPage ? isPageMemorizedIn(pagesMap, targetPage) : false;
    if (scope === 'memorized' && !isMemorized) continue;
    enriched.push({ ...ln, targetPage, isMemorized, targetRec });
  }
  enriched.sort((a, b) => (Number(b.isMemorized) - Number(a.isMemorized)) || (b.score - a.score));
  return enriched;
}

function getNextAyahContinuation(ayahKey, byKeyMap = null, maxWords = 5) {
  if (!ayahKey || !/^\d+:\d+$/.test(String(ayahKey))) return '';
  const [s, a] = String(ayahKey).split(':').map(Number);
  const nextKey = `${s}:${a + 1}`;
  const lookup = byKeyMap || getOfflineAyahSearchIndex().byKey;
  const rec = lookup && typeof lookup.get === 'function' ? lookup.get(nextKey) : null;
  if (!rec || !rec.text) return '(نهاية السورة)';
  const core = getRadarCore();
  const words = core
    ? core.tokenizeAyah(rec.text, rec.surah, rec.ayah).rawWords
    : String(rec.text).trim().split(/\s+/);
  if (!words.length) return '(نهاية السورة)';
  const slice = words.slice(0, maxWords).join(' ');
  return words.length > maxWords ? `${slice}…` : slice;
}

function renderGraphemeSpansHtml(spans, diffClass) {
  return (spans || []).map(s => {
    const esc = escapeHtml(s.text);
    return s.diff ? `<span class="${diffClass}">${esc}</span>` : esc;
  }).join('');
}

function renderRadarDiffPairHtml(rawTextA, rawTextB, spanA = null, spanB = null, surahA = 0, ayahA = 0, surahB = 0, ayahB = 0) {
  const core = getRadarCore();
  if (!core) {
    return { htmlA: escapeHtml(rawTextA), htmlB: escapeHtml(rawTextB), isExact: false, diffCount: 0 };
  }
  const tokA = core.tokenizeAyah(rawTextA, surahA, ayahA);
  const tokB = core.tokenizeAyah(rawTextB, surahB, ayahB);
  const wordsA = tokA.rawWords;
  const wordsB = tokB.rawWords;

  let sA = 0, eA = Math.max(0, wordsA.length - 1);
  let sB = 0, eB = Math.max(0, wordsB.length - 1);
  const hasSpans = Array.isArray(spanA) && Array.isArray(spanB) &&
    spanA.length >= 2 && spanB.length >= 2 && wordsA.length > 0 && wordsB.length > 0;

  if (hasSpans) {
    sA = Math.max(0, Math.min(wordsA.length - 1, Number(spanA[0]) || 0));
    eA = Math.max(sA, Math.min(wordsA.length - 1, Number(spanA[1]) || 0));
    sB = Math.max(0, Math.min(wordsB.length - 1, Number(spanB[0]) || 0));
    eB = Math.max(sB, Math.min(wordsB.length - 1, Number(spanB[1]) || 0));
    // Include an immediate paired boundary divergence (e.g., مُجْرِمِينَ <-> لُوطٍ in 15:58 <-> 11:70)
    // ONLY when both verses continue on that edge — never spilling into unrelated leading/trailing text.
    if (eA + 1 < wordsA.length && eB + 1 < wordsB.length) {
      eA++;
      eB++;
    }
    if (sA > 0 && sB > 0) {
      sA--;
      sB--;
    }
  }

  const preA = hasSpans ? wordsA.slice(0, sA) : [];
  const midA = hasSpans ? wordsA.slice(sA, eA + 1) : wordsA;
  const postA = hasSpans ? wordsA.slice(eA + 1) : [];

  const preB = hasSpans ? wordsB.slice(0, sB) : [];
  const midB = hasSpans ? wordsB.slice(sB, eB + 1) : wordsB;
  const postB = hasSpans ? wordsB.slice(eB + 1) : [];

  const diff = core.computeAyahDiff(midA, midB);
  const partsA = [];
  const partsB = [];
  for (let i = 0; i < diff.ops.length; i++) {
    const op = diff.ops[i];
    if (op.op === 'eq') {
      partsA.push(escapeHtml(op.rawA));
      partsB.push(escapeHtml(op.rawB));
    } else if (op.op === 'sub') {
      if (op.letterDiff) {
        partsA.push(renderGraphemeSpansHtml(op.letterDiff.a, 'rd-char-diff'));
        partsB.push(renderGraphemeSpansHtml(op.letterDiff.b, 'rd-char-diff-b'));
      } else {
        partsA.push(`<span class="rd-word-a">${escapeHtml(op.rawA)}</span>`);
        partsB.push(`<span class="rd-word-b">${escapeHtml(op.rawB)}</span>`);
      }
    } else if (op.op === 'del') {
      partsA.push(`<span class="rd-word-a">${escapeHtml(op.rawA)}</span>`);
    } else if (op.op === 'ins') {
      partsB.push(`<span class="rd-word-b">${escapeHtml(op.rawB)}</span>`);
    }
  }

  const wrapCtx = (arr) => arr.length ? `<span class="rd-context">${escapeHtml(arr.join(' '))}</span>` : '';
  const assemble = (pre, midParts, post) => [wrapCtx(pre), midParts.join(' '), wrapCtx(post)].filter(Boolean).join(' ');

  const diffCount = diff.stats.subCount + diff.stats.delCount + diff.stats.insCount;
  const isExact = diffCount === 0 && tokA.normWords.join(' ') === tokB.normWords.join(' ');
  return {
    htmlA: assemble(preA, partsA, postA),
    htmlB: assemble(preB, partsB, postB),
    isExact,
    diffCount
  };
}

function buildRadarQuizEntries(radarData = radarGraphData, pagesMap = state?.pages, scopeSet = null, limit = 30, byKeyMap = null) {
  const core = getRadarCore();
  if (!core || !radarData?.graph) return [];
  const lookup = byKeyMap || getOfflineAyahSearchIndex().byKey;
  if (!lookup || typeof lookup.get !== 'function' || lookup.size === 0) return [];
  const hasAnyMem = hasAnyMemorizedPages(pagesMap);
  const seen = new Set();
  const list = [];

  for (const [kA, rawLinks] of Object.entries(radarData.graph)) {
    const recA = lookup.get(kA);
    if (!recA) continue;
    const pA = Number(recA.page);
    if (scopeSet ? !scopeSet.has(pA) : (hasAnyMem && !isPageMemorizedIn(pagesMap, pA))) continue;

    const links = core.decodeRadarLinks(rawLinks);
    for (let i = 0; i < links.length; i++) {
      const ln = links[i];
      if (ln.type === 'opening' && ln.score < 72) continue;
      if (ln.score < 64) continue;
      const recB = lookup.get(ln.targetKey);
      if (!recB) continue;
      const pB = Number(recB.page);
      if (!scopeSet && hasAnyMem && !isPageMemorizedIn(pagesMap, pB)) continue;
      const sig = kA < ln.targetKey ? `${kA}|${ln.targetKey}` : `${ln.targetKey}|${kA}`;
      if (seen.has(sig)) continue;
      seen.add(sig);
      list.push({
        id: `radar_${sig}`,
        source: 'radar',
        p1: pA,
        p2: pB,
        ayah1Key: kA,
        ayah2Key: ln.targetKey,
        radarType: ln.type,
        spanA: ln.spanA,
        spanB: ln.spanB,
        score: ln.score,
        note: RADAR_TYPE_LABELS[ln.type] || 'متشابه'
      });
    }
  }
  list.sort((a, b) => (b.score - a.score));
  // Shuffle top slice lightly for variety while keeping highest-signal traps
  const pool = list.slice(0, Math.max(limit * 3, 60));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
  }
  return pool.slice(0, limit);
}

async function loadMutashabihatRadar() {
  if (radarGraphData) {
    await loadBundledMushaf().catch(() => {});
    return radarGraphData;
  }
  if (radarLoadPromise) return radarLoadPromise;
  if (typeof fetch !== 'function') return null;
  radarLoadPromise = (async () => {
    try {
      await loadBundledMushaf().catch(() => {});
      const res = await fetch(RADAR_DATA_URL);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (data && data.graph && typeof data.graph === 'object') {
        radarGraphData = data;
      }
    } catch {
      radarGraphData = null;
    } finally {
      radarLoadPromise = null;
    }
    return radarGraphData;
  })();
  return radarLoadPromise;
}

function syncRadarUI() {
  const on = Boolean(state.settings.radarLayerEnabled);
  const effScope = resolveEffectiveRadarScope(state.settings, state.pages);
  const scopeLbl = effScope === 'memorized' ? 'ضمن محفوظي' : 'المصحف كاملاً';

  const dBtn = document.getElementById('btnRadarToggle');
  if (dBtn) {
    dBtn.classList.toggle('btn-radar-on', on);
    dBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  const dScope = document.getElementById('btnRadarScopeDesktop');
  if (dScope) {
    dScope.style.display = on ? 'inline-flex' : 'none';
    dScope.textContent = scopeLbl;
  }
  const tBtn = document.getElementById('toolsRadarBtn');
  if (tBtn) {
    tBtn.classList.toggle('btn-radar-on', on);
    tBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  const tScopeRow = document.getElementById('toolsRadarScopeRow');
  if (tScopeRow) tScopeRow.style.display = on ? 'flex' : 'none';

  ['toolsRadarScope', 'radarTabScope', 'radarModalScope'].forEach(prefix => {
    const mEl = document.getElementById(prefix + 'Mem');
    const aEl = document.getElementById(prefix + 'All');
    if (mEl) mEl.classList.toggle('active', effScope === 'memorized');
    if (aEl) aEl.classList.toggle('active', effScope === 'all');
  });
}

async function toggleRadarLayer() {
  if (readerMaskMode) {
    showToast('أوقف إخفاء الآيات أولاً لعرض رادار المتشابهات');
    return;
  }
  haptic(8);
  state.settings.radarLayerEnabled = !state.settings.radarLayerEnabled;
  saveState();
  syncRadarUI();
  syncMobileFloatingHud();
  if (state.settings.radarLayerEnabled) {
    await loadMutashabihatRadar();
    if (!radarGraphData) {
      state.settings.radarLayerEnabled = false;
      saveState();
      syncRadarUI();
      showToast('تعذر تحميل بيانات رادار المتشابهات');
      return;
    }
    const effScope = resolveEffectiveRadarScope(state.settings, state.pages);
    const countOnPage = readerAyahs.filter(a => getAyahRadarLinks(a.key, radarGraphData, state.pages, effScope).length > 0).length;
    renderReaderSheet();
    showToast(countOnPage > 0 ? `رادار المتشابهات مفعّل (${countOnPage} آيات في هذه الصفحة)` : 'رادار المتشابهات مفعّل (لا متشابهات في هذه الصفحة ضمن النطاق)');
  } else {
    renderReaderSheet();
  }
}

function setRadarScope(scope) {
  const next = scope === 'all' ? 'all' : 'memorized';
  if (next === 'memorized' && !hasAnyMemorizedPages(state.pages)) {
    showToast('حدّد محفوظك أولاً للتصفية ضمن محفوظك — يتم العرض للمصحف كاملاً');
    state.settings.radarScope = 'all';
  } else {
    state.settings.radarScope = next;
  }
  saveState();
  haptic(6);
  syncRadarUI();
  if (state.settings.radarLayerEnabled && readerPage) renderReaderSheet();
  if (radarModalState.open && radarModalState.ayahKey) {
    openRadarDiffModal(radarModalState.ayahKey);
  }
  if (getActiveTabName() === 'mutashabihat' && document.getElementById('mSubRadar')?.classList.contains('active')) {
    renderRadarTab(true);
  }
}

function cycleRadarScope() {
  const cur = resolveEffectiveRadarScope(state.settings, state.pages);
  setRadarScope(cur === 'memorized' ? 'all' : 'memorized');
}

async function populateAyahEditorRadarSlot(ayahKey) {
  const slot = document.getElementById('ayahEditorRadarSlot');
  if (!slot) return;
  if (!radarGraphData) {
    await loadMutashabihatRadar();
  }
  if (readerSelectedKey !== ayahKey) return;
  const freshSlot = document.getElementById('ayahEditorRadarSlot');
  if (!freshSlot || !radarGraphData) return;
  const allLinks = getAyahRadarLinks(ayahKey, radarGraphData, state.pages, 'all');
  if (!allLinks.length) {
    freshSlot.innerHTML = '';
    return;
  }
  const memCount = allLinks.filter(x => x.isMemorized).length;
  const countLabel = memCount > 0 ? `${allLinks.length} (${memCount} من محفوظك)` : `${allLinks.length}`;
  freshSlot.innerHTML = `
    <button type="button" class="ayah-radar-entry-btn" id="ayahEditorRadarBtn" onclick="closeAyahEditor(); openRadarDiffModal('${escapeAttr(ayahKey)}')">
      <span>⚡ متشابهات هذه الآية (${countLabel}) — مقارنة الفوارق</span>
      <span aria-hidden="true">←</span>
    </button>
  `;
}

async function openRadarDiffModal(ayahKey, preferredTargetKey = '') {
  const modal = document.getElementById('radarDiffModal');
  const body = document.getElementById('radarDiffBody');
  if (!modal || !body || !ayahKey) return;
  if (!isDesktopDrawerMode() && mushafDrawerOpen) closeMushafDrawer();
  if (readerToolsOpen) closeReaderToolsSheet();

  modal.classList.add('open');
  body.innerHTML = `<div class="empty-state">جاري تحليل الفوارق اللفظية...</div>`;

  await loadMutashabihatRadar();
  const { byKey } = getOfflineAyahSearchIndex();
  const recA = byKey.get(String(ayahKey));
  if (!radarGraphData || !recA) {
    body.innerHTML = `<div class="empty-state">تعذر تحميل بيانات المقارنة لهذه الآية.</div>`;
    return;
  }

  let effScope = resolveEffectiveRadarScope(state.settings, state.pages);
  let links = getAyahRadarLinks(ayahKey, radarGraphData, state.pages, effScope, byKey);
  // If user clicked a specific preferred target (e.g., from Tab 4 All mode) or memorized scope has 0 twins, fall back gracefully
  if (preferredTargetKey && !links.some(x => x.targetKey === preferredTargetKey)) {
    links = getAyahRadarLinks(ayahKey, radarGraphData, state.pages, 'all', byKey);
    effScope = 'all';
  } else if (!links.length && effScope === 'memorized') {
    const allLinks = getAyahRadarLinks(ayahKey, radarGraphData, state.pages, 'all', byKey);
    if (allLinks.length) {
      links = allLinks;
      effScope = 'all';
    }
  }

  let startIdx = 0;
  if (preferredTargetKey) {
    const foundIdx = links.findIndex(x => x.targetKey === preferredTargetKey);
    if (foundIdx >= 0) startIdx = foundIdx;
  }

  radarModalState = { open: true, ayahKey: String(ayahKey), twinIdx: startIdx, links, effScope };
  syncRadarUI();
  renderRadarDiffModal();
}

function selectRadarModalTwin(idx) {
  if (!radarModalState.open || !radarModalState.links.length) return;
  radarModalState.twinIdx = Math.max(0, Math.min(radarModalState.links.length - 1, Number(idx) || 0));
  haptic(6);
  renderRadarDiffModal();
}

function closeRadarDiffModal() {
  radarModalState.open = false;
  document.getElementById('radarDiffModal')?.classList.remove('open');
}

function isRadarPairSaved(keyA, keyB) {
  return state.mutashabihat.some(m =>
    (m.ayah1Key === keyA && m.ayah2Key === keyB) ||
    (m.ayah1Key === keyB && m.ayah2Key === keyA)
  );
}

function saveRadarPairToMyMut(keyA, keyB, typeLabel = '') {
  const { byKey } = getOfflineAyahSearchIndex();
  const a1 = byKey.get(keyA);
  const a2 = byKey.get(keyB);
  if (!a1 || !a2) return;
  const note = typeLabel ? `${typeLabel}: ${a1.surahName} (${a1.ayah}) ⇄ ${a2.surahName} (${a2.ayah})` : '';
  const res = upsertAyahMutashabihPair(state.mutashabihat, a1, a2, note);
  if (res.added || res.updated) {
    saveState();
    renderReaderMutBar();
    renderRadarDiffModal();
    showToast(res.added ? 'تم حفظ المتشابه في متشابهاتي ✓' : 'هذا المتشابه محفوظ مسبقاً ✓');
  }
}

function jumpFromRadarDiff(targetPage, targetAyahKey, fromPage, fromAyahKey) {
  closeRadarDiffModal();
  const originSurah = fromPage ? (getSurahsForPage(fromPage)[0]?.name || '') : '';
  openPageReader(targetPage, targetAyahKey || null, 0);
  if (isPageNumber(fromPage) && fromPage !== targetPage) {
    readerReturnOrigin = {
      type: 'page',
      page: Number(fromPage),
      ayahKey: fromAyahKey || '',
      label: originSurah ? `العودة إلى ${originSurah} · ص ${fromPage}` : `العودة إلى ص ${fromPage}`
    };
    syncReaderReturnBar();
  }
}

function renderRadarDiffModal() {
  const body = document.getElementById('radarDiffBody');
  const titleEl = document.getElementById('radarDiffTitle');
  const subEl = document.getElementById('radarDiffSub');
  const badgeEl = document.getElementById('radarDiffTypeBadge');
  if (!body || !radarModalState.open) return;

  const { byKey } = getOfflineAyahSearchIndex();
  const recA = byKey.get(radarModalState.ayahKey);
  if (!recA) return;

  if (titleEl) titleEl.textContent = `سورة ${recA.surahName} · آية ${recA.ayah}`;
  if (subEl) subEl.textContent = `ص ${recA.page} · ${radarModalState.links.length} متشابه`;

  const mEl = document.getElementById('radarModalScopeMem');
  const aEl = document.getElementById('radarModalScopeAll');
  if (mEl) mEl.classList.toggle('active', radarModalState.effScope === 'memorized');
  if (aEl) aEl.classList.toggle('active', radarModalState.effScope === 'all');

  if (!radarModalState.links.length) {
    if (badgeEl) badgeEl.style.display = 'none';
    body.innerHTML = `
      <div class="empty-state">
        <div>لا توجد متشابهات ضمن محفوظك لهذه الآية.</div>
        <button type="button" class="btn btn-soft btn-sm" style="margin-top:10px;" onclick="setRadarScope('all')">عرض متشابهات المصحف كاملاً</button>
      </div>
    `;
    return;
  }

  const activeLink = radarModalState.links[radarModalState.twinIdx] || radarModalState.links[0];
  const recB = activeLink.targetRec || byKey.get(activeLink.targetKey);
  if (!recB) return;

  const typeName = RADAR_TYPE_LABELS[activeLink.type] || 'اختلاف لفظي';
  if (badgeEl) {
    badgeEl.style.display = 'inline-flex';
    badgeEl.textContent = typeName;
    badgeEl.className = `radar-type-badge is-${activeLink.type}`;
  }

  const twinsStripHtml = radarModalState.links.length > 1 ? `
    <div class="radar-twin-strip" role="tablist" aria-label="المواضع المتشابهة">
      ${radarModalState.links.map((ln, idx) => {
        const r = ln.targetRec || byKey.get(ln.targetKey);
        const lbl = r ? `${r.surahName} ${r.ayah}` : ln.targetKey;
        const isAct = idx === radarModalState.twinIdx;
        return `<button type="button" role="tab" aria-selected="${isAct ? 'true' : 'false'}" class="radar-twin-pill ${isAct ? 'is-active' : ''}" onclick="selectRadarModalTwin(${idx})">${ln.isMemorized ? '<span class="radar-twin-mem-dot" aria-hidden="true"></span>' : ''}<span>${escapeHtml(lbl)}</span></button>`;
      }).join('')}
    </div>
  ` : '';

  const diffRendered = renderRadarDiffPairHtml(
    recA.text, recB.text,
    activeLink.spanA, activeLink.spanB,
    recA.surah, recA.ayah, recB.surah, recB.ayah
  );
  const isExact = activeLink.type === 'exact' || diffRendered.isExact;
  const nextA = isExact ? getNextAyahContinuation(recA.key, byKey, 5) : '';
  const nextB = isExact ? getNextAyahContinuation(recB.key, byKey, 5) : '';
  const saved = isRadarPairSaved(recA.key, recB.key);

  body.innerHTML = `
    ${twinsStripHtml}
    ${isExact
      ? `<div class="radar-exact-banner" style="margin-bottom:10px;">تطابق تام في اللفظ — انظر بداية الآية التالية للتمييز</div>`
      : `<div class="radar-diff-legend" aria-label="دليل ألوان الفوارق">
          <span class="radar-legend-item"><i class="radar-legend-dot is-a" aria-hidden="true"></i>انفراد هذا الموضع</span>
          <span class="radar-legend-item"><i class="radar-legend-dot is-b" aria-hidden="true"></i>انفراد المتشابه</span>
          <span class="radar-legend-item">النص العادي: المتطابق</span>
        </div>`}
    <div class="radar-compare-stack">
      <div class="radar-verse-card">
        <div class="radar-verse-card-head">
          <span class="radar-card-role">الموضع الحالي</span>
          <span class="radar-card-ref">سورة ${escapeHtml(recA.surahName)} · آية ${recA.ayah} (ص ${recA.page})</span>
        </div>
        <div class="radar-verse-text">${diffRendered.htmlA} <span class="ayah-end">﴿${toArabicIndic(recA.ayah)}﴾</span></div>
        ${nextA ? `<div class="radar-next-ayah-cue">الآية التالية: <span class="radar-next-text">${escapeHtml(nextA)}</span></div>` : ''}
      </div>

      <div class="radar-verse-card">
        <div class="radar-verse-card-head">
          <span class="radar-card-role">الموضع المتشابه${activeLink.isMemorized ? ' · من محفوظك' : ''}</span>
          <span class="radar-card-ref">سورة ${escapeHtml(recB.surahName)} · آية ${recB.ayah} (ص ${recB.page})</span>
        </div>
        <div class="radar-verse-text">${diffRendered.htmlB} <span class="ayah-end">﴿${toArabicIndic(recB.ayah)}﴾</span></div>
        ${nextB ? `<div class="radar-next-ayah-cue">الآية التالية: <span class="radar-next-text">${escapeHtml(nextB)}</span></div>` : ''}
        <div class="radar-card-actions">
          <button type="button" class="btn btn-primary btn-sm" onclick="jumpFromRadarDiff(${recB.page}, '${escapeAttr(recB.key)}', ${recA.page}, '${escapeAttr(recA.key)}')">فتح في المصحف (ص ${recB.page})</button>
          <button type="button" class="btn ${saved ? 'btn-soft' : 'btn-outline'} btn-sm" id="radarSavePairBtn" onclick="saveRadarPairToMyMut('${escapeAttr(recA.key)}', '${escapeAttr(recB.key)}', '${escapeAttr(typeName)}')">${saved ? '✓ محفوظ في متشابهاتي' : 'حفظ في متشابهاتي'}</button>
        </div>
      </div>
    </div>
  `;
}

// Tab 4: Paginated «رادار المتشابهات» Sub-View
function setRadarTabType(type) {
  radarTabState.type = type || 'all';
  radarTabState.limit = 25;
  document.querySelectorAll('#radarTabTypePills .pill').forEach(p => {
    p.classList.toggle('active', p.dataset.rt === radarTabState.type);
  });
  renderRadarTab(false);
}

function onRadarTabSearchInput() {
  radarTabState.query = document.getElementById('radarTabSearch')?.value || '';
  clearTimeout(_radarTabSearchTimer);
  _radarTabSearchTimer = setTimeout(() => {
    radarTabState.limit = 25;
    renderRadarTab(false);
  }, 120);
}

function loadMoreRadarTab() {
  radarTabState.limit += 25;
  renderRadarTab(false);
}

let _radarFilterMemo = { key: '', items: [] };
const _radarDiffPreviewCache = new Map();
const RADAR_DIFF_PREVIEW_CACHE_MAX = 250;

function getMemoizedRadarItems(radarData, pagesMap, effScope, wantType, qNorm, versionTag) {
  const memoKey = `${versionTag}|${effScope}|${wantType}|${qNorm}|${radarData ? '1' : '0'}`;
  if (_radarFilterMemo.key === memoKey) return _radarFilterMemo.items;

  const decodedMap = getDecodedRadarMap(radarData);
  if (!decodedMap) return [];

  const needTextSearch = qNorm.length >= 2;
  const lookup = needTextSearch ? getOfflineAyahSearchIndex().byKey : getOfflineAyahQuickMaps().rawMap;

  const seen = new Set();
  const items = [];
  for (const [kA, links] of decodedMap.entries()) {
    const recA = lookup.get(kA);
    if (!recA) continue;
    const memA = isPageMemorizedIn(pagesMap, recA.page);
    if (effScope === 'memorized' && !memA) continue;

    for (let i = 0; i < links.length; i++) {
      const ln = links[i];
      if (wantType !== 'all' && ln.type !== wantType) continue;
      const recB = lookup.get(ln.targetKey);
      if (!recB) continue;
      const memB = isPageMemorizedIn(pagesMap, recB.page);
      if (effScope === 'memorized' && !memB) continue;

      const sig = kA < ln.targetKey ? `${kA}|${ln.targetKey}` : `${ln.targetKey}|${kA}`;
      if (seen.has(sig)) continue;

      if (needTextSearch) {
        const match = recA.normSurah.includes(qNorm) || recB.normSurah.includes(qNorm) ||
          recA.normText.includes(qNorm) || recB.normText.includes(qNorm);
        if (!match) continue;
      }
      seen.add(sig);
      items.push({ recA, recB, ln, bothMem: memA && memB });
    }
  }

  items.sort((x, y) => (Number(y.bothMem) - Number(x.bothMem)) || (y.ln.score - x.ln.score));
  _radarFilterMemo = { key: memoKey, items };
  return items;
}

function getCachedRadarPreviewHtml(recA, recB, ln) {
  const ck = `${recA.key}|${recB.key}`;
  if (_radarDiffPreviewCache.has(ck)) return _radarDiffPreviewCache.get(ck);
  const diffPreview = renderRadarDiffPairHtml(
    recA.text, recB.text, ln.spanA, ln.spanB, recA.surah, recA.ayah, recB.surah, recB.ayah
  );
  if (_radarDiffPreviewCache.size >= RADAR_DIFF_PREVIEW_CACHE_MAX) {
    const oldest = _radarDiffPreviewCache.keys().next().value;
    _radarDiffPreviewCache.delete(oldest);
  }
  _radarDiffPreviewCache.set(ck, diffPreview.htmlA);
  return diffPreview.htmlA;
}

async function renderRadarTab(resetLimit = false) {
  if (resetLimit) radarTabState.limit = 25;
  const listEl = document.getElementById('radarTabList');
  const moreEl = document.getElementById('radarTabMoreWrap');
  const countEl = document.getElementById('radarTabCount');
  if (!listEl) return;

  syncRadarUI();
  if (!radarGraphData) {
    listEl.innerHTML = `<div class="empty-state">جاري تحميل رادار المتشابهات أوفلاين...</div>`;
    if (moreEl) moreEl.innerHTML = '';
    await loadMutashabihatRadar();
  }
  if (!radarGraphData) {
    listEl.innerHTML = `<div class="empty-state">تعذر تحميل بيانات الرادار.</div>`;
    return;
  }

  const effScope = resolveEffectiveRadarScope(state.settings, state.pages);
  const qNorm = normalizeQuranSearch(radarTabState.query || '', true);
  const wantType = radarTabState.type || 'all';
  const items = getMemoizedRadarItems(radarGraphData, state.pages, effScope, wantType, qNorm, appStateVersion);

  if (countEl) {
    const scopeTxt = effScope === 'memorized' ? 'ضمن محفوظك' : 'في المصحف كاملاً';
    countEl.textContent = `${items.length.toLocaleString('en-US')} متشابه ${scopeTxt} — يعمل أوفلاين بالكامل`;
  }

  renderedMutSubVersion.radar = appStateVersion;
  dirtyTabs.mutashabihat = false;

  if (!items.length) {
    listEl.innerHTML = `
      <div class="empty-state">
        <div style="font-weight:800;color:var(--text);margin-bottom:4px;">لا توجد نتائج مطابقة</div>
        <div class="help-text">${effScope === 'memorized' ? 'جرّب التبديل إلى «المصحف كاملاً» أو توسيع محفوظك.' : 'جرّب كلمة بحث أخرى أو نوع تشابه آخر.'}</div>
      </div>
    `;
    if (moreEl) moreEl.innerHTML = '';
    return;
  }

  const visible = items.slice(0, radarTabState.limit);
  listEl.innerHTML = visible.map(({ recA, recB, ln }) => {
    const tLabel = RADAR_TYPE_LABELS[ln.type] || 'اختلاف لفظي';
    const previewHtml = getCachedRadarPreviewHtml(recA, recB, ln);
    return `
      <div class="radar-list-card">
        <div class="radar-list-head">
          <div class="radar-list-refs">${escapeHtml(recA.surahName)} (${recA.ayah}) ⇄ ${escapeHtml(recB.surahName)} (${recB.ayah})</div>
          <span class="radar-type-badge is-${ln.type}">${tLabel}</span>
        </div>
        <div class="radar-list-preview">${previewHtml}</div>
        <div class="radar-list-foot">
          <span class="help-text" style="margin:0;">ص ${recA.page} ⇄ ص ${recB.page}</span>
          <button type="button" class="btn btn-soft btn-sm" onclick="openRadarDiffModal('${escapeAttr(recA.key)}', '${escapeAttr(recB.key)}')">مقارنة الفوارق</button>
        </div>
      </div>
    `;
  }).join('');

  if (moreEl) {
    const rem = items.length - visible.length;
    moreEl.innerHTML = rem > 0
      ? `<button type="button" class="btn btn-outline" onclick="loadMoreRadarTab()">عرض المزيد (${rem} متبقٍ)</button>`
      : '';
  }
}

function setMutSub(sub) {
  const target = sub === 'imp' ? 'my' : sub;
  ['radar', 'lib', 'my'].forEach(k => {
    const el = document.getElementById('mut-' + k);
    if (el) el.style.display = k === target ? 'block' : 'none';
  });
  document.getElementById('mSubRadar')?.classList.toggle('active', target === 'radar');
  document.getElementById('mSubLib')?.classList.toggle('active', target === 'lib');
  document.getElementById('mSubMy')?.classList.toggle('active', target === 'my');
  if (sub === 'imp') {
    const impFold = document.getElementById('mut-imp');
    if (impFold) impFold.open = true;
  }
  if (target === 'radar' && (renderedMutSubVersion.radar !== appStateVersion || dirtyTabs.mutashabihat)) renderRadarTab(false);
  if (target === 'my' && (renderedMutSubVersion.my !== appStateVersion || dirtyTabs.mutashabihat)) renderMyMutashabihat();
  if (target === 'lib' && (renderedMutSubVersion.lib !== appStateVersion || dirtyTabs.mutashabihat)) renderMutLibrary();
}

function addMutashabihRecord(p1, p2, note) {
  if (!isPageNumber(p1) || !isPageNumber(p2) || p1 === p2) return false;
  const a = Math.min(p1, p2), b = Math.max(p1, p2);
  const exists = state.mutashabihat.some(m => m.p1 === a && m.p2 === b && normalizeAr(m.note) === normalizeAr(note));
  if (exists) return false;
  state.mutashabihat.unshift({
    id: 'm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    p1: a, p2: b, note: note || '', createdAt: todayStr()
  });
  saveState();
  return true;
}

function addManualMutashabih() {
  const p1 = parseInt(document.getElementById('mutP1').value, 10);
  const p2 = parseInt(document.getElementById('mutP2').value, 10);
  const note = document.getElementById('mutNote').value.trim();
  if (!p1 || !p2 || p1 < 1 || p1 > 604 || p2 < 1 || p2 > 604 || p1 === p2) {
    return showToast('أدخل رقمي صفحتين صحيحين ومختلفين (1–604)');
  }
  addMutashabihRecord(p1, p2, note);
  document.getElementById('mutP1').value = '';
  document.getElementById('mutP2').value = '';
  document.getElementById('mutNote').value = '';
  renderMyMutashabihat();
  showToast('تم حفظ الربط التبادلي للمتشابه');
}

function renderMyMutashabihat() {
  renderedMutSubVersion.my = appStateVersion;
  dirtyTabs.mutashabihat = false;
  const sFilter = document.getElementById('mutSurahFilter').value;
  const q = normalizeAr(document.getElementById('mutSearch').value);
  const container = document.getElementById('myMutList');

  const items = state.mutashabihat.filter(m => {
    if (sFilter !== 'all') {
      const s = SURAHS.find(x => x.id === Number(sFilter));
      const inP1 = m.p1 >= s.start && m.p1 <= s.end;
      const inP2 = m.p2 >= s.start && m.p2 <= s.end;
      if (!inP1 && !inP2) return false;
    }
    if (q) {
      const text = normalizeAr(`${m.note} ${pageLabel(m.p1)} ${pageLabel(m.p2)}`);
      if (!text.includes(q)) return false;
    }
    return true;
  });

  if (!items.length) {
    container.innerHTML = `<div class="card empty-state"><div style="font-weight:800;font-size:0.95rem;color:var(--text);margin-bottom:4px;">لم تُضف متشابهات بعد</div><p class="help-text">أضف من المكتبة الجاهزة أو اربط صفحتين من الأعلى.</p><div style="margin-top:12px;"><button type="button" class="btn btn-primary btn-sm" onclick="setMutSub('lib')">تصفّح المكتبة الجاهزة</button></div></div>`;
    return;
  }

  container.innerHTML = items.map(m => `
    <div class="list-item">
      <div class="list-item-head">
        <div style="font-weight:800;font-size:0.9rem;">
          <button type="button" class="mut-page-link" onclick="openPageReader(${m.p1}${m.ayah1Key ? `, '${escapeAttr(m.ayah1Key)}'` : ''})">${escapeHtml(formatMutAyahLabel(m.p1, m.ayah1Key))}</button>
          <span style="margin:0 6px;color:var(--gold);" aria-hidden="true">⇄</span>
          <button type="button" class="mut-page-link" onclick="openPageReader(${m.p2}${m.ayah2Key ? `, '${escapeAttr(m.ayah2Key)}'` : ''})">${escapeHtml(formatMutAyahLabel(m.p2, m.ayah2Key))}</button>
        </div>
        <button type="button" class="btn btn-danger btn-sm" onclick="deleteMut('${m.id}')">حذف</button>
      </div>
      <div style="font-size:0.84rem;color:var(--text);">${escapeHtml(m.note || 'بدون وصف')}</div>
      <div class="actions-row">
        <button type="button" class="btn btn-soft btn-sm" onclick="reviewMutPair(${m.p1}, ${m.p2})">تمت مراجعتهما معاً اليوم</button>
        <button type="button" class="btn btn-outline btn-sm" onclick="openPageReader(${m.p1}${m.ayah1Key ? `, '${escapeAttr(m.ayah1Key)}'` : ''})">قراءة ${m.ayah1Key ? 'الآية الأولى' : `ص ${m.p1}`}</button>
        <button type="button" class="btn btn-outline btn-sm" onclick="openPageReader(${m.p2}${m.ayah2Key ? `, '${escapeAttr(m.ayah2Key)}'` : ''})">قراءة ${m.ayah2Key ? 'الآية الثانية' : `ص ${m.p2}`}</button>
      </div>
    </div>
  `).join('');
}

function reviewMutPair(p1, p2) {
  const memorized = [p1, p2].filter(p => getPage(p).status !== 'none');
  if (!memorized.length) return showToast('الصفحتان غير محفوظتين بعد');
  memorized.forEach(p => setPageData(p, { lastReviewed: todayStr() }, true));
  renderGlobalStats();
  showToast(`سُجّلت مراجعة ص ${memorized.join(' و ص ')} اليوم`);
}

function deleteMut(id) {
  const before = JSON.stringify(state);
  state.mutashabihat = state.mutashabihat.filter(m => m.id !== id);
  saveState();
  renderMyMutashabihat();
  toastWithUndo('تم حذف المتشابه', before);
}

function renderMutLibrary() {
  renderedMutSubVersion.lib = appStateVersion;
  dirtyTabs.mutashabihat = false;
  const cats = [...new Set(MUTASHABIHAT_LIBRARY.map(x => x.cat))];
  const container = document.getElementById('mutLibList');
  container.innerHTML = cats.map(cat => {
    const list = MUTASHABIHAT_LIBRARY.filter(x => x.cat === cat);
    return `
      <div class="card">
        <div class="card-title">
          <span>${cat} (${list.length})</span>
          <button type="button" class="btn btn-soft btn-sm" onclick="addLibraryCategory('${escapeAttr(cat)}')">+ إضافة التصنيف كاملاً</button>
        </div>
        ${list.map(item => {
          const added = state.mutashabihat.some(m => m.p1 === Math.min(item.p1,item.p2) && m.p2 === Math.max(item.p1,item.p2));
          return `
            <div style="border-top:1px solid var(--border);padding:10px 0;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
              <div style="flex:1;min-width:200px;">
                <div style="font-size:0.84rem;font-weight:800;color:var(--primary);">${pageLabel(item.p1)} ⇄ ${pageLabel(item.p2)}</div>
                <div style="font-size:0.8rem;color:var(--muted);">${item.note}</div>
              </div>
              <button type="button" class="btn ${added?'btn-outline':'btn-primary'} btn-sm" onclick="addLibraryItem(${item.p1},${item.p2},'${escapeAttr(item.note)}')">${added?'مضاف ✓':'+ إضافة'}</button>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }).join('');
}

function addLibraryItem(p1, p2, note) {
  const ok = addMutashabihRecord(p1, p2, note);
  renderMutLibrary();
  showToast(ok ? 'تمت الإضافة لدليلك الشخصي' : 'هذا المتشابه موجود مسبقاً');
}

function addLibraryCategory(cat) {
  let count = 0;
  MUTASHABIHAT_LIBRARY.filter(x => x.cat === cat).forEach(x => {
    if (addMutashabihRecord(x.p1, x.p2, x.note)) count++;
  });
  renderMutLibrary();
  showToast(count ? `تمت إضافة ${count} متشابهات من «${cat}»` : 'جميع متشابهات هذا التصنيف مضافة مسبقاً');
}

function runSmartExtract() {
  const text = document.getElementById('smartTextInput').value.trim();
  const statusEl = document.getElementById('extractStatus');

  if (!text) return showToast('الصق نص المتشابهات أولاً للاستخراج المحلي');
  const items = localParseMutashabihat(text);
  if (!items.length) {
    statusEl.textContent = 'لم يتم العثور على أزواج صفحات واضحة في النص. اكتب رقمي صفحتين أو اسمي سورتين في كل سطر.';
    return;
  }
  showPreviewTable(items);
  statusEl.textContent = `تم استخراج ${items.length} متشابه محلياً.`;
}

function localParseMutashabihat(text) {
  const lines = text.split(/\n+/).map(l => l.trim()).filter(Boolean);
  const out = [];
  for (const line of lines) {
    const norm = line.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
    // «آية 61 ص 9»: numbers written after ص / صفحة are the pages
    const marked = [...norm.matchAll(/(?:^|\s)(?:ص|صفحة|صفحه)\s*(\d{1,3})\b/g)].map(m => Number(m[1])).filter(isPageNumber);
    const nums = marked.length >= 2 ? marked : (norm.match(/\b([1-9]|[1-9]\d|[1-5]\d\d|60[0-4])\b/g) || []).map(Number).filter(n => n >= 1 && n <= 604);
    if (nums.length >= 2 && nums[0] !== nums[1]) {
      out.push({ p1: nums[0], p2: nums[1], note: line });
      continue;
    }
    const normAr = normalizeAr(norm);
    const foundSurahs = [];
    for (const s of SURAHS) {
      if (s.name.length >= 3 && normAr.includes(normalizeAr(s.name))) foundSurahs.push(s);
    }
    if (foundSurahs.length >= 2) {
      out.push({ p1: foundSurahs[0].start, p2: foundSurahs[1].start, note: line });
    }
  }
  return out;
}

function showPreviewTable(items) {
  previewMutItems = items.map(x => ({ checked: true, p1: Number(x.p1), p2: Number(x.p2), note: String(x.note || '') }));
  const tbody = document.getElementById('previewTbody');
  tbody.innerHTML = previewMutItems.map((it, i) => `
    <tr>
      <td><input type="checkbox" checked onchange="previewMutItems[${i}].checked=this.checked" /></td>
      <td><input type="number" class="input" style="width:72px;padding:5px;" min="1" max="604" value="${it.p1}" onchange="previewMutItems[${i}].p1=Number(this.value)" /></td>
      <td><input type="number" class="input" style="width:72px;padding:5px;" min="1" max="604" value="${it.p2}" onchange="previewMutItems[${i}].p2=Number(this.value)" /></td>
      <td><input type="text" class="input" style="width:100%;min-width:160px;padding:5px;" value="${escapeAttr(it.note)}" onchange="previewMutItems[${i}].note=this.value" /></td>
    </tr>
  `).join('');
  document.getElementById('previewCard').style.display = 'block';
}

function toggleAllPreview(val) {
  previewMutItems.forEach(x => x.checked = val);
  document.querySelectorAll('#previewTbody input[type="checkbox"]').forEach(cb => cb.checked = val);
}

function commitPreviewMutashabihat() {
  let added = 0;
  previewMutItems.filter(x => x.checked).forEach(x => {
    if (addMutashabihRecord(x.p1, x.p2, x.note)) added++;
  });
  document.getElementById('previewCard').style.display = 'none';
  setMutSub('my');
  showToast(`تم حفظ ${added} متشابه في دليلك الشخصي`);
}

// ========================
// 12. BACKUP & REPORT
// ========================
function generateAnalysisReport() {
  const g = getUnitStats(1, 604);
  const completedSurahs = SURAHS.filter(s => getUnitStats(s.start, s.end).memorized === (s.end - s.start + 1)).length;
  const bms = getBookmarksArray();

  const surahStats = SURAHS.map(s => ({ ...s, ...getUnitStats(s.start, s.end) }));
  const weakSurahs = surahStats
    .filter(s => s.weak > 0 || s.shaky > 0)
    .sort((a, b) => (b.weak * 3 + b.shaky) - (a.weak * 3 + a.shaky))
    .slice(0, 12);

  const weakPages = [];
  const shakyPages = [];
  for (let p = 1; p <= 604; p++) {
    const pd = getPage(p);
    if (pd.status === 'weak') weakPages.push(pd.note ? `${p} (${pd.note})` : String(p));
    if (pd.status === 'shaky') shakyPages.push(pd.note ? `${p} (${pd.note})` : String(p));
  }

  let r = isDemoMode ? `⚠️ وضع المعاينة التجريبية (بيانات غير حقيقية)\n` : '';
  r += `تقرير مقياس الحفظ — ${todayStr()}\n`;
  r += `━━━━━━━━━━━━━━━━━━━━\n`;
  r += `• السور المحفوظة بالكامل: ${completedSurahs} / 114 سورة\n`;
  r += `• الصفحات المحفوظة: ${g.memorized} / 604 (قوة الإتقان: ${g.score}%)\n`;
  r += `• التوزيع: متقن ${g.mastered} | تحتاج تثبيت ${g.shaky} | ضعيف ${g.weak} | متأخر ${g.overdue}\n`;
  r += `• الآيات المعلّمة (Bookmarks): ${bms.length} | المتشابهات: ${state.mutashabihat.length}\n\n`;

  if (weakSurahs.length) {
    r += `أكثر السور حاجة للتثبيت:\n`;
    weakSurahs.forEach(s => {
      r += `- سورة ${s.name} (${s.score}%): ضعيف ${s.weak}، تحتاج تثبيت ${s.shaky}\n`;
    });
    r += `\n`;
  }
  if (weakPages.length) r += `الصفحات الضعيفة (${weakPages.length}):\n${weakPages.slice(0, 35).join('، ')}\n\n`;
  if (shakyPages.length) r += `الصفحات التي تحتاج تثبيت (${shakyPages.length}):\n${shakyPages.slice(0, 35).join('، ')}\n\n`;
  const tjCounts = {};
  bms.forEach(b => {
    if (b.reason === 'tajweed' && b.tajweedType && TAJWEED_SUBTYPES[b.tajweedType]) {
      tjCounts[b.tajweedType] = (tjCounts[b.tajweedType] || 0) + 1;
    }
  });
  const tjSorted = Object.entries(tjCounts).sort((a, b) => b[1] - a[1]);
  if (tjSorted.length) {
    r += `توزيع ملاحظات التجويد:\n` + tjSorted.map(([k, n]) => `- ${TAJWEED_SUBTYPES[k]}: ${n}`).join('\n') + `\n\n`;
  }

  if (bms.length) {
    r += `أبرز الآيات المعلّمة (${bms.length}):\n`;
    bms.slice(0, 20).forEach(b => {
      const lbl = BOOKMARK_REASONS[b.reason]?.label || 'علامة';
      const tjSub = (b.reason === 'tajweed' && b.tajweedType && TAJWEED_SUBTYPES[b.tajweedType])
        ? ` / ${TAJWEED_SUBTYPES[b.tajweedType]}` : '';
      r += `- ${b.surahName} (${b.ayah}) [ص ${b.page} - ${lbl}${tjSub}]${b.note ? ': ' + b.note : ''}\n`;
    });
  }
  return r.trim();
}

function refreshReportPreview() {
  document.getElementById('reportPreview').value = generateAnalysisReport();
  updateStorageUsageUI();
}

async function copyAnalysisReport() {
  const txt = generateAnalysisReport();
  document.getElementById('reportPreview').value = txt;
  try {
    await navigator.clipboard.writeText(txt);
    showToast('تم نسخ التقرير للحافظة');
  } catch {
    const ta = document.getElementById('reportPreview');
    ta.select();
    document.execCommand('copy');
    showToast('تم نسخ التقرير');
  }
}

function openFeedbackLink() {
  if (!isFeedbackConfigured()) return;
  window.open(FEEDBACK_URL, '_blank', 'noopener,noreferrer');
}

function exportBackup() {
  try { localStorage.setItem('atqin_last_backup', String(Date.now())); } catch {}
  const blob = new Blob([JSON.stringify(isDemoMode ? realStateBackup : state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `miqyas-hifz-backup-${todayStr()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  showToast('تم تنزيل ملف النسخة الاحتياطية');
}

function importBackup(input) {
  const file = input.files[0];
  if (!file) return;
  const mode = document.querySelector('input[name="importMode"]:checked').value;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = sanitizeBackup(JSON.parse(reader.result));
      if (isDemoMode) exitDemoMode();
      const before = JSON.stringify(state);
      if (mode === 'replace') {
        state = { ...defaultState(), ...data, settings: { ...defaultState().settings, ...data.settings } };
      } else {
        mergeBackup(state, data);
      }
      saveState();
      applyTheme();
      renderAll();
      toastWithUndo(mode === 'merge' ? 'تم دمج البيانات بنجاح' : 'تم استبدال البيانات بنجاح', before);
    } catch {
      showToast('هذا الملف ليس نسخة احتياطية من أتقن — لم يتغيّر شيء');
    }
    input.value = '';
  };
  reader.readAsText(file);
}

function resetAllData() {
  if (!confirm('هل أنت متأكد من مسح جميع تقييمات الصفحات وعلامات الآيات والمتشابهات؟')) return;
  if (!confirm('تأكيد نهائي: لا يمكن التراجع بعد التصفير إلا بوجود نسخة احتياطية JSON.')) return;
  if (isDemoMode) exitDemoMode();
  onboardingDoneLabel = '';
  state = defaultState();
  saveState();
  renderAll();
  refreshReportPreview();
  showToast('تم تصفير جميع البيانات');
}

// ========================
// 13. HELPERS & INIT
// ========================
function statusArabic(st) {
  return st === 'mastered' ? 'متقن' : st === 'shaky' ? 'تحتاج تثبيت' : st === 'weak' ? 'ضعيف' : 'غير محفوظ';
}
function escapeHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function escapeAttr(s) {
  return escapeHtml(s).replace(/'/g, '&#39;');
}

function renderAll() {
  markTabsDirty();
  renderGlobalStats();
  if (isMushafDrawerVisible()) renderMushaf();
  if (document.getElementById('tab-review')?.classList.contains('active')) renderReview(false);
  if (document.getElementById('tab-quiz')?.classList.contains('active')) {
    syncQuizSetupUI();
    dirtyTabs.quiz = false;
  }
  if (document.getElementById('tab-mutashabihat')?.classList.contains('active')) {
    const activeSub = document.getElementById('mSubMy')?.classList.contains('active')
      ? 'my'
      : (document.getElementById('mSubLib')?.classList.contains('active') ? 'lib' : 'radar');
    if (activeSub === 'radar') renderRadarTab(false);
    else if (activeSub === 'lib') renderMutLibrary();
    else renderMyMutashabihat();
  }
  if (document.getElementById('tab-backup')?.classList.contains('active')) {
    refreshReportPreview();
    dirtyTabs.backup = false;
  }
}

// ========================
// 14. PWA SERVICE WORKER & INSTALL PROMPT
// ========================
let deferredInstallPrompt = null;

const UA = navigator.userAgent;
const isIOS = /iPad|iPhone|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(UA);
// UA detection is best-effort: some in-app browsers look exactly like Chrome/Safari
const isInApp = /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|; wv\)/.test(UA);
const isBrave = !!navigator.brave;
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

function installHelpText() {
  if (isInApp) return 'أنت داخل متصفح تطبيق آخر، ولا يمكن التثبيت منه. انسخ الرابط وافتحه في ' + (isIOS ? 'Safari.' : 'Chrome.');
  if (isIOS) return 'في Safari: اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية».';
  if (isAndroid && isBrave) return 'تثبيت Brave قد لا يكتمل على بعض الأجهزة أو يفتح بشريط العنوان. ننصح بفتح الرابط في Chrome.';
  if (isAndroid) return 'من قائمة المتصفح ⋮ اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».';
  return 'ابحث في قائمة المتصفح أو شريط العنوان عن خيار تثبيت التطبيق.';
}

function shouldShowMobileInstallPill(standalone, hasDeferredPrompt, isIosSafari) {
  if (standalone) return false;
  return Boolean(hasDeferredPrompt || isIosSafari);
}

function setInstallButton(visible) {
  const standalone = isStandalone();
  const showGeneric = Boolean(visible && !standalone);
  const btn = document.getElementById('pwaInstallBtn');
  if (btn) {
    btn.style.display = showGeneric ? 'inline-flex' : 'none';
    btn.classList.remove('btn-primary');
    btn.classList.add('btn-outline');
  }
  const toolsBtn = document.getElementById('toolsInstallBtn');
  if (toolsBtn) toolsBtn.style.display = showGeneric ? 'inline-flex' : 'none';
  const mobilePill = document.getElementById('mobileInstallPillBtn');
  if (mobilePill) {
    const showPill = Boolean(visible) && shouldShowMobileInstallPill(standalone, Boolean(deferredInstallPrompt), isIOS && !isInApp);
    mobilePill.style.display = showPill ? 'inline-flex' : 'none';
  }
}

let installHelpOpener = null;

function showInstallHelp(text) {
  const dlg = document.getElementById('installHelp');
  if (!dlg) return;
  installHelpOpener = document.activeElement;
  document.getElementById('installHelpText').textContent = text || installHelpText();
  document.getElementById('installNativeBtn').hidden = !deferredInstallPrompt;
  dlg.hidden = false;
  if (typeof syncLayerInertState === 'function') syncLayerInertState();
  const firstBtn = [...dlg.querySelectorAll('button')].find(b => !b.hidden && !b.disabled);
  firstBtn?.focus({ preventScroll: true });
}

function closeInstallHelp() {
  const dlg = document.getElementById('installHelp');
  if (!dlg || dlg.hidden) return;
  dlg.hidden = true;
  if (typeof syncLayerInertState === 'function') syncLayerInertState();
  installHelpOpener?.focus?.({ preventScroll: true });
  installHelpOpener = null;
}

async function copyAppLink() {
  const link = location.origin + location.pathname;
  try {
    await navigator.clipboard.writeText(link);
    showToast('نُسخ الرابط');
  } catch (e) {
    window.prompt('انسخ الرابط:', link);
  }
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  setInstallButton(!isStandalone());
});

// Not proof that an icon was created (a browser can fire this for a shortcut the launcher drops)
window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  setInstallButton(false);
  showInstallHelp('ابحث عن أيقونة «أتقن» في جهازك. إن لم تظهر خلال دقيقة فافتح الرابط في Chrome وثبّته منه.');
});

async function runNativeInstall() {
  const event = deferredInstallPrompt;
  if (!event) return showInstallHelp();
  deferredInstallPrompt = null; // prompt() can only be used once per event
  closeInstallHelp();
  try {
    await event.prompt();
    const choice = await event.userChoice;
    if (choice && choice.outcome === 'accepted') setInstallButton(false);
    else setInstallButton(!isStandalone());
  } catch (e) {
    setInstallButton(!isStandalone());
    showInstallHelp();
  }
}

function triggerPwaInstall() {
  // Warn first where installation is known to be unreliable
  if (deferredInstallPrompt && !isInApp && !(isAndroid && isBrave)) return runNativeInstall();
  showInstallHelp();
}

window.addEventListener('load', () => setInstallButton(!isStandalone()));

if ('serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let swReloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || swReloaded) return;
    swReloaded = true;
    try { window.location.reload(); } catch {}
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => { try { reg.update(); } catch {} })
      .catch(() => {});
  });
}


// ========================
// 15. FULL 604 MAP, SHAREABLE ACHIEVEMENT CARD, SWIPE & KEYBOARD SHORTCUTS
// ========================
function openFullMapModal() {
  if (!isDesktopDrawerMode() && mushafDrawerOpen) closeMushafDrawer();
  fullMapSelectedPage = null;
  document.getElementById('fullMapModal').classList.add('open');
  renderFullMap();
}

function closeFullMapModal() {
  document.getElementById('fullMapModal').classList.remove('open');
}

function setMapFilter(f) {
  fullMapFilter = f;
  document.querySelectorAll('#mapFilterPills .pill').forEach(p => p.classList.toggle('active', p.dataset.mf === f));
  renderFullMap();
}

function computeMapGridNavPage(currentPage, key, cols = 21) {
  const p = Number(currentPage);
  if (!isPageNumber(p)) return 1;
  if (key === 'Home') return 1;
  if (key === 'End') return 604;
  // RTL Mushaf layout: ArrowLeft advances (+1), ArrowRight goes back (-1)
  if (key === 'ArrowLeft') return Math.min(604, p + 1);
  if (key === 'ArrowRight') return Math.max(1, p - 1);
  const step = Math.max(1, Number(cols) || 21);
  if (key === 'ArrowDown') return Math.min(604, p + step);
  if (key === 'ArrowUp') return Math.max(1, p - step);
  return p;
}

function renderFullMap() {
  const grid = document.getElementById('fullMapGrid');
  if (!grid) return;
  const bmMap = getBookmarksCountMap();
  const focusPage = isPageNumber(fullMapSelectedPage) ? fullMapSelectedPage : 1;
  let html = '';
  for (let i = 0; i < JUZS.length; i++) {
    const j = JUZS[i];
    let cells = '';
    for (let p = j.start; p <= j.end; p++) {
      const pd = getPage(p);
      const overdue = isPageOverdue(p);
      const hasBm = (bmMap[p] || 0) > 0;
      const visualSt = overdue ? 'overdue' : (pd.status || 'none');

      let match = true;
      if (fullMapFilter === 'needsWork') match = (pd.status === 'weak' || pd.status === 'shaky');
      else if (fullMapFilter === 'bookmarks') match = hasBm;
      else if (fullMapFilter === 'overdue') match = overdue;
      else if (fullMapFilter === 'mastered') match = (pd.status === 'mastered');
      else if (fullMapFilter === 'none') match = (pd.status === 'none');

      const sel = fullMapSelectedPage === p ? 'selected' : '';
      const tabIdx = p === focusPage ? '0' : '-1';
      const stLabel = overdue ? 'متقن متأخر' : statusArabic(pd.status);
      const bmLabel = hasBm ? '، آيات معلّمة' : '';
      cells += `<button type="button" class="mcell st-${visualSt} ${hasBm ? 'has-bm' : ''} ${match ? '' : 'dim'} ${sel}" data-p="${p}" tabindex="${tabIdx}" aria-label="صفحة ${p}: ${stLabel}${bmLabel}" aria-pressed="${sel ? 'true' : 'false'}">${p}</button>`;
    }
    html += `<div class="juz-row"><span class="juz-row-lbl" aria-hidden="true">ج${j.id}</span><div class="juz-cells">${cells}</div></div>`;
  }
  grid.innerHTML = html;
  renderMapFooter();
}

function renderMapFooter() {
  const bar = document.getElementById('mapFooterBar');
  if (!bar) return;
  if (!fullMapSelectedPage) {
    bar.innerHTML = `<span class="help-text" style="margin:0;">اختر أي صفحة من الخريطة لمعاينتها أو فتحها (الضغط مجدداً يفتح القارئ مباشرة).</span>`;
    return;
  }
  const p = fullMapSelectedPage;
  const pd = getPage(p);
  const stTxt = isPageOverdue(p) ? 'متقن (متأخر)' : statusArabic(pd.status);
  bar.innerHTML = `
    <div>
      <b>${pageLabel(p)}</b>
      <span style="font-size:0.75rem;color:var(--muted);margin-right:6px;">· ${stTxt}</span>
    </div>
    <div class="actions-row">
      <button type="button" class="btn btn-primary btn-sm" onclick="openPageReader(${p})">فتح للقراءة</button>
      <button type="button" class="btn btn-outline btn-sm" onclick="closeFullMapModal(); jumpToPage(${p});">تفاصيل</button>
    </div>
  `;
}

// Single delegated click & roving-tabindex keyboard listener for all 604 squares
document.getElementById('fullMapGrid').addEventListener('click', (e) => {
  const cell = e.target.closest('.mcell');
  if (!cell) return;
  const p = parseInt(cell.dataset.p, 10);
  if (!p) return;
  haptic(8);
  if (fullMapSelectedPage === p) {
    openPageReader(p);
    return;
  }
  const prevSel = document.querySelector('#fullMapGrid .mcell.selected');
  if (prevSel) {
    prevSel.classList.remove('selected');
    prevSel.setAttribute('aria-pressed', 'false');
    prevSel.setAttribute('tabindex', '-1');
  }
  document.querySelectorAll('#fullMapGrid .mcell[tabindex="0"]').forEach(c => c.setAttribute('tabindex', '-1'));
  cell.classList.add('selected');
  cell.setAttribute('aria-pressed', 'true');
  cell.setAttribute('tabindex', '0');
  fullMapSelectedPage = p;
  renderMapFooter();
});

document.getElementById('fullMapGrid').addEventListener('keydown', (e) => {
  const cell = e.target.closest('.mcell');
  if (!cell) return;
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
  e.preventDefault();
  const curP = parseInt(cell.dataset.p, 10);
  const cols = window.innerWidth >= 560 ? 21 : 7;
  const nextP = computeMapGridNavPage(curP, e.key, cols);
  const nextCell = document.querySelector(`#fullMapGrid .mcell[data-p="${nextP}"]`);
  if (nextCell) {
    cell.setAttribute('tabindex', '-1');
    nextCell.setAttribute('tabindex', '0');
    nextCell.focus();
  }
});

// Shareable Achievement Card (Canvas)
async function openShareCardModal() {
  document.getElementById('shareCardModal').classList.add('open');
  const shareBtn = document.getElementById('nativeShareCardBtn');
  if (shareBtn) {
    shareBtn.style.display = (navigator.share && navigator.canShare) ? 'inline-flex' : 'none';
  }
  try {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
  } catch {}
  drawShareCardCanvas();
}

function closeShareCardModal() {
  document.getElementById('shareCardModal').classList.remove('open');
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawShareCardCanvas() {
  const canvas = document.getElementById('shareCardCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;

  const st = getUnitStats(1, 604);
  let completedSurahs = 0;
  for (let i = 0; i < SURAHS.length; i++) {
    const s = SURAHS[i];
    let mem = true;
    for (let p = s.start; p <= s.end; p++) {
      if (getPage(p).status === 'none') { mem = false; break; }
    }
    if (mem) completedSurahs++;
  }
  const { streak } = getStreakData();

  // Deep emerald background with soft glows
  ctx.fillStyle = '#0B1D19';
  ctx.fillRect(0, 0, W, H);

  const g1 = ctx.createRadialGradient(W * 0.85, H * 0.08, 40, W * 0.85, H * 0.08, 520);
  g1.addColorStop(0, 'rgba(16, 185, 129, 0.24)');
  g1.addColorStop(1, 'rgba(16, 185, 129, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  const g2 = ctx.createRadialGradient(W * 0.15, H * 0.88, 30, W * 0.15, H * 0.88, 460);
  g2.addColorStop(0, 'rgba(234, 179, 8, 0.16)');
  g2.addColorStop(1, 'rgba(234, 179, 8, 0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);

  // Outer card border
  drawRoundedRect(ctx, 44, 44, W - 88, H - 88, 42);
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.32)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Subtle demo badge when in Demo Mode
  if (isDemoMode) {
    const bw = 220, bh = 36, bx = (W - bw) / 2, by = 58;
    drawRoundedRect(ctx, bx, by, bw, bh, 18);
    ctx.fillStyle = 'rgba(234, 179, 8, 0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(234, 179, 8, 0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#eab308';
    ctx.font = '800 20px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('معاينة تجريبية', W / 2, by + 25);
  }

  // Title
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#10b981';
  ctx.font = '900 72px Cairo, sans-serif';
  ctx.fillText('أتقن', W / 2, isDemoMode ? 176 : 165);

  ctx.fillStyle = '#849ca6';
  ctx.font = '700 30px Cairo, sans-serif';
  ctx.fillText('ملخص متابعة وتثبيت حفظ القرآن الكريم', W / 2, isDemoMode ? 228 : 220);

  // Mastery Ring
  const cx = W / 2, cy = 445, radius = 152;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = '#13252d';
  ctx.lineWidth = 26;
  ctx.stroke();

  const startAng = -Math.PI / 2;
  const endAng = startAng + (Math.PI * 2 * Math.max(0, Math.min(100, st.score)) / 100);
  if (st.score > 0) {
    const ringGrad = ctx.createLinearGradient(cx - radius, cy, cx + radius, cy);
    ringGrad.addColorStop(0, '#10b981');
    ringGrad.addColorStop(1, '#eab308');
    ctx.beginPath();
    ctx.arc(cx, cy, radius, startAng, endAng);
    ctx.strokeStyle = ringGrad;
    ctx.lineWidth = 26;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  ctx.fillStyle = '#f1f6f8';
  ctx.font = '900 84px Cairo, sans-serif';
  ctx.fillText(`${st.score}%`, cx, cy + 20);
  ctx.fillStyle = '#849ca6';
  ctx.font = '700 26px Cairo, sans-serif';
  ctx.fillText('قوة الإتقان الكلية', cx, cy + 68);

  // 4 Bento Stat Boxes (2x2)
  const cards = [
    { val: formatShareRatio(st.memorized, 604), lbl: 'إجمالي الصفحات المحفوظة', color: '#10b981' },
    { val: `${st.mastered}`, lbl: 'الصفحات المتقنة', color: '#34d399' },
    { val: formatShareRatio(completedSurahs, 114), lbl: 'السور المكتملة', color: '#eab308' },
    { val: formatArabicDays(streak), lbl: 'سلسلة الالتزام', color: '#fb923c' }
  ];
  const cardW = 450, cardH = 175, gap = 36, startX = (W - (cardW * 2 + gap)) / 2, startY = 665;
  cards.forEach((c, idx) => {
    const col = idx % 2, row = Math.floor(idx / 2);
    const x = startX + col * (cardW + gap);
    const y = startY + row * (cardH + gap);
    drawRoundedRect(ctx, x, y, cardW, cardH, 28);
    ctx.fillStyle = '#0e1d23';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = c.color;
    ctx.font = '900 54px Cairo, sans-serif';
    ctx.fillText(c.val, x + cardW / 2, y + 84);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 25px Cairo, sans-serif';
    ctx.fillText(c.lbl, x + cardW / 2, y + 136);
  });

  // Segmented distribution bar
  const barX = startX, barY = 1090, barW = cardW * 2 + gap, barH = 26;
  drawRoundedRect(ctx, barX, barY, barW, barH, 13);
  ctx.fillStyle = '#13252d';
  ctx.fill();
  ctx.save();
  drawRoundedRect(ctx, barX, barY, barW, barH, 13);
  ctx.clip();
  let curX = barX + barW;
  const segs = [
    { n: st.mastered, color: '#10b981' },
    { n: st.shaky, color: '#f59e0b' },
    { n: st.weak, color: '#f43f5e' }
  ];
  segs.forEach(s => {
    const sw = (s.n / 604) * barW;
    if (sw > 0) {
      curX -= sw;
      ctx.fillStyle = s.color;
      ctx.fillRect(curX, barY, sw, barH);
    }
  });
  ctx.restore();

  ctx.fillStyle = '#849ca6';
  ctx.font = '700 24px Cairo, sans-serif';
  ctx.fillText(`متقن ${st.mastered}  ·  تحتاج تثبيت ${st.shaky}  ·  ضعيف ${st.weak}`, W / 2, 1165);

  // Footer
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.font = '600 22px Cairo, sans-serif';
  ctx.fillText(`${todayStr()}  |  abdulrahmankhlifat.github.io/quran-app`, W / 2, 1255);
}

function downloadShareCard() {
  const canvas = document.getElementById('shareCardCanvas');
  if (!canvas) return;
  const a = document.createElement('a');
  a.download = `atqin-progress-${todayStr()}.png`;
  a.href = canvas.toDataURL('image/png');
  a.click();
  haptic(12);
  showToast('تم حفظ بطاقة إنجازك كصورة');
}

function shareAchievementCard() {
  const canvas = document.getElementById('shareCardCanvas');
  if (!canvas || !canvas.toBlob) return downloadShareCard();
  canvas.toBlob(async (blob) => {
    if (!blob) return downloadShareCard();
    const file = new File([blob], `atqin-progress-${todayStr()}.png`, { type: 'image/png' });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: 'إنجازي في تطبيق أتقن', files: [file] });
        return;
      }
    } catch {}
    downloadShareCard();
  }, 'image/png');
}

// Mobile Mushaf Gestures: Horizontal RTL Swipe + Long-Press (~400ms) Ayah Editor + Canvas Tap-to-Toggle HUD
(function initReaderGestures() {
  const body = document.getElementById('readerBody');
  const sheet = document.getElementById('mushafSheet');
  const editorBox = document.getElementById('ayahEditorContainer');
  if (!body || !sheet) return;
  let startX = 0, startY = 0, tracking = false, moved = false, longPressTimer = null, shieldTimer = null;

  function clearNativeSelection() {
    try { window.getSelection?.()?.removeAllRanges?.(); } catch {}
  }

  function releaseEditorShield() {
    if (shieldTimer) { clearTimeout(shieldTimer); shieldTimer = null; }
    editorBox?.classList.remove('long-press-shield');
  }

  function clearLongPress() {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  }

  function startGesture(clientX, clientY, target) {
    if (!readerPage || listenerSession.active) return;
    startX = clientX;
    startY = clientY;
    tracking = true;
    moved = false;
    clearLongPress();

    // Long-press (~400ms) on any ayah in normal mobile mode opens #ayahEditor
    if (!isDesktopDrawerMode() && !readerMaskMode && !getActiveTopDialog()) {
      const ayahEl = target?.closest?.('.ayah-span');
      const key = ayahEl?.dataset?.key;
      if (key && !target.closest('.ayah-end')) {
        longPressTimer = setTimeout(() => {
          longPressTimer = null;
          if (!tracking || moved) return;
          _readerSuppressClickUntil = Date.now() + 500;
          clearNativeSelection();
          haptic(12);
          if (editorBox) {
            editorBox.classList.add('long-press-shield');
            if (shieldTimer) clearTimeout(shieldTimer);
            shieldTimer = setTimeout(releaseEditorShield, 360);
          }
          selectReaderAyah(key);
          clearNativeSelection();
        }, 400);
      }
    }
  }

  function moveGesture(clientX, clientY) {
    if (!tracking) return;
    const dx = clientX - startX;
    const dy = clientY - startY;
    if (Math.hypot(dx, dy) > 10) {
      moved = true;
      clearLongPress();
    }
  }

  function endGesture(clientX, clientY, isTouch) {
    releaseEditorShield();
    if (!tracking) return;
    tracking = false;
    clearLongPress();
    if (Date.now() < _readerSuppressClickUntil) clearNativeSelection();
    const dx = clientX - startX;
    const dy = clientY - startY;
    if (isTouch && readerPage && !listenerSession.active && Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      _readerSuppressClickUntil = Date.now() + 450;
      navigateReaderPage(dx > 0 ? 1 : -1);
      return;
    }
    if (moved) {
      _readerSuppressClickUntil = Date.now() + 250;
    }
  }

  body.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { clearLongPress(); tracking = false; return; }
    startGesture(e.touches[0].clientX, e.touches[0].clientY, e.target);
  }, { passive: true });
  body.addEventListener('touchmove', (e) => {
    if (!tracking || e.touches.length !== 1) return;
    moveGesture(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });
  body.addEventListener('touchend', (e) => {
    if (!e.changedTouches.length) return;
    endGesture(e.changedTouches[0].clientX, e.changedTouches[0].clientY, true);
  }, { passive: true });
  body.addEventListener('touchcancel', () => { tracking = false; clearLongPress(); releaseEditorShield(); }, { passive: true });

  // Pointer/mouse long-press support for desktop DevTools mobile emulation & touchscreens
  body.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || isDesktopDrawerMode()) return;
    startGesture(e.clientX, e.clientY, e.target);
  });
  body.addEventListener('mousemove', (e) => {
    if (!tracking || isDesktopDrawerMode()) return;
    moveGesture(e.clientX, e.clientY);
  });
  body.addEventListener('mouseup', (e) => {
    if (!tracking || isDesktopDrawerMode()) return;
    endGesture(e.clientX, e.clientY, false);
  });

  // Suppress native Android/iOS Copy/Select/Touch-to-Search callout on Mushaf & non-input Ayah Editor chrome
  sheet.addEventListener('contextmenu', (e) => {
    if (!isDesktopDrawerMode() && !listenerSession.active) e.preventDefault();
  });
  if (editorBox) {
    editorBox.addEventListener('contextmenu', (e) => {
      if (isDesktopDrawerMode()) return;
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag !== 'input' && tag !== 'textarea') e.preventDefault();
    });
  }

  // Tapping parchment margin outside .ayah-span on mobile also toggles HUD / dismisses open tray
  body.addEventListener('click', (e) => {
    if (isDesktopDrawerMode() || listenerSession.active || getActiveTopDialog()) return;
    if (Date.now() < _readerSuppressClickUntil) return;
    if (e.target.closest('.ayah-span, button, a, input, select, .tajweed-bar, .reader-mut-bar, .first-hint')) return;
    const selText = typeof window.getSelection === 'function' ? String(window.getSelection() || '').trim() : '';
    if (selText) return;
    handleMobileMushafCanvasTap();
  });
})();

function openGuideModal() {
  document.getElementById('guideModal').classList.add('open');
}

function closeGuideModal() {
  document.getElementById('guideModal').classList.remove('open');
}

// ========================
// 16. DAILY QURANIC QUOTE («إشراقة اليوم»)
// ========================
let currentDailyQuoteIdx = 0;

function getDailyQuoteIndex(dateStr, total = (typeof DAILY_QURAN_QUOTES !== 'undefined' ? DAILY_QURAN_QUOTES.length : 22)) {
  const n = Math.max(1, Number(total) || 1);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (!m) return 0;
  const utcDay = Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000);
  return ((utcDay % n) + n) % n;
}

function renderDailyQuoteContent(idx) {
  if (typeof DAILY_QURAN_QUOTES === 'undefined' || !DAILY_QURAN_QUOTES.length) return;
  const safeIdx = ((idx % DAILY_QURAN_QUOTES.length) + DAILY_QURAN_QUOTES.length) % DAILY_QURAN_QUOTES.length;
  currentDailyQuoteIdx = safeIdx;
  const q = DAILY_QURAN_QUOTES[safeIdx];
  const typeEl = document.getElementById('dailyQuoteType');
  const textEl = document.getElementById('dailyQuoteText');
  const srcEl = document.getElementById('dailyQuoteSource');
  if (typeEl) typeEl.textContent = q.type;
  if (textEl) textEl.textContent = `«${q.text}»`;
  if (srcEl) srcEl.textContent = `— ${q.source}`;
}

function openDailyQuoteModal(manual = false) {
  if (typeof DAILY_QURAN_QUOTES === 'undefined' || !DAILY_QURAN_QUOTES.length) return;
  const today = todayStr();
  const idx = getDailyQuoteIndex(today, DAILY_QURAN_QUOTES.length);
  renderDailyQuoteContent(idx);
  if (!manual && !isDemoMode && state?.settings) {
    state.settings.lastDailyQuoteDate = today;
    saveState(false);
  }
  document.getElementById('dailyQuoteModal')?.classList.add('open');
}

function cycleDailyQuote() {
  if (typeof DAILY_QURAN_QUOTES === 'undefined' || !DAILY_QURAN_QUOTES.length) return;
  renderDailyQuoteContent(currentDailyQuoteIdx + 1);
  haptic(6);
}

function closeDailyQuoteModal() {
  const today = todayStr();
  if (!isDemoMode && state?.settings && state.settings.lastDailyQuoteDate !== today) {
    state.settings.lastDailyQuoteDate = today;
    saveState(false);
  }
  document.getElementById('dailyQuoteModal')?.classList.remove('open');
}

function syncDailyQuoteSettingUI() {
  const cb = document.getElementById('dailyQuoteToggle');
  if (cb) cb.checked = state?.settings?.dailyQuoteEnabled !== false;
}

function toggleDailyQuoteSetting(enabled) {
  if (!state?.settings) return;
  state.settings.dailyQuoteEnabled = Boolean(enabled);
  saveState(false);
  showToast(enabled ? 'تم تفعيل إشراقة اليوم عند الفتح' : 'تم إيقاف إشراقة اليوم التلقائية');
}

function maybeShowDailyQuoteOnBoot() {
  if (isDemoMode || !state?.settings) return;
  if (state.settings.dailyQuoteEnabled === false) return;
  const today = todayStr();
  if (state.settings.lastDailyQuoteDate === today) return;
  if (getUnitStats(1, 604).memorized === 0) return; // Don't interrupt brand-new 0-page onboarding
  if (getActiveTopDialog()) return;
  openDailyQuoteModal(false);
}

function closeTopLayer() {
  const installDlg = document.getElementById('installHelp');
  if (installDlg && !installDlg.hidden) { closeInstallHelp(); return; }
  const isOpen = id => document.getElementById(id)?.classList.contains('open');
  if (isOpen('listenerSummaryModal')) closeListenerSummary();
  else if (isOpen('radarDiffModal')) closeRadarDiffModal();
  else if (isOpen('tafsirModal')) closeTafsirModal();
  else if (isOpen('dailyQuoteModal')) closeDailyQuoteModal();
  else if (isOpen('guideModal')) closeGuideModal();
  else if (isOpen('shareCardModal')) closeShareCardModal();
  else if (isOpen('fullMapModal')) closeFullMapModal();
  else if (isOpen('unitModal')) closeUnitModal();
  else if (isOpen('quickFillModal')) closeQuickFill();
  else if (!isDesktopDrawerMode() && mushafDrawerOpen) closeMushafDrawer();
  else if (readerToolsOpen) closeReaderToolsSheet();
  else if (listenerSession.active) {
    const { total } = getListenerCounts();
    if (total > 0) openListenerSummary();
    else cancelListenerMode();
  } else if (readerActiveTjRule) closeTajweedExplain();
  else if (readerSelectedKey) closeAyahEditor();
  else if (!isDesktopDrawerMode() && readerMobileTray) closeMobileReaderTray();
  else if (mushafFocusMode) toggleFocusMode(false);
}

const MODAL_Z_ORDER = [
  'listenerSummaryModal',
  'radarDiffModal',
  'tafsirModal',
  'dailyQuoteModal',
  'guideModal',
  'shareCardModal',
  'fullMapModal',
  'unitModal',
  'quickFillModal'
];

function getActiveTopDialog() {
  const installDlg = document.getElementById('installHelp');
  if (installDlg && !installDlg.hidden) return installDlg;
  for (let i = 0; i < MODAL_Z_ORDER.length; i++) {
    const el = document.getElementById(MODAL_Z_ORDER[i]);
    if (el && el.classList.contains('open')) return el;
  }
  if (!isDesktopDrawerMode() && mushafDrawerOpen) {
    const drawer = document.getElementById('mushafDrawer');
    if (drawer && drawer.classList.contains('open')) return drawer;
  }
  if (readerToolsOpen) {
    const tools = document.getElementById('readerToolsSheet');
    if (tools && tools.classList.contains('sheet-open')) return tools;
  }
  return null;
}

function getFocusableElements(container) {
  if (!container) return [];
  const selector = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), summary';
  return [...container.querySelectorAll(selector)].filter(el => {
    if (el.hidden || el.closest('[hidden], [inert]')) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 || r.height > 0;
  });
}

function syncLayerInertState() {
  const activeDialog = getActiveTopDialog();
  const isMobileDrawerActive = activeDialog && activeDialog.id === 'mushafDrawer';
  const isReaderToolsActive = activeDialog && activeDialog.id === 'readerToolsSheet';
  const outerTargets = [
    document.querySelector('.skip-link'),
    document.getElementById('demoBanner'),
    document.querySelector('header.topbar'),
    document.getElementById('desktopNav'),
    document.getElementById('mobileNav')
  ].filter(Boolean);

  outerTargets.forEach(el => {
    const hide = Boolean(activeDialog);
    el.inert = hide;
    if (hide) el.setAttribute('aria-hidden', 'true');
    else el.removeAttribute('aria-hidden');
  });

  const mainEl = document.getElementById('mainContent');
  const workspaceEl = document.getElementById('mushafReaderWorkspace');
  if (mainEl) {
    const hideMain = Boolean(activeDialog) && !isMobileDrawerActive && !isReaderToolsActive;
    mainEl.inert = hideMain;
    if (hideMain) mainEl.setAttribute('aria-hidden', 'true');
    else mainEl.removeAttribute('aria-hidden');
  }
  if (workspaceEl) {
    const hideWs = Boolean(isMobileDrawerActive);
    workspaceEl.inert = hideWs;
    if (hideWs) workspaceEl.setAttribute('aria-hidden', 'true');
    else workspaceEl.removeAttribute('aria-hidden');
    if (isReaderToolsActive) {
      [...workspaceEl.children].forEach(ch => {
        if (ch.id === 'readerToolsSheet' || ch.id === 'readerSheetBackdrop') return;
        ch.inert = true;
        ch.setAttribute('aria-hidden', 'true');
      });
    } else {
      [...workspaceEl.children].forEach(ch => {
        if (ch.id === 'readerToolsSheet' || ch.id === 'readerSheetBackdrop') return;
        ch.inert = false;
        ch.removeAttribute('aria-hidden');
      });
    }
  }

  const ayahSheetOpen = Boolean(document.getElementById('ayahEditorContainer')?.classList.contains('sheet-open'));
  const tjSheetOpen = Boolean(document.getElementById('tajweedExplainContainer')?.classList.contains('sheet-open'));
  const toolsSheetOpen = Boolean(document.getElementById('readerToolsSheet')?.classList.contains('sheet-open'));
  const anyMobileSheetOrDialog = Boolean(activeDialog || ayahSheetOpen || tjSheetOpen || toolsSheetOpen);
  document.body?.classList?.toggle('mobile-sheet-open', anyMobileSheetOrDialog);

  const mobileHudHidden = Boolean(!activeDialog && !isDesktopDrawerMode() && mushafFocusMode && getActiveTabName() === 'mushaf' && !listenerSession.active);
  const topEl = document.getElementById('mushafFloatingTop');
  if (topEl) {
    const hideTop = Boolean(isMobileDrawerActive || isReaderToolsActive || mobileHudHidden);
    topEl.inert = hideTop;
    if (hideTop) topEl.setAttribute('aria-hidden', 'true');
    else topEl.removeAttribute('aria-hidden');
  }
  const locEl = document.getElementById('mushafFloatingLocation');
  if (locEl) {
    const hideLoc = Boolean(anyMobileSheetOrDialog || mobileHudHidden);
    locEl.inert = hideLoc;
    if (hideLoc) locEl.setAttribute('aria-hidden', 'true');
    else locEl.removeAttribute('aria-hidden');
  }
  const mNav = document.getElementById('mobileNav');
  if (mNav) {
    const hideNav = Boolean(anyMobileSheetOrDialog || mobileHudHidden);
    mNav.inert = hideNav;
    if (hideNav) mNav.setAttribute('aria-hidden', 'true');
    else mNav.removeAttribute('aria-hidden');
  }

  // Never mark #toast inert; only mark non-topmost open modals inert
  MODAL_Z_ORDER.forEach(id => {
    const m = document.getElementById(id);
    if (!m) return;
    const isUnderlying = m.classList.contains('open') && m !== activeDialog;
    m.inert = isUnderlying;
    if (isUnderlying) m.setAttribute('aria-hidden', 'true');
    else m.removeAttribute('aria-hidden');
  });
}

// Phone Back button closes the top-most open modal one layer at a time without leaving the app
(function initLayers() {
  const layers = [...document.querySelectorAll('.modal-backdrop')];
  const focusBefore = new Map();
  let pushedDepth = history.state?.layerDepth || 0;
  let ignorePopCount = 0;

  function sync() {
    const openCount = layers.filter(l => l.classList.contains('open')).length;
    while (openCount > pushedDepth) {
      pushedDepth++;
      try { history.pushState({ layer: 1, layerDepth: pushedDepth }, ''); } catch {}
    }
    if (openCount < pushedDepth) {
      const diff = pushedDepth - openCount;
      pushedDepth = openCount;
      ignorePopCount += diff;
      try { history.go(-diff); } catch {}
    }
    syncLayerInertState();
  }

  window.addEventListener('popstate', () => {
    if (ignorePopCount > 0) {
      ignorePopCount--;
      return;
    }
    if (pushedDepth > 0) pushedDepth--;
    closeTopLayer();
    sync();
  });

  const observer = new MutationObserver(() => {
    const anyModalOpen = layers.some(l => l.classList.contains('open'));
    if (anyModalOpen && mushafFocusMode) {
      mushafFocusMode = false;
      document.body?.classList?.remove('mushaf-focus-mode');
      document.getElementById('btnFocusToggle')?.setAttribute('aria-pressed', 'false');
      document.getElementById('mobileZenBtn')?.setAttribute('aria-pressed', 'false');
      const lbl = document.getElementById('focusToggleLabel');
      if (lbl) lbl.textContent = 'تركيز';
    }
    syncLayerInertState();
    layers.forEach(l => {
      const open = l.classList.contains('open');
      if (open && !focusBefore.has(l)) {
        focusBefore.set(l, document.activeElement);
        l.querySelector('.close-btn, .tafsir-close-btn')?.focus({ preventScroll: true });
      } else if (!open && focusBefore.has(l)) {
        const prev = focusBefore.get(l);
        focusBefore.delete(l);
        if (prev && !prev.closest?.('[inert]')) prev.focus?.({ preventScroll: true });
      }
    });
    sync();
  });
  layers.forEach(l => observer.observe(l, { attributes: true, attributeFilter: ['class'] }));

  // Focus trap (Tab / Shift+Tab) scoped strictly to the topmost open modal or #installHelp
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const topDlg = getActiveTopDialog();
    if (!topDlg) return;
    const focusables = getFocusableElements(topDlg);
    if (!focusables.length) {
      e.preventDefault();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (e.shiftKey) {
      if (!topDlg.contains(active) || active === first) {
        e.preventDefault();
        last.focus();
      }
    } else {
      if (!topDlg.contains(active) || active === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });
})();

// Desktop Keyboard Shortcuts (Esc, ArrowLeft/ArrowRight, Space in Reader)
document.addEventListener('keydown', (e) => {
  const tag = (document.activeElement?.tagName || '').toLowerCase();
  const typing = tag === 'input' || tag === 'textarea' || tag === 'select';

  if (e.key === 'Escape') { closeTopLayer(); return; }

  if (typing) return;
  if ((e.key === 'Enter' || e.code === 'Space') && tag === 'tajweed') {
    e.preventDefault();
    e.stopPropagation();
    const tjEl = document.activeElement;
    const ayahEl = tjEl.closest?.('.ayah-span');
    const key = ayahEl?.dataset?.key;
    const ruleKey = tjEl.dataset?.tj || normalizeTajweedClass(tjEl.getAttribute('class'));
    const activeFilter = state.settings.tajweedFilter || 'all';
    if (key && ruleKey && readerTajweedMode && !readerMaskMode && doesRuleMatchFilter(ruleKey, activeFilter)) {
      const ayahObj = readerAyahs.find(a => a.key === key);
      if (ayahObj) renderTajweedExplain(ayahObj, ruleKey, tjEl.textContent || '');
    }
    return;
  }
  if ((e.key === 'Enter' || e.code === 'Space') && document.activeElement?.classList.contains('ayah-span')) {
    e.preventDefault();
    const k = document.activeElement.dataset?.key;
    if (k) handleReaderAyahClick(k, e, true);
    return;
  }
  if (getActiveTabName() === 'mushaf' && !getActiveTopDialog() && readerPage && !listenerSession.active) {
    if (e.key === 'ArrowLeft') { e.preventDefault(); navigateReaderPage(1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); navigateReaderPage(-1); }
    else if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      toggleFocusMode();
    }
    else if (e.code === 'Space' && tag !== 'button' && document.activeElement?.getAttribute('role') !== 'button') {
      e.preventDefault();
      toggleReaderMask();
    }
  }
});

// RTL Drawer Swipe-Right-to-Close (Mobile/Tablet) & Responsive Resize Sync
(() => {
  const drawer = document.getElementById('mushafDrawer');
  if (drawer && typeof drawer.addEventListener === 'function') {
    let sx = 0, sy = 0, active = false;
    drawer.addEventListener('touchstart', (e) => {
      if (isDesktopDrawerMode() || !mushafDrawerOpen || e.touches.length !== 1) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      active = true;
    }, { passive: true });
    drawer.addEventListener('touchend', (e) => {
      if (!active || !e.changedTouches.length) return;
      active = false;
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (dx > 60 && Math.abs(dx) > Math.abs(dy) * 1.4) closeMushafDrawer();
    }, { passive: true });
  }
  if (typeof window.matchMedia === 'function') {
    const mq = window.matchMedia('(min-width: 1024px)');
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', () => {
        refreshViewportMetricsCache();
        syncMushafDrawerA11y();
        syncMobileFloatingHud();
        fitMushafToViewport(true);
      });
    }
  }
  let _fitResizeTimer = null;
  if (typeof window.addEventListener === 'function') {
    const onVpChange = () => {
      refreshViewportMetricsCache();
      clearTimeout(_fitResizeTimer);
      _fitResizeTimer = setTimeout(() => {
        refreshViewportMetricsCache();
        syncMobileFloatingHud();
        fitMushafToViewport(true);
      }, 90);
    };
    window.addEventListener('resize', onVpChange, { passive: true });
    window.addEventListener('orientationchange', onVpChange, { passive: true });
    window.addEventListener('pagehide', flushPendingNavSave);
  }
  if (typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushPendingNavSave();
    });
  }
  if (document.fonts && typeof document.fonts.ready?.then === 'function') {
    document.fonts.ready.then(() => {
      mushafFitCache.clear();
      fitMushafToViewport(true);
    });
  }
})();

// Safe Boot Guard: non-critical helpers never block rendering the Mushaf page
function safeBootStep(label, fn) {
  try {
    fn();
  } catch (err) {
    try { console.warn('[Atqin boot]', label, err); } catch {}
  }
}

// Boot
safeBootStep('purgeOldCaches', purgeOldCaches);
document.body?.classList?.add('tab-mushaf-active');
safeBootStep('applyTheme', applyTheme);
safeBootStep('syncFeedbackVisibility', syncFeedbackVisibility);
safeBootStep('initQuickFillSelects', initQuickFillSelects);
safeBootStep('initReciterSelect', initReciterSelect);
safeBootStep('updateStorageUsageUI', updateStorageUsageUI);
safeBootStep('syncDailyQuoteSettingUI', syncDailyQuoteSettingUI);
safeBootStep('syncMushafDrawerA11y', syncMushafDrawerA11y);
safeBootStep('syncMobileFloatingHud', syncMobileFloatingHud);
safeBootStep('syncRadarUI', syncRadarUI);
safeBootStep('renderAll', renderAll);
if (typeof fetch === 'function') {
  safeBootStep('openPageReader', () => {
    const p = resolveInitialMushafPage(state, getLastReadPage());
    Promise.resolve(openPageReader(p)).catch((err) => {
      try { console.warn('[Atqin boot] openPageReader', err); } catch {}
    });
  });
  setTimeout(() => safeBootStep('dailyQuote', maybeShowDailyQuoteOnBoot), 450);
}

// Non-blocking background hydration of bundled 604-page Mushaf, Drawer pre-warm & Radar after initial paint
(() => {
  const prewarmDrawer = () => {
    if (!isDesktopDrawerMode() && !mushafDrawerOpen && dirtyTabs.drawerDataDirty) {
      safeBootStep('prewarmMushafDrawer', renderMushaf);
    }
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(prewarmDrawer, { timeout: 1400 });
  else setTimeout(prewarmDrawer, 700);

  const warm = () => {
    if (typeof fetch !== 'function') return;
    loadBundledMushaf().then(() => {
      if (state.settings.radarLayerEnabled) {
        loadMutashabihatRadar().then(() => {
          if (radarGraphData && readerPage) renderReaderSheet();
        });
      }
    }).catch(() => {});
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(warm, { timeout: 2500 });
  else setTimeout(warm, 1200);
})();

// Protect progress: persistent storage + backup reminder every 3 weeks
(() => {
  try {
    if (!localStorage.getItem(STORAGE_KEY)) return;
    navigator.storage?.persist?.().catch(() => {});
    const last = Number(localStorage.getItem('atqin_last_backup'));
    if (!last) {
      localStorage.setItem('atqin_last_backup', String(Date.now()));
    } else if (Date.now() - last > 21 * 86400000) {
      setTimeout(() => showToast('تذكير: صدّر نسخة احتياطية JSON لحفظ تقدمك', null, 6000), 1500);
    }
  } catch {}
})();
