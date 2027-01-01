// ========================
// TAB 2 («ورد اليوم»): DUAL-WIRD HUB (ورد المراجعة + ورد القراءة)
// SPACED REPETITION, EVEN DISTRIBUTION, KHATMAH PLANNER, ACTIVE WIRD & READING SESSIONS
// Imports only ./state.js (zero circular dependencies).
// ========================

import {
  state,
  dirtyTabs,
  isPageNumber,
  escapeHtml,
  todayStr,
  dateAddDays,
  daysSince,
  pruneExpiredDeferrals,
  sanitizeReadingWird,
  sanitizeReviewSpreadPlan,
  defaultReadingWird,
  KAHF_START_PAGE,
  KAHF_END_PAGE,
  KAHF_TOTAL_PAGES,
  defaultKahfState,
  getSurahsForPage,
  getSurahName,
  pageLabel,
  statusArabic,
  clampSettingInt,
  getPage,
  isPageOverdue,
  getUnitStats,
  setPageData,
  snapshotPage,
  restorePageSnapshot,
  saveState,
  getBookmarksCountMap,
  getMutashabihatCountMap
} from './state.js';

let wirdDeps = {
  getReaderPage: () => null,
  getReaderMobileTray: () => null,
  setReaderMobileTray: () => {},
  openPageReader: async () => {},
  navigateReaderPage: () => {},
  openQuickFill: () => {},
  switchTab: () => {},
  renderGlobalStats: () => {},
  syncMobileFloatingHud: () => {},
  fitMushafToViewport: () => {},
  buildRatingButtonsHtml: () => '',
  isDesktopDrawerMode: () => false,
  renderTadabbur: () => {},
  showToast: () => {},
  toastWithUndo: () => {},
  haptic: () => {}
};

export function initWirdModule(deps = {}) {
  wirdDeps = { ...wirdDeps, ...deps };
}

// ========================
// 1. EVEN BACKLOG / MEMORIZED DISTRIBUTION MATH
// ========================

/**
 * Evenly distributes `items` over `days` days (`Math.ceil(N / D)` for today,
 * remaining pages balanced cleanly across days +1 .. +(days - 1)).
 */
export function buildEvenSpreadPlan(items, days = 5, today = todayStr()) {
  const list = (Array.isArray(items) ? items : [])
    .map(x => (typeof x === 'number' ? x : Number(x?.p)))
    .filter(isPageNumber);
  const unique = [...new Set(list)];
  const totalDays = Math.max(2, Math.min(60, Math.floor(Number(days) || 5)));
  if (!unique.length) {
    return {
      totalPages: 0,
      days: totalDays,
      perDay: 0,
      keepTodayCount: 0,
      deferredCount: 0,
      deferrals: {},
      schedule: {},
      buckets: []
    };
  }
  const perDay = Math.max(1, Math.ceil(unique.length / totalDays));
  const keepToday = Math.min(unique.length, perDay);
  const deferrals = {};
  const schedule = {};
  const buckets = Array.from({ length: totalDays }, () => []);

  for (let i = 0; i < keepToday; i++) {
    const p = unique[i];
    schedule[String(p)] = today;
    buckets[0].push(p);
  }

  const remaining = unique.slice(keepToday);
  const futureDays = totalDays - 1;
  remaining.forEach((p, idx) => {
    const dayOffset = 1 + Math.floor((idx * futureDays) / remaining.length);
    const safeOffset = Math.min(futureDays, dayOffset);
    const dueDate = dateAddDays(today, safeOffset);
    deferrals[String(p)] = dueDate;
    schedule[String(p)] = dueDate;
    buckets[safeOffset].push(p);
  });

  return {
    totalPages: unique.length,
    days: totalDays,
    perDay,
    keepTodayCount: keepToday,
    deferredCount: Object.keys(deferrals).length,
    deferrals,
    schedule,
    buckets
  };
}

/**
 * Backward-compatible backlog spread helper:
 * - When `dailyTarget` is omitted / null / 0, computes even distribution `Math.ceil(N / days)`.
 * - When an explicit positive `dailyTarget` is passed (e.g. legacy tests), honors it cleanly.
 */
