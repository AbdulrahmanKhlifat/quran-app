#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const MUSHAF_PATH = path.join(ROOT, 'data', 'mushaf-uthmani-604.json');
const QCF_PATH = path.join(ROOT, 'data', 'mushaf-qcf-v1-604.json');
const FONT_DIR = path.join(ROOT, 'fonts', 'qcf-v1');

const mushaf = JSON.parse(fs.readFileSync(MUSHAF_PATH, 'utf8'));
const qcf = JSON.parse(fs.readFileSync(QCF_PATH, 'utf8'));

let passedPages = 0;
let totalAyahsVerified = 0;
let totalWordGlyphs = 0;
let totalFontBytes = 0;
let validFonts = 0;
const errors = [];
const surahHeadersSeen = new Set();
const basmalasSeen = new Set();

for (let p = 1; p <= 604; p++) {
  const pageErrors = [];
  const pStr = String(p);
  const lines = qcf.pages?.[pStr];
  const localTuples = mushaf.pages?.[pStr] || [];
  const expectedKeys = localTuples.map(([s, a]) => `${s}:${a}`);

  // 1. Validate font file p{N}.woff2
  const fontPath = path.join(FONT_DIR, `p${p}.woff2`);
  if (!fs.existsSync(fontPath)) {
    pageErrors.push(`Page ${p}: missing font file fonts/qcf-v1/p${p}.woff2`);
  } else {
    const buf = fs.readFileSync(fontPath);
    totalFontBytes += buf.length;
    if (buf.length <= 10 * 1024 || buf.subarray(0, 4).toString('ascii') !== 'wOF2') {
      pageErrors.push(`Page ${p}: invalid woff2 font (size=${buf.length}, magic=${buf.subarray(0, 4).toString('ascii')})`);
    } else {
      validFonts++;
    }
  }

  // 2. Validate line structure
  if (!Array.isArray(lines) || !lines.length) {
    pageErrors.push(`Page ${p}: missing or empty lines array`);
    errors.push(...pageErrors);
    continue;
  }
  const expectedLines = (p === 1 || p === 2) ? 8 : 15;
  if (lines.length !== expectedLines) {
    pageErrors.push(`Page ${p}: expected ${expectedLines} lines, got ${lines.length}`);
  }

  const seenAyahOrder = [];
  const seenAyahSet = new Set();
  const wordGlyphCounts = new Map();
  const endGlyphCounts = new Map();
  let lastAyahKey = null;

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
        if (!Array.isArray(glyphs) || glyphs.some(g => typeof g !== 'string' || !g.length)) {
          pageErrors.push(`Page ${p} L${lineNum} (${ayahKey}): invalid wordGlyphsArray`);
        } else {
          totalWordGlyphs += glyphs.length;
          wordGlyphCounts.set(ayahKey, (wordGlyphCounts.get(ayahKey) || 0) + glyphs.length);
        }
        if (typeof endGlyph !== 'string') {
          pageErrors.push(`Page ${p} L${lineNum} (${ayahKey}): non-string endGlyph`);
        } else if (glyphs.length === 0 && endGlyph.length === 0) {
          pageErrors.push(`Page ${p} L${lineNum} (${ayahKey}): empty segment with no glyphs and no endGlyph`);
        }
        if (ayahKey !== lastAyahKey) {
          if (seenAyahSet.has(ayahKey)) {
            pageErrors.push(`Page ${p} L${lineNum}: non-contiguous duplicate ayah ${ayahKey}`);
          } else {
            seenAyahSet.add(ayahKey);
            seenAyahOrder.push(ayahKey);
          }
          lastAyahKey = ayahKey;
        }
        if (endGlyph.length > 0) {
          endGlyphCounts.set(ayahKey, (endGlyphCounts.get(ayahKey) || 0) + 1);
        }
      }
    } else {
      pageErrors.push(`Page ${p} L${lineNum}: unknown line type "${type}"`);
    }
  }

  // 3. Exact ayah presence, ordering, and 1 endGlyph per ayah
  if (seenAyahOrder.length !== expectedKeys.length) {
    pageErrors.push(`Page ${p}: ayah count mismatch (got ${seenAyahOrder.length}, expected ${expectedKeys.length})`);
  } else {
    for (let i = 0; i < expectedKeys.length; i++) {
      if (seenAyahOrder[i] !== expectedKeys[i]) {
        pageErrors.push(`Page ${p}: ayah order mismatch at #${i} (got ${seenAyahOrder[i]}, expected ${expectedKeys[i]})`);
        break;
      }
      const wc = wordGlyphCounts.get(expectedKeys[i]) || 0;
      if (wc < 1) {
        pageErrors.push(`Page ${p} ${expectedKeys[i]}: ayah has 0 word glyphs`);
      }
      const ec = endGlyphCounts.get(expectedKeys[i]) || 0;
      if (ec !== 1) {
        pageErrors.push(`Page ${p} ${expectedKeys[i]}: expected 1 non-empty endGlyph, got ${ec}`);
      }
    }
    totalAyahsVerified += seenAyahOrder.length;
  }

  if (pageErrors.length === 0) passedPages++;
  else errors.push(...pageErrors);
}

if (surahHeadersSeen.size !== 114) {
  errors.push(`Expected 114 Surah headers, found ${surahHeadersSeen.size}`);
}
if (basmalasSeen.size !== 112) {
  errors.push(`Expected 112 Basmala lines, found ${basmalasSeen.size}`);
}

const jsonBytes = fs.statSync(QCF_PATH).size;
console.log('=======================================================');
console.log('  KFGQPC QCF V1 (1405H) VERIFICATION REPORT');
console.log('=======================================================');
console.log(`JSON Map Size   : ${(jsonBytes / 1024).toFixed(1)} KB (${jsonBytes} bytes)`);
console.log(`Fonts Validated : ${validFonts} / 604 (wOF2, > 10 KB)`);
console.log(`Fonts Total     : ${(totalFontBytes / (1024 * 1024)).toFixed(2)} MB (avg ${(totalFontBytes / 604 / 1024).toFixed(1)} KB/page)`);
console.log(`Pages Verified  : ${passedPages} / 604`);
console.log(`Ayahs Verified  : ${totalAyahsVerified} / 6236`);
console.log(`Word Glyphs     : ${totalWordGlyphs}`);
console.log(`Surah Headers   : ${surahHeadersSeen.size} / 114`);
console.log(`Basmala Lines   : ${basmalasSeen.size} / 112`);
console.log(`Total Errors    : ${errors.length}`);

if (errors.length) {
  console.error('\nERRORS (first 25):');
  errors.slice(0, 25).forEach(e => console.error('  -', e));
}

// Print page 578 line structure (line numbers + ayah ranges per line)
console.log('\n--- PAGE 578 STRUCTURE (QCF V1 1405H) ---');
const lines578 = qcf.pages['578'] || [];
lines578.forEach((line, idx) => {
  const ln = `L${String(idx + 1).padStart(2, '0')}`;
  const [type, payload] = line;
  if (type === 's') {
    console.log(`  ${ln}: [SURAH HEADER #${payload}]`);
  } else if (type === 'b') {
    console.log(`  ${ln}: [BASMALA — Surah #${payload}]`);
  } else {
    const desc = payload.map(([key, glyphs, endG]) => `${key}(${glyphs.length}w${endG ? '+end' : ''})`).join(' · ');
    console.log(`  ${ln}${type === 'c' ? ' [CENTERED]' : ''}: ${desc}`);
  }
});

if (errors.length > 0 || passedPages !== 604 || validFonts !== 604) {
  process.exit(1);
}
