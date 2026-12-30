#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const core = require('../js/mutashabihat-core');

const ROOT = path.join(__dirname, '..');
const MUSHAF_PATH = path.join(ROOT, 'data', 'mushaf-uthmani-604.json');
const RADAR_PATH = path.join(ROOT, 'data', 'mutashabihat-radar.json');

const GOLDEN_PAIRS = [
  { a: '2:35', b: '7:19', label: 'اسكن أنت وزوجك الجنة (وكلا / فكلا)' },
  { a: '2:58', b: '7:161', label: 'ادخلوا / اسكنوا هذه القرية' },
  { a: '2:65', b: '7:166', label: 'كونوا قردة خاسئين' },
  { a: '9:100', b: '9:72', label: 'تجري تحتها الأنهار vs تجري من تحتها الأنهار' },
  { a: '2:173', b: '16:115', label: 'إنما حرم عليكم الميتة...' },
  { a: '2:126', b: '14:35', label: 'رب اجعل هذا بلداً آمناً vs البلد آمناً' },
  { a: '6:151', b: '17:31', label: 'نحن نرزقكم وإياهم vs نرزقهم وإياكم' },
  { a: '3:182', b: '8:51', label: 'ذلك بما قدمت أيديكم (تطابق)' },
  { a: '3:182', b: '22:10', label: 'ذلك بما قدمت أيديكم / يداك' },
  { a: '20:22', b: '27:12', label: 'يدك إلى جناحك / في جيبك (طه ↔ النمل)' },
  { a: '27:12', b: '28:32', label: 'أدخل / اسلك يدك في جيبك (النمل ↔ القصص)' },
  { a: '2:25', b: '2:82', label: 'البقرة 2:25 ↔ 2:82' },
  { a: '3:136', b: '29:58', label: 'ونعم أجر العاملين (آل عمران ↔ العنكبوت)' },
  { a: '7:107', b: '26:32', label: 'فألقى عصاه فإذا هي ثعبان مبين (تطابق)' },
  { a: '2:170', b: '31:21', label: 'بل نتبع ما ألفينا / وجدنا عليه آباءنا' },
  { a: '4:135', b: '5:8', label: 'كونوا قوامين بالقسط / لله' }
];

function loadMushafMap() {
  const raw = JSON.parse(fs.readFileSync(MUSHAF_PATH, 'utf8'));
  const pages = raw.pages || raw;
  const list = [];
  const byKey = new Map();
  for (let p = 1; p <= 604; p++) {
    const tuples = pages[String(p)];
    if (!Array.isArray(tuples)) continue;
    for (const [surah, ayah, text] of tuples) {
      const key = `${surah}:${ayah}`;
      const tok = core.tokenizeAyah(text, surah, ayah);
      const rec = { idx: list.length, key, surah, ayah, page: p, rawWords: tok.rawWords, normWords: tok.normWords };
      list.push(rec);
      byKey.set(key, rec);
    }
  }
  return { list, byKey };
}

function formatLetterSpans(spans) {
  return spans.map(s => (s.diff ? `<${s.text}>` : s.text)).join('');
}

function formatDiffSummary(rawWordsA, rawWordsB, spanA, spanB) {
  const sliceA = rawWordsA.slice(spanA[0], spanA[1] + 1);
  const sliceB = rawWordsB.slice(spanB[0], spanB[1] + 1);
  const diff = core.computeAyahDiff(sliceA, sliceB);
  const parts = [];
  for (const op of diff.ops) {
    if (op.op === 'eq') {
      parts.push(op.rawA);
    } else if (op.op === 'sub') {
      if (op.letterDiff) {
        parts.push(`[${formatLetterSpans(op.letterDiff.a)} ⇄ ${formatLetterSpans(op.letterDiff.b)}]`);
      } else {
        parts.push(`[${op.rawA} ⇄ ${op.rawB}]`);
      }
    } else if (op.op === 'del') {
      parts.push(`[-${op.rawA}]`);
    } else if (op.op === 'ins') {
      parts.push(`[+${op.rawB}]`);
    }
  }
  return { text: parts.join(' '), stats: diff.stats };
}

function nextAyahSnippet(list, rec) {
  const nxt = list[rec.idx + 1];
  if (!nxt || nxt.surah !== rec.surah) return '(نهاية السورة)';
  return nxt.rawWords.slice(0, 4).join(' ') + '…';
}

