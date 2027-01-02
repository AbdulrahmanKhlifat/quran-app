// ========================
// ATQIN (أتقن) — NATIVE ES MODULE ENTRY POINT & ORCHESTRATOR
// Zero build step, strictly relative ./*.js imports, strictly acyclic 10-module DAG.
// ========================

import {
  adaptUthmanicHafsGlyphsHtml, dirtyTabs, enterDemoMode, escapeHtml, exitDemoMode, getLastReadPage, initStateModule,
  initStoragePersistenceGuard, markTabsDirty, purgeOldCaches, resolveInitialMushafPage, state
} from './state.js';

import {
  applyPendingSwUpdate, applyTheme, buildRatingButtonsHtml, checkDailyGoalCelebration,
  checkForAppUpdates, closeDailyQuoteModal,
  closeGuideModal, closeInstallHelp, closeMoreSheet, copyAppLink, cycleDailyQuote, dismissHint,
  dismissOnboardingBanner, getActiveTabName, haptic, initUiModule, isDesktopDrawerMode,
  maybeShowDailyQuoteOnBoot, onboardingQuickPick, onboardingStartReview, openBookmarksView,
  openDailyQuoteModal, openFeedbackLink, openGuideModal, openMoreSheet, renderGlobalStats,
  resetOnboardingDoneLabel, runNativeInstall, runToastUndo, shareApp, showToast, splitFirstTwoWords,
  switchTab, syncAppVersionUI, syncDailyQuoteSettingUI, syncFeedbackVisibility, syncHintVisibility, syncLayerInertState, syncWakeLock,
  toastWithUndo, toggleDailyQuoteSetting, toggleTheme, triggerPwaInstall
} from './ui.js';

import {
  closeTajweedExplain, doesRuleMatchFilter, initTajweedModule, normalizeTajweedClass,
  readerActiveTjRule, readerTajweedMode, renderTajweedExplain, setReaderTajweedMap,
  setTajweedFilter, toggleTajweedMode
} from './tajweed.js';

import {
  clearDrawerSearch, initSearchModule, jumpToSearchAyah, loadMoreDrawerAyahSearch, onSearchInput,
  setDrawerAyahSearchScope
} from './search.js';

import {
  audioState, buildReciterOptionsHtml, cancelOfflineAudioDownload, changeReciter, clearAllOfflineSurahAudio, cycleAudioSpeed,
  deleteOfflineSurahAudio, downloadCurrentSurahAudio, expandAudioFromMini, initAudioModule,
  initReciterSelect, onAudioAyahRepeatChange, onAudioRangeChange, onAudioRangeRepeatChange,
  playSavedOfflineSurah, playSingleAyah, renderOfflineAudioManager, stepAudioAyah, stopAudioPlayback, syncAudioBarUI,
  toggleAudioBar, toggleAudioPlay
} from './audio.js';

import {
  addLibraryCategory, addLibraryItem, addManualMutashabih, closeRadarDiffModal,
  commitPreviewMutashabihat, cycleRadarScope, deleteMut, initRadarModule, jumpFromRadarDiff,
  loadMoreRadarTab, loadMutashabihatRadar, onRadarTabSearchInput, openRadarDiffModal,
  radarGraphData, renderMutLibrary, renderMyMutashabihat, renderRadarTab, reviewMutPair,
  runSmartExtract, saveRadarPairToMyMut, selectRadarModalTwin, setMutSub, setRadarScope,
  setRadarTabType, syncRadarUI, toggleAllPreview, toggleRadarLayer, updatePreviewMutItem
} from './radar.js';

import {
  advanceAyahQuizReveal, flagBridgeOpeningAyah, gradeCleanupAyah, gradeEndingsQuiz, gradeMutQuiz,
  gradeQuiz, graduateCleanupAyah, initQuizModule, loadAyahQuizQuestion, loadBridgeQuestion,
  loadPageTurnQuestion, loadPassageQuizQuestion, onQuizScopeChange, quizState, resetQuiz,
  revealBridgeFull, revealBridgeStep, revealCleanupAyah, revealEndingsAnswer, revealFullPassage,
  revealMutQuizAnswer, revealNextPassageAyah, setQuizIncludeRadar, setQuizMode, setQuizShowSurah,
  showQuizHint, skipQuizQuestion, startErrorCleaningSession, startQuiz, switchQuizToPagesMode,
  syncQuizSetupUI
} from './quiz.js';

