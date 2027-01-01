// ========================
// TAB 5 («بياناتي»), QUICK FILL, UNIT BRUSH MODAL, FULL 604 MAP & SHARE CARD
// Imports ./state.js, ./ui.js, ./radar.js (strictly acyclic).
// ========================

import {
  state,
  setState,
  isDemoMode,
  getRealStateBackup,
  STORAGE_KEY,
  QURAN_CACHE_KEY,
  TAJWEED_CACHE_KEY,
  _readCacheObj,
  isPageNumber,
  escapeHtml,
  escapeAttr,
  normalizeAr,
  todayStr,
  daysSince,
  getSurahsTable,
  getJuzsTable,
  getBookmarkReasons,
  getTajweedSubtypes,
  getSurahsForPage,
  getSurahName,
  pageLabel,
  statusArabic,
  defaultState,
  sanitizeBackup,
  sanitizeOfflineAudioMeta,
  mergeBackup,
  exitDemoMode,
  dirtyTabs,
  getPage,
  isPageOverdue,
  getUnitStats,
  setPageData,
  applyPageStatusToggle,
  snapshotPage,
  restorePageSnapshot,
  saveState,
  getBookmarksArray,
  getBookmarksCountMap,
  getMutashabihatCountMap,
  getBookmarksForPage
} from './state.js';

import {
  haptic,
  showToast,
  toastWithUndo,
  applyTheme,
  switchTab,
  renderGlobalStats,
  getStreakData,
  formatArabicDays,
  formatShareRatio,
  shouldLogBrushPaint,
  isDesktopDrawerMode,
  setOnboardingDone,
  resetOnboardingDoneLabel
} from './ui.js';

import {
  addMutashabihRecord,
  formatMutAyahLabel
} from './radar.js';

export let activeUnit = null;
export let unitTool = 'brush';
export let currentBrush = 'mastered';
export let selectedDetailPage = null;
export let fullMapFilter = 'all';
export let fullMapSelectedPage = null;

export function getActiveUnit() { return activeUnit; }

let backupDeps = {
  getBundledMushafPages: () => null,
  getMushafDrawerOpen: () => false,
  getMushafMode: () => 'surahs',
  setMushafMode: () => {},
  getReaderPage: () => null,
  syncReaderHeader: () => {},
  closeMushafDrawer: () => {},
  isMushafDrawerVisible: () => false,
  renderMushaf: () => {},
  openPageReader: async () => {},
  renderAll: () => {},
  clearReaderTajweedMap: () => {}
};

export function initBackupModule(deps = {}) {
  backupDeps = { ...backupDeps, ...deps };
  bindFullMapGridListeners();
}

// ========================
// 6. UNIT MODAL (BRUSH & PAGE DETAILS)
// ========================
export function openUnitModal(type, id, focusPage = null) {
  if (!isDesktopDrawerMode() && backupDeps.getMushafDrawerOpen()) backupDeps.closeMushafDrawer();
  const item = type === 'surah' ? getSurahsTable().find(s => s.id === id) : getJuzsTable().find(j => j.id === id);
  if (!item) return;
  activeUnit = { type, item };
  selectedDetailPage = focusPage;
  if (focusPage) unitTool = 'detail';
  document.getElementById('unitModal').classList.add('open');
  syncUnitToolUI();
  renderUnitModal();
}

export function closeUnitModal() {
  document.getElementById('unitModal').classList.remove('open');
  activeUnit = null;
  renderGlobalStats();
  if (backupDeps.isMushafDrawerVisible()) backupDeps.renderMushaf();
  else dirtyTabs.drawerDataDirty = true;
}

export function setUnitTool(tool) {
  unitTool = tool;
  syncUnitToolUI();
  renderUnitModal();
}

export function syncUnitToolUI() {
  document.getElementById('toolBrushBtn').classList.toggle('active', unitTool === 'brush');
  document.getElementById('toolReadBtn').classList.toggle('active', unitTool === 'read');
  document.getElementById('toolDetailBtn').classList.toggle('active', unitTool === 'detail');
  document.getElementById('brushPanel').style.display = unitTool === 'brush' ? 'block' : 'none';
  document.getElementById('readToolHint').style.display = unitTool === 'read' ? 'block' : 'none';
}

