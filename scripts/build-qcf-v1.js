#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const MUSHAF_PATH = path.join(ROOT, 'data', 'mushaf-uthmani-604.json');
const OUTPUT_PATH = path.join(ROOT, 'data', 'mushaf-qcf-v1-604.json');

// Explicit QCF V1 (1405H classic Madinah Mushaf): word_fields=code_v1,line_number,char_type_name (mushaf=2)
const API_BASE = 'https://api.quran.com/api/v4/verses/by_page';
const CONCURRENCY = 5;
const MAX_RETRIES = 5;

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function fetchJsonWithRetry(url) {
  let lastErr = null;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'Accept': 'application/json', 'User-Agent': 'Atqin-QCF-V1-Builder/1.0' }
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

async function fetchPageQcfV1(pageNum) {
  const verses = [];
  let apiPage = 1;
  while (true) {
    // Only request structural glyph codes, line numbers, and token types — never store external Arabic text
    const url = `${API_BASE}/${pageNum}?words=true&word_fields=code_v1,line_number,char_type_name&per_page=50&page=${apiPage}&mushaf=2`;
    const data = await fetchJsonWithRetry(url);
    if (Array.isArray(data.verses)) {
      for (const v of data.verses) {
        verses.push({
          verse_key: String(v.verse_key),
          words: (v.words || []).map(w => ({
            char_type_name: String(w.char_type_name || ''),
            line_number: Number(w.line_number),
            code_v1: String(w.code_v1 || '')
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

  // Step 0: Pre-flight verification on page 578 before fetching all 604 pages
  console.log('Pre-flight check on page 578 (QCF V1 1405H)...');
  const probe578 = await fetchPageQcfV1(578);
  const lines578 = [...new Set(probe578.flatMap(v => v.words.map(w => w.line_number)))].sort((a, b) => a - b);
  console.log(`  p.578 verses=${probe578.length}, ayah lines=${lines578.join(',')}`);
  if (probe578.length !== 26 || lines578[0] !== 1 || lines578[lines578.length - 1] !== 15) {
    throw new Error(`Unexpected QCF V1 structure on p.578: verses=${probe578.length}, lines=${lines578.join(',')}`);
  }

  // Step 1: Fetch all 604 pages politely at concurrency 5
  const apiByPage = new Map();
  apiByPage.set(578, probe578);
  let completed = 1;
  let nextPage = 1;

  console.log('Fetching QCF V1 structural glyph codes & line numbers for pages 1..604...');

  async function worker() {
    while (true) {
      const p = nextPage++;
      if (p > 604) return;
      if (p === 578) continue;
      const verses = await fetchPageQcfV1(p);
      apiByPage.set(p, verses);
      completed++;
      if (completed % 60 === 0 || completed === 604) {
        console.log(`  Fetched ${completed}/604 pages`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  // Step 2: Build per-page line maps preserving exact local ayah ordering
  const pageLineMaps = new Map(); // pageNum -> Map<lineNum, { t, surah?, segs? }>
  for (let p = 1; p <= 604; p++) {
    pageLineMaps.set(p, new Map());
  }

  const surahStarts = new Map(); // surahNum -> { page, firstLine }
  const charTypesSeen = new Set();
  let endLineAdjustments = 0;

  for (let p = 1; p <= 604; p++) {
    const localTuples = mushaf.pages[String(p)] || [];
    const apiVerses = apiByPage.get(p) || [];
    const apiByKey = new Map(apiVerses.map(v => [v.verse_key, v]));
    const lineMap = pageLineMaps.get(p);

    for (let vi = 0; vi < localTuples.length; vi++) {
      const [surah, ayah] = localTuples[vi];
      const key = `${surah}:${ayah}`;
      const apiVerse = apiByKey.get(key);
      if (!apiVerse) {
        throw new Error(`Missing API verse ${key} on page ${p}`);
      }

      // Separate word/pause glyphs by line_number, and capture the ayah's end medallion glyph
      const runs = []; // { line, glyphs: string[], endGlyph: string }
      let endGlyph = '';
      let endLine = 0;

      for (const w of apiVerse.words) {
        charTypesSeen.add(w.char_type_name);
        if (!w.code_v1) continue;
        if (w.char_type_name === 'end') {
          endGlyph += w.code_v1;
          endLine = w.line_number;
          continue;
        }
        const ln = w.line_number;
        if (!runs.length || runs[runs.length - 1].line !== ln) {
          runs.push({ line: ln, glyphs: [w.code_v1], endGlyph: '' });
        } else {
          // If a pause mark arrives as a separate non-word token, attach it to the preceding word glyph
          if (w.char_type_name !== 'word' && runs[runs.length - 1].glyphs.length > 0) {
            runs[runs.length - 1].glyphs[runs[runs.length - 1].glyphs.length - 1] += w.code_v1;
          } else {
            runs[runs.length - 1].glyphs.push(w.code_v1);
          }
        }
      }

      if (!runs.length) {
        throw new Error(`No word glyphs found for ${key} on page ${p}`);
      }
      if (!endGlyph) {
        throw new Error(`Missing end glyph for ${key} on page ${p}`);
      }

      const lastRun = runs[runs.length - 1];
      if (endLine && endLine !== lastRun.line) {
        // In classic 1405H QCF V1, some ornate end medallions sit at the start of the next line
        // so both lines retain exact equal printed width (~350px +- 1px).
        runs.push({ line: endLine, glyphs: [], endGlyph });
        endLineAdjustments++;
      } else {
        lastRun.endGlyph = endGlyph;
      }

      if (ayah === 1 && !surahStarts.has(surah)) {
        surahStarts.set(surah, { page: p, firstLine: runs[0].line });
      }

      for (const r of runs) {
        if (!lineMap.has(r.line)) {
          lineMap.set(r.line, { t: 'a', segs: [] });
        }
        const entry = lineMap.get(r.line);
        if (entry.t !== 'a') {
          throw new Error(`Line collision on page ${p} line ${r.line} for ${key}`);
        }
        entry.segs.push([key, r.glyphs, r.endGlyph]);
      }
    }
  }

  // Step 3: Insert Surah Header ('s') and Basmala ('b') lines for all 114 Surahs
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
    v: 1,
    edition: 'kfgqpc-qcf-v1-1405h',
    pages: outPages
  };

  const jsonStr = JSON.stringify(payload);
  fs.writeFileSync(OUTPUT_PATH, jsonStr, 'utf8');

  const sizeBytes = Buffer.byteLength(jsonStr, 'utf8');
  console.log(`Done! Wrote ${OUTPUT_PATH}`);
  console.log(`  Size: ${(sizeBytes / 1024).toFixed(1)} KB (${sizeBytes} bytes)`);
  console.log(`  Lines: ${totalLines}, Segments: ${totalSegs}, WordGlyphs: ${totalWordGlyphs}`);
  console.log(`  CharTypes seen: ${[...charTypesSeen].join(', ')}`);
  console.log(`  Exact next-line end-medallion segments: ${endLineAdjustments}`);
}

main().catch(err => {
  console.error('BUILD FAILED:', err);
  process.exit(1);
});