import {
  applyBacklogSpread, applySpreadFromSheet, bindKahfVisibilityListener, buildReviewQueue, cancelKhatmahEdit, clearReviewDeferrals,
  closeReadingWirdSettings, closeReviewSettingsSheet, completeKahfFriday, completeTodayReadingWird, editKhatmahPlan,
  endKahfSession, endKhatmahPlan, endReadingWirdSession, endWirdSession, finishReadingWirdKhatmahFromMushaf,
  getTodayReviewSummary, initWirdModule, jumpToWirdIndex, loadMoreReviewQueue, navigateWirdOrMushaf,
  onReadingWirdPaceInput, onReadingWirdStartInput, onSpreadDaysInputChange, openReadingWirdSettings,
  openReviewSettingsSheet, pauseReadingWird, quickReviewGrade, recordKhatmahPageReview,
  renderReadingWird, renderReview, restartReadingKhatmah, returnToCurrentWirdPage, saveKhatmahPlan,
  saveReadingWirdConfig, setKhatmahQuickDays, setKhatmahScope, setReadingWirdDraftMode,
  setReadingWirdDraftPace, setSpreadDraftDays, setSpreadDraftScope, setWirdSubTab,
  startKahfSession, startReadingWirdSession, startWirdSession, syncKhatmahToDailyTarget, syncReadingWirdStartFromRibbon,
  toggleReviewRowExpand, updateKhatmahPreview, updateSettings
} from './wird.js';

import {
  clearLivingAyah, closeCallsRadarSheet, closeLivingStepSheet, closeTadabburHistorySheet,
  completeLivingAyah, cycleTadabburMoodVerse, initTadabburModule, inspireLivingAyahFromMushaf,
  keepLivingAyahAnotherDay, openCallsRadarSheet, openLivingStepSheet, openTadabburHistorySheet,
  openTadabburVerseInMushaf, pickDailyPersonalReflection, pickLivingAyahContext,
  promoteAyahToLivingFromMushaf, promoteCallToLiving, promoteMoodVerseToLiving,
  renderTadabbur, saveLivingStepFromSheet, selectLivingStepContextDraft, selectTadabburMood,
  setCallsRadarCategory, setCallsRadarScope, setLivingAyah, setTadabburHistoryTab,
  updateLivingAyahStep
} from './tadabbur.js';

import {
  applyMultiQuickFill, applyPreset110, applyPresetRange, clearQuickFillSelection, clearQuranCache,
  closeFullMapModal, closeQuickFill, closeShareCardModal, closeUnitModal, copyAnalysisReport,
  downloadShareCard, exportBackup, getActiveUnit, handlePageTileClick, importBackup,
  initBackupModule, initQuickFillSelects, jumpToPage, markSinglePageReviewed, markUnitAllMastered,
  markUnitReviewedToday, openFullMapModal, openQuickFill, openShareCardModal, openUnitModal,
  quickLinkMutashabih, refreshReportPreview, renderQuickFillSurahs, renderUnitModal, resetAllData,
  savePageNote, selectAllQuickFill, selectBrush, setMapFilter, setQuickFillTab, setSinglePageStatus,
  setUnitTool, shareAchievementCard, toggleQuickFillId, updateQuickFillSummary, updateStorageUsageUI
} from './backup.js';

