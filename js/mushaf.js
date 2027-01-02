// ========================
// TAB 1 («المصحف»): READER, ZERO-SCROLL AUTO-FIT, FLOATING HUD, DRAWER, AYAH EDITOR & LISTENER MODE
// Imports strictly lower layers (state, ui, search, audio, radar, wird, tajweed) — zero cycles.
// ========================

import {
  state,
  isDemoMode,
  QURAN_CACHE_KEY,
  QCF_FONT_CACHE,
  dirtyTabs,
  _touchCacheLRU,
  savePageToCache,
  isPageNumber,
  escapeHtml,
  escapeAttr,
  adaptUthmanicHafsGlyphsHtml,
  formatRubElHizbHtml,
  formatUthmaniHtml,
  normalizeAr,
  todayStr,
  stripLeadingBasmala,
  getSurahsTable,
  getJuzsTable,
  getBookmarkReasons,
  getTajweedSubtypes,
  getSurahsForPage,
  getSurahName,
  pageLabel,
  toArabicIndic,
  statusArabic,
  getPage,
  getUnitStats,
  setPageData,
  applyPageStatusToggle,
  snapshotPage,
  restorePageSnapshot,
  saveState,
  flushPendingNavSave,
  getBookmarksArray,
  getBookmarksCountMap,
  countBookmarksInRange,
  getSmartPageForUnit,
  getLastReadPage,
  resolveInitialMushafPage,
  saveLastReadPage
} from './state.js';

import {
  haptic,
  showToast,
  toastWithUndo,
  syncWakeLock,
  syncHintVisibility,
  formatMasteredInterval,
  buildRatingButtonsHtml,
  splitFirstTwoWords,
  getJuzForPage,
  getActiveTabName,
  refreshViewportMetricsCache,
  getCachedViewportSize,
  isDesktopDrawerMode,
  switchTab,
  renderGlobalStats,
  getActiveTopDialog,
  syncLayerInertState
} from './ui.js';

import {
  normalizeQuranSearch,
  parseSurahAyahRef,
  updateQuickJumpBar,
  renderDrawerAyahSearch,
  searchOfflineAyahs,
  findOfflineAyahByKey
} from './search.js';

import {
  audioState,
  getActiveReciter,
  buildReciterOptionsHtml,
  changeReciter,
  playSingleAyah,
  syncAudioRangeSelectors,
  syncAudioBarUI,
  stopAudioPlayback,
  updatePlayingAyahHighlight
} from './audio.js';

import {
  radarGraphData,
  syncRadarUI,
  resolveEffectiveRadarScope,
  hasAyahRadarLinks,
  getAyahRadarLinks,
  openRadarDiffModal,
  populateAyahEditorRadarSlot,
  formatMutAyahLabel,
  upsertAyahMutashabihPair
} from './radar.js';

import {
  wirdSession,
  readingSession,
  kahfSession,
  findNextUncompletedWirdIndex,
  syncWirdSessionBar,
  syncReadingWirdSessionBar,
  syncKahfSessionBar,
  onReadingSessionPageVisited,
  onKahfSessionPageVisited,
  endReadingWirdSession,
  endKahfSession
} from './wird.js';

import {
  extractAyahOpening
} from './quiz.js';

import {
  readerTajweedMode,
  readerTajweedMap,
  readerTajweedLoading,
  readerActiveTjRule,
  setReaderTajweedMap,
  setReaderActiveTjRule,
  normalizeTajweedClass,
  doesRuleMatchFilter,
  repairTajweedCombiningMarksHtml,
  getCachedTajweedMapSync,
  fetchTajweedPage,
  syncTajweedUI,
  loadTajweedForCurrentPage,
  closeTajweedExplain,
  renderTajweedExplain
} from './tajweed.js';

export const BUNDLED_MUSHAF_URL = './data/mushaf-uthmani-604.json';
export const BUNDLED_MUSHAF_LINES_URL = './data/mushaf-lines-604.json';
export const BUNDLED_QCF_V2_URL = './data/mushaf-qcf-v2-604.json';
export const QCF_V2_FONT_CDN = 'https://verses.quran.foundation/fonts/quran/hafs/v2/woff2';
export const QCF_V2_TTF_CDN = 'https://verses.quran.foundation/fonts/quran/hafs/v2/ttf';
export const QCF_ACTIVE_FONTFACE_CAP = 28;
const loadedQcfFontFaces = new Map();
export let bundledMushafPages = null;
export let bundledMushafPromise = null;
export let bundledMushafLines = null;
export let bundledMushafLinesPromise = null;
export let qcfV2Pages = null;
export let qcfV2Promise = null;
export const loadedQcfPageFonts = new Set();
let _qcfAyahToPageMap = null;
let _qcfAyahMapSource = null;
let _uthmaniAyahToPageMap = null;
let _uthmaniAyahMapSource = null;
const loadingQcfPageFonts = new Map();
export const hydratedPageCache = new Map();

export let mushafMode = 'surahs';
export let _drawerRowsMeta = [];
export let currentFilter = 'all';
export let currentBmFilter = 'all';

export let readerPage = null;
export let readerAyahs = [];
export let readerSelectedKey = null;
export let readerSelectedReason = 'forget';
export let readerSelectedTajweedType = '';
export let readerMaskMode = false;
export let readerRevealStage = Object.create(null);
export let readerMutExpanded = false;
export let readerMutSheetOpen = false;
export let readerMutSheetOpener = null;
export let readerMobileTray = null;
export let readerToolsOpen = false;
export let readerToolsOpener = null;
export let lastAutoFittedFontRem = 1.38;
export let tafsirReqId = 0;
export let listenerSession = {
  active: false,
  page: null,
  visitedPages: [],
  pageMarks: Object.create(null),
  pageRatings: Object.create(null),
  saveToCleanup: true
};
export let readerReturnOrigin = null;
export let mushafFocusMode = false;
export let mushafDrawerOpen = false;
export let desktopSidebarCollapsed = false;
export let mushafDrawerOpener = null;

export function setReaderMobileTray(val) { readerMobileTray = val; }
export function clearMobileReaderTray() {
  if (readerMobileTray) {
    readerMobileTray = null;
    audioState.barOpen = false;
  }
}
export function setReaderReturnOrigin(val) { readerReturnOrigin = val; }
export function setMushafFocusMode(val) { mushafFocusMode = Boolean(val); }

// === 3-SLOT RTL CAROUSEL CORE: ZERO DUPLICATE IDs, SHARED renderSignature & MODE EPOCH ===
export const CAROUSEL_SPINE_PX = 12;
let _modeEpoch = 0;
let _neighborWarmGen = 0;
let _carouselAnimating = false;
let _carouselDragging = false;
let _lastSwipeDirection = 1;
let _carouselSettleTimer = null;
let _postSettleGen = 0;
let _postSettleRaf1 = 0;
let _postSettleRaf2 = 0;
let _postSettleTimer = null;
let _postSettleIdleId = null;
let _pendingTurnSideEffects = null;
const _pendingIdleCbs = [];

const _carouselPerf = {
  lastSettleMs: 0,
  settleSamples: [],
  promotedCurrWithoutRefit: 0,
  promotedCurrWithRefit: 0,
  fitCallsBySlot: { prev: 0, curr: 0, next: 0 }
};
if (typeof window !== 'undefined') window.__atqinCarouselPerf = _carouselPerf;

function queueIdleDeferredWork(fn) {
  if (typeof fn !== 'function') return;
  if (_pendingIdleCbs.length > 8) _pendingIdleCbs.shift();
  _pendingIdleCbs.push(fn);
}

function flushIdleDeferredWork() {
  if (_carouselDragging || _carouselAnimating || !_pendingIdleCbs.length) return;
  const list = _pendingIdleCbs.splice(0, _pendingIdleCbs.length);
  for (let i = 0; i < list.length; i++) {
    try { list[i](); } catch { }
  }
}

function cancelPostSettleDeferredWork() {
  _postSettleGen++;
  if (_postSettleRaf1 && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(_postSettleRaf1); _postSettleRaf1 = 0; }
  if (_postSettleRaf2 && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(_postSettleRaf2); _postSettleRaf2 = 0; }
  if (_postSettleTimer) { clearTimeout(_postSettleTimer); _postSettleTimer = null; }
  if (_postSettleIdleId != null) {
    try {
      if (typeof cancelIdleCallback === 'function') cancelIdleCallback(_postSettleIdleId);
      else clearTimeout(_postSettleIdleId);
    } catch { }
    _postSettleIdleId = null;
  }
}

function flushPendingTurnSideEffects() {
  const fn = _pendingTurnSideEffects;
  if (!fn) return;
  _pendingTurnSideEffects = null;
  try { fn(); } catch { }
}

function scheduleAfterPaintIdle(gen, isValid, workFn, delayMs = 70) {
  const runIfIdle = () => {
    _postSettleTimer = null;
    _postSettleIdleId = null;
    if (gen !== _postSettleGen || !isValid()) return;
    if (_carouselDragging || _carouselAnimating) {
      queueIdleDeferredWork(() => {
        if (gen === _postSettleGen && isValid()) workFn();
      });
      return;
    }
    workFn();
  };
  const scheduleYield = () => {
    _postSettleRaf2 = 0;
    if (gen !== _postSettleGen || !isValid()) return;
    _postSettleTimer = setTimeout(() => {
      _postSettleTimer = null;
      if (gen !== _postSettleGen || !isValid()) return;
      if (typeof requestIdleCallback === 'function') {
        _postSettleIdleId = requestIdleCallback(runIfIdle, { timeout: 140 });
      } else {
        runIfIdle();
      }
    }, delayMs);
  };
  if (typeof requestAnimationFrame === 'function') {
    _postSettleRaf1 = requestAnimationFrame(() => {
      _postSettleRaf1 = 0;
      if (gen !== _postSettleGen || !isValid()) return;
      _postSettleRaf2 = requestAnimationFrame(scheduleYield);
    });
  } else {
    scheduleYield();
  }
}

export function bumpMushafModeEpoch() {
  _modeEpoch++;
  return _modeEpoch;
}

export function getMushafModeEpoch() {
  return _modeEpoch;
}

export function clampCarouselDelta(pageNum, delta) {
  const p = Number(pageNum);
  const d = Number(delta);
  if (!isPageNumber(p) || !Number.isInteger(d) || d === 0) return 0;
  const target = p + d;
  if (target < 1 || target > 604) return 0;
  return d;
}

export function getMushafSlotEl(slotName = 'curr') {
  if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return null;
  const el = document.querySelector(`#mushafCarouselTrack > .mushaf-slot[data-slot="${slotName}"]`);
  if (!el || typeof el === 'function' || el.dataset?.slot !== slotName) return null;
  return el;
}

export function getMushafSheetEl(slotOrName = 'curr') {
  if (slotOrName && typeof slotOrName === 'object') {
    if (slotOrName.classList?.contains?.('mushaf-sheet')) return slotOrName;
    const inner = slotOrName.querySelector?.('.mushaf-slot-sheet');
    if (inner && typeof inner !== 'function') return inner;
  }
  const slotName = typeof slotOrName === 'string' ? slotOrName : 'curr';
  const slot = getMushafSlotEl(slotName);
  if (slot) {
    const inner = slot.querySelector('.mushaf-slot-sheet');
    if (inner && typeof inner !== 'function') return inner;
  }
  if (slotName === 'curr' && typeof document !== 'undefined') {
    return document.getElementById('mushafSheet') || null;
  }
  return null;
}

export function getAllMushafSheetEls() {
  if (typeof document === 'undefined') return [];
  const raw = document.querySelectorAll('#mushafCarouselTrack > .mushaf-slot .mushaf-slot-sheet');
  const list = Array.from(raw || []).filter(el => el && typeof el !== 'function');
  if (list.length) return list;
  const legacy = document.getElementById('mushafSheet');
  return (legacy && typeof legacy !== 'function') ? [legacy] : [];
}

function getSlotMutCount(pageNum) {
  const p = Number(pageNum);
  if (!isPageNumber(p)) return 0;
  let c = 0;
  const list = state.mutashabihat || [];
  for (let i = 0; i < list.length; i++) {
    if (list[i].p1 === p || list[i].p2 === p) c++;
  }
  return c;
}

export function computeSlotRenderSignature(pageNum, opts = {}) {
  const p = Number(pageNum);
  if (!isPageNumber(p)) return 'empty';
  const isListener = Boolean(listenerSession && listenerSession.active);
  const tjEnabled = Boolean(!isListener && readerTajweedMode && !readerMaskMode);
  const tjFilter = tjEnabled ? String(state.settings.tajweedFilter || 'all') : '';
  const tjMap = tjEnabled ? (opts.tajweedMap !== undefined ? opts.tajweedMap : (p === readerPage ? readerTajweedMap : getCachedTajweedMapSync(p))) : null;
  const tjReady = Boolean(tjEnabled && tjMap);
  const renderer = (!tjEnabled && qcfV2Pages?.[String(p)] && isQcfPageFontLoaded(p)) ? 'qcf' : 'hafs15';
  const maskOn = Boolean(readerMaskMode);
  const focus = mushafFocusMode ? '1' : '0';
  const theme = `${state.settings.theme || 'light'}:${state.settings.readerPaper || 'auto'}`;
  const { vw, vh } = getCachedViewportSize();
  const vpBucket = `${vw}x${vh}`;
  const pageState = state.pages?.[p];
  const pageStatus = pageState?.status || 'none';
  const pageNoteLen = pageState?.note ? String(pageState.note.length) : '0';
  const ribbonHere = state.readingRibbon && Number(state.readingRibbon.page) === p ? state.readingRibbon.ayahKey : '';
  let bmCount = 0;
  const bms = state.ayahBookmarks || {};
  for (const k in bms) {
    if (Number(bms[k]?.page) === p) bmCount++;
  }
  const mutCount = getSlotMutCount(p);
  const radarOn = Boolean(state.settings.radarLayerEnabled && !readerMaskMode && !isListener && radarGraphData);
  const radarScope = radarOn ? resolveEffectiveRadarScope(state.settings, state.pages) : '';
  const lstMarks = isListener ? Object.entries(listenerSession.pageMarks?.[p] || {}).map(([k, v]) => `${k}:${v?.mark || ''}`).sort().join(',') : '';
  return [
    `p=${p}`,
    `r=${renderer}`,
    `tj=${tjEnabled ? 1 : 0}:${tjReady ? 1 : 0}:${tjFilter}`,
    `lst=${isListener ? 1 : 0}:${lstMarks}`,
    `msk=${maskOn ? 1 : 0}`,
    `foc=${focus}`,
    `th=${theme}`,
    `vp=${vpBucket}`,
    `st=${pageStatus}:${pageNoteLen}:${bmCount}:${mutCount}:${ribbonHere}`,
    `rd=${radarOn ? radarScope : ''}`,
    `ep=${_modeEpoch}`
  ].join('|');
}

function populateSlotChrome(slotEl, pageNum) {
  if (!slotEl) return;
  const p = Number(pageNum);
  const sheet = slotEl.querySelector('.mushaf-slot-sheet');
  if (!isPageNumber(p)) {
    slotEl.dataset.page = '';
    slotEl.dataset.renderSig = 'empty';
    if (sheet) {
      sheet.innerHTML = '';
      sheet.dataset.page = '';
    }
    return;
  }
  slotEl.dataset.page = String(p);
  if (sheet) sheet.dataset.page = String(p);
  const surahs = getSurahsForPage(p);
  const sName = surahs.length ? surahs[0].name : '';
  const cachedAyahs = p === readerPage ? readerAyahs : getSyncQuranPage(p);
  const juzNum = (cachedAyahs && cachedAyahs[0]?.juz) || getJuzForPage(p);
  const surahEl = slotEl.querySelector('.mushaf-slot-surah');
  const juzEl = slotEl.querySelector('.mushaf-slot-juz');
  const badgeEl = slotEl.querySelector('.mushaf-slot-page-badge');
  const mutPill = slotEl.querySelector('.mushaf-slot-mut-pill');
  if (surahEl) surahEl.textContent = surahs.length ? `سورة ${sName}` : `صفحة ${toArabicIndic(p)}`;
  if (juzEl) juzEl.textContent = `الجزء ${toArabicIndic(juzNum)}`;
  if (badgeEl) badgeEl.textContent = toArabicIndic(p);
  if (mutPill) {
    const count = getSlotMutCount(p);
    mutPill.hidden = count === 0;
    if (count > 0) {
      mutPill.textContent = `⇄ ${count} متشابه`;
      mutPill.setAttribute('aria-label', `متشابهات هذه الصفحة (${count})`);
      mutPill.setAttribute('aria-expanded', (slotEl.dataset.slot === 'curr' && readerMutSheetOpen) ? 'true' : 'false');
    } else {
      mutPill.textContent = '';
      mutPill.setAttribute('aria-expanded', 'false');
    }
  }
}

function renderSlotShell(slotEl, pageNum) {
  if (!slotEl) return;
  populateSlotChrome(slotEl, pageNum);
  const sheet = slotEl.querySelector('.mushaf-slot-sheet');
  if (!sheet || !isPageNumber(Number(pageNum))) return;
  sheet.classList.remove('is-qcf', 'is-15line', 'has-opening-page', 'is-fitting');
  sheet.innerHTML = `<div class="mushaf-slot-shell" aria-hidden="true">${'<div class="mushaf-slot-shell-line"></div>'.repeat(15)}</div>`;
  slotEl.dataset.renderSig = '';
}

function clearOffscreenSlotHighlights() {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('#mushafCarouselTrack > .mushaf-slot:not([data-slot="curr"]) .ayah-span').forEach((el) => {
    el.classList.remove('playing-ayah', 'active-ayah', 'ayah-jump-highlight');
    el.style.removeProperty('--jump-hl-delay');
  });
}

function resetCarouselTrackPosition() {
  const track = document.getElementById('mushafCarouselTrack');
  if (!track) return;
  track.classList.remove('is-animating');
  track.style.transition = 'none';
  track.style.transform = 'translate3d(0px, 0, 0)';
}

