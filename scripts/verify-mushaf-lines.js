#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const core = require('../js/mutashabihat-core');

const ROOT = path.join(__dirname, '..');
const MUSHAF_PATH = path.join(ROOT, 'data', 'mushaf-uthmani-604.json');
const LINES_PATH = path.join(ROOT, 'data', 'mushaf-lines-604.json');

const mushaf = JSON.parse(fs.readFileSync(MUSHAF_PATH, 'utf8'));
const linesData = JSON.parse(fs.readFileSync(LINES_PATH, 'utf8'));

let passedPages = 0;
let totalWordsVerified = 0;
let totalAyahsVerified = 0;
const errors = [];
const surahHeadersSeen = new Set();
const basmalasSeen = new Set();

for (let p = 1; p <= 604; p++) {
  const pageErrors = [];
  const pStr = String(p);
  const lines = linesData.pages?.[pStr];
  const localTuples = mushaf.pages?.[pStr] || [];

  if (!Array.isArray(lines) || lines.length === 0) {
    errors.push(`Page ${p}: missing or empty lines array`);
    continue;
  }

  // 1. Line count & bounds checks
  const expectedLines = (p === 1 || p === 2) ? 8 : 15;
  if (lines.length !== expectedLines) {
    pageErrors.push(`Page ${p}: expected ${expectedLines} lines, got ${lines.length}`);
  }

  // Pre-tokenize local ayahs on this page
  const localAyahs = localTuples.map(([s, a, txt]) => ({
    surah: s,
    ayah: a,
    key: `${s}:${a}`,
    rawWords: core.tokenizeAyah(txt, s, a).rawWords
  }));

  const reconstructed = localAyahs.map(() => []);

  for (let li = 0; li < lines.length; li++) {
    const lineNum = li + 1;
    const line = lines[li];
    if (!Array.isArray(line) || line.length < 2) {
      pageErrors.push(`Page ${p} line ${lineNum}: malformed line tuple`);
      continue;
    }
    const [type, payload] = line;

    if (type === 's') {
      if (!Number.isInteger(payload) || payload < 1 || payload > 114) {
        pageErrors.push(`Page ${p} line ${lineNum}: invalid surah header ${payload}`);
      } else {
        surahHeadersSeen.add(payload);
      }
    } else if (type === 'b') {
      if (!Number.isInteger(payload) || payload < 2 || payload > 114 || payload === 9) {
        pageErrors.push(`Page ${p} line ${lineNum}: invalid basmala surah ${payload}`);
      } else {
        basmalasSeen.add(payload);
      }
    } else if (type === 'a' || type === 'c') {
      if (!Array.isArray(payload) || !payload.length) {
        pageErrors.push(`Page ${p} line ${lineNum}: empty ayah segments`);
        continue;
      }
      for (const seg of payload) {
        if (!Array.isArray(seg) || seg.length !== 3) {
          pageErrors.push(`Page ${p} line ${lineNum}: malformed segment ${JSON.stringify(seg)}`);
          continue;
        }
        const [ayahIdx, startIdx, endIdx] = seg;
        const rec = localAyahs[ayahIdx];
        if (!rec) {
          pageErrors.push(`Page ${p} line ${lineNum}: out-of-bounds ayahIdx ${ayahIdx}`);
          continue;
        }
        if (!Number.isInteger(startIdx) || !Number.isInteger(endIdx) || startIdx < 0 || endIdx <= startIdx || endIdx > rec.rawWords.length) {
          pageErrors.push(`Page ${p} line ${lineNum}: out-of-bounds word slice [${startIdx}, ${endIdx}) for ${rec.key} (len=${rec.rawWords.length})`);
          continue;
        }
        const arr = reconstructed[ayahIdx];
        for (let wi = startIdx; wi < endIdx; wi++) {
          arr.push(wi);
        }
      }
    } else {
      pageErrors.push(`Page ${p} line ${lineNum}: unknown line type "${type}"`);
    }
  }

  // 2. Verify 100.00% word-for-word reconstruction for every ayah on this page
  for (let ai = 0; ai < localAyahs.length; ai++) {
    const rec = localAyahs[ai];
    const idxs = reconstructed[ai];
    totalAyahsVerified++;
    if (idxs.length !== rec.rawWords.length) {
      pageErrors.push(`Page ${p} ${rec.key}: word count mismatch (got ${idxs.length}, expected ${rec.rawWords.length})`);
      continue;
    }
    let ok = true;
    for (let wi = 0; wi < rec.rawWords.length; wi++) {
      if (idxs[wi] !== wi) {
        pageErrors.push(`Page ${p} ${rec.key}: word index mismatch at pos ${wi} (got ${idxs[wi]})`);
        ok = false;
        break;
      }
    }
    if (ok) {
      const joinedOriginal = rec.rawWords.join(' ');
      const joinedRebuilt = idxs.map(wi => rec.rawWords[wi]).join(' ');
      if (joinedOriginal !== joinedRebuilt) {
        pageErrors.push(`Page ${p} ${rec.key}: text reconstruction mismatch`);
      }
      totalWordsVerified += rec.rawWords.length;
    }
  }

  if (pageErrors.length === 0) passedPages++;
  else errors.push(...pageErrors);
}

