// ========================
// TAJWEED RULE ENGINE, SANITIZER, FETCHER & EXPLAIN SHEET
// Imports only ./state.js (zero circular dependencies).
// ========================

import {
  state,
  TAJWEED_CACHE_KEY,
  TAJWEED_CACHE_MS,
  _touchCacheLRU,
  saveTajweedToCache,
  saveState,
  escapeHtml,
  escapeAttr,
  getTajweedRules,
  getTajweedSubtypes
} from './state.js';

export let readerTajweedMode = false;
export let readerTajweedMap = null;
export let readerTajweedLoading = false;
export let readerActiveTjRule = null;

export function setReaderTajweedMap(val) { readerTajweedMap = val; }
export function setReaderActiveTjRule(val) { readerActiveTjRule = val; }

let tjDeps = {
  getReaderPage: () => null,
  getReaderAyahs: () => [],
  getReaderMaskMode: () => false,
  isListenerActive: () => false,
  renderReaderSheet: () => {},
  syncReaderSheetBackdrop: () => {},
  closeAyahEditor: () => {},
  syncAudioBarUI: () => {},
  syncMobileFloatingHud: () => {},
  fitMushafToViewport: () => {},
  updateStorageUsageUI: () => {},
  prepareExplainSheet: () => {},
  buildReciterOptionsHtml: () => '',
  showToast: () => {},
  haptic: () => {}
};

export function initTajweedModule(deps = {}) {
  tjDeps = { ...tjDeps, ...deps };
}

// === TAJWEED NORMALIZATION, SANITIZER (DOMParser ALLOWLIST) & FETCHER ===
export function normalizeTajweedClass(rawCls) {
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
  return (mapped && Object.prototype.hasOwnProperty.call(getTajweedRules(), mapped)) ? mapped : '';
}

export function sanitizeTajweedNode(node) {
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
      const ruleName = getTajweedRules()[norm]?.name || '';
      return `<tajweed class="${norm}" data-tj="${norm}" role="button" tabindex="0" aria-label="${escapeAttr(ruleName)}">${inner}</tajweed>`;
    }
  }
  return inner;
}

/**
 * Repairs two Quranic Tajweed HTML glyph quirks for KFGQPC Uthmanic Script HAFS:
 * 1. Replaces U+0672 (Alef with Wavy Hamza Above, emitted by both Quran.com and AlQuran Cloud
 *    in words like ذَٲلِكَ) with U+0670 (Dagger Alif) so HarfBuzz never renders a dotted circle.
 * 2. Pulls a preceding Arabic base character (+ its pre-tag combining marks) inside any
 *    `<tajweed>` element that starts with a non-spacing combining mark (e.g. `ذ<tajweed>َٰ</tajweed>لِكَ`
 *    -> `<tajweed>ذَٰ</tajweed>لِكَ`), keeping base + combining marks in one HarfBuzz shaping run.
 */
export function repairTajweedCombiningMarksHtml(htmlStr) {
  let out = String(htmlStr || '').replace(/\u0672/g, '\u0670');
  const combiningBoundaryRe = /([\u0621-\u064A\u0671\u0640][\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7-\u06ED]*)(<tajweed\b[^>]*>)(?=[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7-\u06ED])/gi;
  out = out.replace(combiningBoundaryRe, '$2$1');
  return out;
}

export function sanitizeTajweedHtml(rawHtml) {
  try {
    const doc = new DOMParser().parseFromString(`<div>${String(rawHtml || '')}</div>`, 'text/html');
    const root = doc.body.firstElementChild;
    if (!root) return '';
    return repairTajweedCombiningMarksHtml(sanitizeTajweedNode(root).trim());
  } catch {
    return '';
  }
}