function prefersReducedMotionNow() {
  return Boolean(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

export function invalidateMushafNeighbors(reRenderNow = false) {
  bumpMushafModeEpoch();
  _neighborWarmGen++;
  const prevSlot = getMushafSlotEl('prev');
  const nextSlot = getMushafSlotEl('next');
  if (prevSlot) {
    prevSlot.dataset.renderSig = '';
    if (readerPage && readerPage > 1) renderSlotShell(prevSlot, readerPage - 1);
    else populateSlotChrome(prevSlot, null);
  }
  if (nextSlot) {
    nextSlot.dataset.renderSig = '';
    if (readerPage && readerPage < 604) renderSlotShell(nextSlot, readerPage + 1);
    else populateSlotChrome(nextSlot, null);
  }
  if (reRenderNow && readerPage && readerAyahs.length) {
    renderReaderSheet({ skipNeighborWarm: true, forceFit: true });
    scheduleWarmNeighborSlots(readerPage);
  }
}

export function onTajweedModeOrFilterChanged(filterOnly = false) {
  if (!readerPage) return;
  bumpMushafModeEpoch();
  if (filterOnly) {
    ['prev', 'curr', 'next'].forEach((name) => {
      const slot = getMushafSlotEl(name);
      const p = Number(slot?.dataset?.page);
      if (slot && isPageNumber(p) && slot.querySelector('.mushaf-slot-sheet')?.dataset?.hasTajweed === '1') {
        slot.dataset.renderSig = computeSlotRenderSignature(p);
      }
    });
    scheduleWarmNeighborSlots(readerPage);
    return;
  }
  invalidateMushafNeighbors(false);
  scheduleWarmNeighborSlots(readerPage);
}

export function onThemeChangedForMushaf() {
  syncReaderPaperUI();
  if (readerPage && readerAyahs.length) {
    invalidateMushafNeighbors(true);
  }
}

export function applyAudioTurnedPage(p, ayahs) {
  const targetP = Number(p);
  if (!isPageNumber(targetP)) return;
  const delta = readerPage ? (targetP - readerPage) : 0;
  const track = document.getElementById('mushafCarouselTrack');
  if (track && Math.abs(delta) === 1 && !_carouselAnimating) {
    commitCarouselTurn(delta, { fromAudio: true, preloadedAyahs: ayahs });
    return;
  }
  readerPage = targetP;
  readerAyahs = ayahs;
  readerSelectedKey = null;
  setReaderActiveTjRule(null);
  setReaderTajweedMap(readerTajweedMode ? getCachedTajweedMapSync(targetP) : null);
  hideAyahEditorBox(true);
  const tjBox = document.getElementById('tajweedExplainContainer');
  if (tjBox) tjBox.innerHTML = '';
  syncReaderHeader();
  syncTajweedUI();
  renderReaderMutBar();
  renderReaderSheet();
  updatePlayingAyahHighlight();
  if (readerTajweedMode && !readerTajweedMap) loadTajweedForCurrentPage(true);
}

let mushafDeps = {
  getActiveUnit: () => null,
  renderUnitModal: () => { },
  closeUnitModal: () => { },
  closeFullMapModal: () => { },
  updateStorageUsageUI: () => { },
  promoteAyahToLivingFromMushaf: () => { }
};

export function initMushafModule(deps = {}) {
  mushafDeps = { ...mushafDeps, ...deps };
  bindMushafTouchGestures();
  bindDrawerAndViewportListeners();
}

export function continueLastRead() {
  const p = resolveInitialMushafPage(state, getLastReadPage());
  openPageReader(p);
}

export const TAB_RETURN_LABELS = {
  review: 'العودة إلى ورد اليوم',
  quiz: 'العودة إلى اختبرني',
  mutashabihat: 'العودة إلى المتشابهات',
  backup: 'العودة إلى المزيد'
};

export function buildReaderReturnOrigin(fromTab) {
  if (!fromTab || fromTab === 'mushaf') return null;
  const label = TAB_RETURN_LABELS[fromTab];
  return label ? { tab: fromTab, label } : null;
}

export function syncReaderReturnBar() {
  const bar = document.getElementById('readerReturnBar');
  const chip = document.getElementById('readerReturnChip');
  if (!bar || !chip) return;
  const prevDisplay = bar.style.display;
  if (readerReturnOrigin && getActiveTabName() === 'mushaf' && !(wirdSession && wirdSession.active) && !(readingSession && readingSession.active) && !(kahfSession && kahfSession.active)) {
    chip.textContent = `← ${readerReturnOrigin.label}`;
    bar.style.display = 'flex';
  } else {
    bar.style.display = 'none';
  }
  if (prevDisplay !== bar.style.display && readerPage) {
    fitMushafToViewport(true);
  }
}

export function returnFromMushafReader() {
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


export function syncMushafDrawerA11y() {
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

export function scrollCurrentRowIntoView() {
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

export const HUD_TAP_HINT_KEY = 'atqin_hud_tap_hint_seen';
let _readerSuppressClickUntil = 0;

export function isMushafDrawerVisible() {
  return isDesktopDrawerMode() ? !desktopSidebarCollapsed : mushafDrawerOpen;
}

export function updateDrawerCurrentRowHighlight(pageNum) {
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

export function openMushafDrawer(focusTargetId = 'mushafDrawerCloseBtn') {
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

export function openDrawerAndFocusSearch() {
  openMushafDrawer('searchInput');
}

export function closeMushafDrawer() {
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
  if (prev && typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      if (!mushafDrawerOpen && prev.isConnected && !prev.closest?.('[inert]')) {
        prev.focus?.({ preventScroll: true });
      }
    });
  } else if (prev && !prev.closest?.('[inert]')) {
    prev.focus?.({ preventScroll: true });
  }
}

export function toggleMushafDrawer(force) {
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

export function selectDrawerUnit(pageNum) {
  if (!isDesktopDrawerMode() && mushafDrawerOpen) closeMushafDrawer();
  openPageReader(pageNum);
}

export function toggleFocusMode(force, fromCanvasTap = false) {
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
      } catch { }
    }
  }
  syncMobileFloatingHud();
  if (typeof syncLayerInertState === 'function') syncLayerInertState();
  refreshViewportMetricsCache();
  // Recalculate layout & fit curr first, then prev/next so all 3 slots stay aligned in Focus Mode
  invalidateMushafNeighbors(true);
}

export function handleMobileMushafCanvasTap() {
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




export function syncReaderPaperUI() {
  const isDark = (state.settings.theme || 'light') === 'dark';
  const useCream = isDark && state.settings.readerPaper === 'cream';
  const sheets = getAllMushafSheetEls();
  const btn = document.getElementById('btnPaperToggle');
  sheets.forEach((sh) => sh.classList.toggle('paper-cream', useCream));
  document.body?.classList?.toggle('mushaf-paper-cream', useCream);
  if (btn) {
    btn.style.display = isDark ? 'inline-flex' : 'none';
    btn.textContent = useCream ? 'ورق داكن' : 'ورق مصحف';
  }
  syncReaderToolsSheetUI();
}

export function toggleReaderPaper() {
  state.settings.readerPaper = state.settings.readerPaper === 'cream' ? 'auto' : 'cream';
  saveState();
  syncReaderPaperUI();
  if (readerPage && readerAyahs.length) invalidateMushafNeighbors(true);
  haptic(8);
}


export function setMushafMode(mode) {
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

export function setFilter(f) {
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

export function setBmFilter(f) {
  currentBmFilter = f;
  document.querySelectorAll('#bmFilterPills .pill').forEach(p => p.classList.toggle('active', p.dataset.bf === f));
  const sum = document.getElementById('mushafFilterSummary');
  if (sum && mushafMode === 'bookmarks') {
    const activePill = document.querySelector(`#bmFilterPills .pill[data-bf="${f}"]`);
    sum.textContent = f === 'all' ? 'تصفية العلامات' : `التصفية: ${activePill ? activePill.textContent : ''}`;
  }
  renderBookmarksList();
}


export function renderDrawerRibbon() {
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

export function setReadingRibbon(ayahObj) {
  if (!ayahObj || !ayahObj.key || !isPageNumber(Number(ayahObj.page))) return;
  state.readingRibbon = {
    page: Number(ayahObj.page),
    ayahKey: String(ayahObj.key),
    surah: Number(ayahObj.surah),
    ayah: Number(ayahObj.ayah),
    updatedAt: todayStr()
  };
}

function findReaderAyahObj(key) {
  return readerAyahs.find(a => a.key === key) || findOfflineAyahByKey(key);
}

export function toggleReadingRibbon(key) {
  const ayahObj = findReaderAyahObj(key);
  if (!ayahObj) return;
  const before = JSON.stringify(state);
  const isSame = state.readingRibbon && state.readingRibbon.ayahKey === key;
  if (isSame) {
    state.readingRibbon = null;
    saveState();
    bumpMushafModeEpoch();
    renderReaderSheet();
    renderDrawerRibbon();
    renderAyahEditor(ayahObj, state.ayahBookmarks[key]);
    toastWithUndo('تمت إزالة فاصل «وصلتُ هنا»', before);
  } else {
    setReadingRibbon({ ...ayahObj, page: readerPage });
    saveState();
    bumpMushafModeEpoch();
    renderReaderSheet();
    renderDrawerRibbon();
    renderAyahEditor(ayahObj, state.ayahBookmarks[key]);
    haptic(10);
    toastWithUndo(`تم وضع فاصل «وصلتُ هنا» عند ${ayahObj.surahName} (${ayahObj.ayah})`, before);
  }
}

export async function jumpToReadingRibbon() {
  const r = state?.readingRibbon;
  if (!r || !isPageNumber(Number(r.page))) return;
  if (!isDesktopDrawerMode() && mushafDrawerOpen) closeMushafDrawer();
  await openPageReader(r.page, r.ayahKey || null, 0);
}

export function buildDrawerRowInnerHtml(item, type, bmMap) {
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

export function updateDrawerRowsInPlaceForPage(pageNum) {
  if (dirtyTabs.drawerDataDirty || !_drawerRowsMeta.length) return false;
  if (mushafMode === 'bookmarks' || currentFilter !== 'all') return false;
  const searchEl = document.getElementById('searchInput');
  if (searchEl && searchEl.value.trim()) return false;
  const list = mushafMode === 'surahs' ? getSurahsTable() : getJuzsTable();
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

export function renderMushaf() {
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
  const list = mushafMode === 'surahs' ? getSurahsTable() : getJuzsTable();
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

export function renderBookmarksList() {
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
    const r = getBookmarkReasons()[b.reason] || getBookmarkReasons().general;
    const tjLbl = (b.reason === 'tajweed' && b.tajweedType && getTajweedSubtypes()[b.tajweedType])
      ? ` · ${getTajweedSubtypes()[b.tajweedType]}` : '';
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
        ${b.text ? `<div class="ayah-quote">${formatUthmaniHtml(b.text)} <span class="ayah-end">﴿${toArabicIndic(b.ayah)}﴾</span></div>` : ''}
        ${b.note ? `<div style="font-size:0.84rem;color:var(--muted);">ملاحظة: ${escapeHtml(b.note)}</div>` : ''}
        <div class="actions-row">
          <button type="button" class="btn btn-primary btn-sm" onclick="openPageReader(${b.page}, '${escapeAttr(b.key)}')">فتح الصفحة</button>
          <button type="button" class="btn btn-soft btn-sm" onclick="markBookmarkFixed('${escapeAttr(b.key)}')">أتقنتها</button>
        </div>
      </div>
    `;
  }).join('');
}

export function removeBookmark(key) {
  const before = JSON.stringify(state);
  delete state.ayahBookmarks[key];
  saveState();
  renderGlobalStats();
  renderMushaf();
  if (mushafDeps.getActiveUnit()) mushafDeps.renderUnitModal();
  if (readerPage) renderReaderSheet();
  toastWithUndo('تمت إزالة علامة الآية', before);
}

export function markBookmarkFixed(key) {
  const before = JSON.stringify(state);
  const b = state.ayahBookmarks[key];
  if (b && getPage(b.page).status !== 'none') setPageData(b.page, { lastReviewed: todayStr() }, true);
  delete state.ayahBookmarks[key];
  saveState();
  renderGlobalStats();
  renderMushaf();
  toastWithUndo('ما شاء الله! أُزيلت العلامة وسُجّلت المراجعة', before);
}


export function mapBundledPageAyahs(pageNum, tuples) {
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

export async function loadBundledMushafLines() {
  if (bundledMushafLines) return bundledMushafLines;
  if (bundledMushafLinesPromise) return bundledMushafLinesPromise;
  bundledMushafLinesPromise = (async () => {
    try {
      const res = await fetch(BUNDLED_MUSHAF_LINES_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const pages = json?.pages;
      if (!pages || typeof pages !== 'object' || Object.keys(pages).length < 604) {
        throw new Error('Invalid bundled mushaf lines data');
      }
      bundledMushafLines = pages;
      return bundledMushafLines;
    } catch {
      bundledMushafLinesPromise = null;
      return null;
    }
  })();
  return bundledMushafLinesPromise;
}

export async function loadBundledQcf() {
  if (qcfV2Pages) return qcfV2Pages;
  if (qcfV2Promise) return qcfV2Promise;
  qcfV2Promise = (async () => {
    try {
      const res = await fetch(BUNDLED_QCF_V2_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const pages = json?.pages;
      if (!pages || typeof pages !== 'object' || Object.keys(pages).length < 604) {
        throw new Error('Invalid QCF V2 layout data');
      }
      qcfV2Pages = pages;
      _qcfAyahToPageMap = buildQcfAyahToPageMap(pages);
      _qcfAyahMapSource = pages;
      return qcfV2Pages;
    } catch {
      qcfV2Promise = null;
      return null;
    }
  })();
  return qcfV2Promise;
}

export function buildQcfAyahToPageMap(pages) {
  const map = new Map();
  if (!pages || typeof pages !== 'object') return map;
  for (let p = 1; p <= 604; p++) {
    const lines = pages[String(p)];
    if (!Array.isArray(lines)) continue;
    for (let li = 0; li < lines.length; li++) {
      const ln = lines[li];
      if (!Array.isArray(ln) || (ln[0] !== 'a' && ln[0] !== 'c') || !Array.isArray(ln[1])) continue;
      for (let si = 0; si < ln[1].length; si++) {
        const k = ln[1][si]?.[0];
        if (typeof k === 'string' && !map.has(k)) map.set(k, p);
      }
    }
  }
  return map;
}

function getQcfAyahToPageMap(pages = qcfV2Pages) {
  if (!pages || typeof pages !== 'object') return null;
  if (pages === _qcfAyahMapSource && _qcfAyahToPageMap) return _qcfAyahToPageMap;
  const built = buildQcfAyahToPageMap(pages);
  if (pages === qcfV2Pages) {
    _qcfAyahToPageMap = built;
    _qcfAyahMapSource = pages;
  }
  return built;
}

function getUthmaniAyahToPageMap(pages = bundledMushafPages) {
  if (!pages || typeof pages !== 'object') return null;
  if (pages === _uthmaniAyahMapSource && _uthmaniAyahToPageMap) return _uthmaniAyahToPageMap;
  const built = new Map();
  for (let p = 1; p <= 604; p++) {
    const tuples = pages[String(p)];
    if (!Array.isArray(tuples)) continue;
    for (let i = 0; i < tuples.length; i++) {
      const t = tuples[i];
      if (Array.isArray(t) && t.length >= 2) {
        const k = `${t[0]}:${t[1]}`;
        if (!built.has(k)) built.set(k, p);
      }
    }
  }
  if (pages === bundledMushafPages) {
    _uthmaniAyahToPageMap = built;
    _uthmaniAyahMapSource = pages;
  }
  return built;
}

/**
 * Resolves the exact Mushaf page containing `ayahKey` ("surah:ayah") for the active layout:
 * - QCF V2 (1441H) page map when QCF layout is active (resolving all 56 1-page boundary shifts like 5:90 -> p.122, 94:5 -> p.597).
 * - Uthmani page map when in Tajweed or Uthmani fallback mode.
 */
export function resolveAyahPage(ayahKey, fallbackPage = null, opts = {}) {
  const key = String(ayahKey || '').trim();
  const fb = isPageNumber(Number(fallbackPage)) ? Number(fallbackPage) : null;
  if (!/^\d{1,3}:\d{1,3}$/.test(key)) return fb;

  const mode = opts.mode || (readerTajweedMode ? 'uthmani' : 'qcf');
  const qcfMap = getQcfAyahToPageMap(opts.qcfPages || qcfV2Pages);
  const uthMap = getUthmaniAyahToPageMap(opts.uthmaniPages || bundledMushafPages);

  if (mode === 'qcf') {
    if (qcfMap && qcfMap.has(key)) return qcfMap.get(key);
    if (uthMap && uthMap.has(key)) return uthMap.get(key);
    return fb;
  }
  if (uthMap && uthMap.has(key)) return uthMap.get(key);
  if (qcfMap && qcfMap.has(key)) return qcfMap.get(key);
  return fb;
}

export async function jumpToAyah(ayahKey, fallbackPage = null, opts = {}) {
  const key = String(ayahKey || '').trim();
  if (!readerTajweedMode && !qcfV2Pages && typeof fetch === 'function') {
    await loadBundledQcf().catch(() => null);
  }
  const targetPage = resolveAyahPage(key, fallbackPage, opts) || 1;
  return openPageReader(targetPage, key || null, 0, opts);
}

function hasQcfFamilyInDocumentFonts(family) {
  if (typeof document === 'undefined' || !document.fonts || !family) return false;
  try {
    if (typeof document.fonts[Symbol.iterator] === 'function') {
      for (const f of document.fonts) {
        const fam = String(f?.family || '').replace(/^['"]|['"]$/g, '');
        if (fam === family && f.status === 'loaded') return true;
      }
    }
  } catch { }
  return false;
}

export function isQcfPageFontLoaded(pageNum) {
  const p = Number(pageNum);
  return isPageNumber(p) && loadedQcfPageFonts.has(p);
}

function registerQcfFontFace(pageNum, face) {
  const family = `QCF_V2_P${pageNum}`;
  if (!loadedQcfFontFaces.has(pageNum) && !hasQcfFamilyInDocumentFonts(family)) {
    document.fonts.add(face);
  }
  loadedQcfPageFonts.add(pageNum);
  loadedQcfFontFaces.delete(pageNum);
  loadedQcfFontFaces.set(pageNum, face);

  // Evict oldest distant page FontFace from document.fonts to prevent iOS WebKit memory pressure
  // (the raw font file stays permanently cached on disk in atqin-qcf-v2-fonts-v1)
  if (loadedQcfFontFaces.size > QCF_ACTIVE_FONTFACE_CAP) {
    for (const [oldPage, oldFace] of loadedQcfFontFaces.entries()) {
      if (loadedQcfFontFaces.size <= QCF_ACTIVE_FONTFACE_CAP) break;
      if (readerPage && Math.abs(oldPage - readerPage) <= 2) continue;
      try { document.fonts.delete(oldFace); } catch {}
      loadedQcfFontFaces.delete(oldPage);
      loadedQcfPageFonts.delete(oldPage);
    }
  }
}

export function getQcfV2FontUrl(pageNum, format = 'woff2') {
  const p = Number(pageNum);
  if (!isPageNumber(p)) return '';
  return format === 'ttf' ? `${QCF_V2_TTF_CDN}/p${p}.ttf` : `${QCF_V2_FONT_CDN}/p${p}.woff2`;
}

export function extractQcfPageFromUrl(url) {
  const m = /\/fonts\/quran\/hafs\/v2\/(?:woff2\/p(\d+)\.woff2|ttf\/p(\d+)\.ttf)(?:$|[?#])/i.exec(String(url || ''));
  if (!m) return null;
  const p = Number(m[1] || m[2]);
  return isPageNumber(p) ? p : null;
}

export function isValidQcfFontResponse(res) {
  if (!res || !res.ok || res.status !== 200 || res.type === 'opaque') return false;
  const ct = String(res.headers?.get?.('content-type') || '').toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/json') || ct.includes('text/plain')) return false;
  return true;
}

function isLikelyHtmlBuffer(buf) {
  if (!buf || buf.byteLength < 16) return true;
  const bytes = new Uint8Array(buf, 0, Math.min(32, buf.byteLength));
  let head = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b >= 32 && b < 127) head += String.fromCharCode(b);
  }
  const trimmed = head.trim().toLowerCase();
  return trimmed.startsWith('<!doc') || trimmed.startsWith('<html') || trimmed.startsWith('<head') || trimmed.startsWith('<?xml');
}

export function computeQcfPrefetchWindow(pageNum, direction = 1) {
  const p = Number(pageNum);
  if (!isPageNumber(p)) return [];
  // Keep p±1 warm plus prioritize extra pages ahead in the active swipe direction (clamped to 1..604)
  const priorityOffsets = Number(direction) < 0 ? [-1, -2, 1, -3, 2] : [1, 2, -1, 3, -2];
  const out = [];
  const seen = new Set([p]);
  for (let i = 0; i < priorityOffsets.length; i++) {
    const cand = p + priorityOffsets[i];
    if (cand >= 1 && cand <= 604 && !seen.has(cand)) {
      seen.add(cand);
      out.push(cand);
    }
  }
  return out;
}

export async function hasCachedQcfPageFont(pageNum) {
  const p = Number(pageNum);
  if (!isPageNumber(p) || typeof caches === 'undefined') return false;
  try {
    if (typeof caches.has === 'function' && !(await caches.has(QCF_FONT_CACHE))) return false;
    const cache = await caches.open(QCF_FONT_CACHE);
    const woff2 = await cache.match(getQcfV2FontUrl(p, 'woff2'), { ignoreSearch: true });
    if (isValidQcfFontResponse(woff2)) return true;
    const ttf = await cache.match(getQcfV2FontUrl(p, 'ttf'), { ignoreSearch: true });
    return isValidQcfFontResponse(ttf);
  } catch {
    return false;
  }
}

export async function getCachedQcfPageSet() {
  const set = new Set();
  if (typeof caches === 'undefined') return set;
  try {
    if (typeof caches.has === 'function' && !(await caches.has(QCF_FONT_CACHE))) return set;
    const cache = await caches.open(QCF_FONT_CACHE);
    const keys = await cache.keys();
    for (let i = 0; i < keys.length; i++) {
      const p = extractQcfPageFromUrl(keys[i]?.url);
      if (p) set.add(p);
    }
  } catch { }
  return set;
}

async function fetchAndCacheQcfFontUrl(url, { signal, retries = 2, cache = null, format = 'woff2' } = {}) {
  if (typeof fetch !== 'function' || !url) return null;
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) {
      const abortErr = new Error('Aborted');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    try {
      const opts = { mode: 'cors', credentials: 'omit' };
      if (signal) opts.signal = signal;
      const res = await fetch(url, opts);
      if (!isValidQcfFontResponse(res)) {
        lastErr = new Error(`HTTP ${res?.status || 0}`);
        if (res && res.status >= 400 && res.status < 500 && res.status !== 429) return null;
        throw lastErr;
      }
      const buf = await res.arrayBuffer();
      if (!buf || buf.byteLength < 64 || isLikelyHtmlBuffer(buf)) return null;
      const ct = res.headers?.get?.('content-type') || (format === 'ttf' ? 'font/ttf' : 'font/woff2');
      if (cache && typeof Response === 'function') {
        const toStore = new Response(buf.slice(0), {
          status: 200,
          headers: {
            'Content-Type': ct,
            'Content-Length': String(buf.byteLength)
          }
        });
        await cache.put(url, toStore);
      }
      return { buf, bytes: buf.byteLength, url };
    } catch (err) {
      if (err && (err.name === 'AbortError' || err.name === 'QuotaExceededError')) throw err;
      lastErr = err;
      if (attempt < retries) {
        const delay = attempt === 0 ? 300 : 750;
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }
  return null;
}

async function fetchAndCacheQcfPageFont(pageNum, { signal, retries = 2, cache = null } = {}) {
  const p = Number(pageNum);
  if (!isPageNumber(p)) return null;
  const woff2Url = getQcfV2FontUrl(p, 'woff2');
  const gotWoff2 = await fetchAndCacheQcfFontUrl(woff2Url, { signal, retries, cache, format: 'woff2' });
  if (gotWoff2) return gotWoff2;
  const ttfUrl = getQcfV2FontUrl(p, 'ttf');
  return fetchAndCacheQcfFontUrl(ttfUrl, { signal, retries: Math.min(1, retries), cache, format: 'ttf' });
}

let _qcfPrefetchGen = 0;
let _qcfPrefetchTargetPage = null;
let _qcfPrefetchTimer = null;
let _qcfPrefetchIdleId = null;
let _qcfPrefetchAbort = null;

export function cancelQcfSmartPrefetch() {
  _qcfPrefetchGen++;
  _qcfPrefetchTargetPage = null;
  if (_qcfPrefetchTimer) {
    clearTimeout(_qcfPrefetchTimer);
    _qcfPrefetchTimer = null;
  }
  if (_qcfPrefetchIdleId != null) {
    try {
      if (typeof cancelIdleCallback === 'function') cancelIdleCallback(_qcfPrefetchIdleId);
      else clearTimeout(_qcfPrefetchIdleId);
    } catch { }
    _qcfPrefetchIdleId = null;
  }
  if (_qcfPrefetchAbort) {
    try { _qcfPrefetchAbort.abort(); } catch { }
    _qcfPrefetchAbort = null;
  }
}

export function scheduleQcfSmartPrefetch(pageNum, direction = _lastSwipeDirection) {
  const p = Number(pageNum);
  // If already scheduled or running for this exact page, avoid needlessly cancelling & restarting it
  if (isPageNumber(p) && _qcfPrefetchTargetPage === p && (_qcfPrefetchTimer || _qcfPrefetchIdleId != null || _qcfPrefetchAbort)) {
    return;
  }
  cancelQcfSmartPrefetch();
  if (!isPageNumber(p) || readerTajweedMode) return;
  if (qcfBulkDownload && qcfBulkDownload.active) return;
  if (typeof navigator !== 'undefined') {
    if (navigator.onLine === false) return;
    if (navigator.connection && navigator.connection.saveData) return;
  }
  if (typeof fetch !== 'function' || typeof caches === 'undefined') return;

  _qcfPrefetchTargetPage = p;
  const gen = _qcfPrefetchGen;
  const candidates = computeQcfPrefetchWindow(p, direction);
  if (!candidates.length) {
    _qcfPrefetchTargetPage = null;
    return;
  }

  const runPrefetch = async () => {
    _qcfPrefetchIdleId = null;
    if (gen !== _qcfPrefetchGen || readerPage !== p || readerTajweedMode) return;
    if (qcfBulkDownload && qcfBulkDownload.active) return;
    if (typeof navigator !== 'undefined' && (navigator.onLine === false || navigator.connection?.saveData)) return;

    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    _qcfPrefetchAbort = controller;

    try {
      const cache = await caches.open(QCF_FONT_CACHE);
      if (gen !== _qcfPrefetchGen) return;
      const cachedSet = await getCachedQcfPageSet();
      if (gen !== _qcfPrefetchGen) return;

      const missing = candidates.filter((cp) => !cachedSet.has(cp) && !loadingQcfPageFonts.has(cp));
      if (!missing.length) return;

      let idx = 0;
      const MAX_CONCURRENCY = 2;
      const worker = async () => {
        while (gen === _qcfPrefetchGen && !controller?.signal?.aborted) {
          if (typeof navigator !== 'undefined' && (navigator.onLine === false || navigator.connection?.saveData)) return;
          if (qcfBulkDownload && qcfBulkDownload.active) return;
          const nextIdx = idx++;
          if (nextIdx >= missing.length) return;
          const targetP = missing[nextIdx];
          try {
            await fetchAndCacheQcfPageFont(targetP, {
              signal: controller?.signal,
              retries: 1,
              cache
            });
          } catch {
            // Silently ignore network/abort failures — zero error toasts or console noise
          }
        }
      };

      await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENCY, missing.length) }, () => worker()));
    } catch {
      // Silently ignore
    } finally {
      if (_qcfPrefetchAbort === controller) _qcfPrefetchAbort = null;
      if (_qcfPrefetchTargetPage === p) _qcfPrefetchTargetPage = null;
    }
  };

  // Debounce slightly after page turn + schedule during idle so active page paint & Auto-Fit are never blocked
  _qcfPrefetchTimer = setTimeout(() => {
    _qcfPrefetchTimer = null;
    if (gen !== _qcfPrefetchGen || readerPage !== p) return;
    if (typeof requestIdleCallback === 'function') {
      _qcfPrefetchIdleId = requestIdleCallback(() => { runPrefetch(); }, { timeout: 1200 });
    } else {
      _qcfPrefetchIdleId = setTimeout(() => { runPrefetch(); }, 60);
    }
  }, 240);
}

async function loadQcfFontFromBuffer(family, url) {
  let buf = null;
  // 1. Check persistent QCF_FONT_CACHE directly first (works 100% offline even before SW controls)
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(QCF_FONT_CACHE);
      const cached = await cache.match(url, { ignoreSearch: true });
      if (isValidQcfFontResponse(cached)) {
        const b = await cached.arrayBuffer();
        if (b && b.byteLength >= 64 && !isLikelyHtmlBuffer(b)) buf = b;
      }
    } catch { }
  }
  // 2. Network fallback with CORS + cache persistence on valid 200 font response
  if (!buf) {
    if (typeof fetch !== 'function') return null;
    const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!isValidQcfFontResponse(res)) return null;
    const b = await res.arrayBuffer();
    if (!b || b.byteLength < 64 || isLikelyHtmlBuffer(b)) return null;
    buf = b;
    if (typeof caches !== 'undefined' && typeof Response === 'function') {
      try {
        const cache = await caches.open(QCF_FONT_CACHE);
        const ct = res.headers?.get?.('content-type') || (url.endsWith('.ttf') ? 'font/ttf' : 'font/woff2');
        await cache.put(url, new Response(buf.slice(0), {
          status: 200,
          headers: { 'Content-Type': ct, 'Content-Length': String(buf.byteLength) }
        }));
      } catch { }
    }
  }
  const face = new FontFace(family, buf, { style: 'normal', weight: '400', display: 'swap' });
  await face.load();
  return face.status === 'loaded' ? face : null;
}

export async function ensureQcfPageFont(pageNum, prefetchNeighbors = true) {
  const p = Number(pageNum);
  if (!isPageNumber(p)) return false;

  const scheduleNeighbors = () => {
    if (!prefetchNeighbors) return;
    scheduleQcfSmartPrefetch(p);
  };

  if (loadedQcfPageFonts.has(p)) {
    // Touch LRU order
    const existing = loadedQcfFontFaces.get(p);
    if (existing) {
      loadedQcfFontFaces.delete(p);
      loadedQcfFontFaces.set(p, existing);
    }
    scheduleNeighbors();
    return true;
  }
  if (typeof FontFace !== 'function' || typeof document === 'undefined' || !document.fonts || typeof document.fonts.add !== 'function') {
    return false;
  }
  if (loadingQcfPageFonts.has(p)) {
    return loadingQcfPageFonts.get(p);
  }

  const family = `QCF_V2_P${p}`;
  if (hasQcfFamilyInDocumentFonts(family)) {
    loadedQcfPageFonts.add(p);
    scheduleNeighbors();
    return true;
  }
  const woff2Url = getQcfV2FontUrl(p, 'woff2');
  const ttfUrl = getQcfV2FontUrl(p, 'ttf');

  const prom = (async () => {
    try {
      // 1. Primary: fetch -> ArrayBuffer -> FontFace (bypasses iOS WebKit FontFace(url) + SW CORS quirks)
      let face = await loadQcfFontFromBuffer(family, woff2Url).catch(() => null);
      // 2. WebKit fallback: TrueType (.ttf) ArrayBuffer if any iOS WebKit version rejects a .woff2 decode
      if (!face) {
        face = await loadQcfFontFromBuffer(family, ttfUrl).catch(() => null);
      }
      // 3. Final fallback: URL descriptor with woff2 + truetype formats
      if (!face) {
        const urlFace = new FontFace(family, `url("${woff2Url}") format("woff2"), url("${ttfUrl}") format("truetype")`, {
          style: 'normal',
          weight: '400',
          display: 'swap'
        });
        await urlFace.load();
        if (urlFace.status === 'loaded') face = urlFace;
      }
      if (!face) return false;
      registerQcfFontFace(p, face);
      scheduleNeighbors();
      return true;
    } catch {
      return false;
    } finally {
      loadingQcfPageFonts.delete(p);
    }
  })();
  loadingQcfPageFonts.set(p, prom);
  return prom;
}

export async function loadBundledMushaf() {
  if (bundledMushafPages) {
    if (!bundledMushafLines && !bundledMushafLinesPromise) {
      loadBundledMushafLines().catch(() => null);
    }
    if (!qcfV2Pages && !qcfV2Promise) {
      loadBundledQcf().catch(() => null);
    }
    return bundledMushafPages;
  }
  if (bundledMushafPromise) return bundledMushafPromise;
  bundledMushafPromise = (async () => {
    try {
      const [res] = await Promise.all([
        fetch(BUNDLED_MUSHAF_URL),
        loadBundledMushafLines().catch(() => null),
        loadBundledQcf().catch(() => null)
      ]);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const pages = json?.pages;
      if (!pages || typeof pages !== 'object' || Object.keys(pages).length < 604) {
        throw new Error('Invalid bundled mushaf data');
      }
      bundledMushafPages = pages;
      mushafDeps.updateStorageUsageUI();
      return bundledMushafPages;
    } catch {
      bundledMushafPromise = null;
      return null;
    }
  })();
  return bundledMushafPromise;
}

export function getSyncQuranPage(pageNum) {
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

export async function fetchQuranPage(pageNum) {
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
  } catch { }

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

export const MUSHAF_FIT_BOUNDS = { minRem: 0.95, maxRem: 2.15, precision: 0.02 };
export const MUSHAF_FIT_CACHE_MAX = 120;
export const mushafFitCache = new Map();

export function computeAutoFitLineHeight(fontRem) {
  const f = Math.max(MUSHAF_FIT_BOUNDS.minRem, Math.min(MUSHAF_FIT_BOUNDS.maxRem, Number(fontRem) || 1.35));
  const t = (f - MUSHAF_FIT_BOUNDS.minRem) / (MUSHAF_FIT_BOUNDS.maxRem - MUSHAF_FIT_BOUNDS.minRem);
  return Math.round((1.78 + t * 0.56) * 100) / 100;
}

export function makeMushafFitCacheKey(page, vw, vh, extraFlags = '') {
  return `${Number(page) || 0}:${Math.round(Number(vw) || 0)}x${Math.round(Number(vh) || 0)}:${String(extraFlags || '')}`;
}

export function binarySearchFitSize(minRem, maxRem, precision, fitsFn) {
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

export function isMobileAutoFitActive() {
  return !isDesktopDrawerMode() &&
    getActiveTabName() === 'mushaf' &&
    state.settings.readerAutoFit !== false;
}

function measureQcfContentWidth(sheet) {
  if (!sheet || !sheet.classList?.contains('is-qcf')) return 0;
  const ayahLines = sheet.querySelectorAll('.mushaf-line.is-ayah-line');
  let maxW = 0;
  for (let i = 0; i < ayahLines.length; i++) {
    const spans = ayahLines[i].querySelectorAll('.ayah-span');
    if (!spans.length) continue;
    let minL = Infinity;
    let maxR = -Infinity;
    for (let j = 0; j < spans.length; j++) {
      const r = spans[j].getBoundingClientRect();
      if (r.width > 0) {
        if (r.left < minL) minL = r.left;
        if (r.right > maxR) maxR = r.right;
      }
    }
    if (maxR > minL) {
      const cw = maxR - minL;
      if (cw > maxW) maxW = cw;
    }
  }
  return Math.round(maxW);
}

export function applyReaderFontSize(targetSlotEl = null) {
  const sheets = targetSlotEl ? [getMushafSheetEl(targetSlotEl)].filter(Boolean) : getAllMushafSheetEls();
  if (!sheets.length) return;
  if (isMobileAutoFitActive()) {
    document.body?.classList?.remove('mushaf-manual-zoom');
    if (targetSlotEl) fitMushafToViewport(false, targetSlotEl);
    else fitMushafToViewport();
    return;
  }
  const sz = Math.max(1.2, Math.min(2.25, Number(state.settings.readerFontSize) || 1.56));
  if (!isDesktopDrawerMode() && getActiveTabName() === 'mushaf') {
    document.body?.classList?.add('mushaf-manual-zoom');
  } else {
    document.body?.classList?.remove('mushaf-manual-zoom');
  }
  sheets.forEach((sheet) => {
    sheet.style.setProperty('--reader-font', sz.toFixed(2) + 'rem');
    sheet.style.removeProperty('--reader-lh');
    sheet.style.removeProperty('--qcf-page-h');
    if (sheet.classList.contains('is-qcf')) {
      const cw = measureQcfContentWidth(sheet);
      if (cw > 60) sheet.style.setProperty('--qcf-content-w', cw + 'px');
      else sheet.style.removeProperty('--qcf-content-w');
    } else {
      sheet.style.removeProperty('--qcf-content-w');
    }
  });
}

export function estimateMushafFitRem(ayahs, availW, availH) {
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

export function seededBinarySearchFitSize(minRem, maxRem, precision, seedRem, fitsFn) {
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

function applyLineCondensations(ayahLines, adjustments, baseRem, baseLh) {
  if (!ayahLines || !ayahLines.length) return;
  for (let i = 0; i < ayahLines.length; i++) {
    const el = ayahLines[i];
    el.style.wordSpacing = '';
    el.style.fontSize = '';
    el.style.lineHeight = '';
  }
  if (!Array.isArray(adjustments) || !adjustments.length) return;
  const fixedLineHeight = `${(baseRem * baseLh).toFixed(3)}rem`;
  for (let k = 0; k < adjustments.length; k++) {
    const adj = adjustments[k];
    const el = ayahLines[adj.idx];
    if (!el) continue;
    if (adj.ws) el.style.wordSpacing = adj.ws;
    if (adj.scale && adj.scale < 1) {
      el.style.fontSize = `${(baseRem * adj.scale).toFixed(3)}rem`;
      el.style.lineHeight = fixedLineHeight;
    }
  }
}

export function fitMushafToViewport(forceRecalc = false, targetSlotEl = null, targetPageNum = null) {
  const slotEl = targetSlotEl || getMushafSlotEl('curr');
  const sheet = getMushafSheetEl(slotEl || 'curr');
  const body = document.getElementById('readerBody');
  const isCurrSlot = !slotEl || slotEl.dataset?.slot === 'curr';
  const fitPage = Number(targetPageNum || slotEl?.dataset?.page || readerPage);
  const fitAyahs = fitPage === readerPage ? readerAyahs : (getSyncQuranPage(fitPage) || readerAyahs);
  if (!sheet || !body || !fitPage || !fitAyahs.length) return null;

  const slotKey = slotEl?.dataset?.slot || 'curr';
  if (_carouselPerf.fitCallsBySlot[slotKey] !== undefined) _carouselPerf.fitCallsBySlot[slotKey]++;

  if (!isMobileAutoFitActive()) {
    applyReaderFontSize(slotEl);
    return null;
  }

  if (typeof window !== 'undefined' && window.innerWidth && window.innerHeight) {
    const cur = getCachedViewportSize();
    if (Math.abs(cur.vw - Math.round(window.innerWidth)) > 1 || Math.abs(cur.vh - Math.round(window.innerHeight)) > 1) {
      refreshViewportMetricsCache();
    }
  }
  const { vw, vh } = getCachedViewportSize();
  if (vw <= 0 || vh <= 0) return null;

  const is15Line = sheet.classList.contains('is-15line');
  const isQcf = sheet.classList.contains('is-qcf');
  const tajweedBarOn = Boolean(readerTajweedMode && !readerMaskMode && !listenerSession.active);
  const tajweedHtmlOn = Boolean(tajweedBarOn && (isCurrSlot ? readerTajweedMap : sheet.dataset.hasTajweed === '1'));
  const radarOn = Boolean(state.settings.radarLayerEnabled && radarGraphData && !readerMaskMode && !listenerSession.active);
  const mutBarEl = document.getElementById('readerMutBar');
  const mutVisible = Boolean(mutBarEl && mutBarEl.childElementCount && mutBarEl.offsetHeight > 0);
  const flags = [
    isQcf ? 'qcf-v2-wf5' : (is15Line ? '15l-v9' : 'flow'),
    tajweedHtmlOn ? 'tj-on' : (tajweedBarOn ? 'tj-load' : ''),
    radarOn ? 'rd' : '',
    listenerSession.active ? 'lst' : '',
    readingSession.active ? 'rw' : '',
    kahfSession.active ? 'kf' : '',
    mutVisible ? (readerMutExpanded ? 'mutX' : 'mut') : '',
    isDemoMode ? 'demo' : '',
    mushafFocusMode ? 'hudHidden' : 'hudShown'
  ].filter(Boolean).join(',');
  const cacheKey = makeMushafFitCacheKey(fitPage, vw, vh, flags);

  document.body?.classList?.remove('mushaf-manual-zoom');

  const ayahLines = is15Line ? sheet.querySelectorAll('.mushaf-line.is-ayah-line') : null;

  // FAST PATH (ZERO layout reads / ZERO forced reflows on cache hit!)
  if (!forceRecalc && mushafFitCache.has(cacheKey)) {
    const cached = mushafFitCache.get(cacheKey);
    sheet.style.setProperty('--reader-font', cached.fontRem.toFixed(2) + 'rem');
    sheet.style.setProperty('--reader-lh', String(cached.lineHeight));
    if (isQcf) {
      if (cached.contentWidthPx > 60) sheet.style.setProperty('--qcf-content-w', cached.contentWidthPx + 'px');
      else sheet.style.removeProperty('--qcf-content-w');
      if (cached.pageHeightPx > 0) sheet.style.setProperty('--qcf-page-h', cached.pageHeightPx + 'px');
      else sheet.style.removeProperty('--qcf-page-h');
    } else {
      sheet.style.removeProperty('--qcf-content-w');
      sheet.style.removeProperty('--qcf-page-h');
      if (is15Line) applyLineCondensations(ayahLines, cached.lineAdjustments, cached.fontRem, cached.lineHeight);
    }
    if (isCurrSlot) lastAutoFittedFontRem = cached.fontRem;
    return cached;
  }

  if (body.clientHeight <= 0) return null;

  const viewportEl = document.getElementById('mushafCarouselViewport');
  const cs = typeof getComputedStyle === 'function' ? getComputedStyle(body) : null;
  const padTop = cs ? (parseFloat(cs.paddingTop) || 0) : 52;
  const padBottom = cs ? (parseFloat(cs.paddingBottom) || 0) : 116;
  let siblingsH = 0;
  for (let i = 0; i < body.children.length; i++) {
    const ch = body.children[i];
    if (ch === sheet || ch === viewportEl) continue;
    const chCs = typeof getComputedStyle === 'function' ? getComputedStyle(ch) : null;
    if (chCs && (chCs.display === 'none' || chCs.position === 'fixed' || chCs.position === 'absolute')) continue;
    const h = ch.offsetHeight;
    if (h > 0) {
      const mb = chCs ? (parseFloat(chCs.marginBottom) || 0) : 0;
      const mt = chCs ? (parseFloat(chCs.marginTop) || 0) : 0;
      siblingsH += h + mt + mb;
    }
  }

  const bodyRect = body.getBoundingClientRect();
  let safeTopLimit = bodyRect.top + padTop;
  let safeBottomLimit = bodyRect.bottom - padBottom;

  // Measure slot-scoped header & footer so prev, curr, and next share identical vertical bounds & never collide with page badge
  const slotHeadEl = slotEl?.querySelector?.('.mushaf-slot-head') || null;
  const slotFootEl = slotEl?.querySelector?.('.mushaf-slot-foot') || null;
  const slotHeadRect = slotHeadEl ? slotHeadEl.getBoundingClientRect() : null;
  const slotFootRect = slotFootEl ? slotFootEl.getBoundingClientRect() : null;

  if (slotHeadRect && slotHeadRect.height > 0 && slotHeadRect.bottom < bodyRect.bottom - 100) {
    safeTopLimit = Math.max(safeTopLimit, slotHeadRect.bottom + 2);
  }
  if (slotFootRect && slotFootRect.height > 0 && slotFootRect.top > 100) {
    safeBottomLimit = Math.min(safeBottomLimit, slotFootRect.top - 4);
  }

  if (listenerSession.active) {
    const helperEl = document.getElementById('listenerHelper');
    const helperRect = helperEl ? helperEl.getBoundingClientRect() : null;
    if (helperRect && helperRect.height > 0 && helperRect.bottom < bodyRect.bottom - 100) {
      safeTopLimit = Math.max(safeTopLimit, helperRect.bottom + 2);
    }
    const lstBotEl = document.getElementById('listenerBottomNav');
    const lstBotRect = lstBotEl ? lstBotEl.getBoundingClientRect() : null;
    if (lstBotRect && lstBotRect.height > 0 && lstBotRect.top > 100) {
      safeBottomLimit = Math.min(safeBottomLimit, lstBotRect.top - 4);
    }
  } else if (mushafFocusMode) {
    if (!slotFootRect || slotFootRect.height <= 0) {
      const runFootEl = document.getElementById('mushafRunPage');
      const runFootRect = runFootEl ? runFootEl.getBoundingClientRect() : null;
      if (runFootRect && runFootRect.height > 0 && runFootRect.top > 100) {
        safeBottomLimit = Math.min(safeBottomLimit, runFootRect.top - 6);
      }
    }
  } else {
    const rwBarEl = readingSession.active
      ? document.getElementById('readingWirdSessionBar')
      : (kahfSession.active ? document.getElementById('kahfSessionBar') : null);
    const rwBarRect = (rwBarEl && rwBarEl.style.display !== 'none') ? rwBarEl.getBoundingClientRect() : null;
    if (rwBarRect && rwBarRect.height > 0 && rwBarRect.top > 100) {
      safeBottomLimit = Math.min(safeBottomLimit, rwBarRect.top - 4);
    }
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

  const slotOwnHeadFootH = (slotHeadRect && slotHeadRect.height > 0 && slotFootRect && slotFootRect.height > 0);
  const availableH = (listenerSession.active || slotOwnHeadFootH)
    ? Math.max(160, Math.floor(safeBottomLimit - safeTopLimit))
    : Math.max(160, Math.floor((safeBottomLimit - safeTopLimit) - siblingsH));
  const rootFontPx = (typeof getComputedStyle === 'function' && document.documentElement)
    ? (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16)
    : 16;

  // Measure natural unstretched height during binary search (clear any prior page's QCF size vars first!)
  sheet.style.removeProperty('--qcf-page-h');
  sheet.style.removeProperty('--qcf-content-w');
  if (is15Line) sheet.classList.add('is-fitting');

  // Dedicated QCF V2 (1441H) Width-First + Flex-Slot Auto-Fit:
  // QCF V2 fonts bake ~2.09em invisible ascender/descender padding into their font bounding box
  // (especially under Android FreeType), which previously inflated sheet.scrollHeight / body.scrollHeight
  // and caused false vertical rejections (~0.28rem too small).
  // Instead, each of the 15 lines receives an explicit flex slot (flex: 1 1 0; min-height: 0; overflow: visible)
  // within availableH, font size is driven directly by horizontal width (~95-96% of viewport width),
  // and vertical scaling only caps fontPx when row slots genuinely get tighter than fontPx * 1.18.
  if (isQcf) {
    const isOpening = fitPage === 1 || fitPage === 2;
    const qcfLh = isOpening ? 1.36 : 1;
    const allQcfLines = sheet.querySelectorAll('.mushaf-page-qcf > .mushaf-line');
    const rowCount = Math.max(1, allQcfLines.length || (isOpening ? 8 : 15));
    const sheetCs = typeof getComputedStyle === 'function' ? getComputedStyle(sheet) : null;
    const sheetPadX = sheetCs ? ((parseFloat(sheetCs.paddingLeft) || 0) + (parseFloat(sheetCs.paddingRight) || 0)) : 0;
    const innerSheetW = Math.max(180, sheet.clientWidth - sheetPadX);
    const maxLineW = listenerSession.active
      ? Math.max(180, Math.min(innerSheetW - 2, Math.floor(vw * 0.95)))
      : Math.max(180, Math.floor(vw * 0.95));
    const minRowToFontRatio = isOpening ? 1.50 : 0.96;
    const maxVertRem = Math.max(0.90, (availableH / rowCount) / (minRowToFontRatio * rootFontPx));
    const qcfMaxRem = Math.min(3.20, Math.round(maxVertRem * 100) / 100);

    const fitsAtQcfWidth = (rem) => {
      sheet.style.setProperty('--reader-font', rem.toFixed(2) + 'rem');
      sheet.style.setProperty('--reader-lh', String(qcfLh));
      if (ayahLines && ayahLines.length) {
        for (let i = 0; i < ayahLines.length; i++) {
          const spans = ayahLines[i].querySelectorAll('.ayah-span');
          if (!spans.length) continue;
          let minL = Infinity;
          let maxR = -Infinity;
          for (let j = 0; j < spans.length; j++) {
            const r = spans[j].getBoundingClientRect();
            if (r.width > 0) {
              if (r.left < minL) minL = r.left;
              if (r.right > maxR) maxR = r.right;
            }
          }
          if (maxR > minL && (maxR - minL) > maxLineW) return false;
        }
      }
      return true;
    };

    const seedQcf = isOpening
      ? Math.min(qcfMaxRem, maxLineW / (10.2 * rootFontPx))
      : Math.min(qcfMaxRem, maxLineW / (15.4 * rootFontPx));
    const bestRem = seededBinarySearchFitSize(0.90, qcfMaxRem, 0.02, seedQcf, fitsAtQcfWidth);
    sheet.style.setProperty('--reader-font', bestRem.toFixed(2) + 'rem');
    sheet.style.setProperty('--reader-lh', String(qcfLh));

    // Measure exact rendered width of QCF text block to align .surah-banner and set clean vertical page box
    const contentW = measureQcfContentWidth(sheet);
    let targetPageH = (!isOpening && contentW > 60)
      ? Math.min(availableH, Math.round(contentW * 2.08))
      : 0;

    sheet.classList.remove('is-fitting');
    if (contentW > 60) sheet.style.setProperty('--qcf-content-w', contentW + 'px');
    else sheet.style.removeProperty('--qcf-content-w');
    if (targetPageH > 0) {
      sheet.style.setProperty('--qcf-page-h', targetPageH + 'px');
      const qcfEl = sheet.querySelector('.mushaf-page-qcf');
      if (qcfEl) {
        const qcfRect = qcfEl.getBoundingClientRect();
        const overflowBottom = Math.ceil(qcfRect.bottom - safeBottomLimit);
        const overflowTop = Math.ceil(safeTopLimit - qcfRect.top);
        const excess = Math.max(0, overflowBottom) + Math.max(0, overflowTop);
        if (excess > 0) {
          targetPageH = Math.max(160, targetPageH - excess);
          sheet.style.setProperty('--qcf-page-h', targetPageH + 'px');
        }
      }
    } else {
      sheet.style.removeProperty('--qcf-page-h');
    }

    if (isCurrSlot) lastAutoFittedFontRem = bestRem;
    if (mushafFitCache.size >= MUSHAF_FIT_CACHE_MAX) {
      const firstKey = mushafFitCache.keys().next().value;
      mushafFitCache.delete(firstKey);
    }
    const result = {
      fontRem: bestRem,
      lineHeight: qcfLh,
      contentWidthPx: contentW,
      pageHeightPx: targetPageH,
      lineAdjustments: []
    };
    mushafFitCache.set(cacheKey, result);
    return result;
  }

  sheet.style.removeProperty('--qcf-content-w');
  sheet.style.removeProperty('--qcf-page-h');

  const fitMinRem = is15Line ? 0.62 : MUSHAF_FIT_BOUNDS.minRem;
  const CONDENSE_SCALES = [0.96, 0.92, 0.89, 0.86, 0.82];
  const maxScaledLines = ayahLines ? Math.max(2, Math.ceil(ayahLines.length * 0.55)) : 0;
  const allPage15Lines = is15Line ? sheet.querySelectorAll('.mushaf-page-15 > .mushaf-line') : null;

  let lastAcceptedAdjustments = [];

  const isLineWrappedOrOverflowing = (lnEl, maxSingleLineH) => {
    const r = lnEl.getBoundingClientRect();
    if (r.height > maxSingleLineH || lnEl.scrollWidth > lnEl.clientWidth + 0.5) return true;
    // Extra WebKit safety: Range line rects catch single-word wraps even when tight line-height keeps height close
    if (typeof document !== 'undefined' && typeof document.createRange === 'function') {
      try {
        const range = document.createRange();
        range.selectNodeContents(lnEl);
        const rects = range.getClientRects();
        if (rects.length > 1) {
          let firstTop = null;
          const threshold = Math.max(6, maxSingleLineH * 0.42);
          for (let k = 0; k < rects.length; k++) {
            const rr = rects[k];
            if (rr.width < 1 || rr.height < 1) continue;
            if (firstTop === null) firstTop = rr.top;
            else if (Math.abs(rr.top - firstTop) > threshold) return true;
          }
        }
      } catch {}
    }
    return false;
  };

  const compute15LineFitLh = (rem) => {
    const baseLh = computeAutoFitLineHeight(rem);
    if (!is15Line) return baseLh;
    const rowBudgetLh = Math.floor(((availableH / 15) / Math.max(8, rem * rootFontPx)) * 100) / 100;
    return Math.max(1.46, Math.min(baseLh, rowBudgetLh));
  };

  const fitsAt = (rem, customLh = null) => {
    const lh = customLh != null ? customLh : compute15LineFitLh(rem);
    sheet.style.setProperty('--reader-font', rem.toFixed(2) + 'rem');
    sheet.style.setProperty('--reader-lh', String(lh));
    if (is15Line) applyLineCondensations(ayahLines, null, rem, lh);

    // 1. Check horizontal single-line fit with per-line micro-condensation for outlier dense lines
    const adjustments = [];
    if (ayahLines && ayahLines.length) {
      const linePx = rem * rootFontPx * lh;
      const maxSingleLineH = linePx * 1.38;
      const fixedLhCss = `${(rem * lh).toFixed(3)}rem`;
      let scaledCount = 0;

      for (let i = 0; i < ayahLines.length; i++) {
        const lnEl = ayahLines[i];
        if (!isLineWrappedOrOverflowing(lnEl, maxSingleLineH)) continue;

        // Step A: gentle word-spacing condensation on this line only
        let lineFits = false;
        let chosenWs = '';
        for (const ws of ['-0.04em', '-0.08em']) {
          lnEl.style.wordSpacing = ws;
          if (!isLineWrappedOrOverflowing(lnEl, maxSingleLineH)) {
            chosenWs = ws;
            lineFits = true;
            break;
          }
        }
        if (lineFits) {
          adjustments.push({ idx: i, ws: chosenWs, scale: 1 });
          continue;
        }

        // Step B: gentle per-line font-size step-down (down to 0.82x) while preserving uniform line-height
        if (scaledCount >= maxScaledLines) return false;
        lnEl.style.wordSpacing = '-0.06em';
        lnEl.style.lineHeight = fixedLhCss;
        let chosenScale = 1;
        for (let si = 0; si < CONDENSE_SCALES.length; si++) {
          const sc = CONDENSE_SCALES[si];
          lnEl.style.fontSize = `${(rem * sc).toFixed(3)}rem`;
          if (!isLineWrappedOrOverflowing(lnEl, maxSingleLineH)) {
            chosenScale = sc;
            lineFits = true;
            break;
          }
        }
        if (!lineFits) return false;
        scaledCount++;
        adjustments.push({ idx: i, ws: '-0.06em', scale: chosenScale });
      }
    }
    // Check any non-ayah lines (Surah banner / Basmala) inside .mushaf-page-15 for 0px horizontal overflow
    if (allPage15Lines && allPage15Lines.length) {
      for (let i = 0; i < allPage15Lines.length; i++) {
        const lnEl = allPage15Lines[i];
        if (lnEl.classList && lnEl.classList.contains('is-ayah-line')) continue;
        if (lnEl.scrollWidth > lnEl.clientWidth + 0.5) return false;
      }
    }

    // 2. Check vertical fit inside safe viewport zone (0px vertical scroll, zero page-number collision)
    const sheetH = sheet.scrollHeight;
    if (sheetH > availableH || body.scrollHeight > body.clientHeight) return false;
    const lastEl = is15Line ? (sheet.querySelector('.mushaf-page-15 > .mushaf-line:last-child') || sheet.lastElementChild) : sheet.lastElementChild;
    if (lastEl && lastEl.getBoundingClientRect().bottom > safeBottomLimit) return false;

    lastAcceptedAdjustments = adjustments;
    return true;
  };

  const seedRem = estimateMushafFitRem(fitAyahs, vw, availableH);
  let bestRem = seededBinarySearchFitSize(
    fitMinRem,
    MUSHAF_FIT_BOUNDS.maxRem,
    is15Line ? 0.02 : 0.04,
    Math.max(fitMinRem, Math.min(MUSHAF_FIT_BOUNDS.maxRem, seedRem)),
    fitsAt
  );
  let bestLh = compute15LineFitLh(bestRem);
  // Finalize styles + exact adjustments for bestRem
  lastAcceptedAdjustments = [];
  const fittedAtBest = fitsAt(bestRem, bestLh);
  let finalAdjustments = lastAcceptedAdjustments;

  if (!fittedAtBest && bestRem <= fitMinRem) {
    for (const tightLh of [1.66, 1.56, 1.46]) {
      bestLh = tightLh;
      lastAcceptedAdjustments = [];
      if (fitsAt(bestRem, bestLh)) {
        finalAdjustments = lastAcceptedAdjustments;
        break;
      }
      finalAdjustments = lastAcceptedAdjustments;
    }
  }

  if (is15Line) {
    sheet.classList.remove('is-fitting');
    // Re-apply cleanly after restoring flex space-between vertical distribution
    sheet.style.setProperty('--reader-font', bestRem.toFixed(2) + 'rem');
    sheet.style.setProperty('--reader-lh', String(bestLh));
    applyLineCondensations(ayahLines, finalAdjustments, bestRem, bestLh);

    // Post-fit safety valve: ensure 0px horizontal overflow across ALL 15 lines AND Line 15 stays strictly above #mushafRunPage
    const hasAnyHorizontalOverflow = () => {
      const lines = allPage15Lines && allPage15Lines.length ? allPage15Lines : ayahLines;
      if (!lines || !lines.length) return false;
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].scrollWidth > lines[i].clientWidth + 0.5) return true;
      }
      return false;
    };
    const lastLn = sheet.querySelector('.mushaf-page-15 > .mushaf-line:last-child');
    if (hasAnyHorizontalOverflow() || (lastLn && lastLn.getBoundingClientRect().bottom > safeBottomLimit)) {
      let safeRem = bestRem;
      let safeLh = bestLh;
      for (let step = 0; step < 10 && hasAnyHorizontalOverflow() && safeRem > 0.54; step++) {
        safeRem = Math.max(0.54, Math.round((safeRem - 0.03) * 100) / 100);
        sheet.style.setProperty('--reader-font', safeRem.toFixed(2) + 'rem');
        sheet.style.setProperty('--reader-lh', String(safeLh));
        applyLineCondensations(ayahLines, finalAdjustments, safeRem, safeLh);
      }
      for (let step = 0; step < 6 && lastLn && lastLn.getBoundingClientRect().bottom > safeBottomLimit; step++) {
        if (safeLh > 1.38) safeLh = Math.max(1.34, Math.round((safeLh - 0.12) * 100) / 100);
        else safeRem = Math.max(0.56, Math.round((safeRem - 0.04) * 100) / 100);
        sheet.style.setProperty('--reader-font', safeRem.toFixed(2) + 'rem');
        sheet.style.setProperty('--reader-lh', String(safeLh));
        applyLineCondensations(ayahLines, finalAdjustments, safeRem, safeLh);
      }
      bestRem = safeRem;
      bestLh = safeLh;
    }
  }

  if (isCurrSlot) lastAutoFittedFontRem = bestRem;
  if (mushafFitCache.size >= MUSHAF_FIT_CACHE_MAX) {
    const firstKey = mushafFitCache.keys().next().value;
    mushafFitCache.delete(firstKey);
  }
  const result = { fontRem: bestRem, lineHeight: bestLh, lineAdjustments: finalAdjustments };
  mushafFitCache.set(cacheKey, result);
  return result;
}

export function resetMushafAutoFit() {
  state.settings.readerAutoFit = true;
  saveState();
  mushafFitCache.clear();
  document.body?.classList?.remove('mushaf-manual-zoom');
  invalidateMushafNeighbors(true);
  syncReaderToolsSheetUI();
  syncMobileFloatingHud();
  haptic(8);
  showToast('تمت ملاءمة الصفحة للشاشة ✓');
}

export function adjustReaderFont(delta) {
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

export function toggleMobileReaderTray(mode) {
  if (isDesktopDrawerMode()) return;
  const target = mode === 'audio' ? 'audio' : (wirdSession.active ? 'wird' : 'grade');
  if (readerMobileTray === target) {
    closeMobileReaderTray();
    return;
  }
  if (readerToolsOpen) closeReaderToolsSheet();
  if (readerMutSheetOpen) closeReaderMutSheet();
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

export function closeMobileReaderTray() {
  if (!readerMobileTray && !audioState.barOpen) return;
  readerMobileTray = null;
  if (!isDesktopDrawerMode()) audioState.barOpen = false;
  syncMobileFloatingHud();
  syncAudioBarUI();
}

export function onMobileLocationPillClick() {
  if (wirdSession.active) {
    toggleMobileReaderTray('wird');
  } else {
    openMushafDrawer();
  }
}

export function openReaderToolsSheet() {
  if (readerToolsOpen) return;
  if (readerMobileTray) closeMobileReaderTray();
  if (readerMutSheetOpen) closeReaderMutSheet();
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

export function closeReaderToolsSheet() {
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

export function toggleReaderToolsSheet(force) {
  const next = typeof force === 'boolean' ? force : !readerToolsOpen;
  if (next) openReaderToolsSheet();
  else closeReaderToolsSheet();
}

export function syncReaderToolsSheetUI() {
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

export function syncMobileFloatingHud() {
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
    const currSlot = getMushafSlotEl('curr');
    if (currSlot) populateSlotChrome(currSlot, readerPage);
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



function buildMutCompareItemsHtml(linked, idPrefix) {
  return linked.map(m => {
    const isFirst = m.p1 === readerPage;
    const other = isFirst ? m.p2 : m.p1;
    const otherKey = isFirst ? (m.ayah2Key || '') : (m.ayah1Key || '');
    const otherLbl = formatMutAyahLabel(other, otherKey);
    const targetId = `${idPrefix}-${m.id}`;
    return `
      <div class="reader-mut-item">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <b style="font-size:0.82rem;color:var(--primary);">مع ${escapeHtml(otherLbl)}</b>
          <div class="actions-row">
            <button type="button" class="btn btn-soft btn-sm" onclick="loadMutComparePage(${other}, '${escapeAttr(targetId)}', '${escapeAttr(otherKey)}')">عرض نص ${otherKey ? 'الآية' : `ص ${other}`}</button>
            <button type="button" class="btn btn-outline btn-sm" onclick="openPageReader(${other}${otherKey ? `, '${escapeAttr(otherKey)}'` : ''})">الانتقال ↗</button>
          </div>
        </div>
        ${m.note ? `<div style="font-size:0.78rem;color:var(--muted);margin-top:4px;">${escapeHtml(m.note)}</div>` : ''}
        <div id="${escapeAttr(targetId)}"></div>
      </div>
    `;
  }).join('');
}

export function renderReaderMutBar() {
  const bar = document.getElementById('readerMutBar');
  const currSlot = getMushafSlotEl('curr');
  const pill = currSlot?.querySelector('.mushaf-slot-mut-pill') || null;
  const toolsBtn = document.getElementById('toolsMutBtn');
  const sheetBody = document.getElementById('readerMutSheetBody');
  if (!readerPage) return;

  const linked = state.mutashabihat.filter(m => m.p1 === readerPage || m.p2 === readerPage);
  const count = linked.length;

  // 1. Mobile centered running-header gold pill & Tools sheet shortcut (zero vertical flow cost)
  if (pill) {
    pill.hidden = count === 0;
    if (count > 0) {
      pill.textContent = `⇄ ${count} متشابه`;
      pill.setAttribute('aria-label', `متشابهات هذه الصفحة (${count})`);
      pill.setAttribute('aria-expanded', readerMutSheetOpen ? 'true' : 'false');
    } else {
      pill.textContent = '';
      pill.setAttribute('aria-expanded', 'false');
    }
  }
  if (toolsBtn) {
    toolsBtn.hidden = count === 0;
    if (count > 0) toolsBtn.textContent = `⇄ متشابهات الصفحة (${count})`;
  }

  // 2. Mobile floating comparison sheet body
  if (sheetBody) {
    if (count === 0) {
      sheetBody.innerHTML = '';
      if (readerMutSheetOpen) closeReaderMutSheet();
    } else if (readerMutSheetOpen) {
      sheetBody.innerHTML = buildMutCompareItemsHtml(linked, 'cmp-sheet');
    }
  }

  // 3. Desktop inline #readerMutBar (hidden via CSS on mobile < 1024px)
  if (!bar) return;
  const prevHeight = bar.offsetHeight;
  if (!count) {
    bar.innerHTML = '';
    if (prevHeight > 0) fitMushafToViewport(true);
    return;
  }
  const itemsHtml = readerMutExpanded ? `
    <div class="reader-mut-panel">
      ${buildMutCompareItemsHtml(linked, 'cmp')}
    </div>
  ` : '';

  bar.innerHTML = `
    <div class="reader-mut-bar">
      <div class="reader-mut-head">
        <span>⇄ هذه الصفحة مرتبطة بـ ${count} متشابه في دليلك</span>
        <button type="button" class="btn btn-gold btn-sm" onclick="toggleReaderMutPanel()">${readerMutExpanded ? 'إخفاء المقارنة' : 'مقارنة فورية'}</button>
      </div>
      ${itemsHtml}
    </div>
  `;
  if (bar.offsetHeight !== prevHeight) fitMushafToViewport(true);
}

export function openReaderMutSheet() {
  if (!readerPage) return;
  const linked = state.mutashabihat.filter(m => m.p1 === readerPage || m.p2 === readerPage);
  if (!linked.length) return;
  if (readerMutSheetOpen) return;
  if (readerMobileTray) closeMobileReaderTray();
  if (readerToolsOpen) closeReaderToolsSheet();
  if (readerSelectedKey) closeAyahEditor();
  if (readerActiveTjRule) closeTajweedExplain();
  readerMutSheetOpener = document.activeElement;
  readerMutSheetOpen = true;
  readerMutExpanded = true;
  const sheet = document.getElementById('readerMutSheet');
  const titleEl = document.getElementById('readerMutSheetTitle');
  const bodyEl = document.getElementById('readerMutSheetBody');
  if (titleEl) titleEl.textContent = `متشابهات ص ${readerPage} (${linked.length})`;
  if (bodyEl) bodyEl.innerHTML = buildMutCompareItemsHtml(linked, 'cmp-sheet');
  if (sheet) {
    sheet.classList.add('sheet-open');
    sheet.removeAttribute('aria-hidden');
  }
  const pill = getMushafSlotEl('curr')?.querySelector('.mushaf-slot-mut-pill');
  if (pill) pill.setAttribute('aria-expanded', 'true');
  syncReaderSheetBackdrop();
  if (typeof syncLayerInertState === 'function') syncLayerInertState();
  document.getElementById('readerMutSheetCloseBtn')?.focus({ preventScroll: true });
}

export function closeReaderMutSheet() {
  if (!readerMutSheetOpen) return;
  readerMutSheetOpen = false;
  readerMutExpanded = false;
  const sheet = document.getElementById('readerMutSheet');
  if (sheet) {
    sheet.classList.remove('sheet-open');
    sheet.setAttribute('aria-hidden', 'true');
  }
  const pill = getMushafSlotEl('curr')?.querySelector('.mushaf-slot-mut-pill');
  if (pill) pill.setAttribute('aria-expanded', 'false');
  syncReaderSheetBackdrop();
  if (typeof syncLayerInertState === 'function') syncLayerInertState();
  const prev = readerMutSheetOpener;
  readerMutSheetOpener = null;
  if (prev && !prev.closest?.('[inert]')) prev.focus?.({ preventScroll: true });
}

export function toggleReaderMutPanel(ev) {
  ev?.stopPropagation?.();
  if (!isDesktopDrawerMode()) {
    if (readerMutSheetOpen) closeReaderMutSheet();
    else openReaderMutSheet();
    return;
  }
  readerMutExpanded = !readerMutExpanded;
  renderReaderMutBar();
  fitMushafToViewport(true);
}

export async function loadMutComparePage(pageNum, targetId, highlightKey = '') {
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
    const textHtml = finalAyahs.map(a => `${adaptUthmanicHafsGlyphsHtml(formatRubElHizbHtml(escapeHtml(a.text)))} <span class="ayah-end">﴿${toArabicIndic(a.ayah)}﴾</span>`).join(' ');
    host.innerHTML = `<div class="compare-sheet">${textHtml}</div>`;
    host.dataset.loaded = '1';
  } catch {
    host.innerHTML = `<div class="help-text" style="color:var(--weak);margin-top:6px;">تعذر جلب صفحة ${pageNum} (تحتاج اتصالاً بالإنترنت في المرة الأولى).</div>`;
  }
}

let _slideAnimParity = false;

const AYAH_JUMP_HIGHLIGHT_MS = 3000;
let _ayahJumpHighlightKey = null;
let _ayahJumpHighlightPage = null;
let _ayahJumpHighlightStartedAt = 0;
let _ayahJumpHighlightTimer = null;

export function clearAyahJumpHighlight() {
  if (_ayahJumpHighlightTimer) {
    clearTimeout(_ayahJumpHighlightTimer);
    _ayahJumpHighlightTimer = null;
  }
  _ayahJumpHighlightKey = null;
  _ayahJumpHighlightPage = null;
  _ayahJumpHighlightStartedAt = 0;
  if (typeof document !== 'undefined') {
    document.querySelectorAll('.mushaf-slot-sheet .ayah-span.ayah-jump-highlight, #mushafSheet .ayah-span.ayah-jump-highlight').forEach(el => {
      el.classList.remove('ayah-jump-highlight');
      el.style.removeProperty('--jump-hl-delay');
    });
  }
}

export function applyActiveAyahJumpHighlightToDom(scrollIfNeeded = false) {
  if (!_ayahJumpHighlightKey || _ayahJumpHighlightPage !== readerPage) return false;
  const elapsed = Date.now() - _ayahJumpHighlightStartedAt;
  if (elapsed >= AYAH_JUMP_HIGHLIGHT_MS) {
    clearAyahJumpHighlight();
    return false;
  }
  if (typeof document === 'undefined') return false;
  const currSheet = getMushafSheetEl('curr');
  if (!currSheet) return false;
  const escapedKey = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(_ayahJumpHighlightKey) : _ayahJumpHighlightKey;
  const els = currSheet.querySelectorAll(`.ayah-span[data-key="${escapedKey}"]`);
  if (!els.length) return false;
  const delayCss = elapsed > 40 ? `-${elapsed}ms` : '0ms';
  els.forEach(el => {
    el.style.setProperty('--jump-hl-delay', delayCss);
    el.classList.add('ayah-jump-highlight');
  });
  if (scrollIfNeeded) {
    const body = document.getElementById('readerBody');
    if (isDesktopDrawerMode() || (body && body.scrollHeight > body.clientHeight + 2)) {
      els[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }
  return true;
}

export function triggerAyahJumpHighlight(ayahKey, pageNum = readerPage) {
  clearAyahJumpHighlight();
  const key = String(ayahKey || '').trim();
  if (!key) return;
  _ayahJumpHighlightKey = key;
  _ayahJumpHighlightPage = Number(pageNum) || readerPage;
  _ayahJumpHighlightStartedAt = Date.now();
  const applied = applyActiveAyahJumpHighlightToDom(true);
  if (!applied && typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => applyActiveAyahJumpHighlightToDom(true));
  }
  _ayahJumpHighlightTimer = setTimeout(() => {
    clearAyahJumpHighlight();
  }, AYAH_JUMP_HIGHLIGHT_MS + 60);
}

export async function openPageReader(pageNum, highlightAyahKey = null, slideDir = 0, opts = {}) {
  flushPendingTurnSideEffects();
  cancelPostSettleDeferredWork();
  clearAyahJumpHighlight();
  if (audioState && audioState.playing) stopAudioPlayback();
  if (listenerSession && listenerSession.active) resetListenerSessionState();

  const prevTab = getActiveTabName();
  const prevReaderPage = readerPage;
  let resolvedPageNum = Math.max(1, Math.min(604, Number(pageNum) || 1));

  // Unify ayah-to-page navigation: when jumping to a specific ayah, always land on the exact page
  // containing that ayah in the active layout (QCF V2 1441H when active; Uthmani when in Tajweed/offline fallback).
  if (highlightAyahKey && /^\d{1,3}:\d{1,3}$/.test(String(highlightAyahKey).trim())) {
    const key = String(highlightAyahKey).trim();
    if (!readerTajweedMode && !qcfV2Pages && typeof fetch === 'function') {
      await loadBundledQcf().catch(() => null);
    }
    let activeMode = (!readerTajweedMode && qcfV2Pages) ? 'qcf' : 'uthmani';
    let candidate = resolveAyahPage(key, resolvedPageNum, { mode: activeMode });
    // If offline and the target QCF page font is not cached, fall back to the Uthmani page that will actually render
    if (activeMode === 'qcf' && candidate && typeof navigator !== 'undefined' && navigator.onLine === false && !isQcfPageFontLoaded(candidate)) {
      const hasCachedFont = await ensureQcfPageFont(candidate, true).catch(() => false);
      if (!hasCachedFont) {
        candidate = resolveAyahPage(key, resolvedPageNum, { mode: 'uthmani' });
      }
    }
    if (isPageNumber(candidate)) resolvedPageNum = candidate;
  }

  readerPage = resolvedPageNum;
  const currentReqPage = readerPage;

  // Guard active Reading/Kahf sessions against unrelated jumps (cross-tab, Search, Calls Radar, Tadabbur, Mutashabihat, Drawer)
  const isSequentialInTabTurn = Boolean(opts && opts.inSessionTurn && prevTab === 'mushaf' && !highlightAyahKey);
  if (readingSession && readingSession.active) {
    if (readingSession.justStarted) {
      readingSession.justStarted = false;
    } else if (!isSequentialInTabTurn) {
      endReadingWirdSession(false);
    }
  }
  if (kahfSession && kahfSession.active) {
    if (kahfSession.justStarted) {
      kahfSession.justStarted = false;
    } else if (!isSequentialInTabTurn) {
      endKahfSession(false);
    }
  }

  if (prevTab !== 'mushaf') {
    readerReturnOrigin = buildReaderReturnOrigin(prevTab);
    if (document.getElementById('unitModal')?.classList.contains('open')) mushafDeps.closeUnitModal();
    if (document.getElementById('fullMapModal')?.classList.contains('open')) mushafDeps.closeFullMapModal();
    switchTab('mushaf', false, true);
  } else {
    if (document.getElementById('unitModal')?.classList.contains('open')) mushafDeps.closeUnitModal();
    if (document.getElementById('fullMapModal')?.classList.contains('open')) mushafDeps.closeFullMapModal();
    if (!isDesktopDrawerMode() && mushafDrawerOpen) closeMushafDrawer();
  }

  if (!isDemoMode) saveLastReadPage(readerPage);
  readerSelectedKey = null;
  setReaderActiveTjRule(null);
  if (!opts.preserveMask) readerMaskMode = false;
  readerRevealStage = Object.create(null);
  readerMutExpanded = false;
  if (readerMutSheetOpen) closeReaderMutSheet();
  setReaderTajweedMap(readerTajweedMode ? getCachedTajweedMapSync(currentReqPage) : null);

  // Cancel any in-flight carousel slide or stale neighbor warm on direct / non-sequential jump
  if (_carouselSettleTimer) { clearTimeout(_carouselSettleTimer); _carouselSettleTimer = null; }
  _carouselAnimating = false;
  _neighborWarmGen++;
  resetCarouselTrackPosition();

  hideAyahEditorBox(true);
  const tjBox = document.getElementById('tajweedExplainContainer');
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

  const sheet = getMushafSheetEl('curr');
  if (!isMobileAutoFitActive()) {
    const readerBody = document.getElementById('readerBody');
    if (readerBody) readerBody.scrollTop = 0;
  }
  if (sheet) sheet.classList.remove('slide-next', 'slide-prev', 'slide-next-a', 'slide-next-b', 'slide-prev-a', 'slide-prev-b');

  // Synchronous memory fast-path: skip loading placeholder flash & async microtask hop!
  let ayahs = getSyncQuranPage(currentReqPage);
  if (!ayahs) {
    readerAyahs = [];
    syncReaderHeader();
    if (sheet) sheet.innerHTML = `<div class="empty-state" style="font-family:'Cairo',sans-serif;font-size:0.92rem;">جاري تحميل نص صفحة ${readerPage} من المصحف...</div>`;
    try {
      ayahs = await fetchQuranPage(currentReqPage);
      if (readerPage !== currentReqPage) return;
    } catch (err) {
      if (readerPage !== currentReqPage) return;
      if (sheet) {
        sheet.innerHTML = `
          <div class="empty-state" style="font-family:'Cairo',sans-serif;font-size:0.88rem;">
            <div>تعذر تحميل نص الصفحة (تأكد من الاتصال بالإنترنت في المرة الأولى لفتح الصفحة).</div>
            <button type="button" class="btn btn-primary btn-sm" style="margin-top:10px;" onclick="openPageReader(${readerPage})">إعادة المحاولة</button>
          </div>
        `;
      }
      return;
    }
  }

  readerAyahs = ayahs;
  syncReaderHeader();
  if (readingSession.active && isSequentialInTabTurn) {
    onReadingSessionPageVisited(currentReqPage, { prevPage: prevReaderPage, isSequentialTurn: true });
  }
  if (kahfSession.active && isSequentialInTabTurn) {
    onKahfSessionPageVisited(currentReqPage, { prevPage: prevReaderPage, isSequentialTurn: true });
  }
  if (audioState.barOpen) syncAudioRangeSelectors(false);
  if (readerTajweedMode && !readerTajweedMap) {
    loadTajweedForCurrentPage(true);
  } else if (!readerTajweedMode && isQcfPageFontLoaded(currentReqPage)) {
    ensureQcfPageFont(currentReqPage, true);
  }
  renderReaderSheet({ skipNeighborWarm: true });
  if (highlightAyahKey) triggerAyahJumpHighlight(highlightAyahKey, currentReqPage);
  // Warm adjacent prev/next slots cleanly after curr paints
  scheduleWarmNeighborSlots(currentReqPage);

  // Lightweight pre-hydration of adjacent pages in memory (no DOM/reflow)
  if (currentReqPage < 604) {
    if (!getSyncQuranPage(currentReqPage + 1)) fetchQuranPage(currentReqPage + 1).catch(() => { });
    if (readerTajweedMode) fetchTajweedPage(currentReqPage + 1).catch(() => { });
  }
  if (currentReqPage > 1) {
    if (!getSyncQuranPage(currentReqPage - 1)) fetchQuranPage(currentReqPage - 1).catch(() => { });
    if (readerTajweedMode) fetchTajweedPage(currentReqPage - 1).catch(() => { });
  }
}

export function closePageReader() {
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

export function navigateReaderPage(delta) {
  if (!readerPage) return;
  const clamped = clampCarouselDelta(readerPage, delta);
  if (!clamped) return;
  haptic(8);
  if (listenerSession.active) {
    navigateListenerPage(clamped);
    return;
  }
  const track = document.getElementById('mushafCarouselTrack');
  if (track && Math.abs(clamped) === 1 && !_carouselAnimating) {
    commitCarouselTurn(clamped, { inSessionTurn: true });
    return;
  }
  openPageReader(readerPage + clamped, null, clamped, { inSessionTurn: Math.abs(clamped) === 1 });
}

export function formatHizbQuarter(hq) {
  const n = Number(hq);
  if (!Number.isInteger(n) || n < 1 || n > 240) return '';
  const hizb = Math.floor((n - 1) / 4) + 1;
  const q = (n - 1) % 4;
  if (q === 0) return `الحزب ${hizb}`;
  if (q === 1) return `ربع ح ${hizb}`;
  if (q === 2) return `نصف ح ${hizb}`;
  return `¾ ح ${hizb}`;
}

export function syncReaderHeader() {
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
  const lstMaskBtn = document.getElementById('listenerMaskBtn');
  if (lstMaskBtn) {
    lstMaskBtn.textContent = readerMaskMode ? 'إظهار' : 'إخفاء';
    lstMaskBtn.setAttribute('aria-pressed', readerMaskMode ? 'true' : 'false');
    lstMaskBtn.classList.toggle('btn-primary', readerMaskMode);
    lstMaskBtn.classList.toggle('btn-soft', !readerMaskMode);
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
  syncReadingWirdSessionBar();
  syncKahfSessionBar();
  syncMobileFloatingHud();
}


export function setReaderPageStatus(st) {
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
  bumpMushafModeEpoch();
  populateSlotChrome(getMushafSlotEl('curr'), readerPage);
  syncReaderHeader();
  renderGlobalStats();
  if (res.reverted) {
    showToast(`ص ${readerPage}: تراجع إلى «${statusArabic(res.to)}»`);
  } else {
    showToast(`ص ${readerPage}: ${statusArabic(res.to)} (اضغط مرة ثانية للتراجع)`);
  }
}


export function syncReaderSheetBackdrop() {
  const ayahOpen = document.getElementById('ayahEditorContainer')?.classList.contains('sheet-open');
  const tjOpen = document.getElementById('tajweedExplainContainer')?.classList.contains('sheet-open');
  const toolsOpen = document.getElementById('readerToolsSheet')?.classList.contains('sheet-open');
  const mutOpen = document.getElementById('readerMutSheet')?.classList.contains('sheet-open');
  document.getElementById('readerSheetBackdrop')?.classList.toggle('open', Boolean(ayahOpen || tjOpen || toolsOpen || mutOpen));
  if (typeof syncLayerInertState === 'function') syncLayerInertState();
}

export function closeReaderSheets() {
  if (Date.now() < _readerSuppressClickUntil) return;
  if (readerToolsOpen) closeReaderToolsSheet();
  if (readerMutSheetOpen) closeReaderMutSheet();
  if (readerActiveTjRule) closeTajweedExplain();
  if (readerSelectedKey) closeAyahEditor();
  syncReaderSheetBackdrop();
}


export function toggleReaderMask() {
  clearAyahJumpHighlight();
  readerMaskMode = !readerMaskMode;
  readerRevealStage = Object.create(null);
  if (readerMaskMode) closeTajweedExplain();
  haptic(8);
  syncReaderHeader();
  syncTajweedUI();
  invalidateMushafNeighbors(true);
}

// === LISTENER / PEER RECITATION MODE (وضع المُسمّع متعدد الصفحات) ===
export function cycleListenerMark(currentMark) {
  if (!currentMark) return 'hesitation';
  if (currentMark === 'hesitation') return 'mistake';
  return '';
}

export function recommendListenerRating(mistakes, hesitations) {
  const m = Math.max(0, Number(mistakes) || 0);
  const h = Math.max(0, Number(hesitations) || 0);
  const total = m + h;
  if (m === 0 && h === 0) return 'mastered';
  if (m <= 1 && total <= 2) return 'shaky';
  return 'weak';
}

export function createListenerSessionState(startPage = null) {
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

export function recordListenerVisit(session, pageNum) {
  const p = Number(pageNum);
  if (!session || !isPageNumber(p)) return session;
  session.page = p;
  if (!session.visitedPages.includes(p)) {
    session.visitedPages.push(p);
    session.visitedPages.sort((a, b) => a - b);
  }
  return session;
}

export function toggleListenerAyahMark(session, pageNum, ayahObj) {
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

export function summarizeListenerSession(session) {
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

export function getListenerCounts(session = listenerSession) {
  const s = summarizeListenerSession(session);
  return { mistakes: s.totalMistakes, hesitations: s.totalHesitations, total: s.totalMarked };
}

export function resetListenerSessionState() {
  listenerSession = createListenerSessionState(null);
  document.getElementById('mushafReaderWorkspace')?.classList.remove('listener-active');
  document.body?.classList?.remove('listener-fullscreen');
}

export function syncListenerUI() {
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

export function startListenerMode() {
  if (!readerPage || !readerAyahs.length) {
    showToast('انتظر تحميل آيات الصفحة أولاً');
    return;
  }
  clearAyahJumpHighlight();
  stopAudioPlayback();
  audioState.barOpen = false;
  readerRevealStage = Object.create(null);
  readerSelectedKey = null;
  setReaderActiveTjRule(null);
  hideAyahEditorBox(true);
  const tjBox = document.getElementById('tajweedExplainContainer');
  if (tjBox) { tjBox.innerHTML = ''; tjBox.classList.remove('sheet-open'); }
  document.getElementById('readerSheetBackdrop')?.classList.remove('open');

  if (!isDesktopDrawerMode() && mushafDrawerOpen) closeMushafDrawer();
  if (readerToolsOpen) closeReaderToolsSheet();
  if (readerMobileTray) closeMobileReaderTray();
  if (readingSession.active) endReadingWirdSession(false);
  if (kahfSession.active) endKahfSession(false);
  listenerSession = createListenerSessionState(readerPage);
  document.getElementById('mushafReaderWorkspace')?.classList.add('listener-active');
  document.body?.classList?.add('listener-fullscreen');
  syncListenerUI();
  syncReaderHeader();
  syncTajweedUI();
  syncAudioBarUI();
  invalidateMushafNeighbors(true);
  syncWakeLock();
  haptic(12);
}

export async function navigateListenerPage(delta) {
  if (!listenerSession.active || !readerPage) return;
  const clamped = clampCarouselDelta(readerPage, delta);
  if (!clamped) return;
  const track = document.getElementById('mushafCarouselTrack');
  if (track && Math.abs(clamped) === 1 && !_carouselAnimating) {
    commitCarouselTurn(clamped, { fromListener: true });
    return;
  }
  const targetP = readerPage + clamped;
  try {
    const ayahs = await fetchQuranPage(targetP);
    if (!listenerSession.active || !ayahs || !ayahs.length) return;
    readerPage = targetP;
    readerAyahs = ayahs;
    readerRevealStage = Object.create(null);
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

let _listenerCancelArmed = false;
let _listenerCancelTimer = 0;

function resetListenerCancelConfirm() {
  _listenerCancelArmed = false;
  if (_listenerCancelTimer) {
    clearTimeout(_listenerCancelTimer);
    _listenerCancelTimer = 0;
  }
  const btn = document.getElementById('listenerCancelBtn');
  if (btn) {
    btn.textContent = 'إلغاء';
    btn.classList.remove('btn-danger');
    btn.classList.add('btn-outline');
  }
}

export function cancelListenerMode(force = false) {
  const { total } = getListenerCounts();
  if (!force && total > 0 && !_listenerCancelArmed) {
    _listenerCancelArmed = true;
    const btn = document.getElementById('listenerCancelBtn');
    if (btn) {
      btn.textContent = 'تأكيد الإلغاء؟';
      btn.classList.remove('btn-outline');
      btn.classList.add('btn-danger');
    }
    if (_listenerCancelTimer) clearTimeout(_listenerCancelTimer);
    _listenerCancelTimer = setTimeout(resetListenerCancelConfirm, 4000);
    haptic(8);
    showToast('اضغط «تأكيد الإلغاء؟» مجدداً للخروج دون حفظ');
    return;
  }
  resetListenerCancelConfirm();
  closeListenerSummary();
  resetListenerSessionState();
  syncAudioRangeSelectors(false);
  syncReaderHeader();
  syncTajweedUI();
  invalidateMushafNeighbors(true);
  syncWakeLock();
  showToast('تم الخروج من وضع المُسمّع دون حفظ');
}

export function closeListenerSummary() {
  document.getElementById('listenerSummaryModal')?.classList.remove('open');
}

export function toggleListenerSaveFlag(checked) {
  listenerSession.saveToCleanup = Boolean(checked);
}

export function setListenerPageRating(pageNum, rating) {
  const p = Number(pageNum);
  if (!listenerSession.active || !isPageNumber(p)) return;
  listenerSession.pageRatings[p] = rating;
  haptic(8);
  renderListenerSummaryContent();
}

export function openListenerSummary() {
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

export function renderListenerSummaryContent() {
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

export function mergeListenerMarkedAyahs(summary) {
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

export function finishListenerSession(chosenRating) {
  if (!readerPage) return;
  listenerSession.pageRatings[readerPage] = chosenRating;
  finishMultiPageListenerSession();
}

export function finishMultiPageListenerSession() {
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
  fitMushafToViewport(true);
  renderGlobalStats();
  if (mushafDeps.getActiveUnit()) mushafDeps.renderUnitModal();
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

export function formatWaqfMarksHtml(htmlStr) {
  return String(htmlStr || '').replace(/[ \t]+([\u06D6-\u06DC])/g, '\u2060<span class="waqf-mark">\u00A0$1</span>');
}

function formatMushafDisplayHtml(htmlStr) {
  return adaptUthmanicHafsGlyphsHtml(formatWaqfMarksHtml(formatRubElHizbHtml(htmlStr)));
}

export function attachAyahEndMarker(innerHtml, endMarkerHtml) {
  const s = String(innerHtml || '').replace(/[ \t]+$/, '');
  if (!s) return endMarkerHtml;

  // Scan backwards for the last top-level ASCII whitespace outside HTML tags & balanced elements
  let depth = 0;
  let splitIdx = -1;
  let i = s.length - 1;
  while (i >= 0) {
    const ch = s[i];
    if (ch === '>') {
      const openIdx = s.lastIndexOf('<', i);
      if (openIdx < 0) return `${s}\u2060${endMarkerHtml}`;
      const tagBody = s.slice(openIdx + 1, i).trim();
      const isClosing = tagBody.startsWith('/');
      const isSelfClosing = tagBody.endsWith('/') || /^(?:br|hr|img|input|meta|link|path|rect|circle|line|polyline|polygon)\b/i.test(tagBody);
      if (isClosing) depth++;
      else if (!isSelfClosing) depth--;
      i = openIdx - 1;
      continue;
    }
    if (depth === 0 && (ch === ' ' || ch === '\t' || ch === '\n')) {
      splitIdx = i;
      break;
    }
    i--;
  }

  // Fallback if tags were unbalanced at the tail
  if (depth !== 0) {
    return `${s}\u2060${endMarkerHtml}`;
  }

  if (splitIdx < 0) {
    return `<span class="ayah-tail-nowrap">${s}\u2060${endMarkerHtml}</span>`;
  }

  const head = s.slice(0, splitIdx + 1);
  const tail = s.slice(splitIdx + 1);
  if (!tail) return `${s}\u2060${endMarkerHtml}`;
  return `${head}<span class="ayah-tail-nowrap">${tail}\u2060${endMarkerHtml}</span>`;
}

const _FALLBACK_STANDALONE_MARK_RE = /^[\u06D6-\u06ED\u06DE\u06E9\u06DD\u0640\s]+$/;

function _normalizeWordForTokenize(word) {
  if (typeof globalThis !== 'undefined' && globalThis.MutashabihatCore?.normalizeWord) {
    return globalThis.MutashabihatCore.normalizeWord(word);
  }
  return String(word || '')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u06DE\u06E9\u06DD\u0640]/g, '')
    .replace(/[^\u0621-\u064A]/g, '')
    .trim();
}

export function tokenizeMushafAyahWords(text, surah, ayah) {
  if (typeof globalThis !== 'undefined' && globalThis.MutashabihatCore?.tokenizeAyah) {
    return globalThis.MutashabihatCore.tokenizeAyah(text, surah, ayah).rawWords;
  }
  const cleaned = stripLeadingBasmala(text, surah, ayah);
  if (!cleaned) return [];
  const pieces = cleaned.split(/\s+/).filter(Boolean);
  const rawWords = [];
  let pendingPrefix = '';
  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];
    const norm = _normalizeWordForTokenize(piece);
    if (!norm || _FALLBACK_STANDALONE_MARK_RE.test(piece)) {
      if (rawWords.length > 0 && !/[\u06DE]/.test(piece)) {
        rawWords[rawWords.length - 1] += ' ' + piece;
      } else {
        pendingPrefix = pendingPrefix ? `${pendingPrefix} ${piece}` : piece;
      }
      continue;
    }
    rawWords.push(pendingPrefix ? `${pendingPrefix} ${piece}` : piece);
    pendingPrefix = '';
  }
  if (pendingPrefix && rawWords.length > 0) {
    rawWords[rawWords.length - 1] += ' ' + pendingPrefix;
  }
  return rawWords;
}

/**
 * Slices sanitized Tajweed HTML into an array of tag-balanced per-word HTML chunks
 * aligned 1-to-1 with `tokenizeMushafAyahWords`. Any `<tajweed>` tag spanning across
 * a word/line boundary is cleanly closed at the end of word i and reopened at word i+1.
 * Returns null if word count differs from expectedCount so the caller falls back safely.
 */
export function tokenizeTajweedHtmlWords(tajweedHtml, expectedCount) {
  const html = String(tajweedHtml || '').trim();
  if (!html || !expectedCount) return null;

  const pieces = []; // { html, plain }
  const openTags = []; // stack of exact opening tag strings
  let curHtml = '';
  let curPlain = '';

  const flushPiece = () => {
    if (!curPlain && !curHtml) return;
    let closedHtml = curHtml;
    for (let k = openTags.length - 1; k >= 0; k--) {
      closedHtml += '</tajweed>';
    }
    closedHtml = closedHtml.replace(/<tajweed\b[^>]*><\/tajweed>/gi, '');
    if (curPlain) {
      pieces.push({ html: closedHtml, plain: curPlain });
    }
    curHtml = openTags.join('');
    curPlain = '';
  };

  const tokenRe = /(<\/?tajweed\b[^>]*>)|([^<]+)/gi;
  let m;
  while ((m = tokenRe.exec(html)) !== null) {
    if (m[1]) {
      const tag = m[1];
      if (/^<\/tajweed/i.test(tag)) {
        if (openTags.length) openTags.pop();
        curHtml += '</tajweed>';
      } else {
        openTags.push(tag);
        curHtml += tag;
      }
    } else if (m[2]) {
      const parts = m[2].split(/(\s+)/);
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (!part) continue;
        if (/^\s+$/.test(part)) {
          flushPiece();
        } else {
          curHtml += part;
          curPlain += part;
        }
      }
    }
  }
  flushPiece();

  const words = [];
  let pendingPrefix = '';
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    const norm = _normalizeWordForTokenize(p.plain);
    if (!norm || _FALLBACK_STANDALONE_MARK_RE.test(p.plain)) {
      if (words.length > 0 && !/[\u06DE]/.test(p.plain)) {
        words[words.length - 1] += ' ' + p.html;
      } else {
        pendingPrefix = pendingPrefix ? `${pendingPrefix} ${p.html}` : p.html;
      }
      continue;
    }
    words.push(pendingPrefix ? `${pendingPrefix} ${p.html}` : p.html);
    pendingPrefix = '';
  }
  if (pendingPrefix && words.length > 0) {
    words[words.length - 1] += ' ' + pendingPrefix;
  }

  return words.length === expectedCount ? words : null;
}

function attachMaskedRestWithEndMarker(restFormatted, endMarkerHtml) {
  const s = String(restFormatted || '').replace(/[ \t]+$/, '');
  if (!s) return endMarkerHtml;
  const lastSp = s.lastIndexOf(' ');
  if (lastSp >= 0 && !s.slice(lastSp + 1).includes('<')) {
    const restHead = s.slice(0, lastSp);
    const restTail = s.slice(lastSp + 1);
    return `<span class="ayah-hint-rest">${restHead}</span> <span class="ayah-tail-nowrap"><span class="ayah-hint-rest">${restTail}</span>\u2060${endMarkerHtml}</span>`;
  }
  return `<span class="ayah-tail-nowrap"><span class="ayah-hint-rest">${s}</span>\u2060${endMarkerHtml}</span>`;
}

export function buildSurahBannerHtml(surahNum) {
  // Ornate Madinah warm-gold 8-petal rosette & arabesque panel (theme-aware via currentColor)
  const ornSvg = '<svg viewBox="0 0 92 32" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linejoin="round" preserveAspectRatio="xMidYMid meet">'
    + '<path d="M2 16 C8 5, 22 4, 30 10 C36 4, 52 4, 60 10 C68 5, 80 6, 90 16 C80 26, 68 27, 60 22 C52 28, 36 28, 30 22 C22 28, 8 27, 2 16 Z" fill="currentColor" fill-opacity="0.14"/>'
    + '<g transform="translate(46 16)">'
    + '<ellipse rx="3.2" ry="9.5" fill="currentColor" fill-opacity="0.18"/>'
    + '<ellipse rx="3.2" ry="9.5" transform="rotate(45)" fill="currentColor" fill-opacity="0.18"/>'
    + '<ellipse rx="3.2" ry="9.5" transform="rotate(90)" fill="currentColor" fill-opacity="0.18"/>'
    + '<ellipse rx="3.2" ry="9.5" transform="rotate(135)" fill="currentColor" fill-opacity="0.18"/>'
    + '<circle r="3.2" fill="currentColor" fill-opacity="0.32"/>'
    + '</g>'
    + '<path d="M12 16 C18 10, 26 11, 31 16 C26 21, 18 22, 12 16 Z M61 16 C66 11, 74 10, 80 16 C74 22, 66 21, 61 16 Z" fill="currentColor" fill-opacity="0.16"/>'
    + '</svg>';
  return `<div class="surah-banner is-ornate"><span class="surah-ornament" aria-hidden="true">${ornSvg}</span><span class="surah-banner-title">سورة ${escapeHtml(getSurahName(surahNum))}</span><span class="surah-ornament is-mirror" aria-hidden="true">${ornSvg}</span></div>`;
}

export function buildQcfV2SheetHtml(qcfLines, ayahMetaByKey, pageNum) {
  const isOpeningPage = pageNum === 1 || pageNum === 2;
  const seenWordCountByKey = new Map();
  const ribbonPlacedKeys = new Set();
  let linesHtml = '';

  for (let li = 0; li < qcfLines.length; li++) {
    const line = qcfLines[li];
    const type = line[0];
    const payload = line[1];

    if (type === 's') {
      linesHtml += `<div class="mushaf-line is-surah-line">${buildSurahBannerHtml(payload)}</div>`;
      continue;
    }
    if (type === 'b') {
      linesHtml += `<div class="mushaf-line is-basmala-line"><div class="basmala-line">${adaptUthmanicHafsGlyphsHtml('بِسْـــــمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيـــــمِ')}</div></div>`;
      continue;
    }

    const centeredCls = type === 'c' ? ' is-centered' : '';
    let segsHtml = '';

    for (let si = 0; si < payload.length; si++) {
      const [ayahKey, wordGlyphs, endGlyph] = payload[si];
      const m = ayahMetaByKey.get(ayahKey);
      if (!m) continue;
      const a = m.ayah;
      const hasWords = Array.isArray(wordGlyphs) && wordGlyphs.length > 0;
      const wordsBefore = seenWordCountByKey.get(ayahKey) || 0;
      seenWordCountByKey.set(ayahKey, wordsBefore + (hasWords ? wordGlyphs.length : 0));

      const segRibbonMark = (hasWords && m.ribbonMark && !ribbonPlacedKeys.has(ayahKey))
        ? (ribbonPlacedKeys.add(ayahKey), m.ribbonMark)
        : '';

      const endHtmlBase = endGlyph
        ? `<span class="ayah-end ayah-end-qcf" aria-label="آية ${a.ayah}">${escapeHtml(endGlyph)}</span>`
        : '';
      const endHtmlFull = endGlyph
        ? `<span class="ayah-end ayah-end-qcf" aria-label="آية ${a.ayah}">${escapeHtml(endGlyph)}${m.radarDot}</span>`
        : '';

      // Special 0w+end segment (authentic 1441H medallion at the start of next line, e.g. 75:22 on p.578 L02)
      if (!hasWords) {
        if (!endGlyph) continue;
        const stageCls = m.stage === 0 ? 'masked-ayah' : (m.stage === 1 ? 'hinted-ayah' : `${m.radarClass} ${m.listenerClass}`);
        const endHtml = m.stage === 2 ? endHtmlFull : endHtmlBase;
        segsHtml += `<span class="ayah-span ${m.bmClass} ${m.ribbonClass} ${m.activeClass} ${m.playClass} ${stageCls} is-end-only" data-key="${ayahKey}" data-verse-key="${ayahKey}" role="button" tabindex="0" onclick="handleReaderAyahClick('${ayahKey}', event)">${endHtml}</span>`;
        continue;
      }

      if (m.stage === 0) {
        const wordsStr = escapeHtml(wordGlyphs.join(''));
        segsHtml += `<span class="ayah-span ${m.bmClass} ${m.ribbonClass} ${m.activeClass} ${m.playClass} masked-ayah" data-key="${ayahKey}" data-verse-key="${ayahKey}" role="button" tabindex="0" onclick="handleReaderAyahClick('${ayahKey}', event)">${wordsStr}${endHtmlBase}</span>`;
      } else if (m.stage === 1) {
        const revealCount = Math.max(0, Math.min(wordGlyphs.length, 2 - wordsBefore));
        const vis = revealCount > 0 ? escapeHtml(wordGlyphs.slice(0, revealCount).join('')) : '';
        const hid = revealCount < wordGlyphs.length ? escapeHtml(wordGlyphs.slice(revealCount).join('')) : '';
        const bodyHtml = `${vis}${hid ? `<span class="ayah-hint-rest">${hid}</span>` : ''}${endHtmlBase}`;
        segsHtml += `<span class="ayah-span ${m.bmClass} ${m.ribbonClass} ${m.activeClass} ${m.playClass} hinted-ayah" data-key="${ayahKey}" data-verse-key="${ayahKey}" role="button" tabindex="0" onclick="handleReaderAyahClick('${ayahKey}', event)">${segRibbonMark}${bodyHtml}</span>`;
      } else {
        const wordsStr = escapeHtml(wordGlyphs.join(''));
        segsHtml += `<span class="ayah-span ${m.bmClass} ${m.ribbonClass} ${m.radarClass} ${m.listenerClass} ${m.activeClass} ${m.playClass}" data-key="${ayahKey}" data-verse-key="${ayahKey}" role="button" tabindex="0" onclick="handleReaderAyahClick('${ayahKey}', event)">${segRibbonMark}${wordsStr}${endHtmlFull}</span>`;
      }
    }

    linesHtml += `<div class="mushaf-line is-ayah-line${centeredCls}">${segsHtml}</div>`;
  }

  return `<div class="mushaf-page-15 mushaf-page-qcf${isOpeningPage ? ' is-opening-page' : ''}" style="--qcf-font:'QCF_V2_P${pageNum}','KFGQPC Uthmanic Script HAFS','Amiri',serif;">${linesHtml}</div>`;
}

function canUseQcfV2Layout(qcfLines, ayahMetaByKey) {
  if (!Array.isArray(qcfLines) || !qcfLines.length) return false;
  for (let i = 0; i < qcfLines.length; i++) {
    const ln = qcfLines[i];
    if (!Array.isArray(ln) || ln.length < 2) return false;
    if (ln[0] === 'a' || ln[0] === 'c') {
      const segs = ln[1];
      if (!Array.isArray(segs) || !segs.length) return false;
      for (let j = 0; j < segs.length; j++) {
        const seg = segs[j];
        if (!Array.isArray(seg) || seg.length < 3 || !ayahMetaByKey.has(seg[0])) return false;
      }
    }
  }
  return true;
}

function build15LineSheetHtml(pageLines, ayahMeta) {
  const isOpeningPage = readerPage === 1 || readerPage === 2;
  let linesHtml = '';

  for (let li = 0; li < pageLines.length; li++) {
    const line = pageLines[li];
    const type = line[0];
    const payload = line[1];

    if (type === 's') {
      linesHtml += `<div class="mushaf-line is-surah-line">${buildSurahBannerHtml(payload)}</div>`;
      continue;
    }
    if (type === 'b') {
      linesHtml += `<div class="mushaf-line is-basmala-line"><div class="basmala-line">${adaptUthmanicHafsGlyphsHtml('بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ')}</div></div>`;
      continue;
    }

    const centeredCls = type === 'c' ? ' is-centered' : '';
    let segsHtml = '';

    for (let si = 0; si < payload.length; si++) {
      const [ai, startIdx, endIdx] = payload[si];
      const m = ayahMeta[ai];
      const a = m.ayah;
      const isFirstSeg = startIdx === 0;
      const isLastSeg = endIdx === m.rawWords.length;
      const segRibbonMark = isFirstSeg ? m.ribbonMark : '';
      const sep = si > 0 ? ' ' : '';

      if (m.stage === 0) {
        const segTxt = formatMushafDisplayHtml(escapeHtml(m.rawWords.slice(startIdx, endIdx).join(' ')));
        const segBody = isLastSeg ? attachAyahEndMarker(segTxt, m.endMarker15Base) : segTxt;
        segsHtml += `${sep}<span class="ayah-span ${m.bmClass} ${m.ribbonClass} ${m.activeClass} ${m.playClass} masked-ayah" data-key="${a.key}" data-verse-key="${a.key}" role="button" tabindex="0" onclick="handleReaderAyahClick('${a.key}', event)">${segBody}</span>`;
      } else if (m.stage === 1) {
        const revealEnd = Math.max(startIdx, Math.min(endIdx, 2));
        const revealedWords = m.rawWords.slice(startIdx, revealEnd);
        const hiddenWords = m.rawWords.slice(revealEnd, endIdx);
        let stage1Html = '';
        if (revealedWords.length && hiddenWords.length) {
          const headHtml = formatMushafDisplayHtml(escapeHtml(revealedWords.join(' ')));
          const restFormatted = formatMushafDisplayHtml(escapeHtml(hiddenWords.join(' ')));
          stage1Html = isLastSeg
            ? `${headHtml} ${attachMaskedRestWithEndMarker(restFormatted, m.endMarker15Base)}`
            : `${headHtml} <span class="ayah-hint-rest">${restFormatted}</span>`;
        } else if (revealedWords.length) {
          const headHtml = formatMushafDisplayHtml(escapeHtml(revealedWords.join(' ')));
          stage1Html = isLastSeg ? attachAyahEndMarker(headHtml, m.endMarker15Base) : headHtml;
        } else {
          const restFormatted = formatMushafDisplayHtml(escapeHtml(hiddenWords.join(' ')));
          stage1Html = isLastSeg
            ? attachMaskedRestWithEndMarker(restFormatted, m.endMarker15Base)
            : `<span class="ayah-hint-rest">${restFormatted}</span>`;
        }
        segsHtml += `${sep}<span class="ayah-span ${m.bmClass} ${m.ribbonClass} ${m.activeClass} ${m.playClass} hinted-ayah" data-key="${a.key}" data-verse-key="${a.key}" role="button" tabindex="0" onclick="handleReaderAyahClick('${a.key}', event)">${segRibbonMark}${stage1Html}</span>`;
      } else {
        const rawSegHtml = m.tjWords
          ? m.tjWords.slice(startIdx, endIdx).join(' ')
          : escapeHtml(m.rawWords.slice(startIdx, endIdx).join(' '));
        const formatted = formatMushafDisplayHtml(rawSegHtml);
        const innerHtml = isLastSeg ? attachAyahEndMarker(formatted, m.endMarker15Full) : formatted;
        segsHtml += `${sep}<span class="ayah-span ${m.bmClass} ${m.ribbonClass} ${m.radarClass} ${m.listenerClass} ${m.activeClass} ${m.playClass}" data-key="${a.key}" data-verse-key="${a.key}" role="button" tabindex="0" onclick="handleReaderAyahClick('${a.key}', event)">${segRibbonMark}${innerHtml}</span>`;
      }
    }

    linesHtml += `<div class="mushaf-line is-ayah-line${centeredCls}">${segsHtml}</div>`;
  }

  return `<div class="mushaf-page-15${isOpeningPage ? ' is-opening-page' : ''}">${linesHtml}</div>`;
}

function canUse15LineLayout(pageLines, ayahMeta) {
  if (!Array.isArray(pageLines) || !pageLines.length) return false;
  for (let i = 0; i < pageLines.length; i++) {
    const ln = pageLines[i];
    if (!Array.isArray(ln) || ln.length < 2) return false;
    if (ln[0] === 'a' || ln[0] === 'c') {
      const segs = ln[1];
      if (!Array.isArray(segs)) return false;
      for (let j = 0; j < segs.length; j++) {
        const [ai, s, e] = segs[j];
        const m = ayahMeta[ai];
        if (!m || s < 0 || e <= s || e > m.rawWords.length) return false;
      }
    }
  }
  return true;
}

let _qcfSlotUpgradeSeq = 0;

function attachQcfUpgradeHook(slotEl, pageNum) {
  const p = Number(pageNum);
  if (!isPageNumber(p) || readerTajweedMode || !qcfV2Pages?.[String(p)] || isQcfPageFontLoaded(p)) return;
  const targetSlot = slotEl || getMushafSlotEl('curr');
  if (!targetSlot) return;

  // Deduplicate in-flight upgrade hook for the same (slotEl, page)
  const upgradeTag = `${p}:${_modeEpoch}`;
  if (targetSlot.dataset && targetSlot.dataset.qcfUpgradePending === upgradeTag) return;
  const mySeq = ++_qcfSlotUpgradeSeq;
  if (targetSlot.dataset) {
    targetSlot.dataset.qcfUpgradePending = upgradeTag;
    targetSlot.dataset.qcfUpgradeSeq = String(mySeq);
  }

  const runUpgrade = async () => {
    try {
      const isOnline = (typeof navigator === 'undefined' || navigator.onLine !== false);
      const isCached = isOnline ? false : await hasCachedQcfPageFont(p);
      if (!isOnline && !isCached) return;

      const isCurrNow = targetSlot.dataset?.slot === 'curr';
      const loaded = await ensureQcfPageFont(p, isCurrNow).catch(() => false);
      if (!loaded) return;

      const applyUpgrade = () => {
        if (readerTajweedMode) return;
        if (!targetSlot || Number(targetSlot.dataset?.page) !== p) return;
        if (targetSlot.dataset?.qcfUpgradeSeq && Number(targetSlot.dataset.qcfUpgradeSeq) !== mySeq) return;
        const currAyahs = p === readerPage ? readerAyahs : getSyncQuranPage(p);
        if (!currAyahs || !currAyahs.length) return;
        renderPageIntoSlot(targetSlot, p, { ayahs: currAyahs });
      };

      if (_carouselDragging || _carouselAnimating) {
        queueIdleDeferredWork(applyUpgrade);
      } else {
        applyUpgrade();
      }
    } finally {
      if (targetSlot.dataset && Number(targetSlot.dataset.qcfUpgradeSeq) === mySeq) {
        delete targetSlot.dataset.qcfUpgradePending;
      }
    }
  };

  runUpgrade();
}

export function renderPageIntoSlot(slotEl, pageNum, opts = {}) {
  const p = Number(pageNum);
  const sheet = getMushafSheetEl(slotEl || 'curr');
  if (!sheet || !isPageNumber(p)) return false;

  const isCurr = !slotEl || slotEl.dataset?.slot === 'curr';
  const ayahs = opts.ayahs || (isCurr ? readerAyahs : getSyncQuranPage(p));
  if (!ayahs || !ayahs.length) return false;

  if (slotEl) populateSlotChrome(slotEl, p);

  const isListener = Boolean(listenerSession && listenerSession.active);
  const tjMap = opts.tajweedMap !== undefined
    ? opts.tajweedMap
    : (isCurr ? readerTajweedMap : getCachedTajweedMapSync(p));
  const useTajweed = Boolean(!isListener && readerTajweedMode && !readerMaskMode && tjMap);
  const radarLayerOn = Boolean(state.settings.radarLayerEnabled && !readerMaskMode && !isListener && radarGraphData);
  const effectiveRadarScope = radarLayerOn ? resolveEffectiveRadarScope(state.settings, state.pages) : 'all';

  // Sync per-slot Tajweed filter & mask classes so prev/curr/next match identically with zero flash
  const filterStr = state.settings.tajweedFilter || 'all';
  if (sheet.dataset) {
    sheet.dataset.tajweedFilter = filterStr;
    sheet.dataset.hasTajweed = useTajweed ? '1' : '0';
  }
  sheet.classList.toggle('tajweed-on', useTajweed);
  sheet.classList.toggle('mask-active', Boolean(readerMaskMode));
  sheet.classList.toggle('paper-cream', (state.settings.theme || 'light') === 'dark' && state.settings.readerPaper === 'cream');

  const buildAyahMetaEntry = (a) => {
    const bm = state.ayahBookmarks[a.key];
    const bmClass = isListener ? '' : (bm ? `bm-${bm.reason || 'general'}` : '');
    const listenerMark = isListener ? (listenerSession.pageMarks[p]?.[a.key]?.mark || '') : '';
    const listenerClass = listenerMark === 'mistake' ? 'listener-mistake' : (listenerMark === 'hesitation' ? 'listener-hesitation' : '');
    // Strictly scope active selection & audio playback highlights to [data-slot="curr"]
    const activeClass = (isCurr && !isListener && readerSelectedKey === a.key) ? 'active-ayah' : '';
    const playClass = (isCurr && !isListener && audioState.ayahKey === a.key && audioState.page === p) ? 'playing-ayah' : '';
    const isRibbon = !isListener && state.readingRibbon && state.readingRibbon.ayahKey === a.key;
    const ribbonClass = isRibbon ? 'has-reading-ribbon' : '';
    const ribbonMark = isRibbon ? '<span class="ribbon-inline-mark" title="وصلتُ هنا" aria-label="فاصل وصلتُ هنا">🔖</span>' : '';
    const hasRadar = radarLayerOn ? hasAyahRadarLinks(a.key, radarGraphData, state.pages, effectiveRadarScope) : false;
    const radarClass = hasRadar ? 'has-radar-link' : '';
    const radarDot = hasRadar ? '<span class="radar-end-dot" aria-hidden="true"></span>' : '';
    // No-Spoiler rule: offscreen prev/next slots ALWAYS render at stage 0 (100% masked) when mask is ON
    const stage = readerMaskMode ? (isCurr ? (readerRevealStage[a.key] || 0) : 0) : 2;
    const ayahNumAr = toArabicIndic(a.ayah);
    const rawWords = a._rawWords || (a._rawWords = tokenizeMushafAyahWords(a.text, a.surah, a.ayah));
    const tjHtml = useTajweed && tjMap[a.key]
      ? repairTajweedCombiningMarksHtml(tjMap[a.key])
      : '';
    const tjWords = tjHtml ? tokenizeTajweedHtmlWords(tjHtml, rawWords.length) : null;

    return {
      ayah: a,
      rawWords,
      tjWords,
      bmClass,
      listenerClass,
      activeClass,
      playClass,
      ribbonClass,
      ribbonMark,
      radarClass,
      radarDot,
      stage,
      endMarkerBase: `<span class="ayah-end">﴿${ayahNumAr}﴾</span>`,
      endMarkerFull: `<span class="ayah-end">﴿${ayahNumAr}﴾${radarDot}</span>`,
      endMarker15Base: `<span class="ayah-end ayah-end-hafs" aria-label="آية ${a.ayah}">${ayahNumAr}</span>`,
      endMarker15Full: `<span class="ayah-end ayah-end-hafs" aria-label="آية ${a.ayah}">${ayahNumAr}${radarDot}</span>`
    };
  };

  const ayahMeta = ayahs.map(buildAyahMetaEntry);
  const sig = computeSlotRenderSignature(p, { tajweedMap: tjMap });

  // 1. Primary authentic KFGQPC QCF V2 (1441H Madinah print) when Tajweed mode is OFF and page font is loaded
  const qcfLines = !readerTajweedMode ? qcfV2Pages?.[String(p)] : null;
  if (qcfLines) {
    const ayahMetaByKey = new Map(ayahMeta.map(m => [m.ayah.key, m]));
    for (let li = 0; li < qcfLines.length; li++) {
      const ln = qcfLines[li];
      if (!Array.isArray(ln) || (ln[0] !== 'a' && ln[0] !== 'c')) continue;
      for (let si = 0; si < ln[1].length; si++) {
        const k = ln[1][si]?.[0];
        if (k && !ayahMetaByKey.has(k)) {
          const adjPrev = p > 1 ? getSyncQuranPage(p - 1) : null;
          const adjNext = p < 604 ? getSyncQuranPage(p + 1) : null;
          const found = adjPrev?.find(a => a.key === k) || adjNext?.find(a => a.key === k) || findOfflineAyahByKey(k);
          if (found) ayahMetaByKey.set(k, buildAyahMetaEntry(found));
        }
      }
    }
    if (canUseQcfV2Layout(qcfLines, ayahMetaByKey)) {
      if (isQcfPageFontLoaded(p)) {
        sheet.classList.add('is-15line', 'is-qcf');
        sheet.classList.toggle('has-opening-page', p === 1 || p === 2);
        sheet.innerHTML = buildQcfV2SheetHtml(qcfLines, ayahMetaByKey, p);
        fitMushafToViewport(Boolean(opts.forceFit), slotEl, p);
        if (slotEl) {
          slotEl.dataset.renderSig = sig;
          slotEl.dataset.renderer = 'qcf';
          delete slotEl.dataset.qcfUpgradePending;
        }
        if (isCurr) {
          applyActiveAyahJumpHighlightToDom(false);
          scheduleQcfSmartPrefetch(p);
        }
        return true;
      }
      // Attach single generation-guarded upgrade hook for BOTH curr and prev/next slots so fallback ALWAYS upgrades once FontFace loads
      attachQcfUpgradeHook(slotEl || getMushafSlotEl('curr'), p);
    }
  } else if (!readerTajweedMode && !qcfV2Pages && typeof fetch === 'function') {
    const targetPage = p;
    const targetSlot = slotEl || getMushafSlotEl('curr');
    loadBundledQcf().then((pages) => {
      if (pages && !readerTajweedMode && targetSlot && Number(targetSlot.dataset?.page) === targetPage) {
        attachQcfUpgradeHook(targetSlot, targetPage);
      }
    }).catch(() => { });
  }

  // 2. Seamless 15-line UthmanicHafs fallback (for Tajweed Mode, offline uncached pages, or while QCF font loads)
  const pageLines = bundledMushafLines?.[String(p)];
  if (canUse15LineLayout(pageLines, ayahMeta)) {
    sheet.classList.add('is-15line');
    sheet.classList.remove('is-qcf');
    sheet.classList.toggle('has-opening-page', p === 1 || p === 2);
    sheet.innerHTML = build15LineSheetHtml(pageLines, ayahMeta);
    fitMushafToViewport(Boolean(opts.forceFit), slotEl, p);
    if (slotEl) {
      slotEl.dataset.renderSig = sig;
      slotEl.dataset.renderer = 'hafs15';
    }
    if (isCurr) {
      applyActiveAyahJumpHighlightToDom(false);
      if (typeof document !== 'undefined' && document.fonts && typeof document.fonts.check === 'function' && typeof document.fonts.load === 'function') {
        if (!document.fonts.check("1em 'KFGQPC Uthmanic Script HAFS'")) {
          const targetP = p;
          document.fonts.load("1em 'KFGQPC Uthmanic Script HAFS'").then(() => {
            mushafFitCache.clear();
            if (readerPage === targetP && getActiveTabName() === 'mushaf') {
              invalidateMushafNeighbors(true);
            }
          }).catch(() => {});
        }
      }
    }
    return true;
  }

  // 3. Safe fallback: classic continuous flow layout if neither 15-line map is available
  sheet.classList.remove('is-15line', 'is-qcf', 'has-opening-page', 'is-fitting');
  let html = '';
  let lastSurah = null;

  ayahMeta.forEach(m => {
    const a = m.ayah;
    if (a.ayah === 1 && a.surah !== lastSurah) {
      html += `<div class="surah-banner">سورة ${escapeHtml(a.surahName)}</div>`;
      if (a.surah !== 1 && a.surah !== 9) {
        html += `<div class="basmala-line">${adaptUthmanicHafsGlyphsHtml('بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ')}</div>`;
      }
    }
    lastSurah = a.surah;

    if (m.stage === 0) {
      const bodyHtml = attachAyahEndMarker(formatMushafDisplayHtml(escapeHtml(a.text)), m.endMarkerBase);
      html += `<span class="ayah-span ${m.bmClass} ${m.ribbonClass} ${m.activeClass} ${m.playClass} masked-ayah" data-key="${a.key}" data-verse-key="${a.key}" role="button" tabindex="0" onclick="handleReaderAyahClick('${a.key}', event)">${bodyHtml}</span> `;
    } else if (m.stage === 1) {
      const parts = splitFirstTwoWords(a.text);
      const headHtml = formatMushafDisplayHtml(escapeHtml(parts.head));
      const stage1Html = parts.rest
        ? `${headHtml} ${attachMaskedRestWithEndMarker(formatMushafDisplayHtml(escapeHtml(parts.rest)), m.endMarkerBase)}`
        : attachAyahEndMarker(headHtml, m.endMarkerBase);
      html += `<span class="ayah-span ${m.bmClass} ${m.ribbonClass} ${m.activeClass} ${m.playClass} hinted-ayah" data-key="${a.key}" data-verse-key="${a.key}" role="button" tabindex="0" onclick="handleReaderAyahClick('${a.key}', event)">${m.ribbonMark}${stage1Html}</span> `;
    } else {
      const rawInnerHtml = (useTajweed && tjMap[a.key])
        ? repairTajweedCombiningMarksHtml(tjMap[a.key])
        : escapeHtml(a.text);
      const innerHtml = attachAyahEndMarker(formatMushafDisplayHtml(rawInnerHtml), m.endMarkerFull);
      html += `<span class="ayah-span ${m.bmClass} ${m.ribbonClass} ${m.radarClass} ${m.listenerClass} ${m.activeClass} ${m.playClass}" data-key="${a.key}" data-verse-key="${a.key}" role="button" tabindex="0" onclick="handleReaderAyahClick('${a.key}', event)">${m.ribbonMark}${innerHtml}</span> `;
    }
  });

  sheet.innerHTML = html;
  fitMushafToViewport(Boolean(opts.forceFit), slotEl, p);
  if (slotEl) slotEl.dataset.renderSig = sig;
  if (isCurr) applyActiveAyahJumpHighlightToDom(false);
  return true;
}

export function renderReaderSheet(opts = {}) {
  const currSlot = getMushafSlotEl('curr');
  if (!readerPage || !readerAyahs.length) return;
  renderPageIntoSlot(currSlot, readerPage, {
    ayahs: readerAyahs,
    tajweedMap: readerTajweedMap,
    forceFit: Boolean(opts.forceFit)
  });
  if (!opts.skipNeighborWarm) {
    scheduleWarmNeighborSlots(readerPage);
  }
}

export function scheduleWarmNeighborSlots(centerPage = readerPage, onlySlot = null, opts = {}) {
  const cp = Number(centerPage);
  if (!isPageNumber(cp) || !document.getElementById('mushafCarouselTrack')) return;
  const gen = ++_neighborWarmGen;
  const dir = Number(opts.direction || _lastSwipeDirection) < 0 ? -1 : 1;

  const targets = onlySlot === 'next'
    ? [['next', cp + 1]]
    : (onlySlot === 'prev' ? [['prev', cp - 1]] : [['next', cp + 1], ['prev', cp - 1]]);

  const primeTargetShells = () => {
    for (const [slotName, np] of targets) {
      const slotEl = getMushafSlotEl(slotName);
      if (!slotEl) continue;
      if (!isPageNumber(np)) {
        populateSlotChrome(slotEl, null);
        continue;
      }
      const wantSig = computeSlotRenderSignature(np);
      if (slotEl.dataset.renderSig !== wantSig) {
        renderSlotShell(slotEl, np);
      }
    }
  };

  if (!opts.deferShell) {
    primeTargetShells();
  }

  const warmOne = async (slotName, np) => {
    if (!isPageNumber(np) || gen !== _neighborWarmGen || readerPage !== cp) return;
    if (_carouselDragging || _carouselAnimating) {
      queueIdleDeferredWork(() => { warmOne(slotName, np); });
      return;
    }
    const slotEl = getMushafSlotEl(slotName);
    if (!slotEl || slotEl.dataset.slot !== slotName) return;

    const ayahs = getSyncQuranPage(np) || await fetchQuranPage(np).catch(() => null);
    if (!ayahs || !ayahs.length || gen !== _neighborWarmGen || readerPage !== cp) return;
    if (_carouselDragging || _carouselAnimating) {
      queueIdleDeferredWork(() => { warmOne(slotName, np); });
      return;
    }

    const isListener = Boolean(listenerSession && listenerSession.active);
    const needTajweed = Boolean(!isListener && readerTajweedMode && !readerMaskMode);
    let tjMap = needTajweed ? getCachedTajweedMapSync(np) : null;

    // Fast path: if QCF V2 font is already cached on disk (atqin-qcf-v2-fonts-v1), decode & register FontFace BEFORE
    // rendering the neighbor slot so cached pages render QCF V2 on the first pass with zero UthmanicHafs fallback flash!
    if (!readerTajweedMode && qcfV2Pages?.[String(np)] && !isQcfPageFontLoaded(np)) {
      const cachedOnDisk = await hasCachedQcfPageFont(np);
      if (cachedOnDisk && gen === _neighborWarmGen && readerPage === cp && !readerTajweedMode) {
        await ensureQcfPageFont(np, false).catch(() => false);
      }
      if (gen !== _neighborWarmGen || readerPage !== cp) return;
      if (_carouselDragging || _carouselAnimating) {
        queueIdleDeferredWork(() => { warmOne(slotName, np); });
        return;
      }
    }

    const liveSlotNow = getMushafSlotEl(slotName);
    if (liveSlotNow && liveSlotNow.dataset.renderSig !== computeSlotRenderSignature(np, { tajweedMap: tjMap })) {
      renderPageIntoSlot(liveSlotNow, np, { ayahs, tajweedMap: tjMap });
    }

    if (needTajweed && !tjMap) {
      tjMap = await fetchTajweedPage(np).catch(() => null);
      if (tjMap && gen === _neighborWarmGen && readerPage === cp && readerTajweedMode && !readerMaskMode) {
        const applyTj = () => {
          if (gen !== _neighborWarmGen || readerPage !== cp || !readerTajweedMode || readerMaskMode) return;
          const liveSlot = getMushafSlotEl(slotName);
          if (liveSlot && liveSlot.dataset.slot === slotName) renderPageIntoSlot(liveSlot, np, { ayahs, tajweedMap: tjMap });
        };
        if (_carouselDragging || _carouselAnimating) queueIdleDeferredWork(applyTj);
        else applyTj();
      }
    }
  };

  const startWarm = () => {
    if (gen !== _neighborWarmGen || readerPage !== cp) return;
    if (_carouselDragging || _carouselAnimating) {
      queueIdleDeferredWork(startWarm);
      return;
    }
    if (opts.deferShell) primeTargetShells();
    for (const [slotName, np] of targets) {
      warmOne(slotName, np);
    }
    // Keep one extra page ahead in the current swipe direction warmed in QCF_FONT_CACHE (and FontFace if already cached)
    if (!readerTajweedMode && qcfV2Pages) {
      const aheadP = cp + (dir * 2);
      if (isPageNumber(aheadP) && !isQcfPageFontLoaded(aheadP) && qcfV2Pages[String(aheadP)]) {
        getCachedQcfPageSet().then((cached) => {
          if (gen === _neighborWarmGen && readerPage === cp && !readerTajweedMode && cached.has(aheadP) && !_carouselDragging) {
            ensureQcfPageFont(aheadP, false).catch(() => false);
          }
        }).catch(() => { });
      }
    }
  };

  if (opts.immediate) {
    startWarm();
    return;
  }

  // Defer outer-slot DOM build & Auto-Fit cleanly after paint settles (double rAF + short yield)
  const delay = Number.isFinite(opts.delayMs) ? opts.delayMs : 70;
  const runAfterYield = () => {
    if (gen !== _neighborWarmGen || readerPage !== cp) return;
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(() => { startWarm(); }, { timeout: 140 });
    } else {
      startWarm();
    }
  };
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      if (gen !== _neighborWarmGen || readerPage !== cp) return;
      requestAnimationFrame(() => {
        if (gen !== _neighborWarmGen || readerPage !== cp) return;
        setTimeout(runAfterYield, delay);
      });
    });
  } else {
    setTimeout(runAfterYield, delay);
  }
}

function recycleCarouselSlots(delta, targetPage) {
  const track = document.getElementById('mushafCarouselTrack');
  if (!track) return null;
  const oldNext = getMushafSlotEl('next');
  const oldCurr = getMushafSlotEl('curr');
  const oldPrev = getMushafSlotEl('prev');
  const gNext = track.querySelector('.mushaf-spine-gutter[data-gutter="next"]');
  const gPrev = track.querySelector('.mushaf-spine-gutter[data-gutter="prev"]');
  if (!oldNext || !oldCurr || !oldPrev || !gNext || !gPrev) return null;

  let newNext, newCurr, newPrev, recycledSlotName, recycledEl;
  if (delta > 0) {
    newCurr = oldNext;
    newPrev = oldCurr;
    newNext = oldPrev;
    recycledSlotName = 'next';
    recycledEl = newNext;
  } else {
    newCurr = oldPrev;
    newNext = oldCurr;
    newPrev = oldNext;
    recycledSlotName = 'prev';
    recycledEl = newPrev;
  }

  newNext.dataset.slot = 'next';
  newCurr.dataset.slot = 'curr';
  newPrev.dataset.slot = 'prev';
  newNext.classList.remove('is-curr');
  newCurr.classList.add('is-curr');
  newPrev.classList.remove('is-curr');

  // Invalidate recycled outer slot's signature immediately (zero innerHTML / zero reflow on settle)
  recycledEl.dataset.renderSig = '';
  const outerPage = targetPage + delta;
  if (outerPage < 1 || outerPage > 604) {
    recycledEl.dataset.page = '';
  }

  // Promote in one atomic frame: clear animation class & reset transform to 0 without touching will-change
  track.style.transition = 'none';
  track.classList.remove('is-animating');
  track.append(newNext, gNext, newCurr, gPrev, newPrev);
  track.style.transform = 'translate3d(0px, 0, 0)';

  return { newCurr, recycledSlotName };
}

export async function commitCarouselTurn(delta, opts = {}) {
  const clamped = clampCarouselDelta(readerPage, delta);
  if (!clamped) {
    resetCarouselTrackPosition();
    return false;
  }
  // Flush any prior turn's lightweight session/storage hook before starting the next turn (never drops rapid-swipe counts)
  flushPendingTurnSideEffects();
  cancelPostSettleDeferredWork();
  _neighborWarmGen++;

  const prevPage = readerPage;
  const targetP = readerPage + clamped;
  const track = document.getElementById('mushafCarouselTrack');
  const viewport = document.getElementById('mushafCarouselViewport');

  if (!track || !viewport) {
    if (opts.fromListener) return navigateListenerPage(clamped);
    return openPageReader(targetP, null, clamped, { inSessionTurn: Boolean(opts.inSessionTurn) });
  }

  const targetSlotName = clamped > 0 ? 'next' : 'prev';
  const targetSlotEl = getMushafSlotEl(targetSlotName);
  if (targetSlotEl && (Number(targetSlotEl.dataset.page) !== targetP || !targetSlotEl.dataset.renderSig)) {
    const syncAyahs = opts.preloadedAyahs || getSyncQuranPage(targetP);
    if (syncAyahs && syncAyahs.length) {
      renderPageIntoSlot(targetSlotEl, targetP, { ayahs: syncAyahs });
    } else {
      renderSlotShell(targetSlotEl, targetP);
    }
  }

  const settle = () => {
    const t0 = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
    if (_carouselSettleTimer) { clearTimeout(_carouselSettleTimer); _carouselSettleTimer = null; }
    _carouselAnimating = false;
    const settleGen = ++_postSettleGen;

    // 1. ZERO-WORK SLOT PROMOTION ONLY inside transitionend (no outer DOM build, no Auto-Fit, no storage writes)
    const recycled = recycleCarouselSlots(clamped, targetP);
    const newCurr = recycled?.newCurr || getMushafSlotEl('curr');
    const recycledSlotName = recycled?.recycledSlotName || (clamped > 0 ? 'next' : 'prev');

    readerPage = targetP;
    _lastSwipeDirection = clamped;
    readerSelectedKey = null;
    setReaderActiveTjRule(null);
    readerRevealStage = Object.create(null);
    readerMutExpanded = false;
    setReaderTajweedMap(readerTajweedMode ? getCachedTajweedMapSync(targetP) : null);

    const syncAyahs = opts.preloadedAyahs || getSyncQuranPage(targetP);
    if (syncAyahs && syncAyahs.length) {
      readerAyahs = syncAyahs;
    }

    const expectedSig = computeSlotRenderSignature(targetP);
    const currMatches = Boolean(newCurr && newCurr.dataset.renderSig === expectedSig);
    if (currMatches) _carouselPerf.promotedCurrWithoutRefit++;
    else _carouselPerf.promotedCurrWithRefit++;

    const settleMs = Math.round((((typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now()) - t0) * 100) / 100;
    _carouselPerf.lastSettleMs = settleMs;
    _carouselPerf.settleSamples.push(settleMs);
    if (_carouselPerf.settleSamples.length > 30) _carouselPerf.settleSamples.shift();

    // 2. DEFERRED SIDE EFFECTS & OUTER SLOT BUILD (strictly outside transitionend frame, cancellable on rapid swipes)
    let sideEffectsRan = false;
    const runSessionAndStorageSideEffects = () => {
      if (sideEffectsRan) return;
      sideEffectsRan = true;
      if (_pendingTurnSideEffects === runSessionAndStorageSideEffects) _pendingTurnSideEffects = null;
      if (!opts.fromAudio && audioState && audioState.playing) stopAudioPlayback();
      if (!isDemoMode) saveLastReadPage(targetP);
      if (listenerSession.active) {
        recordListenerVisit(listenerSession, targetP);
        syncListenerUI();
      }
      if (!listenerSession.active && !opts.fromAudio) {
        if (readingSession.active) {
          onReadingSessionPageVisited(targetP, { prevPage, isSequentialTurn: true });
        }
        if (kahfSession.active) {
          onKahfSessionPageVisited(targetP, { prevPage, isSequentialTurn: true });
        }
      }
    };
    _pendingTurnSideEffects = runSessionAndStorageSideEffects;

    const runDeferredPostSettle = async () => {
      runSessionAndStorageSideEffects();
      clearAyahJumpHighlight();
      clearOffscreenSlotHighlights();

      if (readerMutSheetOpen) closeReaderMutSheet();
      hideAyahEditorBox(true);
      const tjBox = document.getElementById('tajweedExplainContainer');
      if (tjBox && tjBox.classList.contains('sheet-open')) { tjBox.innerHTML = ''; tjBox.classList.remove('sheet-open'); }
      document.getElementById('readerSheetBackdrop')?.classList.remove('open');

      if (!syncAyahs || !syncAyahs.length) {
        const fetched = await fetchQuranPage(targetP).catch(() => null);
        if (settleGen !== _postSettleGen || readerPage !== targetP) return;
        if (fetched && fetched.length) readerAyahs = fetched;
      }

      syncReaderHeader();
      syncTajweedUI();
      renderReaderMutBar();
      if (audioState.barOpen && !opts.fromAudio) syncAudioRangeSelectors(false);
      if (isMushafDrawerVisible()) {
        if (dirtyTabs.drawerDataDirty || !document.getElementById('mushafGrid')?.children?.length) renderMushaf();
        else updateDrawerCurrentRowHighlight(targetP);
      } else {
        dirtyTabs.drawerCurrentOnly = true;
      }
      if (typeof syncLayerInertState === 'function') syncLayerInertState();
      syncWakeLock();

      if (!currMatches) {
        renderReaderSheet({ skipNeighborWarm: true });
      } else if (!readerTajweedMode) {
        if (qcfV2Pages?.[String(targetP)] && !isQcfPageFontLoaded(targetP)) {
          attachQcfUpgradeHook(getMushafSlotEl('curr'), targetP);
        }
        scheduleQcfSmartPrefetch(targetP, clamped);
      }

      if (opts.fromAudio) {
        updatePlayingAyahHighlight();
      }
      if (readerTajweedMode && !readerTajweedMap && !listenerSession.active) {
        loadTajweedForCurrentPage(true);
      }

      // Flush any QCF upgrade callbacks that queued while dragging/animating
      flushIdleDeferredWork();

      // Build ONLY the single recycled outer slot (p±2) after post-settle frame yields
      scheduleWarmNeighborSlots(targetP, recycledSlotName, { deferShell: true, immediate: true, direction: clamped });
    };

    scheduleAfterPaintIdle(
      settleGen,
      () => readerPage === targetP,
      () => { runDeferredPostSettle(); },
      (prefersReducedMotionNow() || opts.instant) ? 16 : 70
    );
  };

  if (prefersReducedMotionNow() || opts.instant) {
    resetCarouselTrackPosition();
    settle();
    return true;
  }

  _carouselAnimating = true;
  const stepPx = (viewport.clientWidth || window.innerWidth || 360) + CAROUSEL_SPINE_PX;
  const targetX = clamped > 0 ? stepPx : -stepPx;
  let settled = false;
  const finishOnce = () => {
    if (settled) return;
    settled = true;
    track.removeEventListener('transitionend', onEnd);
    settle();
  };
  const onEnd = (ev) => {
    if (ev && ev.target !== track) return;
    finishOnce();
  };
  track.addEventListener('transitionend', onEnd);
  track.style.transition = '';
  track.classList.add('is-animating');
  track.style.transform = `translate3d(${targetX}px, 0, 0)`;
  _carouselSettleTimer = setTimeout(finishOnce, 290);
  return true;
}

function isOffscreenSlotEvent(ev) {
  const sn = ev?.target?.closest?.('.mushaf-slot')?.dataset?.slot;
  return Boolean(sn && sn !== 'curr');
}

export function handleReaderAyahClick(key, ev, fromKeyboard = false) {
  if (!fromKeyboard && Date.now() < _readerSuppressClickUntil) return;
  if (isOffscreenSlotEvent(ev)) return;
  clearAyahJumpHighlight();

  if (readerMaskMode) {
    const stage = readerRevealStage[key] || 0;
    if (stage === 0) {
      const ayahObj = findReaderAyahObj(key);
      const parts = splitFirstTwoWords(ayahObj ? ayahObj.text : '');
      readerRevealStage[key] = parts.rest ? 1 : 2;
      haptic(8);
      renderReaderSheet({ skipNeighborWarm: true });
      return;
    }
    if (stage === 1) {
      readerRevealStage[key] = 2;
      haptic(8);
      renderReaderSheet({ skipNeighborWarm: true });
      return;
    }
  }

  if (listenerSession.active) {
    resetListenerCancelConfirm();
    const ayahObj = findReaderAyahObj(key);
    if (!ayahObj) return;
    toggleListenerAyahMark(listenerSession, readerPage, ayahObj);
    haptic(15);
    syncListenerUI();
    renderReaderSheet({ skipNeighborWarm: true });
    return;
  }
  // Tap-to-explain when Tajweed mode is active and user tapped a highlighted rule
  if (readerTajweedMode && !readerMaskMode && ev && ev.target) {
    const tjEl = ev.target.closest('tajweed');
    if (tjEl) {
      const ruleKey = tjEl.dataset.tj || normalizeTajweedClass(tjEl.getAttribute('class'));
      const activeFilter = state.settings.tajweedFilter || 'all';
      if (ruleKey && doesRuleMatchFilter(ruleKey, activeFilter)) {
        const ayahObj = findReaderAyahObj(key);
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

function updateActiveAyahHighlight(nextKey) {
  if (typeof document !== 'undefined') {
    document.querySelectorAll('.mushaf-slot-sheet .ayah-span.active-ayah, #mushafSheet .ayah-span.active-ayah').forEach((el) => {
      if (el.dataset.key !== nextKey || el.closest?.('.mushaf-slot')?.dataset?.slot !== 'curr') {
        el.classList.remove('active-ayah');
      }
    });
  }
  const sheet = getMushafSheetEl('curr');
  if (!sheet) return;
  if (nextKey && !listenerSession.active) {
    const escapedKey = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(nextKey) : nextKey;
    const targetEls = sheet.querySelectorAll(`.ayah-span[data-key="${escapedKey}"]`);
    for (let i = 0; i < targetEls.length; i++) {
      targetEls[i].classList.add('active-ayah');
    }
  }
}

export function selectReaderAyah(key, forcedReason = null, forcedTjType = '') {
  clearAyahJumpHighlight();
  closeTajweedExplain();
  if (readerToolsOpen) closeReaderToolsSheet();
  if (!isDesktopDrawerMode() && readerMobileTray) closeMobileReaderTray();
  readerSelectedKey = key;
  readerMutLinkTwin = null;
  readerMutLinkSearchText = '';
  readerMutLinkManualOpen = false;
  const ayahObj = readerAyahs.find(a => a.key === key) || findOfflineAyahByKey(key);
  if (!ayahObj) return;
  const existing = state.ayahBookmarks[key];
  readerSelectedReason = forcedReason || (existing ? existing.reason : 'forget');
  if (forcedTjType && Object.prototype.hasOwnProperty.call(getTajweedSubtypes(), forcedTjType)) {
    readerSelectedTajweedType = forcedTjType;
  } else {
    readerSelectedTajweedType = (existing && existing.reason === 'tajweed') ? (existing.tajweedType || '') : '';
  }
  updateActiveAyahHighlight(key);
  renderAyahEditor(ayahObj, existing);
}

export function onMutLinkSearchInput(val) {
  readerMutLinkSearchText = val;
  clearTimeout(_mutLinkSearchTimer);
  _mutLinkSearchTimer = setTimeout(async () => {
    await loadBundledMushaf().catch(() => { });
    renderMutLinkResults();
  }, 110);
}

export function renderMutLinkResults() {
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
      <span class="mut-link-sug-text">${formatUthmaniHtml(m.text)}</span>
    </button>
  `).join('');
}

export async function pickMutLinkTwin(key) {
  await loadBundledMushaf().catch(() => { });
  const found = findOfflineAyahByKey(key);
  if (!found) return showToast('تعذر العثور على الآية المختارة');
  if (found.key === readerSelectedKey) return showToast('اختر آية مختلفة عن الآية الحالية');
  readerMutLinkTwin = found;
  readerMutLinkSearchText = '';
  const ayahObj = findReaderAyahObj(readerSelectedKey);
  if (!ayahObj) return;
  const existing = state.ayahBookmarks[readerSelectedKey];
  renderAyahEditor(ayahObj, existing, { preserveNoteInput: true, skipRadarUpdate: true });
}

export function clearMutLinkTwin() {
  readerMutLinkTwin = null;
  const ayahObj = findReaderAyahObj(readerSelectedKey);
  if (!ayahObj) return;
  const existing = state.ayahBookmarks[readerSelectedKey];
  renderAyahEditor(ayahObj, existing, { preserveNoteInput: true, skipRadarUpdate: true });
}

export function toggleMutLinkManual() {
  readerMutLinkManualOpen = !readerMutLinkManualOpen;
  const ayahObj = findReaderAyahObj(readerSelectedKey);
  if (!ayahObj) return;
  const existing = state.ayahBookmarks[readerSelectedKey];
  renderAyahEditor(ayahObj, existing, { preserveNoteInput: true, skipRadarUpdate: true });
}

export async function pickMutLinkManual() {
  const s = Number(document.getElementById('mutLinkSurahSelect')?.value || 0);
  const a = Number(document.getElementById('mutLinkAyahInput')?.value || 0);
  if (!s || !a) return showToast('أدخل السورة ورقم الآية أولاً');
  await loadBundledMushaf().catch(() => { });
  const found = findOfflineAyahByKey(`${s}:${a}`);
  if (!found) return showToast('رقم الآية غير موجود في هذه السورة');
  pickMutLinkTwin(found.key);
}

let _aeDom = null;
let _aeCurrentAyah = null;
let _aeRenderedQuoteKey = '';
let _aeOpenRafId = 0;
let _aeAnimEndTimer = 0;

function clearAyahEditorAnimating(box) {
  if (_aeAnimEndTimer) {
    clearTimeout(_aeAnimEndTimer);
    _aeAnimEndTimer = 0;
  }
  box?.classList?.remove('sheet-animating');
}

function scheduleAyahEditorAnimatingCleanup(box, resetScrollAfter = false) {
  if (!box) return;
  if (_aeAnimEndTimer) clearTimeout(_aeAnimEndTimer);
  _aeAnimEndTimer = setTimeout(() => {
    _aeAnimEndTimer = 0;
    box.classList.remove('sheet-animating');
    if (resetScrollAfter && !box.classList.contains('sheet-open')) {
      box.scrollTop = 0;
    }
  }, 260);
}

function ensureAyahEditorShell(box) {
  if (!box || typeof box.querySelector !== 'function') return null;
  if (_aeDom && _aeDom.root === box && box.firstElementChild) return _aeDom;

  const reasonsHtml = Object.entries(getBookmarkReasons()).map(([k, info]) =>
    `<button type="button" class="reason-chip" data-reason="${escapeAttr(k)}">${escapeHtml(info.label)}</button>`
  ).join('');
  const tjSubtypesHtml = Object.entries(getTajweedSubtypes()).map(([k, lbl]) =>
    `<button type="button" class="reason-chip" data-tj-sub="${escapeAttr(k)}">${escapeHtml(lbl)}</button>`
  ).join('');

  box.innerHTML = `
    <div class="ayah-editor-card">
      <div class="ayah-editor-head">
        <div class="sheet-grab-zone sheet-grab-inline" aria-hidden="true"><span class="sheet-grab-pill"></span></div>
        <div id="aeTitle" style="font-weight:800;font-size:0.92rem;min-width:0;"></div>
        <div class="ayah-editor-quick-actions">
          <button type="button" class="btn btn-outline btn-sm" id="aeLiveAyahBtn">أعمل بها اليوم</button>
          <button type="button" class="btn btn-outline btn-sm" id="btnReadingRibbonToggle">فاصل وصلتُ هنا</button>
          <button type="button" class="btn btn-gold btn-sm" id="aeTafsirBtn">التفسير</button>
          <button type="button" class="btn btn-soft btn-sm" id="aePlayBtn">▶ سماع</button>
          <button type="button" class="btn btn-outline btn-sm" id="btnCopyAyah">نسخ</button>
          <button type="button" class="close-btn" id="aeCloseBtn" aria-label="إغلاق تفاصيل الآية">×</button>
        </div>
      </div>
      <div class="ayah-audio-row">
        <select id="ayahReciterSelect" class="audio-select ayah-reciter-select" aria-label="اختيار القارئ">${buildReciterOptionsHtml()}</select>
      </div>
      <div id="ayahEditorRadarSlot">
        <button type="button" class="ayah-radar-entry-btn" id="ayahEditorRadarBtn" hidden>
          <span class="ae-radar-lbl"></span>
          <span aria-hidden="true">←</span>
        </button>
      </div>
      <div class="ayah-quote" id="aeQuote"><span id="aeQuoteText"></span> <span class="ayah-end" id="aeQuoteNum"></span></div>
      <div style="font-size:0.78rem;font-weight:700;color:var(--muted);margin-top:8px;">سبب التحديد:</div>
      <div class="reason-chips" id="aeReasonChips">${reasonsHtml}</div>
      <div class="tj-subtype-wrap" id="aeTjSubtypeWrap" hidden>
        <div style="font-size:0.74rem;font-weight:700;color:var(--muted);margin-bottom:6px;">نوع الخطأ التجويدي (اختياري — يُحسب في تقريرك):</div>
        <div class="reason-chips" id="aeTjSubtypeChips" style="margin:0;">${tjSubtypesHtml}</div>
      </div>
      <div id="aeMutLinkSlot" hidden></div>
      <input type="text" id="bmNoteInput" class="input" aria-label="ملاحظة سريعة للآية" style="width:100%;margin-bottom:10px;" placeholder="ملاحظة سريعة (مثلاً: نهاية الآية عليماً حكيماً، أو أخلطها مع...)" />
      <div class="actions-row">
        <button type="button" class="btn btn-primary btn-sm" id="aeSaveBtn">حفظ العلامة</button>
        <button type="button" class="btn btn-soft btn-sm" id="aeRehideBtn" hidden>إخفاء هذه الآية مجدداً</button>
        <button type="button" class="btn btn-danger btn-sm" id="aeRemoveBtn" hidden>إزالة العلامة</button>
      </div>
    </div>
  `;

  const dom = {
    root: box,
    titleEl: box.querySelector('#aeTitle'),
    liveAyahBtn: box.querySelector('#aeLiveAyahBtn'),
    ribbonBtn: box.querySelector('#btnReadingRibbonToggle'),
    tafsirBtn: box.querySelector('#aeTafsirBtn'),
    playBtn: box.querySelector('#aePlayBtn'),
    copyBtn: box.querySelector('#btnCopyAyah'),
    closeBtn: box.querySelector('#aeCloseBtn'),
    reciterSel: box.querySelector('#ayahReciterSelect'),
    radarBtn: box.querySelector('#ayahEditorRadarBtn'),
    quoteText: box.querySelector('#aeQuoteText'),
    quoteNum: box.querySelector('#aeQuoteNum'),
    reasonBtns: [...box.querySelectorAll('#aeReasonChips .reason-chip')],
    tjWrap: box.querySelector('#aeTjSubtypeWrap'),
    tjBtns: [...box.querySelectorAll('#aeTjSubtypeChips .reason-chip')],
    mutSlot: box.querySelector('#aeMutLinkSlot'),
    noteInput: box.querySelector('#bmNoteInput'),
    saveBtn: box.querySelector('#aeSaveBtn'),
    rehideBtn: box.querySelector('#aeRehideBtn'),
    removeBtn: box.querySelector('#aeRemoveBtn')
  };

  dom.liveAyahBtn?.addEventListener('click', () => {
    if (_aeCurrentAyah && readerPage) {
      mushafDeps.promoteAyahToLivingFromMushaf(Number(_aeCurrentAyah.surah), Number(_aeCurrentAyah.ayah), Number(readerPage));
    }
  });
  dom.ribbonBtn?.addEventListener('click', () => {
    if (_aeCurrentAyah?.key) toggleReadingRibbon(_aeCurrentAyah.key);
  });
  dom.tafsirBtn?.addEventListener('click', () => {
    if (_aeCurrentAyah) showTafsir(_aeCurrentAyah.key, Number(_aeCurrentAyah.surah), Number(_aeCurrentAyah.ayah));
  });
  dom.playBtn?.addEventListener('click', () => {
    if (_aeCurrentAyah) playSingleAyah(_aeCurrentAyah.surah, _aeCurrentAyah.ayah, _aeCurrentAyah.key, true);
  });
  dom.copyBtn?.addEventListener('click', () => {
    if (_aeCurrentAyah?.key) copyReaderAyah(_aeCurrentAyah.key);
  });
  dom.closeBtn?.addEventListener('click', () => closeAyahEditor());
  dom.reciterSel?.addEventListener('change', (e) => changeReciter(e.target.value));
  dom.radarBtn?.addEventListener('click', () => {
    const k = dom.radarBtn.dataset.ayahKey || readerSelectedKey;
    closeAyahEditor();
    if (k) openRadarDiffModal(k);
  });
  dom.reasonBtns.forEach(btn => {
    btn.addEventListener('click', () => pickBookmarkReason(btn.dataset.reason));
  });
  dom.tjBtns.forEach(btn => {
    btn.addEventListener('click', () => pickTajweedSubtype(btn.dataset.tjSub));
  });
  dom.saveBtn?.addEventListener('click', () => saveCurrentAyahBookmark());
  dom.rehideBtn?.addEventListener('click', () => {
    if (_aeCurrentAyah?.key) rehideReaderAyah(_aeCurrentAyah.key);
  });
  dom.removeBtn?.addEventListener('click', () => removeCurrentAyahBookmark());

  box.addEventListener('transitionend', (ev) => {
    if (ev.target !== box || ev.propertyName !== 'transform') return;
    clearAyahEditorAnimating(box);
    if (!box.classList.contains('sheet-open')) box.scrollTop = 0;
  });

  _aeDom = dom;
  return dom;
}

export function prewarmAyahEditor() {
  const box = document.getElementById('ayahEditorContainer');
  if (!box || box.classList.contains('sheet-open')) return;
  ensureAyahEditorShell(box);
}

function renderAyahEditorMutPanel(dom, ayahObj) {
  if (!dom?.mutSlot) return;
  if (readerSelectedReason !== 'mutashabih') {
    if (!dom.mutSlot.hidden) {
      dom.mutSlot.hidden = true;
      dom.mutSlot.innerHTML = '';
    }
    return;
  }
  const existingLinkedMuts = state.mutashabihat.filter(m => m.ayah1Key === ayahObj.key || m.ayah2Key === ayahObj.key);
  dom.mutSlot.innerHTML = `
    <div class="mut-link-panel">
      <div class="mut-link-head">
        <span>⇄ ربط بآية متشابهة (اختياري)</span>
        <button type="button" class="qf-link-btn" style="min-height:30px;padding:2px 4px;" onclick="toggleMutLinkManual()">${readerMutLinkManualOpen ? 'بحث بالكلمة' : 'اختيار بالسورة والآية'}</button>
      </div>
      ${readerMutLinkTwin ? `
        <div class="mut-twin-pill">
          <div class="mut-twin-pill-info">
            <div class="mut-twin-pill-title">سورة ${escapeHtml(readerMutLinkTwin.surahName)} · آية ${readerMutLinkTwin.ayah} (ص ${readerMutLinkTwin.page})</div>
            <div class="mut-twin-pill-snippet">${formatUthmaniHtml(readerMutLinkTwin.text)}</div>
          </div>
          <button type="button" class="close-btn" style="width:32px;height:32px;" onclick="clearMutLinkTwin()" aria-label="إلغاء الآية المختارة">×</button>
        </div>
      ` : (readerMutLinkManualOpen ? `
        <div class="mut-link-manual-row">
          <select id="mutLinkSurahSelect" class="select" aria-label="اختر سورة الآية المتشابهة">
            ${getSurahsTable().map(s => `<option value="${s.id}">${s.id}. ${s.name}</option>`).join('')}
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
                <button type="button" class="btn btn-outline btn-sm" onclick="openReaderMutCompareFromEditor()">مقارنة</button>
              </div>
            `;
  }).join('')}
        </div>
      ` : ''}
    </div>
  `;
  dom.mutSlot.hidden = false;
  if (readerMutLinkSearchText.trim().length >= 2) {
    renderMutLinkResults();
  }
}

function hideAyahEditorBox(instant = false) {
  if (_aeOpenRafId && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(_aeOpenRafId);
    _aeOpenRafId = 0;
  }
  const box = document.getElementById('ayahEditorContainer');
  if (!box) return;
  const wasOpen = box.classList.contains('sheet-open');
  if (!instant && wasOpen) {
    box.classList.add('sheet-animating');
    scheduleAyahEditorAnimatingCleanup(box, true);
  } else {
    clearAyahEditorAnimating(box);
  }
  if (document.activeElement && box.contains(document.activeElement)) {
    try { document.activeElement.blur(); } catch {}
  }
  box.classList.remove('sheet-open');
  box.inert = true;
  box.setAttribute('aria-hidden', 'true');
  if (instant && wasOpen) box.scrollTop = 0;
}

export function renderAyahEditor(ayahObj, existing, options = {}) {
  const box = document.getElementById('ayahEditorContainer');
  if (!box || !ayahObj) return;
  const dom = ensureAyahEditorShell(box);
  if (!dom) return;

  _aeCurrentAyah = ayahObj;
  const isRibbonHere = Boolean(state.readingRibbon && state.readingRibbon.ayahKey === ayahObj.key);
  const titleStr = `سورة ${ayahObj.surahName} · آية ${ayahObj.ayah}`;
  if (dom.titleEl.textContent !== titleStr) dom.titleEl.textContent = titleStr;

  if (dom.ribbonBtn) {
    dom.ribbonBtn.className = `btn ${isRibbonHere ? 'btn-primary' : 'btn-outline'} btn-sm`;
    dom.ribbonBtn.textContent = isRibbonHere ? 'إزالة الفاصل' : 'فاصل وصلتُ هنا';
  }

  if (dom.reciterSel) {
    const activeReciter = getActiveReciter();
    if (dom.reciterSel.value !== activeReciter) dom.reciterSel.value = activeReciter;
  }

  if (_aeRenderedQuoteKey !== ayahObj.key) {
    _aeRenderedQuoteKey = ayahObj.key;
    if (dom.quoteText) dom.quoteText.textContent = adaptUthmanicHafsGlyphsHtml(ayahObj.text);
    if (dom.quoteNum) dom.quoteNum.textContent = `﴿${toArabicIndic(ayahObj.ayah)}﴾`;
  }

  for (let i = 0; i < dom.reasonBtns.length; i++) {
    const b = dom.reasonBtns[i];
    b.classList.toggle('selected', b.dataset.reason === readerSelectedReason);
  }

  if (dom.tjWrap) {
    const showTj = readerSelectedReason === 'tajweed';
    dom.tjWrap.hidden = !showTj;
    if (showTj) {
      for (let i = 0; i < dom.tjBtns.length; i++) {
        const b = dom.tjBtns[i];
        b.classList.toggle('selected', b.dataset.tjSub === readerSelectedTajweedType);
      }
    }
  }

  renderAyahEditorMutPanel(dom, ayahObj);

  if (dom.noteInput && !options.preserveNoteInput) {
    const nextNote = existing?.note || '';
    if (dom.noteInput.value !== nextNote) dom.noteInput.value = nextNote;
  }

  const hasSavedBookmark = Boolean(state.ayahBookmarks[ayahObj.key]);
  if (dom.saveBtn) dom.saveBtn.textContent = hasSavedBookmark ? 'تحديث العلامة' : 'حفظ العلامة';
  if (dom.rehideBtn) dom.rehideBtn.hidden = !readerMaskMode;
  if (dom.removeBtn) dom.removeBtn.hidden = !hasSavedBookmark;

  if (!options.skipRadarUpdate) {
    populateAyahEditorRadarSlot(ayahObj.key);
  }

  const alreadyOpen = box.classList.contains('sheet-open');
  if (!alreadyOpen) {
    if (_aeOpenRafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(_aeOpenRafId);
      _aeOpenRafId = 0;
    }
    const commitOpen = () => {
      _aeOpenRafId = 0;
      if (readerSelectedKey !== ayahObj.key) return;
      box.inert = false;
      box.removeAttribute('aria-hidden');
      box.classList.add('sheet-animating', 'sheet-open');
      scheduleAyahEditorAnimatingCleanup(box, false);
      syncReaderSheetBackdrop();
      syncAudioBarUI();
    };
    if (typeof requestAnimationFrame === 'function') {
      _aeOpenRafId = requestAnimationFrame(commitOpen);
    } else {
      commitOpen();
    }
  } else {
    syncReaderSheetBackdrop();
  }
}

export function copyReaderAyah(key) {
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

export function fallbackCopyText(text, successMsg = 'تم النسخ ✓') {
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

export function pickBookmarkReason(r) {
  readerSelectedReason = r;
  if (r !== 'tajweed') readerSelectedTajweedType = '';
  if (r === 'mutashabih') loadBundledMushaf().catch(() => { });
  const ayahObj = findReaderAyahObj(readerSelectedKey);
  if (!ayahObj) return;
  const existing = state.ayahBookmarks[readerSelectedKey];
  renderAyahEditor(ayahObj, existing, { preserveNoteInput: true, skipRadarUpdate: true });
}

export function pickTajweedSubtype(sub) {
  readerSelectedTajweedType = readerSelectedTajweedType === sub ? '' : sub;
  const ayahObj = findReaderAyahObj(readerSelectedKey);
  if (!ayahObj) return;
  const existing = state.ayahBookmarks[readerSelectedKey];
  renderAyahEditor(ayahObj, existing, { preserveNoteInput: true, skipRadarUpdate: true });
}

export function saveCurrentAyahBookmark() {
  const ayahObj = findReaderAyahObj(readerSelectedKey);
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
  bumpMushafModeEpoch();
  renderReaderSheet();
  renderReaderMutBar();
  renderGlobalStats();
  if (mushafDeps.getActiveUnit()) mushafDeps.renderUnitModal();
  showToast(linkedPair ? 'تم حفظ العلامة وربط المتشابه ✓' : `تم حفظ علامة على ${ayahObj.surahName} (${ayahObj.ayah})`);
  closeAyahEditor();
}

export function removeCurrentAyahBookmark() {
  if (!readerSelectedKey) return;
  const before = JSON.stringify(state);
  delete state.ayahBookmarks[readerSelectedKey];
  saveState();
  bumpMushafModeEpoch();
  renderReaderSheet();
  renderGlobalStats();
  if (mushafDeps.getActiveUnit()) mushafDeps.renderUnitModal();
  toastWithUndo('تمت إزالة العلامة', before);
  closeAyahEditor();
}

// تفسير السعدي من Quran.com (رقم 91) — نافذة مستقلة برأس ثابت وزر إغلاق ظاهر دائماً
const tafsirMemory = new Map();

export function closeTafsirModal() {
  tafsirReqId++;
  const modal = document.getElementById('tafsirModal');
  if (modal) modal.classList.remove('open');
}

export async function showTafsir(key, surah, ayah) {
  const modal = document.getElementById('tafsirModal');
  const subEl = document.getElementById('tafsirModalSub');
  const quoteEl = document.getElementById('tafsirAyahQuote');
  const contentEl = document.getElementById('tafsirModalContent');
  const bodyEl = document.getElementById('tafsirModalBody');
  if (!modal || !contentEl) return;

  const reqId = ++tafsirReqId;
  const ayahObj = findReaderAyahObj(key) || state.ayahBookmarks[key];
  const sName = ayahObj?.surahName || getSurahName(surah);

  if (subEl) subEl.textContent = `سورة ${sName} — آية ${ayah}`;
  if (quoteEl) {
    quoteEl.style.display = ayahObj?.text ? 'block' : 'none';
    if (ayahObj?.text) quoteEl.innerHTML = `${formatUthmaniHtml(ayahObj.text)} <span class="ayah-end">﴿${toArabicIndic(ayah)}﴾</span>`;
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

export function openReaderMutCompareFromEditor() {
  closeAyahEditor();
  if (!isDesktopDrawerMode()) {
    openReaderMutSheet();
    return;
  }
  readerMutExpanded = true;
  renderReaderMutBar();
  fitMushafToViewport(true);
  document.getElementById('readerMutBar')?.scrollIntoView({ block: 'nearest' });
}

export function rehideReaderAyah(key) {
  if (!key || !readerMaskMode) return;
  readerRevealStage[key] = 0;
  haptic(8);
  renderReaderSheet();
  closeAyahEditor();
}

export function closeAyahEditor() {
  readerSelectedKey = null;
  hideAyahEditorBox(false);
  updateActiveAyahHighlight(null);
  syncReaderSheetBackdrop();
  syncAudioBarUI();
}


// Mobile Mushaf Gestures: GPU 3-Slot RTL Carousel Swipe + Long-Press (~400ms) Ayah Editor + Canvas Tap-to-Toggle HUD
let _mushafGesturesBound = false;
export function bindMushafTouchGestures() {
  if (_mushafGesturesBound || typeof document === 'undefined') return;
  _mushafGesturesBound = true;
  const body = document.getElementById('readerBody');
  const viewport = document.getElementById('mushafCarouselViewport');
  const track = document.getElementById('mushafCarouselTrack');
  const editorBox = document.getElementById('ayahEditorContainer');
  const sheetBackdrop = document.getElementById('readerSheetBackdrop');
  if (!body || (!viewport && !getMushafSheetEl('curr'))) return;

  let startX = 0, startY = 0, lastX = 0, lastT = 0, vx = 0;
  let tracking = false, isTouchGesture = false, moved = false;
  let dragAxis = null; // null | 'x' | 'y'
  let currentDx = 0;
  let checkedNeighborDir = 0;
  let longPressTimer = null, shieldTimer = null, snapTimer = null;

  function clearNativeSelection() {
    try { window.getSelection?.()?.removeAllRanges?.(); } catch { }
  }

  function releaseEditorShield() {
    if (shieldTimer) { clearTimeout(shieldTimer); shieldTimer = null; }
    editorBox?.classList.remove('long-press-shield');
    sheetBackdrop?.classList.remove('long-press-shield');
  }

  function clearLongPress() {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  }

  function isExcludedSwipeTarget(target) {
    if (!target || typeof target.closest !== 'function') return false;
    if (target.closest(
      '.tajweed-bar, #tajweedBar, .tajweed-pills, .tajweed-pill, ' +
      '#audioBar, .audio-bar, #audioMiniBar, .audio-mini-bar, ' +
      '#listenerTopBar, #listenerBottomNav, .listener-top-bar, .listener-bottom-nav, .listener-helper, ' +
      '.reader-mut-bar, .first-hint, #readerReturnBar, #wirdSessionBar, #readingWirdSessionBar, #kahfSessionBar, ' +
      '#ayahEditorContainer, #tajweedExplainContainer, #readerToolsSheet, #readerMutSheet, .reader-bottom-sheet, ' +
      '.modal, input, textarea, select'
    )) {
      return true;
    }
    let cur = target;
    while (cur && cur !== body && cur !== viewport && cur !== document.body) {
      if (cur.scrollWidth > cur.clientWidth + 2) {
        const ox = typeof getComputedStyle === 'function' ? getComputedStyle(cur).overflowX : '';
        if (ox === 'auto' || ox === 'scroll') return true;
      }
      cur = cur.parentElement;
    }
    return false;
  }

  function ensureDragNeighborParity(delta) {
    if (!track || !delta || delta === checkedNeighborDir) return;
    checkedNeighborDir = delta;
    const clamped = clampCarouselDelta(readerPage, delta);
    if (!clamped) return;
    const np = readerPage + clamped;
    const slotName = clamped > 0 ? 'next' : 'prev';
    const neighborEl = getMushafSlotEl(slotName);
    if (!neighborEl) return;
    const wantSig = computeSlotRenderSignature(np);
    if (neighborEl.dataset.renderSig !== wantSig) {
      const syncAyahs = getSyncQuranPage(np);
      const isListener = Boolean(listenerSession && listenerSession.active);
      const needTj = Boolean(!isListener && readerTajweedMode && !readerMaskMode);
      const syncTj = needTj ? getCachedTajweedMapSync(np) : null;
      if (syncAyahs && syncAyahs.length && (!needTj || syncTj)) {
        renderPageIntoSlot(neighborEl, np, { ayahs: syncAyahs, tajweedMap: syncTj });
      } else {
        renderSlotShell(neighborEl, np);
      }
    }
  }

  function snapCarouselBack() {
    if (!track) return;
    if (snapTimer) { clearTimeout(snapTimer); snapTimer = null; }
    if (prefersReducedMotionNow()) {
      resetCarouselTrackPosition();
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      if (snapTimer) { clearTimeout(snapTimer); snapTimer = null; }
      track.removeEventListener('transitionend', onEnd);
      track.classList.remove('is-animating');
      track.style.transition = '';
      track.style.transform = 'translate3d(0px, 0, 0)';
      flushIdleDeferredWork();
    };
    const onEnd = (ev) => {
      if (ev && ev.target !== track) return;
      finish();
    };
    track.addEventListener('transitionend', onEnd);
    track.style.transition = '';
    track.classList.add('is-animating');
    track.style.transform = 'translate3d(0px, 0, 0)';
    snapTimer = setTimeout(finish, 270);
  }

  function startGesture(clientX, clientY, target, isTouch) {
    if (!readerPage || _carouselAnimating) return;
    if (getActiveTopDialog()) return;
    if (isExcludedSwipeTarget(target)) {
      tracking = false;
      moved = false;
      dragAxis = null;
      clearLongPress();
      return;
    }
    if (snapTimer) { clearTimeout(snapTimer); snapTimer = null; }
    startX = clientX;
    startY = clientY;
    lastX = clientX;
    lastT = Date.now();
    vx = 0;
    currentDx = 0;
    checkedNeighborDir = 0;
    tracking = true;
    isTouchGesture = Boolean(isTouch);
    moved = false;
    dragAxis = null;
    clearLongPress();

    // Long-press (~400ms) on any ayah in normal mobile mode opens #ayahEditor
    if (!isDesktopDrawerMode() && !listenerSession.active && !readerMaskMode && !getActiveTopDialog()) {
      const ayahEl = target?.closest?.('.ayah-span');
      const key = ayahEl?.dataset?.key;
      if (key && !target.closest('.ayah-end')) {
        longPressTimer = setTimeout(() => {
          longPressTimer = null;
          if (!tracking || moved || dragAxis) return;
          _readerSuppressClickUntil = Date.now() + 550;
          clearNativeSelection();
          haptic(12);
          editorBox?.classList.add('long-press-shield');
          sheetBackdrop?.classList.add('long-press-shield');
          if (shieldTimer) clearTimeout(shieldTimer);
          shieldTimer = setTimeout(releaseEditorShield, 420);
          selectReaderAyah(key);
          clearNativeSelection();
        }, 400);
      }
    }
  }

  function moveGesture(clientX, clientY, rawEvent) {
    if (!tracking) return;
    const dx = clientX - startX;
    const dy = clientY - startY;
    const dist = Math.hypot(dx, dy);
    if (dist > 10) {
      moved = true;
      clearLongPress();
    }

    if (!isTouchGesture || !track || !viewport || isDesktopDrawerMode()) return;

    if (!dragAxis) {
      if (dist < 7) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.15) {
        dragAxis = 'x';
        _carouselDragging = true;
        clearLongPress();
        clearNativeSelection();
        // Dismiss floating Tajweed tooltip or Ayah editor cleanly when a page swipe begins
        if (readerActiveTjRule) closeTajweedExplain();
        if (readerSelectedKey) closeAyahEditor();
        track.classList.remove('is-animating');
        track.style.transition = 'none';
      } else {
        dragAxis = 'y';
        tracking = false;
        clearLongPress();
        return;
      }
    }

    if (dragAxis === 'x') {
      if (rawEvent && typeof rawEvent.preventDefault === 'function' && rawEvent.cancelable) {
        rawEvent.preventDefault();
      }
      const now = Date.now();
      const dt = Math.max(1, now - lastT);
      const instantVx = (clientX - lastX) / dt;
      vx = vx * 0.35 + instantVx * 0.65;
      lastX = clientX;
      lastT = now;

      const delta = dx > 0 ? 1 : -1;
      ensureDragNeighborParity(delta);

      const vw = viewport.clientWidth || window.innerWidth || 360;
      const stepPx = vw + CAROUSEL_SPINE_PX;
      let effectiveDx = dx;
      if ((readerPage <= 1 && dx < 0) || (readerPage >= 604 && dx > 0)) {
        // Subtle elastic rubber-band resistance at Mushaf boundaries (p.1 and p.604)
        effectiveDx = Math.sign(dx) * Math.min(72, Math.abs(dx) * 0.22);
      } else {
        effectiveDx = Math.max(-stepPx, Math.min(stepPx, dx));
      }
      currentDx = dx;
      track.style.transform = `translate3d(${effectiveDx.toFixed(1)}px, 0, 0)`;
    }
  }

  function endGesture(clientX, clientY, isTouch, cancelled = false) {
    if (Date.now() < _readerSuppressClickUntil) {
      if (shieldTimer) clearTimeout(shieldTimer);
      shieldTimer = setTimeout(releaseEditorShield, 100);
      clearNativeSelection();
    } else {
      releaseEditorShield();
    }
    if (!tracking) return;
    const wasHorizontalDrag = dragAxis === 'x';
    const wasMoved = moved;
    const finalDx = isTouch ? (clientX - startX) : currentDx;
    const lastMoveAge = Date.now() - lastT;
    const finalVx = vx;
    tracking = false;
    dragAxis = null;
    _carouselDragging = false;
    clearLongPress();

    if (wasHorizontalDrag) {
      // Suppress synthetic tap/click for ~180ms after any horizontal drag past tap slop
      _readerSuppressClickUntil = Date.now() + 200;
      if (cancelled || !readerPage || !track || !viewport) {
        snapCarouselBack();
        return;
      }
      const vw = viewport.clientWidth || window.innerWidth || 360;
      const absDx = Math.abs(finalDx);
      const isFlick = lastMoveAge < 110 && Math.abs(finalVx) > 0.35 && Math.sign(finalVx) === Math.sign(finalDx) && absDx > 16;
      const shouldCommit = (absDx > vw * 0.22) || isFlick;
      const delta = finalDx > 0 ? 1 : -1;
      if (shouldCommit && clampCarouselDelta(readerPage, delta) !== 0) {
        commitCarouselTurn(delta, { fromListener: Boolean(listenerSession && listenerSession.active), inSessionTurn: true });
      } else {
        snapCarouselBack();
      }
      return;
    }

    flushIdleDeferredWork();
    if (wasMoved) {
      _readerSuppressClickUntil = Date.now() + 180;
    }
  }

  // If a Tajweed explanation tooltip is open with backdrop, starting a horizontal swipe dismisses it cleanly
  // and hands off immediately to the post-drag click guard so swiping never leaves a floating tooltip behind
  if (sheetBackdrop) {
    let bdStartX = 0, bdStartY = 0, bdActive = false;
    sheetBackdrop.addEventListener('touchstart', (e) => {
      if (!readerActiveTjRule || e.touches.length !== 1) { bdActive = false; return; }
      bdStartX = e.touches[0].clientX;
      bdStartY = e.touches[0].clientY;
      bdActive = true;
    }, { passive: true });
    sheetBackdrop.addEventListener('touchmove', (e) => {
      if (!bdActive || !readerActiveTjRule || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - bdStartX;
      const dy = e.touches[0].clientY - bdStartY;
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        bdActive = false;
        _readerSuppressClickUntil = Date.now() + 240;
        closeTajweedExplain();
      }
    }, { passive: true });
    sheetBackdrop.addEventListener('touchend', () => { bdActive = false; }, { passive: true });
    sheetBackdrop.addEventListener('touchcancel', () => { bdActive = false; }, { passive: true });
  }

  // Capture-phase post-drag click guard so swiping never triggers ayah/mask/tajweed clicks
  body.addEventListener('click', (e) => {
    if (Date.now() < _readerSuppressClickUntil) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  body.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) {
      clearLongPress();
      _carouselDragging = false;
      if (dragAxis === 'x') snapCarouselBack();
      tracking = false;
      dragAxis = null;
      return;
    }
    startGesture(e.touches[0].clientX, e.touches[0].clientY, e.target, true);
  }, { passive: true });
  body.addEventListener('touchmove', (e) => {
    if (!tracking || e.touches.length !== 1) return;
    moveGesture(e.touches[0].clientX, e.touches[0].clientY, e);
  }, { passive: false });
  body.addEventListener('touchend', (e) => {
    if (!e.changedTouches.length) return;
    endGesture(e.changedTouches[0].clientX, e.changedTouches[0].clientY, true, false);
  }, { passive: true });
  body.addEventListener('touchcancel', (e) => {
    const t = e.changedTouches?.[0];
    endGesture(t ? t.clientX : startX, t ? t.clientY : startY, true, true);
    releaseEditorShield();
  }, { passive: true });

  // Pointer/mouse long-press support for desktop DevTools mobile emulation & touchscreens
  body.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || isDesktopDrawerMode()) return;
    startGesture(e.clientX, e.clientY, e.target, false);
  });
  body.addEventListener('mousemove', (e) => {
    if (!tracking || isDesktopDrawerMode()) return;
    moveGesture(e.clientX, e.clientY, e);
  });
  body.addEventListener('mouseup', (e) => {
    if (!tracking || isDesktopDrawerMode()) return;
    endGesture(e.clientX, e.clientY, false, false);
  });

  // Suppress native Android/iOS Copy/Select/Touch-to-Search callout on Mushaf & non-input Ayah Editor chrome
  const ctxTarget = viewport || getMushafSheetEl('curr') || body;
  ctxTarget.addEventListener('contextmenu', (e) => {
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
}

// RTL Drawer Swipe-Right-to-Close (Mobile/Tablet) & Responsive Resize Sync
let _drawerResizeBound = false;
export function bindDrawerAndViewportListeners() {
  if (_drawerResizeBound || typeof document === 'undefined') return;
  _drawerResizeBound = true;
  // Re-fit Mushaf whenever bundled web fonts (KFGQPC Uthmanic Script HAFS / Amiri) finish swapping in,
  // including lazy-loaded offline fallback fonts triggered after initial boot
  const onFontsSettled = () => {
    mushafFitCache.clear();
    if (readerPage && getActiveTabName() === 'mushaf') {
      invalidateMushafNeighbors(true);
    }
  };
  if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
    document.fonts.ready.then(onFontsSettled).catch(() => {});
  }
  if (document.fonts && typeof document.fonts.addEventListener === 'function') {
    document.fonts.addEventListener('loadingdone', (ev) => {
      const faces = ev?.fontfaces;
      if (!faces || !faces.length) return;
      const hasHafsOrAmiri = faces.some(f => /Uthmanic|Amiri/i.test(String(f?.family || '')));
      if (hasHafsOrAmiri) onFontsSettled();
    });
  }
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
        invalidateMushafNeighbors(true);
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
        invalidateMushafNeighbors(true);
      }, 90);
    };
    window.addEventListener('resize', onVpChange, { passive: true });
    window.addEventListener('orientationchange', onVpChange, { passive: true });
    if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
      window.visualViewport.addEventListener('resize', () => {
        const ae = document.activeElement;
        if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')) return;
        onVpChange();
      }, { passive: true });
    }
    window.addEventListener('pagehide', flushPendingNavSave);
  }
  if (typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushPendingNavSave();
    });
  }
}

// === OPTIONAL OFFLINE FULL 604-PAGE QCF V2 FONT PACK (TAB 5 «المزيد») ===
let qcfBulkDownload = null; // { active, done, total, failed, bytes, controller, errorMsg } | null
let _qcfClearConfirmArmed = false;
let _qcfClearConfirmTimer = null;

export function computeQcfDownloadProgress(done, total = 604) {
  const safeTotal = Math.max(1, Number(total) || 604);
  const safeDone = Math.max(0, Math.min(safeTotal, Math.floor(Number(done) || 0)));
  const pct = Math.round((safeDone / safeTotal) * 100);
  const stateLabel = safeDone >= safeTotal ? 'complete' : (safeDone > 0 ? 'partial' : 'empty');
  const actionLabel = stateLabel === 'partial' ? 'استكمال التحميل' : 'تحميل الكل أوفلاين';
  return { done: safeDone, total: safeTotal, pct, state: stateLabel, actionLabel };
}

export async function getCachedQcfFontStats() {
  if (typeof caches === 'undefined') return { count: 0, bytes: 0, cachedPages: new Set() };
  try {
    if (typeof caches.has === 'function' && !(await caches.has(QCF_FONT_CACHE))) {
      return { count: 0, bytes: 0, cachedPages: new Set() };
    }
    const cache = await caches.open(QCF_FONT_CACHE);
    const keys = await cache.keys();
    const pageReqByNum = new Map();
    for (let i = 0; i < keys.length; i++) {
      const p = extractQcfPageFromUrl(keys[i]?.url);
      if (p && !pageReqByNum.has(p)) pageReqByNum.set(p, keys[i]);
    }
    let bytes = 0;
    const reqs = Array.from(pageReqByNum.values());
    // Fast non-blocking header scan (Content-Length) in small chunks
    const CHUNK = 40;
    for (let i = 0; i < reqs.length; i += CHUNK) {
      const slice = reqs.slice(i, i + CHUNK);
      const responses = await Promise.all(slice.map((req) => cache.match(req).catch(() => null)));
      for (let j = 0; j < responses.length; j++) {
        const cl = Number(responses[j]?.headers?.get?.('content-length') || 0);
        if (cl > 0) bytes += cl;
      }
    }
    return {
      count: Math.min(604, pageReqByNum.size),
      bytes,
      cachedPages: new Set(pageReqByNum.keys())
    };
  } catch {
    return { count: 0, bytes: 0, cachedPages: new Set() };
  }
}

export async function countCachedQcfFonts() {
  const cachedPages = await getCachedQcfPageSet();
  return Math.min(604, cachedPages.size);
}

function formatQcfBytesLabel(bytes) {
  const b = Number(bytes) || 0;
  if (b <= 0) return '';
  const mb = b / 1048576;
  return mb >= 1 ? ` · ~${mb.toFixed(1)} م.ب` : ` · ~${Math.max(1, Math.round(b / 1024))} ك.ب`;
}

function buildQcfFontManagerHtml({ active, done, total, bytes, errorMsg }) {
  const prog = computeQcfDownloadProgress(done, total);
  const sizeStr = formatQcfBytesLabel(bytes);

  if (active) {
    return `
      <div class="qcf-offline-status-row">
        <span class="qcf-offline-status">محمّل: <b>${prog.done} / ${prog.total}</b> صفحة${sizeStr}</span>
        <span class="qcf-offline-pct" dir="ltr">${prog.pct}%</span>
      </div>
      <div class="qcf-font-progress-track" role="progressbar" aria-label="تقدم تحميل خطوط المصحف أوفلاين" aria-valuenow="${prog.pct}" aria-valuemin="0" aria-valuemax="100">
        <div class="qcf-font-progress-fill" style="width:${prog.pct}%"></div>
      </div>
      <div class="qcf-offline-actions">
        <button type="button" class="btn btn-outline btn-sm qcf-pause-download-btn" onclick="cancelQcfFontsDownload()">إيقاف مؤقت</button>
      </div>
    `;
  }

  const isComplete = prog.state === 'complete';
  const clearBtnLabel = _qcfClearConfirmArmed ? 'تأكيد الحذف؟' : 'حذف الخطوط المحفوظة';
  const clearBtnCls = _qcfClearConfirmArmed ? 'btn btn-danger btn-sm' : 'btn btn-outline btn-sm btn-danger-outline';

  return `
    <div class="qcf-offline-status-row">
      <span class="qcf-offline-status">محمّل: <b>${prog.done} / ${prog.total}</b> صفحة${sizeStr}</span>
      ${isComplete ? `<span class="qcf-offline-done-badge">✓ مكتمل أوفلاين</span>` : (prog.done > 0 ? `<span class="qcf-offline-pct" dir="ltr">${prog.pct}%</span>` : '')}
    </div>
    ${prog.done > 0 && !isComplete ? `
      <div class="qcf-font-progress-track" role="progressbar" aria-label="تقدم تحميل خطوط المصحف أوفلاين" aria-valuenow="${prog.pct}" aria-valuemin="0" aria-valuemax="100">
        <div class="qcf-font-progress-fill" style="width:${prog.pct}%"></div>
      </div>
    ` : ''}
    ${errorMsg ? `<div class="qcf-offline-error" role="alert">${escapeHtml(errorMsg)}</div>` : ''}
    <div class="qcf-offline-actions">
      ${!isComplete ? `<button type="button" class="btn btn-primary btn-sm qcf-download-all-btn" onclick="downloadAllQcfFonts()">${prog.actionLabel}</button>` : ''}
      ${prog.done > 0 ? `<button type="button" class="${clearBtnCls} qcf-clear-fonts-btn" onclick="clearAllQcfFonts()">${clearBtnLabel}</button>` : ''}
    </div>
  `;
}

function writeQcfFontManagerHosts(html, summaryPillText) {
  const cardHost = document.getElementById('qcfOfflineCardBody');
  const sheetHost = document.getElementById('offlineQcfFontsBody');
  const fontsPill = document.getElementById('offlineFontsSummaryPill');
  if (cardHost) cardHost.innerHTML = html;
  if (sheetHost) sheetHost.innerHTML = html;
  if (fontsPill && summaryPillText) fontsPill.textContent = summaryPillText;
}

let _lastQcfRenderError = '';

export async function renderQcfFontManager() {
  const cardHost = document.getElementById('qcfOfflineCardBody');
  const sheetHost = document.getElementById('offlineQcfFontsBody');
  if (!cardHost && !sheetHost) return;

  if (typeof caches === 'undefined') {
    writeQcfFontManagerHosts(`<p class="help-text">التخزين المؤقت غير مدعوم في هذا المتصفح.</p>`, 'غير مدعوم');
    return;
  }

  if (qcfBulkDownload && qcfBulkDownload.active) {
    const html = buildQcfFontManagerHtml({
      active: true,
      done: qcfBulkDownload.done,
      total: qcfBulkDownload.total,
      bytes: qcfBulkDownload.bytes,
      errorMsg: ''
    });
    writeQcfFontManagerHosts(html, `جاري التحميل · ${qcfBulkDownload.done} / ${qcfBulkDownload.total}`);
    return;
  }

  const stats = await getCachedQcfFontStats();
  // Re-check in case download started while awaiting cache stats
  if (qcfBulkDownload && qcfBulkDownload.active) {
    renderQcfFontManager();
    return;
  }

  const html = buildQcfFontManagerHtml({
    active: false,
    done: stats.count,
    total: 604,
    bytes: stats.bytes,
    errorMsg: _lastQcfRenderError
  });
  const pillText = stats.count >= 604
    ? `مكتمل · 604 / 604 صفحة`
    : `${stats.count} / 604 صفحة`;
  writeQcfFontManagerHosts(html, pillText);
}

export function cancelQcfFontsDownload() {
  if (!qcfBulkDownload || !qcfBulkDownload.active) return;
  qcfBulkDownload.active = false;
  try { qcfBulkDownload.controller?.abort(); } catch { }
  renderQcfFontManager();
  showToast('تم إيقاف التحميل مؤقتاً — الصفحات المحفوظة باقية ويمكنك الاستكمال لاحقاً');
}

export async function downloadAllQcfFonts() {
  if (qcfBulkDownload && qcfBulkDownload.active) return;
  if (typeof caches === 'undefined') {
    showToast('التخزين المؤقت غير متاح في هذا المتصفح');
    return;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    _lastQcfRenderError = 'أنت غير متصل بالإنترنت حالياً — اتصل بالواي فاي لبدء أو استكمال التحميل.';
    await renderQcfFontManager();
    showToast('أنت غير متصل بالإنترنت حالياً');
    return;
  }

  // Cancel background prefetch so bulk download owns the connection cleanly
  cancelQcfSmartPrefetch();
  _qcfClearConfirmArmed = false;
  _lastQcfRenderError = '';

  // Best-effort persistent storage request so the OS preserves downloaded fonts
  try { navigator.storage?.persist?.().catch(() => {}); } catch { }

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  qcfBulkDownload = { active: true, done: 0, total: 604, failed: 0, bytes: 0, controller, errorMsg: '' };
  renderQcfFontManager();

  let quotaExceeded = false;
  let wentOffline = false;

  try {
    const cache = await caches.open(QCF_FONT_CACHE);
    const stats = await getCachedQcfFontStats();
    if (!qcfBulkDownload || !qcfBulkDownload.active) return;

    const cachedPages = stats.cachedPages;
    qcfBulkDownload.done = cachedPages.size;
    qcfBulkDownload.bytes = stats.bytes;
    renderQcfFontManager();

    const missing = [];
    for (let p = 1; p <= 604; p++) {
      if (!cachedPages.has(p)) missing.push(p);
    }

    if (!missing.length) {
      qcfBulkDownload = null;
      await renderQcfFontManager();
      showToast('جميع صفحات المصحف (604 صفحة) محمّلة أوفلاين بالفعل ✓');
      return;
    }

    let cursor = 0;
    let lastRenderAt = 0;
    const CONCURRENCY = 4;

    const onOfflineDrop = () => {
      if (qcfBulkDownload && qcfBulkDownload.active) {
        wentOffline = true;
        qcfBulkDownload.active = false;
        try { controller?.abort(); } catch { }
      }
    };
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('offline', onOfflineDrop, { once: true });
    }

    async function worker() {
      while (qcfBulkDownload && qcfBulkDownload.active) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          wentOffline = true;
          qcfBulkDownload.active = false;
          try { controller?.abort(); } catch { }
          return;
        }
        const idx = cursor++;
        if (idx >= missing.length) return;
        const p = missing[idx];
        try {
          const res = await fetchAndCacheQcfPageFont(p, {
            signal: controller?.signal,
            retries: 2,
            cache
          });
          if (res) {
            qcfBulkDownload.done++;
            qcfBulkDownload.bytes += (res.bytes || 0);
          } else {
            qcfBulkDownload.failed++;
          }
        } catch (err) {
          if (err && err.name === 'AbortError') return;
          if (err && err.name === 'QuotaExceededError') {
            quotaExceeded = true;
            qcfBulkDownload.active = false;
            try { controller?.abort(); } catch { }
            return;
          }
          qcfBulkDownload.failed++;
        }
        const now = Date.now();
        if (now - lastRenderAt > 180 || idx === missing.length - 1) {
          lastRenderAt = now;
          renderQcfFontManager();
        }
      }
    }

    try {
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, missing.length) }, () => worker()));
    } finally {
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('offline', onOfflineDrop);
      }
    }

    const wasActive = Boolean(qcfBulkDownload && qcfBulkDownload.active);
    const failed = qcfBulkDownload?.failed || 0;
    const done = qcfBulkDownload?.done || 0;
    qcfBulkDownload = null;

    if (quotaExceeded) {
      _lastQcfRenderError = `مساحة التخزين على جهازك ممتلئة — تم حفظ ${done} صفحة ويمكنك استكمال التحميل بعد تفريغ مساحة.`;
      await renderQcfFontManager();
      showToast('مساحة التخزين ممتلئة — تم حفظ ما نُزّل ويمكنك المتابعة لاحقاً');
    } else if (wentOffline) {
      _lastQcfRenderError = `انقطع الاتصال بالإنترنت — تم حفظ ${done} صفحة ويمكنك استكمال التحميل عند عودة الاتصال.`;
      await renderQcfFontManager();
      showToast(`انقطع الاتصال — تم حفظ ${done} صفحة ويمكنك الاستكمال لاحقاً`);
    } else if (wasActive) {
      await renderQcfFontManager();
      if (failed === 0 && done >= 604) {
        haptic(14);
        showToast('تم تحميل خطوط المصحف كاملاً (604 صفحة) للعمل أوفلاين ✓');
      } else {
        _lastQcfRenderError = `تم حفظ ${done} من 604 صفحة — اضغط «استكمال التحميل» لإكمال المتبقي.`;
        await renderQcfFontManager();
        showToast(`تم تحميل ${done} من 604 صفحة — يمكنك استكمال التحميل لاحقاً`);
      }
    } else {
      await renderQcfFontManager();
    }
  } catch (err) {
    const done = qcfBulkDownload?.done || 0;
    qcfBulkDownload = null;
    if (err && err.name === 'QuotaExceededError') {
      _lastQcfRenderError = `مساحة التخزين على جهازك ممتلئة — تم حفظ ${done} صفحة.`;
      showToast('مساحة التخزين ممتلئة — تعذر إكمال التحميل');
    } else {
      _lastQcfRenderError = 'تعذر إكمال التحميل حالياً — يمكنك المحاولة مرة أخرى لاحقاً.';
      showToast('تعذر إكمال تحميل خطوط المصحف');
    }
    await renderQcfFontManager();
  }
}

export async function clearAllQcfFonts(confirmed = false) {
  if (typeof caches === 'undefined') return;
  if (!confirmed && !_qcfClearConfirmArmed) {
    _qcfClearConfirmArmed = true;
    clearTimeout(_qcfClearConfirmTimer);
    _qcfClearConfirmTimer = setTimeout(() => {
      _qcfClearConfirmArmed = false;
      renderQcfFontManager();
    }, 4500);
    await renderQcfFontManager();
    showToast('اضغط مرة أخرى لتأكيد حذف خطوط المصحف المحفوظة (لا يمس حفظك أو التلاوات)');
    return;
  }

  _qcfClearConfirmArmed = false;
  clearTimeout(_qcfClearConfirmTimer);
  _lastQcfRenderError = '';
  cancelQcfSmartPrefetch();
  if (qcfBulkDownload && qcfBulkDownload.active) {
    qcfBulkDownload.active = false;
    try { qcfBulkDownload.controller?.abort(); } catch { }
    qcfBulkDownload = null;
  }

  try {
    // Strictly delete ONLY atqin-qcf-v2-fonts-v1 (preserves audio, media, app shell, and localStorage!)
    await caches.delete(QCF_FONT_CACHE);
    for (const [p, face] of loadedQcfFontFaces.entries()) {
      try { document.fonts?.delete?.(face); } catch { }
      loadedQcfFontFaces.delete(p);
      loadedQcfPageFonts.delete(p);
    }
    await renderQcfFontManager();
    showToast('تم حذف خطوط المصحف المحفوظة (لم تتأثر بيانات حفظك أو التلاوات)');
  } catch {
    showToast('تعذر حذف الخطوط المحفوظة');
  }
}