if (surahHeadersSeen.size !== 114) {
  errors.push(`Expected 114 Surah header lines, found ${surahHeadersSeen.size}`);
}
if (basmalasSeen.size !== 112) {
  errors.push(`Expected 112 Basmala lines (all except 1 & 9), found ${basmalasSeen.size}`);
}

const fileBytes = fs.statSync(LINES_PATH).size;
console.log('=======================================================');
console.log('  MADINAH 15-LINE MUSHAF LAYOUT VERIFICATION REPORT');
console.log('=======================================================');
console.log(`File Size       : ${(fileBytes / 1024).toFixed(1)} KB (${fileBytes} bytes)`);
console.log(`Pages Verified  : ${passedPages} / 604`);
console.log(`Ayahs Verified  : ${totalAyahsVerified} / 6236`);
console.log(`Words Verified  : ${totalWordsVerified}`);
console.log(`Surah Headers   : ${surahHeadersSeen.size} / 114`);
console.log(`Basmala Lines   : ${basmalasSeen.size} / 112`);
console.log(`Total Errors    : ${errors.length}`);

if (errors.length) {
  console.error('\nERRORS (first 20):');
  errors.slice(0, 20).forEach(e => console.error('  -', e));
}

// 3. Spot-check & print line-by-line reconstruction for pages 1, 2, 200, 578, 604
function printPage(p) {
  const localAyahs = mushaf.pages[String(p)].map(([s, a, txt]) => ({
    surah: s,
    ayah: a,
    rawWords: core.tokenizeAyah(txt, s, a).rawWords
  }));
  const lines = linesData.pages[String(p)];
  console.log(`\n--- PAGE ${p} (${lines.length} lines) ---`);
  for (let li = 0; li < lines.length; li++) {
    const ln = li + 1;
    const [type, payload] = lines[li];
    const cTag = type === 'c' ? ' [CENTERED]' : '';
    if (type === 's') {
      console.log(`  L${String(ln).padStart(2, '0')}: [SURAH HEADER #${payload}]`);
    } else if (type === 'b') {
      console.log(`  L${String(ln).padStart(2, '0')}: [BASMALA — Surah #${payload}]`);
    } else {
      const txt = payload.map(([ai, s, e]) => {
        const rec = localAyahs[ai];
        const words = rec.rawWords.slice(s, e).join(' ');
        const endMark = (e === rec.rawWords.length) ? ` (${rec.ayah})` : '';
        return words + endMark;
      }).join(' ');
      console.log(`  L${String(ln).padStart(2, '0')}${cTag}: ${txt}`);
    }
  }
}

for (const p of [1, 2, 200, 578, 604]) {
  printPage(p);
}

if (errors.length > 0 || passedPages !== 604) {
  process.exit(1);
}
