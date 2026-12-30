#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const core = require('../js/mutashabihat-core');

const ROOT = path.join(__dirname, '..');
const MUSHAF_PATH = path.join(ROOT, 'data', 'mushaf-uthmani-604.json');
const OUTPUT_PATH = path.join(ROOT, 'data', 'mutashabihat-radar.json');

const CONFIG = {
  maxDf3Gram: 25,
  maxDf4Gram: 45,
  maxDfSkipSub: 22,
  maxDfOpening: 32,
  sameSurahMinDistance: 9,
  maxLinksPerAyah: 5,
  minScore: 22
};

// Generic Quranic openings that need >= 5 matching opening words to be useful as `opening` links
const GENERIC_OPENINGS = new Set([
  'يا ايها الذين امنوا',
  'ان الذين امنوا وعملوا',
  'ان الذين امنوا',
  'ان الذين كفروا',
  'والذين امنوا وعملوا',
  'والذين كفروا',
  'قل يا ايها الناس',
  'قل يا ايها الذين',
  'يا ايها الناس',
  'يا بني اسراءيل',
  'يا اهل الكتب',
  'واذ قال ربك',
  'واذ قال موسي',
  'ولقد ارسلنا',
  'وما كان',
  'ومن الناس من',
  'الم تر الي الذين',
  'الم تر ان الله',
  'يسءلونك عن',
  'ويقولون متي هذا الوعد'
]);

function loadAyahs() {
  const raw = JSON.parse(fs.readFileSync(MUSHAF_PATH, 'utf8'));
  const pages = raw.pages || raw;
  const ayahs = [];
  const byKey = new Map();

  for (let p = 1; p <= 604; p++) {
    const tuples = pages[String(p)];
    if (!Array.isArray(tuples)) continue;
    for (let i = 0; i < tuples.length; i++) {
      const [surah, ayah, rawText, juz, hizbQuarter] = tuples[i];
      const key = `${surah}:${ayah}`;
      const { rawWords, normWords } = core.tokenizeAyah(rawText, surah, ayah);
      const rec = {
        idx: ayahs.length,
        key,
        surah: Number(surah),
        ayah: Number(ayah),
        page: p,
        juz: Number(juz) || 0,
        hizbQuarter: Number(hizbQuarter) || 0,
        rawWords,
        normWords,
        fullNorm: normWords.join(' ')
      };
      ayahs.push(rec);
      byKey.set(key, rec);
    }
  }
  return { ayahs, byKey };
}

function computeWordIdf(ayahs) {
  const df = new Map();
  const N = ayahs.length;
  for (let i = 0; i < N; i++) {
    const seen = new Set(ayahs[i].normWords);
    for (const w of seen) {
      df.set(w, (df.get(w) || 0) + 1);
    }
  }
  const idf = new Map();
  for (const [w, count] of df.entries()) {
    idf.set(w, Math.log(N / (1 + count)));
  }
  return { df, idf };
}

function detectRefrains(ayahs) {
  // Same-Surah identical normalized verses repeated >= 3 times (e.g., Ar-Rahman, Al-Mursalat, Ash-Shu'ara, Al-Qamar)
  const groups = new Map();
  for (let i = 0; i < ayahs.length; i++) {
    const a = ayahs[i];
    if (a.normWords.length < 2) continue;
    const k = `${a.surah}|${a.fullNorm}`;
    let g = groups.get(k);
    if (!g) { g = []; groups.set(k, g); }
    g.push(i);
  }
  const refrainIdx = new Set();
  const duplicateRefrainIdx = new Set(); // Copies #2..N of a Surah refrain: suppressed even cross-Surah to prevent 10x/31x spam
  for (const g of groups.values()) {
    if (g.length >= 3) {
      for (let k = 0; k < g.length; k++) {
        refrainIdx.add(g[k]);
        if (k > 0) duplicateRefrainIdx.add(g[k]);
      }
    }
  }
  return { refrainIdx, duplicateRefrainIdx };
}

function addPosting(map, key, idx) {
  let list = map.get(key);
  if (!list) {
    list = [idx];
    map.set(key, list);
  } else if (list[list.length - 1] !== idx) {
    list.push(idx);
  }
}

