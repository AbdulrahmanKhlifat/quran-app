// ========================
// ATQIN ORCHESTRATOR (NATIVE ES MODULE ENTRYPOINT)
// Strictly relative ES module imports — zero build step, GitHub Pages compatible.
// ========================
import {
  STORAGE_KEY,
  QURAN_CACHE_KEY,
  TAJWEED_CACHE_KEY,
  LAST_PAGE_KEY,
  HINTS_STORAGE_KEY,
  AUDIO_OFFLINE_CACHE,
  initStateModule,
  isPageNumber,
  escapeHtml,
  escapeAttr,
  normalizeAr,
  todayStr,
  dateOffsetStr,
  daysSince,
  dateAddDays,
  pruneExpiredDeferrals,
  stripLeadingBasmala,
  getSurahsForPage,
  getSurahName,
  pageLabel,
  isPageMemorizedIn,
  toArabicIndic,
  statusArabic,
  isSinglePageSurah,
  clampSettingInt,
  defaultState,
  repairOldContent,
  loadState,
  sanitizeBackup,
  mergeBackup,
  state,
  isDemoMode,
  realStateBackup,
  appStateVersion,
  dirtyTabs,
  renderedMutSubVersion,
  getState,
  setState,
  markTabsDirty,
  flushPendingNavSave,
  scheduleNavSave,
  saveState,
  buildDemoState,
  enterDemoMode,
  exitDemoMode,
  getPage,
  isPageOverdue,
  getUnitStats,
  setPageData,
  removePageFromTodayLog,
  snapshotPage,
  restorePageSnapshot,
  applyPageStatusToggle,
  getBookmarksArray,
  getBookmarksCountMap,
  getMutashabihatCountMap,
  getBookmarksForPage,
  countBookmarksInRange,
  getSmartPageForUnit,
  getLastReadPage,
  resolveInitialMushafPage,
  saveLastReadPage,
  initStoragePersistenceGuard
} from './js/state.js';

import {
  initSearchModule,
  normalizeQuranSearch,
  buildOfflineAyahSearchIndex,
  getOfflineAyahSearchIndex,
  getOfflineAyahQuickMaps,
  resetOfflineSearchCaches,
  searchOfflineAyahs,
  findOfflineAyahByKey,
  drawerAyahSearchState,
  clearDrawerSearch,
  onSearchInput,
  parseSurahAyahRef,
  updateQuickJumpBar,
  setDrawerAyahSearchScope,
  loadMoreDrawerAyahSearch,
  highlightMatchedAyahWords,
  searchAllOfflineAyahs,
  renderDrawerAyahSearch,
  jumpToSearchAyah
} from './js/search.js';

import {
  AUDIO_RANGE_REPEATS,
  AUDIO_AYAH_REPEATS,
  quranAudio,
  audioState,
  audioPrefetchCache,
  initAudioModule,
  getActiveReciter,
  getActiveReciterName,
  getAyahAudioUrl,
  createAudioPrefetchCache,
  buildAudioRangeCatalogForPage,
  syncAudioRangeSelectors,
  onAudioRangeChange,
  computeTahfizSeekMs,
  stepTahfizLoop,
  onAudioAyahRepeatChange,
  onAudioRangeRepeatChange,
  cycleAudioRangeRepeat,
  getOfflineAudioUrls,
  isSurahDownloadedOffline,
  revokeOfflineAudioObjectUrl,
  getOfflineSurahChapterData,
  downloadCurrentSurahAudio,
  cancelOfflineAudioDownload,
  deleteOfflineSurahAudio,
  clearAllOfflineSurahAudio,
  renderOfflineAudioBar,
  renderOfflineAudioManager,
  buildReciterOptionsHtml,
  initReciterSelect,
  syncAudioBarUI,
  expandAudioFromMini,
  updatePlayingAyahHighlight,
  turnReaderPageForAudio,
  getChapterAudioSource,
  getChapterReciterId,
  normalizeMp3QuranTimings,
  validateChapterTimestamps,
  shouldUseChapterAudio,
  fetchChapterAudioData,
  playSingleAyah,
  toggleAudioBar,
  toggleAudioPlay,
  stepAudioAyah,
  stopAudioPlayback,
  changeReciter,
  cycleAudioSpeed,
  cycleAudioRepeat
} from './js/audio.js';

