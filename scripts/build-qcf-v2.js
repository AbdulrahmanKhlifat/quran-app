#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const MUSHAF_PATH = path.join(ROOT, 'data', 'mushaf-uthmani-604.json');
const OUTPUT_PATH = path.join(ROOT, 'data', 'mushaf-qcf-v2-604.json');

// Explicit QCF V2 (1441H Madinah Mushaf): word_fields=code_v2,line_number,v2_page,char_type_name&mushaf=1
const API_BASE = 'https://api.quran.com/api/v4/verses/by_page';
const CONCURRENCY = 5;
const MAX_RETRIES = 5;

// Verified 1441H QCF V2 line-break overrides for known Quran.com API line_number typos
// discovered by full 604-page rendered-width audit (scripts/audit-qcf-v2-widths.js).
// Every override preserves exact glyph order, ayah keys, and endGlyph attachment.
const V2_LINE_OVERRIDES = {
  '2:181': { page: 27, wordIndex: 4, fromLine: 14, toLine: 15, kind: 'move' },       // فَإِنَّمَآ: L14 -> L15
  '8:6':   { page: 177, wordIndex: 9, fromLine: 11, toLine: 12, kind: 'move' },      // وَهُمْ: L11 -> L12
  '13:37': { page: 254, wordIndex: 7, fromLine: 7, toLine: 6, kind: 'splitFirst' },  // بَعْدَ مَا (U+FC7F+U+FC80): U+FC7F -> L6, U+FC80 -> L7
  '29:33': { page: 400, wordIndex: 10, fromLine: 5, toLine: 6, kind: 'move' },       // وَقَالُوا۟: L5 -> L6
  '36:52': { page: 443, wordIndex: 9, fromLine: 12, toLine: 13, kind: 'move' }       // ٱلرَّحْمَٰنُ: L12 -> L13
};

function applyV2LineOverride(key, words) {
  const ov = V2_LINE_OVERRIDES[key];
  if (!ov) return words;
  const target = words[ov.wordIndex];
  if (!target || target.char_type_name === 'end') {
    throw new Error(`Override ${key}: missing non-end word at index ${ov.wordIndex}`);
  }
  if (target.v2_page !== ov.page) {
    throw new Error(`Override ${key}: expected v2_page=${ov.page}, got ${target.v2_page}`);
  }
  if (target.line_number !== ov.fromLine) {
    // Upstream API may have already corrected it to toLine; allow if already at toLine for 'move'
    if (ov.kind === 'move' && target.line_number === ov.toLine) return words;
    throw new Error(`Override ${key}: expected line=${ov.fromLine}, got ${target.line_number}`);
  }
  const out = words.slice();
  if (ov.kind === 'move') {
    out[ov.wordIndex] = { ...target, line_number: ov.toLine };
    return out;
  }
  if (ov.kind === 'splitFirst') {
    const cps = [...target.code_v2];
    if (cps.length < 2) {
      throw new Error(`Override ${key}: expected multi-glyph compound word at index ${ov.wordIndex}`);
    }
    const firstPart = { ...target, line_number: ov.toLine, code_v2: cps[0] };
    const restPart = { ...target, line_number: ov.fromLine, code_v2: cps.slice(1).join('') };
    out.splice(ov.wordIndex, 1, firstPart, restPart);
    return out;
  }
  throw new Error(`Unknown override kind: ${ov.kind}`);
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function fetchJsonWithRetry(url) {
  let lastErr = null;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'Accept': 'application/json', 'User-Agent': 'Atqin-QCF-V2-Builder/1.0' }
      });
      if (!res.ok) {
        if (res.status === 429 || res.status >= 500) {
          throw new Error(`HTTP ${res.status}`);
        }
        throw new Error(`Fatal HTTP ${res.status}`);
      }
      return await res.json();
    } catch (err) {
      lastErr = err;
      if (attempt < MAX_RETRIES) {
        await sleep(350 * Math.pow(2, attempt - 1));
      }
    }
  }
  throw lastErr;
}

async function fetchPageQcfV2(pageNum) {
  const verses = [];
  let apiPage = 1;
  while (true) {
    // Structural glyph codes, line numbers & v2_page only — zero external Arabic text stored
    const url = `${API_BASE}/${pageNum}?words=true&word_fields=code_v2,line_number,v2_page,char_type_name&mushaf=1&per_page=50&page=${apiPage}`;
    const data = await fetchJsonWithRetry(url);
    if (Array.isArray(data.verses)) {
      for (const v of data.verses) {
        verses.push({
          verse_key: String(v.verse_key),
          words: (v.words || []).map(w => ({
            char_type_name: String(w.char_type_name || ''),
            line_number: Number(w.line_number),
            v2_page: Number(w.v2_page) || pageNum,
            code_v2: String(w.code_v2 || '')
          }))
        });
      }
    }
    if (data.pagination && data.pagination.next_page) {
      apiPage = data.pagination.next_page;
    } else {
      break;
    }
  }
  return verses;
}

