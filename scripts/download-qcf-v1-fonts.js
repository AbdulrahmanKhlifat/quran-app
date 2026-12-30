#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'fonts', 'qcf-v1');
const FONT_BASE = 'https://verses.quran.foundation/fonts/quran/hafs/v1/woff2';
const CONCURRENCY = 8;
const MAX_RETRIES = 5;
const MIN_BYTES = 10 * 1024; // > 10 KB

fs.mkdirSync(OUT_DIR, { recursive: true });

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function isValidWoff2(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (stat.size <= MIN_BYTES) return false;
    const fd = fs.openSync(filePath, 'r');
    const hdr = Buffer.alloc(4);
    fs.readSync(fd, hdr, 0, 4, 0);
    fs.closeSync(fd);
    return hdr.toString('ascii') === 'wOF2';
  } catch {
    return false;
  }
}

async function downloadFont(pageNum) {
  const dest = path.join(OUT_DIR, `p${pageNum}.woff2`);
  if (isValidWoff2(dest)) {
    return { skipped: true, bytes: fs.statSync(dest).size };
  }

  const url = `${FONT_BASE}/p${pageNum}.woff2`;
  let lastErr = null;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Atqin-QCF-V1-FontDownloader/1.0' }
      });
      if (!res.ok) {
        if (res.status === 429 || res.status >= 500) {
          throw new Error(`HTTP ${res.status}`);
        }
        throw new Error(`Fatal HTTP ${res.status} for p${pageNum}.woff2`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length <= MIN_BYTES || buf.subarray(0, 4).toString('ascii') !== 'wOF2') {
        throw new Error(`Invalid woff2 payload for p${pageNum}.woff2 (${buf.length} bytes, magic=${buf.subarray(0, 4).toString('ascii')})`);
      }
      const tmp = `${dest}.tmp`;
      fs.writeFileSync(tmp, buf);
      fs.renameSync(tmp, dest);
      return { skipped: false, bytes: buf.length };
    } catch (err) {
      lastErr = err;
      if (attempt < MAX_RETRIES) {
        await sleep(350 * Math.pow(2, attempt - 1));
      }
    }
  }
  throw lastErr;
}

async function main() {
  console.log(`Downloading KFGQPC QCF V1 woff2 fonts (p1..p604) -> ${OUT_DIR}`);
  let nextPage = 1;
  let completed = 0;
  let skipped = 0;
  let downloaded = 0;
  let totalBytes = 0;

  async function worker() {
    while (true) {
      const p = nextPage++;
      if (p > 604) return;
      const res = await downloadFont(p);
      completed++;
      totalBytes += res.bytes;
      if (res.skipped) skipped++;
      else downloaded++;
      if (completed % 60 === 0 || completed === 604) {
        console.log(`  Progress: ${completed}/604 (downloaded=${downloaded}, skipped=${skipped}, total=${(totalBytes / (1024 * 1024)).toFixed(2)} MB)`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  const avgKB = (totalBytes / 604 / 1024).toFixed(1);
  console.log(`Done! All 604 QCF V1 woff2 fonts verified.`);
  console.log(`  Downloaded: ${downloaded}, Skipped (already valid): ${skipped}`);
  console.log(`  Total Size: ${(totalBytes / (1024 * 1024)).toFixed(2)} MB (${totalBytes} bytes), Avg: ${avgKB} KB/page`);
}

main().catch(err => {
  console.error('DOWNLOAD FAILED:', err);
  process.exit(1);
});