import {
  adjustReaderFont, applyAudioTurnedPage, bundledMushafPages, cancelListenerMode,
  cancelQcfFontsDownload, clearAllQcfFonts, clearMobileReaderTray, clearMutLinkTwin,
  closeAyahEditor, closeListenerSummary, closeMobileReaderTray, closeMushafDrawer,
  closeReaderMutSheet, closeReaderSheets, closeReaderToolsSheet, closeTafsirModal, commitCarouselTurn, continueLastRead, copyReaderAyah,
  downloadAllQcfFonts, fetchQuranPage, finishListenerSession,
  finishMultiPageListenerSession, fitMushafToViewport, getListenerCounts, handleReaderAyahClick,
  initMushafModule, isMushafDrawerVisible, jumpToAyah, jumpToReadingRibbon, listenerSession, loadBundledMushaf,
  loadMutComparePage, markBookmarkFixed, mushafDrawerOpen, mushafFocusMode, mushafMode,
  navigateListenerPage, navigateReaderPage, onMobileLocationPillClick, onMutLinkSearchInput,
  onTajweedModeOrFilterChanged, onThemeChangedForMushaf,
  openDrawerAndFocusSearch, openListenerSummary, openMushafDrawer, openPageReader,
  openReaderMutCompareFromEditor, openReaderMutSheet, pickBookmarkReason, pickMutLinkManual, pickMutLinkTwin,
  pickTajweedSubtype, prewarmAyahEditor, readerAyahs, readerMaskMode, readerMobileTray,
  readerMutSheetOpen, readerPage, readerSelectedKey, readerToolsOpen, rehideReaderAyah, removeBookmark,
  removeCurrentAyahBookmark, renderMushaf, renderQcfFontManager, renderReaderMutBar,
  renderReaderSheet, resetMushafAutoFit, resolveAyahPage, returnFromMushafReader, saveCurrentAyahBookmark,
  selectDrawerUnit, selectReaderAyah, setBmFilter, setFilter, setListenerPageRating,
  setMushafFocusMode, setMushafMode, setReaderMobileTray, setReaderPageStatus,
  setReaderReturnOrigin, showTafsir, startListenerMode, syncMobileFloatingHud, syncMushafDrawerA11y,
  syncReaderHeader, syncReaderPaperUI, syncReaderReturnBar, syncReaderSheetBackdrop,
  toggleFocusMode, toggleListenerSaveFlag, toggleMobileReaderTray, toggleMushafDrawer,
  toggleMutLinkManual, toggleReaderMask, toggleReaderMutPanel, toggleReaderPaper,
  toggleReaderToolsSheet, toggleReadingRibbon, updateDrawerCurrentRowHighlight,
  updateDrawerRowsInPlaceForPage
} from './mushaf.js';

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

// Wire all 10 ES modules via explicit dependency injection (zero circular imports)
initStateModule({
  showToast,
  renderAll,
  applyTheme,
  syncMobileFloatingHud,
  fitMushafToViewport,
  checkDailyGoalCelebration,
  recordKhatmahPageReview,
  updateDrawerRowsInPlaceForPage,
  resetOnboardingDoneLabel
});

