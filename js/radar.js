// ========================
// MUTASHABIHAT RADAR ENGINE, GRAPHEME DIFF MODAL & TAB 4 («متشابهات»)
// Imports only ./state.js and ./search.js (strictly acyclic).
// ========================

import {
  state,
  appStateVersion,
  dirtyTabs,
  renderedMutSubVersion,
  isPageNumber,
  escapeHtml,
  escapeAttr,
  adaptUthmanicHafsGlyphsHtml,
  formatUthmaniHtml,
  normalizeAr,
  todayStr,
  getSurahName,
  getSurahsForPage,
  pageLabel,
  isPageMemorizedIn,
  toArabicIndic,
  getPage,
  setPageData,
  saveState,
  getSurahsTable,
  getMutLibrary
} from './state.js';

import {
  normalizeQuranSearch,
  getOfflineAyahSearchIndex,
  getOfflineAyahQuickMaps
} from './search.js';

export const RADAR_DATA_URL = './data/mutashabihat-radar.json';
export let radarGraphData = null;
export let radarLoadPromise = null;
export let radarModalState = { open: false, ayahKey: '', twinIdx: 0, links: [] };
export let radarTabState = { type: 'all', query: '', limit: 25 };
export let previewMutItems = [];
let _radarTabSearchTimer = null;

let radarDeps = {
  getReaderPage: () => null,
  getReaderAyahs: () => [],
  getReaderMaskMode: () => false,
  getReaderSelectedKey: () => null,
  getReaderToolsOpen: () => false,
  getMushafDrawerOpen: () => false,
  setReaderReturnOrigin: () => {},
  loadBundledMushaf: async () => null,
  resolveAyahPage: (_ayahKey, fallbackPage) => fallbackPage,
  openPageReader: async () => {},
  renderReaderSheet: () => {},
  renderReaderMutBar: () => {},
  renderGlobalStats: () => {},
  syncMobileFloatingHud: () => {},
  syncReaderReturnBar: () => {},
  closeAyahEditor: () => {},
  closeMushafDrawer: () => {},
  closeReaderToolsSheet: () => {},
  getActiveTabName: () => 'mushaf',
  isDesktopDrawerMode: () => false,
  showToast: () => {},
  toastWithUndo: () => {},
  haptic: () => {}
};

export function initRadarModule(deps = {}) {
  radarDeps = { ...radarDeps, ...deps };
}

export function updatePreviewMutItem(index, field, value) {
  if (previewMutItems[index]) previewMutItems[index][field] = value;
}

export function formatMutAyahLabel(page, ayahKey) {
  if (ayahKey && /^\d+:\d+$/.test(ayahKey)) {
    const [s, a] = ayahKey.split(':').map(Number);
    return `سورة ${getSurahName(s)} · آية ${a} (ص ${page})`;
  }
  return pageLabel(page);
}

