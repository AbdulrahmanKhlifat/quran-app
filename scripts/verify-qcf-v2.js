#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const MUSHAF_PATH = path.join(ROOT, 'data', 'mushaf-uthmani-604.json');
const QCF_PATH = path.join(ROOT, 'data', 'mushaf-qcf-v2-604.json');

const mushaf = JSON.parse(fs.readFileSync(MUSHAF_PATH, 'utf8'));
const qcf = JSON.parse(fs.readFileSync(QCF_PATH, 'utf8'));

// Canonical global order & page map of all 6,236 ayahs in local mushaf-uthmani-604.json
const canonicalKeys = [];
const uthmaniPageByKey = new Map();
for (let p = 1; p <= 604; p++) {
  for (const [s, a] of (mushaf.pages?.[String(p)] || [])) {
    const k = `${s}:${a}`;
    canonicalKeys.push(k);
    if (!uthmaniPageByKey.has(k)) uthmaniPageByKey.set(k, p);
  }
}

const qcfPageByKey = new Map();

let passedPages = 0;
let totalWordGlyphs = 0;
const errors = [];
const surahHeadersSeen = new Set();
const basmalasSeen = new Set();
const globalAyahOrder = [];
const globalAyahSet = new Set();
const globalWordCounts = new Map();
const globalEndCounts = new Map();
let lastGlobalKey = null;

for (let p = 1; p <= 604; p++) {
  const pageErrors = [];
  const pStr = String(p);
  const lines = qcf.pages?.[pStr];

  if (!Array.isArray(lines) || !lines.length) {
    errors.push(`Page ${p}: missing or empty lines array`);
    continue;
  }
  const expectedLines = (p === 1 || p === 2) ? 8 : 15;
  if (lines.length !== expectedLines) {
    pageErrors.push(`Page ${p}: expected ${expectedLines} lines, got ${lines.length}`);
  }

  for (let li = 0; li < lines.length; li++) {
    const lineNum = li + 1;
    const line = lines[li];
    if (!Array.isArray(line) || line.length < 2) {
      pageErrors.push(`Page ${p} L${lineNum}: malformed line tuple`);
      continue;
    }
    const [type, payload] = line;
    if (type === 's') {
      if (!Number.isInteger(payload) || payload < 1 || payload > 114) {
        pageErrors.push(`Page ${p} L${lineNum}: invalid surah header ${payload}`);
      } else {
        surahHeadersSeen.add(payload);
      }
    } else if (type === 'b') {
      if (!Number.isInteger(payload) || payload < 2 || payload > 114 || payload === 9) {
        pageErrors.push(`Page ${p} L${lineNum}: invalid basmala ${payload}`);
      } else {
        basmalasSeen.add(payload);
      }
    } else if (type === 'a' || type === 'c') {
      if (!Array.isArray(payload) || !payload.length) {
        pageErrors.push(`Page ${p} L${lineNum}: empty segments array`);
        continue;
      }
      for (const seg of payload) {
        if (!Array.isArray(seg) || seg.length !== 3) {
          pageErrors.push(`Page ${p} L${lineNum}: malformed segment`);
          continue;
        }
        const [ayahKey, glyphs, endGlyph] = seg;
        if (typeof ayahKey !== 'string' || !/^\d+:\d+$/.test(ayahKey)) {
          pageErrors.push(`Page ${p} L${lineNum}: invalid ayahKey "${ayahKey}"`);
          continue;
        }
        if (!qcfPageByKey.has(ayahKey)) qcfPageByKey.set(ayahKey, p);
        if (!Array.isArray(glyphs) || glyphs.some(g => typeof g !== 'string' || !g.length)) {
          pageErrors.push(`Page ${p} L${lineNum} (${ayahKey}): invalid wordGlyphsArray`);
        } else {
          totalWordGlyphs += glyphs.length;
          globalWordCounts.set(ayahKey, (globalWordCounts.get(ayahKey) || 0) + glyphs.length);
        }
        if (typeof endGlyph !== 'string') {
          pageErrors.push(`Page ${p} L${lineNum} (${ayahKey}): non-string endGlyph`);
        } else if (glyphs.length === 0 && endGlyph.length === 0) {
          pageErrors.push(`Page ${p} L${lineNum} (${ayahKey}): empty segment with no glyphs and no endGlyph`);
        }
        if (ayahKey !== lastGlobalKey) {
          if (globalAyahSet.has(ayahKey)) {
            pageErrors.push(`Page ${p} L${lineNum}: non-contiguous duplicate ayah ${ayahKey}`);
          } else {
            globalAyahSet.add(ayahKey);
            globalAyahOrder.push(ayahKey);
          }
          lastGlobalKey = ayahKey;
        }
        if (endGlyph.length > 0) {
          globalEndCounts.set(ayahKey, (globalEndCounts.get(ayahKey) || 0) + 1);
        }
      }
    } else {
      pageErrors.push(`Page ${p} L${lineNum}: unknown line type "${type}"`);
    }
  }

  if (pageErrors.length === 0) passedPages++;
  else errors.push(...pageErrors);
}

