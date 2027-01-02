// ========================
// SHARED UI SHELL, THEME, TOASTS, WAKE LOCK, PWA INSTALL, MODALS & LAYER MANAGER
// Imports only ./state.js (zero circular dependencies).
// ========================

import {
  state,
  setState,
  isDemoMode,
  APP_VERSION,
  HINTS_STORAGE_KEY,
  appStateVersion,
  dirtyTabs,
  renderedMutSubVersion,
  todayStr,
  escapeHtml,
  getSurahsTable,
  getJuzsTable,
  getDailyQuranQuotes,
  getUnitStats,
  getPage,
  setPageData,
  getBookmarksCountMap,
  getBookmarksArray,
  saveState,
  getLastReadPage,
  resolveInitialMushafPage
} from './state.js';

// ضع رابط نموذج الملاحظات هنا (Google Form أو Tally) — سطر واحد يحدّث جميع أزرار الملاحظات في التطبيق
export const FEEDBACK_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSe-q-BzDt57yn5JsvFnh0sqqfZ-BdNSFuIOQ_0vxvBtm72Yjg/viewform';

export let wakeLockSentinel = null;
export let celebratedGoalDate = '';
export let onboardingDoneLabel = '';
export let onboardingFirstPage = 1;
export let onboardingBannerDismissed = false;

export function setOnboardingDone(label, firstPage = null) {
  onboardingDoneLabel = String(label || '');
  if (firstPage !== null) onboardingFirstPage = firstPage;
}
export function resetOnboardingDoneLabel() {
  onboardingDoneLabel = '';
}
export function openFeedbackLink() {
  if (!isFeedbackConfigured()) return;
  window.open(FEEDBACK_URL, '_blank', 'noopener,noreferrer');
}

export function getCachedViewportSize() {
  if (!_cachedViewportW || !_cachedViewportH) refreshViewportMetricsCache();
  return { vw: _cachedViewportW, vh: _cachedViewportH };
}

export function getActiveTabName() {
  const activeSec = document.querySelector('.view-section.active');
  return (typeof activeSec?.id === 'string' && activeSec.id.startsWith('tab-')) ? activeSec.id.slice(4) : 'mushaf';
}

let uiDeps = {
  getReaderPage: () => null,
  getReaderAyahs: () => [],
  getReaderMaskMode: () => false,
  getReaderSelectedKey: () => null,
  getReaderToolsOpen: () => false,
  getReaderTajweedMode: () => false,
  getReaderActiveTjRule: () => null,
  getReaderMobileTray: () => null,
  clearMobileReaderTray: () => { },
  setReaderReturnOrigin: () => { },
  getMushafFocusMode: () => false,
  setMushafFocusMode: () => { },
  getMushafDrawerOpen: () => false,
  getListenerSession: () => ({ active: false }),
  getQuizState: () => null,
  getAudioState: () => ({ playing: false }),
  getActiveUnit: () => null,
  applyPresetRange: () => { },
  applyPreset110: () => { },
  buildReviewQueue: () => [],
  getTodayReviewSummary: () => ({ remaining: 0, dueTodayCount: 0, goal: 10, doneToday: 0 }),
  openPageReader: async () => { },
  renderAll: () => { },
  renderUnitModal: () => { },
  syncReaderHeader: () => { },
  renderReaderSheet: () => { },
  syncReaderPaperUI: () => { },
  syncReaderReturnBar: () => { },
  syncMobileFloatingHud: () => { },
  isMushafDrawerVisible: () => false,
  renderMushaf: () => { },
  updateDrawerCurrentRowHighlight: () => { },
  fitMushafToViewport: () => { },
  renderReview: () => { },
  syncQuizSetupUI: () => { },
  renderRadarTab: () => { },
  renderMutLibrary: () => { },
  renderMyMutashabihat: () => { },
  refreshReportPreview: () => { },
  renderOfflineAudioManager: () => { },
  stopAudioPlayback: () => { },
  toggleFocusMode: () => { },
  closeMushafDrawer: () => { },
  openMushafDrawer: () => { },
  setMushafMode: () => { },
  closeReaderToolsSheet: () => { },
  getReaderMutSheetOpen: () => false,
  closeReaderMutSheet: () => { },
  fitMushafToViewport: () => { },
  closeListenerSummary: () => { },
  closeRadarDiffModal: () => { },
  closeTafsirModal: () => { },
  closeShareCardModal: () => { },
  closeFullMapModal: () => { },
  closeUnitModal: () => { },
  closeQuickFill: () => { },
  closeReviewSettingsSheet: () => { },
  closeReadingWirdSettings: () => { },
  closeCallsRadarSheet: () => { },
  closeTadabburHistorySheet: () => { },
  closeLivingStepSheet: () => { },
  pickDailyPersonalReflection: () => null,
  getListenerCounts: () => ({ total: 0 }),
  openListenerSummary: () => { },
  cancelListenerMode: () => { },
  closeTajweedExplain: () => { },
  closeAyahEditor: () => { },
  closeMobileReaderTray: () => { },
  normalizeTajweedClass: () => '',
  doesRuleMatchFilter: () => false,
  renderTajweedExplain: () => { },
  handleReaderAyahClick: () => { },
  navigateReaderPage: () => { },
  toggleReaderMask: () => { }
};

export function initUiModule(deps = {}) {
  uiDeps = { ...uiDeps, ...deps };
  bindWakeLockVisibility();
  initLayers();
  initBottomSheetSwipeGestures();
  bindGlobalKeyboardShortcuts();
  bindPwaAndSwListeners();
}

export function dismissOnboardingBanner() {
  onboardingBannerDismissed = true;
  onboardingDoneLabel = '';
  const el = document.getElementById('heroOnboarding');
  if (el) el.style.display = 'none';
}

export function getDismissedHints() {
  try { return JSON.parse(localStorage.getItem(HINTS_STORAGE_KEY) || '{}') || {}; }
  catch { return {}; }
}

export function dismissHint(name) {
  const map = getDismissedHints();
  map[name] = 1;
  try { localStorage.setItem(HINTS_STORAGE_KEY, JSON.stringify(map)); } catch { }
  const el = document.getElementById('hint-' + name);
  if (el) el.style.display = 'none';
  if (name === 'reader') uiDeps.fitMushafToViewport(true);
}

export function syncHintVisibility(name) {
  const el = document.getElementById('hint-' + name);
  if (!el) return;
  if (name === 'quiz' && uiDeps.getQuizState?.()) {
    el.style.display = 'none';
    return;
  }
  const dismissed = Boolean(getDismissedHints()[name]);
  el.style.display = dismissed ? 'none' : 'flex';
}

export function formatMasteredInterval() {
  const d = Math.max(1, Number(state.settings.staleDays) || 30);
  if (d === 1) return 'بعد يوم';
  if (d === 2) return 'بعد يومين';
  if (d <= 10) return `بعد ${d} أيام`;
  return `بعد ${d} يوماً`;
}

export function buildRatingButtonsHtml(handlerName, argPrefix = '', activeStatus = '') {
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

export function onboardingQuickPick(startP, endP, label) {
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
  uiDeps.renderAll();
  toastWithUndo(`تم تسجيل «${label}» في محفوظك`, before);
}

export function onboardingStartReview() {
  const firstP = onboardingFirstPage || 1;
  onboardingDoneLabel = '';
  renderGlobalStats();
  const queue = uiDeps.buildReviewQueue();
  if (queue.length) {
    switchTab('review');
  } else {
    uiDeps.openPageReader(firstP);
  }
}

export function haptic(pattern = 10) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch { }
}