function buildCandidatePairs(ayahs, refrainInfo) {
  const { refrainIdx, duplicateRefrainIdx } = refrainInfo;
  const idx3 = new Map();
  const idx4 = new Map(); // contiguous 4-grams + 1-deletion skip-4-grams
  const idxSkipSub = new Map(); // 1-substitution gapped 4-grams
  const idxOpen = new Map();
  const exactMap = new Map();

  for (let i = 0; i < ayahs.length; i++) {
    if (duplicateRefrainIdx.has(i)) continue;
    const a = ayahs[i];
    const nw = a.normWords;
    const L = nw.length;
    if (L < 3) continue;

    // Exact index (length >= 3 words)
    addPosting(exactMap, a.fullNorm, i);

    // Opening index (first 3 and first 4 words)
    addPosting(idxOpen, 'o3:' + nw[0] + '|' + nw[1] + '|' + nw[2], i);
    if (L >= 4) {
      addPosting(idxOpen, 'o4:' + nw[0] + '|' + nw[1] + '|' + nw[2] + '|' + nw[3], i);
    }

    // Contiguous 3-grams
    for (let j = 0; j <= L - 3; j++) {
      addPosting(idx3, nw[j] + '|' + nw[j + 1] + '|' + nw[j + 2], i);
    }

    // Contiguous 4-grams
    for (let j = 0; j <= L - 4; j++) {
      addPosting(idx4, nw[j] + '|' + nw[j + 1] + '|' + nw[j + 2] + '|' + nw[j + 3], i);
      // 1-substitution gapped 4-grams
      addPosting(idxSkipSub, 's1:' + nw[j] + '|*|' + nw[j + 2] + '|' + nw[j + 3], i);
      addPosting(idxSkipSub, 's2:' + nw[j] + '|' + nw[j + 1] + '|*|' + nw[j + 3], i);
    }

    // 1-deletion skip-4-grams from 5-word windows (into same idx4 bucket to collide with contiguous 4-grams!)
    for (let j = 0; j <= L - 5; j++) {
      addPosting(idx4, nw[j] + '|' + nw[j + 1] + '|' + nw[j + 3] + '|' + nw[j + 4], i);
      addPosting(idx4, nw[j] + '|' + nw[j + 2] + '|' + nw[j + 3] + '|' + nw[j + 4], i);
    }
  }

  const candidates = new Set();
  const N = ayahs.length;

  function harvest(postingsMap, maxDf, crossSurahOnly = false) {
    for (const list of postingsMap.values()) {
      if (list.length < 2 || list.length > maxDf) continue;
      for (let x = 0; x < list.length; x++) {
        const i = list[x];
        const ai = ayahs[i];
        for (let y = x + 1; y < list.length; y++) {
          const j = list[y];
          const aj = ayahs[j];
          if (ai.surah === aj.surah) {
            if (crossSurahOnly) continue;
            if (refrainIdx.has(i) && refrainIdx.has(j)) continue;
            if (Math.abs(ai.ayah - aj.ayah) < CONFIG.sameSurahMinDistance) continue;
          }
          candidates.add(i * N + j);
        }
      }
    }
  }

  harvest(exactMap, 40, true);
  harvest(idxOpen, CONFIG.maxDfOpening, true);
  harvest(idx3, CONFIG.maxDf3Gram, false);
  harvest(idx4, CONFIG.maxDf4Gram, false);
  harvest(idxSkipSub, CONFIG.maxDfSkipSub, false);

  return candidates;
}

/**
 * Smith-Waterman local alignment on normalized words to find the sharpest shared Mutashabih span
 * between two ayahs (works cleanly even when one ayah is 45 words and the other is 12 words).
 */