// Verify exact canonical order & counts across all 6,236 ayahs
if (globalAyahOrder.length !== canonicalKeys.length) {
  errors.push(`Global ayah count mismatch (got ${globalAyahOrder.length}, expected ${canonicalKeys.length})`);
} else {
  for (let i = 0; i < canonicalKeys.length; i++) {
    const k = canonicalKeys[i];
    if (globalAyahOrder[i] !== k) {
      errors.push(`Global ayah order mismatch at #${i} (got ${globalAyahOrder[i]}, expected ${k})`);
      break;
    }
    if ((globalWordCounts.get(k) || 0) < 1) errors.push(`${k}: 0 word glyphs`);
    if ((globalEndCounts.get(k) || 0) !== 1) errors.push(`${k}: expected 1 endGlyph, got ${globalEndCounts.get(k) || 0}`);
  }
}

if (surahHeadersSeen.size !== 114) errors.push(`Expected 114 Surah headers, found ${surahHeadersSeen.size}`);
if (basmalasSeen.size !== 112) errors.push(`Expected 112 Basmala lines, found ${basmalasSeen.size}`);

// Page-agreement / boundary-mapping audit between QCF V2 (1441H) and Uthmani (Tanzil) page maps
let exactPageMatches = 0;
let onePageBoundaryShifts = 0;
const largePageDrifts = [];
for (const k of canonicalKeys) {
  const qp = qcfPageByKey.get(k);
  const up = uthmaniPageByKey.get(k);
  if (!Number.isInteger(qp) || qp < 1 || qp > 604) {
    errors.push(`Page map: ${k} missing valid QCF V2 page (${qp})`);
  } else if (!Number.isInteger(up) || up < 1 || up > 604) {
    errors.push(`Page map: ${k} missing valid Uthmani page (${up})`);
  } else if (qp === up) {
    exactPageMatches++;
  } else if (Math.abs(qp - up) === 1) {
    onePageBoundaryShifts++;
  } else {
    largePageDrifts.push(`${k} (QCF p.${qp} vs Uthmani p.${up})`);
    errors.push(`Page map drift > 1 page: ${k} (QCF p.${qp} vs Uthmani p.${up})`);
  }
}
if (qcfPageByKey.get('5:90') !== 122) errors.push(`Expected 5:90 on QCF V2 p.122, got p.${qcfPageByKey.get('5:90')}`);
if (qcfPageByKey.get('94:5') !== 597) errors.push(`Expected 94:5 on QCF V2 p.597, got p.${qcfPageByKey.get('94:5')}`);

const jsonBytes = fs.statSync(QCF_PATH).size;
console.log('=======================================================');
console.log('  KFGQPC QCF V2 (1441H) VERIFICATION REPORT');
console.log('=======================================================');
console.log(`JSON Map Size   : ${(jsonBytes / 1024).toFixed(1)} KB (${jsonBytes} bytes)`);
console.log(`Pages Verified  : ${passedPages} / 604`);
console.log(`Ayahs Verified  : ${globalAyahOrder.length} / 6236`);
console.log(`Word Glyphs     : ${totalWordGlyphs}`);
console.log(`Surah Headers   : ${surahHeadersSeen.size} / 114`);
console.log(`Basmala Lines   : ${basmalasSeen.size} / 112`);
console.log(`Page Agreement  : ${exactPageMatches} exact · ${onePageBoundaryShifts} ±1-page 1441H shifts · ${largePageDrifts.length} >1-page drifts`);
console.log(`Key Spot Checks : 5:90 -> QCF p.${qcfPageByKey.get('5:90')} (Uthmani p.${uthmaniPageByKey.get('5:90')}) · 94:5 -> QCF p.${qcfPageByKey.get('94:5')} (Uthmani p.${uthmaniPageByKey.get('94:5')})`);
console.log(`Total Errors    : ${errors.length}`);

if (errors.length) {
  console.error('\nERRORS (first 25):');
  errors.slice(0, 25).forEach(e => console.error('  -', e));
}

console.log('\n--- PAGE 578 STRUCTURE (QCF V2 1441H) ---');
(qcf.pages['578'] || []).forEach((line, idx) => {
  const ln = `L${String(idx + 1).padStart(2, '0')}`;
  const [type, payload] = line;
  if (type === 's') console.log(`  ${ln}: [SURAH HEADER #${payload}]`);
  else if (type === 'b') console.log(`  ${ln}: [BASMALA — Surah #${payload}]`);
  else {
    const desc = payload.map(([key, glyphs, endG]) => `${key}(${glyphs.length}w${endG ? '+end' : ''})`).join(' · ');
    console.log(`  ${ln}${type === 'c' ? ' [CENTERED]' : ''}: ${desc}`);
  }
});

if (errors.length > 0 || passedPages !== 604) {
  process.exit(1);
}