initUiModule({
  getReaderPage: () => readerPage,
  getReaderAyahs: () => readerAyahs,
  getReaderMaskMode: () => readerMaskMode,
  getReaderSelectedKey: () => readerSelectedKey,
  getReaderToolsOpen: () => readerToolsOpen,
  getReaderTajweedMode: () => readerTajweedMode,
  getReaderActiveTjRule: () => readerActiveTjRule,
  getReaderMobileTray: () => readerMobileTray,
  clearMobileReaderTray,
  setReaderReturnOrigin,
  getMushafFocusMode: () => mushafFocusMode,
  setMushafFocusMode,
  getMushafDrawerOpen: () => mushafDrawerOpen,
  getListenerSession: () => listenerSession,
  getQuizState: () => quizState,
  getAudioState: () => audioState,
  getActiveUnit,
  applyPresetRange,
  applyPreset110,
  buildReviewQueue,
  getTodayReviewSummary,
  openPageReader,
  renderAll,
  renderUnitModal,
  syncReaderHeader,
  renderReaderSheet,
  syncReaderPaperUI,
  syncReaderReturnBar,
  syncMobileFloatingHud,
  isMushafDrawerVisible,
  renderMushaf,
  updateDrawerCurrentRowHighlight,
  fitMushafToViewport,
  renderReview,
  syncQuizSetupUI,
  renderRadarTab,
  renderMutLibrary,
  renderMyMutashabihat,
  refreshReportPreview,
  hydrateMoreFooterVerse,
  renderQcfFontManager,
  renderOfflineAudioManager: () => {
    renderOfflineAudioManager();
    renderQcfFontManager();
  },
  stopAudioPlayback,
  toggleFocusMode,
  closeMushafDrawer,
  openMushafDrawer,
  setMushafMode,
  closeReaderToolsSheet,
  getReaderMutSheetOpen: () => readerMutSheetOpen,
  closeReaderMutSheet,
  fitMushafToViewport,
  closeListenerSummary,
  closeRadarDiffModal,
  closeTafsirModal,
  closeShareCardModal,
  closeFullMapModal,
  closeUnitModal,
  closeQuickFill,
  closeReviewSettingsSheet,
  closeReadingWirdSettings,
  closeCallsRadarSheet,
  closeTadabburHistorySheet,
  closeLivingStepSheet,
  pickDailyPersonalReflection,
  getListenerCounts,
  openListenerSummary,
  cancelListenerMode,
  closeTajweedExplain,
  closeAyahEditor,
  closeMobileReaderTray,
  normalizeTajweedClass,
  doesRuleMatchFilter,
  renderTajweedExplain,
  handleReaderAyahClick,
  navigateReaderPage,
  toggleReaderMask,
  onThemeChanged: onThemeChangedForMushaf
});

initTajweedModule({
  getReaderPage: () => readerPage,
  getReaderAyahs: () => readerAyahs,
  getReaderMaskMode: () => readerMaskMode,
  isListenerActive: () => Boolean(listenerSession && listenerSession.active),
  renderReaderSheet,
  onTajweedModeOrFilterChanged,
  syncReaderSheetBackdrop,
  closeAyahEditor,
  syncAudioBarUI,
  syncMobileFloatingHud,
  fitMushafToViewport,
  updateStorageUsageUI,
  prepareExplainSheet: () => {
    if (readerToolsOpen) closeReaderToolsSheet();
    if (!isDesktopDrawerMode() && readerMobileTray) closeMobileReaderTray();
    closeAyahEditor();
  },
  buildReciterOptionsHtml,
  showToast,
  haptic
});

initSearchModule({
  getBundledMushafPages: () => bundledMushafPages,
  loadBundledMushaf,
  resolveAyahPage,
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
  setReaderMobileTray,
  getBundledMushafPages: () => bundledMushafPages,
  isDesktopDrawerMode,
  closeAyahEditor,
  closeTajweedExplain,
  syncMobileFloatingHud,
  syncWakeLock,
  showToast,
  haptic,
  fetchQuranPage,
  openPageReader,
  applyAudioTurnedPage
});

initRadarModule({
  getReaderPage: () => readerPage,
  getReaderAyahs: () => readerAyahs,
  getReaderMaskMode: () => readerMaskMode,
  getReaderSelectedKey: () => readerSelectedKey,
  getReaderToolsOpen: () => readerToolsOpen,
  getMushafDrawerOpen: () => mushafDrawerOpen,
  setReaderReturnOrigin,
  loadBundledMushaf,
  resolveAyahPage,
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
  setReaderMobileTray,
  openPageReader,
  navigateReaderPage,
  openQuickFill,
  switchTab,
  renderGlobalStats,
  syncMobileFloatingHud,
  fitMushafToViewport,
  buildRatingButtonsHtml,
  isDesktopDrawerMode,
  renderTadabbur,
  showToast,
  toastWithUndo,
  haptic
});

initBackupModule({
  getBundledMushafPages: () => bundledMushafPages,
  getMushafDrawerOpen: () => mushafDrawerOpen,
  getMushafMode: () => mushafMode,
  setMushafMode,
  getReaderPage: () => readerPage,
  syncReaderHeader,
  closeMushafDrawer,
  isMushafDrawerVisible,
  renderMushaf,
  openPageReader,
  renderAll,
  clearReaderTajweedMap: () => setReaderTajweedMap(null)
});

