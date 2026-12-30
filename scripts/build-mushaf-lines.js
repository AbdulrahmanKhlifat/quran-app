#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const core = require('../js/mutashabihat-core');

const ROOT = path.join(__dirname, '..');
const MUSHAF_PATH = path.join(ROOT, 'data', 'mushaf-uthmani-604.json');
const OUTPUT_PATH = path.join(ROOT, 'data', 'mushaf-lines-604.json');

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
        headers: { 'Accept': 'application/json', 'User-Agent': 'Atqin-Mushaf-LineBuilder/1.0' }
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

async function fetchPageWordLines(pageNum) {
  const verses = [];
  let apiPage = 1;
  while (true) {
    const url = `${API_BASE}/${pageNum}?words=true&per_page=50&page=${apiPage}&word_fields=line_number,text_uthmani,char_type_name`;
    const data = await fetchJsonWithRetry(url);
    if (Array.isArray(data.verses)) {
      for (const v of data.verses) {
        verses.push({
          verse_key: String(v.verse_key),
          words: (v.words || []).map(w => ({
            char_type_name: w.char_type_name,
            line_number: Number(w.line_number),
            text_uthmani: String(w.text_uthmani || '')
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

/**
 * Aligns Tanzil normWords (length M) to Quran.com API word tokens (length N)
 * using dynamic programming supporting 1-1, 1-2, and 2-1 orthography merges/splits,
 * returning an array of length M giving the Madinah line_number (1..15) for each Tanzil word.
 */
function alignTanzilToApiLines(tanzilNorms, apiWords) {
  const M = tanzilNorms.length;
  const filtered = [];
  for (const w of apiWords) {
    if (w.char_type_name !== 'word') continue;
    const norm = core.normalizeWord(w.text_uthmani);
    if (!norm) continue;
    filtered.push({ norm, line: w.line_number });
  }
  const N = filtered.length;
  if (M === 0) return [];
  if (N === 0) {
    const fallbackLine = apiWords[0]?.line_number || 1;
    return new Array(M).fill(fallbackLine);
  }
  if (M === N) {
    return filtered.map(x => x.line);
  }

  // DP: maximize alignment score between tanzilNorms[0..M-1] and filtered[0..N-1]
  const NEG = -1e9;
  const dp = Array.from({ length: M + 1 }, () => new Float64Array(N + 1).fill(NEG));
  const bt = Array.from({ length: M + 1 }, () => new Uint8Array(N + 1)); // 1:1-1, 2:1-2, 3:2-1, 4:skipT, 5:skipA
  dp[0][0] = 0;

  const sim = (a, b) => (a === b ? 2.0 : core.computeWordSimilarity(a, b) * 1.6 - 0.15);

  for (let i = 0; i <= M; i++) {
    for (let j = 0; j <= N; j++) {
      const cur = dp[i][j];
      if (cur <= NEG / 2) continue;

      // 1-to-1
      if (i < M && j < N) {
        const sc = cur + sim(tanzilNorms[i], filtered[j].norm);
        if (sc > dp[i + 1][j + 1]) {
          dp[i + 1][j + 1] = sc;
          bt[i + 1][j + 1] = 1;
        }
      }
      // 1 Tanzil word -> 2 API words (e.g. يأيها vs يا أيها)
      if (i < M && j + 1 < N) {
        const joinedA = filtered[j].norm + filtered[j + 1].norm;
        const sc = cur + sim(tanzilNorms[i], joinedA) + (tanzilNorms[i] === joinedA ? 0.6 : -0.1);
        if (sc > dp[i + 1][j + 2]) {
          dp[i + 1][j + 2] = sc;
          bt[i + 1][j + 2] = 2;
        }
      }
      // 2 Tanzil words -> 1 API word
      if (i + 1 < M && j < N) {
        const joinedT = tanzilNorms[i] + tanzilNorms[i + 1];
        const sc = cur + sim(joinedT, filtered[j].norm) + (joinedT === filtered[j].norm ? 0.6 : -0.1);
        if (sc > dp[i + 2][j + 1]) {
          dp[i + 2][j + 1] = sc;
          bt[i + 2][j + 1] = 3;
        }
      }
      // Skip 1 Tanzil word
      if (i < M) {
        const sc = cur - 0.75;
        if (sc > dp[i + 1][j]) {
          dp[i + 1][j] = sc;
          bt[i + 1][j] = 4;
        }
      }
      // Skip 1 API word
      if (j < N) {
        const sc = cur - 0.75;
        if (sc > dp[i][j + 1]) {
          dp[i][j + 1] = sc;
          bt[i][j + 1] = 5;
        }
      }
    }
  }

  const lines = new Array(M).fill(0);
  let i = M;
  let j = N;
  while (i > 0 || j > 0) {
    const move = bt[i][j];
    if (move === 1) {
      lines[i - 1] = filtered[j - 1].line;
      i -= 1; j -= 1;
    } else if (move === 2) {
      // Single Tanzil word spanned 2 API words -> assign to the first API word's line (or second if exact split)
      lines[i - 1] = filtered[j - 2].line;
      i -= 1; j -= 2;
    } else if (move === 3) {
      lines[i - 1] = filtered[j - 1].line;
      lines[i - 2] = filtered[j - 1].line;
      i -= 2; j -= 1;
    } else if (move === 4) {
      lines[i - 1] = j > 0 ? filtered[Math.min(N - 1, j - 1)].line : filtered[0].line;
      i -= 1;
    } else if (move === 5) {
      j -= 1;
    } else {
      // Safety fallback
      if (i > 0) {
        lines[i - 1] = filtered[Math.min(N - 1, Math.max(0, Math.round(((i - 1) / M) * N)))].line;
        i -= 1;
      } else {
        j -= 1;
      }
    }
  }

  // Fill any 0s and enforce monotonic non-decreasing line numbers
  for (let k = 0; k < M; k++) {
    if (!lines[k]) lines[k] = k > 0 ? lines[k - 1] : filtered[0].line;
    if (k > 0 && lines[k] < lines[k - 1]) lines[k] = lines[k - 1];
  }
  return lines;
}

async function main() {
  const mushaf = JSON.parse(fs.readFileSync(MUSHAF_PATH, 'utf8'));
  const apiByPage = new Map();
  let completed = 0;
  let nextPage = 1;

  console.log('Fetching structural line_number metadata for pages 1..604 from Quran.com v4 API...');

  async function worker() {
    while (true) {
      const p = nextPage++;
      if (p > 604) return;
      const verses = await fetchPageWordLines(p);
      apiByPage.set(p, verses);
      completed++;
      if (completed % 60 === 0 || completed === 604) {
        console.log(`  Fetched ${completed}/604 pages`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  // Step 2: Build per-page line maps (lineNum -> descriptor)
  const pageLineMaps = new Map(); // pageNum -> Map<lineNum, { t, surah?, segs?, c? }>
  for (let p = 1; p <= 604; p++) {
    pageLineMaps.set(p, new Map());
  }

  const surahStarts = new Map(); // surahNum -> { page, firstLine }
  let dpAlignedCount = 0;
  let exactAlignedCount = 0;
  const dpAlignedKeys = [];

  for (let p = 1; p <= 604; p++) {
    const localTuples = mushaf.pages[String(p)] || [];
    const apiVerses = apiByPage.get(p) || [];
    const apiByKey = new Map(apiVerses.map(v => [v.verse_key, v]));
    const lineMap = pageLineMaps.get(p);

    for (let vi = 0; vi < localTuples.length; vi++) {
      const [surah, ayah, rawText] = localTuples[vi];
      const key = `${surah}:${ayah}`;
      const { normWords } = core.tokenizeAyah(rawText, surah, ayah);
      const apiVerse = apiByKey.get(key);
      if (!apiVerse) {
        throw new Error(`Missing API verse ${key} on page ${p}`);
      }

      const apiWordCount = apiVerse.words.filter(w => w.char_type_name === 'word' && core.normalizeWord(w.text_uthmani)).length;
      if (apiWordCount === normWords.length) exactAlignedCount++;
      else {
        dpAlignedCount++;
        dpAlignedKeys.push(`${key} (p.${p}, local=${normWords.length}, api=${apiWordCount})`);
      }

      const wordLines = alignTanzilToApiLines(normWords, apiVerse.words);
      if (ayah === 1 && !surahStarts.has(surah)) {
        surahStarts.set(surah, { page: p, firstLine: wordLines[0] || 1 });
      }

      // Group consecutive word indices sharing the same line_number
      const runs = [];
      let runStart = 0;
      for (let wi = 1; wi <= wordLines.length; wi++) {
        if (wi === wordLines.length || wordLines[wi] !== wordLines[runStart]) {
          runs.push({ line: wordLines[runStart], start: runStart, end: wi });
          runStart = wi;
        }
      }

      for (let ri = 0; ri < runs.length; ri++) {
        const r = runs[ri];
        if (!lineMap.has(r.line)) {
          lineMap.set(r.line, { t: 'a', segs: [] });
        }
        const entry = lineMap.get(r.line);
        if (entry.t !== 'a') {
          throw new Error(`Line collision on page ${p} line ${r.line} for ${key}`);
        }
        // Compact segment tuple: [ayahIdxOnPage, startWordIdx, endWordIdxExclusive]
        entry.segs.push([vi, r.start, r.end]);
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
      // Surah Al-Fatiha: line 1 = banner, line 2 = ayah 1 (Basmala)
      placeStructuralLine(sp, fl - 1, 's', 1);
    } else if (s === 9) {
      // Surah At-Tawbah: no Basmala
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
        // fl === 1
        placeStructuralLine(sp - 1, 14, 's', s);
        placeStructuralLine(sp - 1, 15, 'b', s);
      }
    }
  }

  // Step 4: Serialize compact page line tuples & detect centered lines
  // Format per page (array index 0..N-1 corresponds to Madinah line 1..N):
  //   ["s", surahNum]   -> Surah header banner
  //   ["b", surahNum]   -> Basmala
  //   ["a", segs]       -> Standard justified ayah line
  //   ["c", segs]       -> Centered ayah line (pages 1-2 ornate + short closing Surah lines)
  // Where each seg is [ayahIdxOnPage, startWordIdx, endWordIdxExclusive]
  const outPages = {};
  let totalLines = 0;
  let totalSegs = 0;

  for (let p = 1; p <= 604; p++) {
    const lm = pageLineMaps.get(p);
    const lineNums = [...lm.keys()].sort((a, b) => a - b);
    const expectedLen = (p === 1 || p === 2) ? 8 : 15;
    if (lineNums.length !== expectedLen) {
      throw new Error(`Page ${p}: expected ${expectedLen} contiguous lines, got ${lineNums.length}`);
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
        // Centered flag: pages 1 & 2 (ornate 8-line centered pages), OR short closing line of a Surah (<= 4 words)
        const nextLn = lineNums[idx + 1];
        const nextItem = nextLn ? lm.get(nextLn) : null;
        const nextPageFirst = (!nextItem && p < 604) ? pageLineMaps.get(p + 1).get(1) : null;
        const wordCount = item.segs.reduce((acc, sg) => acc + (sg[2] - sg[1]), 0);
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
    source: 'kfgqpc-15line-layout-indices',
    pages: outPages
  };

  const jsonStr = JSON.stringify(payload);
  fs.writeFileSync(OUTPUT_PATH, jsonStr, 'utf8');

  const sizeKB = (Buffer.byteLength(jsonStr, 'utf8') / 1024).toFixed(1);
  console.log(`Done! Wrote ${OUTPUT_PATH}`);
  console.log(`  Size: ${sizeKB} KB (${Buffer.byteLength(jsonStr, 'utf8')} bytes)`);
  console.log(`  Lines: ${totalLines}, Segments: ${totalSegs}`);
  console.log(`  Alignment: exact=${exactAlignedCount}, dp=${dpAlignedCount} (total=${exactAlignedCount + dpAlignedCount})`);
  if (dpAlignedKeys.length) {
    console.log(`  DP-aligned ayahs: ${dpAlignedKeys.join(', ')}`);
  }
}

main().catch(err => {
  console.error('BUILD FAILED:', err);
  process.exit(1);
});