import {
  RADAR_DATA_URL,
  RADAR_TYPE_LABELS,
  radarGraphData,
  radarModalState,
  radarTabState,
  previewMutItems,
  initRadarModule,
  formatMutAyahLabel,
  upsertAyahMutashabihPair,
  getRadarCore,
  hasAnyMemorizedPages,
  resolveEffectiveRadarScope,
  getDecodedRadarMap,
  hasAyahRadarLinks,
  getAyahRadarLinks,
  getNextAyahContinuation,
  renderGraphemeSpansHtml,
  renderRadarDiffPairHtml,
  buildRadarQuizEntries,
  loadMutashabihatRadar,
  syncRadarUI,
  toggleRadarLayer,
  setRadarScope,
  cycleRadarScope,
  openRadarDiffModal,
  closeRadarDiffModal,
  populateAyahEditorRadarSlot,
  selectRadarModalTwin,
  saveRadarPairToMyMut,
  jumpFromRadarDiff,
  renderRadarDiffModal,
  getMemoizedRadarItems,
  getCachedRadarPreviewHtml,
  setRadarTabType,
  onRadarTabSearchInput,
  loadMoreRadarTab,
  renderRadarTab,
  setMutSub,
  addMutashabihRecord,
  addManualMutashabih,
  renderMyMutashabihat,
  reviewMutPair,
  deleteMut,
  renderMutLibrary,
  addLibraryItem,
  addLibraryCategory,
  runSmartExtract,
  localParseMutashabihat,
  showPreviewTable,
  toggleAllPreview,
  updatePreviewMutItem,
  commitPreviewMutashabihat
} from './js/radar.js';

import {
  quizState,
  quizMode,
  quizShowSurah,
  initQuizModule,
  onQuizScopeChange,
  setQuizShowSurah,
  setQuizMode,
  setQuizIncludeRadar,
  syncQuizSurahOptionsForMode,
  syncQuizSetupUI,
  extractAyahOpening,
  buildRecitationPassage,
  buildConsecutiveBridgePairs,
  buildMutashabihatQuizQueue,
  splitAyahEnding,
  startQuiz,
  startErrorCleaningSession,
  startMutashabihatQuiz,
  startEndingsQuiz,
  loadAyahQuizQuestion,
  loadPageTurnQuestion,
  advanceAyahQuizReveal,
  loadPassageQuizQuestion,
  revealNextPassageAyah,
  revealFullPassage,
  loadBridgeQuestion,
  revealBridgeStep,
  revealBridgeFull,
  flagBridgeOpeningAyah,
  loadCleanupQuestion,
  revealCleanupAyah,
  gradeCleanupAyah,
  graduateCleanupAyah,
  loadMutQuizQuestion,
  revealMutQuizAnswer,
  gradeMutQuiz,
  revealEndingsAnswer,
  gradeEndingsQuiz,
  renderQuizCard,
  gradeQuiz,
  skipQuizQuestion,
  resetQuiz,
  switchQuizToPagesMode,
  showQuizHint
} from './js/quiz.js';

import {
  wirdSession,
  initWirdModule,
  buildBacklogSpreadPlan,
  findNextUncompletedWirdIndex,
  stepWirdQueueNav,
  advanceWirdSession,
  calculateKhatmahPace,
  recordKhatmahPageReview,
  buildReviewQueue,
  syncWirdSessionBar,
  startWirdSession,
  jumpToWirdIndex,
  returnToCurrentWirdPage,
  navigateWirdOrMushaf,
  skipWirdSessionPage,
  endWirdSession,
  applyBacklogSpread,
  clearReviewDeferrals,
  renderKhatmahPlanner,
  setKhatmahScope,
  setKhatmahQuickDays,
  updateKhatmahPreview,
  saveKhatmahPlan,
  editKhatmahPlan,
  cancelKhatmahEdit,
  syncKhatmahToDailyTarget,
  endKhatmahPlan,
  updateSettings,
  buildReviewQueueCardsHtml,
  loadMoreReviewQueue,
  renderReview,
  quickReviewGrade
} from './js/wird.js';