export function selectBrush(st) {
  currentBrush = st;
  document.querySelectorAll('.brush-btn').forEach(b => b.classList.toggle('selected', b.dataset.st === st));
}

export function renderUnitModal() {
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

export function handlePageTileClick(p, el) {
  if (unitTool === 'read') {
    backupDeps.openPageReader(p);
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

export function renderPageDetail(p) {
  const pd = getPage(p);
  const linked = state.mutashabihat.filter(m => m.p1 === p || m.p2 === p);
  const pageBms = getBookmarksForPage(p);
  const surahNames = getSurahsForPage(p).map(s => s.name).join('، ');
  const revText = pd.lastReviewed ? `آخر مراجعة: ${pd.lastReviewed} (منذ ${daysSince(pd.lastReviewed)} يوم)` : 'لم تُسجَّل لها مراجعة بعد';

  let bmHtml = pageBms.map(b => {
    const r = getBookmarkReasons()[b.reason] || getBookmarkReasons().general;
    const tjLbl = (b.reason === 'tajweed' && b.tajweedType && getTajweedSubtypes()[b.tajweedType])
      ? ` · ${getTajweedSubtypes()[b.tajweedType]}` : '';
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

export function setSinglePageStatus(p, st) {
  const res = applyPageStatusToggle(p, st, true);
  if (!res.changed) return;
  haptic(res.reverted ? 15 : 10);
  renderUnitModal();
  renderGlobalStats();
  if (res.reverted) {
    showToast(`ص ${p}: تراجع إلى «${statusArabic(res.to)}»`);
  }
}

export function markSinglePageReviewed(p) {
  if (getPage(p).status === 'none') return showToast('حدّد حالة الصفحة أولاً (متقن / تحتاج تثبيت / ضعيف)');
  setPageData(p, { lastReviewed: todayStr() }, true);
  renderUnitModal();
  renderGlobalStats();
  showToast(`تم تسجيل مراجعة صفحة ${p} اليوم`);
}

export function savePageNote(p) {
  const val = document.getElementById('detailNoteInput').value.trim();
  setPageData(p, { note: val }, false);
  renderUnitModal();
  showToast('تم حفظ الملاحظة');
}

export function quickLinkMutashabih(p1) {
  const p2 = parseInt(document.getElementById('quickLinkPage').value, 10);
  const note = document.getElementById('quickLinkNote').value.trim();
  if (!p2 || p2 < 1 || p2 > 604 || p2 === p1) return showToast('أدخل رقم صفحة صحيح ومختلف (1–604)');
  addMutashabihRecord(p1, p2, note);
  renderUnitModal();
  showToast(`تم ربط صفحة ${p1} مع صفحة ${p2}`);
}

export function markUnitAllMastered() {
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

export function markUnitReviewedToday() {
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

export function jumpToPage(p) {
  const s = getSurahsForPage(p)[0];
  if (!s) return;
  switchTab('mushaf');
  if (backupDeps.getMushafMode() === 'bookmarks') backupDeps.setMushafMode('surahs');
  openUnitModal('surah', s.id, p);
}


export function getStorageBytes(str) {
  if (!str) return 0;
  try { return new Blob([str]).size; } catch { return str.length * 2; }
}

export function updateStorageUsageUI() {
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
    const cachePill = document.getElementById('offlineCacheSummaryPill');
    if (cachePill) cachePill.textContent = `~${totalKB} KB`;
    const mushafStatus = backupDeps.getBundledMushafPages() ? 'المصحف كاملاً (604 صفحة) جاهز أوفلاين ✓' : 'المصحف المدمج (604 صفحة) متاح أوفلاين';
    el.textContent = `${mushafStatus} · بياناتك: ${dataKB} KB · كاش التجويد: ${tjPages} ص (${cacheKB} KB) · الإجمالي المحلي: ~${totalKB} KB · الصوتيات: بث مباشر`;
  } catch {
    el.textContent = 'المصحف كاملاً (604 صفحة) جاهز أوفلاين · المساحة المحلية خفيفة وآمنة.';
  }
}

export function clearQuranCache() {
  localStorage.removeItem(QURAN_CACHE_KEY);
  localStorage.removeItem(TAJWEED_CACHE_KEY);
  backupDeps.clearReaderTajweedMap();
  updateStorageUsageUI();
  showToast('تم مسح ذاكرة الصفحات والتجويد المؤقتة بنجاح');
}


// ========================
// 8. QUICK FILL MODAL (MULTI-SELECT getJuzsTable() & getSurahsTable())
// ========================
let qfActiveTab = 'juzs';
let qfSelectedJuzs = new Set();
let qfSelectedSurahs = new Set();

export function collectQuickFillPages(mode, selectedIds) {
  const pages = new Set();
  const list = mode === 'juzs' ? getJuzsTable() : getSurahsTable();
  const ids = selectedIds instanceof Set ? [...selectedIds] : (Array.isArray(selectedIds) ? selectedIds : []);
  ids.forEach(rawId => {
    const id = Number(rawId);
    const unit = list.find(u => u.id === id);
    if (!unit) return;
    for (let p = unit.start; p <= unit.end; p++) pages.add(p);
  });
  return [...pages].sort((a, b) => a - b);
}

export function initQuickFillSelects() {
  const mf = document.getElementById('mutSurahFilter');
  if (mf) {
    mf.innerHTML = `<option value="all">كل السور</option>` +
      getSurahsTable().map(s => `<option value="${s.id}">${s.id}. ${s.name}</option>`).join('');
  }

  const qs = document.getElementById('quizSurahSelect');
  if (qs) {
    qs.innerHTML = getSurahsTable().map(s => `<option value="${s.id}">${s.id}. سورة ${s.name} (ص ${s.start}${s.end > s.start ? '–' + s.end : ''})</option>`).join('');
    qs.value = '2';
  }
  const qj = document.getElementById('quizJuzSelect');
  if (qj) {
    qj.innerHTML = getJuzsTable().map(j => `<option value="${j.id}">${j.name} (ص ${j.start}–${j.end})</option>`).join('');
    qj.value = '30';
  }
}

export function setQuickFillTab(tab) {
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

export function renderQuickFillJuzs() {
  const grid = document.getElementById('qfJuzsGrid');
  if (!grid) return;
  grid.innerHTML = getJuzsTable().map(j => {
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

export function renderQuickFillSurahs() {
  const listEl = document.getElementById('qfSurahsList');
  if (!listEl) return;
  const q = normalizeAr((document.getElementById('qfSurahSearch')?.value || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const qNum = parseInt(q, 10);
  const filtered = getSurahsTable().filter(s => {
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

export function toggleQuickFillId(mode, id) {
  const set = mode === 'juzs' ? qfSelectedJuzs : qfSelectedSurahs;
  if (set.has(id)) set.delete(id);
  else set.add(id);
  if (mode === 'juzs') renderQuickFillJuzs();
  else renderQuickFillSurahs();
  updateQuickFillSummary();
}

export function selectAllQuickFill(mode) {
  if (mode === 'juzs') {
    getJuzsTable().forEach(j => qfSelectedJuzs.add(j.id));
    renderQuickFillJuzs();
  } else {
    getSurahsTable().forEach(s => qfSelectedSurahs.add(s.id));
    renderQuickFillSurahs();
  }
  updateQuickFillSummary();
}

export function clearQuickFillSelection(mode) {
  if (mode === 'juzs') {
    qfSelectedJuzs.clear();
    renderQuickFillJuzs();
  } else {
    qfSelectedSurahs.clear();
    renderQuickFillSurahs();
  }
  updateQuickFillSummary();
}

export function updateQuickFillSummary() {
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

export function openQuickFill() {
  if (!isDesktopDrawerMode() && backupDeps.getMushafDrawerOpen()) backupDeps.closeMushafDrawer();
  qfSelectedJuzs.clear();
  qfSelectedSurahs.clear();
  const sInput = document.getElementById('qfSurahSearch');
  if (sInput) sInput.value = '';
  setQuickFillTab('juzs');
  document.getElementById('quickFillModal').classList.add('open');
}
export function closeQuickFill() { document.getElementById('quickFillModal').classList.remove('open'); }

export function applyMultiQuickFill() {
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
    ? (unitCount === 1 ? getJuzsTable().find(j => j.id === [...activeSet][0])?.name || 'جزء واحد' : `${unitCount} أجزاء`)
    : (unitCount === 1 ? `سورة ${getSurahsTable().find(s => s.id === [...activeSet][0])?.name || ''}` : `${unitCount} سور`);
  if (wasFresh && st !== 'none') {
    setOnboardingDone(label, pages[0]);
  }
  closeQuickFill();
  backupDeps.renderAll();
  if (backupDeps.getReaderPage()) backupDeps.syncReaderHeader();
  toastWithUndo(`تم تحديث ${label} (${pages.length} صفحة) إلى «${statusArabic(st)}»`, before);
}

export function applyPresetRange(startP, endP, label) {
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
    setOnboardingDone(label, startP);
  }
  closeQuickFill();
  backupDeps.renderAll();
  toastWithUndo(`تمت تعبئة ${label} كـ «متقن»`, before);
}

export function applyPreset110() {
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
    setOnboardingDone('110 سور', 1);
  }
  closeQuickFill();
  backupDeps.renderAll();
  toastWithUndo('تمت تعبئة 110 سور كـ «متقن»', before);
}

export function applyCustomRange() {
  const before = JSON.stringify(state);
  const wasFresh = !isDemoMode && getUnitStats(1, 604).memorized === 0;
  let a = parseInt(document.getElementById('qfFrom').value, 10);
  let b = parseInt(document.getElementById('qfTo').value, 10);
  if (a > b) [a, b] = [b, a];
  const st = document.getElementById('qfStatus').value;
  const revDate = (st === 'none' || wasFresh) ? '' : todayStr();
  const startP = getSurahsTable()[a - 1].start;
  const endP = getSurahsTable()[b - 1].end;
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
    setOnboardingDone(a === b ? `سورة ${getSurahsTable()[a - 1].name}` : `من ${getSurahsTable()[a - 1].name} إلى ${getSurahsTable()[b - 1].name}`, startP);
  }
  closeQuickFill();
  backupDeps.renderAll();
  toastWithUndo(`تم تطبيق الحالة على الصفحات ${startP} – ${endP}`, before);
}


// ========================
// 12. BACKUP & REPORT
// ========================
export function generateAnalysisReport() {
  const g = getUnitStats(1, 604);
  const completedSurahs = getSurahsTable().filter(s => getUnitStats(s.start, s.end).memorized === (s.end - s.start + 1)).length;
  const bms = getBookmarksArray();

  const surahStats = getSurahsTable().map(s => ({ ...s, ...getUnitStats(s.start, s.end) }));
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
    if (b.reason === 'tajweed' && b.tajweedType && getTajweedSubtypes()[b.tajweedType]) {
      tjCounts[b.tajweedType] = (tjCounts[b.tajweedType] || 0) + 1;
    }
  });
  const tjSorted = Object.entries(tjCounts).sort((a, b) => b[1] - a[1]);
  if (tjSorted.length) {
    r += `توزيع ملاحظات التجويد:\n` + tjSorted.map(([k, n]) => `- ${getTajweedSubtypes()[k]}: ${n}`).join('\n') + `\n\n`;
  }

  if (bms.length) {
    r += `أبرز الآيات المعلّمة (${bms.length}):\n`;
    bms.slice(0, 20).forEach(b => {
      const lbl = getBookmarkReasons()[b.reason]?.label || 'علامة';
      const tjSub = (b.reason === 'tajweed' && b.tajweedType && getTajweedSubtypes()[b.tajweedType])
        ? ` / ${getTajweedSubtypes()[b.tajweedType]}` : '';
      r += `- ${b.surahName} (${b.ayah}) [ص ${b.page} - ${lbl}${tjSub}]${b.note ? ': ' + b.note : ''}\n`;
    });
  }
  return r.trim();
}

export function refreshReportPreview() {
  document.getElementById('reportPreview').value = generateAnalysisReport();
  updateStorageUsageUI();
}

export async function copyAnalysisReport() {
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

export function exportBackup() {
  try { localStorage.setItem('atqin_last_backup', String(Date.now())); } catch {}
  const blob = new Blob([JSON.stringify(isDemoMode ? getRealStateBackup() : state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `miqyas-hifz-backup-${todayStr()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  showToast('تم تنزيل ملف النسخة الاحتياطية');
}

export function importBackup(input) {
  const file = input.files[0];
  if (!file) return;
  const mode = document.querySelector('input[name="importMode"]:checked').value;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const rawParsed = JSON.parse(reader.result);
      const data = sanitizeBackup(rawParsed);
      if (isDemoMode) exitDemoMode();
      const before = JSON.stringify(state);
      if (mode === 'replace') {
        const hasIncomingAudio = rawParsed && typeof rawParsed === 'object' &&
          rawParsed.offlineAudioMeta && typeof rawParsed.offlineAudioMeta === 'object' &&
          Object.keys(data.offlineAudioMeta || {}).length > 0;
        const preservedAudio = hasIncomingAudio
          ? data.offlineAudioMeta
          : sanitizeOfflineAudioMeta(state.offlineAudioMeta);
        setState({
          ...defaultState(),
          ...data,
          offlineAudioMeta: preservedAudio,
          settings: { ...defaultState().settings, ...data.settings }
        });
      } else {
        mergeBackup(state, data);
      }
      saveState();
      applyTheme();
      backupDeps.renderAll();
      toastWithUndo(mode === 'merge' ? 'تم دمج البيانات بنجاح' : 'تم استبدال البيانات بنجاح', before);
    } catch {
      showToast('هذا الملف ليس نسخة احتياطية من أتقن — لم يتغيّر شيء');
    }
    input.value = '';
  };
  reader.readAsText(file);
}

export function resetAllData() {
  if (!confirm('هل أنت متأكد من مسح جميع تقييمات الصفحات وعلامات الآيات والمتشابهات؟')) return;
  if (!confirm('تأكيد نهائي: لا يمكن التراجع بعد التصفير إلا بوجود نسخة احتياطية JSON.')) return;
  if (isDemoMode) exitDemoMode();
  resetOnboardingDoneLabel();
  setState(defaultState());
  saveState();
  backupDeps.renderAll();
  refreshReportPreview();
  showToast('تم تصفير جميع البيانات');
}

// ========================

// ========================
// 15. FULL 604 MAP, SHAREABLE ACHIEVEMENT CARD, SWIPE & KEYBOARD SHORTCUTS
// ========================
export function openFullMapModal() {
  if (!isDesktopDrawerMode() && backupDeps.getMushafDrawerOpen()) backupDeps.closeMushafDrawer();
  fullMapSelectedPage = null;
  document.getElementById('fullMapModal').classList.add('open');
  renderFullMap();
}

export function closeFullMapModal() {
  document.getElementById('fullMapModal').classList.remove('open');
}

export function setMapFilter(f) {
  fullMapFilter = f;
  document.querySelectorAll('#mapFilterPills .pill').forEach(p => p.classList.toggle('active', p.dataset.mf === f));
  renderFullMap();
}

export function computeMapGridNavPage(currentPage, key, cols = 21) {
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

export function renderFullMap() {
  const grid = document.getElementById('fullMapGrid');
  if (!grid) return;
  const bmMap = getBookmarksCountMap();
  const focusPage = isPageNumber(fullMapSelectedPage) ? fullMapSelectedPage : 1;
  let html = '';
  for (let i = 0; i < getJuzsTable().length; i++) {
    const j = getJuzsTable()[i];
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

export function renderMapFooter() {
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
let _fullMapBound = false;
function bindFullMapGridListeners() {
  if (_fullMapBound || typeof document === 'undefined') return;
  const grid = document.getElementById('fullMapGrid');
  if (!grid) return;
  _fullMapBound = true;
  grid.addEventListener('click', (e) => {
    const cell = e.target.closest('.mcell');
    if (!cell) return;
    const p = parseInt(cell.dataset.p, 10);
    if (!p) return;
    haptic(8);
    if (fullMapSelectedPage === p) {
      backupDeps.openPageReader(p);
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

  grid.addEventListener('keydown', (e) => {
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
}

// Shareable Achievement Card (Canvas)
export async function openShareCardModal() {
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

export function closeShareCardModal() {
  document.getElementById('shareCardModal').classList.remove('open');
}

export function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawShareCardCanvas() {
  const canvas = document.getElementById('shareCardCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;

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

export function downloadShareCard() {
  const canvas = document.getElementById('shareCardCanvas');
  if (!canvas) return;
  const a = document.createElement('a');
  a.download = `atqin-progress-${todayStr()}.png`;
  a.href = canvas.toDataURL('image/png');
  a.click();
  haptic(12);
  showToast('تم حفظ بطاقة إنجازك كصورة');
}

export function shareAchievementCard() {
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

