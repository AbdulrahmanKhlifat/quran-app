#!/usr/bin/env node
/**
 * One-time build & validation script for the bundled 604-page Tanzil Uthmani Mushaf JSON.
 * Usage: node scripts/build-mushaf-data.mjs
 *
 * Source: Tanzil Project (CC BY 3.0) via AlQuran Cloud (`quran-uthmani`).
 * Text is preserved 100% verbatim in accordance with Tanzil's Terms of Use.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_PATH = path.join(ROOT, 'data', 'mushaf-uthmani-604.json');
const API_URL = 'https://api.alquran.cloud/v1/quran/quran-uthmani';

// Load canonical SURAHS & JUZ_STARTS from data.js so we validate against the app's exact tables
function loadAppTables() {
  const src = fs.readFileSync(path.join(ROOT, 'data.js'), 'utf8');
  const ctx = vm.createContext({});
  vm.runInContext(src + '\nthis.__out = { SURAHS, JUZ_STARTS, JUZS };', ctx);
  return ctx.__out;
}

function assert(cond, msg) {
  if (!cond) throw new Error(`Validation failed: ${msg}`);
}

async function main() {
  const { SURAHS, JUZ_STARTS } = loadAppTables();

  console.log(`Fetching verbatim Tanzil Uthmani edition from ${API_URL} ...`);
  const res = await fetch(API_URL, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching Quran edition`);
  const json = await res.json();
  const surahs = json?.data?.surahs;
  assert(Array.isArray(surahs) && surahs.length === 114, `Expected 114 surahs, got ${surahs?.length}`);

  const pages = Object.create(null);
  for (let p = 1; p <= 604; p++) pages[String(p)] = [];

  let totalAyahs = 0;
  const surahBounds = new Map();
  const juzFirstPage = new Map();

  for (const s of surahs) {
    const sNum = Number(s.number);
    assert(Number.isInteger(sNum) && sNum >= 1 && sNum <= 114, `Invalid surah number: ${sNum}`);
    assert(Array.isArray(s.ayahs) && s.ayahs.length > 0, `Surah ${sNum} has no ayahs`);

    for (const a of s.ayahs) {
      const aNum = Number(a.numberInSurah);
      const pNum = Number(a.page);
      const juz = Number(a.juz);
      const hizbQ = Number(a.hizbQuarter);
      const text = String(a.text || '').trim();

      assert(Number.isInteger(pNum) && pNum >= 1 && pNum <= 604, `Invalid page ${pNum} at ${sNum}:${aNum}`);
      assert(Number.isInteger(aNum) && aNum >= 1, `Invalid ayah ${aNum} in surah ${sNum}`);
      assert(Number.isInteger(juz) && juz >= 1 && juz <= 30, `Invalid juz ${juz} at ${sNum}:${aNum}`);
      assert(text.length > 0, `Empty text at ${sNum}:${aNum}`);

      // Tuple format: [surah, ayah, verbatimText, juz, hizbQuarter]
      pages[String(pNum)].push([sNum, aNum, text, juz, hizbQ]);
      totalAyahs++;

      if (!surahBounds.has(sNum)) surahBounds.set(sNum, { start: pNum, end: pNum });
      else {
        const b = surahBounds.get(sNum);
        b.start = Math.min(b.start, pNum);
        b.end = Math.max(b.end, pNum);
      }

      if (!juzFirstPage.has(juz)) juzFirstPage.set(juz, pNum);
      else juzFirstPage.set(juz, Math.min(juzFirstPage.get(juz), pNum));
    }
  }

  // Strict verification checks
  assert(totalAyahs === 6236, `Expected 6236 ayahs, got ${totalAyahs}`);
  assert(surahBounds.size === 114, `Expected 114 surahs indexed, got ${surahBounds.size}`);

  for (let p = 1; p <= 604; p++) {
    assert(pages[String(p)].length > 0, `Page ${p} has 0 ayahs`);
  }

  // Validate Surah start/end pages match data.js SURAHS table
  for (const s of SURAHS) {
    const b = surahBounds.get(s.id);
    assert(b, `Missing surah ${s.id} (${s.name})`);
    assert(
      b.start === s.start && b.end === s.end,
      `Surah ${s.id} (${s.name}) page mismatch: expected ${s.start}-${s.end}, got ${b.start}-${b.end}`
    );
  }

  // Validate exact Juz boundaries match data.js JUZ_STARTS (including Juz 7 = 121, Juz 11 = 201)
  assert(juzFirstPage.size === 30, `Expected 30 juzs, got ${juzFirstPage.size}`);
  for (let j = 1; j <= 30; j++) {
    const expectedStart = JUZ_STARTS[j - 1];
    const actualStart = juzFirstPage.get(j);
    assert(
      actualStart === expectedStart,
      `Juz ${j} start page mismatch: expected ${expectedStart}, got ${actualStart}`
    );
  }

  // Validate Basmalah presence in verbatim Tanzil text (Al-Fatiha 1:1 present, At-Tawbah 9:1 absent, Al-Baqarah 2:1 prefixed)
  const fatiha1 = pages['1'][0][2];
  const baqarah1 = pages['2'][0][2];
  const tawbah1 = pages['187'].find(t => t[0] === 9 && t[1] === 1)?.[2] || '';
  assert(fatiha1.includes('بِسْمِ'), 'Expected Basmalah in 1:1');
  assert(baqarah1.includes('بِسْمِ'), 'Expected verbatim Basmalah prefix in 2:1 (stripped at render time)');
  assert(!tawbah1.includes('بِسْمِ'), 'At-Tawbah 9:1 must not contain Basmalah');

  const output = {
    v: 1,
    edition: 'quran-uthmani',
    source: 'Tanzil Project (CC BY 3.0) via AlQuran Cloud — verbatim text, no modifications',
    url: 'https://tanzil.net',
    pages
  };

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  const serialized = JSON.stringify(output);
  fs.writeFileSync(OUT_PATH, serialized, 'utf8');

  const rawBytes = Buffer.byteLength(serialized, 'utf8');
  const gzBytes = zlib.gzipSync(serialized, { level: 9 }).length;

  console.log('✓ Validation passed:');
  console.log(`  Pages: 604 | Surahs: 114 | Ayahs: ${totalAyahs}`);
  console.log(`  Juz 7 start: p.${juzFirstPage.get(7)} | Juz 11 start: p.${juzFirstPage.get(11)} | Juz 30 start: p.${juzFirstPage.get(30)}`);
  console.log(`  Output: ${path.relative(ROOT, OUT_PATH)}`);
  console.log(`  Size: ${(rawBytes / 1024).toFixed(1)} KB raw | ${(gzBytes / 1024).toFixed(1)} KB gzipped`);
}

main().catch((err) => {
  console.error('ERROR:', err.message);
  process.exit(1);
});
