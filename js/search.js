// ========================
// OFFLINE FULL-TEXT AYAH & INDEX SEARCH (6,236 AYAHS)
// Imports only ./state.js (zero circular dependencies).
// ========================

import {
  state,
  stripLeadingBasmala,
  getSurahName,
  getSurahsForPage,
  escapeHtml,
  escapeAttr,
  adaptUthmanicHafsGlyphsHtml,
  isPageMemorizedIn
} from './state.js';

let searchDeps = {
  getBundledMushafPages: () => null,
  loadBundledMushaf: async () => null,
  getMushafMode: () => 'surahs',
  isDesktopDrawerMode: () => false,
  isMushafDrawerOpen: () => false,
  closeMushafDrawer: () => {},
  renderMushaf: () => {},
  openPageReader: async () => {}
};

export function initSearchModule(deps = {}) {
  searchDeps = { ...searchDeps, ...deps };
}

function getCore() {
  return (typeof globalThis !== 'undefined' && globalThis.MutashabihatCore)
    ? globalThis.MutashabihatCore
    : (typeof window !== 'undefined' ? window.MutashabihatCore : null);
}

export function normalizeQuranSearch(str, keepDaggerAsAlif = true) {
  const core = getCore();
  if (core && typeof core.normalizeSearchText === 'function') {
    return core.normalizeSearchText(str, keepDaggerAsAlif);
  }
  let s = String(str || '');
  if (keepDaggerAsAlif) s = s.replace(/\u0670/g, 'ا');
  return s
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ئ(?=ي)/g, '')
    .replace(/ئ/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ء/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export let offlineAyahSearchIndex = null;
export let offlineAyahByKeyMap = null;
export let _offlineAyahPageMap = null;
export let _offlineAyahRawMap = null;

export function resetOfflineSearchCaches() {
  offlineAyahSearchIndex = null;
  offlineAyahByKeyMap = null;
  _offlineAyahPageMap = null;
  _offlineAyahRawMap = null;
}

export function getOfflineAyahQuickMaps() {
  const pagesData = searchDeps.getBundledMushafPages();
  if (!_offlineAyahPageMap && pagesData) {
    const pageMap = new Map();
    const rawMap = new Map();
    for (let p = 1; p <= 604; p++) {
      const tuples = pagesData[String(p)];
      if (!Array.isArray(tuples)) continue;
      for (let i = 0; i < tuples.length; i++) {
        const [sNum, aNum, txt] = tuples[i];
        const key = `${sNum}:${aNum}`;
        pageMap.set(key, p);
        rawMap.set(key, { key, surah: sNum, surahName: getSurahName(sNum), ayah: aNum, page: p, text: txt });
      }
    }
    _offlineAyahPageMap = pageMap;
    _offlineAyahRawMap = rawMap;
  }
  return { pageMap: _offlineAyahPageMap || new Map(), rawMap: _offlineAyahRawMap || new Map() };
}

export function buildOfflineAyahSearchIndex(pagesMap) {
  const index = [];
  const byKey = new Map();
  if (!pagesMap || typeof pagesMap !== 'object') return { index, byKey };
  for (let p = 1; p <= 604; p++) {
    const tuples = pagesMap[String(p)];
    if (!Array.isArray(tuples)) continue;
    for (let i = 0; i < tuples.length; i++) {
      const t = tuples[i];
      const surah = Number(t[0]);
      const ayah = Number(t[1]);
      const text = stripLeadingBasmala(String(t[2] || '').trim(), surah, ayah);
      const surahName = getSurahName(surah);
      const key = `${surah}:${ayah}`;
      const rec = {
        key,
        surah,
        ayah,
        page: p,
        surahName,
        text,
        normText: normalizeQuranSearch(text, true),
        normAlt: normalizeQuranSearch(text, false),
        normSurah: normalizeQuranSearch(surahName, true)
      };
      index.push(rec);
      byKey.set(key, rec);
    }
  }
  return { index, byKey };
}

export function getOfflineAyahSearchIndex(pagesMap = null) {
  if (pagesMap) return buildOfflineAyahSearchIndex(pagesMap);
  const bundled = searchDeps.getBundledMushafPages();
  if (!offlineAyahSearchIndex && bundled) {
    const built = buildOfflineAyahSearchIndex(bundled);
    offlineAyahSearchIndex = built.index;
    offlineAyahByKeyMap = built.byKey;
  }
  return { index: offlineAyahSearchIndex || [], byKey: offlineAyahByKeyMap || new Map() };
}

export function searchOfflineAyahs(query, excludeKey = '', limit = 6, pagesMap = null) {
  const raw = String(query || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
  const normQ = normalizeQuranSearch(raw, true);
  if (normQ.length < 2) return [];
  const { index } = getOfflineAyahSearchIndex(pagesMap);
  if (!index.length) return [];
  const tokens = normQ.split(' ').filter(Boolean);
  const exactMatches = [];
  const tokenMatches = [];
  for (let i = 0; i < index.length; i++) {
    const rec = index[i];
    if (rec.key === excludeKey) continue;
    if (rec.normText.includes(normQ) || rec.normAlt.includes(normQ)) {
      exactMatches.push(rec);
      if (exactMatches.length >= limit) break;
    } else if (tokens.length > 1 && tokens.every(tok => rec.normText.includes(tok) || rec.normAlt.includes(tok) || rec.normSurah.includes(tok))) {
      if (tokenMatches.length < limit) tokenMatches.push(rec);
    } else if (tokens.length === 1 && rec.normSurah.includes(normQ)) {
      if (tokenMatches.length < limit) tokenMatches.push(rec);
    }
  }
  return exactMatches.concat(tokenMatches).slice(0, limit);
}

export function findOfflineAyahByKey(key, pagesMap = null) {
  if (!key) return null;
  const { byKey } = getOfflineAyahSearchIndex(pagesMap);
  return byKey.get(String(key)) || null;
}

let _searchTimer;
export const drawerAyahSearchState = { scope: 'all', limit: 25, lastQuery: '' };

export function clearDrawerSearch() {
  const inp = document.getElementById('searchInput');
  if (inp) {
    inp.value = '';
    inp.focus({ preventScroll: true });
  }
  drawerAyahSearchState.limit = 25;
  drawerAyahSearchState.lastQuery = '';
  searchDeps.renderMushaf();
}

export function onSearchInput() {
  const raw = document.getElementById('searchInput')?.value || '';
  const clr = document.getElementById('searchClearBtn');
  if (clr) clr.style.display = raw.length > 0 ? 'inline-flex' : 'none';
  drawerAyahSearchState.limit = 25;
  clearTimeout(_searchTimer);
  _searchTimer = setTimeout(() => searchDeps.renderMushaf(), 120);
}

export function parseSurahAyahRef(rawQ) {
  const digits = String(rawQ || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
  const m = /^(\d{1,3})\s*[:：/]\s*(\d{1,3})$/.exec(digits);
  if (!m) return null;
  const surah = parseInt(m[1], 10);
  const ayah = parseInt(m[2], 10);
  if (surah < 1 || surah > 114 || ayah < 1) return null;
  return { surah, ayah, key: `${surah}:${ayah}` };
}

export function updateQuickJumpBar(rawQ) {
  const bar = document.getElementById('quickJumpBar');
  if (!bar) return;
  const digits = String(rawQ || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();

  // 1. Surah:Ayah reference jump (e.g., 2:255 or 16:31)
  const ref = parseSurahAyahRef(digits);
  if (ref) {
    const rec = findOfflineAyahByKey(ref.key);
    if (rec) {
      bar.innerHTML = `<span>انتقال مباشر: <b>سورة ${escapeHtml(rec.surahName)} · آية ${rec.ayah}</b> (ص ${rec.page})</span><button type="button" class="btn btn-primary btn-sm" onclick="jumpToSearchAyah(${rec.page}, '${escapeAttr(rec.key)}')">فتح</button>`;
      bar.classList.add('show');
      return;
    }
    if (!searchDeps.getBundledMushafPages() && typeof fetch === 'function') {
      searchDeps.loadBundledMushaf().then(() => {
        if ((document.getElementById('searchInput')?.value || '').trim() === rawQ.trim()) {
          updateQuickJumpBar(rawQ);
        }
      }).catch(() => {});
    }
    bar.classList.remove('show');
    bar.innerHTML = '';
    return;
  }

  // 2. Pure page number jump (1–604)
  const isPureNum = /^[0-9]+$/.test(digits);
  const p = isPureNum ? parseInt(digits, 10) : 0;
  if (p >= 1 && p <= 604) {
    const names = getSurahsForPage(p).map(s => s.name).join(' / ');
    bar.innerHTML = `<span>الانتقال إلى صفحة <b>${p}</b> (${escapeHtml(names)})</span><button type="button" class="btn btn-primary btn-sm" onclick="selectDrawerUnit(${p})">فتح</button>`;
    bar.classList.add('show');
  } else {
    bar.classList.remove('show');
    bar.innerHTML = '';
  }
}

export function setDrawerAyahSearchScope(scope) {
  drawerAyahSearchState.scope = scope === 'memorized' ? 'memorized' : 'all';
  drawerAyahSearchState.limit = 25;
  renderDrawerAyahSearch(document.getElementById('searchInput')?.value || '');
}

export function loadMoreDrawerAyahSearch() {
  drawerAyahSearchState.limit += 25;
  renderDrawerAyahSearch(document.getElementById('searchInput')?.value || '');
}

export function highlightMatchedAyahWords(rawText, queryTokens, surah = 0, ayah = 0) {
  const core = getCore();
  const rawWords = core
    ? core.tokenizeAyah(rawText, surah, ayah).rawWords
    : String(rawText || '').trim().split(/\s+/);
  const qToks = (queryTokens || []).filter(Boolean);
  if (!qToks.length) return escapeHtml(rawWords.join(' '));
  return rawWords.map(w => {
    const n1 = normalizeQuranSearch(w, true);
    const n2 = normalizeQuranSearch(w, false);
    const hit = qToks.some(qt => (n1 && n1.includes(qt)) || (n2 && n2.includes(qt)));
    return hit ? `<mark class="qs-match">${escapeHtml(w)}</mark>` : escapeHtml(w);
  }).join(' ');
}

export function searchAllOfflineAyahs(query, opts = {}) {
  const raw = String(query || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
  const normQ = normalizeQuranSearch(raw, true);
  const normQAlt = normalizeQuranSearch(raw, false);
  if (normQ.length < 2 && normQAlt.length < 2) return { matches: [], tokens: [] };

  const { index } = getOfflineAyahSearchIndex(opts.pagesMap || null);
  if (!index.length) return { matches: [], tokens: [] };

  const scope = opts.scope === 'memorized' ? 'memorized' : 'all';
  const pagesStatus = opts.pagesStatus || state?.pages || {};
  const tokens = (normQ || normQAlt).split(' ').filter(Boolean);
  const tokensAlt = (normQAlt || normQ).split(' ').filter(Boolean);

  const exactMatches = [];
  const tokenMatches = [];
  for (let i = 0; i < index.length; i++) {
    const rec = index[i];
    if (scope === 'memorized' && !isPageMemorizedIn(pagesStatus, rec.page)) continue;
    const exactHit = (normQ.length >= 2 && (rec.normText.includes(normQ) || rec.normAlt.includes(normQ))) ||
      (normQAlt.length >= 2 && (rec.normText.includes(normQAlt) || rec.normAlt.includes(normQAlt)));
    if (exactHit) {
      exactMatches.push(rec);
    } else if (tokens.length > 1) {
      const allHit = tokens.every((tok, idx) => {
        const altTok = tokensAlt[idx] || tok;
        return rec.normText.includes(tok) || rec.normAlt.includes(tok) ||
          rec.normText.includes(altTok) || rec.normAlt.includes(altTok);
      });
      if (allHit) tokenMatches.push(rec);
    }
  }
  return { matches: exactMatches.concat(tokenMatches), tokens };
}

export async function renderDrawerAyahSearch(rawQ) {
  const host = document.getElementById('drawerAyahSearchResults');
  if (!host) return;
  const trimmed = String(rawQ || '').trim();
  const digits = trimmed.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  const isPureNum = /^[0-9]+$/.test(digits);
  const isRef = Boolean(parseSurahAyahRef(digits));
  const normQ = normalizeQuranSearch(trimmed, true);

  if (searchDeps.getMushafMode() === 'bookmarks' || isPureNum || isRef || normQ.length < 2) {
    host.style.display = 'none';
    host.innerHTML = '';
    return;
  }

  host.style.display = 'block';
  if (!searchDeps.getBundledMushafPages()) {
    host.innerHTML = `<div class="drawer-ayah-search-section"><div class="empty-state" style="padding:14px 8px;">جاري تجهيز فهرس الآيات أوفلاين...</div></div>`;
    await searchDeps.loadBundledMushaf().catch(() => {});
    if ((document.getElementById('searchInput')?.value || '').trim() !== trimmed) return;
  }

  const scope = drawerAyahSearchState.scope;
  const { matches, tokens } = searchAllOfflineAyahs(trimmed, { scope, pagesStatus: state.pages });
  const visible = matches.slice(0, drawerAyahSearchState.limit);
  const rem = matches.length - visible.length;

  const listHtml = visible.length
    ? visible.map(rec => `
        <button type="button" class="drawer-ayah-result" onclick="jumpToSearchAyah(${rec.page}, '${escapeAttr(rec.key)}')">
          <div class="drawer-ayah-res-head">
            <span class="drawer-ayah-res-ref">سورة ${escapeHtml(rec.surahName)} · آية ${rec.ayah}</span>
            <span class="drawer-ayah-res-page">ص ${rec.page}</span>
          </div>
          <div class="drawer-ayah-res-text">${adaptUthmanicHafsGlyphsHtml(highlightMatchedAyahWords(rec.text, tokens, rec.surah, rec.ayah))}</div>
        </button>
      `).join('')
    : `<div class="empty-state" style="padding:14px 8px;">${scope === 'memorized' ? 'لا توجد آيات مطابقة ضمن محفوظك — جرّب «المصحف كاملاً».' : 'لا توجد آيات مطابقة لهذا البحث.'}</div>`;

  host.innerHTML = `
    <div class="drawer-ayah-search-section">
      <div class="drawer-ayah-search-head">
        <span class="drawer-ayah-search-title">نتائج الآيات (${matches.length.toLocaleString('en-US')})</span>
        <div class="radar-scope-pills" role="group" aria-label="نطاق بحث الآيات">
          <button type="button" class="pill ${scope === 'all' ? 'active' : ''}" id="searchScopeAllBtn" onclick="setDrawerAyahSearchScope('all')">المصحف كاملاً</button>
          <button type="button" class="pill ${scope === 'memorized' ? 'active' : ''}" id="searchScopeMemBtn" onclick="setDrawerAyahSearchScope('memorized')">محفوظي فقط</button>
        </div>
      </div>
      <div class="drawer-ayah-search-list">${listHtml}</div>
      ${rem > 0 ? `<button type="button" class="btn btn-outline btn-sm" style="width:100%;margin-top:8px;" onclick="loadMoreDrawerAyahSearch()">عرض المزيد (${rem} متبقٍ)</button>` : ''}
    </div>
  `;
}

export async function jumpToSearchAyah(pageNum, ayahKey) {
  if (!searchDeps.isDesktopDrawerMode() && searchDeps.isMushafDrawerOpen()) searchDeps.closeMushafDrawer();
  await searchDeps.openPageReader(pageNum, null, 0);
  const applyPulse = () => {
    const escapedKey = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(ayahKey) : ayahKey;
    const els = document.querySelectorAll(`#mushafSheet .ayah-span[data-key="${escapedKey}"]`);
    if (!els.length) return;
    const body = document.getElementById('readerBody');
    if (searchDeps.isDesktopDrawerMode() || (body && body.scrollHeight > body.clientHeight + 2)) {
      els[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    els.forEach(el => {
      el.classList.remove('search-hit-pulse', 'ayah-search-pulse');
      void el.offsetWidth;
      el.classList.add('search-hit-pulse', 'ayah-search-pulse');
    });
    setTimeout(() => els.forEach(el => el.classList.remove('search-hit-pulse', 'ayah-search-pulse')), 2400);
  };
  requestAnimationFrame(() => requestAnimationFrame(applyPulse));
}