export function upsertAyahMutashabihPair(list, ayah1, ayah2, note = '') {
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


// ========================
// 11. MUTASHABIHAT & OFFLINE RADAR («رادار المتشابهات»)
// ========================
export const RADAR_TYPE_LABELS = {
  diff: 'اختلاف لفظي',
  opening: 'تشابه بداية',
  exact: 'تطابق تام'
};

export function getRadarCore() {
  return (typeof globalThis !== 'undefined' && globalThis.MutashabihatCore)
    ? globalThis.MutashabihatCore
    : (typeof window !== 'undefined' ? window.MutashabihatCore : null);
}

export function hasAnyMemorizedPages(pagesMap = state?.pages) {
  return Object.values(pagesMap || {}).some(v => v && v.status && v.status !== 'none');
}

export function resolveEffectiveRadarScope(settings = state?.settings, pagesMap = state?.pages) {
  const pref = settings?.radarScope || 'memorized';
  if (pref === 'all') return 'all';
  return hasAnyMemorizedPages(pagesMap) ? 'memorized' : 'all';
}


const _decodedRadarCache = new WeakMap();

export function getDecodedRadarMap(radarData = radarGraphData) {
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

export function hasAyahRadarLinks(ayahKey, radarData = radarGraphData, pagesMap = state?.pages, scope = 'all') {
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

export function getAyahRadarLinks(ayahKey, radarData = radarGraphData, pagesMap = state?.pages, scope = 'all', byKeyMap = null) {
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

export function getNextAyahContinuation(ayahKey, byKeyMap = null, maxWords = 5) {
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

export function renderGraphemeSpansHtml(spans, diffClass) {
  return (spans || []).map(s => {
    const esc = escapeHtml(s.text);
    return s.diff ? `<span class="${diffClass}">${esc}</span>` : esc;
  }).join('');
}

export function renderRadarDiffPairHtml(rawTextA, rawTextB, spanA = null, spanB = null, surahA = 0, ayahA = 0, surahB = 0, ayahB = 0) {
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

export function buildRadarQuizEntries(radarData = radarGraphData, pagesMap = state?.pages, scopeSet = null, limit = 30, byKeyMap = null) {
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

export async function loadMutashabihatRadar() {
  if (radarGraphData) {
    await radarDeps.loadBundledMushaf().catch(() => {});
    return radarGraphData;
  }
  if (radarLoadPromise) return radarLoadPromise;
  if (typeof fetch !== 'function') return null;
  radarLoadPromise = (async () => {
    try {
      await radarDeps.loadBundledMushaf().catch(() => {});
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

export function syncRadarUI() {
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

export async function toggleRadarLayer() {
  if (radarDeps.getReaderMaskMode()) {
    radarDeps.showToast('أوقف إخفاء الآيات أولاً لعرض رادار المتشابهات');
    return;
  }
  radarDeps.haptic(8);
  state.settings.radarLayerEnabled = !state.settings.radarLayerEnabled;
  saveState();
  syncRadarUI();
  radarDeps.syncMobileFloatingHud();
  if (state.settings.radarLayerEnabled) {
    await loadMutashabihatRadar();
    if (!radarGraphData) {
      state.settings.radarLayerEnabled = false;
      saveState();
      syncRadarUI();
      radarDeps.showToast('تعذر تحميل بيانات رادار المتشابهات');
      return;
    }
    const effScope = resolveEffectiveRadarScope(state.settings, state.pages);
    const countOnPage = radarDeps.getReaderAyahs().filter(a => getAyahRadarLinks(a.key, radarGraphData, state.pages, effScope).length > 0).length;
    radarDeps.renderReaderSheet();
    radarDeps.showToast(countOnPage > 0 ? `رادار المتشابهات مفعّل (${countOnPage} آيات في هذه الصفحة)` : 'رادار المتشابهات مفعّل (لا متشابهات في هذه الصفحة ضمن النطاق)');
  } else {
    radarDeps.renderReaderSheet();
  }
}

export function setRadarScope(scope) {
  const next = scope === 'all' ? 'all' : 'memorized';
  if (next === 'memorized' && !hasAnyMemorizedPages(state.pages)) {
    radarDeps.showToast('حدّد محفوظك أولاً للتصفية ضمن محفوظك — يتم العرض للمصحف كاملاً');
    state.settings.radarScope = 'all';
  } else {
    state.settings.radarScope = next;
  }
  saveState();
  radarDeps.haptic(6);
  syncRadarUI();
  if (state.settings.radarLayerEnabled && radarDeps.getReaderPage()) radarDeps.renderReaderSheet();
  if (radarModalState.open && radarModalState.ayahKey) {
    openRadarDiffModal(radarModalState.ayahKey);
  }
  if (radarDeps.getActiveTabName() === 'mutashabihat' && document.getElementById('mSubRadar')?.classList.contains('active')) {
    renderRadarTab(true);
  }
}

export function cycleRadarScope() {
  const cur = resolveEffectiveRadarScope(state.settings, state.pages);
  setRadarScope(cur === 'memorized' ? 'all' : 'memorized');
}

function clearAyahEditorRadarBtn(existingBtn, slot) {
  if (existingBtn) {
    existingBtn.hidden = true;
    delete existingBtn.dataset.ayahKey;
    const lbl = existingBtn.querySelector('.ae-radar-lbl');
    if (lbl) lbl.textContent = '';
  } else if (slot) {
    slot.innerHTML = '';
  }
}

function applyAyahEditorRadarSlot(ayahKey) {
  const slot = document.getElementById('ayahEditorRadarSlot');
  if (!slot) return;
  const existingBtn = document.getElementById('ayahEditorRadarBtn');
  if (!radarGraphData || !ayahKey) {
    clearAyahEditorRadarBtn(existingBtn, slot);
    return;
  }
  const allLinks = getAyahRadarLinks(ayahKey, radarGraphData, state.pages, 'all');
  if (!allLinks.length) {
    clearAyahEditorRadarBtn(existingBtn, slot);
    return;
  }
  const memCount = allLinks.filter(x => x.isMemorized).length;
  const countLabel = memCount > 0 ? `${allLinks.length} · ${memCount} من محفوظك` : `${allLinks.length}`;
  if (existingBtn) {
    existingBtn.dataset.ayahKey = ayahKey;
    const lbl = existingBtn.querySelector('.ae-radar-lbl');
    if (lbl) lbl.textContent = `⚡ متشابهات هذه الآية (${countLabel}) — مقارنة الفوارق`;
    existingBtn.hidden = false;
  } else {
    slot.innerHTML = `
      <button type="button" class="ayah-radar-entry-btn" id="ayahEditorRadarBtn" onclick="closeAyahEditor(); openRadarDiffModal('${escapeAttr(ayahKey)}')">
        <span class="ae-radar-lbl">⚡ متشابهات هذه الآية (${countLabel}) — مقارنة الفوارق</span>
        <span aria-hidden="true">←</span>
      </button>
    `;
  }
}

export function populateAyahEditorRadarSlot(ayahKey) {
  const slot = document.getElementById('ayahEditorRadarSlot');
  if (!slot) return;
  // Synchronous fast-path when Radar graph is already in memory (zero mid-slide height jump!)
  if (radarGraphData) {
    if (radarDeps.getReaderSelectedKey() === ayahKey) applyAyahEditorRadarSlot(ayahKey);
    return;
  }
  const existingBtn = document.getElementById('ayahEditorRadarBtn');
  clearAyahEditorRadarBtn(existingBtn, slot);
  loadMutashabihatRadar().then(() => {
    if (radarDeps.getReaderSelectedKey() !== ayahKey) return;
    applyAyahEditorRadarSlot(ayahKey);
  }).catch(() => {});
}

export async function openRadarDiffModal(ayahKey, preferredTargetKey = '') {
  const modal = document.getElementById('radarDiffModal');
  const body = document.getElementById('radarDiffBody');
  if (!modal || !body || !ayahKey) return;
  if (radarDeps.getReaderSelectedKey()) radarDeps.closeAyahEditor();
  if (!radarDeps.isDesktopDrawerMode() && radarDeps.getMushafDrawerOpen()) radarDeps.closeMushafDrawer();
  if (radarDeps.getReaderToolsOpen()) radarDeps.closeReaderToolsSheet();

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

export function selectRadarModalTwin(idx) {
  if (!radarModalState.open || !radarModalState.links.length) return;
  radarModalState.twinIdx = Math.max(0, Math.min(radarModalState.links.length - 1, Number(idx) || 0));
  radarDeps.haptic(6);
  renderRadarDiffModal();
}

export function closeRadarDiffModal() {
  radarModalState.open = false;
  document.getElementById('radarDiffModal')?.classList.remove('open');
}

export function isRadarPairSaved(keyA, keyB) {
  return state.mutashabihat.some(m =>
    (m.ayah1Key === keyA && m.ayah2Key === keyB) ||
    (m.ayah1Key === keyB && m.ayah2Key === keyA)
  );
}

export function saveRadarPairToMyMut(keyA, keyB, typeLabel = '') {
  const { byKey } = getOfflineAyahSearchIndex();
  const a1 = byKey.get(keyA);
  const a2 = byKey.get(keyB);
  if (!a1 || !a2) return;
  const note = typeLabel ? `${typeLabel}: ${a1.surahName} (${a1.ayah}) ⇄ ${a2.surahName} (${a2.ayah})` : '';
  const res = upsertAyahMutashabihPair(state.mutashabihat, a1, a2, note);
  if (res.added || res.updated) {
    saveState();
    radarDeps.renderReaderMutBar();
    renderRadarDiffModal();
    radarDeps.showToast(res.added ? 'تم حفظ المتشابه في متشابهاتي ✓' : 'هذا المتشابه محفوظ مسبقاً ✓');
  }
}

export function jumpFromRadarDiff(targetPage, targetAyahKey, fromPage, fromAyahKey) {
  closeRadarDiffModal();
  const resolvedTarget = targetAyahKey
    ? radarDeps.resolveAyahPage(targetAyahKey, Number(targetPage))
    : Number(targetPage);
  const resolvedFrom = fromAyahKey
    ? radarDeps.resolveAyahPage(fromAyahKey, Number(fromPage))
    : Number(fromPage);
  const originSurah = resolvedFrom ? (getSurahsForPage(resolvedFrom)[0]?.name || '') : '';
  radarDeps.openPageReader(resolvedTarget, targetAyahKey || null, 0);
  if (isPageNumber(resolvedFrom) && resolvedFrom !== resolvedTarget) {
    radarDeps.setReaderReturnOrigin({
      type: 'page',
      page: Number(resolvedFrom),
      ayahKey: fromAyahKey || '',
      label: originSurah ? `العودة إلى ${originSurah} · ص ${resolvedFrom}` : `العودة إلى ص ${resolvedFrom}`
    });
    radarDeps.syncReaderReturnBar();
  }
}

export function renderRadarDiffModal() {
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
          <span class="radar-legend-item">الواضح: المتطابق · الباهت: بقية الآية</span>
        </div>`}
    <div class="radar-compare-stack">
      <div class="radar-verse-card">
        <div class="radar-verse-card-head">
          <span class="radar-card-role">الموضع الحالي</span>
          <span class="radar-card-ref">سورة ${escapeHtml(recA.surahName)} · آية ${recA.ayah} (ص ${recA.page})</span>
        </div>
        <div class="radar-verse-text">${adaptUthmanicHafsGlyphsHtml(diffRendered.htmlA)} <span class="ayah-end">﴿${toArabicIndic(recA.ayah)}﴾</span></div>
        ${nextA ? `<div class="radar-next-ayah-cue">الآية التالية: <span class="radar-next-text">${formatUthmaniHtml(nextA)}</span></div>` : ''}
      </div>

      <div class="radar-verse-card">
        <div class="radar-verse-card-head">
          <span class="radar-card-role">الموضع المتشابه${activeLink.isMemorized ? ' · من محفوظك' : ''}</span>
          <span class="radar-card-ref">سورة ${escapeHtml(recB.surahName)} · آية ${recB.ayah} (ص ${recB.page})</span>
        </div>
        <div class="radar-verse-text">${adaptUthmanicHafsGlyphsHtml(diffRendered.htmlB)} <span class="ayah-end">﴿${toArabicIndic(recB.ayah)}﴾</span></div>
        ${nextB ? `<div class="radar-next-ayah-cue">الآية التالية: <span class="radar-next-text">${formatUthmaniHtml(nextB)}</span></div>` : ''}
        <div class="radar-card-actions">
          <button type="button" class="btn btn-primary btn-sm" onclick="jumpFromRadarDiff(${recB.page}, '${escapeAttr(recB.key)}', ${recA.page}, '${escapeAttr(recA.key)}')">فتح في المصحف (ص ${recB.page})</button>
          <button type="button" class="btn ${saved ? 'btn-soft' : 'btn-outline'} btn-sm" id="radarSavePairBtn" onclick="saveRadarPairToMyMut('${escapeAttr(recA.key)}', '${escapeAttr(recB.key)}', '${escapeAttr(typeName)}')">${saved ? '✓ محفوظ في متشابهاتي' : 'حفظ في متشابهاتي'}</button>
        </div>
      </div>
    </div>
  `;
}

// Tab 4: Paginated «رادار المتشابهات» Sub-View
export function setRadarTabType(type) {
  radarTabState.type = type || 'all';
  radarTabState.limit = 25;
  document.querySelectorAll('#radarTabTypePills .pill').forEach(p => {
    p.classList.toggle('active', p.dataset.rt === radarTabState.type);
  });
  renderRadarTab(false);
}

export function onRadarTabSearchInput() {
  radarTabState.query = document.getElementById('radarTabSearch')?.value || '';
  clearTimeout(_radarTabSearchTimer);
  _radarTabSearchTimer = setTimeout(() => {
    radarTabState.limit = 25;
    renderRadarTab(false);
  }, 120);
}

export function loadMoreRadarTab() {
  radarTabState.limit += 25;
  renderRadarTab(false);
}

let _radarFilterMemo = { key: '', items: [] };
const _radarDiffPreviewCache = new Map();
const RADAR_DIFF_PREVIEW_CACHE_MAX = 250;

export function getMemoizedRadarItems(radarData, pagesMap, effScope, wantType, qNorm, versionTag) {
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

export function getCachedRadarPreviewHtml(recA, recB, ln) {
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

export async function renderRadarTab(resetLimit = false) {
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
    const scopeTxt = effScope === 'memorized' ? 'ضمن محفوظك' : 'ضمن المصحف كاملاً';
    countEl.textContent = `${items.length.toLocaleString('en-US')} متشابه ${scopeTxt}`;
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
  const scaleIconSvg = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/></svg>`;
  listEl.innerHTML = visible.map(({ recA, recB, ln }) => {
    const tLabel = RADAR_TYPE_LABELS[ln.type] || 'اختلاف لفظي';
    const previewHtml = getCachedRadarPreviewHtml(recA, recB, ln);
    return `
      <div class="radar-list-card">
        <div class="radar-list-head">
          <div class="radar-list-refs">${escapeHtml(recA.surahName)} (${recA.ayah}) <span class="mut-pair-arrow" aria-hidden="true">⇌</span> ${escapeHtml(recB.surahName)} (${recB.ayah})</div>
          <span class="radar-type-badge is-${ln.type}">${tLabel}</span>
        </div>
        <div class="radar-list-preview">${adaptUthmanicHafsGlyphsHtml(previewHtml)}</div>
        <div class="radar-list-foot">
          <span class="radar-list-pages">ص ${recA.page} ⇌ ص ${recB.page}</span>
          <button type="button" class="radar-compare-btn" onclick="openRadarDiffModal('${escapeAttr(recA.key)}', '${escapeAttr(recB.key)}')">${scaleIconSvg}<span>مقارنة الفوارق</span></button>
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

export function setMutSub(sub) {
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

export function addMutashabihRecord(p1, p2, note) {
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

export function addManualMutashabih() {
  const p1 = parseInt(document.getElementById('mutP1').value, 10);
  const p2 = parseInt(document.getElementById('mutP2').value, 10);
  const note = document.getElementById('mutNote').value.trim();
  if (!p1 || !p2 || p1 < 1 || p1 > 604 || p2 < 1 || p2 > 604 || p1 === p2) {
    return radarDeps.showToast('أدخل رقمي صفحتين صحيحين ومختلفين (1–604)');
  }
  addMutashabihRecord(p1, p2, note);
  document.getElementById('mutP1').value = '';
  document.getElementById('mutP2').value = '';
  document.getElementById('mutNote').value = '';
  renderMyMutashabihat();
  radarDeps.showToast('تم حفظ الربط التبادلي للمتشابه');
}

export function renderMyMutashabihat() {
  renderedMutSubVersion.my = appStateVersion;
  dirtyTabs.mutashabihat = false;
  const sFilter = document.getElementById('mutSurahFilter').value;
  const q = normalizeAr(document.getElementById('mutSearch').value);
  const container = document.getElementById('myMutList');

  const items = state.mutashabihat.filter(m => {
    if (sFilter !== 'all') {
      const s = getSurahsTable().find(x => x.id === Number(sFilter));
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
    <div class="list-item mut-elevated-card">
      <div class="list-item-head">
        <div class="mut-my-refs">
          <button type="button" class="mut-page-link" onclick="openPageReader(${m.p1}${m.ayah1Key ? `, '${escapeAttr(m.ayah1Key)}'` : ''})">${escapeHtml(formatMutAyahLabel(m.p1, m.ayah1Key))}</button>
          <span class="mut-pair-arrow" aria-hidden="true">⇌</span>
          <button type="button" class="mut-page-link" onclick="openPageReader(${m.p2}${m.ayah2Key ? `, '${escapeAttr(m.ayah2Key)}'` : ''})">${escapeHtml(formatMutAyahLabel(m.p2, m.ayah2Key))}</button>
        </div>
        <button type="button" class="btn btn-danger btn-sm" onclick="deleteMut('${m.id}')">حذف</button>
      </div>
      <div class="mut-my-note">${escapeHtml(m.note || 'بدون وصف')}</div>
      <div class="actions-row">
        <button type="button" class="radar-compare-btn" onclick="reviewMutPair(${m.p1}, ${m.p2})">تمت مراجعتهما معاً اليوم</button>
        <button type="button" class="btn btn-outline btn-sm" onclick="openPageReader(${m.p1}${m.ayah1Key ? `, '${escapeAttr(m.ayah1Key)}'` : ''})">قراءة ${m.ayah1Key ? 'الآية الأولى' : `ص ${m.p1}`}</button>
        <button type="button" class="btn btn-outline btn-sm" onclick="openPageReader(${m.p2}${m.ayah2Key ? `, '${escapeAttr(m.ayah2Key)}'` : ''})">قراءة ${m.ayah2Key ? 'الآية الثانية' : `ص ${m.p2}`}</button>
      </div>
    </div>
  `).join('');
}

export function reviewMutPair(p1, p2) {
  const memorized = [p1, p2].filter(p => getPage(p).status !== 'none');
  if (!memorized.length) return radarDeps.showToast('الصفحتان غير محفوظتين بعد');
  memorized.forEach(p => setPageData(p, { lastReviewed: todayStr() }, true));
  radarDeps.renderGlobalStats();
  radarDeps.showToast(`سُجّلت مراجعة ص ${memorized.join(' و ص ')} اليوم`);
}

export function deleteMut(id) {
  const before = JSON.stringify(state);
  state.mutashabihat = state.mutashabihat.filter(m => m.id !== id);
  saveState();
  renderMyMutashabihat();
  radarDeps.toastWithUndo('تم حذف المتشابه', before);
}

export function renderMutLibrary() {
  renderedMutSubVersion.lib = appStateVersion;
  dirtyTabs.mutashabihat = false;
  const cats = [...new Set(getMutLibrary().map(x => x.cat))];
  const container = document.getElementById('mutLibList');
  container.innerHTML = cats.map(cat => {
    const list = getMutLibrary().filter(x => x.cat === cat);
    return `
      <div class="card mut-lib-card">
        <div class="card-title mut-lib-head">
          <span>${cat} <span class="mut-lib-count">(${list.length})</span></span>
          <button type="button" class="radar-compare-btn mut-lib-all-btn" onclick="addLibraryCategory('${escapeAttr(cat)}')">+ إضافة التصنيف</button>
        </div>
        ${list.map(item => {
          const added = state.mutashabihat.some(m => m.p1 === Math.min(item.p1,item.p2) && m.p2 === Math.max(item.p1,item.p2));
          return `
            <div class="mut-lib-row">
              <div class="mut-lib-row-info">
                <div class="mut-lib-row-refs">${pageLabel(item.p1)} <span class="mut-pair-arrow" aria-hidden="true">⇌</span> ${pageLabel(item.p2)}</div>
                <div class="mut-lib-row-note">${item.note}</div>
              </div>
              <button type="button" class="btn ${added ? 'btn-outline' : 'btn-primary'} btn-sm mut-lib-add-btn" onclick="addLibraryItem(${item.p1},${item.p2},'${escapeAttr(item.note)}')">${added ? 'مضاف ✓' : '+ إضافة'}</button>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }).join('');
}

export function addLibraryItem(p1, p2, note) {
  const ok = addMutashabihRecord(p1, p2, note);
  renderMutLibrary();
  radarDeps.showToast(ok ? 'تمت الإضافة لدليلك الشخصي' : 'هذا المتشابه موجود مسبقاً');
}

export function addLibraryCategory(cat) {
  let count = 0;
  getMutLibrary().filter(x => x.cat === cat).forEach(x => {
    if (addMutashabihRecord(x.p1, x.p2, x.note)) count++;
  });
  renderMutLibrary();
  radarDeps.showToast(count ? `تمت إضافة ${count} متشابهات من «${cat}»` : 'جميع متشابهات هذا التصنيف مضافة مسبقاً');
}

export function runSmartExtract() {
  const text = document.getElementById('smartTextInput').value.trim();
  const statusEl = document.getElementById('extractStatus');

  if (!text) return radarDeps.showToast('الصق نص المتشابهات أولاً للاستخراج المحلي');
  const items = localParseMutashabihat(text);
  if (!items.length) {
    statusEl.textContent = 'لم يتم العثور على أزواج صفحات واضحة في النص. اكتب رقمي صفحتين أو اسمي سورتين في كل سطر.';
    return;
  }
  showPreviewTable(items);
  statusEl.textContent = `تم استخراج ${items.length} متشابه محلياً.`;
}

export function localParseMutashabihat(text) {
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
    for (const s of getSurahsTable()) {
      if (s.name.length >= 3 && normAr.includes(normalizeAr(s.name))) foundSurahs.push(s);
    }
    if (foundSurahs.length >= 2) {
      out.push({ p1: foundSurahs[0].start, p2: foundSurahs[1].start, note: line });
    }
  }
  return out;
}

export function showPreviewTable(items) {
  previewMutItems = items.map(x => ({ checked: true, p1: Number(x.p1), p2: Number(x.p2), note: String(x.note || '') }));
  const tbody = document.getElementById('previewTbody');
  tbody.innerHTML = previewMutItems.map((it, i) => `
    <tr>
      <td><input type="checkbox" checked onchange="updatePreviewMutItem(${i}, 'checked', this.checked)" /></td>
      <td><input type="number" class="input" style="width:72px;padding:5px;" min="1" max="604" value="${it.p1}" onchange="updatePreviewMutItem(${i}, 'p1', Number(this.value))" /></td>
      <td><input type="number" class="input" style="width:72px;padding:5px;" min="1" max="604" value="${it.p2}" onchange="updatePreviewMutItem(${i}, 'p2', Number(this.value))" /></td>
      <td><input type="text" class="input" style="width:100%;min-width:160px;padding:5px;" value="${escapeAttr(it.note)}" onchange="updatePreviewMutItem(${i}, 'note', this.value)" /></td>
    </tr>
  `).join('');
  document.getElementById('previewCard').style.display = 'block';
}

export function toggleAllPreview(val) {
  previewMutItems.forEach(x => x.checked = val);
  document.querySelectorAll('#previewTbody input[type="checkbox"]').forEach(cb => cb.checked = val);
}

export function commitPreviewMutashabihat() {
  let added = 0;
  previewMutItems.filter(x => x.checked).forEach(x => {
    if (addMutashabihRecord(x.p1, x.p2, x.note)) added++;
  });
  document.getElementById('previewCard').style.display = 'none';
  setMutSub('my');
  radarDeps.showToast(`تم حفظ ${added} متشابه في دليلك الشخصي`);
}

