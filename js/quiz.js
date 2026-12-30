// ========================
// TAB 3 («اختبرني»): ALL 6 QUIZ MODES (PASSAGE, BRIDGES, CLEANUP, PAGES, MUTASHABIHAT, ENDINGS)
// Imports ./state.js, ./search.js, ./audio.js, ./radar.js (strictly acyclic).
// ========================

import {
  state,
  setState,
  isPageNumber,
  escapeHtml,
  escapeAttr,
  todayStr,
  daysSince,
  getSurahName,
  getSurahsForPage,
  toArabicIndic,
  statusArabic,
  isSinglePageSurah,
  getPage,
  isPageOverdue,
  setPageData,
  snapshotPage,
  restorePageSnapshot,
  saveState,
  getBookmarksArray,
  getBookmarksCountMap,
  getBookmarksForPage,
  getSurahsTable,
  getJuzsTable,
  getBookmarkReasons,
  getTajweedSubtypes
} from './state.js';

import {
  findOfflineAyahByKey
} from './search.js';

import {
  playSingleAyah,
  stopAudioPlayback
} from './audio.js';

import {
  radarGraphData,
  getRadarCore,
  loadMutashabihatRadar,
  buildRadarQuizEntries,
  getNextAyahContinuation,
  renderRadarDiffPairHtml,
  formatMutAyahLabel
} from './radar.js';

export let quizState = null;
export let quizMode = 'passage'; // 'passage' | 'bridges' | 'cleanup' | 'pages' | 'mutashabihat' | 'endings'
export let quizShowSurah = true;

let quizDeps = {
  fetchQuranPage: async () => [],
  loadBundledMushaf: async () => null,
  openPageReader: async () => {},
  switchTab: () => {},
  renderAll: () => {},
  renderGlobalStats: () => {},
  syncHintVisibility: () => {},
  syncWakeLock: () => {},
  buildRatingButtonsHtml: () => '',
  splitFirstTwoWords: (t) => ({ head: t, rest: '' }),
  showToast: () => {},
  toastWithUndo: () => {},
  haptic: () => {}
};

export function initQuizModule(deps = {}) {
  quizDeps = { ...quizDeps, ...deps };
  bindQuizModeKeyNav();
}

export function switchQuizToPagesMode() {
  if (!quizState) return;
  quizState.mode = 'pages';
  renderQuizCard();
}

export function showQuizHint() {
  if (!quizState) return;
  quizState.showHint = true;
  renderQuizCard();
}