// ضع رابط نموذج الملاحظات هنا (Google Form أو Tally) — سطر واحد يحدّث جميع أزرار الملاحظات في التطبيق
const FEEDBACK_URL = 'https://forms.gle/REPLACE_WITH_YOUR_FORM_ID';
const BUNDLED_MUSHAF_URL = './data/mushaf-uthmani-604.json';

const QURAN_CACHE_MAX = 65;
const TAJWEED_CACHE_MAX = 40;
const TAJWEED_CACHE_MS = 7 * 86400000; // Quran Foundation terms: keep their content one week at most
let bundledMushafPages = null;
let bundledMushafPromise = null;
const hydratedPageCache = new Map();

let mushafMode = 'surahs';
let _drawerRowsMeta = [];
let currentFilter = 'all';
let currentBmFilter = 'all';
let activeUnit = null;
let unitTool = 'brush';
let currentBrush = 'mastered';
let selectedDetailPage = null;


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


function getJuzForPage(p) {
  const num = Number(p);
  const j = JUZS.find(x => num >= x.start && num <= x.end);
  return j ? j.id : 1;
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



function toastWithUndo(msg, before) {
  showToast(msg, () => {
    setState(JSON.parse(before));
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
        setState({ ...defaultState(), ...data, settings: { ...defaultState().settings, ...data.settings } });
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
  setState(defaultState());
  saveState();
  renderAll();
  refreshReportPreview();
  showToast('تم تصفير جميع البيانات');
}

// ========================
// 13. HELPERS & INIT
// ========================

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


// Clean named handlers replacing former inline state expressions

// Wire extracted ES modules via explicit dependency injection (zero circular imports)
initStateModule({
  showToast,
  renderAll,
  applyTheme,
  syncMobileFloatingHud,
  fitMushafToViewport,
  checkDailyGoalCelebration,
  recordKhatmahPageReview,
  updateDrawerRowsInPlaceForPage,
  resetOnboardingDoneLabel: () => { onboardingDoneLabel = ''; }
});

initSearchModule({
  getBundledMushafPages: () => bundledMushafPages,
  loadBundledMushaf,
  getMushafMode: () => mushafMode,
  isDesktopDrawerMode,
  isMushafDrawerOpen: () => mushafDrawerOpen,
  closeMushafDrawer,
  renderMushaf,
  openPageReader
});

initAudioModule({
  getReaderPage: () => readerPage,
  getReaderAyahs: () => readerAyahs,
  getReaderSelectedKey: () => readerSelectedKey,
  getReaderActiveTjRule: () => readerActiveTjRule,
  getReaderMobileTray: () => readerMobileTray,
  setReaderMobileTray: (val) => { readerMobileTray = val; },
  getBundledMushafPages: () => bundledMushafPages,
  isDesktopDrawerMode,
  closeAyahEditor,
  closeTajweedExplain,
  syncMobileFloatingHud,
  syncWakeLock,
  showToast,
  haptic,
  fetchQuranPage,
  applyAudioTurnedPage: (p, ayahs) => {
    readerPage = p;
    readerAyahs = ayahs;
    readerSelectedKey = null;
    readerActiveTjRule = null;
    readerTajweedMap = null;
    const ayahBox = document.getElementById('ayahEditorContainer');
    const tjBox = document.getElementById('tajweedExplainContainer');
    if (ayahBox) ayahBox.innerHTML = '';
    if (tjBox) tjBox.innerHTML = '';
    syncReaderHeader();
    syncTajweedUI();
    renderReaderMutBar();
    renderReaderSheet();
    if (readerTajweedMode) loadTajweedForCurrentPage(true);
  }
});

initRadarModule({
  getReaderPage: () => readerPage,
  getReaderAyahs: () => readerAyahs,
  getReaderMaskMode: () => readerMaskMode,
  getReaderSelectedKey: () => readerSelectedKey,
  getReaderToolsOpen: () => readerToolsOpen,
  getMushafDrawerOpen: () => mushafDrawerOpen,
  setReaderReturnOrigin: (val) => { readerReturnOrigin = val; },
  loadBundledMushaf,
  openPageReader,
  renderReaderSheet,
  renderReaderMutBar,
  renderGlobalStats,
  syncMobileFloatingHud,
  syncReaderReturnBar,
  closeAyahEditor,
  closeMushafDrawer,
  closeReaderToolsSheet,
  getActiveTabName,
  isDesktopDrawerMode,
  showToast,
  toastWithUndo,
  haptic
});

initQuizModule({
  fetchQuranPage,
  loadBundledMushaf,
  openPageReader,
  switchTab,
  renderAll,
  renderGlobalStats,
  syncHintVisibility,
  syncWakeLock,
  buildRatingButtonsHtml,
  splitFirstTwoWords,
  showToast,
  toastWithUndo,
  haptic
});

initWirdModule({
  getReaderPage: () => readerPage,
  getReaderMobileTray: () => readerMobileTray,
  setReaderMobileTray: (val) => { readerMobileTray = val; },
  openPageReader,
  navigateReaderPage,
  openQuickFill,
  switchTab,
  renderGlobalStats,
  syncMobileFloatingHud,
  buildRatingButtonsHtml,
  isDesktopDrawerMode,
  showToast,
  toastWithUndo,
  haptic
});

initStoragePersistenceGuard();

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


// Explicit window bridge for HTML & dynamic template inline handlers (to be retired in Wave 3)
if (typeof window !== 'undefined') {
  Object.assign(window, {
    addLibraryCategory,
    addLibraryItem,
    addManualMutashabih,
    adjustReaderFont,
    advanceAyahQuizReveal,
    applyBacklogSpread,
    applyMultiQuickFill,
    applyPresetRange,
    cancelKhatmahEdit,
    cancelListenerMode,
    cancelOfflineAudioDownload,
    changeReciter,
    clearAllOfflineSurahAudio,
    clearDrawerSearch,
    clearMutLinkTwin,
    clearQuickFillSelection,
    clearQuranCache,
    clearReviewDeferrals,
    closeAyahEditor,
    closeDailyQuoteModal,
    closeFullMapModal,
    closeGuideModal,
    closeInstallHelp,
    closeListenerSummary,
    closeMobileReaderTray,
    closeMushafDrawer,
    closeQuickFill,
    closeRadarDiffModal,
    closeReaderSheets,
    closeReaderToolsSheet,
    closeShareCardModal,
    closeTafsirModal,
    closeTajweedExplain,
    closeUnitModal,
    commitPreviewMutashabihat,
    continueLastRead,
    copyAnalysisReport,
    copyAppLink,
    copyReaderAyah,
    cycleAudioSpeed,
    cycleDailyQuote,
    cycleRadarScope,
    deleteMut,
    deleteOfflineSurahAudio,
    dismissHint,
    dismissOnboardingBanner,
    downloadCurrentSurahAudio,
    downloadShareCard,
    editKhatmahPlan,
    endKhatmahPlan,
    endWirdSession,
    enterDemoMode,
    exitDemoMode,
    expandAudioFromMini,
    exportBackup,
    finishListenerSession,
    finishMultiPageListenerSession,
    flagBridgeOpeningAyah,
    gradeCleanupAyah,
    gradeEndingsQuiz,
    gradeMutQuiz,
    gradeQuiz,
    graduateCleanupAyah,
    handlePageTileClick,
    handleReaderAyahClick,
    importBackup,
    jumpFromRadarDiff,
    jumpToPage,
    jumpToReadingRibbon,
    jumpToSearchAyah,
    jumpToWirdIndex,
    loadAyahQuizQuestion,
    loadBridgeQuestion,
    loadMoreDrawerAyahSearch,
    loadMoreRadarTab,
    loadMoreReviewQueue,
    loadMutComparePage,
    loadPageTurnQuestion,
    loadPassageQuizQuestion,
    markBookmarkFixed,
    markSinglePageReviewed,
    markUnitAllMastered,
    markUnitReviewedToday,
    navigateListenerPage,
    navigateWirdOrMushaf,
    onAudioAyahRepeatChange,
    onAudioRangeChange,
    onAudioRangeRepeatChange,
    onMobileLocationPillClick,
    onMutLinkSearchInput,
    onQuizScopeChange,
    onRadarTabSearchInput,
    onSearchInput,
    onboardingQuickPick,
    onboardingStartReview,
    openBookmarksView,
    openDailyQuoteModal,
    openDrawerAndFocusSearch,
    openFeedbackLink,
    openFullMapModal,
    openGuideModal,
    openListenerSummary,
    openMushafDrawer,
    openPageReader,
    openQuickFill,
    openRadarDiffModal,
    openShareCardModal,
    openUnitModal,
    pickBookmarkReason,
    pickMutLinkManual,
    pickMutLinkTwin,
    pickTajweedSubtype,
    playSingleAyah,
    quickLinkMutashabih,
    quickReviewGrade,
    rehideReaderAyah,
    removeBookmark,
    removeCurrentAyahBookmark,
    renderMyMutashabihat,
    renderQuickFillSurahs,
    renderReaderMutBar,
    resetAllData,
    resetMushafAutoFit,
    resetQuiz,
    returnFromMushafReader,
    returnToCurrentWirdPage,
    revealBridgeFull,
    revealBridgeStep,
    revealCleanupAyah,
    revealEndingsAnswer,
    revealFullPassage,
    revealMutQuizAnswer,
    revealNextPassageAyah,
    reviewMutPair,
    runNativeInstall,
    runSmartExtract,
    runToastUndo,
    saveCurrentAyahBookmark,
    saveKhatmahPlan,
    savePageNote,
    saveRadarPairToMyMut,
    selectAllQuickFill,
    selectBrush,
    selectDrawerUnit,
    selectRadarModalTwin,
    selectReaderAyah,
    setBmFilter,
    setDrawerAyahSearchScope,
    setFilter,
    setKhatmahQuickDays,
    setKhatmahScope,
    setListenerPageRating,
    setMapFilter,
    setMushafMode,
    setMutSub,
    setQuickFillTab,
    setQuizIncludeRadar,
    setQuizMode,
    setQuizShowSurah,
    setRadarScope,
    setRadarTabType,
    setReaderPageStatus,
    setSinglePageStatus,
    setTajweedFilter,
    setUnitTool,
    shareAchievementCard,
    showQuizHint,
    showTafsir,
    skipQuizQuestion,
    startErrorCleaningSession,
    startListenerMode,
    startQuiz,
    startWirdSession,
    stepAudioAyah,
    stopAudioPlayback,
    switchQuizToPagesMode,
    switchTab,
    syncKhatmahToDailyTarget,
    toggleAllPreview,
    toggleAudioBar,
    toggleAudioPlay,
    toggleDailyQuoteSetting,
    toggleFocusMode,
    toggleListenerSaveFlag,
    toggleMobileReaderTray,
    toggleMushafDrawer,
    toggleMutLinkManual,
    toggleQuickFillId,
    toggleRadarLayer,
    toggleReaderMask,
    toggleReaderMutPanel,
    toggleReaderPaper,
    toggleReaderToolsSheet,
    toggleReadingRibbon,
    toggleTajweedMode,
    toggleTheme,
    triggerPwaInstall,
    updateKhatmahPreview,
    updatePreviewMutItem,
    updateQuickFillSummary,
    updateSettings
  });
}