function findBestLocalSpan(a, b, idfMap) {
  const nA = a.normWords;
  const nB = b.normWords;
  const m = nA.length;
  const n = nB.length;
  const cols = n + 1;
  const dp = new Float32Array((m + 1) * cols);
  const bt = new Uint8Array((m + 1) * cols); // 0=stop, 1=diag, 2=up(del A), 3=left(ins B)

  const GAP = -1.85;
  let bestScore = 0;
  let bestI = 0;
  let bestJ = 0;

  for (let i = 1; i <= m; i++) {
    const wa = nA[i - 1];
    const idfA = idfMap.get(wa) || 2.0;
    for (let j = 1; j <= n; j++) {
      const wb = nB[j - 1];
      let diagAdd;
      if (wa === wb) {
        diagAdd = 2.3 + Math.min(2.7, idfA * 0.44);
      } else {
        const sim = core.computeWordSimilarity(wa, wb);
        if (sim >= 0.60) {
          diagAdd = 0.8 + sim * 1.6;
        } else {
          diagAdd = -2.1;
        }
      }
      const diag = dp[(i - 1) * cols + (j - 1)] + diagAdd;
      const up = dp[(i - 1) * cols + j] + GAP;
      const left = dp[i * cols + (j - 1)] + GAP;

      let best = 0;
      let dir = 0;
      if (diag > best) { best = diag; dir = 1; }
      if (up > best) { best = up; dir = 2; }
      if (left > best) { best = left; dir = 3; }

      dp[i * cols + j] = best;
      bt[i * cols + j] = dir;
      if (best > bestScore) {
        bestScore = best;
        bestI = i;
        bestJ = j;
      }
    }
  }

  if (bestScore <= 0) return null;

  // Traceback local span
  let i = bestI;
  let j = bestJ;
  let startA = bestI - 1;
  let endA = bestI - 1;
  let startB = bestJ - 1;
  let endB = bestJ - 1;

  const ops = [];
  while (i > 0 && j > 0) {
    const dir = bt[i * cols + j];
    if (dir === 0) break;
    if (dir === 1) {
      startA = i - 1;
      startB = j - 1;
      const wa = nA[i - 1];
      const wb = nB[j - 1];
      if (wa === wb) {
        ops.push({ op: 'eq', wA: wa, wB: wb, iA: i - 1, iB: j - 1 });
      } else {
        ops.push({ op: 'sub', wA: wa, wB: wb, iA: i - 1, iB: j - 1, sim: core.computeWordSimilarity(wa, wb) });
      }
      i--;
      j--;
    } else if (dir === 2) {
      startA = i - 1;
      ops.push({ op: 'del', wA: nA[i - 1], wB: null, iA: i - 1, iB: -1 });
      i--;
    } else {
      startB = j - 1;
      ops.push({ op: 'ins', wA: null, wB: nB[j - 1], iA: -1, iB: j - 1 });
      j--;
    }
  }
  ops.reverse();

  // Trim any leading/trailing non-eq/non-high-sim ops (keep span razor-clean)
  while (ops.length && ops[0].op !== 'eq' && !(ops[0].op === 'sub' && ops[0].sim >= 0.60)) ops.shift();
  while (ops.length && ops[ops.length - 1].op !== 'eq' && !(ops[ops.length - 1].op === 'sub' && ops[ops.length - 1].sim >= 0.60)) ops.pop();
  if (!ops.length) return null;

  // Recompute exact boundaries after trimming
  startA = Infinity; endA = -1; startB = Infinity; endB = -1;
  let eqCount = 0;
  let highSimSub = 0;
  let lowSimSub = 0;
  let delCount = 0;
  let insCount = 0;
  let idfSum = 0;
  let distinctWordCount = 0;
  const matchedWords = new Set();

  for (let k = 0; k < ops.length; k++) {
    const o = ops[k];
    if (o.iA >= 0) { if (o.iA < startA) startA = o.iA; if (o.iA > endA) endA = o.iA; }
    if (o.iB >= 0) { if (o.iB < startB) startB = o.iB; if (o.iB > endB) endB = o.iB; }
    if (o.op === 'eq') {
      eqCount++;
      const wIdf = idfMap.get(o.wA) || 2.0;
      idfSum += wIdf;
      if (!matchedWords.has(o.wA)) {
        matchedWords.add(o.wA);
        if (wIdf >= 3.2) distinctWordCount++;
      }
    } else if (o.op === 'sub') {
      if (o.sim >= 0.60) {
        highSimSub++;
        idfSum += ((idfMap.get(o.wA) || 2.0) + (idfMap.get(o.wB) || 2.0)) * 0.4;
      } else {
        lowSimSub++;
      }
    } else if (o.op === 'del') {
      delCount++;
    } else if (o.op === 'ins') {
      insCount++;
    }
  }

  // Merge adjacent del+ins inside ops count as 1 localized lexical swap rather than 2 separate errors
  let mergedSwaps = 0;
  for (let k = 0; k < ops.length - 1; k++) {
    if ((ops[k].op === 'del' && ops[k + 1].op === 'ins') || (ops[k].op === 'ins' && ops[k + 1].op === 'del')) {
      mergedSwaps++;
      k++;
    }
  }
  const effectiveDiffs = highSimSub + lowSimSub + (delCount + insCount - mergedSwaps);

  // Check if a localized subtle boundary diff sits immediately before/after the span (e.g., فقلنا vs قلنا, وكلا vs فكلا, فإن vs وإن, أيديكم vs يداك)
  let boundarySub = false;
  if (startA > 0 && startB > 0 && core.computeWordSimilarity(nA[startA - 1], nB[startB - 1]) >= 0.60) {
    startA--; startB--;
    highSimSub++;
    boundarySub = true;
  }
  if (endA < m - 1 && endB < n - 1 && core.computeWordSimilarity(nA[endA + 1], nB[endB + 1]) >= 0.60) {
    endA++; endB++;
    highSimSub++;
    boundarySub = true;
  }

  // Also check if a second distinct shared anchor exists later in the pair (e.g., 9:100 & 9:72 sharing `ذلك [هو] الفوز العظيم`)
  let secondaryBonus = 0;
  if (endA + 3 < m && endB + 3 < n) {
    const tailA = new Set();
    for (let x = endA + 1; x <= m - 2; x++) tailA.add(nA[x] + '|' + nA[x + 1]);
    let hits = 0;
    for (let y = endB + 1; y <= n - 2; y++) {
      if (tailA.has(nB[y] + '|' + nB[y + 1])) hits++;
    }
    if (hits >= 1) secondaryBonus = Math.min(12, hits * 4);
  }

  return {
    spanA: [startA, endA],
    spanB: [startB, endB],
    eqCount,
    highSimSub,
    lowSimSub,
    delCount,
    insCount,
    effectiveDiffs: effectiveDiffs + (boundarySub ? 1 : 0),
    idfSum,
    distinctWordCount,
    secondaryBonus,
    localScore: bestScore
  };
}