export function convertAlQuranCloudTajweed(rawStr) {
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

export function stripLeadingBasmalaFromTajweed(cleanHtml, surahNum, ayahNum) {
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

const _tajweedMemCache = new Map();

export function getCachedTajweedMapSync(pageNum) {
  const p = Number(pageNum);
  if (!Number.isInteger(p) || p < 1 || p > 604) return null;
  if (_tajweedMemCache.has(p)) return _tajweedMemCache.get(p);
  const cached = _touchCacheLRU(TAJWEED_CACHE_KEY, p);
  if (cached && Date.now() - cached.at < TAJWEED_CACHE_MS && cached.map) {
    _tajweedMemCache.set(p, cached.map);
    return cached.map;
  }
  return null;
}

export async function fetchTajweedPage(pageNum) {
  const p = Number(pageNum);
  const mem = getCachedTajweedMapSync(p);
  if (mem) return mem;
  // Primary: Quran.com API v4 (clean HTML tajweed tags)
  try {
    const res = await fetch(`https://api.quran.com/api/v4/verses/by_page/${p}?fields=text_uthmani_tajweed&per_page=50`);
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
          _tajweedMemCache.set(p, map);
          saveTajweedToCache(p, map);
          return map;
        }
      }
    }
  } catch {}

  // Fallback: AlQuran Cloud (quran-tajweed bracket codes)
  const res2 = await fetch(`https://api.alquran.cloud/v1/page/${p}/quran-tajweed`);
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
  _tajweedMemCache.set(p, map2);
  saveTajweedToCache(p, map2);
  return map2;
}



export const TAJWEED_FILTER_GROUPS = ['ghunnah', 'ikhafa', 'qalqalah', 'madd'];

export function parseTajweedFilters(filterVal) {
  const raw = String(filterVal ?? 'all').trim();
  if (!raw || raw === 'none') return new Set();
  const tokens = raw.split(/[\s,]+/).filter(Boolean);
  if (tokens.includes('all')) return new Set(['all']);
  const valid = tokens.filter(t => TAJWEED_FILTER_GROUPS.includes(t));
  return new Set(valid);
}