initMushafModule({
  getActiveUnit,
  renderUnitModal,
  closeUnitModal,
  closeFullMapModal,
  updateStorageUsageUI,
  promoteAyahToLivingFromMushaf
});

initTadabburModule({
  getBundledMushafPages: () => bundledMushafPages,
  loadBundledMushaf,
  resolveAyahPage,
  openPageReader,
  showToast,
  haptic,
  syncLayerInertState,
  closeAyahEditor,
  switchTab,
  setWirdSubTab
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

// Explicit window bridge for HTML & dynamic template inline handlers
if (typeof window !== 'undefined') {
  Object.assign(window, {
    addLibraryCategory, addLibraryItem, addManualMutashabih, adjustReaderFont,
    advanceAyahQuizReveal, applyBacklogSpread, applyMultiQuickFill, applyPendingSwUpdate, applyPresetRange,
    applySpreadFromSheet, cancelKhatmahEdit, cancelListenerMode, cancelOfflineAudioDownload, cancelQcfFontsDownload,
    changeReciter, checkForAppUpdates, clearAllOfflineSurahAudio, clearAllQcfFonts, clearDrawerSearch, clearLivingAyah, clearMutLinkTwin,
    clearQuickFillSelection, clearQuranCache, clearReviewDeferrals, closeAyahEditor, closeCallsRadarSheet,
    closeDailyQuoteModal, closeFullMapModal, closeGuideModal, closeInstallHelp, closeListenerSummary, closeLivingStepSheet,
    closeMobileReaderTray, closeMoreSheet, closeMushafDrawer, closeQuickFill, closeRadarDiffModal, closeReaderMutSheet, closeReaderSheets,
    closeReaderToolsSheet, closeReadingWirdSettings, closeReviewSettingsSheet, closeShareCardModal, closeTadabburHistorySheet, closeTafsirModal, closeTajweedExplain,
    closeUnitModal, commitCarouselTurn, commitPreviewMutashabihat, completeKahfFriday, completeLivingAyah, completeTodayReadingWird, continueLastRead, copyAnalysisReport, copyAppLink,
    copyReaderAyah, cycleAudioSpeed, cycleDailyQuote, cycleRadarScope, cycleTadabburMoodVerse, deleteMut,
    deleteOfflineSurahAudio, dismissHint, dismissOnboardingBanner, downloadAllQcfFonts,
    downloadCurrentSurahAudio, downloadShareCard, editKhatmahPlan, endKahfSession, endKhatmahPlan, endReadingWirdSession, endWirdSession, enterDemoMode, exitDemoMode,
    expandAudioFromMini, exportBackup, finishListenerSession, finishMultiPageListenerSession, finishReadingWirdKhatmahFromMushaf,
    flagBridgeOpeningAyah, gradeCleanupAyah, gradeEndingsQuiz, gradeMutQuiz, gradeQuiz,
    graduateCleanupAyah, handlePageTileClick, handleReaderAyahClick, importBackup, inspireLivingAyahFromMushaf,
    jumpFromRadarDiff, jumpToAyah, jumpToPage, jumpToReadingRibbon, jumpToSearchAyah, jumpToWirdIndex, keepLivingAyahAnotherDay,
    loadAyahQuizQuestion, loadBridgeQuestion, loadMoreDrawerAyahSearch, loadMoreRadarTab,
    loadMoreReviewQueue, loadMutComparePage, loadPageTurnQuestion, loadPassageQuizQuestion,
    markBookmarkFixed, markSinglePageReviewed, markUnitAllMastered, markUnitReviewedToday,
    navigateListenerPage, navigateWirdOrMushaf, onAudioAyahRepeatChange, onAudioRangeChange,
    onAudioRangeRepeatChange, onMobileLocationPillClick, onMutLinkSearchInput, onQuizScopeChange,
    onRadarTabSearchInput, onReadingWirdPaceInput, onReadingWirdStartInput, onSearchInput, onSpreadDaysInputChange, onboardingQuickPick, onboardingStartReview,
    openBookmarksView, openCallsRadarSheet, openDailyQuoteModal, openDrawerAndFocusSearch, openFeedbackLink,
    openFullMapModal, openGuideModal, openListenerSummary, openLivingStepSheet, openMoreSheet, openMushafDrawer, openPageReader,
    openQuickFill, openRadarDiffModal, openReaderMutCompareFromEditor, openReaderMutSheet, openReadingWirdSettings, openReviewSettingsSheet, openShareCardModal, openTadabburHistorySheet, openTadabburVerseInMushaf, openUnitModal, pauseReadingWird, pickBookmarkReason, pickLivingAyahContext,
    pickMutLinkManual, pickMutLinkTwin, pickTajweedSubtype, playSavedOfflineSurah, playSingleAyah, promoteAyahToLivingFromMushaf, promoteCallToLiving, promoteMoodVerseToLiving, quickLinkMutashabih,
    quickReviewGrade, rehideReaderAyah, removeBookmark, removeCurrentAyahBookmark,
    renderMyMutashabihat, renderQuickFillSurahs, renderReaderMutBar, resetAllData,
    resetMushafAutoFit, resetQuiz, restartReadingKhatmah, returnFromMushafReader, returnToCurrentWirdPage,
    revealBridgeFull, revealBridgeStep, revealCleanupAyah, revealEndingsAnswer, revealFullPassage,
    revealMutQuizAnswer, revealNextPassageAyah, reviewMutPair, runNativeInstall, runSmartExtract,
    runToastUndo, saveCurrentAyahBookmark, saveKhatmahPlan, saveLivingStepFromSheet, savePageNote, saveRadarPairToMyMut, saveReadingWirdConfig,
    selectAllQuickFill, selectBrush, selectDrawerUnit, selectLivingStepContextDraft, selectRadarModalTwin, selectReaderAyah, selectTadabburMood,
    setBmFilter, setCallsRadarCategory, setCallsRadarScope, setDrawerAyahSearchScope, setFilter, setKhatmahQuickDays, setKhatmahScope,
    setListenerPageRating, setLivingAyah, setMapFilter, setMushafMode, setMutSub, setQuickFillTab,
    setQuizIncludeRadar, setQuizMode, setQuizShowSurah, setRadarScope, setRadarTabType,
    setReaderPageStatus, setReadingWirdDraftMode, setReadingWirdDraftPace, setSinglePageStatus, setSpreadDraftDays, setSpreadDraftScope, setTadabburHistoryTab, setTajweedFilter, setUnitTool, setWirdSubTab, shareAchievementCard, shareApp,
    showQuizHint, showTafsir, skipQuizQuestion, startErrorCleaningSession, startKahfSession, startListenerMode,
    startQuiz, startReadingWirdSession, startWirdSession, stepAudioAyah, stopAudioPlayback, switchQuizToPagesMode, switchTab,
    syncKhatmahToDailyTarget, syncReadingWirdStartFromRibbon, toggleAllPreview, toggleAudioBar, toggleAudioPlay,
    toggleDailyQuoteSetting, toggleFocusMode, toggleListenerSaveFlag, toggleMobileReaderTray,
    toggleMushafDrawer, toggleMutLinkManual, toggleQuickFillId, toggleRadarLayer, toggleReaderMask,
    toggleReaderMutPanel, toggleReaderPaper, toggleReaderToolsSheet, toggleReadingRibbon, toggleReviewRowExpand,
    toggleTajweedMode, toggleTheme, triggerPwaInstall, updateKhatmahPreview, updateLivingAyahStep, updatePreviewMutItem,
    updateQuickFillSummary, updateSettings
  });
}

// Hydrate full Fatir 35:32 verse at bottom of Tab 5 («المزيد») directly from bundled local Quran dataset
let _moreFooterVerseHydrated = false;
async function hydrateMoreFooterVerse() {
  const el = document.getElementById('moreFooterVerseText');
  if (!el || _moreFooterVerseHydrated) return;
  const pages = bundledMushafPages || (typeof fetch === 'function' ? await loadBundledMushaf().catch(() => null) : null);
  const tuples = pages?.['438'];
  if (!Array.isArray(tuples)) return;
  const found = tuples.find(t => Number(t[0]) === 35 && Number(t[1]) === 32);
  if (!found || !found[2]) return;
  el.innerHTML = `﴿${adaptUthmanicHafsGlyphsHtml(escapeHtml(String(found[2]).trim()))}﴾`;
  _moreFooterVerseHydrated = true;
}

// Calm cold-launch splash dismissal (once per session, respects prefers-reduced-motion)
function scheduleAppSplashDismiss() {
  const splash = document.getElementById('appSplash');
  if (!splash) return false;
  const alreadySkipped = document.documentElement?.classList?.contains('splash-skip');
  try { sessionStorage.setItem('atqin_splash_shown', '1'); } catch {}
  const reducedMotion = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (alreadySkipped || reducedMotion) {
    splash.hidden = true;
    splash.style.display = 'none';
    return false;
  }
  setTimeout(() => {
    splash.classList.add('is-fading');
    setTimeout(() => {
      splash.hidden = true;
      splash.style.display = 'none';
    }, 360);
  }, 900);
  return true;
}

// Boot
safeBootStep('purgeOldCaches', purgeOldCaches);
document.body?.classList?.add('tab-mushaf-active');
safeBootStep('applyTheme', applyTheme);
const _splashShownOnBoot = (() => {
  try { return scheduleAppSplashDismiss(); } catch { return false; }
})();
safeBootStep('syncFeedbackVisibility', syncFeedbackVisibility);
safeBootStep('initQuickFillSelects', initQuickFillSelects);
safeBootStep('initReciterSelect', initReciterSelect);
safeBootStep('updateStorageUsageUI', updateStorageUsageUI);
safeBootStep('renderQcfFontManager', renderQcfFontManager);
safeBootStep('syncDailyQuoteSettingUI', syncDailyQuoteSettingUI);
safeBootStep('syncAppVersionUI', syncAppVersionUI);
safeBootStep('syncMushafDrawerA11y', syncMushafDrawerA11y);
safeBootStep('syncMobileFloatingHud', syncMobileFloatingHud);
safeBootStep('syncRadarUI', syncRadarUI);
safeBootStep('bindKahfVisibilityListener', bindKahfVisibilityListener);
safeBootStep('renderAll', renderAll);
if (typeof fetch === 'function') {
  safeBootStep('openPageReader', () => {
    const p = resolveInitialMushafPage(state, getLastReadPage());
    Promise.resolve(openPageReader(p)).catch((err) => {
      try { console.warn('[Atqin boot] openPageReader', err); } catch {}
    });
  });
  // Support PWA app-icon shortcut deep links (e.g. ./?tab=review | quiz | mutashabihat | backup)
  safeBootStep('applyShortcutTab', () => {
    if (typeof window === 'undefined' || !window.location?.search) return;
    const reqTab = new URLSearchParams(window.location.search).get('tab');
    if (reqTab && ['review', 'quiz', 'mutashabihat', 'backup'].includes(reqTab)) {
      switchTab(reqTab, true);
    }
  });
  setTimeout(() => safeBootStep('dailyQuote', maybeShowDailyQuoteOnBoot), _splashShownOnBoot ? 1400 : 450);
}

// Non-blocking background hydration of bundled 604-page Mushaf, Drawer pre-warm & Radar after initial paint
(() => {
  const prewarmDrawer = () => {
    if (!isDesktopDrawerMode() && !mushafDrawerOpen && dirtyTabs.drawerDataDirty) {
      safeBootStep('prewarmMushafDrawer', renderMushaf);
    }
    safeBootStep('prewarmAyahEditor', prewarmAyahEditor);
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(prewarmDrawer, { timeout: 1400 });
  else setTimeout(prewarmDrawer, 700);

  const warm = () => {
    if (typeof fetch !== 'function') return;
    loadBundledMushaf().then(() => {
      safeBootStep('hydrateMoreFooterVerse', hydrateMoreFooterVerse);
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