function commonOpeningLength(a, b) {
  const nA = a.normWords;
  const nB = b.normWords;
  const lim = Math.min(nA.length, nB.length);
  let k = 0;
  while (k < lim && nA[k] === nB[k]) k++;
  return k;
}

function isGenericOpeningPrefix(normWords, len) {
  if (len >= 5) return false;
  for (let k = Math.min(4, len); k >= 2; k--) {
    const p = normWords.slice(0, k).join(' ');
    if (GENERIC_OPENINGS.has(p)) return true;
  }
  return false;
}

function evaluatePair(a, b, idfMap, refrainIdx) {
  const crossSurah = a.surah !== b.surah;

  // Same-Surah anti-noise guards
  if (!crossSurah) {
    if (refrainIdx.has(a.idx) && refrainIdx.has(b.idx)) return null;
    if (Math.abs(a.ayah - b.ayah) < CONFIG.sameSurahMinDistance) return null;
  }

  // 1. Exact Match (cross-Surah, >= 3 words)
  if (crossSurah && a.normWords.length >= 3 && a.fullNorm === b.fullNorm) {
    let idfSum = 0;
    for (const w of a.normWords) idfSum += idfMap.get(w) || 2.0;
    if (idfSum < 9.0) return null;
    const rawScore = 52 + idfSum * 1.4 + a.normWords.length * 2.5;
    return {
      type: 'exact',
      rawScore,
      score: Math.min(99, Math.round(rawScore)),
      spanA: [0, a.normWords.length - 1],
      spanB: [0, b.normWords.length - 1]
    };
  }

  // 2. Local Span Alignment for `diff` & `opening`
  const span = findBestLocalSpan(a, b, idfMap);
  const openLen = crossSurah ? commonOpeningLength(a, b) : 0;
  let openIdf = 0;
  for (let k = 0; k < openLen; k++) openIdf += idfMap.get(a.normWords[k]) || 2.0;

  // Check if qualifies as high-precision `diff` (memorizer trap with localized divergence)
  let diffCandidate = null;
  if (span) {
    const totalMatched = span.eqCount + span.highSimSub;
    const maxAllowedDiffs = Math.min(8, Math.max(4, Math.floor(span.eqCount * 0.45)));
    const hasLocalizedDiff = span.effectiveDiffs >= 1 && span.effectiveDiffs <= maxAllowedDiffs;
    const spanLenA = span.spanA[1] - span.spanA[0] + 1;
    const spanLenB = span.spanB[1] - span.spanB[0] + 1;
    const coversMost = (spanLenA >= a.normWords.length - 2 && spanLenB >= b.normWords.length - 2);

    // Require strong shared core + meaningful distinctiveness (anti-cliché)
    const strongCore =
      (span.eqCount >= 5 && span.idfSum >= 14.5) ||
      (span.eqCount >= 4 && span.idfSum >= 13.5 && (hasLocalizedDiff || coversMost || span.distinctWordCount >= 2)) ||
      (span.eqCount >= 3 && span.highSimSub >= 1 && span.idfSum >= 13.0 && span.distinctWordCount >= 2);

    // Also allow pure contiguous long overlap (>= 5 distinctive words across Surahs where verses diverge right outside the span!)
    const divergesOutside = (span.spanA[0] > 0 || span.spanA[1] < a.normWords.length - 1 || span.spanB[0] > 0 || span.spanB[1] < b.normWords.length - 1);
    const pureLongTrap = !hasLocalizedDiff && divergesOutside && (
      (span.eqCount >= 5 && span.idfSum >= 18.0 && span.distinctWordCount >= 2) ||
      (span.eqCount >= 4 && span.idfSum >= 16.5 && span.distinctWordCount >= 3 && crossSurah)
    );

    if ((strongCore && hasLocalizedDiff) || pureLongTrap) {
      // Check if an internal diff is a super-valuable subtle memorizer trap (1-word indel or high-sim letter diff)
      const subtleBonus = (span.highSimSub >= 1 ? 10 : 0) + ((span.delCount === 1 || span.insCount === 1) ? 8 : 0);
      const crossBonus = crossSurah ? 9 : 0;
      const densityRatio = totalMatched / Math.max(1, Math.max(spanLenA, spanLenB));
      if (densityRatio >= 0.56) {
        const rawScore = 18 + span.idfSum * 1.15 + span.eqCount * 2.2 + subtleBonus + crossBonus + span.secondaryBonus - (span.effectiveDiffs * 1.6);
        if (rawScore >= CONFIG.minScore) {
          let sA = span.spanA[0], eA = span.spanA[1], sB = span.spanB[0], eB = span.spanB[1];
          if (!hasLocalizedDiff) {
            if (eA + 1 < a.normWords.length && eB + 1 < b.normWords.length) {
              eA++; eB++;
            } else if (sA > 0 && sB > 0) {
              sA--; sB--;
            }
          }
          diffCandidate = {
            type: 'diff',
            rawScore,
            score: Math.min(98, Math.round(rawScore)),
            spanA: [sA, eA],
            spanB: [sB, eB]
          };
        }
      }
    }
  }

  // 3. Opening Similarity (`opening` — cross-Surah shared openings)
  let openingCandidate = null;
  if (crossSurah && openLen >= 3 && !isGenericOpeningPrefix(a.normWords, openLen)) {
    const validOpen = (openLen >= 4 && openIdf >= 11.5) || (openLen === 3 && openIdf >= 13.5);
    if (validOpen) {
      const openRaw = 20 + openIdf * 1.2 + openLen * 2.6;
      if (openRaw >= CONFIG.minScore) {
        openingCandidate = {
          type: 'opening',
          rawScore: openRaw,
          score: Math.min(92, Math.round(openRaw)),
          spanA: [0, Math.min(a.normWords.length - 1, openLen)],
          spanB: [0, Math.min(b.normWords.length - 1, openLen)]
        };
      }
    }
  }

  if (diffCandidate && openingCandidate) {
    if (diffCandidate.rawScore >= openingCandidate.rawScore - 4) return diffCandidate;
    return openingCandidate;
  }
  return diffCandidate || openingCandidate || null;
}