export function toggleTajweedFilterValue(currentVal, clickedGroup) {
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

export function syncTajweedUI() {
  const btn = document.getElementById('btnTajweedToggle');
  const toolsBtn = document.getElementById('toolsTajweedBtn');
  const bar = document.getElementById('tajweedBar');
  const note = document.getElementById('tajweedStatusNote');
  const sheet = document.getElementById('mushafSheet');
  const filterStr = state.settings.tajweedFilter || 'all';
  const activeSet = parseTajweedFilters(filterStr);

  if (btn) {
    btn.classList.toggle('btn-tajweed-on', readerTajweedMode);
    btn.setAttribute('aria-pressed', readerTajweedMode ? 'true' : 'false');
    btn.textContent = readerTajweedLoading ? 'تجويد...' : 'تجويد';
  }
  if (toolsBtn) {
    toolsBtn.classList.toggle('btn-tajweed-on', readerTajweedMode);
    toolsBtn.setAttribute('aria-pressed', readerTajweedMode ? 'true' : 'false');
    toolsBtn.textContent = readerTajweedLoading ? 'تجويد...' : 'تجويد';
  }
  if (bar) bar.style.display = (readerTajweedMode && !tjDeps.getReaderMaskMode()) ? 'block' : 'none';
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
  const filterValue = activeSet.size ? [...activeSet].join(' ') : 'none';
  const maskOn = Boolean(tjDeps.getReaderMaskMode());
  const allSheets = typeof document !== 'undefined' ? document.querySelectorAll('.mushaf-slot-sheet') : [];
  if (allSheets && allSheets.length) {
    allSheets.forEach((sh) => {
      const isCurr = sh.closest?.('.mushaf-slot')?.dataset?.slot === 'curr';
      const hasTj = isCurr ? Boolean(readerTajweedMap) : sh.dataset.hasTajweed === '1';
      sh.dataset.tajweedFilter = filterValue;
      sh.classList.toggle('tajweed-on', readerTajweedMode && !maskOn && hasTj);
      sh.classList.toggle('mask-active', maskOn);
    });
  } else if (sheet) {
    sheet.dataset.tajweedFilter = filterValue;
    sheet.classList.toggle('tajweed-on', readerTajweedMode && !maskOn && Boolean(readerTajweedMap));
    sheet.classList.toggle('mask-active', maskOn);
  }
}

export async function loadTajweedForCurrentPage(silent = false) {
  if (!tjDeps.getReaderPage()) return;
  const targetPage = tjDeps.getReaderPage();
  readerTajweedLoading = true;
  syncTajweedUI();
  try {
    const map = await fetchTajweedPage(targetPage);
    if (tjDeps.getReaderPage() !== targetPage) return;
    readerTajweedMap = map;
    readerTajweedLoading = false;
    syncTajweedUI();
    tjDeps.renderReaderSheet();
    tjDeps.onTajweedModeOrFilterChanged?.();
    if (targetPage < 604) fetchTajweedPage(targetPage + 1).catch(() => {});
    if (targetPage > 1) fetchTajweedPage(targetPage - 1).catch(() => {});
  } catch {
    if (tjDeps.getReaderPage() !== targetPage) return;
    readerTajweedLoading = false;
    readerTajweedMap = null;
    readerTajweedMode = false;
    syncTajweedUI();
    if (!silent) tjDeps.showToast('تعذر تحميل أحكام التجويد (تأكد من الاتصال بالإنترنت في المرة الأولى)');
  }
}

export function toggleTajweedMode() {
  if (tjDeps.getReaderMaskMode()) {
    tjDeps.showToast('أوقف وضع الاختبار أولاً لعرض ألوان التجويد');
    return;
  }
  tjDeps.haptic(8);
  readerTajweedMode = !readerTajweedMode;
  closeTajweedExplain();
  if (readerTajweedMode) {
    const cached = getCachedTajweedMapSync(tjDeps.getReaderPage());
    if (cached) readerTajweedMap = cached;
    if (readerTajweedMap) {
      syncTajweedUI();
      tjDeps.renderReaderSheet();
      tjDeps.onTajweedModeOrFilterChanged?.();
    } else {
      loadTajweedForCurrentPage(false);
    }
  } else {
    syncTajweedUI();
    tjDeps.renderReaderSheet();
    tjDeps.onTajweedModeOrFilterChanged?.();
  }
  tjDeps.syncMobileFloatingHud();
}

export function setTajweedFilter(group) {
  state.settings.tajweedFilter = toggleTajweedFilterValue(state.settings.tajweedFilter, group);
  saveState();
  tjDeps.haptic(8);
  // Pure CSS switch across all 3 carousel slots — zero DOM rebuild, updates signatures cleanly!
  syncTajweedUI();
  tjDeps.onTajweedModeOrFilterChanged?.(true);
  closeTajweedExplain();
}

export function doesRuleMatchFilter(ruleKey, filter) {
  const info = getTajweedRules()[ruleKey];
  if (!info) return false;
  const active = parseTajweedFilters(filter);
  if (active.has('all')) return true;
  return active.has(info.group);
}


export function closeTajweedExplain() {
  readerActiveTjRule = null;
  const box = document.getElementById('tajweedExplainContainer');
  if (box) {
    box.innerHTML = '';
    box.classList.remove('sheet-open');
  }
  tjDeps.syncReaderSheetBackdrop();
  tjDeps.syncAudioBarUI();
}

export function renderTajweedExplain(ayahObj, ruleKey, sampleText) {
  const info = getTajweedRules()[ruleKey];
  const box = document.getElementById('tajweedExplainContainer');
  if (!info || !box || !ayahObj) return;
  tjDeps.prepareExplainSheet();
  readerActiveTjRule = { key: ayahObj.key, ruleKey };

  const tjSub = getTajweedSubtypes()[info.group] ? info.group : '';
  box.innerHTML = `
    <div class="tj-explain-card">
      <div class="tj-explain-head">
        <div class="sheet-grab-zone sheet-grab-inline" aria-hidden="true"><span class="sheet-grab-pill"></span></div>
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
        <select class="audio-select ayah-reciter-select" aria-label="اختيار القارئ" onchange="changeReciter(this.value)">${tjDeps.buildReciterOptionsHtml()}</select>
      </div>
      <div class="actions-row" style="margin-top:6px;">
        <button type="button" class="btn btn-soft btn-sm" onclick="closeTajweedExplain(); selectReaderAyah('${escapeAttr(ayahObj.key)}', 'tajweed', '${escapeAttr(tjSub)}');">تعليم الآية (ملاحظة تجويد)</button>
      </div>
    </div>
  `;
  box.classList.add('sheet-open');
  box.scrollTop = 0;
  tjDeps.syncReaderSheetBackdrop();
  tjDeps.syncAudioBarUI();
}

