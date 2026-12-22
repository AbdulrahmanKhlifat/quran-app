// ========================
// 2. STATE & STORAGE (100% BACKWARD-COMPATIBLE WITH miqyas_hifz_v3)
// ========================
const STORAGE_KEY = 'miqyas_hifz_v3';
const API_KEY_STORAGE = 'miqyas_gemini_key';
const QURAN_CACHE_KEY = 'miqyas_quran_page_cache_v1';
const TAJWEED_CACHE_KEY = 'miqyas_tajweed_cache_v1';
const LAST_PAGE_KEY = 'miqyas_last_page_v1';
const FEEDBACK_URL = 'https://github.com/abdulrahmankhlifat/quran-app/issues/new'; // استبدله برابط Google Form أو واتساب إذا رغبت
const QURAN_CACHE_MAX = 65;
const TAJWEED_CACHE_MAX = 40;

function defaultState() {
  return {
    pages: {},
    mutashabihat: [],
    ayahBookmarks: {},
    settings: {
      dailyTarget: 10,
      staleDays: 30,
      theme: 'dark',
      readerFontSize: 1.56,
      tajweedFilter: 'all',
      reciter: 'Husary_Muallim_128kbps',
      audioSpeed: 1,
      audioRepeat: 1
    },
    dailyLog: {}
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
let smartFileData = null;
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

// Unified shared audio engine (streaming only — zero permanent storage!)
const quranAudio = new Audio();
quranAudio.preload = 'auto';
const preloadAudio = new Audio();
preloadAudio.preload = 'auto';
let audioState = {
  barOpen: false,
  playing: false,
  loading: false,
  mode: 'page', // 'page' | 'ayah'
  page: null,
  ayahKey: null,
  ayahIndex: -1,
  repeatLeft: 1,
  seqId: 0
};
let quizMode = 'pages'; // 'pages' | 'ayah'
let fullMapFilter = 'all';
let fullMapSelectedPage = null;
let wakeLockSentinel = null;
let celebratedGoalDate = '';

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
  const quizOpen = Boolean(quizState && quizState.index < quizState.pages.length);
  const audioPlaying = Boolean(audioState && audioState.playing);
  if (readerOpen || quizOpen || audioPlaying) acquireWakeLock();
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
  const arLetters = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];
  const today = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    const count = (state.dailyLog[key] || []).length;
    days.push({ key, letter: arLetters[d.getDay()], done: count > 0, count, isToday: i === 0 });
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

function renderStreakStrip() {
  const el = document.getElementById('streakStrip');
  if (!el) return;
  const { days, streak } = getStreakData();
  const label = streak > 0
    ? `سلسلة الالتزام: <span class="streak-count">${streak} ${streak === 1 ? 'يوم' : streak === 2 ? 'يومان' : streak <= 10 ? 'أيام' : 'يوماً'}</span>`
    : 'ابدأ مراجعتك اليوم لبناء سلسلة التزام';
  el.innerHTML = `
    <div class="streak-info">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--flame)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>
      <span>${label}</span>
    </div>
    <div class="streak-days" title="آخر 7 أيام">
      ${days.map(d => `
        <div class="sday ${d.done ? 'done' : ''} ${d.isToday ? 'today' : ''}" title="${d.key}: ${d.count} صفحة">
          <span class="sday-dot">${d.done ? '✓' : ''}</span>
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

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    return {
      ...defaultState(),
      ...parsed,
      settings: { ...defaultState().settings, ...(parsed.settings || {}) },
      pages: parsed.pages || {},
      mutashabihat: Array.isArray(parsed.mutashabihat) ? parsed.mutashabihat : [],
      ayahBookmarks: parsed.ayahBookmarks && typeof parsed.ayahBookmarks === 'object' ? parsed.ayahBookmarks : {},
      dailyLog: parsed.dailyLog || {}
    };
  } catch {
    return defaultState();
  }
}

function saveState() {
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
      text: 'وَقَالُوا لَن تَمَسَّنَا النَّارُ إِلَّا أَيَّامًا مَّعْدُودَةً قُلْ أَتَّخَذْتُمْ عِندَ اللَّهِ عَهْدًا فَلَن يُخْلِفَ اللَّهُ عَهْدَهُ أَمْ تَقُولُونَ عَلَى اللَّهِ مَا لَا تَعْلَمُونَ',
      reason: 'mutashabih', note: 'في البقرة «أياماً معدودة» وفي آل عمران «أياماً معدودات»', updatedAt: recent
    },
    '7:107': {
      key: '7:107', surah: 7, surahName: 'الأعراف', ayah: 107, page: 164,
      text: 'فَأَلْقَىٰ عَصَاهُ فَإِذَا هِيَ ثُعْبَانٌ مُّبِينٌ',
      reason: 'forget', note: 'الربط مع الآية التي تليها (ونزع يده)', updatedAt: recent
    },
    '11:84': {
      key: '11:84', surah: 11, surahName: 'هود', ayah: 84, page: 231,
      text: 'وَإِلَىٰ مَدْيَنَ أَخَاهُمْ شُعَيْبًا قَالَ يَا قَوْمِ اعْبُدُوا اللَّهَ مَا لَكُم مِّنْ إِلَٰهٍ غَيْرُهُ وَلَا تَنقُصُوا الْمِكْيَالَ وَالْمِيزَانَ',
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
    state = buildDemoState();
    document.getElementById('demoBanner').classList.add('active');
    renderAll();
    showToast('تم تفعيل وضع المعاينة التجريبية — بياناتك الحقيقية محفوظة');
  }
}

function exitDemoMode() {
  if (!isDemoMode) return;
  isDemoMode = false;
  state = realStateBackup || loadState();
  realStateBackup = null;
  document.getElementById('demoBanner').classList.remove('active');
  renderAll();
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
  }
  if (!skipSave) saveState();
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
  return { p: Number(p), data: exists ? { ...state.pages[key] } : null, loggedToday, logDate: t };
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
  saveState();
}