async function main() {
  const mushaf = JSON.parse(fs.readFileSync(MUSHAF_PATH, 'utf8'));

  // Step 0: Pre-flight check on page 578 (must match 1441H: L1-9 Al-Qiyamah, L10 header, L11 Basmala, L12-15 Al-Insan)
  console.log('Pre-flight check on page 578 (QCF V2 1441H)...');
  const probe578 = await fetchPageQcfV2(578);
  const lines578 = [...new Set(probe578.flatMap(v => v.words.map(w => w.line_number)))].sort((a, b) => a - b);
  console.log(`  p.578 verses=${probe578.length}, ayah lines=${lines578.join(',')}`);
  const expected578 = '1,2,3,4,5,6,7,8,9,12,13,14,15';
  if (probe578.length !== 26 || lines578.join(',') !== expected578) {
    throw new Error(`Unexpected QCF V2 1441H structure on p.578: got lines=${lines578.join(',')} (expected ${expected578})`);
  }

  // Step 1: Fetch all 604 pages politely at concurrency 5 and index every verse globally by verse_key
  const apiByKey = new Map();
  for (const v of probe578) apiByKey.set(v.verse_key, v);
  let completed = 1;
  let nextPage = 1;

  console.log('Fetching QCF V2 (1441H) structural glyph codes, line numbers & v2_page for pages 1..604...');

  async function worker() {
    while (true) {
      const p = nextPage++;
      if (p > 604) return;
      if (p === 578) continue;
      const verses = await fetchPageQcfV2(p);
      for (const v of verses) apiByKey.set(v.verse_key, v);
      completed++;
      if (completed % 60 === 0 || completed === 604) {
        console.log(`  Fetched ${completed}/604 pages`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  // Step 2: Walk all 6,236 ayahs in exact canonical order from local mushaf-uthmani-604.json
  // and place each word into its exact QCF V2 page (w.v2_page) & line (w.line_number)
  const pageLineMaps = new Map();
  for (let p = 1; p <= 604; p++) {
    pageLineMaps.set(p, new Map());
  }

  const surahStarts = new Map();
  const charTypesSeen = new Set();
  const shiftedAyahs = [];
  let nextLineEndSegments = 0;

  for (let p = 1; p <= 604; p++) {
    const localTuples = mushaf.pages[String(p)] || [];
    for (let vi = 0; vi < localTuples.length; vi++) {
      const [surah, ayah] = localTuples[vi];
      const key = `${surah}:${ayah}`;
      const apiVerse = apiByKey.get(key);
      if (!apiVerse) {
        throw new Error(`Missing API verse ${key} (local p.${p})`);
      }

      const runs = []; // { page, line, glyphs: string[], endGlyph: string }
      let endGlyph = '';
      let endPage = 0;
      let endLine = 0;
      const adjustedWords = applyV2LineOverride(key, apiVerse.words);

      for (const w of adjustedWords) {
        charTypesSeen.add(w.char_type_name);
        if (!w.code_v2) continue;
        if (w.char_type_name === 'end') {
          endGlyph += w.code_v2;
          endPage = w.v2_page;
          endLine = w.line_number;
          continue;
        }
        const wp = w.v2_page;
        const ln = w.line_number;
        if (!runs.length || runs[runs.length - 1].page !== wp || runs[runs.length - 1].line !== ln) {
          runs.push({ page: wp, line: ln, glyphs: [w.code_v2], endGlyph: '' });
        } else {
          if (w.char_type_name !== 'word' && runs[runs.length - 1].glyphs.length > 0) {
            runs[runs.length - 1].glyphs[runs[runs.length - 1].glyphs.length - 1] += w.code_v2;
          } else {
            runs[runs.length - 1].glyphs.push(w.code_v2);
          }
        }
      }

      if (!runs.length) throw new Error(`No word glyphs found for ${key}`);
      if (!endGlyph) throw new Error(`Missing end glyph for ${key}`);

      const lastRun = runs[runs.length - 1];
      if ((endPage && endPage !== lastRun.page) || (endLine && endLine !== lastRun.line)) {
        runs.push({ page: endPage || lastRun.page, line: endLine || lastRun.line, glyphs: [], endGlyph });
        nextLineEndSegments++;
      } else {
        lastRun.endGlyph = endGlyph;
      }

      if (runs.some(r => r.page !== p)) {
        const v2ps = [...new Set(runs.map(r => r.page))].join('/');
        shiftedAyahs.push(`${key} (v1:${p}->v2:${v2ps})`);
      }

      if (ayah === 1 && !surahStarts.has(surah)) {
        surahStarts.set(surah, { page: runs[0].page, firstLine: runs[0].line });
      }

      for (const r of runs) {
        const lineMap = pageLineMaps.get(r.page);
        if (!lineMap) throw new Error(`Invalid v2_page ${r.page} for ${key}`);
        if (!lineMap.has(r.line)) {
          lineMap.set(r.line, { t: 'a', segs: [] });
        }
        const entry = lineMap.get(r.line);
        if (entry.t !== 'a') {
          throw new Error(`Line collision on page ${r.page} line ${r.line} for ${key}`);
        }
        entry.segs.push([key, r.glyphs, r.endGlyph]);
      }
    }
  }

  // Step 3: Place Surah Header ('s') and Basmala ('b') lines for all 114 Surahs
  function placeStructuralLine(pageNum, lineNum, type, surahNum) {
    if (pageNum < 1 || pageNum > 604 || lineNum < 1 || lineNum > 15) {
      throw new Error(`Invalid structural placement p=${pageNum} l=${lineNum} type=${type} surah=${surahNum}`);
    }
    const lm = pageLineMaps.get(pageNum);
    if (lm.has(lineNum)) {
      throw new Error(`Structural line collision on p=${pageNum} l=${lineNum} (existing=${lm.get(lineNum).t}, new=${type}:${surahNum})`);
    }
    lm.set(lineNum, { t: type, surah: surahNum });
  }

  for (let s = 1; s <= 114; s++) {
    const info = surahStarts.get(s);
    if (!info) throw new Error(`Missing start info for surah ${s}`);
    const { page: sp, firstLine: fl } = info;
    if (s === 1) {
      placeStructuralLine(sp, fl - 1, 's', 1);
    } else if (s === 9) {
      if (fl >= 2) placeStructuralLine(sp, fl - 1, 's', 9);
      else placeStructuralLine(sp - 1, 15, 's', 9);
    } else {
      if (fl >= 3) {
        placeStructuralLine(sp, fl - 2, 's', s);
        placeStructuralLine(sp, fl - 1, 'b', s);
      } else if (fl === 2) {
        placeStructuralLine(sp - 1, 15, 's', s);
        placeStructuralLine(sp, 1, 'b', s);
      } else {
        placeStructuralLine(sp - 1, 14, 's', s);
        placeStructuralLine(sp - 1, 15, 'b', s);
      }
    }
  }

  // Step 4: Serialize compact page tuples & flag centered lines
  const outPages = {};
  let totalLines = 0;
  let totalSegs = 0;
  let totalWordGlyphs = 0;

  for (let p = 1; p <= 604; p++) {
    const lm = pageLineMaps.get(p);
    const lineNums = [...lm.keys()].sort((a, b) => a - b);
    const expectedLen = (p === 1 || p === 2) ? 8 : 15;
    if (lineNums.length !== expectedLen) {
      throw new Error(`Page ${p}: expected ${expectedLen} lines, got ${lineNums.length} (${lineNums.join(',')})`);
    }
    const arr = [];
    for (let idx = 0; idx < lineNums.length; idx++) {
      const ln = lineNums[idx];
      if (ln !== idx + 1) {
        throw new Error(`Page ${p}: non-contiguous line number ${ln} at index ${idx}`);
      }
      const item = lm.get(ln);
      totalLines++;
      if (item.t === 's' || item.t === 'b') {
        arr.push([item.t, item.surah]);
      } else {
        totalSegs += item.segs.length;
        const wordCount = item.segs.reduce((acc, sg) => acc + sg[1].length, 0);
        totalWordGlyphs += wordCount;
        const nextLn = lineNums[idx + 1];
        const nextItem = nextLn ? lm.get(nextLn) : null;
        const nextPageFirst = (!nextItem && p < 604) ? pageLineMaps.get(p + 1).get(1) : null;
        const endsSurahHere = Boolean(nextItem && nextItem.t === 's')
          || Boolean(nextPageFirst && nextPageFirst.t === 's')
          || (p === 604 && idx === lineNums.length - 1);
        const isCentered = (p === 1 || p === 2) || (endsSurahHere && wordCount <= 4);
        arr.push([isCentered ? 'c' : 'a', item.segs]);
      }
    }
    outPages[String(p)] = arr;
  }

  const payload = {
    v: 2,
    edition: 'kfgqpc-qcf-v2-1441h',
    pages: outPages
  };

  const jsonStr = JSON.stringify(payload);
  fs.writeFileSync(OUTPUT_PATH, jsonStr, 'utf8');

  const sizeBytes = Buffer.byteLength(jsonStr, 'utf8');
  console.log(`Done! Wrote ${OUTPUT_PATH}`);
  console.log(`  Size: ${(sizeBytes / 1024).toFixed(1)} KB (${sizeBytes} bytes)`);
  console.log(`  Lines: ${totalLines}, Segments: ${totalSegs}, WordGlyphs: ${totalWordGlyphs}`);
  console.log(`  CharTypes seen: ${[...charTypesSeen].join(', ')}`);
  console.log(`  Next-line end-medallion segments: ${nextLineEndSegments}`);
  console.log(`  1441H page-boundary shifted ayahs (${shiftedAyahs.length}): ${shiftedAyahs.join(', ')}`);
}

main().catch(err => {
  console.error('BUILD FAILED:', err);
  process.exit(1);
});
