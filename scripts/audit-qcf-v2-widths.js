#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const os = require('node:os');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const QCF_PATH = path.join(ROOT, 'data', 'mushaf-qcf-v2-604.json');
const MUSHAF_PATH = path.join(ROOT, 'data', 'mushaf-uthmani-604.json');
const FONT_CDN = 'https://verses.quran.foundation/fonts/quran/hafs/v2/woff2';

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium'
].filter(Boolean);

function findChrome() {
  for (const p of CHROME_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Could not locate Chrome executable; set CHROME_PATH.');
}

function buildSurahMaxAyahMap(mushaf) {
  const maxAyah = new Map();
  for (let p = 1; p <= 604; p++) {
    for (const [s, a] of (mushaf.pages[String(p)] || [])) {
      if (!maxAyah.has(s) || a > maxAyah.get(s)) maxAyah.set(s, a);
    }
  }
  return maxAyah;
}

async function main() {
  const args = process.argv.slice(2);
  const outIdx = args.indexOf('--out');
  const outFile = outIdx >= 0 ? args[outIdx + 1] : null;
  const strict = args.includes('--strict');

  const qcf = JSON.parse(fs.readFileSync(QCF_PATH, 'utf8'));
  const mushaf = JSON.parse(fs.readFileSync(MUSHAF_PATH, 'utf8'));
  const surahMaxAyah = Object.fromEntries(buildSurahMaxAyahMap(mushaf));

  const html = `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
body { margin: 0; padding: 0; }
#probe {
  position: fixed; top: 0; left: 0; visibility: hidden;
  direction: rtl; white-space: nowrap;
  font-size: 24px; line-height: 1.2;
  font-kerning: none; font-feature-settings: "kern" 0;
}
</style></head><body><div id="probe"></div></body></html>`;

  const server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/' || urlPath === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    if (urlPath === '/qcf.json') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ pages: qcf.pages, surahMaxAyah }));
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${server.address().port}/`;

  const chromeExe = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'atqin-audit604-'));
  const chrome = spawn(chromeExe, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, 'about:blank'
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  let wsUrl = '';
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Chrome startup timed out')), 15000);
    chrome.stderr.on('data', chunk => {
      const m = chunk.toString().match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) { wsUrl = m[1]; clearTimeout(timer); resolve(); }
    });
  });

  const ws = new WebSocket(wsUrl);
  await new Promise(r => ws.addEventListener('open', r, { once: true }));
  let msgId = 0;
  const pending = new Map();
  ws.addEventListener('message', ev => {
    const d = JSON.parse(ev.data);
    if (d.id && pending.has(d.id)) {
      const { resolve, reject } = pending.get(d.id);
      pending.delete(d.id);
      if (d.error) reject(new Error(d.error.message));
      else resolve(d.result);
    }
  });
  function send(method, params = {}, sessionId = undefined) {
    return new Promise((resolve, reject) => {
      const id = ++msgId;
      pending.set(id, { resolve, reject });
      const msg = { id, method, params };
      if (sessionId) msg.sessionId = sessionId;
      ws.send(JSON.stringify(msg));
    });
  }

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);

  async function evalJs(expression) {
    const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    return res.result?.value;
  }

  try {
    await send('Page.navigate', { url: baseUrl }, sessionId);
    await new Promise(r => setTimeout(r, 400));

    // Fetch JSON inside browser once
    await evalJs(`(async () => {
      const r = await fetch('/qcf.json');
      window.__AUDIT_DATA = await r.json();
      window.__AUDIT_CDN = ${JSON.stringify(FONT_CDN)};
      return true;
    })()`);

    const allAnomalies = [];
    const adjacentMismatches = [];
    const pageSummaries = {};
    const BATCH = 20;

    for (let startP = 3; startP <= 604; startP += BATCH) {
      const endP = Math.min(604, startP + BATCH - 1);
      const batchResult = await evalJs(`(async () => {
        const { pages, surahMaxAyah } = window.__AUDIT_DATA;
        const probe = document.getElementById('probe');
        const cdn = window.__AUDIT_CDN;

        // Flatten a line's segments into ordered atomic tokens: { key, kind:'word'|'end', glyph }
        function lineToTokens(segs) {
          const toks = [];
          for (const [key, words, endGlyph] of segs) {
            for (const g of words) toks.push({ key, kind: 'word', glyph: g });
            if (endGlyph) toks.push({ key, kind: 'end', glyph: endGlyph });
          }
          return toks;
        }
        function isSurahEndingLine(segs) {
          if (!segs || !segs.length) return false;
          const last = segs[segs.length - 1];
          if (!last[2]) return false; // must have endGlyph
          const [s, a] = last[0].split(':').map(Number);
          return surahMaxAyah[s] === a;
        }
        function measureStr(fontName, str) {
          probe.style.fontFamily = "'" + fontName + "'";
          probe.textContent = str;
          return probe.getBoundingClientRect().width;
        }

        // Load batch fonts in parallel with retry
        async function loadFont(p) {
          const fam = 'QCF_A_' + p;
          for (let attempt = 0; attempt < 4; attempt++) {
            try {
              const ff = new FontFace(fam, "url('" + cdn + "/p" + p + ".woff2') format('woff2')");
              await ff.load();
              document.fonts.add(ff);
              return ff;
            } catch (e) {
              if (attempt === 3) throw new Error('Font load failed p' + p + ': ' + e.message);
              await new Promise(r => setTimeout(r, 300 * (attempt + 1)));
            }
          }
        }

        const pageNums = [];
        for (let p = ${startP}; p <= ${endP}; p++) pageNums.push(p);
        const faces = await Promise.all(pageNums.map(p => loadFont(p)));

        const out = [];
        for (let idx = 0; idx < pageNums.length; idx++) {
          const p = pageNums[idx];
          const fam = 'QCF_A_' + p;
          const lines = pages[String(p)] || [];
          const measured = lines.map((ln, li) => {
            const type = ln[0];
            if (type !== 'a') return { line: li + 1, type, width: null, isSurahEnd: false, tokens: [] };
            const tokens = lineToTokens(ln[1]);
            const str = tokens.map(t => t.glyph).join('');
            const w = Math.round(measureStr(fam, str) * 10) / 10;
            const isSurahEnd = isSurahEndingLine(ln[1]) || (li + 1 < lines.length && lines[li + 1][0] === 's');
            return { line: li + 1, type, width: w, isSurahEnd, tokens };
          });

          const fullWidths = measured
            .filter(m => m.type === 'a' && !m.isSurahEnd && m.width > 0)
            .map(m => m.width)
            .sort((a, b) => a - b);

          if (fullWidths.length < 2) {
            document.fonts.delete(faces[idx]);
            continue;
          }
          const median = fullWidths[Math.floor(fullWidths.length / 2)];
          const anomalies = [];
          const adj = [];

          for (const m of measured) {
            if (m.type !== 'a' || m.isSurahEnd) continue;
            const ratio = Math.round((m.width / median) * 1000) / 1000;
            if (ratio > 1.07 || ratio < 0.92) {
              anomalies.push({ page: p, line: m.line, width: m.width, median, ratio, tokenCount: m.tokens.length });
            }
          }

          // Check adjacent line pairs (L, L+1) where both are 'a' and L+1 is not a surah-end
          for (let i = 0; i < measured.length - 1; i++) {
            const a = measured[i];
            const b = measured[i + 1];
            if (a.type !== 'a' || b.type !== 'a') continue;
            const rA = a.width / median;
            const rB = b.width / median;

            // Case 1: Line L oversized (>1.05) and Line L+1 undersized (<0.95) -> try shifting 1 or 2 trailing tokens from L to L+1
            // Case 2: Line L undersized (<0.95) and Line L+1 oversized (>1.05) -> try shifting 1 or 2 leading tokens from L+1 to L
            // Also check when L is >1.07 and L+1 is a surah-end (e.g. short last line) if moving 1 token brings L into [0.96..1.04] without making L+1 > 1.04!
            const forwardCandidate = (rA > 1.05 && (rB < 0.95 || (b.isSurahEnd && rA > 1.07)));
            const backwardCandidate = (!a.isSurahEnd && rA < 0.95 && rB > 1.05);
            if (!forwardCandidate && !backwardCandidate) continue;

            const dir = forwardCandidate ? 1 : -1; // +1 = move from L tail to L+1 head; -1 = move from L+1 head to L tail
            let bestShift = null;
            for (const count of [1, 2]) {
              if (dir === 1 && a.tokens.length <= count) continue;
              if (dir === -1 && b.tokens.length <= count) continue;
              const newA = dir === 1 ? a.tokens.slice(0, a.tokens.length - count) : a.tokens.concat(b.tokens.slice(0, count));
              const newB = dir === 1 ? a.tokens.slice(a.tokens.length - count).concat(b.tokens) : b.tokens.slice(count);
              const wA = Math.round(measureStr(fam, newA.map(t => t.glyph).join('')) * 10) / 10;
              const wB = Math.round(measureStr(fam, newB.map(t => t.glyph).join('')) * 10) / 10;
              const nrA = wA / median;
              const nrB = wB / median;
              const okA = Math.abs(nrA - 1) <= 0.04;
              const okB = b.isSurahEnd ? (nrB <= 1.04) : (Math.abs(nrB - 1) <= 0.04);
              const beforeErr = Math.abs(rA - 1) + (b.isSurahEnd ? 0 : Math.abs(rB - 1));
              const afterErr = Math.abs(nrA - 1) + (b.isSurahEnd ? 0 : Math.abs(nrB - 1));
              if (okA && okB && afterErr < beforeErr * 0.5) {
                const moved = dir === 1 ? a.tokens.slice(a.tokens.length - count) : b.tokens.slice(0, count);
                if (!bestShift || afterErr < bestShift.afterErr) {
                  bestShift = {
                    dir,
                    count,
                    movedKeys: moved.map(t => t.key + ':' + t.kind),
                    newWA: wA,
                    newWB: wB,
                    newRA: Math.round(nrA * 1000) / 1000,
                    newRB: Math.round(nrB * 1000) / 1000,
                    afterErr: Math.round(afterErr * 1000) / 1000
                  };
                }
              }
            }

            adj.push({
              page: p,
              lineA: a.line,
              lineB: b.line,
              bIsSurahEnd: b.isSurahEnd,
              median,
              wA: a.width,
              wB: b.width,
              rA: Math.round(rA * 1000) / 1000,
              rB: Math.round(rB * 1000) / 1000,
              suggestedShift: bestShift
            });
          }

          if (anomalies.length || adj.length || p === 443) {
            out.push({ page: p, median, anomalies, adj, lines: p === 443 ? measured.map(m => ({ line: m.line, type: m.type, width: m.width, ratio: m.width ? Math.round((m.width / median) * 1000) / 1000 : null })) : undefined });
          }
          document.fonts.delete(faces[idx]);
        }
        return out;
      })()`);

      for (const item of batchResult) {
        if (item.anomalies.length) allAnomalies.push(...item.anomalies);
        if (item.adj.length) adjacentMismatches.push(...item.adj);
        if (item.lines) pageSummaries[item.page] = item;
      }
      if (endP % 100 < BATCH || endP === 604) {
        console.error(`Audited pages 3..${endP} (anomalies=${allAnomalies.length}, adjPairs=${adjacentMismatches.length})`);
      }
    }

    const report = {
      auditedPages: 602,
      totalLineAnomalies: allAnomalies.length,
      totalAdjacentMismatches: adjacentMismatches.length,
      p443: pageSummaries[443] || null,
      adjacentMismatches,
      anomalies: allAnomalies
    };

    const jsonStr = JSON.stringify(report, null, 2);
    if (outFile) fs.writeFileSync(outFile, jsonStr, 'utf8');
    console.log(jsonStr);

    if (strict && adjacentMismatches.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    ws.close();
    chrome.kill();
    server.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
