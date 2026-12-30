// ========================
// TAB 2 («ورد اليوم»): SPACED REPETITION, BACKLOG RELIEF, KHATMAH PLANNER & ACTIVE WIRD SESSION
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
  buildRatingButtonsHtml: () => '',
  isDesktopDrawerMode: () => false,
  showToast: () => {},
  toastWithUndo: () => {},
  haptic: () => {}
};

export function initWirdModule(deps = {}) {
  wirdDeps = { ...wirdDeps, ...deps };
}

export function cancelKhatmahEdit() {
  khatmahEditing = false;
  renderKhatmahPlanner();
}

export function buildBacklogSpreadPlan(queue, dailyTarget = 10, days = 5, today = todayStr()) {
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

  // If the user landed directly on another page inside the Wird queue, sync index cleanly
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
  const queue = buildReviewQueue();
  if (!queue.length && !isPageNumber(Number(startPage))) {
    return wirdDeps.showToast('لا توجد صفحات مستحقة للورد الآن');
  }
  const target = state.settings.dailyTarget || 10;
  const doneToday = (state.dailyLog[todayStr()] || []).length;
  const remainingTarget = doneToday < target ? (target - doneToday) : target;
  const cap = Math.min(Math.max(queue.length, 1), Math.max(1, remainingTarget));
  wirdSession = createWirdSession(queue, cap, startPage);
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
// 9. SMART REVIEW WIRD
// ========================
export function updateSettings() {
  state.settings.dailyTarget = clampSettingInt(document.getElementById('dailyTargetInput').value, 1, 100, 10);
  state.settings.staleDays = clampSettingInt(document.getElementById('staleDaysInput').value, 3, 120, 30);
  saveState();
  wirdDeps.renderGlobalStats();
  renderReview();
}

export function applyBacklogSpread(days) {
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
  wirdDeps.renderGlobalStats();
  renderReview();
  wirdDeps.haptic(12);
  wirdDeps.toastWithUndo(`تم توزيع ${plan.deferredCount} صفحة بهدوء على ${days} أيام — ورد اليوم ${plan.keepTodayCount} صفحات`, before);
}

export function clearReviewDeferrals() {
  const before = JSON.stringify(state);
  state.reviewDeferrals = {};
  saveState();
  wirdDeps.renderGlobalStats();
  renderReview();
  wirdDeps.toastWithUndo('تم إلغاء التوزيع المؤقت واستعادة جميع الصفحات المستحقة', before);
}

// ========================
// TARGET-DATE KHATMAH / REVISION PLANNER («مخطط الختمة»)
// ========================
export let khatmahEditing = false;
let khatmahDraftScope = 'memorized';

export function renderKhatmahPlanner() {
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
  box.textContent = `لإتمام ${totalPages} صفحة خلال ${pace.daysLeft} يوماً تحتاج حوالي ${pace.pagesPerDay} صفحة يومياً.`;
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
  khatmahEditing = false;
  saveState();
  renderKhatmahPlanner();
  const fold = document.getElementById('khatmahPlannerFold');
  if (fold) fold.open = false;
  wirdDeps.haptic(12);
  wirdDeps.showToast('تم تفعيل مخطط الختمة بنجاح ✓');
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
  const fold = document.getElementById('khatmahPlannerFold');
  if (fold) fold.open = true;
}

export function endKhatmahPlan() {
  const before = JSON.stringify(state);
  state.khatmahPlan = null;
  khatmahEditing = false;
  saveState();
  renderKhatmahPlanner();
  wirdDeps.toastWithUndo('تم إنهاء خطة الختمة', before);
}

export let reviewListLimit = 20;
let _lastReviewQueue = [];
let _lastReviewMutMap = null;

export function buildReviewQueueCardsHtml(slice, mutMap) {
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
          ${wirdDeps.buildRatingButtonsHtml('quickReviewGrade', String(p), '')}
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

export function renderReview(resetLimit = false) {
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
        <button type="button" class="btn btn-soft btn-sm" onclick="wirdDeps.switchTab('quiz')">اختبر حفظك الآن</button>
      </div>
    ` : '';
  }

  const visibleCount = Math.min(queue.length, Math.max(20, reviewListLimit));
  const top = queue.slice(0, visibleCount);
  const container = document.getElementById('reviewQueueList');
  dirtyTabs.review = false;

  if (getUnitStats(1, 604).memorized === 0) {
    container.innerHTML = `<div class="card empty-state">حدّد ما تحفظه أولاً، وسيظهر وردك هنا كل يوم.<div style="margin-top:12px;"><button type="button" class="btn btn-primary" onclick="wirdDeps.openQuickFill()">حدّد محفوظك</button></div></div>`;
    return;
  }
  if (!top.length) {
    container.innerHTML = `<div class="card empty-state"><div style="font-weight:800;font-size:0.95rem;color:var(--text);margin-bottom:4px;">أنهيت مراجعتك لليوم</div><p class="help-text">كل صفحاتك مثبّتة ولا توجد صفحات متأخرة اليوم.</p><div style="margin-top:12px;"><button type="button" class="btn btn-primary btn-sm" onclick="wirdDeps.switchTab('quiz')">اختبر حفظك الآن</button></div></div>`;
    return;
  }

  const rem = queue.length - top.length;
  container.innerHTML = buildReviewQueueCardsHtml(top, mutMap) + (rem > 0 ? `
    <div class="review-more-wrap" style="text-align:center;margin-top:8px;">
      <button type="button" class="btn btn-outline" onclick="loadMoreReviewQueue()">عرض المزيد (+${Math.min(20, rem)} · متبقي ${rem})</button>
    </div>
  ` : '');
}

export function quickReviewGrade(p, st) {
  wirdDeps.haptic(10);
  const snap = snapshotPage(p);
  const prevStatus = snap.data ? (snap.data.status || 'none') : 'none';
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