export async function acquireWakeLock() {
  try {
    if ('wakeLock' in navigator && !wakeLockSentinel) {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
      wakeLockSentinel.addEventListener('release', () => { wakeLockSentinel = null; });
    }
  } catch { }
}

export function releaseWakeLock() {
  try {
    if (wakeLockSentinel) {
      const s = wakeLockSentinel;
      wakeLockSentinel = null;
      s.release().catch(() => { });
    }
  } catch { }
}

export function syncWakeLock() {
  const readerOpen = Boolean(uiDeps.getReaderPage());
  const listenerOn = Boolean(uiDeps.getListenerSession() && uiDeps.getListenerSession().active);
  const quizOpen = Boolean(uiDeps.getQuizState() && (
    uiDeps.getQuizState().mode === 'cleanup'
      ? uiDeps.getQuizState().index < (uiDeps.getQuizState().cleanupQueue?.length || 0)
      : uiDeps.getQuizState().mode === 'mutashabihat'
        ? uiDeps.getQuizState().index < (uiDeps.getQuizState().mutQueue?.length || 0)
        : uiDeps.getQuizState().mode === 'endings'
          ? uiDeps.getQuizState().index < (uiDeps.getQuizState().endingsQueue?.length || 0)
          : uiDeps.getQuizState().index < (uiDeps.getQuizState().pages?.length || 0)
  ));
  const audioPlaying = Boolean(uiDeps.getAudioState() && uiDeps.getAudioState().playing);
  if (readerOpen || listenerOn || quizOpen || audioPlaying) acquireWakeLock();
  else releaseWakeLock();
}

let _wakeVisBound = false;
export function bindWakeLockVisibility() {
  if (_wakeVisBound || typeof document === 'undefined') return;
  _wakeVisBound = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncWakeLock();
  });
}

export function checkDailyGoalCelebration() {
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

export function getStreakData() {
  const days = [];
  const arAbbr = ['أح', 'اث', 'ثل', 'أر', 'خم', 'جم', 'سب'];
  const today = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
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
    const k = `${check.getFullYear()}-${String(check.getMonth() + 1).padStart(2, '0')}-${String(check.getDate()).padStart(2, '0')}`;
    if ((state.dailyLog[k] || []).length > 0) {
      streak++;
      check.setDate(check.getDate() - 1);
    } else {
      break;
    }
  }
  return { days, streak };
}

export function formatArabicDays(n) {
  const v = Math.max(0, Math.floor(Number(n) || 0));
  if (v === 1) return 'يوم واحد';
  if (v === 2) return 'يومان';
  if (v === 0 || (v >= 3 && v <= 10)) return `${v} أيام`;
  return `${v} يوماً`;
}

export function formatShareRatio(val, total) {
  return `${val} من ${total}`;
}


export function getJuzForPage(p) {
  const num = Number(p);
  const j = getJuzsTable().find(x => num >= x.start && num <= x.end);
  return j ? j.id : 1;
}


export function shouldLogBrushPaint(prevStatus, targetStatus) {
  return Boolean(prevStatus && prevStatus !== 'none' && targetStatus !== 'none');
}

export function isFeedbackConfigured() {
  return typeof FEEDBACK_URL === 'string' && FEEDBACK_URL.trim().length > 0 && !FEEDBACK_URL.includes('REPLACE_WITH_YOUR_FORM_ID');
}

export function syncFeedbackVisibility() {
  const show = isFeedbackConfigured();
  const backupRow = document.getElementById('backupFeedbackRow');
  const guideBtn = document.getElementById('guideFeedbackBtn');
  if (backupRow) backupRow.style.display = show ? '' : 'none';
  if (guideBtn) guideBtn.style.display = show ? '' : 'none';
}

export function renderStreakStrip() {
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

export function splitFirstTwoWords(text) {
  const words = String(text || '').trim().split(/\s+/);
  if (words.length <= 2) return { head: text, rest: '' };
  return { head: words.slice(0, 2).join(' '), rest: words.slice(2).join(' ') };
}




let _cachedDesktopMode = null;
let _cachedViewportW = 0;
let _cachedViewportH = 0;

export function refreshViewportMetricsCache() {
  _cachedDesktopMode = Boolean(window.matchMedia && window.matchMedia('(min-width: 1024px)').matches);
  _cachedViewportW = Math.round(window.innerWidth || 0);
  _cachedViewportH = Math.round(window.innerHeight || 0);
}

export function isDesktopDrawerMode() {
  if (_cachedDesktopMode === null) refreshViewportMetricsCache();
  return _cachedDesktopMode;
}


export function toastWithUndo(msg, before) {
  showToast(msg, () => {
    setState(JSON.parse(before));
    saveState();
    applyTheme();
    uiDeps.renderAll();
    if (uiDeps.getActiveUnit()) uiDeps.renderUnitModal();
    if (uiDeps.getReaderPage()) { uiDeps.syncReaderHeader(); uiDeps.renderReaderSheet(); }
    showToast('تم التراجع');
  }, 7000);
}

let _toastUndoFn = null;
let _toastTimer = null;
export function showToast(msg, undoFn = null, duration = 2600, actionLabel = 'تراجع') {
  const el = document.getElementById('toast');
  if (!el) return;
  _toastUndoFn = typeof undoFn === 'function' ? undoFn : null;
  if (_toastUndoFn) {
    el.innerHTML = `<span class="toast-msg">${escapeHtml(msg)}</span><button type="button" class="toast-undo" onclick="runToastUndo()">${escapeHtml(actionLabel || 'تراجع')}</button>`;
    duration = Math.max(duration, 4200);
  } else {
    el.innerHTML = `<span class="toast-msg">${escapeHtml(msg)}</span>`;
  }
  el.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => {
    el.classList.remove('show');
    _toastUndoFn = null;
  }, duration);
}
export function runToastUndo() {
  haptic(15);
  const fn = _toastUndoFn;
  _toastUndoFn = null;
  document.getElementById('toast').classList.remove('show');
  clearTimeout(_toastTimer);
  if (fn) fn();
}

// ========================
// 3. THEME & NAVIGATION
// ========================
export function syncThemeChromeColor(tabOverride = null) {
  const t = state.settings.theme || 'light';
  const activeTab = tabOverride || getActiveTabName();
  const isMushafLight = t !== 'dark' && activeTab === 'mushaf' && !isDesktopDrawerMode();
  const color = t === 'dark' ? '#0E1412' : (isMushafLight ? '#FBF8EF' : '#FFFFFF');
  document.getElementById('metaThemeColor')?.setAttribute('content', color);
  document.getElementById('metaAppleStatusBar')?.setAttribute('content', t === 'dark' ? 'black-translucent' : 'default');
}