function buildRadar() {
  const t0 = Date.now();
  const { ayahs } = loadAyahs();
  const { idf } = computeWordIdf(ayahs);
  const refrainInfo = detectRefrains(ayahs);
  const candidates = buildCandidatePairs(ayahs, refrainInfo);

  const adj = Array.from({ length: ayahs.length }, () => []);
  const N = ayahs.length;

  for (const pairCode of candidates) {
    const i = Math.floor(pairCode / N);
    const j = pairCode % N;
    const a = ayahs[i];
    const b = ayahs[j];
    const match = evaluatePair(a, b, idf, refrainInfo.refrainIdx);
    if (!match) continue;

    adj[i].push({
      targetKey: b.key,
      type: match.type,
      rawScore: match.rawScore,
      score: match.score,
      spanA: match.spanA,
      spanB: match.spanB
    });
    adj[j].push({
      targetKey: a.key,
      type: match.type,
      rawScore: match.rawScore,
      score: match.score,
      spanA: match.spanB,
      spanB: match.spanA
    });
  }

  // Type tie-breaker priority: diff > exact > opening; sort by UNCLAMPED rawScore so strong twins never tie artificially
  const typeRank = { diff: 3, exact: 2, opening: 1 };
  const graph = {};
  let totalEdges = 0;
  let linkedAyahs = 0;
  const typeCounts = { diff: 0, opening: 0, exact: 0 };

  for (let i = 0; i < ayahs.length; i++) {
    const list = adj[i];
    if (!list.length) continue;
    list.sort((x, y) => (y.rawScore - x.rawScore) || ((typeRank[y.type] || 0) - (typeRank[x.type] || 0)) || x.targetKey.localeCompare(y.targetKey));

    // Keep top N unique targets (preferring Surah diversity when scores are close)
    const picked = [];
    const seenSurah = new Map();
    for (let k = 0; k < list.length && picked.length < CONFIG.maxLinksPerAyah; k++) {
      const item = list[k];
      const tSurah = Number(item.targetKey.split(':')[0]);
      const sc = seenSurah.get(tSurah) || 0;
      // Avoid flooding 1 ayah with 5 links from the same Surah unless scores are exceptional
      if (sc >= 2 && item.score < 70) continue;
      seenSurah.set(tSurah, sc + 1);
      picked.push(core.encodeRadarLink(item));
      typeCounts[item.type] = (typeCounts[item.type] || 0) + 1;
      totalEdges++;
    }
    if (picked.length) {
      graph[ayahs[i].key] = picked;
      linkedAyahs++;
    }
  }

  const payload = {
    v: 1,
    meta: {
      ayahs: ayahs.length,
      linkedAyahs,
      edges: totalEdges,
      maxPerAyah: CONFIG.maxLinksPerAyah,
      types: typeCounts
    },
    graph
  };

  const jsonStr = JSON.stringify(payload);
  fs.writeFileSync(OUTPUT_PATH, jsonStr, 'utf8');
  const elapsedMs = Date.now() - t0;
  const sizeKb = (Buffer.byteLength(jsonStr, 'utf8') / 1024).toFixed(1);

  console.log(`Built ${path.relative(ROOT, OUTPUT_PATH)} in ${elapsedMs}ms`);
  console.log(`  Size: ${sizeKb} KB | Linked Ayahs: ${linkedAyahs}/${ayahs.length} | Directed Edges: ${totalEdges}`);
  console.log(`  Types: diff=${typeCounts.diff}, opening=${typeCounts.opening}, exact=${typeCounts.exact}`);
  console.log(`  Refrains suppressed: ${refrainInfo.refrainIdx.size} ayah instances (${refrainInfo.duplicateRefrainIdx.size} repeat copies deduplicated)`);
}

if (require.main === module) {
  buildRadar();
}