export function buildBacklogSpreadPlan(queue, dailyTarget = null, days = 5, today = todayStr()) {
  const items = Array.isArray(queue) ? queue : [];
  const totalDays = Math.max(2, Math.min(60, Math.floor(Number(days) || 5)));
  const explicitTarget = Number(dailyTarget);
  const useExplicit = Number.isFinite(explicitTarget) && explicitTarget > 0;
  const keepToday = items.length
    ? Math.max(1, Math.min(items.length, useExplicit ? Math.floor(explicitTarget) : Math.ceil(items.length / totalDays)))
    : 0;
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

export function collectMemorizedPagesForSpread(bmMap = getBookmarksCountMap()) {
  const list = [];
  for (let p = 1; p <= 604; p++) {
    const pd = getPage(p);
    if (pd.status === 'none') continue;
    const days = daysSince(pd.lastReviewed);
    const bms = bmMap[p] || 0;
    let priority = 0;
    if (pd.status === 'weak') priority = 1000 + Math.min(days, 300) + bms * 20;
    else if (pd.status === 'shaky') priority = 600 + Math.min(days, 300) + bms * 20;
    else if (bms > 0) priority = 420 + Math.min(days, 300) + bms * 25;
    else if (isPageOverdue(p)) priority = 300 + Math.min(days, 300);
    else priority = Math.min(days, 300) + (605 - p) * 0.001;
    list.push({ p, pd, priority });
  }
  return list.sort((a, b) => b.priority - a.priority);
}

// ========================
// 2. WIRD SESSION QUEUE & KHATMAH PACE HELPERS
// ========================
export function createWirdSession(queue, cap = 10, startPage = null) {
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

export function findNextUncompletedWirdIndex(session, fromIndex = session?.index ?? 0) {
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

export function stepWirdQueueNav(session, delta) {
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

export function advanceWirdSession(session, markCompleted = true) {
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

export function calculateKhatmahPace(plan, today = todayStr()) {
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

export function recordKhatmahPageReview(p) {
  const plan = state?.khatmahPlan;
  if (!plan || !isPageNumber(Number(p))) return;
  if (!Array.isArray(plan.reviewedPages)) plan.reviewedPages = [];
  const numP = Number(p);
  if (!plan.reviewedPages.includes(numP)) {
    plan.reviewedPages.push(numP);
  }
}

export function buildReviewQueue(bmMap = getBookmarksCountMap(), opts = {}) {
  const t = todayStr();
  const includeDeferred = Boolean(opts?.includeDeferred);
  const deferrals = state?.reviewDeferrals || {};
  const spreadPlan = sanitizeReviewSpreadPlan(state?.reviewSpreadPlan, t);
  const spreadSchedule = (spreadPlan && spreadPlan.scope === 'memorized' && spreadPlan.schedule) ? spreadPlan.schedule : null;
  const queue = [];

  for (let p = 1; p <= 604; p++) {
    const pd = getPage(p);
    if (pd.status === 'none') continue;
    if (pd.lastReviewed === t && pd.status !== 'weak') continue;
    if (!includeDeferred) {
      const defDate = deferrals[String(p)];
      if (defDate && defDate > t) continue;
    }

    const scheduledForSpread = Boolean(spreadSchedule && spreadSchedule[String(p)] && (includeDeferred || spreadSchedule[String(p)] <= t));
    const days = daysSince(pd.lastReviewed);
    const bms = bmMap[p] || 0;
    let priority = 0;
    let reason = '';
    if (pd.status === 'weak') { priority = 1000 + Math.min(days, 300) + bms * 20; reason = 'ضعيفة'; }
    else if (pd.status === 'shaky') { priority = 600 + Math.min(days, 300) + bms * 20; reason = 'تحتاج تثبيت'; }
    else if (bms > 0) { priority = 420 + Math.min(days, 300) + bms * 25; reason = `آيات معلّمة: ${bms}`; }
    else if (isPageOverdue(p)) { priority = 300 + Math.min(days, 300); reason = `متأخرة (${days} يوم)`; }
    else if (!pd.lastReviewed) { priority = 150; reason = 'لم تُراجع بعد'; }
    else if (scheduledForSpread) { priority = 120 + Math.min(days, 300); reason = 'ضمن خطة التوزيع'; }
    else continue;

    queue.push({ p, pd, priority, reason, bms });
  }
  return queue.sort((a, b) => b.priority - a.priority);
}

/**
 * SINGLE SOURCE OF TRUTH for all Tab 2 Review counters:
 * top progress pill, progress bar, primary green CTA, active Wird session cap, and bottom nav badge.
 */
export function getTodayReviewSummary(bmMap = getBookmarksCountMap()) {
  const t = todayStr();
  const deferrals = pruneExpiredDeferrals(state?.reviewDeferrals, t);
  const spreadPlan = sanitizeReviewSpreadPlan(state?.reviewSpreadPlan, t);
  const khatmahPace = state?.khatmahPlan ? calculateKhatmahPace(state.khatmahPlan, t) : null;

  // Explicit pace precedence: active spread plan -> active Khatmah plan -> fixed dailyTarget
  let baseGoal = clampSettingInt(state?.settings?.dailyTarget, 1, 100, 10);
  let activePlanType = null;
  let activePlanLabel = '';

  if (spreadPlan && (Object.keys(deferrals).length > 0 || spreadPlan.scope === 'memorized')) {
    baseGoal = spreadPlan.pagesPerDay;
    activePlanType = 'spread';
    const scopeTxt = spreadPlan.scope === 'memorized' ? 'كل محفوظك' : 'المستحقة';
    activePlanLabel = `خطة ${spreadPlan.days} أيام (${scopeTxt}) · ${spreadPlan.pagesPerDay} صفحات/يوم`;
  } else if (khatmahPace && khatmahPace.remainingPages > 0 && khatmahPace.pagesPerDay > 0) {
    baseGoal = khatmahPace.pagesPerDay;
    activePlanType = 'khatmah';
    activePlanLabel = `خطة ختمة · ${khatmahPace.pagesPerDay} صفحات/يوم (${khatmahPace.daysLeft} يوم)`;
  }

  const doneToday = (state?.dailyLog?.[t] || []).length;
  const queue = buildReviewQueue(bmMap);
  const totalBacklog = buildReviewQueue(bmMap, { includeDeferred: true }).length;

  let goal = baseGoal;
  if (queue.length === 0) {
    goal = doneToday > 0 ? doneToday : baseGoal;
  } else if (doneToday < baseGoal) {
    // Never show an impossible goal higher than what is actually due today + already completed today
    goal = Math.min(baseGoal, doneToday + queue.length);
  } else {
    goal = baseGoal;
  }

  const remaining = Math.min(queue.length, Math.max(0, goal - doneToday));
  const sessionPages = remaining > 0
    ? queue.slice(0, remaining)
    : queue.slice(0, Math.min(queue.length, Math.max(1, baseGoal)));
  const pct = goal > 0 ? Math.min(100, Math.round((doneToday / goal) * 100)) : 0;

  return {
    goal,
    baseGoal,
    doneToday,
    remaining,
    totalBacklog,
    dueTodayCount: queue.length,
    queue,
    sessionPages,
    pct,
    goalMet: doneToday >= goal && goal > 0 && (remaining === 0),
    activePlanType,
    activePlanLabel,
    activeDeferralCount: Object.keys(deferrals).length,
    spreadPlan,
    khatmahPace
  };
}

// ========================
// 3. ACTIVE REVIEW WIRD SESSION (MUSHAF INTEGRATION)
// ========================
export let wirdSession = { active: false, queue: [], index: 0, completedPages: [], completedCount: 0, total: 0 };

export function syncWirdSessionBar() {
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
      pb.disabled = !wirdDeps.getReaderPage() || wirdDeps.getReaderPage() <= 1;
    }
    if (nb) {
      nb.innerHTML = '<span class="nav-word">التالية</span> ←';
      nb.setAttribute('aria-label', 'الصفحة التالية');
      nb.disabled = !wirdDeps.getReaderPage() || wirdDeps.getReaderPage() >= 604;
      nb.classList.remove('btn-primary');
      nb.classList.add('btn-outline');
    }
    if (pageLbl && wirdDeps.getReaderPage()) pageLbl.textContent = `ص ${wirdDeps.getReaderPage()}`;
    return;
  }

  const idxInQueue = wirdSession.queue.indexOf(wirdDeps.getReaderPage());
  if (idxInQueue !== -1 && idxInQueue !== wirdSession.index) {
    wirdSession.index = idxInQueue;
  }

  const expectedPage = wirdSession.queue[wirdSession.index];
  const isOnQueuePage = wirdDeps.getReaderPage() === expectedPage;
  const doneSet = new Set(wirdSession.completedPages || []);
  const curNum = Math.min(wirdSession.total, wirdSession.index + 1);
  const pct = Math.min(100, Math.round((doneSet.size / Math.max(1, wirdSession.total)) * 100));

  const lbl = document.getElementById('wirdSessionLabel');
  const fill = document.getElementById('wirdSessionFill');
  if (lbl) lbl.textContent = `جلسة الورد: ${curNum} من ${wirdSession.total}`;
  if (fill) fill.style.width = `${pct}%`;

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
      : `ص ${wirdDeps.getReaderPage()} (خارج الورد)`;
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

export function startWirdSession(startPage = null) {
  if (readingSession.active) endReadingWirdSession(false);
  if (kahfSession.active) endKahfSession(false);
  const summary = getTodayReviewSummary();
  if (!summary.queue.length && !isPageNumber(Number(startPage))) {
    return wirdDeps.showToast('لا توجد صفحات مستحقة للورد الآن');
  }
  const cap = summary.remaining > 0 ? summary.remaining : Math.min(summary.queue.length, Math.max(1, summary.baseGoal));
  wirdSession = createWirdSession(summary.queue, Math.max(1, cap), startPage);
  if (!wirdSession.active) return wirdDeps.showToast('لا توجد صفحات مستحقة للورد الآن');
  wirdDeps.haptic(10);
  if (!wirdDeps.isDesktopDrawerMode()) wirdDeps.setReaderMobileTray('wird');
  wirdDeps.openPageReader(wirdSession.queue[wirdSession.index], null, 0);
  syncWirdSessionBar();
  wirdDeps.syncMobileFloatingHud();
}

export function jumpToWirdIndex(idx) {
  if (!wirdSession.active) return;
  const safe = Math.max(0, Math.min(wirdSession.queue.length - 1, Number(idx) || 0));
  const dir = safe === wirdSession.index ? 0 : (safe > wirdSession.index ? 1 : -1);
  wirdSession.index = safe;
  wirdDeps.haptic(6);
  wirdDeps.openPageReader(wirdSession.queue[safe], null, dir);
  syncWirdSessionBar();
}

export function returnToCurrentWirdPage() {
  if (!wirdSession.active) return;
  const targetP = wirdSession.queue[wirdSession.index];
  if (!isPageNumber(targetP)) return;
  wirdDeps.haptic(6);
  wirdDeps.openPageReader(targetP, null, 0);
  syncWirdSessionBar();
}

export function navigateWirdOrMushaf(delta) {
  if (wirdSession.active && wirdSession.queue.length) {
    const step = stepWirdQueueNav(wirdSession, delta);
    if (step.finished) {
      const doneN = (wirdSession.completedPages || []).length;
      endWirdSession(false);
      wirdDeps.showToast(doneN > 0 ? `تم إنهاء جلسة الورد (${doneN} من ${wirdSession.total})` : 'تم إنهاء جلسة الورد');
      return;
    }
    if (step.moved && isPageNumber(step.page)) {
      wirdDeps.haptic(8);
      wirdDeps.openPageReader(step.page, null, delta);
      syncWirdSessionBar();
    }
    return;
  }
  wirdDeps.navigateReaderPage(delta);
}

export function skipWirdSessionPage() {
  navigateWirdOrMushaf(1);
}

export function endWirdSession(showMsg = false) {
  wirdSession.active = false;
  if (wirdDeps.getReaderMobileTray() === 'wird') wirdDeps.setReaderMobileTray(null);
  syncWirdSessionBar();
  wirdDeps.syncMobileFloatingHud();
  wirdDeps.renderGlobalStats();
  if (showMsg) wirdDeps.showToast('تم إنهاء جلسة الورد');
}

// ========================
// 4. TAB 2 SUB-TAB STATE & REVIEW SETTINGS BOTTOM SHEET
// ========================
let _activeWirdSubTab = 'review';
try {
  if (typeof sessionStorage !== 'undefined') {
    const saved = sessionStorage.getItem('atqin_wird_subtab');
    if (saved === 'reading' || saved === 'review' || saved === 'tadabbur') _activeWirdSubTab = saved;
  }
} catch {}

export function getActiveWirdSubTab() {
  return _activeWirdSubTab;
}

export function setWirdSubTab(sub) {
  const next = sub === 'reading' ? 'reading' : (sub === 'tadabbur' ? 'tadabbur' : 'review');
  _activeWirdSubTab = next;
  try { if (typeof sessionStorage !== 'undefined') sessionStorage.setItem('atqin_wird_subtab', next); } catch {}
  syncWirdSubTabUI();
  if (next === 'reading') renderReadingWird();
  else if (next === 'tadabbur') wirdDeps.renderTadabbur();
  else renderReview(false);
}

export function syncWirdSubTabUI() {
  const cur = _activeWirdSubTab;
  const tabs = [
    ['review', 'wirdSegReview', 'wirdPanelReview'],
    ['reading', 'wirdSegReading', 'wirdPanelReading'],
    ['tadabbur', 'wirdSegTadabbur', 'wirdPanelTadabbur']
  ];
  for (const [id, btnId, panelId] of tabs) {
    const active = cur === id;
    const btn = document.getElementById(btnId);
    const panel = document.getElementById(panelId);
    if (btn) {
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    }
    if (panel) panel.hidden = !active;
  }
}

export function updateSettings() {
  const dtEl = document.getElementById('dailyTargetInput');
  const sdEl = document.getElementById('staleDaysInput');
  if (dtEl) state.settings.dailyTarget = clampSettingInt(dtEl.value, 1, 100, 10);
  if (sdEl) state.settings.staleDays = clampSettingInt(sdEl.value, 3, 120, 30);
  saveState();
  wirdDeps.renderGlobalStats();
  renderReview();
}

let _spreadDraftScope = 'memorized';
let _spreadDraftDays = 5;

export function setSpreadDraftScope(scope) {
  _spreadDraftScope = scope === 'due' ? 'due' : 'memorized';
  updateSpreadPreview();
}

export function setSpreadDraftDays(days) {
  _spreadDraftDays = clampSettingInt(days, 2, 60, 5);
  const inp = document.getElementById('spreadDaysInput');
  if (inp) inp.value = String(_spreadDraftDays);
  document.querySelectorAll('#spreadDaysChips .khatmah-chip').forEach(btn => {
    btn.classList.toggle('active', Number(btn.dataset.days) === _spreadDraftDays);
  });
  updateSpreadPreview();
}

export function onSpreadDaysInputChange(val) {
  _spreadDraftDays = clampSettingInt(val, 2, 60, 5);
  document.querySelectorAll('#spreadDaysChips .khatmah-chip').forEach(btn => {
    btn.classList.toggle('active', Number(btn.dataset.days) === _spreadDraftDays);
  });
  updateSpreadPreview();
}

export function updateSpreadPreview() {
  const box = document.getElementById('spreadPreviewBox');
  if (!box) return;
  const dueAll = buildReviewQueue(getBookmarksCountMap(), { includeDeferred: true });
  const memAll = collectMemorizedPagesForSpread();
  const count = _spreadDraftScope === 'due' ? dueAll.length : memAll.length;
  const scopeLabel = _spreadDraftScope === 'due' ? 'صفحة مستحقة حالياً' : 'صفحة من محفوظك';

  const dueLbl = document.getElementById('spreadScopeDueLbl');
  const memLbl = document.getElementById('spreadScopeMemLbl');
  if (dueLbl) dueLbl.textContent = `المستحقة حالياً (${dueAll.length})`;
  if (memLbl) memLbl.textContent = `كل محفوظي (${memAll.length})`;

  if (count === 0) {
    box.textContent = _spreadDraftScope === 'due'
      ? 'لا توجد صفحات مستحقة حالياً للتوزيع.'
      : 'حدّد ما تحفظه أولاً لتوزيع صفحاتك على عدة أيام.';
    return;
  }
  const days = Math.max(2, Math.min(60, _spreadDraftDays));
  const perDay = Math.max(1, Math.ceil(count / days));
  const pWord = perDay === 1 ? 'صفحة واحدة' : perDay === 2 ? 'صفحتان' : perDay <= 10 ? `${perDay} صفحات` : `${perDay} صفحة`;
  box.textContent = `توزيع ${count} ${scopeLabel} على ${days} أيام = ${pWord} يومياً (ورد اليوم: ${Math.min(count, perDay)}).`;
}

export function applyBacklogSpread(days, scope = 'due') {
  const safeDays = clampSettingInt(days, 2, 60, 5);
  const safeScope = scope === 'memorized' ? 'memorized' : 'due';
  const today = todayStr();
  const bmMap = getBookmarksCountMap();

  // Always start from clean slate (ignore stale deferrals so re-running NEVER compounds!)
  const pool = safeScope === 'memorized'
    ? collectMemorizedPagesForSpread(bmMap)
    : buildReviewQueue(bmMap, { includeDeferred: true });

  if (!pool.length) {
    return wirdDeps.showToast(safeScope === 'memorized' ? 'لا توجد صفحات محفوظة للتوزيع' : 'لا توجد صفحات مستحقة للتوزيع');
  }

  const before = JSON.stringify(state);
  const plan = buildEvenSpreadPlan(pool, safeDays, today);

  // Replace stale deferrals completely (never merge old stale deferrals)
  state.reviewDeferrals = { ...plan.deferrals };
  state.reviewSpreadPlan = {
    days: safeDays,
    totalPages: plan.totalPages,
    pagesPerDay: plan.perDay,
    scope: safeScope,
    startDate: today,
    endDate: dateAddDays(today, safeDays - 1),
    ...(safeScope === 'memorized' ? { schedule: plan.schedule } : {})
  };

  saveState();
  wirdDeps.renderGlobalStats();
  renderReview(true);
  wirdDeps.haptic(12);
  wirdDeps.toastWithUndo(
    `تم توزيع ${plan.totalPages} صفحة على ${safeDays} أيام — ورد اليوم ${plan.keepTodayCount} صفحات`,
    before
  );
  return plan;
}

export function applySpreadFromSheet() {
  applyBacklogSpread(_spreadDraftDays, _spreadDraftScope);
  closeReviewSettingsSheet();
}

export function clearReviewDeferrals() {
  const before = JSON.stringify(state);
  state.reviewDeferrals = {};
  state.reviewSpreadPlan = null;
  saveState();
  wirdDeps.renderGlobalStats();
  renderReview(true);
  wirdDeps.toastWithUndo('تم إلغاء خطة التوزيع واستعادة الورد العادي', before);
}

export function openReviewSettingsSheet() {
  const modal = document.getElementById('reviewSettingsModal');
  if (!modal) return;
  const dtEl = document.getElementById('dailyTargetInput');
  const sdEl = document.getElementById('staleDaysInput');
  if (dtEl) dtEl.value = state.settings.dailyTarget || 10;
  if (sdEl) sdEl.value = state.settings.staleDays || 30;

  const sp = sanitizeReviewSpreadPlan(state.reviewSpreadPlan, todayStr());
  const dueCount = buildReviewQueue(getBookmarksCountMap(), { includeDeferred: true }).length;
  const memCount = getUnitStats(1, 604).memorized;
  _spreadDraftScope = sp?.scope || (dueCount > 0 ? 'due' : (memCount > 0 ? 'memorized' : 'due'));
  _spreadDraftDays = sp?.days || 5;

  const radioDue = document.getElementById('spreadScopeDue');
  const radioMem = document.getElementById('spreadScopeMem');
  if (radioDue) radioDue.checked = _spreadDraftScope === 'due';
  if (radioMem) radioMem.checked = _spreadDraftScope === 'memorized';
  const daysInp = document.getElementById('spreadDaysInput');
  if (daysInp) daysInp.value = String(_spreadDraftDays);
  document.querySelectorAll('#spreadDaysChips .khatmah-chip').forEach(btn => {
    btn.classList.toggle('active', Number(btn.dataset.days) === _spreadDraftDays);
  });

  const defNotice = document.getElementById('reviewDeferralNotice');
  if (defNotice) {
    const activeDefs = Object.keys(pruneExpiredDeferrals(state.reviewDeferrals, todayStr())).length;
    defNotice.innerHTML = (sp || activeDefs > 0) ? `
      <div class="deferral-active-row">
        <span>خطة التوزيع نشطة (${sp ? `${sp.days} أيام · ${sp.pagesPerDay} ص/يوم` : `${activeDefs} صفحة موزّعة`})</span>
        <button type="button" class="btn btn-outline btn-sm" onclick="clearReviewDeferrals(); closeReviewSettingsSheet();">إلغاء التوزيع</button>
      </div>
    ` : '';
  }

  updateSpreadPreview();
  renderKhatmahPlanner();
  modal.classList.add('open');
}

export function closeReviewSettingsSheet() {
  document.getElementById('reviewSettingsModal')?.classList.remove('open');
}

// ========================
// 5. TARGET-DATE KHATMAH / REVISION PLANNER (INSIDE ⚙️ SHEET)
// ========================
export let khatmahEditing = false;
let khatmahDraftScope = 'memorized';

export function cancelKhatmahEdit() {
  khatmahEditing = false;
  renderKhatmahPlanner();
}

export function renderKhatmahPlanner() {
  const body = document.getElementById('khatmahPlannerBody');
  const pill = document.getElementById('khatmahSummaryPill');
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
        pill.textContent = pace.status === 'completed' ? 'مكتملة ✓' : `${pace.pagesPerDay} ص/يوم`;
      }

      const dayWord = pace.daysLeft === 1 ? 'يوم واحد' : pace.daysLeft === 2 ? 'يومان' : pace.daysLeft <= 10 ? `${pace.daysLeft} أيام` : `${pace.daysLeft} يوماً`;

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
        <label for="khatmahDateInput" style="font-size:0.8rem;font-weight:700;color:var(--muted);">تاريخ إتمام ختمة المراجعة:</label>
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
          <span>كل محفوظي (${memCount} صفحة)</span>
        </label>
        <label class="khatmah-scope-opt">
          <input type="radio" name="khatmahScope" value="all" ${khatmahDraftScope === 'all' ? 'checked' : ''} onchange="setKhatmahScope('all')" />
          <span>المصحف كاملاً (604)</span>
        </label>
      </div>
      <div class="khatmah-preview-box" id="khatmahPreviewBox"></div>
      <div class="actions-row">
        <button type="button" class="btn btn-primary" style="flex:1;" onclick="saveKhatmahPlan()">${plan ? 'حفظ تعديل الخطة' : 'تفعيل خطة الختمة'}</button>
        ${plan ? `<button type="button" class="btn btn-outline" onclick="cancelKhatmahEdit()">إلغاء</button>` : ''}
      </div>
    </div>
  `;
  updateKhatmahPreview();
}

export function setKhatmahQuickDays(days) {
  const inp = document.getElementById('khatmahDateInput');
  if (inp) inp.value = dateAddDays(todayStr(), days);
  updateKhatmahPreview();
}

export function setKhatmahScope(scope) {
  khatmahDraftScope = scope === 'all' ? 'all' : 'memorized';
  updateKhatmahPreview();
}

export function updateKhatmahPreview() {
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
  box.textContent = `لإتمام ${totalPages} صفحة خلال ${pace.daysLeft} يوماً = ${pace.pagesPerDay} صفحة يومياً.`;
}

export function saveKhatmahPlan() {
  const inp = document.getElementById('khatmahDateInput');
  const targetDate = inp?.value || '';
  const today = todayStr();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate) || targetDate <= today) {
    return wirdDeps.showToast('اختر تاريخاً مستقبلياً صالحاً للختمة');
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
  // Clear conflicting spread deferrals when user explicitly activates a target-date Khatmah plan
  state.reviewSpreadPlan = null;
  state.reviewDeferrals = {};
  khatmahEditing = false;
  saveState();
  renderKhatmahPlanner();
  wirdDeps.renderGlobalStats();
  renderReview(false);
  closeReviewSettingsSheet();
  wirdDeps.haptic(12);
  wirdDeps.showToast('تم تفعيل خطة ختمة المراجعة بنجاح ✓');
}

export function syncKhatmahToDailyTarget(pagesPerDay) {
  const n = clampSettingInt(pagesPerDay, 1, 100, 10);
  state.settings.dailyTarget = n;
  saveState();
  wirdDeps.renderGlobalStats();
  renderReview();
  wirdDeps.haptic(10);
  wirdDeps.showToast(`تم اعتماد ${n} صفحات كهدف مراجعة يومي ✓`);
}

export function editKhatmahPlan() {
  khatmahEditing = true;
  renderKhatmahPlanner();
}

export function endKhatmahPlan() {
  const before = JSON.stringify(state);
  state.khatmahPlan = null;
  khatmahEditing = false;
  saveState();
  renderKhatmahPlanner();
  wirdDeps.renderGlobalStats();
  renderReview(false);
  wirdDeps.toastWithUndo('تم إنهاء خطة الختمة', before);
}

// ========================
// 6. COMPACT SINGLE-LINE REVIEW ROWS & RENDERER
// ========================
export let reviewListLimit = 20;
let _lastReviewQueue = [];
let _lastReviewMutMap = null;
let _expandedReviewRowPage = null;

function formatCompactPageSurah(p) {
  const ss = getSurahsForPage(p);
  const sName = ss.length ? ss[0].name + (ss.length > 1 ? ` +${ss.length - 1}` : '') : '';
  return sName ? `ص ${p} · ${sName}` : `ص ${p}`;
}

export function toggleReviewRowExpand(p) {
  const pageNum = Number(p);
  const prev = _expandedReviewRowPage;
  _expandedReviewRowPage = (prev === pageNum) ? null : pageNum;

  if (prev && prev !== pageNum) {
    const prevRow = document.querySelector(`.review-compact-row[data-page="${prev}"]`);
    if (prevRow) {
      prevRow.classList.remove('is-expanded');
      prevRow.querySelector('.review-grade-toggle')?.setAttribute('aria-expanded', 'false');
      const drawer = prevRow.querySelector('.review-row-drawer');
      if (drawer) drawer.hidden = true;
    }
  }
  const curRow = document.querySelector(`.review-compact-row[data-page="${pageNum}"]`);
  if (curRow) {
    const open = _expandedReviewRowPage === pageNum;
    curRow.classList.toggle('is-expanded', open);
    curRow.querySelector('.review-grade-toggle')?.setAttribute('aria-expanded', open ? 'true' : 'false');
    const drawer = curRow.querySelector('.review-row-drawer');
    if (drawer) drawer.hidden = !open;
  }
}

export function buildReviewQueueCardsHtml(slice, mutMap) {
  return slice.map(({ p, pd, reason, bms }) => {
    const mutCount = mutMap[p] || 0;
    const isExp = _expandedReviewRowPage === p;
    const tagCls = pd.status === 'weak' ? 'tag-w' : pd.status === 'shaky' ? 'tag-s' : bms ? 'tag-b' : 'tag-o';
    return `
      <div class="review-compact-row${isExp ? ' is-expanded' : ''}" data-page="${p}">
        <div class="review-row-main">
          <div class="review-row-info">
            <span class="review-row-title">${escapeHtml(formatCompactPageSurah(p))}</span>
            <span class="tag review-row-tag ${tagCls}">${escapeHtml(reason)}</span>
          </div>
          <div class="review-row-actions">
            <button type="button" class="btn btn-primary btn-sm review-read-btn" onclick="startWirdSession(${p})">اقرأ</button>
            <button type="button" class="btn btn-outline btn-sm review-grade-toggle" aria-expanded="${isExp ? 'true' : 'false'}" onclick="toggleReviewRowExpand(${p})">تقييم ▾</button>
          </div>
        </div>
        <div class="review-row-drawer" ${isExp ? '' : 'hidden'}>
          ${pd.note ? `<div class="review-row-meta">ملاحظة: ${escapeHtml(pd.note)}</div>` : ''}
          ${mutCount ? `<div class="review-row-meta is-mut">مرتبطة بـ ${mutCount} متشابه</div>` : ''}
          <div class="grade-row">
            ${wirdDeps.buildRatingButtonsHtml('quickReviewGrade', String(p), '')}
          </div>
        </div>
      </div>
    `;
  }).join('');
}

export function loadMoreReviewQueue() {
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

function formatArabicPagesCount(n) {
  if (n === 1) return 'صفحة واحدة';
  if (n === 2) return 'صفحتان';
  if (n <= 10) return `${n} صفحات`;
  return `${n} صفحة`;
}

export function renderReview(resetLimit = false) {
  if (resetLimit) {
    reviewListLimit = 20;
    _expandedReviewRowPage = null;
  }
  syncWirdSubTabUI();
  if (_activeWirdSubTab === 'tadabbur') wirdDeps.renderTadabbur();

  const t = todayStr();
  state.reviewDeferrals = pruneExpiredDeferrals(state.reviewDeferrals, t);
  state.reviewSpreadPlan = sanitizeReviewSpreadPlan(state.reviewSpreadPlan, t);

  const dtEl = document.getElementById('dailyTargetInput');
  const sdEl = document.getElementById('staleDaysInput');
  if (dtEl) dtEl.value = state.settings.dailyTarget || 10;
  if (sdEl) sdEl.value = state.settings.staleDays || 30;

  const mutMap = getMutashabihatCountMap();
  const summary = getTodayReviewSummary(getBookmarksCountMap());
  const { goal, doneToday, remaining, queue, pct, goalMet, activePlanType, activePlanLabel } = summary;
  _lastReviewQueue = queue;
  _lastReviewMutMap = mutMap;

  // Unified hero summary card elements
  const badgeEl = document.getElementById('reviewDoneBadge');
  if (badgeEl) badgeEl.textContent = `أنجزت ${doneToday} / ${goal}`;
  const barEl = document.getElementById('dailyProgressBar');
  if (barEl) barEl.style.width = `${pct}%`;

  const planChipWrap = document.getElementById('reviewActivePlanChip');
  if (planChipWrap) {
    if (activePlanType === 'spread') {
      planChipWrap.innerHTML = `
        <div class="wird-plan-chip">
          <span>${escapeHtml(activePlanLabel)}</span>
          <div class="wird-plan-chip-actions">
            <button type="button" class="wird-chip-link" onclick="openReviewSettingsSheet()">تعديل</button>
            <button type="button" class="wird-chip-link is-danger" onclick="clearReviewDeferrals()" aria-label="إلغاء خطة التوزيع">إلغاء</button>
          </div>
        </div>
      `;
    } else if (activePlanType === 'khatmah') {
      planChipWrap.innerHTML = `
        <div class="wird-plan-chip">
          <span>${escapeHtml(activePlanLabel)}</span>
          <div class="wird-plan-chip-actions">
            <button type="button" class="wird-chip-link" onclick="openReviewSettingsSheet()">تعديل</button>
            <button type="button" class="wird-chip-link is-danger" onclick="endKhatmahPlan()" aria-label="إنهاء خطة الختمة">إنهاء</button>
          </div>
        </div>
      `;
    } else {
      planChipWrap.innerHTML = '';
    }
  }

  // Primary green CTA (strictly wired to unified `remaining`!)
  const wirdWrap = document.getElementById('reviewWirdStartWrap');
  if (wirdWrap) {
    if (remaining > 0) {
      wirdWrap.innerHTML = `
        <button type="button" class="btn btn-primary wird-start-cta" id="startWirdSessionBtn" onclick="startWirdSession()">
          <span>ابدأ جلسة المراجعة في المصحف (${formatArabicPagesCount(remaining)})</span>
          <span aria-hidden="true">←</span>
        </button>
      `;
    } else if (queue.length > 0) {
      wirdWrap.innerHTML = `
        <button type="button" class="btn btn-soft wird-start-cta" id="startWirdSessionBtn" onclick="startWirdSession()">
          <span>مراجعة إضافية (${formatArabicPagesCount(Math.min(queue.length, summary.baseGoal))})</span>
          <span aria-hidden="true">←</span>
        </button>
      `;
    } else {
      wirdWrap.innerHTML = '';
    }
  }

  // Calm backlog relief suggestion (only when no active spread plan and backlog is large)
  const backlogWrap = document.getElementById('reviewBacklogCard');
  if (backlogWrap) {
    if (!activePlanType && queue.length > summary.baseGoal * 1.5) {
      const p5 = Math.ceil(queue.length / 5);
      const p7 = Math.ceil(queue.length / 7);
      backlogWrap.innerHTML = `
        <div class="backlog-relief-card" role="region" aria-label="توزيع التراكم">
          <div class="backlog-relief-title">لديك ${queue.length} صفحة مستحقة — وزّعها بهدوء على عدة أيام</div>
          <div class="backlog-relief-actions">
            <button type="button" class="btn btn-gold btn-sm" onclick="applyBacklogSpread(5, 'due')">5 أيام (${p5} ص/يوم)</button>
            <button type="button" class="btn btn-outline btn-sm" onclick="applyBacklogSpread(7, 'due')">7 أيام (${p7} ص/يوم)</button>
          </div>
        </div>
      `;
    } else {
      backlogWrap.innerHTML = '';
    }
  }

  const gb = document.getElementById('reviewGoalBanner');
  if (gb) {
    gb.innerHTML = goalMet ? `
      <div class="goal-celebration">
        <div>
          <h3>ما شاء الله! أتممت ورد المراجعة اليوم (${doneToday} / ${goal})</h3>
          <p>بارك الله في حفظك ووقتك. يمكنك الاستمرار في التثبيت أو الانتقال إلى «اختبرني».</p>
        </div>
        <button type="button" class="btn btn-soft btn-sm" onclick="switchTab('quiz')">اختبر حفظك</button>
      </div>
    ` : '';
  }

  const visibleCount = Math.min(queue.length, Math.max(20, reviewListLimit));
  const top = queue.slice(0, visibleCount);
  const container = document.getElementById('reviewQueueList');
  dirtyTabs.review = false;

  if (!container) return;
  if (getUnitStats(1, 604).memorized === 0) {
    container.innerHTML = `<div class="card empty-state">حدّد ما تحفظه أولاً، وسيظهر ورد مراجعتك هنا كل يوم.<div style="margin-top:12px;"><button type="button" class="btn btn-primary" onclick="openQuickFill()">حدّد محفوظك</button></div></div>`;
    return;
  }
  if (!top.length) {
    container.innerHTML = `<div class="card empty-state"><div style="font-weight:800;font-size:0.95rem;color:var(--text);margin-bottom:4px;">أنهيت مراجعتك لليوم</div><p class="help-text">كل صفحاتك مثبّتة ولا توجد صفحات متأخرة اليوم.</p><div style="margin-top:12px;"><button type="button" class="btn btn-primary btn-sm" onclick="switchTab('quiz')">اختبر حفظك الآن</button></div></div>`;
    return;
  }

  const rem = queue.length - top.length;
  container.innerHTML = `<div class="review-compact-list">${buildReviewQueueCardsHtml(top, mutMap)}</div>` + (rem > 0 ? `
    <div class="review-more-wrap" style="text-align:center;margin-top:8px;">
      <button type="button" class="btn btn-outline" onclick="loadMoreReviewQueue()">عرض المزيد (+${Math.min(20, rem)} · متبقي ${rem})</button>
    </div>
  ` : '');

  // Keep Reading Wird synced if visible
  if (_activeWirdSubTab === 'reading') renderReadingWird();
}

export function quickReviewGrade(p, st) {
  wirdDeps.haptic(10);
  const snap = snapshotPage(p);
  const prevStatus = snap.data ? (snap.data.status || 'none') : 'none';
  if (_expandedReviewRowPage === Number(p)) _expandedReviewRowPage = null;
  setPageData(p, {
    status: st,
    lastReviewed: todayStr(),
    prevStatus: prevStatus !== st ? prevStatus : (snap.data?.prevStatus || 'none'),
    prevLastReviewed: prevStatus !== st ? (snap.data?.lastReviewed || '') : (snap.data?.prevLastReviewed || '')
  }, true);
  wirdDeps.renderGlobalStats();
  renderReview();
  wirdDeps.showToast(`تم تحديث صفحة ${p} إلى «${statusArabic(st)}»`, () => {
    restorePageSnapshot(snap);
    wirdDeps.renderGlobalStats();
    renderReview();
    wirdDeps.showToast(`تم التراجع عن تعديل ص ${p}`);
  });
}

// ========================
// 7. «ورد القراءة» (INDEPENDENT DAILY TILAWAH / READING WIRD)
// Completely separate from memorization `state.pages`.
// ========================
export let readingSession = {
  active: false,
  startPage: 1,
  targetEnd: 20,
  targetCount: 20,
  celebratedToday: false
};

export function ensureReadingWirdState() {
  if (!state.readingWird || typeof state.readingWird !== 'object') {
    state.readingWird = defaultReadingWird();
  }
  return state.readingWird;
}

export function computeReadingDailyPages(mode, pagesPerDay, targetDays, currentPage = 1) {
  if (mode === 'days') {
    const remPages = Math.max(1, 605 - clampSettingInt(currentPage, 1, 604, 1));
    const days = clampSettingInt(targetDays, 1, 365, 30);
    return Math.max(1, Math.min(604, Math.ceil(remPages / days)));
  }
  return clampSettingInt(pagesPerDay, 1, 604, 20);
}

export function getReadingWirdSummary(rwRaw = state.readingWird, today = todayStr()) {
  const rw = sanitizeReadingWird(rwRaw);
  const dailyPages = rw.mode === 'days'
    ? clampSettingInt(rw.pagesPerDay, 1, 604, computeReadingDailyPages('days', rw.pagesPerDay, rw.targetDays, rw.currentPage))
    : clampSettingInt(rw.pagesPerDay, 1, 604, 20);

  const isSameDay = rw.lastReadDate === today;
  const todayStart = isSameDay ? rw.todayStartPage : rw.currentPage;
  const todayEnd = Math.min(604, todayStart + dailyPages - 1);
  const todayGoal = Math.max(1, todayEnd - todayStart + 1);
  const doneToday = isSameDay ? Math.max(0, rw.todayPagesRead) : 0;
  const remainingToday = Math.max(0, todayGoal - doneToday);
  const isDoneToday = remainingToday === 0 && doneToday > 0;
  const completedInKhatmah = Math.max(0, Math.min(604, rw.currentPage - 1));
  const khatmahPct = Math.min(100, Math.round((completedInKhatmah / 604) * 100));

  return {
    enabled: rw.enabled,
    mode: rw.mode,
    dailyPages,
    targetDays: rw.targetDays,
    currentPage: rw.currentPage,
    todayStart,
    todayEnd,
    todayGoal,
    doneToday,
    remainingToday,
    isDoneToday,
    completedInKhatmah,
    khatmahPct,
    completedKhatmahs: rw.completedKhatmahs,
    lastReadDate: rw.lastReadDate
  };
}

/**
 * Pure state-transition helper for Reading Wird progress.
 * Advances `currentPage` smoothly when user turns forward past `currentPage`
 * (including reading extra pages beyond today's target!), and handles page 604 Khatmah completion.
 */
export function recordReadingWirdPageProgress(rw, newPage, opts = {}) {
  const today = opts.today || todayStr();
  const markPageCompleted = Boolean(opts.completeFinalPage);
  const p = clampSettingInt(newPage, 1, 604, 1);

  if (rw.lastReadDate !== today) {
    rw.todayStartPage = rw.currentPage;
    rw.todayPagesRead = 0;
    rw.lastReadDate = today;
  }

  let advancedBy = 0;
  let khatmahCompleted = false;

  if (markPageCompleted && p >= 604) {
    advancedBy = Math.max(1, 605 - rw.currentPage);
    rw.todayPagesRead += advancedBy;
    rw.history = rw.history || {};
    rw.history[today] = (Number(rw.history[today]) || 0) + advancedBy;
    rw.completedKhatmahs = (Number(rw.completedKhatmahs) || 0) + 1;
    rw.currentPage = 1;
    rw.todayStartPage = 1;
    khatmahCompleted = true;
  } else if (p > rw.currentPage) {
    advancedBy = p - rw.currentPage;
    rw.currentPage = p;
    rw.todayPagesRead += advancedBy;
    rw.history = rw.history || {};
    rw.history[today] = (Number(rw.history[today]) || 0) + advancedBy;
  }

  return { advancedBy, khatmahCompleted, currentPage: rw.currentPage, todayPagesRead: rw.todayPagesRead };
}

export function completeTodayReadingWirdSlice(rw, today = todayStr()) {
  const sum = getReadingWirdSummary(rw, today);
  if (rw.lastReadDate !== today) {
    rw.todayStartPage = rw.currentPage;
    rw.todayPagesRead = 0;
    rw.lastReadDate = today;
  }
  const pagesToAdd = Math.max(0, sum.todayGoal - rw.todayPagesRead);
  if (pagesToAdd > 0) {
    rw.todayPagesRead += pagesToAdd;
    rw.history = rw.history || {};
    rw.history[today] = (Number(rw.history[today]) || 0) + pagesToAdd;
  }
  let khatmahCompleted = false;
  if (sum.todayEnd >= 604) {
    rw.completedKhatmahs = (Number(rw.completedKhatmahs) || 0) + 1;
    rw.currentPage = 1;
    rw.todayStartPage = 1;
    khatmahCompleted = true;
  } else {
    rw.currentPage = Math.max(rw.currentPage, sum.todayEnd + 1);
  }
  return { pagesAdded: pagesToAdd, khatmahCompleted, nextPage: rw.currentPage };
}

// Draft state for inline setup card & ⚙️ settings sheet
let _rwDraftMode = 'pages';
let _rwDraftPages = 20;
let _rwDraftDays = 30;
let _rwDraftStartPage = 1;
let _rwJustCompletedKhatmah = false;

function buildReadingWirdConfigHtml(prefix, isModal) {
  const memRibbon = state?.readingRibbon?.page;
  const calcPages = computeReadingDailyPages(_rwDraftMode, _rwDraftPages, _rwDraftDays, _rwDraftStartPage);
  const startSurahs = getSurahsForPage(_rwDraftStartPage);
  const startSurahTxt = startSurahs.length ? `سورة ${startSurahs[0].name}` : '';
  const remTo604 = Math.max(1, 605 - _rwDraftStartPage);
  const previewTxt = _rwDraftMode === 'days'
    ? `إتمام ${remTo604} صفحة خلال ${_rwDraftDays} يوماً = ${formatArabicPagesCount(calcPages)} يومياً`
    : `وردك اليومي: ${formatArabicPagesCount(calcPages)} (من ص ${_rwDraftStartPage} ← ص ${Math.min(604, _rwDraftStartPage + calcPages - 1)})`;

  return `
    <div class="rw-config-form">
      <div class="rw-mode-toggle" role="tablist" aria-label="طريقة حساب ورد القراءة">
        <button type="button" role="tab" aria-selected="${_rwDraftMode === 'pages' ? 'true' : 'false'}"
          class="rw-mode-btn${_rwDraftMode === 'pages' ? ' active' : ''}"
          onclick="setReadingWirdDraftMode('pages', '${prefix}')">عدد صفحات يومياً</button>
        <button type="button" role="tab" aria-selected="${_rwDraftMode === 'days' ? 'true' : 'false'}"
          class="rw-mode-btn${_rwDraftMode === 'days' ? ' active' : ''}"
          onclick="setReadingWirdDraftMode('days', '${prefix}')">ختمة خلال عدد أيام</button>
      </div>

      ${_rwDraftMode === 'pages' ? `
        <div class="rw-field-block">
          <div class="khatmah-chips">
            ${[4, 10, 20].map(n => `<button type="button" class="khatmah-chip${_rwDraftPages === n ? ' active' : ''}" onclick="setReadingWirdDraftPace(${n}, '${prefix}')">${n} صفحات</button>`).join('')}
          </div>
          <label class="rw-input-lbl" for="${prefix}PagesInput">أو أدخل عدداً مخصصاً (1–604):</label>
          <input type="number" id="${prefix}PagesInput" class="input" min="1" max="604" value="${_rwDraftPages}"
            onchange="onReadingWirdPaceInput(this.value, '${prefix}')" oninput="onReadingWirdPaceInput(this.value, '${prefix}')" />
        </div>
      ` : `
        <div class="rw-field-block">
          <div class="khatmah-chips">
            ${[15, 30, 60].map(d => `<button type="button" class="khatmah-chip${_rwDraftDays === d ? ' active' : ''}" onclick="setReadingWirdDraftPace(${d}, '${prefix}')">${d} يوماً</button>`).join('')}
          </div>
          <label class="rw-input-lbl" for="${prefix}DaysInput">أو أدخل عدد الأيام (1–365):</label>
          <input type="number" id="${prefix}DaysInput" class="input" min="1" max="365" value="${_rwDraftDays}"
            onchange="onReadingWirdPaceInput(this.value, '${prefix}')" oninput="onReadingWirdPaceInput(this.value, '${prefix}')" />
        </div>
      `}

      <div class="rw-field-block">
        <div class="rw-start-row">
          <label class="rw-input-lbl" for="${prefix}StartInput">صفحة البداية الحالية ${startSurahTxt ? `(${escapeHtml(startSurahTxt)})` : ''}:</label>
          ${isPageNumber(memRibbon) ? `<button type="button" class="wird-chip-link" onclick="syncReadingWirdStartFromRibbon('${prefix}')">من فاصل وصلتُ هنا (ص ${memRibbon})</button>` : ''}
        </div>
        <input type="number" id="${prefix}StartInput" class="input" min="1" max="604" value="${_rwDraftStartPage}"
          onchange="onReadingWirdStartInput(this.value, '${prefix}')" oninput="onReadingWirdStartInput(this.value, '${prefix}')" />
      </div>

      <div class="khatmah-preview-box" id="${prefix}PreviewBox">${escapeHtml(previewTxt)}</div>

      <div class="actions-row" style="margin-top:4px;">
        <button type="button" class="btn btn-primary" style="flex:1;" onclick="saveReadingWirdConfig(${isModal ? 'true' : 'false'})">${isModal ? 'حفظ التعديلات' : 'ابدأ ورد القراءة'}</button>
        ${isModal ? `<button type="button" class="btn btn-outline" onclick="pauseReadingWird()">إيقاف مؤقت</button>` : ''}
      </div>
    </div>
  `;
}

function refreshReadingWirdPreviewText(prefix) {
  const box = document.getElementById(`${prefix}PreviewBox`);
  if (!box) return;
  const calcPages = computeReadingDailyPages(_rwDraftMode, _rwDraftPages, _rwDraftDays, _rwDraftStartPage);
  const remTo604 = Math.max(1, 605 - _rwDraftStartPage);
  box.textContent = _rwDraftMode === 'days'
    ? `إتمام ${remTo604} صفحة خلال ${_rwDraftDays} يوماً = ${formatArabicPagesCount(calcPages)} يومياً`
    : `وردك اليومي: ${formatArabicPagesCount(calcPages)} (من ص ${_rwDraftStartPage} ← ص ${Math.min(604, _rwDraftStartPage + calcPages - 1)})`;
}

export function setReadingWirdDraftMode(mode, prefix = 'rwSetup') {
  _rwDraftMode = mode === 'days' ? 'days' : 'pages';
  if (prefix === 'rwModal') renderReadingWirdModalBody();
  else renderReadingWird();
}

export function setReadingWirdDraftPace(val, prefix = 'rwSetup') {
  if (_rwDraftMode === 'days') _rwDraftDays = clampSettingInt(val, 1, 365, 30);
  else _rwDraftPages = clampSettingInt(val, 1, 604, 20);
  if (prefix === 'rwModal') renderReadingWirdModalBody();
  else renderReadingWird();
}

export function onReadingWirdPaceInput(val, prefix = 'rwSetup') {
  if (_rwDraftMode === 'days') _rwDraftDays = clampSettingInt(val, 1, 365, 30);
  else _rwDraftPages = clampSettingInt(val, 1, 604, 20);
  refreshReadingWirdPreviewText(prefix);
}

export function onReadingWirdStartInput(val, prefix = 'rwSetup') {
  _rwDraftStartPage = clampSettingInt(val, 1, 604, 1);
  refreshReadingWirdPreviewText(prefix);
}

export function syncReadingWirdStartFromRibbon(prefix = 'rwSetup') {
  const p = Number(state?.readingRibbon?.page);
  if (!isPageNumber(p)) return;
  _rwDraftStartPage = p;
  if (prefix === 'rwModal') renderReadingWirdModalBody();
  else renderReadingWird();
  wirdDeps.haptic(8);
}

export function saveReadingWirdConfig(fromModal = false) {
  const rw = ensureReadingWirdState();
  const today = todayStr();
  const calcPages = computeReadingDailyPages(_rwDraftMode, _rwDraftPages, _rwDraftDays, _rwDraftStartPage);
  const startChanged = _rwDraftStartPage !== rw.currentPage;

  rw.enabled = true;
  rw.mode = _rwDraftMode;
  rw.pagesPerDay = calcPages;
  rw.targetDays = _rwDraftDays;
  rw.currentPage = _rwDraftStartPage;
  if (!rw.lastReadDate || rw.lastReadDate !== today || startChanged) {
    rw.todayStartPage = _rwDraftStartPage;
    if (startChanged) rw.todayPagesRead = 0;
  }
  _rwJustCompletedKhatmah = false;
  saveState();
  if (fromModal) closeReadingWirdSettings();
  renderReadingWird();
  wirdDeps.haptic(12);
  wirdDeps.showToast(fromModal ? 'تم تحديث إعدادات ورد القراءة ✓' : 'تم تفعيل ورد القراءة اليومي ✓');
}

export function renderReadingWirdModalBody() {
  const host = document.getElementById('readingWirdModalBody');
  if (!host) return;
  host.innerHTML = buildReadingWirdConfigHtml('rwModal', true);
}

export function openReadingWirdSettings() {
  const modal = document.getElementById('readingWirdModal');
  if (!modal) return;
  const rw = ensureReadingWirdState();
  _rwDraftMode = rw.mode || 'pages';
  _rwDraftPages = rw.pagesPerDay || 20;
  _rwDraftDays = rw.targetDays || 30;
  _rwDraftStartPage = rw.currentPage || 1;
  renderReadingWirdModalBody();
  modal.classList.add('open');
}

export function closeReadingWirdSettings() {
  document.getElementById('readingWirdModal')?.classList.remove('open');
}

export function pauseReadingWird() {
  const rw = ensureReadingWirdState();
  const before = JSON.stringify(state);
  rw.enabled = false;
  if (readingSession.active) endReadingWirdSession(false);
  saveState();
  closeReadingWirdSettings();
  renderReadingWird();
  wirdDeps.toastWithUndo('تم إيقاف ورد القراءة مؤقتاً (تقدّمك محفوظ)', before);
}

export function completeTodayReadingWird() {
  const rw = ensureReadingWirdState();
  if (!rw.enabled) return;
  const before = JSON.stringify(state);
  const res = completeTodayReadingWirdSlice(rw, todayStr());
  _rwJustCompletedKhatmah = res.khatmahCompleted;
  saveState();
  renderReadingWird();
  wirdDeps.haptic(14);
  if (res.khatmahCompleted) {
    wirdDeps.toastWithUndo('تقبل الله! أتممت ختمة كاملة ما شاء الله', before);
  } else {
    wirdDeps.toastWithUndo(`تقبل الله! تم تسجيل إتمام ورد القراءة اليوم (التالي ص ${res.nextPage})`, before);
  }
}

export function restartReadingKhatmah() {
  const rw = ensureReadingWirdState();
  rw.currentPage = 1;
  rw.todayStartPage = 1;
  rw.todayPagesRead = 0;
  rw.lastReadDate = '';
  if (rw.mode === 'days') {
    rw.pagesPerDay = computeReadingDailyPages('days', rw.pagesPerDay, rw.targetDays, 1);
  }
  _rwJustCompletedKhatmah = false;
  saveState();
  renderReadingWird();
  wirdDeps.haptic(10);
  wirdDeps.showToast('بدأت ختمة جديدة من صفحة ١ — بارك الله في تلاوتك');
}

export function renderReadingWird() {
  const host = document.getElementById('wirdPanelReading');
  if (!host) return;
  const rw = ensureReadingWirdState();
  const kahfHtml = buildKahfCardHtml(new Date());

  if (!rw.enabled) {
    _rwDraftMode = _rwDraftMode || rw.mode || 'pages';
    _rwDraftStartPage = isPageNumber(_rwDraftStartPage) ? _rwDraftStartPage : (rw.currentPage || 1);
    host.innerHTML = `
      ${kahfHtml}
      <div class="card rw-setup-card">
        <div class="rw-setup-head">
          <h3>ابدأ ورد التلاوة اليومي</h3>
          <p class="help-text" style="margin:4px 0 0;">تابع تلاوتك اليومية وختماتك بشكل مستقل تماماً عن تقييمات الحفظ.</p>
        </div>
        ${buildReadingWirdConfigHtml('rwSetup', false)}
      </div>
    `;
    return;
  }

  const sum = getReadingWirdSummary(rw, todayStr());
  const startSurahs = getSurahsForPage(sum.todayStart);
  const endSurahs = getSurahsForPage(sum.todayEnd);
  const startSurahName = startSurahs.length ? startSurahs[0].name : '';
  const endSurahName = endSurahs.length ? endSurahs[endSurahs.length - 1].name : '';
  const surahRangeTxt = startSurahName && endSurahName
    ? (startSurahName === endSurahName ? `سورة ${startSurahName}` : `من سورة ${startSurahName} إلى سورة ${endSurahName}`)
    : '';

  const statusPillHtml = sum.isDoneToday
    ? `<span class="tag tag-m rw-status-pill">أتممت ورد اليوم ✓</span>`
    : `<span class="tag tag-o rw-status-pill">تبقّى ${formatArabicPagesCount(sum.remainingToday)}</span>`;

  const khatmahBadgeHtml = sum.completedKhatmahs > 0
    ? `<span class="tag tag-b rw-khatmah-badge">الختمات المكتملة: ${sum.completedKhatmahs}</span>`
    : '';

  const celebrateHtml = _rwJustCompletedKhatmah ? `
    <div class="goal-celebration" style="margin-bottom:12px;">
      <div>
        <h3>تقبل الله! أتممت ختمة كاملة</h3>
        <p>بارك الله في تلاوتك. يمكنك بدء ختمة جديدة مباشرة من صفحة ١.</p>
      </div>
      <button type="button" class="btn btn-primary btn-sm" onclick="restartReadingKhatmah()">ابدأ من ص ١</button>
    </div>
  ` : '';

  host.innerHTML = `
    ${kahfHtml}
    ${celebrateHtml}
    <div class="card wird-hero-card rw-hero-card">
      <div class="wird-hero-top">
        <div class="wird-hero-title-group">
          <span class="wird-hero-title">ورد القراءة اليومي</span>
          ${statusPillHtml}
        </div>
        <button type="button" class="icon-btn wird-settings-btn" onclick="openReadingWirdSettings()"
          aria-label="إعدادات ورد القراءة" title="إعدادات ورد القراءة">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      </div>

      <div class="rw-range-box">
        <div class="rw-range-pages">ص ${sum.todayStart} ← ص ${sum.todayEnd}</div>
        ${surahRangeTxt ? `<div class="rw-range-surahs">${escapeHtml(surahRangeTxt)}</div>` : ''}
        <div class="rw-range-sub">توقفت عند ص ${sum.currentPage} · وتيرة ${formatArabicPagesCount(sum.dailyPages)} يومياً</div>
      </div>

      <div class="rw-progress-wrap">
        <div class="rw-progress-head">
          <span>تقدّم الختمة: ${sum.completedInKhatmah} / 604 صفحة · ${sum.khatmahPct}%</span>
          ${khatmahBadgeHtml}
        </div>
        <div class="seg-bar" style="height:9px;">
          <div class="seg-m" style="width:${sum.khatmahPct}%"></div>
        </div>
      </div>

      <div class="rw-cta-stack">
        <button type="button" class="btn btn-primary wird-start-cta" id="startReadingWirdBtn" onclick="startReadingWirdSession()">
          <span>ابدأ القراءة في المصحف (ص ${sum.currentPage})</span>
          <span aria-hidden="true">←</span>
        </button>
        ${!sum.isDoneToday ? `
          <button type="button" class="btn btn-outline rw-mark-done-btn" id="markReadingWirdDoneBtn" onclick="completeTodayReadingWird()">
            تسجيل إتمام ورد اليوم (قراءة من المصحف الورقي)
          </button>
        ` : ''}
      </div>
    </div>
  `;
}

// ========================
// 8. DISTRACTION-FREE READING WIRD SESSION IN MUSHAF
// ========================
export function syncReadingWirdSessionBar() {
  const bar = document.getElementById('readingWirdSessionBar');
  document.body?.classList?.toggle('reading-wird-active', Boolean(readingSession.active));
  if (!bar) return;

  if (!readingSession.active) {
    bar.style.display = 'none';
    return;
  }

  const rw = ensureReadingWirdState();
  const sum = getReadingWirdSummary(rw, todayStr());
  const curP = wirdDeps.getReaderPage() || rw.currentPage;
  const lbl = document.getElementById('readingWirdSessionLabel');
  const finishBtn = document.getElementById('readingWirdKhatmahDoneBtn');

  if (lbl) {
    const doneDisp = Math.min(sum.todayGoal, sum.doneToday);
    const extra = Math.max(0, sum.doneToday - sum.todayGoal);
    lbl.textContent = extra > 0
      ? `ورد القراءة: ${sum.todayGoal} / ${sum.todayGoal} (+${extra})`
      : `ورد القراءة: ${doneDisp} / ${sum.todayGoal}`;
  }
  if (finishBtn) {
    finishBtn.hidden = curP < 604;
  }
  bar.style.display = 'flex';
}

export function startReadingWirdSession() {
  const rw = ensureReadingWirdState();
  if (!rw.enabled) return;
  if (wirdSession.active) endWirdSession(false);
  if (kahfSession.active) endKahfSession(false);

  const sum = getReadingWirdSummary(rw, todayStr());
  readingSession = {
    active: true,
    justStarted: true,
    lastVisitedPage: sum.currentPage,
    startPage: sum.currentPage,
    targetEnd: sum.todayEnd,
    targetCount: sum.todayGoal,
    celebratedToday: sum.isDoneToday
  };
  wirdDeps.haptic(10);
  syncReadingWirdSessionBar();
  wirdDeps.openPageReader(sum.currentPage, null, 0);
  syncReadingWirdSessionBar();
  wirdDeps.syncMobileFloatingHud();
  wirdDeps.fitMushafToViewport(true);
}

export function finishReadingWirdKhatmahFromMushaf() {
  const rw = ensureReadingWirdState();
  const res = recordReadingWirdPageProgress(rw, 604, { completeFinalPage: true });
  _rwJustCompletedKhatmah = res.khatmahCompleted;
  saveState();
  endReadingWirdSession(false);
  renderReadingWird();
  wirdDeps.haptic(15);
  wirdDeps.showToast('تقبل الله! أتممت ختمة كاملة ما شاء الله', () => restartReadingKhatmah(), 6000);
}

export function onReadingSessionPageVisited(newPage, opts = {}) {
  if (!readingSession.active || !isPageNumber(Number(newPage))) return;
  const p = Number(newPage);
  const prevPage = Number(opts.prevPage ?? readingSession.lastVisitedPage ?? readingSession.startPage) || p;

  // Strictly credit only sequential ±1 page turns inside an active session; unrelated jumps end the session safely
  if (p === prevPage) {
    syncReadingWirdSessionBar();
    return;
  }
  if (opts.isSequentialTurn === false || Math.abs(p - prevPage) !== 1) {
    endReadingWirdSession(false);
    return;
  }

  readingSession.lastVisitedPage = p;
  const rw = ensureReadingWirdState();
  if (!rw.enabled) return;
  const res = recordReadingWirdPageProgress(rw, p);
  if (res.advancedBy > 0) {
    saveState(false);
    const sum = getReadingWirdSummary(rw, todayStr());
    if (sum.isDoneToday && !readingSession.celebratedToday) {
      readingSession.celebratedToday = true;
      wirdDeps.haptic(12);
      wirdDeps.showToast('ما شاء الله! أتممت ورد القراءة اليوم ✓');
    }
  }
  syncReadingWirdSessionBar();
}

export function endReadingWirdSession(showMsg = false) {
  if (!readingSession.active) return;
  readingSession.active = false;
  syncReadingWirdSessionBar();
  wirdDeps.syncMobileFloatingHud();
  wirdDeps.fitMushafToViewport(true);
  if (_activeWirdSubTab === 'reading') renderReadingWird();
  if (showMsg) wirdDeps.showToast('تم إنهاء جلسة ورد القراءة');
}

// ========================
// 9. FRIDAY-ONLY SURAH AL-KAHF CARD & INDEPENDENT BOOKMARK (p.293–304)
// ========================
export let kahfSession = {
  active: false,
  justStarted: false,
  celebrated: false,
  lastVisitedPage: KAHF_START_PAGE
};
let _lastKahfUndoSnapshot = null;
let _lastKahfWindowState = null;
let _kahfVisibilityBound = false;

export function bindKahfVisibilityListener() {
  if (_kahfVisibilityBound || typeof document === 'undefined') return;
  _kahfVisibilityBound = true;
  const syncWindow = () => {
    const now = new Date();
    const curSig = `${isKahfFridayWindow(now) ? '1' : '0'}|${getKahfFridayWeekKey(now)}`;
    if (_lastKahfWindowState !== null && _lastKahfWindowState !== curSig) {
      dirtyTabs.review = true;
      if (_activeWirdSubTab === 'reading') renderReadingWird();
    }
    _lastKahfWindowState = curSig;
  };
  syncWindow();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncWindow();
  });
}

export function isKahfFridayWindow(dateObj = new Date()) {
  const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
  if (Number.isNaN(d.getTime())) return false;
  const day = d.getDay(); // 0=Sun .. 4=Thu, 5=Fri, 6=Sat
  if (day === 5) return true;
  if (day === 4 && d.getHours() >= 18) return true;
  return false;
}

export function getKahfFridayWeekKey(dateObj = new Date()) {
  const d = dateObj instanceof Date ? new Date(dateObj.getTime()) : new Date(dateObj);
  if (Number.isNaN(d.getTime())) return todayStr();
  if (d.getDay() === 4 && d.getHours() >= 18) {
    d.setDate(d.getDate() + 1);
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function ensureKahfState(dateObj = new Date()) {
  if (!state.kahf || typeof state.kahf !== 'object') {
    state.kahf = defaultKahfState();
  }
  const kf = state.kahf;
  const targetWeek = getKahfFridayWeekKey(dateObj);
  if (isKahfFridayWindow(dateObj) && kf.weekKey !== targetWeek) {
    kf.weekKey = targetWeek;
    kf.lastPage = KAHF_START_PAGE;
    kf.completed = false;
  }
  kf.lastPage = clampSettingInt(kf.lastPage, KAHF_START_PAGE, KAHF_END_PAGE, KAHF_START_PAGE);
  kf.completed = Boolean(kf.completed);
  return kf;
}

export function recordKahfPageVisit(kf, pageNum, dateObj = new Date(), opts = {}) {
  const p = Number(pageNum);
  if (!kf || !Number.isInteger(p)) {
    return { updated: false, justCompleted: false };
  }
  const targetWeek = getKahfFridayWeekKey(dateObj);
  if (kf.weekKey !== targetWeek) {
    kf.weekKey = targetWeek;
    kf.lastPage = KAHF_START_PAGE;
    kf.completed = false;
  }
  // Complete automatically ONLY when turning PAST page 304 -> 305 (never prematurely on landing at 304)
  if (p === KAHF_END_PAGE + 1) {
    const cameFromFinalPage = Number(opts.fromPage) === KAHF_END_PAGE || kf.lastPage === KAHF_END_PAGE;
    if (!cameFromFinalPage || kf.completed) {
      return { updated: false, justCompleted: false };
    }
    kf.lastPage = KAHF_END_PAGE;
    kf.completed = true;
    return { updated: true, justCompleted: true };
  }
  if (p < KAHF_START_PAGE || p > KAHF_END_PAGE) {
    return { updated: false, justCompleted: false };
  }
  const prevPage = kf.lastPage;
  kf.lastPage = p;
  return {
    updated: kf.lastPage !== prevPage,
    justCompleted: false
  };
}

export function buildKahfCardHtml(dateObj = new Date()) {
  if (!isKahfFridayWindow(dateObj)) return '';
  const kf = ensureKahfState(dateObj);

  if (kf.completed) {
    return `
      <div class="kahf-done-badge" id="kahfFridayCard" role="region" aria-label="سورة الكهف يوم الجمعة">
        <span class="kahf-done-text">✓ أتممت سورة الكهف لهذه الجمعة</span>
        <button type="button" class="kahf-reopen-btn" id="kahfReopenBtn" onclick="startKahfSession(true)">إعادة فتح</button>
      </div>
    `;
  }

  const started = kf.lastPage > KAHF_START_PAGE;
  const pagesRead = started ? (kf.lastPage - KAHF_START_PAGE + 1) : 0;
  const pct = started ? Math.min(100, Math.round((pagesRead / KAHF_TOTAL_PAGES) * 100)) : 0;
  const progressLabel = started ? `${pagesRead} / ${KAHF_TOTAL_PAGES} صفحة` : `${KAHF_TOTAL_PAGES} صفحة`;
  const primaryLabel = started ? `أكمل من ص ${kf.lastPage}` : 'اقرأ سورة الكهف';

  return `
    <div class="card kahf-friday-card" id="kahfFridayCard" role="region" aria-label="سورة الكهف يوم الجمعة">
      <div class="kahf-card-head">
        <div class="kahf-card-title-wrap">
          <div class="kahf-card-title">سورة الكهف — نورٌ ما بين الجمعتين</div>
          <div class="kahf-card-meta">ص ${KAHF_START_PAGE} – ${KAHF_END_PAGE} · ${progressLabel}</div>
        </div>
      </div>
      ${started ? `
        <div class="kahf-progress-track" aria-hidden="true">
          <div class="kahf-progress-fill" style="width:${pct}%"></div>
        </div>
      ` : ''}
      <div class="kahf-card-actions">
        <button type="button" class="btn btn-primary btn-sm kahf-read-btn" id="kahfStartBtn" onclick="startKahfSession(false)">
          ${primaryLabel}
        </button>
        <button type="button" class="btn btn-outline btn-sm kahf-complete-btn" id="kahfCompleteBtn" onclick="completeKahfFriday()">
          ✓ أتممتها
        </button>
      </div>
    </div>
  `;
}

export function syncKahfSessionBar() {
  const bar = document.getElementById('kahfSessionBar');
  document.body?.classList?.toggle('kahf-session-active', Boolean(kahfSession.active));
  if (!bar) return;

  if (!kahfSession.active) {
    bar.style.display = 'none';
    return;
  }

  const kf = ensureKahfState(new Date());
  const curP = clampSettingInt(wirdDeps.getReaderPage() || kf.lastPage, KAHF_START_PAGE, KAHF_END_PAGE, kf.lastPage);
  const lbl = document.getElementById('kahfSessionLabel');
  if (lbl) {
    const step = curP - KAHF_START_PAGE + 1;
    lbl.textContent = `سورة الكهف: ص ${curP} (${step} / ${KAHF_TOTAL_PAGES})`;
  }
  const doneBtn = document.getElementById('kahfSessionCompleteBtn');
  if (doneBtn) doneBtn.hidden = Boolean(kf.completed);
  bar.style.display = 'flex';
}

export function startKahfSession(reopenFromStart = false) {
  const kf = ensureKahfState(new Date());
  if (wirdSession.active) endWirdSession(false);
  if (readingSession.active) endReadingWirdSession(false);

  // «إعادة فتح» opens p.293 for rereading WITHOUT silently erasing kf.completed = true
  const targetPage = reopenFromStart ? KAHF_START_PAGE : kf.lastPage;
  kahfSession = {
    active: true,
    justStarted: true,
    celebrated: Boolean(kf.completed),
    lastVisitedPage: targetPage
  };
  wirdDeps.haptic(10);
  syncKahfSessionBar();
  wirdDeps.openPageReader(targetPage, null, 0);
  syncKahfSessionBar();
  wirdDeps.syncMobileFloatingHud();
  wirdDeps.fitMushafToViewport(true);
}

export function onKahfSessionPageVisited(newPage, opts = {}) {
  if (!kahfSession.active) return;
  const p = Number(newPage);
  const prevPage = Number(opts.prevPage ?? kahfSession.lastVisitedPage) || KAHF_START_PAGE;

  if (p === prevPage) {
    syncKahfSessionBar();
    return;
  }

  // Strictly require sequential ±1 turn inside an active Kahf session; unrelated jumps never complete or credit Kahf
  if (opts.isSequentialTurn === false || Math.abs(p - prevPage) !== 1) {
    endKahfSession(false);
    return;
  }

  // Turning sequentially past page 304 -> 305 completes Surah Al-Kahf cleanly with Undo (single toast, no duplicates)
  if (prevPage === KAHF_END_PAGE && p === KAHF_END_PAGE + 1) {
    completeKahfFriday({ prevLastPage: KAHF_END_PAGE, from304To305: true });
    return;
  }

  if (!Number.isInteger(p) || p < KAHF_START_PAGE || p > KAHF_END_PAGE) {
    endKahfSession(false);
    return;
  }

  kahfSession.lastVisitedPage = p;
  const kf = ensureKahfState(new Date());
  if (!kf.completed) {
    const res = recordKahfPageVisit(kf, p, new Date(), { fromPage: prevPage });
    if (res.updated) saveState(false);
  }
  syncKahfSessionBar();
}

export function undoKahfCompletion() {
  const snap = _lastKahfUndoSnapshot;
  _lastKahfUndoSnapshot = null;
  const now = new Date();
  const kf = ensureKahfState(now);
  const restoredPage = snap
    ? clampSettingInt(snap.lastPage, KAHF_START_PAGE, KAHF_END_PAGE, KAHF_START_PAGE)
    : kf.lastPage;
  kf.weekKey = snap?.weekKey || getKahfFridayWeekKey(now);
  kf.lastPage = restoredPage;
  kf.completed = false;
  saveState();
  renderReadingWird();

  const curReaderPage = Number(wirdDeps.getReaderPage());
  if (snap?.from304To305) {
    // Navigate cleanly back to p.304 and resume #kahfSessionBar after undoing 304 -> 305 completion
    kahfSession = {
      active: true,
      justStarted: true,
      celebrated: false,
      lastVisitedPage: KAHF_END_PAGE
    };
    wirdDeps.openPageReader(KAHF_END_PAGE, null, -1);
    syncKahfSessionBar();
    wirdDeps.syncMobileFloatingHud();
    wirdDeps.fitMushafToViewport(true);
  } else if (snap?.wasSessionActive && curReaderPage >= KAHF_START_PAGE && curReaderPage <= KAHF_END_PAGE) {
    kahfSession = {
      active: true,
      justStarted: false,
      celebrated: false,
      lastVisitedPage: curReaderPage
    };
    syncKahfSessionBar();
    wirdDeps.syncMobileFloatingHud();
    wirdDeps.fitMushafToViewport(true);
  }
  wirdDeps.showToast('تم التراجع');
  return kf;
}

export function completeKahfFriday(opts = {}) {
  const now = new Date();
  const kf = ensureKahfState(now);
  // Guard against duplicate completion triggers / duplicate toasts
  if (kf.completed) {
    if (kahfSession.active) endKahfSession(false);
    renderReadingWird();
    return false;
  }

  const curReaderPage = Number(wirdDeps.getReaderPage());
  const inKahfRange = curReaderPage >= KAHF_START_PAGE && curReaderPage <= KAHF_END_PAGE;
  const prevLastPage = clampSettingInt(
    opts.prevLastPage ?? (kahfSession.active && inKahfRange ? curReaderPage : kf.lastPage),
    KAHF_START_PAGE,
    KAHF_END_PAGE,
    KAHF_START_PAGE
  );
  _lastKahfUndoSnapshot = {
    weekKey: kf.weekKey || getKahfFridayWeekKey(now),
    lastPage: prevLastPage,
    wasSessionActive: Boolean(kahfSession.active),
    from304To305: Boolean(opts.from304To305)
  };

  kf.weekKey = getKahfFridayWeekKey(now);
  kf.lastPage = KAHF_END_PAGE;
  kf.completed = true;
  if (kahfSession.active) endKahfSession(false);
  saveState();
  renderReadingWird();
  wirdDeps.haptic(12);
  wirdDeps.showToast('تقبل الله! أتممت سورة الكهف لهذه الجمعة ✓', () => undoKahfCompletion(), 7000);
  return true;
}

export function endKahfSession(showMsg = false) {
  if (!kahfSession.active) return;
  kahfSession.active = false;
  syncKahfSessionBar();
  wirdDeps.syncMobileFloatingHud();
  wirdDeps.fitMushafToViewport(true);
  if (_activeWirdSubTab === 'reading') renderReadingWird();
  if (showMsg) wirdDeps.showToast('تم حفظ موضعك في سورة الكهف');
}