export function applyTheme() {
  const t = state.settings.theme || 'light';
  document.documentElement.setAttribute('data-theme', t);
  syncThemeChromeColor();
  const themeBtn = document.getElementById('themeBtn');
  const nextLabel = t === 'dark' ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الداكن';
  const moonSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;
  const sunSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`;
  if (themeBtn) {
    themeBtn.setAttribute('aria-label', nextLabel);
    themeBtn.setAttribute('title', nextLabel);
    themeBtn.innerHTML = t === 'dark' ? sunSvg : moonSvg;
  }
  const moreThemeSub = document.getElementById('moreThemeSubtitle');
  if (moreThemeSub) moreThemeSub.textContent = t === 'dark' ? 'ليلي' : 'فاتح';
  const moreThemeIcon = document.getElementById('moreThemeIcon');
  if (moreThemeIcon) moreThemeIcon.innerHTML = t === 'dark' ? sunSvg : moonSvg;
  uiDeps.syncReaderPaperUI();
}


export function toggleTheme() {
  state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
  saveState(false);
  applyTheme();
  uiDeps.onThemeChanged?.();
}

export function switchTab(tab, skipScroll = false, preserveReturn = false) {
  if (tab !== 'mushaf') {
    if (uiDeps.getAudioState() && uiDeps.getAudioState().playing) uiDeps.stopAudioPlayback();
    if (uiDeps.getMushafFocusMode()) uiDeps.toggleFocusMode(false);
    if (uiDeps.getMushafDrawerOpen()) uiDeps.closeMushafDrawer();
    if (uiDeps.getReaderToolsOpen()) uiDeps.closeReaderToolsSheet();
    if (uiDeps.getReaderMutSheetOpen()) uiDeps.closeReaderMutSheet();
    uiDeps.clearMobileReaderTray();
  }
  if (tab !== 'backup' && document.getElementById('moreSheetModal')?.classList.contains('open')) {
    closeMoreSheet();
  }
  if (!preserveReturn) uiDeps.setReaderReturnOrigin(null);

  document.querySelectorAll('.view-section').forEach(s => s.classList.remove('active'));
  document.getElementById('tab-' + tab)?.classList.add('active');
  document.body?.classList?.toggle('tab-mushaf-active', tab === 'mushaf');
  syncThemeChromeColor(tab);
  document.querySelectorAll('.dtab, .mtab').forEach(b => {
    const isAct = b.dataset.tab === tab;
    b.classList.toggle('active', isAct);
    if (isAct) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });

  uiDeps.syncReaderReturnBar();
  uiDeps.syncMobileFloatingHud();

  if (tab === 'mushaf') {
    if (uiDeps.isMushafDrawerVisible()) {
      if (dirtyTabs.drawerDataDirty || !document.getElementById('mushafGrid')?.children?.length) uiDeps.renderMushaf();
      else if (dirtyTabs.drawerCurrentOnly) uiDeps.updateDrawerCurrentRowHighlight(uiDeps.getReaderPage());
    }
    if (!uiDeps.getReaderPage()) uiDeps.openPageReader(resolveInitialMushafPage(state, getLastReadPage()));
    else uiDeps.fitMushafToViewport();
  }
  if (tab === 'review') {
    if (dirtyTabs.review) uiDeps.renderReview(true);
    syncHintVisibility('review');
  }
  if (tab === 'quiz') {
    syncHintVisibility('quiz');
    if (dirtyTabs.quiz) {
      uiDeps.syncQuizSetupUI();
      dirtyTabs.quiz = false;
    }
  }
  if (tab === 'mutashabihat') {
    const activeSub = document.getElementById('mSubMy')?.classList.contains('active')
      ? 'my'
      : (document.getElementById('mSubLib')?.classList.contains('active') ? 'lib' : 'radar');
    if (renderedMutSubVersion[activeSub] !== appStateVersion || dirtyTabs.mutashabihat) {
      if (activeSub === 'radar') uiDeps.renderRadarTab(false);
      else if (activeSub === 'lib') uiDeps.renderMutLibrary();
      else uiDeps.renderMyMutashabihat();
    }
  }
  if (tab === 'backup') {
    if (dirtyTabs.backup) {
      uiDeps.refreshReportPreview();
      uiDeps.renderOfflineAudioManager();
      dirtyTabs.backup = false;
    } else {
      uiDeps.renderQcfFontManager?.();
    }
    uiDeps.hydrateMoreFooterVerse?.();
  }
  if (!skipScroll && tab !== 'mushaf') {
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  }
}

export function openBookmarksView() {
  const alreadyOnMushaf = getActiveTabName() === 'mushaf';
  switchTab('mushaf', alreadyOnMushaf);
  uiDeps.setMushafMode('bookmarks');
  uiDeps.openMushafDrawer();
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
export function renderGlobalStats() {
  const st = getUnitStats(1, 604);
  let completedSurahs = 0;
  for (let i = 0; i < getSurahsTable().length; i++) {
    const s = getSurahsTable()[i];
    let mem = true;
    for (let p = s.start; p <= s.end; p++) {
      if (getPage(p).status === 'none') { mem = false; break; }
    }
    if (mem) completedSurahs++;
  }
  const bmMap = getBookmarksCountMap();
  const bmCount = getBookmarksArray().length;
  const revSummary = uiDeps.getTodayReviewSummary(bmMap);
  const dueCount = revSummary ? revSummary.remaining : uiDeps.buildReviewQueue(bmMap).length;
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

  // Tab 5 («المزيد») compact real-data progress card
  const morePagesEl = document.getElementById('moreProgressPages');
  const morePctEl = document.getElementById('moreProgressPct');
  const moreFillEl = document.getElementById('moreProgressFill');
  if (morePagesEl || morePctEl || moreFillEl) {
    const rawPct = (st.memorized / 604) * 100;
    const roundedPct = Math.round(rawPct);
    const pctLabel = (st.memorized > 0 && roundedPct === 0) ? '< 1%' : `${roundedPct}%`;
    if (morePagesEl) morePagesEl.textContent = `${st.memorized} / 604 صفحة`;
    if (morePctEl) morePctEl.textContent = pctLabel;
    if (moreFillEl) moreFillEl.style.width = `${Math.min(100, rawPct).toFixed(1)}%`;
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
  uiDeps.syncQuizSetupUI();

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
// 5. MUSHAF VIEW (getSurahsTable() / getJuzsTable() / BOOKMARKS)
// ========================

// 14. PWA SERVICE WORKER & INSTALL PROMPT
// ========================
let deferredInstallPrompt = null;

const UA = typeof navigator !== 'undefined' ? (navigator.userAgent || '') : '';
const isIOS = /iPad|iPhone|iPod/.test(UA) || (/Macintosh/.test(UA) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1);
const isIOSNonSafari = isIOS && /CriOS|FxiOS|EdgiOS|OPiOS/.test(UA);
const isAndroid = /Android/.test(UA);
// UA detection is best-effort: some in-app browsers look exactly like Chrome/Safari
const isInApp = /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|; wv\)/.test(UA);
const isBrave = typeof navigator !== 'undefined' && !!navigator.brave;
const isStandalone = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) || (typeof navigator !== 'undefined' && navigator.standalone === true);

export function installHelpText() {
  if (isInApp) return 'أنت داخل متصفح تطبيق آخر، ولا يمكن التثبيت منه. انسخ الرابط وافتحه في ' + (isIOS ? 'Safari.' : 'Chrome.');
  if (isIOSNonSafari) return 'لتثبيت التطبيق على iPhone/iPad: افتح الرابط في Safari (أو من قائمة المشاركة ⬆︎) ثم اختر «إضافة إلى الشاشة الرئيسية».';
  if (isIOS) return 'في Safari: اضغط زر المشاركة (⬆︎) أسفل الشاشة، ثم اختر «إضافة إلى الشاشة الرئيسية» ← «إضافة».';
  if (isAndroid && isBrave) return 'تثبيت Brave قد لا يكتمل على بعض الأجهزة أو يفتح بشريط العنوان. ننصح بفتح الرابط في Chrome.';
  if (isAndroid) return 'من قائمة المتصفح ⋮ اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».';
  return 'ابحث في قائمة المتصفح أو شريط العنوان عن خيار تثبيت التطبيق.';
}

export function shouldShowMobileInstallPill(standalone, hasDeferredPrompt, isIosSafari) {
  if (standalone) return false;
  return Boolean(hasDeferredPrompt || isIosSafari);
}

export function setInstallButton(visible) {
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
  const moreInstallRow = document.getElementById('moreSettingsInstallRow');
  if (moreInstallRow) moreInstallRow.style.display = showGeneric ? 'flex' : 'none';
  const mobilePill = document.getElementById('mobileInstallPillBtn');
  if (mobilePill) {
    const showPill = Boolean(visible) && shouldShowMobileInstallPill(standalone, Boolean(deferredInstallPrompt), isIOS && !isInApp);
    mobilePill.style.display = showPill ? 'inline-flex' : 'none';
  }
}

let installHelpOpener = null;

export function showInstallHelp(text) {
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

export function closeInstallHelp() {
  const dlg = document.getElementById('installHelp');
  if (!dlg || dlg.hidden) return;
  dlg.hidden = true;
  if (typeof syncLayerInertState === 'function') syncLayerInertState();
  installHelpOpener?.focus?.({ preventScroll: true });
  installHelpOpener = null;
}

export async function copyAppLink() {
  const link = location.origin + location.pathname;
  try {
    await navigator.clipboard.writeText(link);
    showToast('تم نسخ رابط التطبيق');
  } catch (e) {
    window.prompt('انسخ الرابط:', link);
  }
}

export async function shareApp() {
  const link = location.origin + location.pathname;
  const payload = {
    title: 'أتقن — رفيقك في رحلة إتقان القرآن',
    text: 'أتقن — رفيقك في رحلة حفظ ومراجعة القرآن الكريم (مصحف المدينة ١٤٤١هـ أوفلاين، ورد يومي، اختبارات، ورادار المتشابهات).',
    url: link
  };
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share(payload);
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  await copyAppLink();
}

const MORE_SHEET_TITLES = {
  fonts: 'المصحف أوفلاين (طبعة المدينة ١٤٤١هـ)',
  audio: 'التلاوات المحفوظة أوفلاين',
  cache: 'التخزين المؤقت للصفحات',
  backup: 'النسخ الاحتياطي ونقل البيانات',
  settings: 'إعدادات التطبيق',
  credits: 'المصادر والحقوق والخصوصية'
};

let moreSheetOpener = null;

export function openMoreSheet(paneId) {
  const modal = document.getElementById('moreSheetModal');
  if (!modal || !MORE_SHEET_TITLES[paneId]) return;
  moreSheetOpener = document.activeElement;

  const titleEl = document.getElementById('moreSheetTitle');
  if (titleEl) titleEl.textContent = MORE_SHEET_TITLES[paneId];

  modal.querySelectorAll('[data-more-pane]').forEach(pane => {
    pane.hidden = pane.dataset.morePane !== paneId;
  });

  if (paneId === 'fonts' || paneId === 'audio') uiDeps.renderOfflineAudioManager();
  if (paneId === 'cache') uiDeps.refreshReportPreview();
  if (paneId === 'settings') syncAppVersionUI();

  modal.classList.add('open');
  syncLayerInertState();
  haptic(8);
}

export function closeMoreSheet() {
  const modal = document.getElementById('moreSheetModal');
  if (!modal || !modal.classList.contains('open')) return;
  modal.classList.remove('open');
  syncLayerInertState();
  const opener = moreSheetOpener;
  moreSheetOpener = null;
  if (opener && typeof opener.focus === 'function' && document.contains(opener)) {
    try { opener.focus(); } catch {}
  }
}



export async function runNativeInstall() {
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

export function triggerPwaInstall() {
  // Warn first where installation is known to be unreliable
  if (deferredInstallPrompt && !isInApp && !(isAndroid && isBrave)) return runNativeInstall();
  showInstallHelp();
}



export function openGuideModal() {
  document.getElementById('guideModal').classList.add('open');
}

export function closeGuideModal() {
  document.getElementById('guideModal').classList.remove('open');
}

// ========================
// 16. DAILY QURANIC QUOTE («إشراقة اليوم»)
// ========================
let currentDailyQuoteIdx = 0;

export function getDailyQuoteIndex(dateStr, total = (getDailyQuranQuotes().length || 22)) {
  const n = Math.max(1, Number(total) || 1);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (!m) return 0;
  const utcDay = Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000);
  return ((utcDay % n) + n) % n;
}

export function renderDailyQuotePayload(q) {
  if (!q) return;
  const typeEl = document.getElementById('dailyQuoteType');
  const textEl = document.getElementById('dailyQuoteText');
  const srcEl = document.getElementById('dailyQuoteSource');
  if (typeEl) typeEl.textContent = q.type;
  if (textEl) textEl.textContent = `«${q.text}»`;
  if (srcEl) srcEl.textContent = `— ${q.source}`;
}

export function renderDailyQuoteContent(idx) {
  if (!getDailyQuranQuotes().length) return;
  const safeIdx = ((idx % getDailyQuranQuotes().length) + getDailyQuranQuotes().length) % getDailyQuranQuotes().length;
  currentDailyQuoteIdx = safeIdx;
  renderDailyQuotePayload(getDailyQuranQuotes()[safeIdx]);
}

export function openDailyQuoteModal(manual = false) {
  if (!getDailyQuranQuotes().length) return;
  const today = todayStr();
  const idx = getDailyQuoteIndex(today, getDailyQuranQuotes().length);
  const personalRef = uiDeps.pickDailyPersonalReflection ? uiDeps.pickDailyPersonalReflection(state?.ayahBookmarks, today) : null;
  // Periodically surface saved personal reflections (every even UTC day, or when mature >=7 days)
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  const utcDay = m ? Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000) : 0;
  if (personalRef && (utcDay % 2 === 0)) {
    currentDailyQuoteIdx = idx;
    renderDailyQuotePayload(personalRef);
  } else {
    renderDailyQuoteContent(idx);
  }
  if (!manual && !isDemoMode && state?.settings) {
    state.settings.lastDailyQuoteDate = today;
    saveState(false);
  }
  document.getElementById('dailyQuoteModal')?.classList.add('open');
}

export function cycleDailyQuote() {
  if (!getDailyQuranQuotes().length) return;
  renderDailyQuoteContent(currentDailyQuoteIdx + 1);
  haptic(6);
}

export function closeDailyQuoteModal() {
  const today = todayStr();
  if (!isDemoMode && state?.settings && state.settings.lastDailyQuoteDate !== today) {
    state.settings.lastDailyQuoteDate = today;
    saveState(false);
  }
  document.getElementById('dailyQuoteModal')?.classList.remove('open');
}

export function syncDailyQuoteSettingUI() {
  const enabled = state?.settings?.dailyQuoteEnabled !== false;
  const cb = document.getElementById('dailyQuoteToggle');
  if (cb) cb.checked = enabled;
  const statusPill = document.getElementById('dailyQuoteStatusPill');
  if (statusPill) {
    statusPill.textContent = enabled ? 'مفعل' : 'معطل';
    statusPill.classList.toggle('is-off', !enabled);
  }
}

export function toggleDailyQuoteSetting(enabled) {
  if (!state?.settings) return;
  state.settings.dailyQuoteEnabled = Boolean(enabled);
  saveState(false);
  syncDailyQuoteSettingUI();
  showToast(enabled ? 'تم تفعيل إشراقة اليوم عند الفتح' : 'تم إيقاف إشراقة اليوم التلقائية');
}

export function maybeShowDailyQuoteOnBoot() {
  if (isDemoMode || !state?.settings) return;
  if (state.settings.dailyQuoteEnabled === false) return;
  const today = todayStr();
  if (state.settings.lastDailyQuoteDate === today) return;
  if (getUnitStats(1, 604).memorized === 0) return; // Don't interrupt brand-new 0-page onboarding
  if (getActiveTopDialog()) return;
  openDailyQuoteModal(false);
}


export function closeTopLayer() {
  const installDlg = document.getElementById('installHelp');
  if (installDlg && !installDlg.hidden) { closeInstallHelp(); return; }
  const isOpen = id => document.getElementById(id)?.classList.contains('open');
  if (isOpen('listenerSummaryModal')) uiDeps.closeListenerSummary();
  else if (isOpen('radarDiffModal')) uiDeps.closeRadarDiffModal();
  else if (isOpen('tafsirModal')) uiDeps.closeTafsirModal();
  else if (isOpen('dailyQuoteModal')) closeDailyQuoteModal();
  else if (isOpen('guideModal')) closeGuideModal();
  else if (isOpen('shareCardModal')) uiDeps.closeShareCardModal();
  else if (isOpen('fullMapModal')) uiDeps.closeFullMapModal();
  else if (isOpen('unitModal')) uiDeps.closeUnitModal();
  else if (isOpen('quickFillModal')) uiDeps.closeQuickFill();
  else if (isOpen('reviewSettingsModal')) uiDeps.closeReviewSettingsSheet();
  else if (isOpen('readingWirdModal')) uiDeps.closeReadingWirdSettings();
  else if (isOpen('livingStepSheet')) uiDeps.closeLivingStepSheet();
  else if (isOpen('callsRadarSheet')) uiDeps.closeCallsRadarSheet();
  else if (isOpen('tadabburHistorySheet')) uiDeps.closeTadabburHistorySheet();
  else if (isOpen('moreSheetModal')) closeMoreSheet();
  else if (!isDesktopDrawerMode() && uiDeps.getMushafDrawerOpen()) uiDeps.closeMushafDrawer();
  else if (uiDeps.getReaderToolsOpen()) uiDeps.closeReaderToolsSheet();
  else if (uiDeps.getReaderMutSheetOpen()) uiDeps.closeReaderMutSheet();
  else if (uiDeps.getListenerSession().active) {
    const { total } = uiDeps.getListenerCounts();
    if (total > 0) uiDeps.openListenerSummary();
    else uiDeps.cancelListenerMode();
  } else if (uiDeps.getReaderActiveTjRule()) uiDeps.closeTajweedExplain();
  else if (uiDeps.getReaderSelectedKey()) uiDeps.closeAyahEditor();
  else if (!isDesktopDrawerMode() && uiDeps.getReaderMobileTray()) uiDeps.closeMobileReaderTray();
  else if (uiDeps.getMushafFocusMode()) uiDeps.toggleFocusMode(false);
}

export const MODAL_Z_ORDER = [
  'listenerSummaryModal',
  'radarDiffModal',
  'tafsirModal',
  'dailyQuoteModal',
  'guideModal',
  'shareCardModal',
  'fullMapModal',
  'unitModal',
  'quickFillModal',
  'reviewSettingsModal',
  'readingWirdModal',
  'livingStepSheet',
  'callsRadarSheet',
  'tadabburHistorySheet',
  'moreSheetModal'
];

export function getActiveTopDialog() {
  const installDlg = document.getElementById('installHelp');
  if (installDlg && !installDlg.hidden) return installDlg;
  for (let i = 0; i < MODAL_Z_ORDER.length; i++) {
    const el = document.getElementById(MODAL_Z_ORDER[i]);
    if (el && el.classList.contains('open')) return el;
  }
  if (!isDesktopDrawerMode() && uiDeps.getMushafDrawerOpen()) {
    const drawer = document.getElementById('mushafDrawer');
    if (drawer && drawer.classList.contains('open')) return drawer;
  }
  if (uiDeps.getReaderToolsOpen()) {
    const tools = document.getElementById('readerToolsSheet');
    if (tools && tools.classList.contains('sheet-open')) return tools;
  }
  if (uiDeps.getReaderMutSheetOpen()) {
    const mutSheet = document.getElementById('readerMutSheet');
    if (mutSheet && mutSheet.classList.contains('sheet-open')) return mutSheet;
  }
  return null;
}

export function getFocusableElements(container) {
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

function setInertHidden(el, hide) {
  if (!el) return;
  const next = Boolean(hide);
  if (el.inert !== next) el.inert = next;
  if (next) {
    if (el.getAttribute('aria-hidden') !== 'true') el.setAttribute('aria-hidden', 'true');
  } else if (el.hasAttribute('aria-hidden')) {
    el.removeAttribute('aria-hidden');
  }
}

export function syncLayerInertState() {
  const activeDialog = getActiveTopDialog();
  const isMobileDrawerActive = activeDialog && activeDialog.id === 'mushafDrawer';
  const isReaderToolsActive = activeDialog && (activeDialog.id === 'readerToolsSheet' || activeDialog.id === 'readerMutSheet');
  const outerTargets = [
    document.querySelector('.skip-link'),
    document.getElementById('demoBanner'),
    document.querySelector('header.topbar'),
    document.getElementById('desktopNav'),
    document.getElementById('mobileNav')
  ];

  const hideOuter = Boolean(activeDialog);
  for (let i = 0; i < outerTargets.length; i++) {
    if (outerTargets[i]) setInertHidden(outerTargets[i], hideOuter);
  }

  const mainEl = document.getElementById('mainContent');
  const workspaceEl = document.getElementById('mushafReaderWorkspace');
  if (mainEl) {
    setInertHidden(mainEl, Boolean(activeDialog) && !isMobileDrawerActive && !isReaderToolsActive);
  }
  if (workspaceEl) {
    setInertHidden(workspaceEl, Boolean(isMobileDrawerActive));
    const wsChildren = workspaceEl.children;
    for (let i = 0; i < wsChildren.length; i++) {
      const ch = wsChildren[i];
      if (ch.id === 'readerToolsSheet' || ch.id === 'readerMutSheet' || ch.id === 'readerSheetBackdrop' || ch.id === 'ayahEditorContainer') continue;
      setInertHidden(ch, Boolean(isReaderToolsActive));
    }
  }

  const ayahSheetOpen = Boolean(document.getElementById('ayahEditorContainer')?.classList.contains('sheet-open'));
  const tjSheetOpen = Boolean(document.getElementById('tajweedExplainContainer')?.classList.contains('sheet-open'));
  const toolsSheetOpen = Boolean(document.getElementById('readerToolsSheet')?.classList.contains('sheet-open'));
  const mutSheetOpen = Boolean(document.getElementById('readerMutSheet')?.classList.contains('sheet-open'));
  const anyModalBackdropOpen = MODAL_Z_ORDER.some(id => document.getElementById(id)?.classList.contains('open'));
  document.body?.classList?.toggle('has-open-modal', anyModalBackdropOpen);
  const anyMobileSheetOrDialog = Boolean(activeDialog || ayahSheetOpen || tjSheetOpen || toolsSheetOpen || mutSheetOpen);
  document.body?.classList?.toggle('mobile-sheet-open', anyMobileSheetOrDialog);

  const mobileHudHidden = Boolean(!activeDialog && !isDesktopDrawerMode() && uiDeps.getMushafFocusMode() && getActiveTabName() === 'mushaf' && !uiDeps.getListenerSession().active);
  setInertHidden(document.getElementById('mushafFloatingTop'), Boolean(isMobileDrawerActive || isReaderToolsActive || mobileHudHidden));
  document.querySelectorAll('#mushafCarouselTrack > .mushaf-slot').forEach((slotEl) => {
    const isOffscreen = slotEl.dataset.slot !== 'curr';
    setInertHidden(slotEl, Boolean(isOffscreen || anyMobileSheetOrDialog));
  });
  setInertHidden(document.getElementById('mushafFloatingLocation'), Boolean(anyMobileSheetOrDialog || mobileHudHidden));
  setInertHidden(document.getElementById('mobileNav'), Boolean(anyMobileSheetOrDialog || mobileHudHidden));

  // Never mark #toast inert; only mark non-topmost open modals inert
  for (let i = 0; i < MODAL_Z_ORDER.length; i++) {
    const m = document.getElementById(MODAL_Z_ORDER[i]);
    if (!m) continue;
    setInertHidden(m, m.classList.contains('open') && m !== activeDialog);
  }
}



// ========================
// SHARED 60FPS SWIPE-TO-DISMISS ENGINE FOR ALL MOBILE BOTTOM SHEETS
// ========================
const _swipeBoundSheets = new WeakSet();

function isInteractiveSwipeTarget(target, sheetEl) {
  if (!target || typeof target.closest !== 'function') return false;
  if (target.closest('input, textarea, select, option, [contenteditable], [data-swipe-ignore]')) {
    return true;
  }
  let node = target;
  while (node && node !== sheetEl && node !== document.body) {
    if (node.scrollWidth > node.clientWidth + 2) {
      const ovX = getComputedStyle(node).overflowX;
      if (ovX === 'auto' || ovX === 'scroll' || ovX === 'overlay') return true;
    }
    node = node.parentElement;
  }
  return false;
}

function getNearestVertScrollable(target, rootEl) {
  let node = target;
  while (node && node !== document.body) {
    if (node.scrollHeight > node.clientHeight + 2) {
      const ovY = getComputedStyle(node).overflowY;
      if (ovY === 'auto' || ovY === 'scroll' || ovY === 'overlay') return node;
    }
    if (node === rootEl) break;
    node = node.parentElement;
  }
  return rootEl;
}

export function enableSheetSwipeToDismiss(sheetEl, closeFn, options = {}) {
  if (!sheetEl || typeof closeFn !== 'function') return false;
  if (_swipeBoundSheets.has(sheetEl)) return false;
  _swipeBoundSheets.add(sheetEl);

  const mobileOnly = Boolean(options.mobileOnly);
  const mobileMaxWidth = Number(options.mobileMaxWidth) || 720;
  const resolveBackdrop = () => {
    if (typeof options.getBackdrop === 'function') return options.getBackdrop();
    if (options.backdropEl) return options.backdropEl;
    return sheetEl.closest('.modal-backdrop');
  };
  const isSheetOpen = () => {
    if (sheetEl.classList.contains('sheet-open')) return true;
    const bd = resolveBackdrop();
    return Boolean(bd && bd.classList.contains('open'));
  };

  let active = false;
  let mode = 'pending'; // 'pending' | 'dragging' | 'scrolling'
  let startedOnHeader = false;
  let scrollEl = null;
  let backdropEl = null;
  let startX = 0;
  let startY = 0;
  let dragOriginY = 0;
  let lastY = 0;
  let lastTime = 0;
  let offsetY = 0;
  let velocityY = 0;
  let sheetHeight = 360;
  let isDismissing = false;
  let settleTimer = null;

  const clearSettleTimer = () => {
    if (settleTimer) {
      clearTimeout(settleTimer);
      settleTimer = null;
    }
  };

  const clearSwipeInlineStyles = (bd = backdropEl) => {
    clearSettleTimer();
    sheetEl.classList.remove('is-sheet-dragging');
    sheetEl.style.transform = '';
    sheetEl.style.transition = '';
    sheetEl.style.willChange = '';
    if (bd) {
      bd.style.opacity = '';
      bd.style.transition = '';
    }
  };

  const onTouchStart = (e) => {
    if (isDismissing) return;
    if (!e.touches || e.touches.length !== 1) return;
    if (mobileOnly && typeof window !== 'undefined' && window.innerWidth >= mobileMaxWidth) return;
    if (!isSheetOpen()) return;
    if (isInteractiveSwipeTarget(e.target, sheetEl)) return;

    clearSettleTimer();
    const t = e.touches[0];
    active = true;
    mode = 'pending';
    backdropEl = resolveBackdrop();
    startedOnHeader = Boolean(
      e.target && typeof e.target.closest === 'function' &&
      e.target.closest('.sheet-grab-zone, .modal-head, .reader-tools-head, .ayah-editor-head, .tj-explain-head')
    );
    scrollEl = getNearestVertScrollable(e.target, sheetEl);
    startX = t.clientX;
    startY = t.clientY;
    dragOriginY = t.clientY;
    lastY = t.clientY;
    lastTime = Date.now();
    offsetY = 0;
    velocityY = 0;
    sheetHeight = Math.max(160, sheetEl.getBoundingClientRect().height || 360);
  };

  const engageDrag = (clientY) => {
    mode = 'dragging';
    dragOriginY = clientY;
    offsetY = 0;
    sheetEl.classList.add('is-sheet-dragging');
    sheetEl.style.transition = 'none';
    sheetEl.style.willChange = 'transform';
    if (backdropEl) backdropEl.style.transition = 'none';
  };

  const onTouchMove = (e) => {
    if (!active || isDismissing) return;
    if (!e.touches || e.touches.length !== 1) {
      if (mode === 'dragging') finishGesture(true);
      active = false;
      return;
    }
    const t = e.touches[0];
    const dx = t.clientX - startX;
    const dy = t.clientY - startY;

    if (mode === 'scrolling') return;

    if (mode === 'pending') {
      if (startedOnHeader) {
        if (dy > 6 && Math.abs(dy) > Math.abs(dx) * 1.2) {
          engageDrag(t.clientY);
        } else if (Math.abs(dx) > 10 || dy < -8) {
          mode = 'scrolling';
          return;
        } else {
          return;
        }
      } else {
        const curScrollTop = scrollEl ? scrollEl.scrollTop : 0;
        if (dy < -6 || curScrollTop > 0 || (Math.abs(dx) > 10 && Math.abs(dx) >= Math.abs(dy))) {
          mode = 'scrolling';
          return;
        }
        if (curScrollTop <= 0 && dy > 8 && Math.abs(dy) > Math.abs(dx) * 1.2) {
          engageDrag(t.clientY);
        } else {
          return;
        }
      }
    }

    if (mode === 'dragging') {
      if (e.cancelable) e.preventDefault();
      const now = Date.now();
      const dt = Math.max(1, now - lastTime);
      const instVel = (t.clientY - lastY) / dt;
      velocityY = velocityY * 0.35 + instVel * 0.65;
      lastY = t.clientY;
      lastTime = now;

      offsetY = Math.max(0, t.clientY - dragOriginY);
      sheetEl.style.transform = `translate3d(0, ${offsetY}px, 0)`;
      if (backdropEl) {
        const progress = Math.min(1, offsetY / Math.max(180, sheetHeight));
        backdropEl.style.opacity = String(Math.max(0, 1 - progress * 0.85));
      }
    }
  };

  const finishGesture = (isCancel) => {
    if (!active) return;
    const wasDragging = mode === 'dragging';
    const finalOffset = offsetY;
    const finalVel = velocityY;
    const bd = backdropEl;
    active = false;
    mode = 'pending';

    if (!wasDragging) return;

    const reducedMotion = typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const distThreshold = Math.min(120, sheetHeight * 0.28);
    const shouldDismiss = !isCancel && (finalOffset > distThreshold || (finalVel > 0.55 && finalOffset > 32));

    if (shouldDismiss) {
      if (document.activeElement && sheetEl.contains(document.activeElement)) {
        try { document.activeElement.blur(); } catch {}
      }
      isDismissing = true;
      const dur = reducedMotion ? 80 : 180;
      sheetEl.style.transition = `transform ${dur}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      sheetEl.style.transform = 'translate3d(0, 100%, 0)';
      if (bd) {
        bd.style.transition = `opacity ${dur}ms ease-out`;
        bd.style.opacity = '0';
      }

      let settled = false;
      const completeDismiss = () => {
        if (settled) return;
        settled = true;
        sheetEl.removeEventListener('transitionend', onEnd);
        clearSettleTimer();
        isDismissing = false;
        try { closeFn(); } finally {
          clearSwipeInlineStyles(bd);
        }
      };
      const onEnd = (ev) => {
        if (ev.target === sheetEl && ev.propertyName === 'transform') completeDismiss();
      };
      sheetEl.addEventListener('transitionend', onEnd);
      settleTimer = setTimeout(completeDismiss, dur + 40);
    } else {
      const dur = reducedMotion ? 90 : 220;
      sheetEl.style.transition = `transform ${dur}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      sheetEl.style.transform = 'translate3d(0, 0, 0)';
      if (bd) {
        bd.style.transition = `opacity ${dur}ms ease-out`;
        bd.style.opacity = '1';
      }

      let settled = false;
      const completeSnap = () => {
        if (settled) return;
        settled = true;
        sheetEl.removeEventListener('transitionend', onEnd);
        clearSwipeInlineStyles(bd);
      };
      const onEnd = (ev) => {
        if (ev.target === sheetEl && ev.propertyName === 'transform') completeSnap();
      };
      sheetEl.addEventListener('transitionend', onEnd);
      settleTimer = setTimeout(completeSnap, dur + 40);
    }
  };

  sheetEl.addEventListener('touchstart', onTouchStart, { passive: true });
  sheetEl.addEventListener('touchmove', onTouchMove, { passive: false });
  sheetEl.addEventListener('touchend', () => finishGesture(false), { passive: true });
  sheetEl.addEventListener('touchcancel', () => finishGesture(true), { passive: true });
  return true;
}

export function initBottomSheetSwipeGestures() {
  if (typeof document === 'undefined') return;
  const readerBackdrop = () => document.getElementById('readerSheetBackdrop');

  // Reader Bottom Sheets (.reader-bottom-sheet)
  enableSheetSwipeToDismiss(document.getElementById('ayahEditorContainer'), () => uiDeps.closeAyahEditor(), { getBackdrop: readerBackdrop });
  enableSheetSwipeToDismiss(document.getElementById('tajweedExplainContainer'), () => uiDeps.closeTajweedExplain(), { getBackdrop: readerBackdrop });
  enableSheetSwipeToDismiss(document.getElementById('readerToolsSheet'), () => uiDeps.closeReaderToolsSheet(), { getBackdrop: readerBackdrop });
  enableSheetSwipeToDismiss(document.getElementById('readerMutSheet'), () => uiDeps.closeReaderMutSheet(), { getBackdrop: readerBackdrop });

  // Modal Bottom Sheets (mobile < 720px only; desktop centered modals remain untouched)
  const modalSheets = [
    ['tafsirModal', () => uiDeps.closeTafsirModal()],
    ['listenerSummaryModal', () => uiDeps.closeListenerSummary()],
    ['radarDiffModal', () => uiDeps.closeRadarDiffModal()],
    ['reviewSettingsModal', () => uiDeps.closeReviewSettingsSheet()],
    ['readingWirdModal', () => uiDeps.closeReadingWirdSettings()],
    ['livingStepSheet', () => uiDeps.closeLivingStepSheet()],
    ['callsRadarSheet', () => uiDeps.closeCallsRadarSheet()],
    ['tadabburHistorySheet', () => uiDeps.closeTadabburHistorySheet()],
    ['moreSheetModal', () => closeMoreSheet()]
  ];
  modalSheets.forEach(([backdropId, closeFn]) => {
    const bd = document.getElementById(backdropId);
    const modal = bd?.querySelector('.modal');
    if (modal) enableSheetSwipeToDismiss(modal, closeFn, { backdropEl: bd, mobileOnly: true, mobileMaxWidth: 720 });
  });
}

// Phone Back button closes the top-most open modal one layer at a time without leaving the app
export function initLayers() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const layers = [...document.querySelectorAll('.modal-backdrop')];
  const focusBefore = new Map();
  let pushedDepth = history.state?.layerDepth || 0;
  let ignorePopCount = 0;

  function sync() {
    const openCount = layers.filter(l => l.classList.contains('open')).length;
    while (openCount > pushedDepth) {
      pushedDepth++;
      try { history.pushState({ layer: 1, layerDepth: pushedDepth }, ''); } catch { }
    }
    if (openCount < pushedDepth) {
      const diff = pushedDepth - openCount;
      pushedDepth = openCount;
      ignorePopCount += diff;
      try { history.go(-diff); } catch { }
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
    if (anyModalOpen && uiDeps.getMushafFocusMode()) {
      uiDeps.setMushafFocusMode(false);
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
}

let _globalKeysBound = false;
export function bindGlobalKeyboardShortcuts() {
  if (_globalKeysBound || typeof document === 'undefined') return;
  _globalKeysBound = true;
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
      const ruleKey = tjEl.dataset?.tj || uiDeps.normalizeTajweedClass(tjEl.getAttribute('class'));
      const activeFilter = state.settings.tajweedFilter || 'all';
      if (key && ruleKey && uiDeps.getReaderTajweedMode() && !uiDeps.getReaderMaskMode() && uiDeps.doesRuleMatchFilter(ruleKey, activeFilter)) {
        const ayahObj = uiDeps.getReaderAyahs().find(a => a.key === key);
        if (ayahObj) uiDeps.renderTajweedExplain(ayahObj, ruleKey, tjEl.textContent || '');
      }
      return;
    }
    if ((e.key === 'Enter' || e.code === 'Space') && document.activeElement?.classList.contains('ayah-span')) {
      e.preventDefault();
      const k = document.activeElement.dataset?.key;
      if (k) uiDeps.handleReaderAyahClick(k, e, true);
      return;
    }
    if (getActiveTabName() === 'mushaf' && !getActiveTopDialog() && uiDeps.getReaderPage() && !uiDeps.getListenerSession().active) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); uiDeps.navigateReaderPage(1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); uiDeps.navigateReaderPage(-1); }
      else if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        uiDeps.toggleFocusMode();
      }
      else if (e.code === 'Space' && tag !== 'button' && document.activeElement?.getAttribute('role') !== 'button') {
        e.preventDefault();
        uiDeps.toggleReaderMask();
      }
    }
  });

}
const SW_UPDATE_THROTTLE_MS = 5 * 60 * 1000;
let _swRegistration = null;
let _pendingWaitingSw = null;
let _swReloading = false;
let _swHadInitialController = false;
let _lastSwUpdateCheckAt = 0;

export function isUserBusyForAutoUpdate(
  listener = uiDeps.getListenerSession?.(),
  quiz = uiDeps.getQuizState?.(),
  audio = uiDeps.getAudioState?.()
) {
  return Boolean(listener?.active || quiz || audio?.playing);
}

export function shouldAutoReloadOnSwControllerChange(hadInitialController, alreadyReloading) {
  return Boolean(hadInitialController && !alreadyReloading);
}

export function syncAppVersionUI() {
  const badge = document.getElementById('appVersionBadge');
  if (badge) badge.textContent = APP_VERSION;
  const aboutPill = document.getElementById('aboutVersionPill');
  if (aboutPill) aboutPill.textContent = `الإصدار ${APP_VERSION}`;
  const footerVer = document.getElementById('moreFooterVersion');
  if (footerVer) footerVer.textContent = `أتقن · الإصدار ${APP_VERSION}`;
}

export function applyPendingSwUpdate() {
  const waiting = _pendingWaitingSw || _swRegistration?.waiting;
  if (waiting) {
    try {
      waiting.postMessage({ type: 'SKIP_WAITING' });
      return true;
    } catch { }
  }
  return false;
}

function handleWaitingServiceWorker(worker) {
  if (!worker) return;
  _pendingWaitingSw = worker;
  if (!navigator.serviceWorker?.controller) return;
  if (!isUserBusyForAutoUpdate()) {
    applyPendingSwUpdate();
  } else {
    showToast('يتوفر تحديث جديد — اضغط للتحديث', applyPendingSwUpdate, 15000, 'تحديث');
  }
}

function watchSwRegistration(reg) {
  if (!reg) return;
  _swRegistration = reg;
  if (reg.waiting && navigator.serviceWorker?.controller) {
    handleWaitingServiceWorker(reg.waiting);
  }
  reg.addEventListener('updatefound', () => {
    const installing = reg.installing;
    if (!installing) return;
    installing.addEventListener('statechange', () => {
      if (installing.state === 'installed' && navigator.serviceWorker?.controller) {
        handleWaitingServiceWorker(installing);
      }
    });
  });
}

function requestSwUpdateCheck(force = false) {
  if (!_swRegistration) return Promise.resolve();
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve();
  const now = Date.now();
  if (!force && (now - _lastSwUpdateCheckAt) < SW_UPDATE_THROTTLE_MS) return Promise.resolve();
  _lastSwUpdateCheckAt = now;
  try {
    return Promise.resolve(_swRegistration.update()).catch(() => {});
  } catch {
    return Promise.resolve();
  }
}

export async function checkForAppUpdates() {
  const btn = document.getElementById('checkUpdatesBtn');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    showToast('أنت غير متصل بالإنترنت حالياً');
    return;
  }
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'جاري التحقق...';
  }
  try {
    if ('serviceWorker' in navigator) {
      const reg = _swRegistration || await navigator.serviceWorker.getRegistration();
      if (reg) {
        _swRegistration = reg;
        _lastSwUpdateCheckAt = Date.now();
        await reg.update().catch(() => {});

        // Wait briefly if a new SW just began installing during reg.update()
        if (reg.installing && !reg.waiting) {
          await new Promise((resolve) => {
            const w = reg.installing;
            if (!w) { resolve(); return; }
            const timer = setTimeout(resolve, 6000);
            w.addEventListener('statechange', () => {
              if (w.state === 'installed' || w.state === 'activated' || w.state === 'redundant') {
                clearTimeout(timer);
                resolve();
              }
            });
          });
        }

        if (reg.waiting) {
          _pendingWaitingSw = reg.waiting;
          _swHadInitialController = true;
          showToast('تم العثور على تحديث — جاري التطبيق...');
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          setTimeout(() => {
            if (!_swReloading) {
              _swReloading = true;
              window.location.reload();
            }
          }, 1800);
          return;
        }
      }
    }

    // Double-check live sw.js version on server (bypasses HTTP cache completely)
    let serverVersion = '';
    try {
      const res = await fetch('./sw.js', { cache: 'no-store' });
      if (res && res.ok) {
        const txt = await res.text();
        const m = txt.match(/APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
        if (m) serverVersion = m[1];
      }
    } catch { }

    if (serverVersion && serverVersion !== APP_VERSION) {
      // Never delete app-shell caches from the page (preserves offline usability if reload fails mid-flight).
      // The new Service Worker's activate handler will evict stale atqin-app-* caches cleanly once installed.
      showToast(`يتوفر إصدار جديد (${serverVersion}) — جاري التحديث...`);
      setTimeout(() => {
        _swReloading = true;
        window.location.reload();
      }, 350);
      return;
    }

    showToast(`أنت على أحدث إصدار بالفعل (${APP_VERSION})`);
  } catch {
    showToast('تعذر التحقق من التحديثات حالياً');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'التحقق من وجود تحديثات';
    }
  }
}

let _pwaListenersBound = false;
export function bindPwaAndSwListeners() {
  if (_pwaListenersBound || typeof window === 'undefined') return;
  _pwaListenersBound = true;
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

  window.addEventListener('load', () => setInstallButton(!isStandalone()));

  if ('serviceWorker' in navigator) {
    _swHadInitialController = Boolean(navigator.serviceWorker.controller);
    _swReloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!_swHadInitialController) {
        // First-time SW claim: never double-reload on initial visit, then track future updates
        _swHadInitialController = true;
        return;
      }
      if (!shouldAutoReloadOnSwControllerChange(_swHadInitialController, _swReloading)) return;
      _swReloading = true;
      try { window.location.reload(); } catch { }
    });

    const registerSw = () => {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          watchSwRegistration(reg);
          requestSwUpdateCheck(true);
        })
        .catch(() => { });
    };
    if (document.readyState === 'complete') registerSw();
    else window.addEventListener('load', registerSw, { once: true });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') requestSwUpdateCheck(false);
    });
    window.addEventListener('online', () => {
      requestSwUpdateCheck(true);
    });
  }
}