// ========================
// 10. SMART EXAMINER (QUIZ)
// ========================
export function onQuizScopeChange() {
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

export function setQuizShowSurah(show) {
  quizShowSurah = Boolean(show);
  const cb = document.getElementById('quizShowSurahToggle');
  if (cb) cb.checked = quizShowSurah;
  if (quizState) renderQuizCard();
}

export function setQuizMode(mode) {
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

export function syncQuizSurahOptionsForMode() {
  const qs = document.getElementById('quizSurahSelect');
  if (!qs) return;
  const isBridges = quizMode === 'bridges';
  for (let i = 0; i < qs.options.length; i++) {
    const opt = qs.options[i];
    const s = getSurahsTable().find(x => x.id === Number(opt.value));
    if (!s) continue;
    const baseLabel = `${s.id}. سورة ${s.name} (ص ${s.start}${s.end > s.start ? '–' + s.end : ''})`;
    const single = isSinglePageSurah(s);
    opt.disabled = isBridges && single;
    opt.textContent = (isBridges && single) ? `${baseLabel} — صفحة واحدة` : baseLabel;
  }
  if (isBridges) {
    const curS = getSurahsTable().find(x => x.id === Number(qs.value));
    if (isSinglePageSurah(curS)) qs.value = '2';
  }
}

export function syncQuizSetupUI() {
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
          <button type="button" class="btn btn-outline btn-sm" style="margin-top:8px;" onclick="quizDeps.switchTab('mutashabihat')">فتح المتشابهات</button>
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
export function buildConsecutiveBridgePairs(pagesObj, scopePages = null, bmMap = null) {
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

export function buildBridgePrompt(curAyahs, nextAyahs, p, nextP) {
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

export function applyErrorCleaningOutcome(bookmark, passed, threshold = 2) {
  const prev = Math.max(0, Number(bookmark?.cleanStreak) || 0);
  if (!passed) return { nextStreak: 0, graduated: false };
  const nextStreak = prev + 1;
  return { nextStreak, graduated: nextStreak >= threshold };
}

export function countWords(text) {
  const s = String(text || '').trim();
  return s ? s.split(/\s+/).length : 0;
}

export function extractAyahOpening(text) {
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
export function buildRecitationPassage(pageAyahsMap, startPage, memorizedPages, options = {}) {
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

export function getQuizScopeAllowedPages(scope) {
  const allowed = new Set();
  if (scope === 'surah' || scope === 'juz') {
    const unitId = parseInt(document.getElementById(scope === 'surah' ? 'quizSurahSelect' : 'quizJuzSelect')?.value, 10);
    const unit = scope === 'surah' ? getSurahsTable().find(s => s.id === unitId) : getJuzsTable().find(j => j.id === unitId);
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

export function startErrorCleaningSession() {
  const bms = getBookmarksArray().sort((a, b) =>
    ((Number(a.cleanStreak) || 0) - (Number(b.cleanStreak) || 0)) ||
    (a.page - b.page) || (a.surah - b.surah) || (a.ayah - b.ayah)
  );
  quizDeps.switchTab('quiz');
  setQuizMode('cleanup');
  if (!bms.length) {
    resetQuiz();
    quizDeps.showToast('لا توجد آيات معلّمة للتنظيف حالياً');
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
  quizDeps.syncWakeLock();
  loadCleanupQuestion();
}

export async function loadCleanupQuestion() {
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
    const ayahs = await quizDeps.fetchQuranPage(bm.page).catch(() => null);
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

export function revealCleanupAyah() {
  if (!quizState || quizState.mode !== 'cleanup') return;
  quizState.cleanupRevealed = true;
  quizDeps.haptic(8);
  renderQuizCard();
}

export function gradeCleanupAyah(passed) {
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
  quizDeps.haptic(passed ? 12 : 18);

  if (outcome.graduated) {
    quizState.cleanupGraduating = true;
    quizDeps.renderGlobalStats();
    renderQuizCard();
    return;
  }

  if (!passed) quizState.cleanupRetryCount++;
  quizState.index++;
  quizDeps.renderGlobalStats();
  loadCleanupQuestion();
}

export function graduateCleanupAyah(removeFlag) {
  if (!quizState || quizState.mode !== 'cleanup' || !quizState.cleanupQ) return;
  stopAudioPlayback();
  const key = quizState.cleanupQ.bm.key;
  const before = JSON.stringify(state);
  if (removeFlag) {
    delete state.ayahBookmarks[key];
    quizState.cleanupCleanedCount++;
    saveState();
    quizDeps.toastWithUndo('ما شاء الله! تمت إزالة العلامة بعد التثبيت', before);
  } else {
    if (state.ayahBookmarks[key]) {
      state.ayahBookmarks[key].cleanStreak = 0;
      state.ayahBookmarks[key].updatedAt = todayStr();
    }
    quizState.cleanupKeptCount++;
    saveState();
    quizDeps.showToast('أُبقيت الآية للمراجعة لاحقاً');
  }
  quizState.cleanupGraduating = false;
  quizState.index++;
  quizDeps.renderGlobalStats();
  loadCleanupQuestion();
}

export function buildMutashabihatQuizQueue(personalList = [], libraryList = [], pagesMap = {}, scopeSet = null, count = 10, radarEntries = []) {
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

export function startQuiz() {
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
      const unit = scope === 'surah' ? getSurahsTable().find(s => s.id === unitId) : getJuzsTable().find(j => j.id === unitId);
      if (!unit) return quizDeps.showToast('اختر نطاقاً صالحاً');
      if (scope === 'surah' && isSinglePageSurah(unit)) {
        return quizDeps.showToast('هذه السورة في صفحة واحدة فقط — اختر سورة من صفحتين فأكثر أو جزءاً');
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
      return quizDeps.showToast('تحتاج صفحتين متتاليتين محفوظتين على الأقل لجسور الصفحات');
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
    quizDeps.syncWakeLock();
    loadBridgeQuestion();
    return;
  }

  const maxPage = 604;
  const pool = [];
  const allowedPages = getQuizScopeAllowedPages(scope);

  if (scope === 'surah' || scope === 'juz') {
    const unitId = parseInt(document.getElementById(scope === 'surah' ? 'quizSurahSelect' : 'quizJuzSelect').value, 10);
    const unit = scope === 'surah' ? getSurahsTable().find(s => s.id === unitId) : getJuzsTable().find(j => j.id === unitId);
    if (!unit) return quizDeps.showToast('اختر نطاقاً صالحاً');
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

  if (!pool.length) return quizDeps.showToast('لا توجد صفحات في هذا النطاق بعد!');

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
  quizDeps.syncWakeLock();
  if (quizMode === 'passage') loadPassageQuizQuestion();
  else renderQuizCard();
}

export async function loadBridgeQuestion() {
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
    const [curAyahs, nextAyahs] = await Promise.all([quizDeps.fetchQuranPage(p), quizDeps.fetchQuranPage(nextP)]);
    if (!quizState || quizState.pages[quizState.index] !== p) return;
    const bridge = buildBridgePrompt(curAyahs, nextAyahs, p, nextP);
    if (!bridge) throw new Error('صفحة فارغة');

    quizState.bridgeQ = bridge;
    quizState.ayahLoading = false;
    renderQuizCard();

    const upcomingP = quizState.pages[quizState.index + 1];
    if (upcomingP && upcomingP < 604) {
      quizDeps.fetchQuranPage(upcomingP).catch(() => {});
      quizDeps.fetchQuranPage(upcomingP + 1).catch(() => {});
    }
  } catch (err) {
    if (!quizState) return;
    quizState.ayahLoading = false;
    quizState.ayahError = 'تعذر تحميل الصفحتين (تأكد من الاتصال بالإنترنت، أو جرّب الاختبار برقم الصفحة أوفلاين).';
    renderQuizCard();
  }
}

export function revealBridgeStep() {
  if (!quizState || !quizState.bridgeQ) return;
  quizState.bridgeStage = Math.min(2, (quizState.bridgeStage || 0) + 1);
  quizDeps.haptic(8);
  renderQuizCard();
}

export function revealBridgeFull() {
  if (!quizState || !quizState.bridgeQ) return;
  quizState.bridgeStage = 2;
  quizDeps.haptic(10);
  renderQuizCard();
}

export function flagBridgeOpeningAyah() {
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
  quizDeps.haptic(14);
  quizDeps.renderGlobalStats();
  renderQuizCard();
  quizDeps.showToast(`تم تعليم بداية ص ${nextP} للمراجعة في «تنظيف الأخطاء»`);
}

export async function loadPassageQuizQuestion(forceRandom = false) {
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
      quizDeps.fetchQuranPage(p),
      wantsNext ? quizDeps.fetchQuranPage(p + 1).catch(() => null) : Promise.resolve(null)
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
      quizDeps.fetchQuranPage(upcomingP).catch(() => {});
      if (upcomingP < 604 && allowed.has(upcomingP + 1)) quizDeps.fetchQuranPage(upcomingP + 1).catch(() => {});
    }
  } catch (err) {
    if (!quizState) return;
    quizState.ayahLoading = false;
    quizState.ayahError = 'تعذر تحميل آيات هذه الصفحة (تأكد من الاتصال بالإنترنت، أو جرّب الاختبار برقم الصفحة أوفلاين).';
    renderQuizCard();
  }
}

export function advancePassageReveal(currentRevealed, totalAyahs, mode = 'next') {
  const max = Math.max(0, Number(totalAyahs) || 0);
  const cur = Math.max(0, Number(currentRevealed) || 0);
  if (mode === 'full') return max;
  return Math.min(max, cur + 1);
}

export function revealNextPassageAyah() {
  if (!quizState || !quizState.passageQ) return;
  quizState.revealedCount = advancePassageReveal(quizState.revealedCount || 0, quizState.passageQ.ayahCount, 'next');
  quizDeps.haptic(8);
  renderQuizCard();
}

export function revealFullPassage() {
  if (!quizState || !quizState.passageQ) return;
  quizState.revealedCount = advancePassageReveal(quizState.revealedCount || 0, quizState.passageQ.ayahCount, 'full');
  quizDeps.haptic(10);
  renderQuizCard();
}

export function setQuizIncludeRadar(enabled) {
  state.settings.quizIncludeRadar = Boolean(enabled);
  saveState();
  if (state.settings.quizIncludeRadar && !radarGraphData) {
    loadMutashabihatRadar().then(() => syncQuizSetupUI());
  } else {
    syncQuizSetupUI();
  }
}

export async function startMutashabihatQuiz(count = 5, scope = 'weighted') {
  let scopeSet = null;
  if (scope === 'surah' || scope === 'juz') {
    const unitId = parseInt(document.getElementById(scope === 'surah' ? 'quizSurahSelect' : 'quizJuzSelect').value, 10);
    const unit = scope === 'surah' ? getSurahsTable().find(s => s.id === unitId) : getJuzsTable().find(j => j.id === unitId);
    if (!unit) return quizDeps.showToast('اختر نطاقاً صالحاً');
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
    return quizDeps.showToast('لا توجد متشابهات مطابقة للنطاق الحالي');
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
  quizDeps.syncWakeLock();
  loadMutQuizQuestion();
}

export async function loadMutQuizQuestion() {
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
    await quizDeps.loadBundledMushaf().catch(() => {});
    const [p1Ayahs, p2Ayahs] = await Promise.all([quizDeps.fetchQuranPage(item.p1), quizDeps.fetchQuranPage(item.p2)]);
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

export function revealMutQuizAnswer() {
  if (!quizState || quizState.mode !== 'mutashabihat') return;
  quizState.mutRevealed = true;
  quizDeps.haptic(8);
  renderQuizCard();
}

export function gradeMutQuiz(level) {
  if (!quizState || quizState.mode !== 'mutashabihat' || !quizState.mutQ) return;
  stopAudioPlayback();
  quizDeps.haptic(10);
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
  quizDeps.showToast(`تم التقييم: ${label}`, () => {
    try {
      setState(JSON.parse(before));
      saveState();
      if (quizState && quizState.mode === 'mutashabihat') {
        quizState.results.pop();
        quizState.index = prevIdx;
        loadMutQuizQuestion();
      }
      quizDeps.renderAll();
    } catch {}
  });
}

const WAQF_STANDALONE_RE = /^[\u06D6-\u06ED\u06DE\u06E9]+$/;

export function splitAyahEnding(text) {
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

export async function startEndingsQuiz(count = 5, scope = 'weighted') {
  const scopePages = [];
  if (scope === 'surah' || scope === 'juz') {
    const unitId = parseInt(document.getElementById(scope === 'surah' ? 'quizSurahSelect' : 'quizJuzSelect').value, 10);
    const unit = scope === 'surah' ? getSurahsTable().find(s => s.id === unitId) : getJuzsTable().find(j => j.id === unitId);
    if (!unit) return quizDeps.showToast('اختر نطاقاً صالحاً');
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
    return quizDeps.showToast('لا توجد صفحات محفوظة مطابقة للنطاق المختار');
  }

  await quizDeps.loadBundledMushaf().catch(() => {});
  const candidates = [];
  for (let i = 0; i < scopePages.length; i++) {
    const p = scopePages[i];
    try {
      const ayahs = await quizDeps.fetchQuranPage(p);
      ayahs.forEach(a => {
        const split = splitAyahEnding(a.text);
        if (split) candidates.push({ ...a, page: p, split });
      });
    } catch {}
  }
  if (!candidates.length) {
    return quizDeps.showToast('لم يتم العثور على آيات طويلة كافية (6 كلمات فأكثر) في هذا النطاق');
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
  quizDeps.syncWakeLock();
  renderQuizCard();
}

export function revealEndingsAnswer() {
  if (!quizState || quizState.mode !== 'endings') return;
  quizState.endingRevealed = true;
  quizDeps.haptic(8);
  renderQuizCard();
}

export function gradeEndingsQuiz(grade) {
  if (!quizState || quizState.mode !== 'endings') return;
  stopAudioPlayback();
  quizDeps.haptic(10);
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
  quizDeps.renderGlobalStats();
  quizDeps.showToast(`تم التقييم: ${statusArabic(grade)}`, () => {
    restorePageSnapshot(snap);
    if (quizState && quizState.mode === 'endings') {
      quizState.results.pop();
      quizState.index = prevIdx;
      quizState.endingRevealed = true;
      renderQuizCard();
    }
    quizDeps.renderGlobalStats();
    quizDeps.showToast(`تم التراجع عن تقييم ص ${p}`);
  });
}

export function skipQuizQuestion() {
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

export async function loadPageTurnQuestion() {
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
    const [curAyahs, nextAyahs] = await Promise.all([quizDeps.fetchQuranPage(p), quizDeps.fetchQuranPage(nextP)]);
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
      quizDeps.fetchQuranPage(upcomingP).catch(() => {});
      quizDeps.fetchQuranPage(upcomingP + 1).catch(() => {});
    }
  } catch (err) {
    if (!quizState) return;
    quizState.ayahLoading = false;
    quizState.ayahError = 'تعذر تحميل الصفحتين (تأكد من الاتصال بالإنترنت، أو جرّب اختبار الصفحات أوفلاين).';
    renderQuizCard();
  }
}

export async function loadAyahQuizQuestion(forceRandom = false) {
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
    const ayahs = await quizDeps.fetchQuranPage(p);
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
    if (nextP) quizDeps.fetchQuranPage(nextP).catch(() => {});
  } catch (err) {
    if (!quizState) return;
    quizState.ayahLoading = false;
    quizState.ayahError = 'تعذر تحميل آيات هذه الصفحة (تأكد من الاتصال بالإنترنت، أو جرّب اختبار الصفحات أوفلاين).';
    renderQuizCard();
  }
}

export function advanceAyahQuizReveal() {
  if (!quizState || !quizState.ayahQ) return;
  quizState.answerStage = Math.min(2, (quizState.answerStage || 0) + 1);
  quizDeps.haptic(8);
  renderQuizCard();
}

export function renderQuizCard() {
  const stage = document.getElementById('quizStage');
  if (!quizState) return;

  // === FEATURE 5: AYAH ENDINGS QUIZ (اختبار خواتيم الآيات) ===
  if (quizState.mode === 'endings') {
    const total = quizState.endingsQueue.length;
    if (quizState.index >= total) {
      quizDeps.syncWakeLock();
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
      quizDeps.renderGlobalStats();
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
        <button type="button" class="pq-text-link" onclick="quizDeps.openPageReader(${item.page}, '${escapeAttr(item.key)}')">${hideLoc ? 'فتح في المصحف' : `فتح ص ${item.page} في المصحف`}</button>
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
          ${quizDeps.buildRatingButtonsHtml('gradeEndingsQuiz', '', '')}
        </div>
      </div>
      <div class="pq-secondary-links">
        <button type="button" class="pq-text-link" onclick="skipQuizQuestion()">تخطّي دون تقييم</button>
        <span aria-hidden="true" style="color:var(--border-strong);">·</span>
        <button type="button" class="pq-text-link" onclick="quizDeps.openPageReader(${item.page}, '${escapeAttr(item.key)}')">فتح ص ${item.page} في المصحف</button>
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
      quizDeps.syncWakeLock();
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
            <button type="button" class="btn btn-outline" onclick="quizDeps.switchTab('mutashabihat')">فتح المتشابهات</button>
          </div>
        </div>
      `;
      quizDeps.renderGlobalStats();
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
            <button type="button" class="pq-text-link" onclick="quizDeps.openPageReader(${item.p1}${item.ayah1Key ? `, '${escapeAttr(item.ayah1Key)}'` : ''})">فتح في المصحف</button>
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
            <button type="button" class="pq-text-link" onclick="quizDeps.openPageReader(${item.p1}${item.ayah1Key ? `, '${escapeAttr(item.ayah1Key)}'` : ''})">فتح ص ${item.p1}</button>
            <span aria-hidden="true" style="color:var(--border-strong);">·</span>
            <button type="button" class="pq-text-link" onclick="quizDeps.openPageReader(${item.p2}${item.ayah2Key ? `, '${escapeAttr(item.ayah2Key)}'` : ''})">فتح ص ${item.p2}</button>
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
      quizDeps.syncWakeLock();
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
      quizDeps.renderGlobalStats();
      return;
    }

    const q = quizState.cleanupQ;
    if (!q || !q.bm) {
      stage.innerHTML = `<div class="card empty-state">جاري تجهيز الآية...</div>`;
      return;
    }
    const bm = state.ayahBookmarks[q.bm.key] || q.bm;
    const r = getBookmarkReasons()[bm.reason] || getBookmarkReasons().general;
    const tjLbl = (bm.reason === 'tajweed' && bm.tajweedType && getTajweedSubtypes()[bm.tajweedType])
      ? ` · ${getTajweedSubtypes()[bm.tajweedType]}` : '';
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
              <button type="button" class="btn btn-outline btn-sm" onclick="quizDeps.openPageReader(${bm.page}, '${escapeAttr(bm.key)}')">فتح ص ${bm.page}</button>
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
    quizDeps.syncWakeLock();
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
          <button type="button" class="btn btn-outline" onclick="quizDeps.switchTab('review')">الذهاب لورد المراجعة</button>
        </div>
      </div>
    `;
    quizDeps.renderGlobalStats();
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
            <button type="button" class="btn btn-outline btn-sm" onclick="switchQuizToPagesMode()">إكمال برقم الصفحة (أوفلاين)</button>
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
            <button type="button" class="btn btn-outline btn-sm" onclick="quizDeps.openPageReader(${nextP}, '${escapeAttr(opening.key)}')">فتح ص ${nextP}</button>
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
            ${quizDeps.buildRatingButtonsHtml('gradeQuiz', '', '')}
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
            <button type="button" class="btn btn-outline btn-sm" onclick="switchQuizToPagesMode()">إكمال برقم الصفحة (أوفلاين)</button>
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
              ${quizDeps.buildRatingButtonsHtml('gradeQuiz', '', '')}
            </div>
          </div>
        ` : ''}

        <div class="pq-secondary-links">
          <button type="button" class="pq-text-link" onclick="skipQuizQuestion()">${revealed > 0 ? 'تخطّي دون تقييم' : 'تخطّي السؤال'}</button>
          <span aria-hidden="true" style="color:var(--border-strong);">·</span>
          <button type="button" class="pq-text-link" onclick="quizDeps.openPageReader(${pq.startPage}, '${escapeAttr(firstAyah.key)}')">${hideLocation ? 'فتح في المصحف' : `فتح ص ${pq.startPage} في المصحف`}</button>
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
            <button type="button" class="btn btn-outline btn-sm" onclick="switchQuizToPagesMode()">إكمال كاختبار صفحات</button>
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
                const parts = quizDeps.splitFirstTwoWords(a.text);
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
          <button type="button" class="btn btn-soft btn-sm" onclick="quizDeps.openPageReader(${isTurn ? nextP : p}, '${escapeAttr(isTurn ? (followAyahs[0]?.key || '') : promptAyah.key)}')">${isTurn ? `فتح ص ${nextP}` : 'فتح الصفحة كاملة'}</button>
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
            ${quizDeps.buildRatingButtonsHtml('gradeQuiz', '', '')}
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
          <button type="button" class="btn btn-soft btn-sm" onclick="quizDeps.openPageReader(${p})">فتح نص الصفحة للتحقق وتحديد الأخطاء</button>
          ${(pd.note || muts.length || bms.length) && !quizState.showHint ? `<button type="button" class="btn btn-outline btn-sm" onclick="showQuizHint()">إظهار ملاحظاتي</button>` : ''}
        </div>

        ${quizState.showHint ? `
          <div style="background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:10px;text-align:right;font-size:0.82rem;margin-top:12px;">
            ${pd.note ? `<div><b>ملاحظتك:</b> ${escapeHtml(pd.note)}</div>` : ''}
            ${bms.map(b => `<div><b>آية ${b.ayah}:</b> ${escapeHtml(b.note || getBookmarkReasons()[b.reason]?.label || '')}</div>`).join('')}
            ${muts.map(m => `<div><b>متشابه مع ص ${m.p1===p?m.p2:m.p1}:</b> ${escapeHtml(m.note)}</div>`).join('')}
          </div>
        ` : ''}

        <div style="font-size:0.82rem;font-weight:700;margin-top:18px;">كيف كان أداؤك في التسميع؟</div>
        <div class="quiz-grade-row">
          ${quizDeps.buildRatingButtonsHtml('gradeQuiz', '', '')}
        </div>
        <button type="button" class="btn btn-outline quiz-next-btn" onclick="skipQuizQuestion()">سؤال جديد دون تغيير التقييم ←</button>
      </div>
    </div>
  `;
}

export function gradeQuiz(grade) {
  stopAudioPlayback();
  quizDeps.haptic(10);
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
  quizDeps.showToast(`ص ${targetP}: ${statusArabic(grade)}`, () => {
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
    quizDeps.syncWakeLock();
    quizDeps.renderGlobalStats();
    renderQuizCard();
  });
}

export function resetQuiz() {
  stopAudioPlayback();
  quizState = null;
  quizDeps.syncWakeLock();
  document.getElementById('quizSetupCard').style.display = 'block';
  document.getElementById('quizStage').style.display = 'none';
  quizDeps.syncHintVisibility('quiz');
  syncQuizSetupUI();
}

let _quizKeyNavBound = false;
export function bindQuizModeKeyNav() {
  if (_quizKeyNavBound || typeof document === 'undefined') return;
  _quizKeyNavBound = true;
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

}