// Smart status toggle: tapping the SAME status reverts to the previous status
function applyPageStatusToggle(p, targetStatus, logToday = true) {
  const key = String(p);
  const cur = getPage(p);
  const curStatus = cur.status || 'none';
  const t = todayStr();

  if (curStatus === targetStatus) {
    if (curStatus === 'none' && (cur.prevStatus === undefined || cur.prevStatus === 'none')) {
      return { reverted: false, changed: false, from: 'none', to: 'none' };
    }
    const prevStatus = (cur.prevStatus !== undefined && cur.prevStatus !== curStatus) ? cur.prevStatus : 'none';
    const prevLastReviewed = cur.prevLastReviewed !== undefined
      ? cur.prevLastReviewed
      : (prevStatus === 'none' ? '' : (cur.lastReviewed || ''));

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

function openActiveUnitSmartPage() {
  if (!activeUnit) return;
  const { start, end } = activeUnit.item;
  const pick = getSmartPageForUnit(start, end, getBookmarksCountMap());
  openPageReader(pick.page);
}

function getLastReadPage() {
  try {
    const p = parseInt(localStorage.getItem(LAST_PAGE_KEY) || '', 10);
    return (p >= 1 && p <= 604) ? p : 0;
  } catch { return 0; }
}

function saveLastReadPage(p) {
  try { localStorage.setItem(LAST_PAGE_KEY, String(p)); } catch {}
}

function continueLastRead() {
  const p = getLastReadPage() || 1;
  openPageReader(p);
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

function getDueQueueCount(bmMap = null) {
  const t = todayStr();
  const bmsByPage = bmMap || getBookmarksCountMap();
  let count = 0;
  for (let p = 1; p <= 604; p++) {
    const pd = getPage(p);
    if (pd.status === 'none') continue;
    const bms = bmsByPage[p] || 0;
    const overdue = isPageOverdue(p);
    if (pd.status === 'weak' || pd.status === 'shaky' || bms > 0 || overdue) {
      if (pd.lastReviewed === t && pd.status !== 'weak') continue;
      count++;
    }
  }
  return count;
}

window._toastUndoFn = null;
function showToast(msg, undoFn = null, duration = 2600) {
  const el = document.getElementById('toast');
  window._toastUndoFn = typeof undoFn === 'function' ? undoFn : null;
  if (window._toastUndoFn) {
    el.innerHTML = `<span class="toast-msg">${escapeHtml(msg)}</span><button class="toast-undo" onclick="runToastUndo()">تراجع</button>`;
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
  const t = state.settings.theme || 'dark';
  document.documentElement.setAttribute('data-theme', t);
  document.getElementById('metaThemeColor').setAttribute('content', t === 'dark' ? '#0B1D19' : '#F5F1E6');
  document.getElementById('themeBtn').innerHTML = t === 'dark'
    ? `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`
    : `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;
}

function toggleTheme() {
  state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
  saveState();
  applyTheme();
}

function switchTab(tab) {
  if (audioState && audioState.playing && !readerPage) stopAudioPlayback();
  document.querySelectorAll('.view-section').forEach(s => s.classList.remove('active'));
  document.getElementById('tab-' + tab).classList.add('active');
  document.querySelectorAll('.dtab, .mtab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));

  const dash = document.getElementById('dashboardHeader');
  if (dash) dash.style.display = (tab === 'mushaf') ? '' : 'none';

  if (tab === 'mushaf') renderMushaf();
  if (tab === 'review') renderReview();
  if (tab === 'mutashabihat') { renderMyMutashabihat(); renderMutLibrary(); }
  if (tab === 'backup') refreshReportPreview();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function openBookmarksView() {
  switchTab('mushaf');
  setMushafMode('bookmarks');
}

// ========================
// 4. GLOBAL STATS (BENTO 2x2)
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
  const dueCount = getDueQueueCount(bmMap);

  const lastP = getLastReadPage();
  const crBtn = document.getElementById('continueReadBtn');
  if (crBtn) {
    if (lastP) {
      crBtn.style.display = 'inline-flex';
      document.getElementById('continueReadLabel').textContent = `متابعة ص ${lastP}`;
    } else {
      crBtn.style.display = 'none';
    }
  }

  // Show onboarding welcome card and hide empty stats for brand-new visitors with 0 pages
  const isEmptyFresh = !isDemoMode && st.memorized === 0;
  const wc = document.getElementById('welcomeCard');
  if (wc) wc.style.display = isEmptyFresh ? 'flex' : 'none';
  const sg = document.getElementById('statsGrid');
  if (sg) sg.style.display = isEmptyFresh ? 'none' : '';
  const obw = document.getElementById('overallBarWrap');
  if (obw) obw.style.display = isEmptyFresh ? 'none' : '';

  // Badges
  const topBm = document.getElementById('topBmCount');
  topBm.textContent = bmCount;
  topBm.classList.toggle('empty', bmCount === 0);

  const navDue = document.getElementById('navDueBadge');
  navDue.textContent = dueCount > 99 ? '99+' : dueCount;
  navDue.classList.toggle('empty', dueCount === 0);

  const grid = document.getElementById('statsGrid');
  grid.innerHTML = `
    <div class="stat-card clickable" onclick="switchTab('mushaf'); setMushafMode('surahs'); setFilter('all');">
      <div class="stat-icon ic-emerald">
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>
      </div>
      <div class="stat-body">
        <div class="stat-val">${st.memorized}</div>
        <div class="stat-lbl">إجمالي المحفوظ</div>
        <div class="stat-sub">${completedSurahs} / 114 سورة كاملة</div>
      </div>
    </div>

    <div class="stat-card clickable" onclick="switchTab('mushaf'); setMushafMode('surahs'); setFilter('mastered');">
      <div class="stat-icon ic-emerald">
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
      </div>
      <div class="stat-body">
        <div class="stat-val">${st.mastered}</div>
        <div class="stat-lbl">الصفحات المتقنة</div>
        <div class="stat-sub">نسبة الإتقان: ${st.score}%</div>
      </div>
    </div>

    <div class="stat-card featured-gold clickable" onclick="switchTab('review')">
      <div class="stat-icon ic-gold">
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
      </div>
      <div class="stat-body">
        <div class="stat-val">${dueCount}</div>
        <div class="stat-lbl">ورد اليوم المستحق</div>
        <div class="stat-sub">اضغط لبدء المراجعة</div>
      </div>
    </div>

    <div class="stat-card clickable" onclick="openBookmarksView()">
      <div class="stat-icon ic-flame">
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>
      </div>
      <div class="stat-body">
        <div class="stat-val">${bmCount}</div>
        <div class="stat-lbl">آيات معلّمة</div>
        <div class="stat-sub">ضعيف ${st.weak} · مهزوز ${st.shaky}</div>
      </div>
    </div>
  `;

  document.getElementById('overallPctText').textContent = `${st.score}% (${st.memorized} / 604 ص)`;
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
  document.getElementById('mushafGrid').style.display = mode === 'bookmarks' ? 'none' : 'grid';
  document.getElementById('bookmarksListContainer').style.display = mode === 'bookmarks' ? 'block' : 'none';
  renderMushaf();
}

function setFilter(f) {
  currentFilter = f;
  document.querySelectorAll('#filterPills .pill').forEach(p => p.classList.toggle('active', p.dataset.f === f));
  renderMushaf();
}

function setBmFilter(f) {
  currentBmFilter = f;
  document.querySelectorAll('#bmFilterPills .pill').forEach(p => p.classList.toggle('active', p.dataset.bf === f));
  renderBookmarksList();
}

function normalizeAr(str) {
  return (str || '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\u064B-\u065F\u0670]/g, '').trim();
}

let _searchTimer;
function onSearchInput() {
  clearTimeout(_searchTimer);
  _searchTimer = setTimeout(renderMushaf, 120);
}

function updateQuickJumpBar(rawQ) {
  const bar = document.getElementById('quickJumpBar');
  if (!bar) return;
  const digits = rawQ.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
  const isPureNum = /^[0-9]+$/.test(digits);
  const p = isPureNum ? parseInt(digits, 10) : 0;
  if (p >= 1 && p <= 604) {
    const names = getSurahsForPage(p).map(s => s.name).join(' / ');
    bar.innerHTML = `<span>انتقال سريع: <b>صفحة ${p}</b> (${escapeHtml(names)})</span><button class="btn btn-primary btn-sm" onclick="openPageReader(${p})">فتح للقراءة</button>`;
    bar.classList.add('show');
  } else {
    bar.classList.remove('show');
  }
}

function renderMushaf() {
  const rawQ = document.getElementById('searchInput').value;
  updateQuickJumpBar(rawQ);
  if (mushafMode === 'bookmarks') {
    renderBookmarksList();
    return;
  }
  const qNormDigits = rawQ.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  const q = normalizeAr(qNormDigits);
  const qNum = parseInt(q, 10);
  const list = mushafMode === 'surahs' ? SURAHS : JUZS;
  const type = mushafMode === 'surahs' ? 'surah' : 'juz';
  const bmMap = getBookmarksCountMap();
  const container = document.getElementById('mushafGrid');
  let html = '';

  list.forEach(item => {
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

    const mPct = (st.mastered / st.total * 100).toFixed(1);
    const sPct = (st.shaky / st.total * 100).toFixed(1);
    const wPct = (st.weak / st.total * 100).toFixed(1);
    const pctColor = st.score >= 85 ? 'var(--mastered)' : st.score >= 50 ? 'var(--shaky)' : st.score > 0 ? 'var(--weak)' : 'var(--muted)';

    let badges = '';
    if (st.weak > 0) badges += `<span class="tag tag-w">ضعيف ${st.weak}</span>`;
    if (st.shaky > 0) badges += `<span class="tag tag-s">مهزوز ${st.shaky}</span>`;
    if (bmInUnit > 0) badges += `<span class="tag tag-b">معلّمة ${bmInUnit}</span>`;
    if (st.overdue > 0) badges += `<span class="tag tag-o">تنشيط ${st.overdue}</span>`;
    if (st.mastered === st.total && st.overdue === 0 && bmInUnit === 0) badges += `<span class="tag tag-m">متقن ✓</span>`;

    const smart = getSmartPageForUnit(item.start, item.end, bmMap);
    const isUrgent = smart.reason === 'weak' || smart.reason === 'shaky' || smart.reason === 'bookmark';
    const readLabel = isUrgent ? `مراجعة ص ${smart.page}` : `قراءة ص ${smart.page}`;

    html += `
      <div class="surah-card" onclick="openUnitModal('${type}', ${item.id})">
        <div class="surah-top">
          <div class="surah-name">${mushafMode === 'surahs' ? 'سورة ' : ''}${item.name}</div>
          <span class="surah-num">${item.id}</span>
        </div>
        <div class="surah-meta">
          <span>ص ${item.start}${item.end > item.start ? '–' + item.end : ''} (${st.total})</span>
          <span class="surah-pct" style="color:${pctColor}">${st.score}%</span>
        </div>
        <div class="mini-bar">
          <div class="seg-m" style="width:${mPct}%"></div>
          <div class="seg-s" style="width:${sPct}%"></div>
          <div class="seg-w" style="width:${wPct}%"></div>
        </div>
        <div class="badge-row">${badges}</div>
        <button class="surah-read-btn ${isUrgent ? 'urgent' : ''}" onclick="event.stopPropagation(); openPageReader(${smart.page})">${readLabel}</button>
      </div>
    `;
  });

  container.innerHTML = html || `<div class="empty-state" style="grid-column:1/-1;">لا توجد نتائج مطابقة للبحث أو الفلتر الحالي.</div>`;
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
        <p class="help-text">افتح أي سورة ← اختر <b>«تفاصيل وقراءة»</b> ← اضغط <b>«عرض نص الصفحة»</b>، ثم اضغط على أي آية أخطأت فيها لتحديدها هنا.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = filtered.map(b => {
    const r = BOOKMARK_REASONS[b.reason] || BOOKMARK_REASONS.general;
    const tjLbl = (b.reason === 'tajweed' && b.tajweedType && TAJWEED_SUBTYPES[b.tajweedType])
      ? ` · ${TAJWEED_SUBTYPES[b.tajweedType]}` : '';
    return `
      <div class="list-item">
        <div class="list-item-head">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <b>سورة ${escapeHtml(b.surahName || getSurahName(b.surah))} — آية ${b.ayah}</b>
            <span class="tag ${r.tagClass}">${r.label}${tjLbl}</span>
            <span class="surah-num">ص ${b.page}</span>
          </div>
          <button class="btn btn-danger btn-sm" onclick="removeBookmark('${escapeAttr(b.key)}')">إزالة</button>
        </div>
        ${b.text ? `<div class="ayah-quote">${escapeHtml(b.text)} <span class="ayah-end">﴿${b.ayah}﴾</span></div>` : ''}
        ${b.note ? `<div style="font-size:0.84rem;color:var(--muted);">ملاحظة: ${escapeHtml(b.note)}</div>` : ''}
        <div class="actions-row">
          <button class="btn btn-primary btn-sm" onclick="openPageReader(${b.page}, '${escapeAttr(b.key)}')">فتح الصفحة في المصحف</button>
          <button class="btn btn-soft btn-sm" onclick="markBookmarkFixed('${escapeAttr(b.key)}')">أتقنتها (إزالة العلامة)</button>
        </div>
      </div>
    `;
  }).join('');
}

function removeBookmark(key) {
  delete state.ayahBookmarks[key];
  saveState();
  renderGlobalStats();
  renderMushaf();
  if (activeUnit) renderUnitModal();
  if (readerPage) renderReaderSheet();
  showToast('تمت إزالة علامة الآية');
}

function markBookmarkFixed(key) {
  const b = state.ayahBookmarks[key];
  if (b) setPageData(b.page, { lastReviewed: todayStr() }, true);
  delete state.ayahBookmarks[key];
  saveState();
  renderGlobalStats();
  renderMushaf();
  showToast('ما شاء الله! تمت إزالة العلامة وتسجيل المراجعة');
}

// ========================
// 6. UNIT MODAL (BRUSH & PAGE DETAILS)
// ========================
function openUnitModal(type, id, focusPage = null) {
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
  renderMushaf();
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
      <div class="page-tile st-${pd.status} ${sel}" onclick="handlePageTileClick(${p}, this)">
        ${overdue ? '<span class="overdue-dot" title="تحتاج تنشيط"></span>' : ''}
        <div class="page-num">${p}</div>
        <div class="page-icons">
          ${hasBm ? '<span style="color:var(--blue);" title="آيات معلّمة">●</span>' : ''}
          ${pd.note ? '<span style="color:var(--gold);" title="ملاحظة">●</span>' : ''}
          ${hasMut ? '<span style="color:var(--primary);" title="متشابهات">⇄</span>' : ''}
        </div>
      </div>
    `;
  }
  grid.innerHTML = html;

  const detailBox = document.getElementById('pageDetailBox');
  if (unitTool === 'detail' && selectedDetailPage && selectedDetailPage >= item.start && selectedDetailPage <= item.end) {
    renderPageDetail(selectedDetailPage);
    detailBox.style.display = 'block';
  } else if (unitTool === 'detail') {
    detailBox.innerHTML = `<div class="empty-state" style="padding:12px;">اضغط على أي صفحة أعلاه لعرض تفاصيلها، أو اختر تبويب <b>«فتح للقراءة»</b> للفتح الفوري بضغطة واحدة.</div>`;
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
    const res = applyPageStatusToggle(p, currentBrush, true);
    if (!res.changed) return;
    haptic(res.reverted ? 15 : 10);
    if (el) {
      el.classList.remove('st-mastered', 'st-shaky', 'st-weak', 'st-none');
      el.classList.add('st-' + res.to);
      const dot = el.querySelector('.overdue-dot');
      if (dot && !isPageOverdue(p)) dot.remove();
      else if (!dot && isPageOverdue(p)) {
        const s = document.createElement('span');
        s.className = 'overdue-dot';
        s.title = 'تحتاج تنشيط';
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
          <button class="btn btn-soft btn-sm" onclick="openPageReader(${p}, '${escapeAttr(b.key)}')">عرض الآية</button>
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
          <button class="btn btn-soft btn-sm" onclick="jumpToPage(${other})">انتقال ↗</button>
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
        <button class="btn btn-primary btn-sm" onclick="openPageReader(${p})">عرض نص الصفحة</button>
        <button class="btn btn-soft btn-sm" onclick="markSinglePageReviewed(${p})">راجعتها اليوم</button>
      </div>
    </div>

    <div class="help-text" style="margin-bottom:4px;">اضغط مجدداً على الحالة المفعّلة لإرجاعها لحالتها السابقة:</div>
    <div class="brush-row" style="margin-bottom:12px;margin-top:4px;">
      <button class="brush-btn st-mastered ${pd.status==='mastered'?'selected':''}" onclick="setSinglePageStatus(${p},'mastered')">متقن</button>
      <button class="brush-btn st-shaky ${pd.status==='shaky'?'selected':''}" onclick="setSinglePageStatus(${p},'shaky')">مهزوز</button>
      <button class="brush-btn st-weak ${pd.status==='weak'?'selected':''}" onclick="setSinglePageStatus(${p},'weak')">ضعيف</button>
      <button class="brush-btn st-none ${pd.status==='none'?'selected':''}" onclick="setSinglePageStatus(${p},'none')">غير محفوظ</button>
    </div>

    <label style="font-size:0.78rem;font-weight:700;color:var(--muted);">ملاحظة عامة للصفحة:</label>
    <div style="display:flex;gap:6px;margin-top:4px;margin-bottom:12px;">
      <input type="text" id="detailNoteInput" class="input" style="flex:1;" value="${escapeAttr(pd.note || '')}" placeholder="مثلاً: بداية السطر الخامس - متشابه..." />
      <button class="btn btn-primary btn-sm" onclick="savePageNote(${p})">حفظ</button>
    </div>

    <div style="border-top:1px solid var(--border);padding-top:10px;margin-bottom:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
        <span style="font-size:0.82rem;font-weight:800;">الآيات المعلّمة في هذه الصفحة (${pageBms.length})</span>
        <button class="btn btn-outline btn-sm" onclick="openPageReader(${p})">+ تحديد آية</button>
      </div>
      ${bmHtml || '<div class="help-text">لم تُعلّم أي آية بعد. افتح نص الصفحة واضغط على أي آية لتمييزها.</div>'}
    </div>

    <div style="border-top:1px solid var(--border);padding-top:10px;">
      <div style="font-size:0.82rem;font-weight:800;">المتشابهات المرتبطة (${linked.length})</div>
      ${linkedHtml || '<div class="help-text">لا توجد متشابهات مرتبطة بعد.</div>'}
      <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;">
        <input type="number" id="quickLinkPage" class="input" style="width:110px;" min="1" max="604" placeholder="صفحة مشابهة" />
        <input type="text" id="quickLinkNote" class="input" style="flex:1;min-width:140px;" placeholder="الضابط أو وجه التشابه..." />
        <button class="btn btn-outline btn-sm" onclick="quickLinkMutashabih(${p})">+ ربط</button>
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
  const cur = getPage(p);
  setPageData(p, { status: cur.status === 'none' ? 'mastered' : cur.status, lastReviewed: todayStr() }, true);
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
  showToast('تم تعيين جميع الصفحات كـ «متقن»');
}

function markUnitReviewedToday() {
  if (!activeUnit) return;
  const { start, end } = activeUnit.item;
  const t = todayStr();
  for (let p = start; p <= end; p++) {
    const cur = getPage(p);
    if (cur.status !== 'none') setPageData(p, { lastReviewed: t }, true, true);
  }
  saveState();
  renderUnitModal();
  renderGlobalStats();
  showToast('تم تسجيل مراجعة الصفحات المحفوظة اليوم');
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

function getPageCache() { return _readCacheObj(QURAN_CACHE_KEY); }
function savePageToCache(pageNum, ayahs) { _writeCacheLRU(QURAN_CACHE_KEY, QURAN_CACHE_MAX, pageNum, ayahs); }
function getTajweedCache() { return _readCacheObj(TAJWEED_CACHE_KEY); }
function saveTajweedToCache(pageNum, tjMap) { _writeCacheLRU(TAJWEED_CACHE_KEY, TAJWEED_CACHE_MAX, pageNum, tjMap); }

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
    const cachePages = Object.keys(_readCacheObj(QURAN_CACHE_KEY)).length;
    const tjPages = Object.keys(_readCacheObj(TAJWEED_CACHE_KEY)).length;
    const cacheKB = ((getStorageBytes(qRaw) + getStorageBytes(tRaw)) / 1024).toFixed(0);
    const totalKB = ((getStorageBytes(dataRaw) + getStorageBytes(qRaw) + getStorageBytes(tRaw)) / 1024).toFixed(0);
    el.textContent = `المساحة المستخدمة محلياً: ~${totalKB} KB من ~5,120 KB (بياناتك: ${dataKB} KB · كاش القراءة: ${cachePages} ص · كاش التجويد: ${tjPages} ص ≈ ${cacheKB} KB · الصوتيات: بث مباشر 0 KB)`;
  } catch {
    el.textContent = 'المساحة المستخدمة محلياً: خفيفة وآمنة.';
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
    if (norm) return `<tajweed class="${norm}" data-tj="${norm}">${inner}</tajweed>`;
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
  return sanitizeTajweedHtml(out);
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
  if (cached && typeof cached === 'object' && Object.keys(cached).length) {
    return cached;
  }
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

// === EVERYAYAH STREAMING AUDIO ENGINE ===
function pad3(n) { return String(n).padStart(3, '0'); }

function getActiveReciter() {
  const saved = state.settings.reciter;
  return RECITERS.some(r => r.id === saved) ? saved : RECITERS[0].id;
}

function getAyahAudioUrl(surah, ayah, reciterId = null) {
  const rec = reciterId || getActiveReciter();
  return `https://everyayah.com/data/${rec}/${pad3(surah)}${pad3(ayah)}.mp3`;
}

function initReciterSelect() {
  const sel = document.getElementById('reciterSelect');
  if (!sel) return;
  sel.innerHTML = RECITERS.map(r => `<option value="${r.id}">${escapeHtml(r.name)}</option>`).join('');
  sel.value = getActiveReciter();
  syncAudioBarUI();
}

function syncAudioBarUI() {
  const bar = document.getElementById('readerAudioBar');
  const toggleBtn = document.getElementById('btnAudioToggle');
  const playBtn = document.getElementById('audioPlayBtn');
  const statusEl = document.getElementById('audioStatusText');
  const repBtn = document.getElementById('audioRepeatBtn');
  const spdBtn = document.getElementById('audioSpeedBtn');
  const recSel = document.getElementById('reciterSelect');

  if (bar) bar.style.display = audioState.barOpen ? 'flex' : 'none';
  if (toggleBtn) {
    toggleBtn.classList.toggle('btn-audio-on', audioState.barOpen || audioState.playing);
    toggleBtn.textContent = audioState.playing ? '⏸ استماع' : 'استماع';
  }
  if (playBtn) playBtn.textContent = audioState.loading ? '…' : (audioState.playing ? '⏸' : '▶');
  if (recSel) recSel.value = getActiveReciter();

  const rep = state.settings.audioRepeat !== undefined ? Number(state.settings.audioRepeat) : 1;
  if (repBtn) {
    repBtn.textContent = rep === 0 ? 'تكرار: مستمر' : `تكرار: ${rep}x`;
    repBtn.classList.toggle('active', rep !== 1);
  }
  const spd = Number(state.settings.audioSpeed) || 1;
  if (spdBtn) {
    spdBtn.textContent = `${spd}x`;
    spdBtn.classList.toggle('active', spd !== 1);
  }

  if (statusEl) {
    if (audioState.loading) {
      statusEl.textContent = 'جاري تحميل التلاوة...';
    } else if (audioState.playing && audioState.ayahKey) {
      const a = readerAyahs.find(x => x.key === audioState.ayahKey);
      const repNote = rep === 0 ? ' (تكرار مستمر)' : (rep > 1 ? ` (متبقٍ ${audioState.repeatLeft})` : '');
      statusEl.textContent = a ? `يتلو: ${a.surahName} — آية ${a.ayah}${repNote}` : 'جاري التلاوة...';
    } else if (audioState.ayahKey && audioState.page === readerPage) {
      const a = readerAyahs.find(x => x.key === audioState.ayahKey);
      statusEl.textContent = a ? `متوقف مؤقتاً: ${a.surahName} — آية ${a.ayah}` : 'متوقف مؤقتاً';
    } else {
      statusEl.textContent = readerPage ? `جاهز لتلاوة صفحة ${readerPage}` : 'جاهز للتلاوة';
    }
  }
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

function _playAyahInternal(surah, ayah, key, mode, pageNum, resetRepeat = true) {
  const rep = state.settings.audioRepeat !== undefined ? Number(state.settings.audioRepeat) : 1;
  const spd = Number(state.settings.audioSpeed) || 1;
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

  const url = getAyahAudioUrl(surah, ayah);
  quranAudio.pause();
  quranAudio.src = url;
  quranAudio.playbackRate = spd;
  syncAudioBarUI();
  updatePlayingAyahHighlight();

  quranAudio.play().then(() => {
    if (audioState.seqId !== mySeq) return;
    audioState.loading = false;
    audioState.playing = true;
    syncAudioBarUI();
    syncWakeLock();
    // Preload next ayah silently in page mode for smoother transitions
    if (mode === 'page' && pageNum === readerPage && audioState.ayahIndex >= 0 && audioState.ayahIndex + 1 < readerAyahs.length) {
      const nextA = readerAyahs[audioState.ayahIndex + 1];
      preloadAudio.src = getAyahAudioUrl(nextA.surah, nextA.ayah);
    }
  }).catch((err) => {
    if (audioState.seqId !== mySeq) return;
    if (err && err.name === 'AbortError') return;
    audioState.loading = false;
    audioState.playing = false;
    syncAudioBarUI();
    syncWakeLock();
    showToast('تعذر تشغيل التلاوة — تحقق من الاتصال بالإنترنت');
  });
}

function playSingleAyah(surah, ayah, key, openBar = true) {
  if (openBar && readerPage) audioState.barOpen = true;
  _playAyahInternal(Number(surah), Number(ayah), key || `${surah}:${ayah}`, 'ayah', readerPage, true);
}

function toggleAudioBar() {
  audioState.barOpen = !audioState.barOpen;
  if (audioState.barOpen && !audioState.playing && readerAyahs.length) {
    // Do not force autoplay unexpectedly if paused; just reveal bar ready to play
    syncAudioBarUI();
  } else if (!audioState.barOpen && audioState.playing) {
    stopAudioPlayback();
  } else {
    syncAudioBarUI();
  }
}

function toggleAudioPlay() {
  if (audioState.playing) {
    quranAudio.pause();
    audioState.playing = false;
    audioState.loading = false;
    syncAudioBarUI();
    syncWakeLock();
    return;
  }
  if (audioState.ayahKey && audioState.page === readerPage && quranAudio.src) {
    const mySeq = ++audioState.seqId;
    quranAudio.playbackRate = Number(state.settings.audioSpeed) || 1;
    quranAudio.play().then(() => {
      if (audioState.seqId !== mySeq) return;
      audioState.playing = true;
      syncAudioBarUI();
      syncWakeLock();
    }).catch(() => {
      showToast('تعذر استئناف التلاوة');
    });
    return;
  }
  if (!readerAyahs.length) {
    showToast('انتظر تحميل آيات الصفحة أولاً');
    return;
  }
  const first = readerAyahs[0];
  audioState.barOpen = true;
  _playAyahInternal(first.surah, first.ayah, first.key, 'page', readerPage, true);
}

function stepAudioAyah(delta) {
  if (!readerAyahs.length) return;
  let idx = audioState.ayahIndex;
  if (idx < 0) idx = delta > 0 ? 0 : readerAyahs.length - 1;
  else idx += delta;
  if (idx < 0 || idx >= readerAyahs.length) {
    showToast(delta > 0 ? 'وصلت لآخر آية في الصفحة' : 'أنت عند أول آية في الصفحة');
    return;
  }
  const target = readerAyahs[idx];
  _playAyahInternal(target.surah, target.ayah, target.key, 'page', readerPage, true);
}

function stopAudioPlayback() {
  audioState.seqId++;
  try { quranAudio.pause(); quranAudio.removeAttribute('src'); quranAudio.load(); } catch {}
  audioState.playing = false;
  audioState.loading = false;
  audioState.ayahKey = null;
  audioState.ayahIndex = -1;
  updatePlayingAyahHighlight();
  syncAudioBarUI();
  syncWakeLock();
}

function changeReciter(reciterId) {
  if (!RECITERS.some(r => r.id === reciterId)) return;
  state.settings.reciter = reciterId;
  saveState();
  if (audioState.ayahKey && (audioState.playing || audioState.loading)) {
    const parts = audioState.ayahKey.split(':');
    _playAyahInternal(Number(parts[0]), Number(parts[1]), audioState.ayahKey, audioState.mode, audioState.page, true);
  }
}

function cycleAudioSpeed() {
  const cur = Number(state.settings.audioSpeed) || 1;
  const idx = AUDIO_SPEEDS.indexOf(cur);
  const next = AUDIO_SPEEDS[(idx + 1) % AUDIO_SPEEDS.length];
  state.settings.audioSpeed = next;
  quranAudio.playbackRate = next;
  saveState();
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
}

quranAudio.addEventListener('ended', () => {
  if (!audioState.ayahKey) return;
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
  if (audioState.mode === 'page' && audioState.page === readerPage && audioState.ayahIndex >= 0 && audioState.ayahIndex + 1 < readerAyahs.length) {
    const nextA = readerAyahs[audioState.ayahIndex + 1];
    _playAyahInternal(nextA.surah, nextA.ayah, nextA.key, 'page', readerPage, true);
    return;
  }
  const wasPage = audioState.mode === 'page';
  stopAudioPlayback();
  if (wasPage) showToast('انتهت تلاوة الصفحة');
});

quranAudio.addEventListener('error', () => {
  if (!audioState.ayahKey || !audioState.loading && !audioState.playing) return;
  audioState.playing = false;
  audioState.loading = false;
  syncAudioBarUI();
  syncWakeLock();
  showToast('تعذر تحميل ملف الصوت لهذه الآية');
});

function stripLeadingBasmala(text, surahNum, ayahNum) {
  if (surahNum === 1 || surahNum === 9 || ayahNum !== 1) return text;
  return text.replace(/^بِسۡمِ ٱللَّهِ ٱلرَّحۡمَـٰنِ ٱلرَّحِیمِ\s*/, '')
             .replace(/^بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ\s*/, '')
             .trim();
}

async function fetchQuranPage(pageNum) {
  const cached = _touchCacheLRU(QURAN_CACHE_KEY, pageNum);
  if (Array.isArray(cached) && cached.length) {
    return cached;
  }
  try {
    const res = await fetch(`https://api.alquran.cloud/v1/page/${pageNum}/quran-uthmani`);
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
            page: pageNum,
            text: stripLeadingBasmala(a.text, sNum, aNum)
          };
        });
        savePageToCache(pageNum, mapped);
        return mapped;
      }
    }
  } catch {}

  const res2 = await fetch(`https://api.quran.com/api/v4/verses/by_page/${pageNum}?fields=text_uthmani&per_page=50`);
  if (!res2.ok) throw new Error('تعذر جلب الصفحة من الإنترنت');
  const json2 = await res2.json();
  const verses = json2?.verses || [];
  if (!verses.length) throw new Error('لم يتم العثور على آيات لهذه الصفحة');
  const mapped2 = verses.map(v => {
    const [sStr, aStr] = String(v.verse_key).split(':');
    const sNum = Number(sStr), aNum = Number(aStr);
    return {
      key: v.verse_key,
      surah: sNum,
      surahName: getSurahName(sNum),
      ayah: aNum,
      page: pageNum,
      text: v.text_uthmani
    };
  });
  savePageToCache(pageNum, mapped2);
  return mapped2;
}

function applyReaderFontSize() {
  const sz = Math.max(1.2, Math.min(2.25, Number(state.settings.readerFontSize) || 1.56));
  const sheet = document.getElementById('mushafSheet');
  if (sheet) sheet.style.setProperty('--reader-font', sz.toFixed(2) + 'rem');
}

function adjustReaderFont(delta) {
  const cur = Number(state.settings.readerFontSize) || 1.56;
  const next = Math.max(1.2, Math.min(2.25, Math.round((cur + delta * 0.14) * 100) / 100));
  state.settings.readerFontSize = next;
  saveState();
  applyReaderFontSize();
  haptic(8);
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
        const other = m.p1 === readerPage ? m.p2 : m.p1;
        return `
          <div class="reader-mut-item">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <b style="font-size:0.82rem;color:var(--primary);">مع ${pageLabel(other)}</b>
              <div class="actions-row">
                <button class="btn btn-soft btn-sm" onclick="loadMutComparePage(${other}, 'cmp-${m.id}')">عرض نص ص ${other}</button>
                <button class="btn btn-outline btn-sm" onclick="openPageReader(${other})">الانتقال ↗</button>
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
        <button class="btn btn-gold btn-sm" onclick="toggleReaderMutPanel()">${readerMutExpanded ? 'إخفاء المقارنة' : 'مقارنة فورية'}</button>
      </div>
      ${itemsHtml}
    </div>
  `;
}

function toggleReaderMutPanel() {
  readerMutExpanded = !readerMutExpanded;
  renderReaderMutBar();
}

async function loadMutComparePage(pageNum, targetId) {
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
    const textHtml = ayahs.map(a => `${escapeHtml(a.text)} <span class="ayah-end">﴿${a.ayah}﴾</span>`).join(' ');
    host.innerHTML = `<div class="compare-sheet">${textHtml}</div>`;
    host.dataset.loaded = '1';
  } catch {
    host.innerHTML = `<div class="help-text" style="color:var(--weak);margin-top:6px;">تعذر جلب صفحة ${pageNum} (تحتاج اتصالاً بالإنترنت في المرة الأولى).</div>`;
  }
}

async function openPageReader(pageNum, highlightAyahKey = null, slideDir = 0) {
  stopAudioPlayback();
  readerPage = Math.max(1, Math.min(604, Number(pageNum)));
  const currentReqPage = readerPage;
  if (!isDemoMode) saveLastReadPage(readerPage);
  readerSelectedKey = highlightAyahKey;
  readerActiveTjRule = null;
  readerMaskMode = false;
  readerRevealStage = Object.create(null);
  readerMutExpanded = false;
  readerTajweedMap = null;
  document.getElementById('readerModal').classList.add('open');
  document.getElementById('ayahEditorContainer').innerHTML = '';
  document.getElementById('tajweedExplainContainer').innerHTML = '';
  applyReaderFontSize();
  syncReaderHeader();
  syncTajweedUI();
  syncAudioBarUI();
  renderReaderMutBar();
  syncWakeLock();

  const sheet = document.getElementById('mushafSheet');
  sheet.classList.remove('slide-next', 'slide-prev');
  sheet.innerHTML = `<div class="empty-state" style="font-family:'Cairo',sans-serif;font-size:0.92rem;">جاري تحميل نص صفحة ${readerPage} من المصحف...</div>`;

  try {
    readerAyahs = await fetchQuranPage(currentReqPage);
    if (readerPage !== currentReqPage) return;
    if (readerTajweedMode) {
      loadTajweedForCurrentPage(true);
    }
    renderReaderSheet();
    if (slideDir) {
      void sheet.offsetWidth;
      sheet.classList.add(slideDir > 0 ? 'slide-next' : 'slide-prev');
    }
    if (highlightAyahKey) selectReaderAyah(highlightAyahKey);
    if (currentReqPage < 604) {
      fetchQuranPage(currentReqPage + 1).catch(() => {});
      if (readerTajweedMode) fetchTajweedPage(currentReqPage + 1).catch(() => {});
    }
  } catch (err) {
    sheet.innerHTML = `
      <div class="empty-state" style="font-family:'Cairo',sans-serif;font-size:0.88rem;">
        <div>تعذر تحميل نص الصفحة (تأكد من الاتصال بالإنترنت في المرة الأولى لفتح الصفحة).</div>
        <button class="btn btn-primary btn-sm" style="margin-top:10px;" onclick="openPageReader(${readerPage})">إعادة المحاولة</button>
      </div>
    `;
  }
}

function closePageReader() {
  stopAudioPlayback();
  document.getElementById('readerModal').classList.remove('open');
  readerPage = null;
  readerSelectedKey = null;
  readerActiveTjRule = null;
  readerMutExpanded = false;
  document.getElementById('tajweedExplainContainer').innerHTML = '';
  syncWakeLock();
  renderGlobalStats();
  if (activeUnit) renderUnitModal();
  if (mushafMode === 'bookmarks') renderBookmarksList();
  if (document.getElementById('fullMapModal')?.classList.contains('open')) renderFullMap();
}

function navigateReaderPage(delta) {
  if (!readerPage) return;
  const next = readerPage + delta;
  if (next < 1 || next > 604) return;
  haptic(8);
  openPageReader(next, null, delta);
}

function syncReaderHeader() {
  const ss = getSurahsForPage(readerPage).map(s => 'سورة ' + s.name).join(' / ');
  const pd = getPage(readerPage);
  document.getElementById('readerTitle').textContent = `صفحة ${readerPage}`;
  document.getElementById('readerSub').textContent = `${ss} · ${statusArabic(pd.status)}`;

  document.getElementById('btnMaskToggle').textContent = readerMaskMode ? 'إنهاء وضع الاختبار' : 'وضع الاختبار (إخفاء)';
  document.getElementById('btnRevealAll').style.display = readerMaskMode ? 'inline-flex' : 'none';
  document.getElementById('readerHintText').innerHTML = readerMaskMode
    ? '<b>تلميح تدريجي:</b> ضغطة أولى تكشف <b>أول كلمتين</b> · ثانية تكشف <b>الآية كاملة</b> · ثالثة لتعليم الآية.'
    : 'اضغط على <b>أي آية</b> لتعليمها · اسحب يميناً أو يساراً لتقليب الصفحات.';

  document.getElementById('readerStatusBtns').innerHTML = `
    <button class="btn btn-sm" title="اضغط مجدداً للتراجع" style="background:var(--mastered-bg);color:var(--mastered);${pd.status==='mastered'?'border:1.5px solid var(--mastered);':''}" onclick="setReaderPageStatus('mastered')">${pd.status==='mastered'?'✓ ':''}متقن</button>
    <button class="btn btn-sm" title="اضغط مجدداً للتراجع" style="background:var(--shaky-bg);color:var(--shaky);${pd.status==='shaky'?'border:1.5px solid var(--shaky);':''}" onclick="setReaderPageStatus('shaky')">${pd.status==='shaky'?'✓ ':''}مهزوز</button>
    <button class="btn btn-sm" title="اضغط مجدداً للتراجع" style="background:var(--weak-bg);color:var(--weak);${pd.status==='weak'?'border:1.5px solid var(--weak);':''}" onclick="setReaderPageStatus('weak')">${pd.status==='weak'?'✓ ':''}ضعيف</button>
  `;
  const pb = document.getElementById('readerPrevBottom');
  const nb = document.getElementById('readerNextBottom');
  const bn = document.getElementById('readerBottomNum');
  if (pb) pb.disabled = readerPage <= 1;
  if (nb) nb.disabled = readerPage >= 604;
  if (bn) bn.textContent = `${readerPage} / 604`;
}

function setReaderPageStatus(st) {
  const res = applyPageStatusToggle(readerPage, st, true);
  if (!res.changed) return;
  haptic(res.reverted ? 15 : 10);
  syncReaderHeader();
  renderGlobalStats();
  if (res.reverted) {
    showToast(`ص ${readerPage}: تراجع إلى «${statusArabic(res.to)}»`);
  } else {
    showToast(`ص ${readerPage}: ${statusArabic(res.to)} (اضغطها مجدداً للتراجع)`);
  }
}

function syncTajweedUI() {
  const btn = document.getElementById('btnTajweedToggle');
  const bar = document.getElementById('tajweedBar');
  const note = document.getElementById('tajweedStatusNote');
  const sheet = document.getElementById('mushafSheet');
  const filter = state.settings.tajweedFilter || 'all';

  if (btn) {
    btn.classList.toggle('btn-tajweed-on', readerTajweedMode);
    btn.textContent = readerTajweedLoading ? 'تجويد...' : 'تجويد';
  }
  if (bar) bar.style.display = (readerTajweedMode && !readerMaskMode) ? 'block' : 'none';
  if (note) {
    note.textContent = readerTajweedLoading ? 'جاري التحميل...' : (readerTajweedMap ? 'جاهز ✓' : '');
  }
  document.querySelectorAll('#tajweedFilterPills .tajweed-pill').forEach(p => {
    p.classList.toggle('active', p.dataset.tjf === filter);
  });
  if (sheet) {
    sheet.dataset.tajweedFilter = filter;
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

function setTajweedFilter(filter) {
  state.settings.tajweedFilter = filter;
  saveState();
  haptic(8);
  // Pure CSS switch — zero DOM rebuild!
  syncTajweedUI();
  closeTajweedExplain();
}

function doesRuleMatchFilter(ruleKey, filter) {
  const info = TAJWEED_RULES[ruleKey];
  if (!info) return false;
  if (filter === 'all') return true;
  return info.group === filter;
}

function closeTajweedExplain() {
  readerActiveTjRule = null;
  const box = document.getElementById('tajweedExplainContainer');
  if (box) box.innerHTML = '';
}

function renderTajweedExplain(ayahObj, ruleKey, sampleText) {
  const info = TAJWEED_RULES[ruleKey];
  const box = document.getElementById('tajweedExplainContainer');
  if (!info || !box || !ayahObj) return;
  readerActiveTjRule = { key: ayahObj.key, ruleKey };
  // Close bookmark editor so screen stays focused and clean
  readerSelectedKey = null;
  document.getElementById('ayahEditorContainer').innerHTML = '';

  box.innerHTML = `
    <div class="tj-explain-card">
      <div class="tj-explain-head">
        <div class="tj-rule-title" style="color:var(${info.colorVar});">
          <span class="tj-dot" style="background:var(${info.colorVar});"></span>
          <span>${escapeHtml(info.name)}</span>
          ${sampleText ? `<span class="tj-sample" style="color:var(${info.colorVar});">${escapeHtml(sampleText)}</span>` : ''}
        </div>
        <button class="btn btn-outline btn-sm" onclick="closeTajweedExplain()">إغلاق</button>
      </div>
      <div style="font-size:0.84rem;color:var(--text);margin-bottom:10px;line-height:1.6;">${escapeHtml(info.desc)}</div>
      <div style="font-size:0.74rem;color:var(--muted);margin-bottom:8px;">سورة ${escapeHtml(ayahObj.surahName)} — آية ${ayahObj.ayah}</div>
      <div class="actions-row">
        <button class="btn btn-primary btn-sm" onclick="playSingleAyah(${ayahObj.surah}, ${ayahObj.ayah}, '${escapeAttr(ayahObj.key)}', true)">▶ سماع الآية</button>
        <button class="btn btn-soft btn-sm" onclick="closeTajweedExplain(); selectReaderAyah('${escapeAttr(ayahObj.key)}', 'tajweed', '${escapeAttr(TAJWEED_SUBTYPES[info.group] ? info.group : '')}');">تعليم الآية (ملاحظة تجويد)</button>
      </div>
    </div>
  `;
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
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

function revealAllMasked() {
  readerAyahs.forEach(a => { readerRevealStage[a.key] = 2; });
  renderReaderSheet();
}

function renderReaderSheet() {
  const sheet = document.getElementById('mushafSheet');
  if (!readerAyahs.length) return;
  let html = '';
  let lastSurah = null;

  readerAyahs.forEach(a => {
    if (a.ayah === 1 && a.surah !== lastSurah) {
      html += `<div class="surah-banner">سورة ${escapeHtml(a.surahName)}</div>`;
      if (a.surah !== 1 && a.surah !== 9) {
        html += `<div class="basmala-line">بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</div>`;
      }
    }
    lastSurah = a.surah;

    const bm = state.ayahBookmarks[a.key];
    const bmClass = bm ? `bm-${bm.reason || 'general'}` : '';
    const activeClass = readerSelectedKey === a.key ? 'active-ayah' : '';
    const playClass = (audioState.ayahKey === a.key && audioState.page === readerPage) ? 'playing-ayah' : '';
    const stage = readerMaskMode ? (readerRevealStage[a.key] || 0) : 2;

    if (stage === 0) {
      html += `<span class="ayah-span ${bmClass} ${activeClass} ${playClass} masked-ayah" data-key="${a.key}" onclick="handleReaderAyahClick('${a.key}', event)">${escapeHtml(a.text)}<span class="ayah-end">﴿${a.ayah}﴾</span></span> `;
    } else if (stage === 1) {
      const parts = splitFirstTwoWords(a.text);
      html += `<span class="ayah-span ${bmClass} ${activeClass} ${playClass} hinted-ayah" data-key="${a.key}" onclick="handleReaderAyahClick('${a.key}', event)">${escapeHtml(parts.head)}${parts.rest ? ` <span class="ayah-hint-rest">${escapeHtml(parts.rest)}</span>` : ''}<span class="ayah-end">﴿${a.ayah}﴾</span></span> `;
    } else {
      const innerHtml = (readerTajweedMode && !readerMaskMode && readerTajweedMap && readerTajweedMap[a.key])
        ? readerTajweedMap[a.key]
        : escapeHtml(a.text);
      html += `<span class="ayah-span ${bmClass} ${activeClass} ${playClass}" data-key="${a.key}" onclick="handleReaderAyahClick('${a.key}', event)">${innerHtml}<span class="ayah-end">﴿${a.ayah}﴾</span></span> `;
    }
  });

  sheet.innerHTML = html;
}

function handleReaderAyahClick(key, ev) {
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
  selectReaderAyah(key);
}

function selectReaderAyah(key, forcedReason = null, forcedTjType = '') {
  closeTajweedExplain();
  readerSelectedKey = key;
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

function renderAyahEditor(ayahObj, existing) {
  const box = document.getElementById('ayahEditorContainer');
  const chipsHtml = Object.entries(BOOKMARK_REASONS).map(([k, info]) => `
    <button class="reason-chip ${readerSelectedReason === k ? 'selected' : ''}" onclick="pickBookmarkReason('${k}')">${info.label}</button>
  `).join('');

  const tjChipsHtml = readerSelectedReason === 'tajweed' ? `
    <div class="tj-subtype-wrap">
      <div style="font-size:0.74rem;font-weight:700;color:var(--muted);margin-bottom:6px;">نوع الخطأ التجويدي (اختياري — يُحسب في تقريرك):</div>
      <div class="reason-chips" style="margin:0;">
        ${Object.entries(TAJWEED_SUBTYPES).map(([k, lbl]) => `
          <button class="reason-chip ${readerSelectedTajweedType === k ? 'selected' : ''}" onclick="pickTajweedSubtype('${k}')">${lbl}</button>
        `).join('')}
      </div>
    </div>
  ` : '';

  box.innerHTML = `
    <div class="ayah-editor-card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
        <div style="font-weight:800;font-size:0.92rem;">سورة ${escapeHtml(ayahObj.surahName)} — آية ${ayahObj.ayah}</div>
        <div class="actions-row">
          <button class="btn btn-soft btn-sm" onclick="playSingleAyah(${ayahObj.surah}, ${ayahObj.ayah}, '${escapeAttr(ayahObj.key)}', true)">▶ سماع</button>
          <button class="btn btn-outline btn-sm" onclick="closeAyahEditor()">إغلاق</button>
        </div>
      </div>
      <div class="ayah-quote">${escapeHtml(ayahObj.text)} <span class="ayah-end">﴿${ayahObj.ayah}﴾</span></div>
      <button class="btn btn-gold btn-sm" style="margin-top:8px;" onclick="showTafsir('${escapeAttr(ayahObj.key)}', ${Number(ayahObj.surah)}, ${Number(ayahObj.ayah)})">تفسير السعدي</button>
      <div id="tafsirBox" class="tafsir-box" hidden></div>
      <div style="font-size:0.78rem;font-weight:700;color:var(--muted);margin-top:8px;">سبب التحديد:</div>
      <div class="reason-chips">${chipsHtml}</div>
      ${tjChipsHtml}
      <input type="text" id="bmNoteInput" class="input" style="width:100%;margin-bottom:10px;" value="${escapeAttr(existing?.note || '')}" placeholder="ملاحظة سريعة (مثلاً: نهاية الآية عليماً حكيماً، أو أخلطها مع...)" />
      <div class="actions-row">
        <button class="btn btn-primary btn-sm" onclick="saveCurrentAyahBookmark()">${existing ? 'تحديث العلامة' : 'حفظ العلامة (Bookmark)'}</button>
        ${existing ? `<button class="btn btn-danger btn-sm" onclick="removeCurrentAyahBookmark()">إزالة العلامة</button>` : ''}
      </div>
    </div>
  `;
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function pickBookmarkReason(r) {
  readerSelectedReason = r;
  if (r !== 'tajweed') readerSelectedTajweedType = '';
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
  saveState();
  haptic(14);
  renderReaderSheet();
  renderGlobalStats();
  if (activeUnit) renderUnitModal();
  showToast(`تم حفظ علامة على ${ayahObj.surahName} (${ayahObj.ayah})`);
  closeAyahEditor();
}

function removeCurrentAyahBookmark() {
  if (!readerSelectedKey) return;
  delete state.ayahBookmarks[readerSelectedKey];
  saveState();
  renderReaderSheet();
  renderGlobalStats();
  if (activeUnit) renderUnitModal();
  showToast('تمت إزالة العلامة');
  closeAyahEditor();
}

// تفسير السعدي من Quran.com (رقم 91) — يُحفظ في الذاكرة للجلسة الحالية فقط
const tafsirMemory = new Map();

async function showTafsir(key, surah, ayah) {
  const box = document.getElementById('tafsirBox');
  if (!box) return;
  box.hidden = false;
  box.textContent = 'جاري تحميل التفسير...';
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
    if (box.isConnected) box.textContent = text;
  } catch (err) {
    if (box.isConnected) box.textContent = 'تعذر تحميل التفسير. تأكد من الاتصال ثم اضغط الزر مرة أخرى.';
  }
}

function closeAyahEditor() {
  readerSelectedKey = null;
  document.getElementById('ayahEditorContainer').innerHTML = '';
  renderReaderSheet();
}

// ========================
// 8. QUICK FILL MODAL
// ========================
function initQuickFillSelects() {
  const opts = SURAHS.map(s => `<option value="${s.id}">${s.id}. ${s.name}</option>`).join('');
  document.getElementById('qfFrom').innerHTML = opts;
  document.getElementById('qfTo').innerHTML = opts;
  document.getElementById('qfFrom').value = '6';
  document.getElementById('qfTo').value = '114';

  const mf = document.getElementById('mutSurahFilter');
  mf.innerHTML = `<option value="all">كل السور</option>` +
    SURAHS.map(s => `<option value="${s.id}">${s.id}. ${s.name}</option>`).join('');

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

function openQuickFill() { document.getElementById('quickFillModal').classList.add('open'); }
function closeQuickFill() { document.getElementById('quickFillModal').classList.remove('open'); }

function applyPresetRange(startP, endP, label) {
  const t = todayStr();
  for (let p = startP; p <= endP; p++) {
    const cur = getPage(p);
    if (cur.status === 'none') {
      setPageData(p, { status: 'mastered', lastReviewed: t, prevStatus: 'none', prevLastReviewed: '' }, false, true);
    }
  }
  saveState();
  closeQuickFill();
  renderAll();
  showToast(`تمت تعبئة ${label} كـ «متقن»`);
}

function applyPreset110() {
  const t = todayStr();
  const p1 = getPage(1);
  if (p1.status === 'none') {
    setPageData(1, { status: 'mastered', lastReviewed: t, prevStatus: 'none', prevLastReviewed: '' }, false, true);
  }
  for (let p = 128; p <= 604; p++) {
    const cur = getPage(p);
    if (cur.status === 'none') {
      setPageData(p, { status: 'mastered', lastReviewed: t, prevStatus: 'none', prevLastReviewed: '' }, false, true);
    }
  }
  saveState();
  closeQuickFill();
  renderAll();
  showToast('تم تعبئة 110 سور كـ «متقن»');
}

function applyCustomRange() {
  let a = parseInt(document.getElementById('qfFrom').value, 10);
  let b = parseInt(document.getElementById('qfTo').value, 10);
  if (a > b) [a, b] = [b, a];
  const st = document.getElementById('qfStatus').value;
  const t = todayStr();
  const startP = SURAHS[a - 1].start;
  const endP = SURAHS[b - 1].end;
  for (let p = startP; p <= endP; p++) {
    const cur = getPage(p);
    const patch = { status: st, lastReviewed: st === 'none' ? '' : t };
    if (cur.status !== st) {
      patch.prevStatus = cur.status || 'none';
      patch.prevLastReviewed = cur.lastReviewed || '';
    }
    setPageData(p, patch, false, true);
  }
  saveState();
  closeQuickFill();
  renderAll();
  showToast(`تم تطبيق الحالة على الصفحات ${startP} – ${endP}`);
}

// ========================
// 9. SMART REVIEW WIRD
// ========================
function updateSettings() {
  state.settings.dailyTarget = Math.max(1, parseInt(document.getElementById('dailyTargetInput').value, 10) || 10);
  state.settings.staleDays = Math.max(3, parseInt(document.getElementById('staleDaysInput').value, 10) || 30);
  saveState();
  renderGlobalStats();
  renderReview();
}

function renderReview() {
  document.getElementById('dailyTargetInput').value = state.settings.dailyTarget || 10;
  document.getElementById('staleDaysInput').value = state.settings.staleDays || 30;

  const t = todayStr();
  const doneToday = (state.dailyLog[t] || []).length;
  const target = state.settings.dailyTarget || 10;
  document.getElementById('reviewDoneBadge').textContent = `أنجزت اليوم: ${doneToday} / ${target} صفحة`;
  document.getElementById('dailyProgressBar').style.width = Math.min(100, Math.round(doneToday / target * 100)) + '%';

  const gb = document.getElementById('reviewGoalBanner');
  if (gb) {
    gb.innerHTML = doneToday >= target ? `
      <div class="goal-celebration">
        <div>
          <h3>ما شاء الله! أتممت وردك اليومي (${doneToday} / ${target} صفحة)</h3>
          <p>بارك الله في حفظك ووقتك. يمكنك الاستمرار في التثبيت أو الانتقال للمُمتحِن الذكي.</p>
        </div>
        <button class="btn btn-soft btn-sm" onclick="switchTab('quiz')">تحدّي سريع</button>
      </div>
    ` : '';
  }

  const bmMap = getBookmarksCountMap();
  const mutMap = getMutashabihatCountMap();
  const queue = [];
  for (let p = 1; p <= 604; p++) {
    const pd = getPage(p);
    if (pd.status === 'none') continue;
    const days = daysSince(pd.lastReviewed);
    const overdue = isPageOverdue(p);
    const bms = bmMap[p] || 0;
    let priority = 0;
    let reason = '';
    if (pd.status === 'weak') { priority = 1000 + Math.min(days, 300) + bms * 20; reason = 'صفحة ضعيفة'; }
    else if (pd.status === 'shaky') { priority = 600 + Math.min(days, 300) + bms * 20; reason = 'صفحة مهزوزة'; }
    else if (bms > 0) { priority = 420 + Math.min(days, 300) + bms * 25; reason = `فيها ${bms} آية معلّمة`; }
    else if (overdue) { priority = 300 + Math.min(days, 300); reason = `متأخرة (${days} يوم)`; }
    else if (!pd.lastReviewed) { priority = 150; reason = 'لم تُسجّل لها مراجعة'; }
    else continue;

    if (pd.lastReviewed === t && pd.status !== 'weak') continue;
    queue.push({ p, pd, priority, reason, bms });
  }

  queue.sort((a, b) => b.priority - a.priority);
  const top = queue.slice(0, Math.max(target, 20));
  const container = document.getElementById('reviewQueueList');

  if (!top.length) {
    container.innerHTML = `<div class="card empty-state">ممتاز! لا توجد صفحات ضعيفة أو مهزوزة أو متأخرة اليوم. يمكنك استخدام <b>المُمتحِن الذكي</b> لتنشيط محفوظك.</div>`;
    return;
  }

  container.innerHTML = top.map(({ p, pd, reason, bms }) => {
    const mutCount = mutMap[p] || 0;
    return `
      <div class="list-item">
        <div class="list-item-head">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <b>${pageLabel(p)}</b>
            <span class="tag ${pd.status==='weak'?'tag-w':pd.status==='shaky'?'tag-s':bms?'tag-b':'tag-o'}">${reason}</span>
          </div>
          <div class="actions-row">
            <button class="btn btn-primary btn-sm" onclick="openPageReader(${p})">قراءة</button>
            <button class="btn btn-outline btn-sm" onclick="jumpToPage(${p})">تفاصيل</button>
          </div>
        </div>
        ${pd.note ? `<div style="font-size:0.8rem;color:var(--muted);">ملاحظة: ${escapeHtml(pd.note)}</div>` : ''}
        ${mutCount ? `<div style="font-size:0.78rem;color:var(--primary);font-weight:700;">مرتبطة بـ ${mutCount} متشابه</div>` : ''}
        <div class="actions-row">
          <button class="btn btn-sm" style="background:var(--mastered-bg);color:var(--mastered);" onclick="quickReviewGrade(${p},'mastered')">راجعتها (متقن)</button>
          <button class="btn btn-sm" style="background:var(--shaky-bg);color:var(--shaky);" onclick="quickReviewGrade(${p},'shaky')">ما زالت مهزوزة</button>
          <button class="btn btn-sm" style="background:var(--weak-bg);color:var(--weak);" onclick="quickReviewGrade(${p},'weak')">ضعيفة</button>
        </div>
      </div>
    `;
  }).join('');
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
    sSel.style.display = 'block';
    jSel.style.display = 'none';
  } else if (scope === 'juz') {
    wrap.style.display = 'block';
    lbl.textContent = 'اختر الجزء للاختبار:';
    sSel.style.display = 'none';
    jSel.style.display = 'block';
  } else {
    wrap.style.display = 'none';
  }
}

function setQuizMode(mode) {
  quizMode = mode;
  document.getElementById('qModePages').classList.toggle('active', mode === 'pages');
  document.getElementById('qModeAyah').classList.toggle('active', mode === 'ayah');
  document.getElementById('qModeTurn').classList.toggle('active', mode === 'pageturn');
  document.getElementById('quizCountLabel').textContent = mode === 'ayah'
    ? 'عدد أسئلة «أكمل الآية»'
    : mode === 'pageturn'
      ? 'عدد أسئلة «قلب الصفحة»'
      : 'عدد الصفحات في الاختبار';
  document.getElementById('quizModeDesc').textContent = mode === 'ayah'
    ? 'يسحب آية عشوائية من محفوظك ويُخفي الآيتين التاليتين لتسمّعها وتكشفها تدريجياً.'
    : mode === 'pageturn'
      ? 'يعرض آخر آية في الصفحة ويختبر ربطك بأول آية في الصفحة التالية لتقوية الوصل بين الصفحات.'
      : 'يعرض رقم الصفحة واسم السورة لتسمّعها من ذاكرتك ثم تقيّم إتقانك.';
}

function startQuiz() {
  const count = parseInt(document.getElementById('quizCount').value, 10) || 5;
  const scope = document.getElementById('quizScope').value;
  const maxPage = quizMode === 'pageturn' ? 603 : 604;

  const bmMap = getBookmarksCountMap();
  const pool = [];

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

  quizState = { mode: quizMode, pages: selected, index: 0, results: [], showHint: false, ayahQ: null, ayahLoading: false, ayahError: '', answerStage: 0 };
  document.getElementById('quizSetupCard').style.display = 'none';
  document.getElementById('quizStage').style.display = 'block';
  syncWakeLock();
  if (quizMode === 'ayah') loadAyahQuizQuestion();
  else if (quizMode === 'pageturn') loadPageTurnQuestion();
  else renderQuizCard();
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
          <span class="tag tag-s" style="font-size:0.86rem;padding:6px 13px;">مهزوز: ${s}</span>
          <span class="tag tag-w" style="font-size:0.86rem;padding:6px 13px;">ضعيف: ${w}</span>
        </div>
        <div class="actions-row" style="justify-content:center;">
          <button class="btn btn-primary" onclick="resetQuiz()">اختبار جديد</button>
          <button class="btn btn-outline" onclick="switchTab('review')">الذهاب لورد المراجعة</button>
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
            <button class="btn btn-primary btn-sm" onclick="${isTurn ? 'loadPageTurnQuestion()' : 'loadAyahQuizQuestion()'}">إعادة المحاولة</button>
            <button class="btn btn-outline btn-sm" onclick="quizState.mode='pages';renderQuizCard();">إكمال كاختبار صفحات</button>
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
          <div class="quiz-answer-box" onclick="advanceAyahQuizReveal()" style="cursor:pointer;">
            <span class="ayah-span masked-ayah">${followAyahs.map(a => `${escapeHtml(a.text)}<span class="ayah-end">﴿${a.ayah}﴾</span>`).join(' ')}</span>
          </div>
        `;
      } else if (ansStage === 1) {
        ansHtml = `
          <div class="quiz-answer-box" onclick="advanceAyahQuizReveal()" style="cursor:pointer;">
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
          ${revealBtnLabel && followAyahs.length ? `<button class="btn btn-gold btn-sm" onclick="advanceAyahQuizReveal()">${revealBtnLabel}</button>` : ''}
          <button class="btn btn-soft btn-sm" onclick="playSingleAyah(${promptAyah.surah}, ${promptAyah.ayah}, '${escapeAttr(promptAyah.key)}', false)">▶ سماع الآية</button>
          <button class="btn btn-soft btn-sm" onclick="openPageReader(${isTurn ? nextP : p}, '${escapeAttr(isTurn ? (followAyahs[0]?.key || '') : promptAyah.key)}')">${isTurn ? `فتح ص ${nextP}` : 'فتح الصفحة كاملة'}</button>
          ${!isTurn ? `<button class="btn btn-outline btn-sm" onclick="loadAyahQuizQuestion(true)">آية أخرى من الصفحة</button>` : ''}
        </div>
      `;
    }

    stage.innerHTML = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.82rem;color:var(--muted);font-weight:700;">
          <span>${isTurn ? 'تحدّي قلب الصفحة' : 'تحدّي أكمل الآية'} · ${quizState.index + 1} من ${quizState.pages.length}</span>
          <button class="btn btn-outline btn-sm" onclick="resetQuiz()">إنهاء</button>
        </div>
        <div class="quiz-card" style="padding:18px 14px;">
          ${bodyHtml}
          <div style="font-size:0.82rem;font-weight:700;margin-top:16px;">قيّم إتقانك لهذه الصفحة (ص ${p}):</div>
          <div class="quiz-grade-row">
            <button class="btn" style="background:var(--mastered-bg);color:var(--mastered);border:1px solid var(--mastered-border);" onclick="gradeQuiz('mastered')">متقن</button>
            <button class="btn" style="background:var(--shaky-bg);color:var(--shaky);border:1px solid var(--shaky-border);" onclick="gradeQuiz('shaky')">مهزوز</button>
            <button class="btn" style="background:var(--weak-bg);color:var(--weak);border:1px solid var(--weak-border);" onclick="gradeQuiz('weak')">ضعيف</button>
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
        <button class="btn btn-outline btn-sm" onclick="resetQuiz()">إنهاء</button>
      </div>

      <div class="quiz-card">
        <div style="font-size:0.82rem;color:var(--muted);font-weight:700;">سمّع من ذاكرتك الصفحة رقم:</div>
        <div class="quiz-page-big">${p}</div>
        <div class="quiz-surah">${surahs}</div>
        <div style="font-size:0.78rem;color:var(--muted);">الحالة السابقة: ${statusArabic(pd.status)}</div>

        <div class="actions-row" style="justify-content:center;margin-top:14px;">
          <button class="btn btn-soft btn-sm" onclick="openPageReader(${p})">فتح نص الصفحة للتحقق وتحديد الأخطاء</button>
          ${(pd.note || muts.length || bms.length) && !quizState.showHint ? `<button class="btn btn-outline btn-sm" onclick="quizState.showHint=true;renderQuizCard();">إظهار ملاحظاتي</button>` : ''}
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
          <button class="btn" style="background:var(--mastered-bg);color:var(--mastered);border:1px solid var(--mastered-border);" onclick="gradeQuiz('mastered')">متقن</button>
          <button class="btn" style="background:var(--shaky-bg);color:var(--shaky);border:1px solid var(--shaky-border);" onclick="gradeQuiz('shaky')">مهزوز</button>
          <button class="btn" style="background:var(--weak-bg);color:var(--weak);border:1px solid var(--weak-border);" onclick="gradeQuiz('weak')">ضعيف</button>
        </div>
      </div>
    </div>
  `;
}

function gradeQuiz(grade) {
  stopAudioPlayback();
  haptic(10);
  const p = quizState.pages[quizState.index];
  const snap = snapshotPage(p);
  const prevStatus = snap.data ? (snap.data.status || 'none') : 'none';
  const prevIdx = quizState.index;
  const prevAyahQ = quizState.ayahQ;
  setPageData(p, {
    status: grade,
    lastReviewed: todayStr(),
    prevStatus: prevStatus !== grade ? prevStatus : (snap.data?.prevStatus || 'none'),
    prevLastReviewed: prevStatus !== grade ? (snap.data?.lastReviewed || '') : (snap.data?.prevLastReviewed || '')
  }, true);
  quizState.results.push({ p, grade });
  quizState.index++;
  quizState.showHint = false;
  if (quizState.mode === 'ayah' && quizState.index < quizState.pages.length) {
    loadAyahQuizQuestion();
  } else if (quizState.mode === 'pageturn' && quizState.index < quizState.pages.length) {
    loadPageTurnQuestion();
  } else {
    renderQuizCard();
  }
  showToast(`ص ${p}: ${statusArabic(grade)}`, () => {
    if (!quizState) return;
    restorePageSnapshot(snap);
    quizState.results.pop();
    quizState.index = prevIdx;
    quizState.showHint = false;
    quizState.ayahQ = prevAyahQ;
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
}

// ========================
// 11. MUTASHABIHAT
// ========================
function setMutSub(sub) {
  ['my', 'lib', 'imp'].forEach(k => {
    document.getElementById('mut-' + k).style.display = k === sub ? 'block' : 'none';
  });
  document.getElementById('mSubMy').classList.toggle('active', sub === 'my');
  document.getElementById('mSubLib').classList.toggle('active', sub === 'lib');
  document.getElementById('mSubImp').classList.toggle('active', sub === 'imp');
  if (sub === 'my') renderMyMutashabihat();
  if (sub === 'lib') renderMutLibrary();
  if (sub === 'imp') {
    document.getElementById('geminiKeyInput').value = localStorage.getItem(API_KEY_STORAGE) || '';
  }
}

function addMutashabihRecord(p1, p2, note) {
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
    container.innerHTML = `<div class="card empty-state">لا توجد متشابهات مضافة بعد. يمكنك الإضافة يدوياً، أو من <b>مكتبة الجاهز (30)</b>، أو عبر <b>الاستيراد الذكي</b>.</div>`;
    return;
  }

  container.innerHTML = items.map(m => `
    <div class="list-item">
      <div class="list-item-head">
        <div style="font-weight:800;font-size:0.9rem;">
          <span style="color:var(--primary);cursor:pointer;" onclick="openPageReader(${m.p1})">${pageLabel(m.p1)}</span>
          <span style="margin:0 6px;color:var(--gold);">⇄</span>
          <span style="color:var(--primary);cursor:pointer;" onclick="openPageReader(${m.p2})">${pageLabel(m.p2)}</span>
        </div>
        <button class="btn btn-danger btn-sm" onclick="deleteMut('${m.id}')">حذف</button>
      </div>
      <div style="font-size:0.84rem;color:var(--text);">${escapeHtml(m.note || 'بدون وصف')}</div>
      <div class="actions-row">
        <button class="btn btn-soft btn-sm" onclick="reviewMutPair(${m.p1}, ${m.p2})">تمت مراجعتهما معاً اليوم</button>
        <button class="btn btn-outline btn-sm" onclick="openPageReader(${m.p1})">قراءة ص ${m.p1}</button>
        <button class="btn btn-outline btn-sm" onclick="openPageReader(${m.p2})">قراءة ص ${m.p2}</button>
      </div>
    </div>
  `).join('');
}

function reviewMutPair(p1, p2) {
  const t = todayStr();
  [p1, p2].forEach(p => {
    const cur = getPage(p);
    setPageData(p, { status: cur.status === 'none' ? 'mastered' : cur.status, lastReviewed: t }, true);
  });
  renderGlobalStats();
  showToast(`تم تسجيل مراجعة ص ${p1} و ص ${p2} معاً اليوم`);
}

function deleteMut(id) {
  state.mutashabihat = state.mutashabihat.filter(m => m.id !== id);
  saveState();
  renderMyMutashabihat();
  showToast('تم حذف المتشابه');
}

function renderMutLibrary() {
  const cats = [...new Set(MUTASHABIHAT_LIBRARY.map(x => x.cat))];
  const container = document.getElementById('mutLibList');
  container.innerHTML = cats.map(cat => {
    const list = MUTASHABIHAT_LIBRARY.filter(x => x.cat === cat);
    return `
      <div class="card">
        <div class="card-title">
          <span>${cat} (${list.length})</span>
          <button class="btn btn-soft btn-sm" onclick="addLibraryCategory('${escapeAttr(cat)}')">+ إضافة التصنيف كاملاً</button>
        </div>
        ${list.map(item => {
          const added = state.mutashabihat.some(m => m.p1 === Math.min(item.p1,item.p2) && m.p2 === Math.max(item.p1,item.p2));
          return `
            <div style="border-top:1px solid var(--border);padding:10px 0;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
              <div style="flex:1;min-width:200px;">
                <div style="font-size:0.84rem;font-weight:800;color:var(--primary);">${pageLabel(item.p1)} ⇄ ${pageLabel(item.p2)}</div>
                <div style="font-size:0.8rem;color:var(--muted);">${item.note}</div>
              </div>
              <button class="btn ${added?'btn-outline':'btn-primary'} btn-sm" onclick="addLibraryItem(${item.p1},${item.p2},'${escapeAttr(item.note)}')">${added?'مضاف ✓':'+ إضافة'}</button>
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

function saveApiKey() {
  const k = document.getElementById('geminiKeyInput').value.trim();
  if (!k) { localStorage.removeItem(API_KEY_STORAGE); return showToast('تم مسح المفتاح'); }
  localStorage.setItem(API_KEY_STORAGE, k);
  showToast('تم حفظ مفتاح Gemini محلياً على جهازك');
}

function handleSmartFileSelect(input) {
  const file = input.files[0];
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) return showToast('حجم الملف كبير جداً (الحد 10MB)');
  const reader = new FileReader();
  reader.onload = () => {
    const base64 = reader.result.split(',')[1];
    smartFileData = { base64, mimeType: file.type || 'application/pdf', name: file.name };
    document.getElementById('smartFileLabel').textContent = `تم اختيار الملف: ${file.name}`;
  };
  reader.readAsDataURL(file);
}

async function runSmartExtract(mode) {
  const text = document.getElementById('smartTextInput').value.trim();
  const statusEl = document.getElementById('extractStatus');

  if (mode === 'local') {
    if (!text) return showToast('الصق نص المتشابهات أولاً للاستخراج المحلي');
    const items = localParseMutashabihat(text);
    if (!items.length) {
      statusEl.textContent = 'لم يتم العثور على أزواج صفحات واضحة في النص. اكتب رقمي صفحتين أو اسمي سورتين في كل سطر.';
      return;
    }
    showPreviewTable(items);
    statusEl.textContent = `تم استخراج ${items.length} متشابه محلياً.`;
    return;
  }

  const apiKey = (localStorage.getItem(API_KEY_STORAGE) || document.getElementById('geminiKeyInput').value).trim();
  if (!apiKey) {
    statusEl.innerHTML = 'يرجى فتح قسم <b>«إعداد مفتاح Gemini API»</b> أعلاه وإدخال مفتاحك المجاني أولاً (أو استخدم الاستخراج النصي المحلي).';
    return;
  }
  if (!smartFileData && !text) return showToast('اختر ملف PDF/صورة أو الصق نصاً أولاً');

  const btn = document.getElementById('btnGeminiExtract');
  btn.disabled = true;
  statusEl.textContent = 'جاري التحليل واستخراج المتشابهات وتحديد أرقام صفحات مصحف المدينة...';

  try {
    const prompt = `أنت خبير في متشابهات القرآن الكريم ومصحف المدينة النبوية (604 صفحات، برواية حفص).
استخرج جميع أزواج المتشابهات القرآنية من المحتوى المرفق.
لكل زوج متشابه، حدد رقم الصفحة الدقيق في مصحف المدينة (بين 1 و 604) لكل من الموضعين (p1 و p2)، واكتب وصفاً مختصراً وواضحاً لوجه التشابه والضابط (note).
أرجع النتيجة بصيغة JSON Array فقط بدون أي نص إضافي، بهذا الشكل:
[{"p1": 156, "p2": 369, "note": "الأعراف مع الشعراء: قصة موسى..."}]`;

    const parts = [{ text: prompt }];
    if (text) parts.push({ text: "النص المرفق:\n" + text });
    if (smartFileData) {
      parts.push({ inline_data: { mime_type: smartFileData.mimeType, data: smartFileData.base64 } });
    }

    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { responseMimeType: "application/json" }
      })
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error?.message || `HTTP ${res.status}`);
    }
    const data = await res.json();
    const raw = data.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
    const cleaned = raw.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(cleaned);
    const valid = (Array.isArray(parsed) ? parsed : []).filter(x => x && x.p1 >= 1 && x.p1 <= 604 && x.p2 >= 1 && x.p2 <= 604 && x.p1 !== x.p2);

    if (!valid.length) {
      statusEl.textContent = 'لم يتمكن النموذج من استخراج أزواج متشابهات صالحة من الملف/النص.';
    } else {
      showPreviewTable(valid);
      statusEl.textContent = `تم استخراج ${valid.length} متشابه بدقة! راجعها وعدّل ما يلزم ثم اضغط حفظ.`;
    }
  } catch (err) {
    statusEl.textContent = `تعذر الاتصال بـ Gemini API: ${err.message}`;
  } finally {
    btn.disabled = false;
  }
}

function localParseMutashabihat(text) {
  const lines = text.split(/\n+/).map(l => l.trim()).filter(Boolean);
  const out = [];
  for (const line of lines) {
    const norm = line.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
    const nums = (norm.match(/\b([1-9]|[1-9]\d|[1-5]\d\d|60[0-4])\b/g) || []).map(Number).filter(n => n >= 1 && n <= 604);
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
    if (x.p1 >= 1 && x.p1 <= 604 && x.p2 >= 1 && x.p2 <= 604 && x.p1 !== x.p2) {
      if (addMutashabihRecord(x.p1, x.p2, x.note)) added++;
    }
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

  let r = `تقرير مقياس الحفظ — ${todayStr()}\n`;
  r += `━━━━━━━━━━━━━━━━━━━━\n`;
  r += `• السور المحفوظة بالكامل: ${completedSurahs} / 114 سورة\n`;
  r += `• الصفحات المحفوظة: ${g.memorized} / 604 (قوة الإتقان: ${g.score}%)\n`;
  r += `• التوزيع: متقن ${g.mastered} | مهزوز ${g.shaky} | ضعيف ${g.weak} | متأخر ${g.overdue}\n`;
  r += `• الآيات المعلّمة (Bookmarks): ${bms.length} | المتشابهات: ${state.mutashabihat.length}\n\n`;

  if (weakSurahs.length) {
    r += `أكثر السور حاجة للتثبيت:\n`;
    weakSurahs.forEach(s => {
      r += `- سورة ${s.name} (${s.score}%): ضعيف ${s.weak}، مهزوز ${s.shaky}\n`;
    });
    r += `\n`;
  }
  if (weakPages.length) r += `الصفحات الضعيفة (${weakPages.length}):\n${weakPages.slice(0, 35).join('، ')}\n\n`;
  if (shakyPages.length) r += `الصفحات المهزوزة (${shakyPages.length}):\n${shakyPages.slice(0, 35).join('، ')}\n\n`;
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
  window.open(FEEDBACK_URL, '_blank', 'noopener,noreferrer');
}

function exportBackup() {
  try { localStorage.setItem('atqin_last_backup', String(Date.now())); } catch {}
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `miqyas-hifz-backup-${todayStr()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast('تم تنزيل ملف النسخة الاحتياطية');
}

function importBackup(input) {
  const file = input.files[0];
  if (!file) return;
  const mode = document.querySelector('input[name="importMode"]:checked').value;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (isDemoMode) exitDemoMode();
      if (mode === 'replace') {
        state = { ...defaultState(), ...data, ayahBookmarks: data.ayahBookmarks || {} };
      } else {
        state.pages = { ...state.pages, ...(data.pages || {}) };
        state.ayahBookmarks = { ...state.ayahBookmarks, ...(data.ayahBookmarks || {}) };
        state.settings = { ...state.settings, ...(data.settings || {}) };
        state.dailyLog = { ...state.dailyLog, ...(data.dailyLog || {}) };
        if (Array.isArray(data.mutashabihat)) {
          data.mutashabihat.forEach(m => addMutashabihRecord(m.p1, m.p2, m.note));
        }
      }
      saveState();
      applyTheme();
      renderAll();
      refreshReportPreview();
      showToast(mode === 'merge' ? 'تم دمج البيانات بنجاح' : 'تم استبدال البيانات بنجاح');
    } catch {
      showToast('ملف JSON غير صالح!');
    }
    input.value = '';
  };
  reader.readAsText(file);
}

function resetAllData() {
  if (!confirm('هل أنت متأكد من مسح جميع تقييمات الصفحات وعلامات الآيات والمتشابهات؟')) return;
  if (!confirm('تأكيد نهائي: لا يمكن التراجع بعد التصفير إلا بوجود نسخة احتياطية JSON.')) return;
  if (isDemoMode) exitDemoMode();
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
  return st === 'mastered' ? 'متقن' : st === 'shaky' ? 'مهزوز' : st === 'weak' ? 'ضعيف' : 'غير محفوظ';
}
function escapeHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function escapeAttr(s) {
  return escapeHtml(s).replace(/'/g, '&#39;');
}

function renderAll() {
  renderGlobalStats();
  renderMushaf();
  if (document.getElementById('tab-review').classList.contains('active')) renderReview();
  if (document.getElementById('tab-mutashabihat').classList.contains('active')) renderMyMutashabihat();
  if (document.getElementById('tab-backup').classList.contains('active')) refreshReportPreview();
}

// ========================
// 14. PWA SERVICE WORKER & INSTALL PROMPT
// ========================
let deferredInstallPrompt = null;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  const btn = document.getElementById('pwaInstallBtn');
  if (btn) btn.style.display = 'inline-flex';
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  const btn = document.getElementById('pwaInstallBtn');
  if (btn) btn.style.display = 'none';
  showToast('تم تثبيت تطبيق أتقن على جهازك بنجاح');
});

async function triggerPwaInstall() {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  const choice = await deferredInstallPrompt.userChoice;
  if (choice && choice.outcome === 'accepted') {
    deferredInstallPrompt = null;
    const btn = document.getElementById('pwaInstallBtn');
    if (btn) btn.style.display = 'none';
  }
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}


// ========================
// 15. FULL 604 MAP, SHAREABLE ACHIEVEMENT CARD, SWIPE & KEYBOARD SHORTCUTS
// ========================
function openFullMapModal() {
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

function renderFullMap() {
  const grid = document.getElementById('fullMapGrid');
  if (!grid) return;
  const bmMap = getBookmarksCountMap();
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
      cells += `<span class="mcell st-${visualSt} ${hasBm ? 'has-bm' : ''} ${match ? '' : 'dim'} ${sel}" data-p="${p}">${p}</span>`;
    }
    html += `<div class="juz-row"><span class="juz-row-lbl">ج${j.id}</span><div class="juz-cells">${cells}</div></div>`;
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
      <button class="btn btn-primary btn-sm" onclick="openPageReader(${p})">فتح للقراءة</button>
      <button class="btn btn-outline btn-sm" onclick="closeFullMapModal(); jumpToPage(${p});">تفاصيل</button>
    </div>
  `;
}

// Single delegated click listener for all 604 squares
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
  if (prevSel) prevSel.classList.remove('selected');
  cell.classList.add('selected');
  fullMapSelectedPage = p;
  renderMapFooter();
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

  // Title
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#10b981';
  ctx.font = '900 72px Cairo, sans-serif';
  ctx.fillText('أتقن', W / 2, 165);

  ctx.fillStyle = '#849ca6';
  ctx.font = '700 30px Cairo, sans-serif';
  ctx.fillText('ملخص متابعة وتثبيت حفظ القرآن الكريم', W / 2, 220);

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
    { val: `${st.memorized} / 604`, lbl: 'إجمالي الصفحات المحفوظة', color: '#10b981' },
    { val: `${st.mastered}`, lbl: 'الصفحات المتقنة', color: '#34d399' },
    { val: `${completedSurahs} / 114`, lbl: 'السور المكتملة', color: '#eab308' },
    { val: `${streak} يوم`, lbl: 'سلسلة الالتزام', color: '#fb923c' }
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
  ctx.fillText(`متقن ${st.mastered}  ·  مهزوز ${st.shaky}  ·  ضعيف ${st.weak}`, W / 2, 1165);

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

// Passive Touch Swipe inside Reader Sheet (RTL Mushaf: drag left-to-right = Next page, right-to-left = Prev page)
(function initReaderSwipe() {
  const sheet = document.getElementById('mushafSheet');
  if (!sheet) return;
  let startX = 0, startY = 0, tracking = false;
  sheet.addEventListener('touchstart', (e) => {
    if (!readerPage || e.touches.length !== 1) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    tracking = true;
  }, { passive: true });
  sheet.addEventListener('touchend', (e) => {
    if (!tracking || !readerPage || !e.changedTouches.length) return;
    tracking = false;
    const dx = e.changedTouches[0].clientX - startX;
    const dy = e.changedTouches[0].clientY - startY;
    if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      navigateReaderPage(dx > 0 ? 1 : -1);
    }
  }, { passive: true });
})();

function openGuideModal() {
  document.getElementById('guideModal').classList.add('open');
}

function closeGuideModal() {
  document.getElementById('guideModal').classList.remove('open');
}

// Desktop Keyboard Shortcuts (Esc, ArrowLeft/ArrowRight, Space in Reader)
document.addEventListener('keydown', (e) => {
  const tag = (document.activeElement?.tagName || '').toLowerCase();
  const typing = tag === 'input' || tag === 'textarea' || tag === 'select';

  if (e.key === 'Escape') {
    if (document.getElementById('guideModal')?.classList.contains('open')) { closeGuideModal(); return; }
    if (document.getElementById('shareCardModal')?.classList.contains('open')) { closeShareCardModal(); return; }
    if (document.getElementById('readerModal')?.classList.contains('open')) {
      if (readerActiveTjRule) { closeTajweedExplain(); return; }
      if (readerSelectedKey) { closeAyahEditor(); return; }
      closePageReader(); return;
    }
    if (document.getElementById('fullMapModal')?.classList.contains('open')) { closeFullMapModal(); return; }
    if (document.getElementById('unitModal')?.classList.contains('open')) { closeUnitModal(); return; }
    if (document.getElementById('quickFillModal')?.classList.contains('open')) { closeQuickFill(); return; }
    return;
  }

  if (typing) return;
  if (readerPage) {
    if (e.key === 'ArrowLeft') { e.preventDefault(); navigateReaderPage(1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); navigateReaderPage(-1); }
    else if (e.code === 'Space') { e.preventDefault(); toggleReaderMask(); }
  }
});

// Boot
applyTheme();
initQuickFillSelects();
initReciterSelect();
updateStorageUsageUI();
renderAll();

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