function runEval() {
  const radarStr = fs.readFileSync(RADAR_PATH, 'utf8');
  const radar = JSON.parse(radarStr);
  const { list, byKey } = loadMushafMap();

  const graph = radar.graph || {};
  const sizeKb = (Buffer.byteLength(radarStr, 'utf8') / 1024).toFixed(1);
  const uniquePairs = new Set();
  const typeDist = { diff: 0, opening: 0, exact: 0 };
  let maxPerAyah = 0;
  let totalDirected = 0;

  for (const [k, rawLinks] of Object.entries(graph)) {
    const links = core.decodeRadarLinks(rawLinks);
    if (links.length > maxPerAyah) maxPerAyah = links.length;
    totalDirected += links.length;
    for (const ln of links) {
      const pairKey = k < ln.targetKey ? `${k}|${ln.targetKey}` : `${ln.targetKey}|${k}`;
      if (!uniquePairs.has(pairKey)) {
        uniquePairs.add(pairKey);
        typeDist[ln.type] = (typeDist[ln.type] || 0) + 1;
      }
    }
  }

  console.log('===========================================================');
  console.log('  MUTASHABIHAT RADAR — GOLDEN ACCURACY & PRECISION REPORT');
  console.log('===========================================================');
  console.log(`File Size       : ${sizeKb} KB`);
  console.log(`Linked Ayahs    : ${Object.keys(graph).length} / ${list.length}`);
  console.log(`Unique Pairs    : ${uniquePairs.size} (Directed edges: ${totalDirected})`);
  console.log(`Type Breakdown  : diff=${typeDist.diff}, opening=${typeDist.opening}, exact=${typeDist.exact}`);
  console.log(`Max Links/Ayah  : ${maxPerAyah}`);
  console.log('');

  // 1. Recall on Classic Golden Pairs
  console.log('--- 1. GOLDEN RECALL CHECK (16 Pairs / 15 Classic Groups) ---');
  let hits = 0;
  for (const g of GOLDEN_PAIRS) {
    const linksA = core.decodeRadarLinks(graph[g.a] || []);
    const linksB = core.decodeRadarLinks(graph[g.b] || []);
    const fwd = linksA.find(x => x.targetKey === g.b);
    const rev = linksB.find(x => x.targetKey === g.a);
    const found = fwd || (rev ? { targetKey: g.b, type: rev.type, score: rev.score, spanA: rev.spanB, spanB: rev.spanA } : null);
    const recA = byKey.get(g.a);
    const recB = byKey.get(g.b);

    if (found) {
      hits++;
      const dirFlag = fwd && rev ? '⇄' : (fwd ? '→' : '←');
      console.log(`PASS [${found.type.toUpperCase()} s=${found.score} ${dirFlag}] ${g.a} ↔ ${g.b} — ${g.label}`);
      if (found.type === 'exact') {
        console.log(`     Exact: ${recA.rawWords.join(' ')}`);
        console.log(`     Next (${g.a}): ${nextAyahSnippet(list, recA)} | Next (${g.b}): ${nextAyahSnippet(list, recB)}`);
      } else {
        const d = formatDiffSummary(recA.rawWords, recB.rawWords, found.spanA, found.spanB);
        console.log(`     Diff : ${d.text}`);
      }
    } else {
      console.log(`MISS [----] ${g.a} ↔ ${g.b} — ${g.label}`);
      console.log(`     ${g.a} top links: ${linksA.map(x => `${x.targetKey}(${x.type}:${x.score})`).join(', ') || 'none'}`);
      console.log(`     ${g.b} top links: ${linksB.map(x => `${x.targetKey}(${x.type}:${x.score})`).join(', ') || 'none'}`);
    }
  }
  console.log(`\nGolden Recall: ${hits}/${GOLDEN_PAIRS.length} (${Math.round((hits / GOLDEN_PAIRS.length) * 100)}%)\n`);

  // 2. Precision / Anti-Noise Refrain Check
  console.log('--- 2. ANTI-NOISE REFRAIN CHECK ---');
  const arRahmanKey = byKey.get('55:13').normWords.join(' ');
  const arRahmanRefrains = list.filter(x => x.surah === 55 && x.normWords.join(' ') === arRahmanKey);
  const arRahmanLinks = arRahmanRefrains.reduce((acc, x) => acc + (graph[x.key]?.length || 0), 0);
  const mursalatKey = byKey.get('77:15').normWords.join(' ');
  const mursalatRefrains = list.filter(x => x.surah === 77 && x.normWords.join(' ') === mursalatKey);
  const mursalatLinks = mursalatRefrains.reduce((acc, x) => acc + (graph[x.key]?.length || 0), 0);
  const shuaraKey = byKey.get('26:8').normWords.join(' ');
  const shuaraRefrains = list.filter(x => x.surah === 26 && x.normWords.join(' ') === shuaraKey);
  const shuaraLinks = shuaraRefrains.reduce((acc, x) => acc + (graph[x.key]?.length || 0), 0);
  console.log(`Surah Ar-Rahman refrains (${arRahmanRefrains.length} ayahs): total links = ${arRahmanLinks} (expected 0)`);
  console.log(`Surah Al-Mursalat refrains (${mursalatRefrains.length} ayahs): total links = ${mursalatLinks} (expected 0)`);
  console.log(`Surah Ash-Shu'ara refrains (${shuaraRefrains.length} ayahs): total links = ${shuaraLinks} (expected 0)`);
  console.log('');

  // 3. 10 Deterministic Pseudo-Random Sample Pairs Across the Graph
  console.log('--- 3. 10 RANDOM SAMPLE PAIRS FOR PRECISION INSPECTION ---');
  const allEdges = [];
  for (const [k, rawLinks] of Object.entries(graph)) {
    for (const ln of core.decodeRadarLinks(rawLinks)) {
      if (k < ln.targetKey) allEdges.push({ a: k, b: ln.targetKey, ...ln });
    }
  }
  let seed = 421337;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x100000000; };
  for (let s = 1; s <= 10 && allEdges.length > 0; s++) {
    const idx = Math.floor(rand() * allEdges.length);
    const e = allEdges.splice(idx, 1)[0];
    const recA = byKey.get(e.a);
    const recB = byKey.get(e.b);
    const d = formatDiffSummary(recA.rawWords, recB.rawWords, e.spanA, e.spanB);
    console.log(`${String(s).padStart(2, ' ')}. [${e.type.toUpperCase()} s=${e.score}] ${e.a} ↔ ${e.b}`);
    console.log(`    ${d.text}`);
  }
}

if (require.main === module) {
  runEval();
}
