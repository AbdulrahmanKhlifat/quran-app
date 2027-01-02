// Run: node --test tests/   (no dependencies; the page itself is replaced by a do-nothing stub)
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function stripEsmForVm(code) {
  return code
    // Strip static import blocks (multi-line or single-line)
    .replace(/^\s*import\s+[\s\S]*?\s+from\s+['"][^'"]+['"];?\s*$/gm, '')
    // Strip leading export keywords while preserving declarations
    .replace(/^export\s+(?=(?:async\s+)?function\b|const\b|let\b|var\b|class\b)/gm, '');
}

function loadApp(saved = {}, extraGlobals = {}) {
  const stub = new Proxy(function () {}, {
    get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'length' ? 0 : k === 'value' ? '' : stub,
    set: () => true, apply: () => stub, construct: () => stub
  });
  const store = { ...saved };
  const localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
  const ctx = vm.createContext({
    document: stub, navigator: {}, history: { state: null }, localStorage, Audio: stub, MutationObserver: stub,
    requestAnimationFrame() {}, setTimeout() {}, clearTimeout() {}, console, ...extraGlobals
  });
  ctx.window = ctx;
  ctx.addEventListener = () => {};
  const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const bundle = [
    read('js/data.js'),
    read('js/mutashabihat-core.js'),
    stripEsmForVm(read('js/state.js')),
    stripEsmForVm(read('js/ui.js')),
    stripEsmForVm(read('js/tajweed.js')),
    stripEsmForVm(read('js/search.js')),
    stripEsmForVm(read('js/audio.js')),
    stripEsmForVm(read('js/radar.js')),
    stripEsmForVm(read('js/quiz.js')),
    stripEsmForVm(read('js/wird.js')),
    stripEsmForVm(read('js/tadabbur.js')),
    stripEsmForVm(read('js/backup.js')),
    stripEsmForVm(read('js/mushaf.js')),
    stripEsmForVm(read('js/main.js'))
  ].join('\n;\n');
  vm.runInContext(bundle, ctx);
  return {
    run: code => JSON.parse(vm.runInContext(`JSON.stringify(${code})`, ctx) ?? 'null'),
    runAsync: code => vm.runInContext(code, ctx),
    store
  };
}

test('page tables match the Madinah Mushaf', () => {
  const { run } = loadApp();
  assert.deepEqual(run('[JUZS[6].start, JUZS[10].start, JUZS[29].end]'), [121, 201, 604]);
  assert.equal(run('JUZS.reduce((n, j) => n + j.end - j.start + 1, 0)'), 604);
  assert.ok(run('MUTASHABIHAT_LIBRARY.every(x => isPageNumber(x.p1) && isPageNumber(x.p2) && x.p1 !== x.p2)'));
});

test('basmala is removed from ayah 1 only where the reader prints it itself', () => {
  const { run } = loadApp();
  const basmala = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';
  assert.equal(run(`stripLeadingBasmala('${basmala} الٓمٓ', 2, 1)`), 'الٓمٓ');
  assert.equal(run(`stripLeadingBasmala('${basmala}', 1, 1)`), basmala);
});

test('a second tap undoes today, and records a review on a later day', () => {
  const { run } = loadApp();
  run(`state.pages[5] = { status: 'mastered', note: '', lastReviewed: dateOffsetStr(20), prevStatus: 'weak' }`);
  run(`applyPageStatusToggle(5, 'mastered')`);
  assert.ok(run(`getPage(5).status === 'mastered' && getPage(5).lastReviewed === todayStr()`));
  run(`applyPageStatusToggle(5, 'mastered')`);
  assert.ok(run(`getPage(5).status === 'mastered' && getPage(5).lastReviewed === dateOffsetStr(20)`));
});

test('backup import rejects other files and drops invalid values', () => {
  const { run } = loadApp();
  for (const bad of ['[]', '5', 'null', '{}']) assert.throws(() => run(`sanitizeBackup(${bad})`));
  const out = run(`sanitizeBackup({ pages: { 1: { status: '"><img>' }, 999: { status: 'weak' } },
    ayahBookmarks: { x: { key: "');alert(1);('", surah: 2, ayah: 80, page: 12, reason: 'constructor' } },
    mutashabihat: [{ id: "');alert(1);('", p1: '<b>', p2: 2 }] })`);
  assert.deepEqual(Object.keys(out.pages), ['1']);
  assert.equal(out.pages[1].status, 'none');
  assert.deepEqual(Object.keys(out.ayahBookmarks), ['2:80']);
  assert.equal(out.ayahBookmarks['2:80'].reason, 'general');
  assert.equal(out.mutashabihat.length, 0);
});

test('merge keeps the newer copy of each page', () => {
  const { run } = loadApp();
  const page = (status, lastReviewed) => ({ status, note: '', lastReviewed });
  const cur = { pages: { 1: page('mastered', '2026-02-02') }, ayahBookmarks: {}, dailyLog: { '2026-02-02': [1] }, mutashabihat: [] };
  const inc = { pages: { 1: page('weak', '2026-01-01'), 2: page('shaky', '2026-01-01') }, ayahBookmarks: {}, dailyLog: { '2026-02-02': [2] }, mutashabihat: [] };
  const out = run(`((c, i) => (mergeBackup(c, i), c))(${JSON.stringify(cur)}, ${JSON.stringify(inc)})`);
  assert.equal(out.pages[1].status, 'mastered');
  assert.equal(out.pages[2].status, 'shaky');
  assert.deepEqual(out.dailyLog['2026-02-02'], [1, 2]);
});

test('unreadable saved data is set aside, not lost', () => {
  const { store } = loadApp({ miqyas_hifz_v3: '{broken' });
  assert.equal(store.miqyas_hifz_v3_corrupt, '{broken');
});

test('extractAyahOpening picks natural opening words without giving away short ayahs', () => {
  const { run } = loadApp();
  const shortRes = run(`extractAyahOpening('قُلْ هُوَ اللَّهُ أَحَدٌ')`);
  assert.equal(shortRes.opening, 'قُلْ هُوَ');
  assert.equal(shortRes.totalWords, 4);

  const medRes = run(`extractAyahOpening('عَمَّ يَتَسَاءَلُونَ عَنِ النَّبَإِ الْعَظِيمِ الَّذِي هُمْ فِيهِ مُخْتَلِفُونَ')`);
  assert.equal(medRes.opening.split(' ').length, 4);

  const longRes = run(`extractAyahOpening('يَا أَيُّهَا الَّذِينَ آمَنُوا إِذَا تَدَايَنْتُمْ بِدَيْنٍ إِلَى أَجَلٍ مُسَمًّى فَاكْتُبُوهُ وَلْيَكْتُبْ بَيْنَكُمْ كَاتِبٌ بِالْعَدْلِ')`);
  assert.equal(longRes.opening.split(' ').length, 5);
});

test('buildRecitationPassage spans across page N into N+1 when N+1 is memorized', () => {
  const { run } = loadApp();
  const mkAyah = (surah, ayah, words) => ({
    key: `${surah}:${ayah}`,
    surah,
    surahName: 'البقرة',
    ayah,
    text: Array.from({ length: words }, (_, i) => `كلمة${ayah}_${i}`).join(' ')
  });
  const map = {
    45: [mkAyah(2, 265, 14), mkAyah(2, 266, 14), mkAyah(2, 267, 14), mkAyah(2, 268, 14), mkAyah(2, 269, 14)],
    46: [mkAyah(2, 270, 14), mkAyah(2, 271, 14), mkAyah(2, 272, 14), mkAyah(2, 273, 14)]
  };
  const res = run(`buildRecitationPassage(${JSON.stringify(map)}, 45, [45, 46], { preferredStartIndex: 3 })`);
  assert.equal(res.crossesPage, true);
  assert.deepEqual(res.pagesSpanned, [45, 46]);
  assert.equal(res.startPage, 45);
  assert.equal(res.endPage, 46);
  assert.equal(res.passageAyahs[0].key, '2:268');
  assert.equal(res.passageAyahs[0].page, 45);
  assert.ok(res.passageAyahs.some(a => a.page === 46));
  assert.ok(res.ayahCount >= 5 && res.ayahCount <= 6);
});

test('buildRecitationPassage never crosses into unmemorized page N+1 and shifts start earlier if needed', () => {
  const { run } = loadApp();
  const mkAyah = (surah, ayah, words) => ({
    key: `${surah}:${ayah}`,
    surah,
    surahName: 'النبأ',
    ayah,
    text: Array.from({ length: words }, (_, i) => `كلمة${ayah}_${i}`).join(' ')
  });
  const map = {
    582: [
      mkAyah(78, 1, 5), mkAyah(78, 2, 5), mkAyah(78, 3, 5),
      mkAyah(78, 4, 5), mkAyah(78, 5, 5), mkAyah(78, 6, 5)
    ],
    583: [mkAyah(78, 31, 5), mkAyah(78, 32, 5), mkAyah(78, 33, 5)]
  };
  // Page 583 is NOT in memorizedPages -> must stay on 582 and shift earlier than index 5
  const res = run(`buildRecitationPassage(${JSON.stringify(map)}, 582, [582], { preferredStartIndex: 5 })`);
  assert.equal(res.crossesPage, false);
  assert.deepEqual(res.pagesSpanned, [582]);
  assert.ok(res.passageAyahs.every(a => a.page === 582));
  assert.ok(res.startIndexInPage <= 3);
  assert.ok(res.ayahCount >= 3);
});

test('buildRecitationPassage adapts gracefully for very long ayahs vs short Juz Amma ayahs', () => {
  const { run } = loadApp();
  const mkAyah = (surah, name, ayah, words) => ({
    key: `${surah}:${ayah}`,
    surah,
    surahName: name,
    ayah,
    text: Array.from({ length: words }, (_, i) => `ك${ayah}_${i}`).join(' ')
  });
  // Very long Al-Baqarah ayahs (~50 words each): should stop after 2 ayahs (~100 words), not force 6 ayahs
  const longMap = {
    48: [mkAyah(2, 'البقرة', 282, 50), mkAyah(2, 'البقرة', 283, 50), mkAyah(2, 'البقرة', 284, 50), mkAyah(2, 'البقرة', 285, 50)]
  };
  const longRes = run(`buildRecitationPassage(${JSON.stringify(longMap)}, 48, [48], { preferredStartIndex: 0 })`);
  assert.equal(longRes.ayahCount, 2);

  // Very short Juz Amma ayahs (~4 words each): should expand up to maxAyahs (8) cleanly
  const shortMap = {
    582: Array.from({ length: 12 }, (_, i) => mkAyah(78, 'النبأ', i + 1, 4))
  };
  const shortRes = run(`buildRecitationPassage(${JSON.stringify(shortMap)}, 582, [582], { preferredStartIndex: 0 })`);
  assert.equal(shortRes.ayahCount, 8);
});

test('Tajweed multi-select filter toggles multiple rules simultaneously and resets cleanly', () => {
  const { run } = loadApp();
  // Starting from 'all', picking qalqalah focuses on qalqalah
  let f = run(`toggleTajweedFilterValue('all', 'qalqalah')`);
  assert.equal(f, 'qalqalah');
  // Adding ghunnah activates BOTH ghunnah and qalqalah together
  f = run(`toggleTajweedFilterValue('${f}', 'ghunnah')`);
  assert.equal(f, 'ghunnah qalqalah');
  assert.equal(run(`doesRuleMatchFilter('qalqalah', '${f}')`), true);
  assert.equal(run(`doesRuleMatchFilter('ghunnah', '${f}')`), true);
  assert.equal(run(`doesRuleMatchFilter('madda_obligatory', '${f}')`), false);
  // Toggling qalqalah off leaves ghunnah active
  f = run(`toggleTajweedFilterValue('${f}', 'qalqalah')`);
  assert.equal(f, 'ghunnah');
  // Toggling last active rule off yields 'none' cleanly
  f = run(`toggleTajweedFilterValue('${f}', 'ghunnah')`);
  assert.equal(f, 'none');
  // Tapping 'all' restores all rules
  f = run(`toggleTajweedFilterValue('${f}', 'all')`);
  assert.equal(f, 'all');
  assert.equal(run(`doesRuleMatchFilter('madda_obligatory', '${f}')`), true);
});

test('Page Bridges builds consecutive memorized pairs prioritizing weak and shaky pages', () => {
  const { run } = loadApp();
  const pages = {
    1: { status: 'mastered' },
    2: { status: 'mastered' },
    // gap at page 3 -> (2,3) and (3,4) must NOT be paired
    4: { status: 'shaky' },
    5: { status: 'mastered' },
    10: { status: 'mastered' },
    11: { status: 'weak' }
  };
  const pairs = run(`buildConsecutiveBridgePairs(${JSON.stringify(pages)})`);
  assert.deepEqual(pairs.map(x => [x.p, x.nextP]), [[10, 11], [4, 5], [1, 2]]);
  assert.equal(pairs[0].priority, 2); // weak first
  assert.equal(pairs[1].priority, 1); // shaky second
  assert.equal(pairs[2].priority, 0); // mastered third

  // Less than 2 consecutive pages -> empty
  const isolated = { 1: { status: 'mastered' }, 3: { status: 'mastered' }, 5: { status: 'weak' } };
  assert.deepEqual(run(`buildConsecutiveBridgePairs(${JSON.stringify(isolated)})`), []);

  // Short final ayah (< 4 words) automatically includes previous ayah for context
  const curAyahs = [
    { key: '78:1', surah: 78, surahName: 'النبأ', ayah: 1, text: 'عَمَّ يَتَسَاءَلُونَ عَنِ النَّبَإِ الْعَظِيمِ' },
    { key: '78:2', surah: 78, surahName: 'النبأ', ayah: 2, text: 'كَلَّا سَيَعْلَمُونَ' }
  ];
  const nextAyahs = [
    { key: '78:3', surah: 78, surahName: 'النبأ', ayah: 3, text: 'ثُمَّ كَلَّا سَيَعْلَمُونَ أَلَمْ نَجْعَلِ الْأَرْضَ مِهَادًا' },
    { key: '78:4', surah: 78, surahName: 'النبأ', ayah: 4, text: 'وَالْجِبَالَ أَوْتَادًا وَخَلَقْنَاكُمْ أَزْوَاجًا' }
  ];
  const prompt = run(`buildBridgePrompt(${JSON.stringify(curAyahs)}, ${JSON.stringify(nextAyahs)}, 582, 583)`);
  assert.equal(prompt.promptAyahs.length, 2);
  assert.equal(prompt.openingAyah.key, '78:3');
});

test('Listener Mode cycles marks and recommends accurate ratings', () => {
  const { run } = loadApp();
  assert.equal(run(`cycleListenerMark('')`), 'hesitation');
  assert.equal(run(`cycleListenerMark('hesitation')`), 'mistake');
  assert.equal(run(`cycleListenerMark('mistake')`), '');

  // 0 mistakes & 0 hesitations -> mastered
  assert.equal(run(`recommendListenerRating(0, 0)`), 'mastered');
  // 1-2 total issues with at most 1 mistake -> shaky
  assert.equal(run(`recommendListenerRating(0, 1)`), 'shaky');
  assert.equal(run(`recommendListenerRating(0, 2)`), 'shaky');
  assert.equal(run(`recommendListenerRating(1, 0)`), 'shaky');
  assert.equal(run(`recommendListenerRating(1, 1)`), 'shaky');
  // 2+ mistakes OR 3+ total issues -> weak
  assert.equal(run(`recommendListenerRating(2, 0)`), 'weak');
  assert.equal(run(`recommendListenerRating(0, 3)`), 'weak');
  assert.equal(run(`recommendListenerRating(1, 2)`), 'weak');
});

test('Error Cleaning tracks cleanStreak, resets on mistake, graduates at 2, and stays backward-compatible', () => {
  const { run } = loadApp();
  // Legacy bookmark without cleanStreak defaults safely to 0
  const step1 = run(`applyErrorCleaningOutcome({ key: '2:80' }, true)`);
  assert.deepEqual(step1, { nextStreak: 1, graduated: false });

  // Second consecutive clean pass graduates at streak >= 2
  const step2 = run(`applyErrorCleaningOutcome({ key: '2:80', cleanStreak: 1 }, true)`);
  assert.deepEqual(step2, { nextStreak: 2, graduated: true });

  // Hesitation / mistake resets streak back to 0
  const fail = run(`applyErrorCleaningOutcome({ key: '2:80', cleanStreak: 1 }, false)`);
  assert.deepEqual(fail, { nextStreak: 0, graduated: false });

  // sanitizeBackup preserves valid cleanStreak and ignores invalid values
  const out = run(`sanitizeBackup({ pages: {}, ayahBookmarks: {
    a: { surah: 2, ayah: 80, page: 12, reason: 'forget', cleanStreak: 1 },
    b: { surah: 2, ayah: 81, page: 12, reason: 'start', cleanStreak: -5 }
  } })`);
  assert.equal(out.ayahBookmarks['2:80'].cleanStreak, 1);
  assert.equal(out.ayahBookmarks['2:81'].cleanStreak, undefined);
});

test('bundled 604-page Mushaf dataset matches Madinah pagination, 114 surahs, 6236 ayahs, and Juz starts', () => {
  const { run } = loadApp();
  const dataPath = path.join(__dirname, '..', 'data', 'mushaf-uthmani-604.json');
  const dataset = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
  const surahsTable = run('SURAHS');
  const juzStarts = run('JUZ_STARTS');

  assert.equal(Object.keys(dataset.pages).length, 604);
  let totalAyahs = 0;
  const surahBounds = new Map();
  const juzFirstPage = new Map();

  for (let p = 1; p <= 604; p++) {
    const arr = dataset.pages[String(p)];
    assert.ok(Array.isArray(arr) && arr.length > 0, `Page ${p} must be non-empty`);
    for (const [sNum, aNum, text, juz] of arr) {
      assert.ok(sNum >= 1 && sNum <= 114 && aNum >= 1 && text.length > 0);
      totalAyahs++;
      if (!surahBounds.has(sNum)) surahBounds.set(sNum, { start: p, end: p });
      else {
        const b = surahBounds.get(sNum);
        b.start = Math.min(b.start, p);
        b.end = Math.max(b.end, p);
      }
      if (!juzFirstPage.has(juz)) juzFirstPage.set(juz, p);
      else juzFirstPage.set(juz, Math.min(juzFirstPage.get(juz), p));
    }
  }

  assert.equal(totalAyahs, 6236);
  assert.equal(surahBounds.size, 114);
  for (const s of surahsTable) {
    assert.deepEqual(surahBounds.get(s.id), { start: s.start, end: s.end });
  }
  assert.equal(juzFirstPage.get(7), 121);
  assert.equal(juzFirstPage.get(11), 201);
  for (let j = 1; j <= 30; j++) {
    assert.equal(juzFirstPage.get(j), juzStarts[j - 1]);
  }
});

test('fetchQuranPage loads all pages 100% offline from bundled Mushaf without external API calls', async () => {
  const dataPath = path.join(__dirname, '..', 'data', 'mushaf-uthmani-604.json');
  const rawJson = fs.readFileSync(dataPath, 'utf8');
  let localFetches = 0;
  const offlineFetch = async (url) => {
    if (String(url).includes('mushaf-uthmani-604.json')) {
      localFetches++;
      return { ok: true, status: 200, json: async () => JSON.parse(rawJson) };
    }
    throw new Error(`Offline mode: blocked external request to ${url}`);
  };

  const { runAsync } = loadApp({}, { fetch: offlineFetch });
  const [p1, p2, p121, p187, p201, p604] = await runAsync(
    'Promise.all([1, 2, 121, 187, 201, 604].map(n => fetchQuranPage(n)))'
  );

  // Single lazy fetch shared across all concurrent page loads
  assert.equal(localFetches, 1);
  // Al-Fatiha 1:1 retains Basmalah
  assert.ok(p1[0].text.includes('بِسْمِ'));
  // Al-Baqarah 2:1 strips Basmalah (printed separately by reader)
  assert.equal(p2[0].key, '2:1');
  assert.ok(!p2[0].text.includes('بِسْمِ'));
  // Juz 7 starts on page 121, Juz 11 starts on page 201
  assert.ok(p121.some(a => a.juz === 7));
  assert.ok(p201.some(a => a.juz === 11));
  // At-Tawbah 9:1 on page 187 has no Basmalah
  const tawbah1 = p187.find(a => a.key === '9:1');
  assert.ok(tawbah1 && !tawbah1.text.includes('بِسْمِ'));
  // Page 604 ends with Surah 114 (An-Nas)
  assert.equal(p604[p604.length - 1].surah, 114);
});

test('Ayah range queue builder handles within-page, cross-page, reversed normalization, and repeat loops', () => {
  const { run } = loadApp();
  const catalog = [
    { key: '2:268', surah: 2, surahName: 'البقرة', ayah: 268, page: 45 },
    { key: '2:269', surah: 2, surahName: 'البقرة', ayah: 269, page: 45 },
    { key: '2:270', surah: 2, surahName: 'البقرة', ayah: 270, page: 46 },
    { key: '2:271', surah: 2, surahName: 'البقرة', ayah: 271, page: 46 }
  ];

  // Cross-page within same Surah
  const cross = run(`buildAyahRangeQueue(${JSON.stringify(catalog)}, '2:269', '2:271', 3)`);
  assert.deepEqual(cross.queue.map(x => x.key), ['2:269', '2:270', '2:271']);
  assert.equal(cross.normalized, false);
  assert.equal(cross.rangeRepeat, 3);

  // Reversed range (from > to) auto-normalizes to single ayah (to = from)
  const rev = run(`buildAyahRangeQueue(${JSON.stringify(catalog)}, '2:270', '2:268', 1)`);
  assert.deepEqual(rev.queue.map(x => x.key), ['2:270']);
  assert.equal(rev.normalized, true);
  assert.equal(rev.toKey, '2:270');

  // Repeat loop progression (3x)
  assert.deepEqual(run(`advanceRangePlayback(1, 3, 3, 1)`), { done: false, nextIndex: 2, nextLoop: 1 });
  assert.deepEqual(run(`advanceRangePlayback(2, 3, 3, 1)`), { done: false, nextIndex: 0, nextLoop: 2 });
  assert.deepEqual(run(`advanceRangePlayback(2, 3, 3, 3)`), { done: true, nextIndex: -1, nextLoop: 3 });

  // Infinite repeat (0 = ∞)
  assert.deepEqual(run(`advanceRangePlayback(2, 3, 0, 9)`), { done: false, nextIndex: 0, nextLoop: 10 });
});

test('Audio prefetch cache bounds entries, revokes evicted Blob URLs, and falls back cleanly on CORS error', async () => {
  const { runAsync } = loadApp();
  const out = await runAsync(`(async () => {
    let urlCounter = 0;
    const revoked = [];
    const okFetch = async (u) => ({ ok: true, status: 200, blob: async () => ({ src: u }) });
    const cache = createAudioPrefetchCache({
      maxEntries: 3,
      fetchFn: okFetch,
      createObjectURL: () => 'blob:mock-' + (++urlCounter),
      revokeObjectURL: (u) => revoked.push(u)
    });

    await cache.prefetch('rec/1:1', 'https://example.com/1.mp3');
    await cache.prefetch('rec/1:2', 'https://example.com/2.mp3');
    await cache.prefetch('rec/1:3', 'https://example.com/3.mp3');
    // 4th insert must evict oldest ('blob:mock-1') and call revokeObjectURL
    await cache.prefetch('rec/1:4', 'https://example.com/4.mp3');

    const hit = cache.getPlayableSrc('rec/1:4', 'https://example.com/4.mp3');
    const miss = cache.getPlayableSrc('rec/1:1', 'https://example.com/1.mp3');
    const sizeBeforeClear = cache.size;
    cache.clearAll();

    // CORS / fetch failure fallback test
    let attempts = 0;
    const corsCache = createAudioPrefetchCache({
      maxEntries: 4,
      fetchFn: async () => { attempts++; throw new TypeError('Failed to fetch'); },
      createObjectURL: () => 'blob:never',
      revokeObjectURL: () => {}
    });
    const res1 = await corsCache.prefetch('rec/2:1', 'https://example.com/2_1.mp3');
    const res2 = await corsCache.prefetch('rec/2:2', 'https://example.com/2_2.mp3');
    const fallbackSrc = corsCache.getPlayableSrc('rec/2:1', 'https://example.com/2_1.mp3');

    return {
      sizeBeforeClear,
      sizeAfterClear: cache.size,
      revokedCount: revoked.length,
      firstRevoked: revoked[0],
      hit,
      miss,
      corsRes1: res1,
      corsRes2: res2,
      corsAttempts: attempts,
      corsFallbackActive: corsCache.corsFallbackActive,
      fallbackSrc
    };
  })()`);

  assert.equal(out.sizeBeforeClear, 3);
  assert.equal(out.sizeAfterClear, 0);
  assert.equal(out.revokedCount, 4);
  assert.equal(out.firstRevoked, 'blob:mock-1');
  assert.equal(out.hit.isBlob, true);
  assert.equal(out.miss.isBlob, false);
  assert.equal(out.miss.src, 'https://example.com/1.mp3');
  assert.equal(out.corsRes1, null);
  assert.equal(out.corsRes2, null);
  assert.equal(out.corsAttempts, 1); // stopped spamming after CORS TypeError
  assert.equal(out.corsFallbackActive, true);
  assert.equal(out.fallbackSrc.isBlob, false);
  assert.equal(out.fallbackSrc.src, 'https://example.com/2_1.mp3');
});

test('Multi-page Listener Mode preserves marks across pages and recommends per-page ratings', () => {
  const { run } = loadApp();
  const out = run(`(() => {
    const s = createListenerSessionState(96);
    // Page 96: 1 hesitation -> shaky
    toggleListenerAyahMark(s, 96, { key: '4:106', surah: 4, surahName: 'النساء', ayah: 106, text: 'آية' });
    // Visit page 97: 0 marks -> mastered
    recordListenerVisit(s, 97);
    // Visit page 98: 2 mistakes -> weak
    toggleListenerAyahMark(s, 98, { key: '4:122', surah: 4, surahName: 'النساء', ayah: 122, text: 'آية' });
    toggleListenerAyahMark(s, 98, { key: '4:122', surah: 4, surahName: 'النساء', ayah: 122, text: 'آية' });
    toggleListenerAyahMark(s, 98, { key: '4:123', surah: 4, surahName: 'النساء', ayah: 123, text: 'آية' });
    toggleListenerAyahMark(s, 98, { key: '4:123', surah: 4, surahName: 'النساء', ayah: 123, text: 'آية' });
    // Navigate back to page 96 -> mark on 4:106 must still be preserved!
    recordListenerVisit(s, 96);
    const preservedMark = s.pageMarks[96]['4:106']?.mark;
    return { summary: summarizeListenerSession(s), preservedMark };
  })()`);

  assert.equal(out.preservedMark, 'hesitation');
  assert.equal(out.summary.isMultiPage, true);
  assert.equal(out.summary.firstPage, 96);
  assert.equal(out.summary.lastPage, 98);
  assert.equal(out.summary.totalMistakes, 2);
  assert.equal(out.summary.totalHesitations, 1);
  assert.deepEqual(
    out.summary.pages.map(p => ({ page: p.page, rec: p.recommended, m: p.mistakes, h: p.hesitations })),
    [
      { page: 96, rec: 'shaky', m: 0, h: 1 },
      { page: 97, rec: 'mastered', m: 0, h: 0 },
      { page: 98, rec: 'weak', m: 2, h: 0 }
    ]
  );
});

test('Hybrid Chapter Audio chunks multi-Surah ranges, keeps Basmalah at 0s, and resolves timestamps cleanly', () => {
  const { run } = loadApp();

  // 1. Multi-Surah chunking (Page 604: Surahs 112 + 113 + 114) vs single cross-page Surah
  const p604Queue = [
    { key: '112:1', surah: 112, surahName: 'الإخلاص', ayah: 1, page: 604 },
    { key: '112:4', surah: 112, surahName: 'الإخلاص', ayah: 4, page: 604 },
    { key: '113:1', surah: 113, surahName: 'الفلق', ayah: 1, page: 604 },
    { key: '114:1', surah: 114, surahName: 'الناس', ayah: 1, page: 604 }
  ];
  const chunks = run(`chunkRangeBySurah(${JSON.stringify(p604Queue)})`);
  assert.equal(chunks.length, 3);
  assert.deepEqual(chunks.map(c => [c.surah, c.fromAyah, c.toAyah]), [[112, 1, 4], [113, 1, 1], [114, 1, 1]]);

  const crossPageQueue = [
    { key: '2:268', surah: 2, surahName: 'البقرة', ayah: 268, page: 45 },
    { key: '2:269', surah: 2, surahName: 'البقرة', ayah: 269, page: 45 },
    { key: '2:270', surah: 2, surahName: 'البقرة', ayah: 270, page: 46 }
  ];
  const crossChunks = run(`chunkRangeBySurah(${JSON.stringify(crossPageQueue)})`);
  assert.equal(crossChunks.length, 1);
  assert.equal(crossChunks[0].items.length, 3);

  // 2. Basmalah start rule: Ayah 1 of Surahs other than 1 and 9 starts at 0ms
  const tsMap = {
    '1:1': [120, 4000],
    '2:1': [3080, 12770],
    '2:2': [12770, 24000],
    '2:3': [24200, 35000],
    '9:1': [250, 9000],
    '112:1': [40, 2190],
    '112:4': [8100, 11500]
  };
  assert.equal(run(`computeChunkStartMs(2, 1, ${JSON.stringify(tsMap)})`), 0);
  assert.equal(run(`computeChunkStartMs(112, 1, ${JSON.stringify(tsMap)})`), 0);
  assert.equal(run(`computeChunkStartMs(1, 1, ${JSON.stringify(tsMap)})`), 120);
  assert.equal(run(`computeChunkStartMs(9, 1, ${JSON.stringify(tsMap)})`), 250);
  assert.equal(run(`computeChunkStartMs(2, 2, ${JSON.stringify(tsMap)})`), 12770);

  // 3. Timestamp resolution keeps Ayah 1 highlighted during Basmalah (e.g. 500ms < 3080ms)
  const items = [
    { key: '2:1', surah: 2, ayah: 1, page: 2 },
    { key: '2:2', surah: 2, ayah: 2, page: 2 }
  ];
  assert.equal(run(`resolveAyahFromTimestamp(${JSON.stringify(items)}, ${JSON.stringify(tsMap)}, 500)`).item.key, '2:1');
  assert.equal(run(`resolveAyahFromTimestamp(${JSON.stringify(items)}, ${JSON.stringify(tsMap)}, 13500)`).item.key, '2:2');

  // 4. Range end precision: last ayah of Surah waits for native `ended`; mid-Surah uses safe stopAtMs
  const endSurahSpec = run(`computeChunkEndSpec({ surah: 112, fromAyah: 1, toAyah: 4 }, ${JSON.stringify(tsMap)}, 4)`);
  assert.equal(endSurahSpec.waitForNativeEnded, true);
  assert.equal(endSurahSpec.stopAtMs, null);

  const midSurahSpec = run(`computeChunkEndSpec({ surah: 2, fromAyah: 1, toAyah: 2 }, ${JSON.stringify(tsMap)}, 286)`);
  assert.equal(midSurahSpec.waitForNativeEnded, false);
  assert.equal(midSurahSpec.stopAtMs, 24100); // 24000 + 100ms safe pad inside 200ms gap before 24200
});

test('Hybrid Audio selects chapter engine for all 6 mapped reciters and falls back to EveryAyah on per-ayah repeat or missing timestamps', () => {
  const { run } = loadApp();
  for (const id of ['Husary_Muallim_128kbps', 'Husary_128kbps', 'Minshawy_Murattal_128kbps', 'MaherAlMuaiqly128kbps', 'Yasser_Ad-Dussary_128kbps', 'Abdul_Basit_Murattal_64kbps']) {
    assert.equal(run(`shouldUseChapterAudio('${id}', 1)`), true, `${id} should use Chapter Audio`);
  }
  const maherSrc = run(`getChapterAudioSource('MaherAlMuaiqly128kbps')`);
  assert.equal(maherSrc.provider, 'mp3quran');
  assert.equal(maherSrc.chapterReciterId, 102);
  assert.ok(maherSrc.baseUrl.includes('cdn.mp3quran.net'));

  // Per-ayah repeat or unmapped reciters automatically fall back to EveryAyah
  assert.equal(run(`shouldUseChapterAudio('MaherAlMuaiqly128kbps', 3)`), false);
  assert.equal(run(`shouldUseChapterAudio('UnknownReciter', 1)`), false);
  // Missing / empty timestamps trigger fallback validation failure
  assert.equal(run(`validateChapterTimestamps([{ key: '2:1' }, { key: '2:2' }], { '2:1': [0, 5000] })`), false);
  assert.equal(run(`validateChapterTimestamps([{ key: '2:1' }], {})`), false);
  assert.equal(run(`validateChapterTimestamps([{ key: '2:1' }], { '2:1': [0, 5000] })`), true);
});

test('MP3Quran ayat_timing normalization ignores ayah 0, preserves ms units, handles Surah 1 & 112 Basmalah, and rejects invalid payloads', () => {
  const { run } = loadApp();
  const baseUrl = 'https://cdn.mp3quran.net/audio/maher-muaiqly/r1/';

  // 1. Surah 112 (Al-Ikhlas): ayah 0 (Basmalah) ignored; start at 0ms plays Basmalah while 112:1 stays highlighted
  const surah112Raw = [
    { ayah: 0, start_time: 0, end_time: 4149 },
    { ayah: 1, start_time: 4260, end_time: 7054 },
    { ayah: 2, start_time: 7160, end_time: 9010 },
    { ayah: 3, start_time: 9120, end_time: 11410 },
    { ayah: 4, start_time: 11520, end_time: 14930 }
  ];
  const norm112 = run(`normalizeMp3QuranTimings(112, ${JSON.stringify(surah112Raw)}, '${baseUrl}')`);
  assert.equal(norm112.audioUrl, 'https://cdn.mp3quran.net/audio/maher-muaiqly/r1/112.mp3');
  assert.equal(norm112.totalAyahs, 4);
  assert.equal(norm112.timestamps['112:0'], undefined);
  assert.deepEqual(norm112.timestamps['112:1'], [4260, 7054]);
  assert.equal(run(`computeChunkStartMs(112, 1, ${JSON.stringify(norm112.timestamps)})`), 0);
  const items112 = [
    { key: '112:1', surah: 112, ayah: 1, page: 604 },
    { key: '112:2', surah: 112, ayah: 2, page: 604 }
  ];
  assert.equal(run(`resolveAyahFromTimestamp(${JSON.stringify(items112)}, ${JSON.stringify(norm112.timestamps)}, 1500)`).item.key, '112:1');
  assert.equal(run(`resolveAyahFromTimestamp(${JSON.stringify(items112)}, ${JSON.stringify(norm112.timestamps)}, 7500)`).item.key, '112:2');

  // 2. Surah 1 (Al-Fatihah): starts cleanly at 0ms without clipping Basmalah
  const surah1Raw = [
    { ayah: 1, start_time: 0, end_time: 4623 },
    { ayah: 2, start_time: 4700, end_time: 8500 }
  ];
  const norm1 = run(`normalizeMp3QuranTimings(1, ${JSON.stringify(surah1Raw)}, '${baseUrl}')`);
  assert.equal(norm1.audioUrl, 'https://cdn.mp3quran.net/audio/maher-muaiqly/r1/001.mp3');
  assert.equal(run(`computeChunkStartMs(1, 1, ${JSON.stringify(norm1.timestamps)})`), 0);
  assert.deepEqual(norm1.timestamps['1:1'], [0, 4623]);

  // 3. Invalid/empty/inverted payloads return null so playback falls back silently to EveryAyah
  assert.equal(run(`normalizeMp3QuranTimings(2, [], '${baseUrl}')`), null);
  assert.equal(run(`normalizeMp3QuranTimings(2, null, '${baseUrl}')`), null);
  assert.equal(run(`normalizeMp3QuranTimings(2, [{ ayah: 0, start_time: 0, end_time: 4000 }], '${baseUrl}')`), null);
  assert.equal(run(`normalizeMp3QuranTimings(2, [{ ayah: 1, start_time: 5000, end_time: 3000 }], '${baseUrl}')`), null);
  assert.equal(run(`normalizeMp3QuranTimings(2, [{ ayah: 1, start_time: 0, end_time: 5000 }], '')`), null);
});

test('clampSettingInt clamps 0, negative, and out-of-range settings instead of resetting 0 to default', () => {
  const { run } = loadApp();
  // staleDays: [3, 120], fallback 30
  assert.equal(run(`clampSettingInt('0', 3, 120, 30)`), 3);
  assert.equal(run(`clampSettingInt(0, 3, 120, 30)`), 3);
  assert.equal(run(`clampSettingInt('-5', 3, 120, 30)`), 3);
  assert.equal(run(`clampSettingInt('999', 3, 120, 30)`), 120);
  assert.equal(run(`clampSettingInt('', 3, 120, 30)`), 30);
  assert.equal(run(`clampSettingInt('abc', 3, 120, 30)`), 30);
  assert.equal(run(`clampSettingInt('14', 3, 120, 30)`), 14);

  // dailyTarget: [1, 100], fallback 10
  assert.equal(run(`clampSettingInt('0', 1, 100, 10)`), 1);
  assert.equal(run(`clampSettingInt('-5', 1, 100, 10)`), 1);
  assert.equal(run(`clampSettingInt('150', 1, 100, 10)`), 100);
  assert.equal(run(`clampSettingInt('', 1, 100, 10)`), 10);
});

test('Brush Mode setup painting does not inflate dailyLog for unmemorized pages, but logs reviews for memorized pages', () => {
  const { run } = loadApp();
  assert.equal(run(`shouldLogBrushPaint('none', 'mastered')`), false);
  assert.equal(run(`shouldLogBrushPaint('none', 'weak')`), false);
  assert.equal(run(`shouldLogBrushPaint('mastered', 'shaky')`), true);
  assert.equal(run(`shouldLogBrushPaint('shaky', 'mastered')`), true);
  assert.equal(run(`shouldLogBrushPaint('mastered', 'none')`), false);

  // Painting an unmemorized page (p.30) with shouldLogBrushPaint does NOT add to today's dailyLog
  run(`applyPageStatusToggle(30, 'mastered', shouldLogBrushPaint(getPage(30).status, 'mastered'))`);
  assert.equal(run(`getPage(30).status`), 'mastered');
  assert.equal(run(`(state.dailyLog[todayStr()] || []).includes(30)`), false);

  // Updating an already-memorized page (p.30 -> shaky) DOES log today's review
  run(`applyPageStatusToggle(30, 'shaky', shouldLogBrushPaint(getPage(30).status, 'shaky'))`);
  assert.equal(run(`getPage(30).status`), 'shaky');
  assert.equal(run(`(state.dailyLog[todayStr()] || []).includes(30)`), true);
});

test('Share Card RTL ratio and Arabic days pluralization helpers format cleanly across all counts', () => {
  const { run } = loadApp();
  assert.equal(run(`formatShareRatio(505, 604)`), '505 من 604');
  assert.equal(run(`formatShareRatio(110, 114)`), '110 من 114');

  assert.equal(run(`formatArabicDays(0)`), '0 أيام');
  assert.equal(run(`formatArabicDays(1)`), 'يوم واحد');
  assert.equal(run(`formatArabicDays(2)`), 'يومان');
  assert.equal(run(`formatArabicDays(3)`), '3 أيام');
  assert.equal(run(`formatArabicDays(4)`), '4 أيام');
  assert.equal(run(`formatArabicDays(10)`), '10 أيام');
  assert.equal(run(`formatArabicDays(11)`), '11 يوماً');
  assert.equal(run(`formatArabicDays(30)`), '30 يوماً');
  assert.equal(run(`formatArabicDays(-2)`), '0 أيام');
  assert.equal(run(`isFeedbackConfigured()`), true);
});

test('computeMapGridNavPage navigates 604-page RTL map grid cleanly and clamps bounds', () => {
  const { run } = loadApp();
  // RTL: ArrowLeft advances (+1), ArrowRight goes back (-1)
  assert.equal(run(`computeMapGridNavPage(1, 'ArrowLeft', 21)`), 2);
  assert.equal(run(`computeMapGridNavPage(1, 'ArrowRight', 21)`), 1);
  assert.equal(run(`computeMapGridNavPage(604, 'ArrowLeft', 21)`), 604);
  assert.equal(run(`computeMapGridNavPage(604, 'ArrowRight', 21)`), 603);
  // Desktop 21-col row step vs Mobile 7-col row step
  assert.equal(run(`computeMapGridNavPage(1, 'ArrowDown', 21)`), 22);
  assert.equal(run(`computeMapGridNavPage(22, 'ArrowUp', 21)`), 1);
  assert.equal(run(`computeMapGridNavPage(1, 'ArrowDown', 7)`), 8);
  assert.equal(run(`computeMapGridNavPage(5, 'ArrowUp', 7)`), 1);
  assert.equal(run(`computeMapGridNavPage(600, 'ArrowDown', 21)`), 604);
  // Home / End
  assert.equal(run(`computeMapGridNavPage(150, 'Home', 21)`), 1);
  assert.equal(run(`computeMapGridNavPage(150, 'End', 21)`), 604);
});

test('Wave 3 helpers: toArabicIndic, getJuzForPage, isSinglePageSurah, and Demo Mode report tag', () => {
  const { run } = loadApp();
  assert.equal(run(`toArabicIndic(1)`), '١');
  assert.equal(run(`toArabicIndic(286)`), '٢٨٦');
  assert.equal(run(`toArabicIndic(604)`), '٦٠٤');
  assert.equal(run(`toArabicIndic(0)`), '٠');

  assert.equal(run(`getJuzForPage(1)`), 1);
  assert.equal(run(`getJuzForPage(21)`), 1);
  assert.equal(run(`getJuzForPage(121)`), 7);
  assert.equal(run(`getJuzForPage(201)`), 11);
  assert.equal(run(`getJuzForPage(604)`), 30);

  assert.equal(run(`isSinglePageSurah(SURAHS[0])`), true);   // Al-Fatihah (1..1)
  assert.equal(run(`isSinglePageSurah(SURAHS[1])`), false);  // Al-Baqarah (2..49)
  assert.equal(run(`isSinglePageSurah(SURAHS[111])`), true); // Al-Ikhlas (604..604)

  // Normal report has no demo warning; Demo Mode report includes demo warning banner
  assert.equal(run(`generateAnalysisReport().includes('وضع المعاينة التجريبية')`), false);
  assert.equal(run(`(isDemoMode = true, generateAnalysisReport().includes('وضع المعاينة التجريبية'))`), true);
});

test('Tab 1 Mushaf redesign: lastReadPage persistence, smart Surah target page, and cross-tab return origin', () => {
  const { run, store } = loadApp();
  // Default fresh user resolves to Page 1
  assert.equal(run(`resolveInitialMushafPage({ settings: {}, pages: {} }, 0)`), 1);
  // Falls back to weak > shaky > first memorized page when no lastReadPage is set
  assert.equal(run(`resolveInitialMushafPage({ settings: {}, pages: { 50: { status: 'mastered' }, 96: { status: 'weak' } } }, 0)`), 96);
  assert.equal(run(`resolveInitialMushafPage({ settings: {}, pages: { 50: { status: 'mastered' }, 77: { status: 'shaky' } } }, 0)`), 77);
  // Legacy LAST_PAGE_KEY respected if settings.lastReadPage is unset
  assert.equal(run(`resolveInitialMushafPage({ settings: {}, pages: { 96: { status: 'weak' } } }, 42)`), 42);
  // saveLastReadPage persists to both state.settings.lastReadPage and LAST_PAGE_KEY
  run(`saveLastReadPage(96)`);
  assert.equal(run(`state.settings.lastReadPage`), 96);
  assert.equal(run(`getLastReadPage()`), 96);
  assert.equal(store.miqyas_last_page_v1, '96');
  assert.equal(run(`resolveInitialMushafPage(state, 1)`), 96);

  // Smart Surah target page prefers weak > shaky > bookmark > overdue > start
  run(`state.pages[77] = { status: 'mastered', lastReviewed: todayStr() }`);
  run(`state.pages[80] = { status: 'shaky', lastReviewed: todayStr() }`);
  run(`state.pages[85] = { status: 'weak', lastReviewed: todayStr() }`);
  assert.deepEqual(run(`getSmartPageForUnit(77, 106, {})`), { page: 85, reason: 'weak' });
  run(`state.pages[85].status = 'mastered'`);
  assert.deepEqual(run(`getSmartPageForUnit(77, 106, {})`), { page: 80, reason: 'shaky' });
  assert.deepEqual(run(`getSmartPageForUnit(1, 1, {})`), { page: 1, reason: 'start' });

  // Cross-tab return origin helper
  assert.deepEqual(run(`buildReaderReturnOrigin('quiz')`), { tab: 'quiz', label: 'العودة إلى اختبرني' });
  assert.deepEqual(run(`buildReaderReturnOrigin('review')`), { tab: 'review', label: 'العودة إلى ورد اليوم' });
  assert.deepEqual(run(`buildReaderReturnOrigin('mutashabihat')`), { tab: 'mutashabihat', label: 'العودة إلى المتشابهات' });
  assert.equal(run(`buildReaderReturnOrigin('mushaf')`), null);
});

test('Multi-select Quick Fill (collectQuickFillPages) & Daily Quran Quote (getDailyQuoteIndex)', () => {
  const { run } = loadApp();
  // Arbitrary Juzs (Juz 1 = 1..21 = 21 pages, Juz 30 = 582..604 = 23 pages => 44 unique sorted pages)
  const juzPages = run(`collectQuickFillPages('juzs', [30, 1])`);
  assert.equal(juzPages.length, 44);
  assert.equal(juzPages[0], 1);
  assert.equal(juzPages[juzPages.length - 1], 604);

  // Arbitrary Surahs (Al-Fatihah p1, Al-Mulk p562-564, Al-Ikhlas p604, An-Nas p604 -> deduplicates 604)
  const surahPages = run(`collectQuickFillPages('surahs', [114, 1, 67, 112])`);
  assert.deepEqual(surahPages, [1, 562, 563, 564, 604]);

  // Empty / invalid IDs
  assert.deepEqual(run(`collectQuickFillPages('juzs', [])`), []);
  assert.deepEqual(run(`collectQuickFillPages('surahs', [999, -1])`), []);

  // Curated 22 daily quotes & non-repeating consecutive-day index
  assert.equal(run(`DAILY_QURAN_QUOTES.length`), 22);
  const d1 = run(`getDailyQuoteIndex('2026-12-27', 22)`);
  const d2 = run(`getDailyQuoteIndex('2026-12-28', 22)`);
  const d3 = run(`getDailyQuoteIndex('2026-12-29', 22)`);
  assert.ok(d1 >= 0 && d1 < 22);
  assert.notEqual(d1, d2);
  assert.notEqual(d2, d3);
  assert.equal(run(`getDailyQuoteIndex('2026-12-27', 22)`), d1); // deterministic
});

test('Upgrades 1-3: progressive passage reveal, offline ayah search, ayah-to-ayah Mutashabih linking & quiz queue', () => {
  const { run } = loadApp();
  // 1. Progressive passage reveal state
  assert.equal(run(`advancePassageReveal(0, 5, 'next')`), 1);
  assert.equal(run(`advancePassageReveal(1, 5, 'next')`), 2);
  assert.equal(run(`advancePassageReveal(5, 5, 'next')`), 5);
  assert.equal(run(`advancePassageReveal(1, 5, 'full')`), 5);

  // 2. Offline 6,236-ayah phrase search on real bundled Mushaf JSON
  const bundled = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'mushaf-uthmani-604.json'), 'utf8'));
  const matches = run(`searchOfflineAyahs('قردة خاسئين', '7:166', 6, ${JSON.stringify(bundled.pages)})`);
  assert.ok(matches.length >= 1);
  assert.equal(matches[0].key, '2:65');
  assert.equal(matches[0].page, 10);

  // 3. Ayah-to-Ayah Mutashabih linking & deduplication + sanitizeBackup preservation
  const list = [];
  const res1 = run(`((list) => {
    const a1 = { key: '7:166', surah: 7, surahName: 'الأعراف', ayah: 166, page: 172 };
    const a2 = { key: '2:65', surah: 2, surahName: 'البقرة', ayah: 65, page: 10 };
    const r1 = upsertAyahMutashabihPair(list, a1, a2, 'الأعراف: فقلنا لهم / البقرة: فقلنا لهم');
    const r2 = upsertAyahMutashabihPair(list, a2, a1, 'ضابط محدّث');
    return { added1: r1.added, updated2: r2.updated, len: list.length, item: list[0] };
  })(${JSON.stringify(list)})`);
  assert.equal(res1.added1, true);
  assert.equal(res1.updated2, true);
  assert.equal(res1.len, 1);
  assert.equal(res1.item.ayah1Key, '2:65');
  assert.equal(res1.item.ayah2Key, '7:166');
  assert.equal(res1.item.note, 'ضابط محدّث');

  const sanitized = run(`sanitizeBackup({ pages: {}, mutashabihat: [{ p1: 10, p2: 172, ayah1Key: '2:65', ayah2Key: '7:166', note: 'ضابط', masteryStatus: 'confused', streak: 0 }] })`);
  assert.equal(sanitized.mutashabihat[0].ayah1Key, '2:65');
  assert.equal(sanitized.mutashabihat[0].ayah2Key, '7:166');
  assert.equal(sanitized.mutashabihat[0].masteryStatus, 'confused');

  // 4. Mutashabihat Quiz queue prioritizes personal confused > solid > curated library
  const q = run(`buildMutashabihatQuizQueue(
    [
      { id: 'm1', p1: 12, p2: 53, note: 'solid pair', masteryStatus: 'solid' },
      { id: 'm2', p1: 10, p2: 172, ayah1Key: '2:65', ayah2Key: '7:166', note: 'confused pair', masteryStatus: 'confused' }
    ],
    MUTASHABIHAT_LIBRARY,
    { 9: { status: 'mastered' }, 10: { status: 'mastered' }, 12: { status: 'mastered' } },
    null,
    5
  )`);
  assert.equal(q[0].id, 'm2'); // confused personal first
  assert.equal(q[1].id, 'm1'); // solid personal second
  assert.ok(q.length >= 3);    // supplemented with matching curated library items
});

test('Feature Batch 1: Wird session progression, Backlog Relief spreading, and Khatmah pacing engine', () => {
  const { run } = loadApp();

  // 1. Wird session creation & progression
  const sess = run(`(() => {
    const s = createWirdSession([{ p: 10 }, { p: 12 }, { p: 15 }, { p: 20 }], 3);
    const step1 = advanceWirdSession(s, true);
    const step2 = advanceWirdSession(s, false); // skipped
    const step3 = advanceWirdSession(s, true);
    return { total: s.total, completed: s.completedCount, active: s.active, step1, step2, step3 };
  })()`);
  assert.equal(sess.total, 3);
  assert.equal(sess.completed, 2);
  assert.equal(sess.active, false);
  assert.deepEqual(sess.step1, { done: false, nextPage: 12 });
  assert.deepEqual(sess.step2, { done: false, nextPage: 15 });
  assert.deepEqual(sess.step3, { done: true, nextPage: null });

  // 2. Backlog Relief: 39 overdue pages spread over 5 days -> 10 today + 29 across +1..+4 without mutating statuses
  const spread = run(`(() => {
    const old = dateOffsetStr(40);
    for (let p = 1; p <= 39; p++) {
      state.pages[String(p)] = { status: p <= 5 ? 'weak' : 'mastered', note: '', lastReviewed: old };
    }
    const qBefore = buildReviewQueue();
    const plan = buildBacklogSpreadPlan(qBefore, 10, 5, todayStr());
    state.reviewDeferrals = plan.deferrals;
    const qAfter = buildReviewQueue();
    const uniqueDates = [...new Set(Object.values(plan.deferrals))].sort();
    const pruned = pruneExpiredDeferrals({ 1: dateOffsetStr(1), 2: todayStr(), 3: dateAddDays(todayStr(), 2) }, todayStr());
    return {
      beforeLen: qBefore.length,
      afterLen: qAfter.length,
      keepToday: plan.keepTodayCount,
      deferred: plan.deferredCount,
      uniqueDateCount: uniqueDates.length,
      weakStillFirst: qAfter[0].p <= 5,
      statusUntouched: state.pages['39'].lastReviewed === old && state.pages['39'].status === 'mastered',
      prunedKeys: Object.keys(pruned)
    };
  })()`);
  assert.equal(spread.beforeLen, 39);
  assert.equal(spread.afterLen, 10);
  assert.equal(spread.keepToday, 10);
  assert.equal(spread.deferred, 29);
  assert.equal(spread.uniqueDateCount, 4); // days +1, +2, +3, +4
  assert.equal(spread.weakStillFirst, true);
  assert.equal(spread.statusUntouched, true);
  assert.deepEqual(spread.prunedKeys, ['3']);

  // 3. Khatmah Planner pacing (ahead / onTrack / behind / completed) + automatic tracking & Undo rollback
  const paceAhead = run(`calculateKhatmahPace({ startDate: '2026-01-01', targetDate: '2026-01-31', scope: 'all', totalPages: 300, reviewedPages: Array.from({length: 120}, (_, i) => i + 1) }, '2026-01-11')`);
  assert.equal(paceAhead.status, 'ahead');
  assert.equal(paceAhead.expectedByToday, 100);
  assert.equal(paceAhead.delta, 20);
  assert.equal(paceAhead.pagesPerDay, Math.ceil(180 / 20)); // 9

  const paceBehind = run(`calculateKhatmahPace({ startDate: '2026-01-01', targetDate: '2026-01-31', scope: 'all', totalPages: 300, reviewedPages: [1, 2, 3, 4, 5] }, '2026-01-11')`);
  assert.equal(paceBehind.status, 'behind');
  assert.equal(paceBehind.pagesPerDay, Math.ceil(295 / 20)); // 15

  const paceDone = run(`calculateKhatmahPace({ startDate: '2026-01-01', targetDate: '2026-01-31', scope: 'memorized', totalPages: 3, reviewedPages: [1, 2, 3] }, '2026-01-05')`);
  assert.equal(paceDone.status, 'completed');
  assert.equal(paceDone.pagesPerDay, 0);

  // Automatic tracking in setPageData + rollback via restorePageSnapshot
  const track = run(`(() => {
    state.khatmahPlan = { startDate: todayStr(), targetDate: dateAddDays(todayStr(), 10), scope: 'memorized', totalPages: 20, reviewedPages: [] };
    const snap = snapshotPage(50);
    setPageData(50, { status: 'mastered', lastReviewed: todayStr() }, true);
    const afterLog = state.khatmahPlan.reviewedPages.includes(50);
    restorePageSnapshot(snap);
    const afterUndo = state.khatmahPlan.reviewedPages.includes(50);
    return { afterLog, afterUndo };
  })()`);
  assert.equal(track.afterLog, true);
  assert.equal(track.afterUndo, false);
});

test('Feature Batch 2: Hizb/Quarter formatting, Ayah Endings split, Tahfiz loop + Basmalah polish, Reading Ribbon, and SW audio cache preservation', () => {
  const { run } = loadApp();

  // 1. Hizb & Quarter formatting (1..240)
  assert.equal(run(`formatHizbQuarter(1)`), 'الحزب 1');
  assert.equal(run(`formatHizbQuarter(2)`), 'ربع ح 1');
  assert.equal(run(`formatHizbQuarter(3)`), 'نصف ح 1');
  assert.equal(run(`formatHizbQuarter(4)`), '¾ ح 1');
  assert.equal(run(`formatHizbQuarter(97)`), 'الحزب 25');
  assert.equal(run(`formatHizbQuarter(98)`), 'ربع ح 25');
  assert.equal(run(`formatHizbQuarter(240)`), '¾ ح 60');
  assert.equal(run(`formatHizbQuarter(0)`), '');

  // 2. Ayah Endings splitting (ignores standalone waqf marks; <6 words rejected; 6-9 hides 2; 10+ hides 3)
  assert.equal(run(`splitAyahEnding('قُلْ هُوَ ٱللَّهُ أَحَدٌ')`), null);
  assert.equal(run(`splitAyahEnding('وَمَا يَعْلَمُ تَأْوِيلَهُ ۖ إِلَّا ٱللَّهُ')`), null); // 5 real words + waqf mark
  const s7 = run(`splitAyahEnding('ذَٰلِكَ ٱلْكِتَٰبُ لَا رَيْبَ ۛ فِيهِ ۛ هُدًى لِّلْمُتَّقِينَ')`);
  assert.equal(s7.wordCount, 7);
  assert.equal(s7.hiddenWordCount, 2);
  assert.equal(s7.ending, 'هُدًى لِّلْمُتَّقِينَ');
  const s11 = run(`splitAyahEnding('ٱلَّذِينَ يُؤْمِنُونَ بِٱلْغَيْبِ وَيُقِيمُونَ ٱلصَّلَوٰةَ وَمِمَّا رَزَقْنَٰهُمْ يُنفِقُونَ وَبِٱلْءَاخِرَةِ هُمْ يُوقِنُونَ')`);
  assert.equal(s11.hiddenWordCount, 3);
  assert.equal(s11.ending, 'وَبِٱلْءَاخِرَةِ هُمْ يُوقِنُونَ');

  // 3. Tahfiz loop transitions & Basmalah skip on repeats #2..N
  const ts = { '2:1': [4100, 7500], '1:1': [0, 3500], '9:1': [250, 4200] };
  assert.equal(run(`computeTahfizSeekMs(2, 1, ${JSON.stringify(ts)}, 1)`), 0);    // repeat #1 plays Basmalah
  assert.equal(run(`computeTahfizSeekMs(2, 1, ${JSON.stringify(ts)}, 2)`), 4100); // repeat #2 skips Basmalah
  assert.equal(run(`computeTahfizSeekMs(1, 1, ${JSON.stringify(ts)}, 2)`), 0);    // Surah 1 Basmalah IS ayah 1
  assert.equal(run(`computeTahfizSeekMs(9, 1, ${JSON.stringify(ts)}, 1)`), 250);  // Surah 9 has no Basmalah

  assert.deepEqual(run(`stepTahfizLoop({ ayahIndex: 0, queueLength: 2, ayahRep: 1, ayahRepeat: 3, rangeLoop: 1, rangeRepeat: 2 })`), { action: 'repeatAyah', ayahIndex: 0, ayahRep: 2, rangeLoop: 1 });
  assert.deepEqual(run(`stepTahfizLoop({ ayahIndex: 0, queueLength: 2, ayahRep: 3, ayahRepeat: 3, rangeLoop: 1, rangeRepeat: 2 })`), { action: 'nextAyah', ayahIndex: 1, ayahRep: 1, rangeLoop: 1 });
  assert.deepEqual(run(`stepTahfizLoop({ ayahIndex: 1, queueLength: 2, ayahRep: 3, ayahRepeat: 3, rangeLoop: 1, rangeRepeat: 2 })`), { action: 'repeatRange', ayahIndex: 0, ayahRep: 1, rangeLoop: 2 });
  assert.deepEqual(run(`stepTahfizLoop({ ayahIndex: 1, queueLength: 2, ayahRep: 3, ayahRepeat: 3, rangeLoop: 2, rangeRepeat: 2 })`), { action: 'done', ayahIndex: 1, ayahRep: 3, rangeLoop: 2 });

  // 4. Single movable Reading Ribbon stays completely separate from ayahBookmarks & persists in sanitizeBackup
  run(`setReadingRibbon({ page: 96, key: '4:108', surah: 4, ayah: 108 })`);
  assert.equal(run(`state.readingRibbon.ayahKey`), '4:108');
  assert.equal(run(`Object.keys(state.ayahBookmarks).length`), 0);
  run(`setReadingRibbon({ page: 10, key: '2:65', surah: 2, ayah: 65 })`);
  assert.equal(run(`state.readingRibbon.ayahKey`), '2:65');
  const san = run(`sanitizeBackup({ pages: {}, readingRibbon: { page: 10, ayahKey: '2:65', updatedAt: '2026-12-28' } })`);
  assert.equal(san.readingRibbon.ayahKey, '2:65');
  assert.equal(san.readingRibbon.page, 10);

  // 5. sw.js explicitly preserves atqin-audio-offline-v1 across cache bumps
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  assert.ok(swSrc.includes("AUDIO_OFFLINE_CACHE = 'atqin-audio-offline-v1'"));
  assert.ok(swSrc.includes('k !== AUDIO_OFFLINE_CACHE'));
});

test('Wird Session UX upgrade: middle-card start, non-consecutive queue nav, and re-confirming same grade without toggling off', () => {
  const { run } = loadApp();

  // 1. Starting from middle card 425 in non-consecutive queue [420, 425, 530, 531]
  const s = run(`createWirdSession([{ p: 420 }, { p: 425 }, { p: 530 }, { p: 531 }], 10, 425)`);
  assert.deepEqual(s.queue, [420, 425, 530, 531]);
  assert.equal(s.index, 1);
  assert.equal(s.active, true);

  // 2. Forward/backward queue navigation across non-consecutive pages
  const nav = run(`(() => {
    const sess = createWirdSession([420, 425, 530, 531], 10, 425);
    const back = stepWirdQueueNav(sess, -1); // -> 420
    const fwd1 = stepWirdQueueNav(sess, 1);  // -> 425
    const fwd2 = stepWirdQueueNav(sess, 1);  // -> 530
    const fwd3 = stepWirdQueueNav(sess, 1);  // -> 531
    const end = stepWirdQueueNav(sess, 1);   // -> finished
    return { back, fwd1, fwd2, fwd3, end };
  })()`);
  assert.equal(nav.back.page, 420);
  assert.equal(nav.fwd1.page, 425);
  assert.equal(nav.fwd2.page, 530);
  assert.equal(nav.fwd3.page, 531);
  assert.equal(nav.end.finished, true);

  // 3. Re-tapping already-active status (shaky -> shaky) during Wird session confirms review, never toggles to none, advances to next uncompleted page, and Undo reverts cleanly
  const reconfirm = run(`(() => {
    const oldDate = dateOffsetStr(5);
    state.pages['420'] = { status: 'shaky', note: '', lastReviewed: oldDate };
    state.pages['425'] = { status: 'shaky', note: '', lastReviewed: oldDate, toggledOn: todayStr(), prevStatus: 'none' };
    state.pages['530'] = { status: 'weak', note: '', lastReviewed: oldDate };
    state.pages['531'] = { status: 'shaky', note: '', lastReviewed: oldDate };
    wirdSession = createWirdSession([420, 425, 530, 531], 10, 425);
    readerPage = 425;
    setReaderPageStatus('shaky');
    const afterGrade = {
      status425: getPage(425).status,
      reviewedToday425: getPage(425).lastReviewed === todayStr(),
      loggedToday425: (state.dailyLog[todayStr()] || []).includes(425),
      completedPages: [...wirdSession.completedPages],
      nextIndex: wirdSession.index,
      nextPage: wirdSession.queue[wirdSession.index]
    };
    runToastUndo();
    const afterUndo = {
      status425: getPage(425).status,
      oldDateRestored: getPage(425).lastReviewed === oldDate,
      completedPages: [...wirdSession.completedPages],
      index: wirdSession.index
    };
    return { afterGrade, afterUndo };
  })()`);
  assert.equal(reconfirm.afterGrade.status425, 'shaky');
  assert.equal(reconfirm.afterGrade.reviewedToday425, true);
  assert.equal(reconfirm.afterGrade.loggedToday425, true);
  assert.deepEqual(reconfirm.afterGrade.completedPages, [425]);
  assert.equal(reconfirm.afterGrade.nextPage, 530);
  assert.equal(reconfirm.afterUndo.status425, 'shaky');
  assert.equal(reconfirm.afterUndo.oldDateRestored, true);
  assert.deepEqual(reconfirm.afterUndo.completedPages, []);
  assert.equal(reconfirm.afterUndo.index, 1);
});

test('Mobile Zero-Scroll Mushaf Auto-Fit helpers: binary search bounds, proportional line-height, cache keys & manual-zoom reset', () => {
  const { run } = loadApp();

  // 1. Default setting is backward-compatible with readerAutoFit === true
  assert.equal(run('state.settings.readerAutoFit'), true);
  assert.deepEqual(run('MUSHAF_FIT_BOUNDS'), { minRem: 0.95, maxRem: 2.15, precision: 0.02 });

  // 2. Binary search converges accurately to max fitting font size within precision
  const fitDense = run('binarySearchFitSize(0.95, 2.15, 0.02, rem => rem <= 1.24)');
  assert.ok(fitDense >= 1.22 && fitDense <= 1.24, `expected ~1.24, got ${fitDense}`);
  const fitSparse = run('binarySearchFitSize(0.95, 2.15, 0.02, rem => rem <= 3.0)');
  assert.equal(fitSparse, 2.15);
  const fitFloor = run('binarySearchFitSize(0.95, 2.15, 0.02, rem => rem <= 0.5)');
  assert.equal(fitFloor, 0.95);

  // 3. Proportional line-height increases smoothly from dense (0.95rem) to spacious (2.15rem)
  const lhMin = run('computeAutoFitLineHeight(0.95)');
  const lhMid = run('computeAutoFitLineHeight(1.55)');
  const lhMax = run('computeAutoFitLineHeight(2.15)');
  assert.ok(lhMin >= 1.75 && lhMin <= 1.85, `lhMin=${lhMin}`);
  assert.ok(lhMid > lhMin && lhMid < lhMax, `lhMid=${lhMid}`);
  assert.ok(lhMax >= 2.28 && lhMax <= 2.38, `lhMax=${lhMax}`);

  // 4. Deterministic cache key per (page, vw, vh, flags)
  assert.equal(run(`makeMushafFitCacheKey(48, 375, 812, '')`), '48:375x812:');
  assert.equal(run(`makeMushafFitCacheKey(604, 360.4, 800.2, 'tj,demo')`), '604:360x800:tj,demo');
  assert.notEqual(
    run(`makeMushafFitCacheKey(48, 360, 800, '')`),
    run(`makeMushafFitCacheKey(48, 375, 812, '')`)
  );

  // 5. Manual zoom escape hatch disables auto-fit, and resetMushafAutoFit restores it
  const zoomFlow = run(`(() => {
    adjustReaderFont(1);
    const afterManual = state.settings.readerAutoFit;
    resetMushafAutoFit();
    const afterReset = state.settings.readerAutoFit;
    return { afterManual, afterReset };
  })()`);
  assert.equal(zoomFlow.afterManual, false);
  assert.equal(zoomFlow.afterReset, true);
});

test('Mutashabihat Radar integration: memorized-scope filtering, exact next-ayah continuation, cursive-safe grapheme diff HTML & quiz pool', () => {
  const { run } = loadApp();
  const mushaf = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'mushaf-uthmani-604.json'), 'utf8'));
  const radar = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'mutashabihat-radar.json'), 'utf8'));

  // 1. Default settings are backward-compatible
  assert.equal(run('state.settings.radarLayerEnabled'), false);
  assert.equal(run('state.settings.radarScope'), 'memorized');
  assert.equal(run('resolveEffectiveRadarScope({ radarScope: "memorized" }, {})'), 'all');
  assert.equal(run('resolveEffectiveRadarScope({ radarScope: "memorized" }, { 1: { status: "mastered" } })'), 'memorized');

  // 2. Memorized-scope filtering on real bundled radar graph (6:151 <-> 17:31 on pages 148 & 285)
  const core = require('../js/mutashabihat-core');
  const byKey = new Map();
  for (const [p, tuples] of Object.entries(mushaf.pages)) {
    for (const t of tuples) {
      byKey.set(`${t[0]}:${t[1]}`, { key: `${t[0]}:${t[1]}`, surah: t[0], ayah: t[1], page: Number(p), surahName: '', text: core.stripLeadingBasmala(t[2], t[0], t[1]) });
    }
  }
  const res = run(`(() => {
    bundledMushafPages = ${JSON.stringify({ 148: mushaf.pages['148'], 285: mushaf.pages['285'], 74: mushaf.pages['74'], 183: mushaf.pages['183'] })};
    offlineAyahSearchIndex = null;
    offlineAyahByKeyMap = null;
    const sampleRadar = {
      v: 1,
      graph: {
        '6:151': ${JSON.stringify(radar.graph['6:151'])},
        '3:182': ${JSON.stringify(radar.graph['3:182'])}
      }
    };
    const pagesOnly6 = { 148: { status: 'mastered' } };
    const pagesBoth = { 148: { status: 'mastered' }, 285: { status: 'shaky' }, 74: { status: 'mastered' }, 183: { status: 'mastered' } };
    const memOnly6 = getAyahRadarLinks('6:151', sampleRadar, pagesOnly6, 'memorized');
    const memBoth = getAyahRadarLinks('6:151', sampleRadar, pagesBoth, 'memorized');
    const next3_182 = getNextAyahContinuation('3:182', null, 5);
    const next8_51 = getNextAyahContinuation('8:51', null, 5);
    const rA = findOfflineAyahByKey('6:151');
    const rB = findOfflineAyahByKey('17:31');
    const link17 = memBoth.find(x => x.targetKey === '17:31');
    const diffHtml = renderRadarDiffPairHtml(rA.text, rB.text, link17.spanA, link17.spanB, 6, 151, 17, 31);
    const quizEntries = buildRadarQuizEntries(sampleRadar, pagesBoth, null, 10);
    const mergedQ = buildMutashabihatQuizQueue([], [], pagesBoth, null, 10, quizEntries);
    return { memOnly6Len: memOnly6.length, memBothTargets: memBoth.map(x => x.targetKey), next3_182, next8_51, diffHtml, quizSources: mergedQ.map(x => x.source) };
  })()`);

  assert.equal(res.memOnly6Len, 0);
  assert.ok(res.memBothTargets.includes('17:31'));
  assert.ok(res.next3_182.includes('ٱلَّذِينَ') && res.next3_182.endsWith('…'));
  assert.ok(res.next8_51.includes('كَدَأْبِ') && res.next8_51.endsWith('…'));
  // Mid-word grapheme highlight uses .rd-char-diff (no padding/border break!) and preserves diacritics
  assert.ok(res.diffHtml.htmlA.includes('<span class="rd-char-diff">كُ</span>'));
  assert.ok(res.diffHtml.htmlB.includes('<span class="rd-char-diff-b">هُ</span>'));
  assert.ok(res.quizSources.includes('radar'));

  // 3. sw.js precaches both mutashabihat-core.js and mutashabihat-radar.json while preserving offline audio cache
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  assert.ok(swSrc.includes('./js/mutashabihat-core.js'));
  assert.ok(swSrc.includes('./data/mutashabihat-radar.json'));
  assert.ok(swSrc.includes('k !== AUDIO_OFFLINE_CACHE'));
});

test('Tab 1 mobile install pill visibility & Tap-to-Toggle HUD one-time hint logic', () => {
  const { run, store } = loadApp();

  // 1. Mobile install pill only shows when NOT standalone AND (beforeinstallprompt OR iOS Safari)
  assert.equal(run('shouldShowMobileInstallPill(true, true, true)'), false);
  assert.equal(run('shouldShowMobileInstallPill(false, false, false)'), false);
  assert.equal(run('shouldShowMobileInstallPill(false, true, false)'), true);
  assert.equal(run('shouldShowMobileInstallPill(false, false, true)'), true);

  // 2. First screen-tap HUD hide persists one-time hint flag
  const hudFlow = run(`(() => {
    toggleFocusMode(true, true);
    const hidden1 = mushafFocusMode;
    toggleFocusMode(false, true);
    const hidden2 = mushafFocusMode;
    return { hidden1, hidden2 };
  })()`);
  assert.equal(hudFlow.hidden1, true);
  assert.equal(hudFlow.hidden2, false);
  assert.equal(store['atqin_hud_tap_hint_seen'], '1');
});

test('Mobile polish: span-scoped Radar diff on 15:58 <-> 11:70 & hudHidden cache key separation', () => {
  const { run } = loadApp();
  const mushaf = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'mushaf-uthmani-604.json'), 'utf8'));
  const radar = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'mutashabihat-radar.json'), 'utf8'));
  const core = require('../js/mutashabihat-core');

  const findAyah = (key) => {
    for (const tuples of Object.values(mushaf.pages)) {
      for (const t of tuples) if (`${t[0]}:${t[1]}` === key) return t;
    }
    return null;
  };
  const a15 = findAyah('15:58');
  const a11 = findAyah('11:70');
  const ln = core.decodeRadarLinks(radar.graph['15:58']).find(x => x.targetKey === '11:70');
  assert.ok(ln, '15:58 -> 11:70 exists in radar');

  const out = run(`renderRadarDiffPairHtml(${JSON.stringify(a15[2])}, ${JSON.stringify(a11[2])}, ${JSON.stringify(ln.spanA)}, ${JSON.stringify(ln.spanB)}, 15, 58, 11, 70)`);
  // Leading 10 unrelated words of 11:70 are rendered as muted .rd-context with ZERO colored diff boxes
  assert.ok(out.htmlB.startsWith('<span class="rd-context">فَلَمَّا'), `expected leading context span, got: ${out.htmlB}`);
  assert.ok(!out.htmlB.slice(0, out.htmlB.indexOf('</span>')).includes('rd-word-b'));
  // Only localized trap words inside/at boundary of span are highlighted: مُجْرِمِينَ (A) vs لَا تَخَفْ & لُوطٍ (B)
  assert.ok(out.htmlA.includes('<span class="rd-word-a">مُّجْرِمِينَ</span>'));
  assert.ok(out.htmlB.includes('<span class="rd-word-b">لَا</span>'));
  assert.ok(out.htmlB.includes('<span class="rd-word-b">تَخَفْ</span>'));
  assert.ok(out.htmlB.includes('<span class="rd-word-b">لُوطٍۢ</span>'));

  // Distinct cache keys for HUD shown vs hidden
  assert.notEqual(
    run(`makeMushafFitCacheKey(178, 375, 812, 'hudShown')`),
    run(`makeMushafFitCacheKey(178, 375, 812, 'hudHidden')`)
  );
});

test('Full-text offline Quranic ayah search: Imla\'i -> Uthmani normalization, Surah:Ayah ref & memorized scope', () => {
  const { run } = loadApp();
  const mushaf = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'mushaf-uthmani-604.json'), 'utf8'));

  // Test across real bundled Mushaf pages containing all benchmark verses
  const subset = {
    2: mushaf.pages['2'],   // 2:2 (الكتاب), 2:3 (الصلاة)
    5: mushaf.pages['5'],   // 2:29 (السماوات)
    42: mushaf.pages['42'], // 2:255 (آية الكرسي), 2:256 (لا إكراه في الدين)
    270: mushaf.pages['270'] // 16:31 (جنات عدن)
  };

  const res = run(`(() => {
    bundledMushafPages = ${JSON.stringify(subset)};
    offlineAyahSearchIndex = null;
    offlineAyahByKeyMap = null;
    const keysOf = (q, opts) => searchAllOfflineAyahs(q, opts).matches.map(r => r.key);
    return {
      jannatAdn: keysOf('جنات عدن'),
      salah: keysOf('الصلاة'),
      samawatDef1: keysOf('السماوات'),
      samawatDef2: keysOf('السموات'),
      samawatIndef: keysOf('سماوات'),
      kitab1: keysOf('الكتاب'),
      kitab2: keysOf('الكتب'),
      ikrah: keysOf('لا اكراه في الدين'),
      refAscii: parseSurahAyahRef('2:255'),
      refEastern: parseSurahAyahRef('١٦:٣١'),
      memOnly270: keysOf('جنات عدن', { scope: 'memorized', pagesStatus: { 270: { status: 'mastered' } } }),
      memOnly2: keysOf('جنات عدن', { scope: 'memorized', pagesStatus: { 2: { status: 'mastered' } } })
    };
  })()`);

  assert.ok(res.jannatAdn.includes('16:31'), `jannatAdn=${res.jannatAdn}`);
  assert.ok(res.salah.includes('2:3'), `salah=${res.salah}`);
  assert.ok(res.samawatDef1.includes('2:255'), `samawatDef1=${res.samawatDef1}`);
  assert.ok(res.samawatDef2.includes('2:255'), `samawatDef2=${res.samawatDef2}`);
  assert.ok(res.samawatIndef.includes('2:29') && res.samawatIndef.includes('2:255'), `samawatIndef=${res.samawatIndef}`);
  assert.ok(res.kitab1.includes('2:2'), `kitab1=${res.kitab1}`);
  assert.ok(res.kitab2.includes('2:2'), `kitab2=${res.kitab2}`);
  assert.ok(res.ikrah.includes('2:256'), `ikrah=${res.ikrah}`);
  assert.deepEqual(res.refAscii, { surah: 2, ayah: 255, key: '2:255' });
  assert.deepEqual(res.refEastern, { surah: 16, ayah: 31, key: '16:31' });
  assert.ok(res.memOnly270.includes('16:31'));
  assert.equal(res.memOnly2.length, 0);
});

test('Performance helpers: seeded fit binary search, debounced nav save & dirty-tab memoized Radar', () => {
  const { run, store } = loadApp();
  const mushaf = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'mushaf-uthmani-604.json'), 'utf8'));
  const radar = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'mutashabihat-radar.json'), 'utf8'));

  const res = run(`(() => {
    // 1. Heuristic seed + seededBinarySearchFitSize converges accurately in <= 5 probes
    const denseAyahs = (${JSON.stringify(mushaf.pages['48'])}).map(([s, a, t]) => ({ surah: s, ayah: a, text: t }));
    const sparseAyahs = (${JSON.stringify(mushaf.pages['1'])}).map(([s, a, t]) => ({ surah: s, ayah: a, text: t }));
    const denseSeed = estimateMushafFitRem(denseAyahs, 375, 630);
    const sparseSeed = estimateMushafFitRem(sparseAyahs, 375, 630);

    let probes = 0;
    const targetRem = 1.24;
    const fitted = seededBinarySearchFitSize(0.95, 2.15, 0.025, denseSeed, (r) => {
      probes++;
      return r <= targetRem;
    });

    // 2. Debounced navigation save updates in-memory state without dirtying tabs or flushing immediately
    dirtyTabs.review = false;
    dirtyTabs.mutashabihat = false;
    const verBefore = appStateVersion;
    saveLastReadPage(212);
    const memPage = state.settings.lastReadPage;
    const verAfterNav = appStateVersion;
    const reviewDirtyAfterNav = dirtyTabs.review;
    flushPendingNavSave();
    const verAfterFlush = appStateVersion;
    const reviewDirtyAfterFlush = dirtyTabs.review;

    // Real mutation DOES bump appStateVersion & marks tabs dirty
    setPageData(212, { status: 'mastered', lastReviewed: '2026-12-30' }, false);
    const verAfterMut = appStateVersion;
    const reviewDirtyAfterMut = dirtyTabs.review;

    // 3. Pre-decoded O(1) Radar lookup & memoized tab items
    bundledMushafPages = { 148: ${JSON.stringify(mushaf.pages['148'])}, 285: ${JSON.stringify(mushaf.pages['285'])} };
    _offlineAyahPageMap = null;
    _offlineAyahRawMap = null;
    const sampleRadar = { v: 1, graph: { '6:151': ${JSON.stringify(radar.graph['6:151'])} } };
    const pagesBoth = { 148: { status: 'mastered' }, 285: { status: 'mastered' } };
    const hasLinkMem = hasAyahRadarLinks('6:151', sampleRadar, pagesBoth, 'memorized');
    const hasLinkNone = hasAyahRadarLinks('6:151', sampleRadar, {}, 'memorized');
    const list1 = getMemoizedRadarItems(sampleRadar, pagesBoth, 'memorized', 'all', '', 999);
    const list2 = getMemoizedRadarItems(sampleRadar, pagesBoth, 'memorized', 'all', '', 999);
    const list3 = getMemoizedRadarItems(sampleRadar, pagesBoth, 'memorized', 'all', '', 1000);

    return {
      denseSeed, sparseSeed, fitted, probes,
      memPage, verBefore, verAfterNav, reviewDirtyAfterNav,
      verAfterFlush, reviewDirtyAfterFlush, verAfterMut, reviewDirtyAfterMut,
      hasLinkMem, hasLinkNone,
      memoSameRef: list1 === list2,
      memoInvalidatedRef: list1 !== list3,
      memoLen: list1.length
    };
  })()`);

  assert.ok(res.sparseSeed > res.denseSeed, `sparse (${res.sparseSeed}) should seed larger than dense (${res.denseSeed})`);
  assert.ok(Math.abs(res.fitted - 1.24) <= 0.03, `fitted=${res.fitted}`);
  assert.ok(res.probes <= 6, `expected <= 6 probes, got ${res.probes}`);
  assert.equal(res.memPage, 212);
  assert.equal(res.verAfterNav, res.verBefore);
  assert.equal(res.reviewDirtyAfterNav, false);
  assert.equal(res.verAfterFlush, res.verBefore);
  assert.equal(res.reviewDirtyAfterFlush, false);
  assert.equal(store['miqyas_last_page_v1'], '212');
  assert.ok(res.verAfterMut > res.verBefore);
  assert.equal(res.reviewDirtyAfterMut, true);
  assert.equal(res.hasLinkMem, true);
  assert.equal(res.hasLinkNone, false);
  assert.equal(res.memoSameRef, true);
  assert.equal(res.memoInvalidatedRef, true);
  assert.ok(res.memoLen >= 1);
});

test('Drawer optimization: drawerCurrentOnly on page flips & single-row in-place update on page grade', () => {
  const { run } = loadApp();
  const res = run(`(() => {
    // Simulate rendered drawer meta with two Surah rows (p.1 and p.2-49)
    const row1 = { classList: { _s: new Set(['is-current']), toggle(c, v){ v ? this._s.add(c) : this._s.delete(c); }, contains(c){ return this._s.has(c); } }, innerHTML: 'init1' };
    const row2 = { classList: { _s: new Set(), toggle(c, v){ v ? this._s.add(c) : this._s.delete(c); }, contains(c){ return this._s.has(c); } }, innerHTML: 'init2' };
    _drawerRowsMeta = [
      { start: 1, end: 1, isCurrent: true, listIdx: 0, el: row1 },
      { start: 2, end: 49, isCurrent: false, listIdx: 1, el: row2 }
    ];
    dirtyTabs.drawerDataDirty = false;
    dirtyTabs.drawerCurrentOnly = true;

    // 1. O(1) current highlight move clears drawerCurrentOnly without dirtying data
    updateDrawerCurrentRowHighlight(12);
    const afterFlip = {
      row1Cur: row1.classList.contains('is-current'),
      row2Cur: row2.classList.contains('is-current'),
      dataDirty: dirtyTabs.drawerDataDirty,
      curOnly: dirtyTabs.drawerCurrentOnly
    };

    // 2. Single-page grade updates ONLY row2 in-place, leaving row1 untouched and drawerDataDirty === false
    setPageData(12, { status: 'mastered', lastReviewed: '2026-12-30' }, false);
    const afterSingleGrade = {
      row1Unchanged: row1.innerHTML === 'init1',
      row2Updated: row2.innerHTML !== 'init2' && row2.innerHTML.includes('البقرة'),
      dataDirty: dirtyTabs.drawerDataDirty,
      reviewDirty: dirtyTabs.review
    };

    // 3. Bulk markTabsDirty() sets drawerDataDirty = true
    markTabsDirty();
    const afterBulk = { dataDirty: dirtyTabs.drawerDataDirty };

    return { afterFlip, afterSingleGrade, afterBulk };
  })()`);

  assert.deepEqual(res.afterFlip, { row1Cur: false, row2Cur: true, dataDirty: false, curOnly: false });
  assert.deepEqual(res.afterSingleGrade, { row1Unchanged: true, row2Updated: true, dataDirty: false, reviewDirty: true });
  assert.deepEqual(res.afterBulk, { dataDirty: true });
});

test('Waves 1-3 ES Modules: all js/*.js native Node ESM import, named-export check, missing-import scan, acyclic DAG, sw.js precache & window bridge coverage', async () => {
  // 1. Dynamically discover EVERY ES feature module under js/*.js and import natively in Node
  const root = path.join(__dirname, '..');
  const nonLibJs = new Set(['data.js', 'mutashabihat-core.js', 'main.js']);
  const allJsFiles = fs.readdirSync(path.join(root, 'js'))
    .filter(f => f.endsWith('.js'))
    .sort();
  const modPaths = allJsFiles
    .filter(f => !nonLibJs.has(f))
    .map(f => 'js/' + f);
  assert.equal(modPaths.length, 11, `expected 11 feature modules under js/, got ${modPaths.join(', ')}`);

  const exportedByRel = new Map();
  for (const rel of modPaths) {
    const mod = await import('../' + rel);
    exportedByRel.set(rel, new Set(Object.keys(mod)));
  }
  assert.ok(exportedByRel.get('js/state.js').has('loadState'));
  assert.ok(exportedByRel.get('js/ui.js').has('switchTab'));
  assert.ok(exportedByRel.get('js/tajweed.js').has('parseTajweedFilters'));
  assert.ok(exportedByRel.get('js/search.js').has('searchAllOfflineAyahs'));
  assert.ok(exportedByRel.get('js/audio.js').has('createAudioPrefetchCache'));
  assert.ok(exportedByRel.get('js/radar.js').has('renderRadarDiffPairHtml'));
  assert.ok(exportedByRel.get('js/quiz.js').has('buildRecitationPassage'));
  assert.ok(exportedByRel.get('js/wird.js').has('buildReviewQueue'));
  assert.ok(exportedByRel.get('js/tadabbur.js').has('scanDivineCalls'));
  assert.ok(exportedByRel.get('js/backup.js').has('generateAnalysisReport'));
  assert.ok(exportedByRel.get('js/mushaf.js').has('fitMushafToViewport'));

  // 2. Strictly relative paths, exact named-export verification & acyclic dependency graph across all ESM files
  const moduleFiles = ['js/main.js', ...modPaths];
  const edges = new Map();
  for (const rel of moduleFiles) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    const deps = [];
    for (const m of src.matchAll(/^\s*import\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"]/gm)) {
      const names = m[1].split(',').map(s => s.trim().split(/\s+as\s+/)[0]).filter(Boolean);
      const spec = m[2];
      assert.ok(spec.startsWith('./') || spec.startsWith('../'), `Non-relative ES import "${spec}" in ${rel}`);
      assert.ok(!spec.startsWith('/'), `Absolute ES import "${spec}" in ${rel}`);
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(rel), spec));
      deps.push(resolved);
      const targetExports = exportedByRel.get(resolved);
      assert.ok(targetExports, `Unknown ES module "${resolved}" imported by ${rel}`);
      const bad = names.filter(n => !targetExports.has(n));
      assert.deepEqual(bad, [], `${rel} imports missing exports from ${resolved}: ${bad.join(', ')}`);
    }
    edges.set(rel, deps);
  }
  const visiting = new Set();
  const visited = new Set();
  function dfs(node) {
    assert.ok(!visiting.has(node), `Circular ES import detected involving ${node}`);
    if (visited.has(node)) return;
    visiting.add(node);
    for (const next of (edges.get(node) || [])) dfs(next);
    visiting.delete(node);
    visited.add(node);
  }
  for (const f of moduleFiles) dfs(f);

  // 2b. Verify no ESM file calls an exported function OR references an exported state variable from another module without importing it
  for (const rel of moduleFiles) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    const localImports = new Set();
    for (const m of src.matchAll(/^\s*import\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"]/gm)) {
      for (const n of m[1].split(',').map(s => s.trim().split(/\s+as\s+/).pop()).filter(Boolean)) localImports.add(n);
    }
    const localDefs = new Set();
    for (const m of src.matchAll(/^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gm)) localDefs.add(m[1]);
    for (const m of src.matchAll(/^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/gm)) localDefs.add(m[1]);
    const bodyOnly = src
      .replace(/^\s*import\s+[\s\S]*?\s+from\s+['"][^'"]+['"];?\s*$/gm, '')
      .replace(/\bon(?:click|change|input|submit|keydown|keyup|focus|blur)="[^"]*"/gi, '')
      .replace(/\/\/[^\n]*/g, '');
    const missingRefs = [];
    for (const [modRel, exSet] of exportedByRel.entries()) {
      if (modRel === rel) continue;
      for (const sym of exSet) {
        if (localImports.has(sym) || localDefs.has(sym)) continue;
        const callRe = new RegExp(`(?<![.\\w$'"\`])\\b${sym}\\s*\\(`);
        if (callRe.test(bodyOnly)) {
          missingRefs.push(`${sym}() (from ${modRel})`);
        } else if (/^(?:reader|mushaf|audio|quiz|wird|radar|listener|bundled|hydrated|offline|dirty|onboarding|fullMap|activeUnit|unitTool|currentBrush|selectedDetail|tafsir|wakeLock|celebrated|deferredInstall|MODAL_Z|FEEDBACK_|BUNDLED_|QURAN_|TAJWEED_|STORAGE_|LAST_PAGE|HINTS_|AUDIO_|RADAR_)/.test(sym)) {
          const varRe = new RegExp(`(?<![.\\w$'"\`])\\b${sym}\\b(?!\\s*:)`);
          if (varRe.test(bodyOnly)) missingRefs.push(`${sym} (from ${modRel})`);
        }
      }
    }
    assert.deepEqual(missingRefs, [], `${rel} references module exports without importing them: ${missingRefs.join(', ')}`);
  }

  // 3. Every inline HTML/template handler function exists on window bridge, with ZERO leaked *Deps. prefixes or module-local variables
  const { run } = loadApp();
  const ignore = new Set(['if', 'event', 'this', 'Number', 'String', 'Boolean', 'escapeAttr', 'escapeHtml', 'getElementById', 'click', 'preventDefault', 'scrollIntoView', 'document', 'window']);
  const requiredHandlers = new Set(['setReaderPageStatus', 'quickReviewGrade', 'gradeQuiz', 'gradeEndingsQuiz']);
  const badInlineHandlers = [];
  for (const f of ['index.html', ...moduleFiles]) {
    const txt = fs.readFileSync(path.join(root, f), 'utf8');
    for (const m of txt.matchAll(/\bon(click|change|input|submit|keydown|keyup|focus|blur)="([^"]+)"/gi)) {
      const expr = m[2];
      // Strip template literal interpolations ${...} before checking the rendered HTML handler expression
      const stripped = expr.replace(/\$\{[^}]*\}/g, '0');
      if (/\b\w+Deps\s*\./.test(stripped)) {
        badInlineHandlers.push(`${f}: leaked *Deps. in on${m[1]}="${expr}"`);
      }
      if (/(?<![=!<>])\b(?!this\.|window\.|event\.|document\.)([A-Za-z_$][\w$]*)\s*=(?!=)/.test(stripped)) {
        badInlineHandlers.push(`${f}: module-local assignment in on${m[1]}="${expr}"`);
      }
      for (const fn of stripped.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) {
        if (!ignore.has(fn[1])) requiredHandlers.add(fn[1]);
      }
    }
  }
  assert.deepEqual(badInlineHandlers, [], `Broken inline HTML handlers found:\n${badInlineHandlers.join('\n')}`);
  const missing = run(`(${JSON.stringify([...requiredHandlers])}).filter(fn => typeof window[fn] !== 'function')`);
  assert.deepEqual(missing, [], `Missing window bridge handlers: ${missing.join(', ')}`);

  // 4. sw.js precaches all js/*.js, css/styles.css & icons, and styles.css never puts contain:layout on .view-section
  const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  for (const f of allJsFiles) {
    assert.ok(swSrc.includes('./js/' + f), `sw.js missing precache entry for ./js/${f}`);
  }
  assert.ok(swSrc.includes('./css/styles.css'), 'sw.js missing precache entry for ./css/styles.css');
  assert.ok(swSrc.includes('./assets/icon.png') && swSrc.includes('./assets/icon-192.png'), 'sw.js missing precache entries for ./assets/icon*.png');
  const cssSrc = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');
  const viewSecMatch = cssSrc.match(/\.view-section\s*\{[^}]*\}/);
  assert.ok(viewSecMatch, '.view-section rule must exist in css/styles.css');
  assert.ok(!/\bcontain\s*:\s*[^;]*(?:layout|paint|strict|content)/i.test(viewSecMatch[0]), '.view-section must NOT use contain: layout/paint/strict (traps position:fixed overlays)');
});

test('Pre-video polish: Rub El Hizb inline SVG helper, Listener two-tap cancel without window.confirm, and backdrop click-suppression guard', () => {
  const { run } = loadApp();

  // 1. formatRubElHizbHtml replaces U+06DE with inline SVG span while leaving Uthmani text untouched
  const rubOut = run(`formatRubElHizbHtml('۞ ٱللَّهُ ٱلَّذِى')`);
  assert.ok(rubOut.includes('class="rub-el-hizb"') && rubOut.includes('<svg'));
  assert.ok(rubOut.includes('ٱللَّهُ ٱلَّذِى'));
  assert.ok(!rubOut.includes('\u06DE'));

  // 2. Listener cancel uses two-tap inline confirmation instead of native confirm() when marks exist
  let nativeConfirmCalled = false;
  const { run: runListener } = loadApp({}, { confirm: () => { nativeConfirmCalled = true; return false; } });
  const cancelFlow = runListener(`(() => {
    listenerSession = createListenerSessionState(499);
    listenerSession.active = true;
    toggleListenerAyahMark(listenerSession, 499, { key: '45:1', surah: 45, ayah: 1, text: 'حم' });
    cancelListenerMode(false);
    const activeAfterFirstTap = listenerSession.active;
    cancelListenerMode(false);
    const activeAfterSecondTap = listenerSession.active;
    return { activeAfterFirstTap, activeAfterSecondTap };
  })()`);
  assert.equal(nativeConfirmCalled, false);
  assert.equal(cancelFlow.activeAfterFirstTap, true);
  assert.equal(cancelFlow.activeAfterSecondTap, false);

  // 3. closeReaderSheets respects _readerSuppressClickUntil right after a long-press
  const keptOpen = run(`(() => {
    readerSelectedKey = '1:2';
    _readerSuppressClickUntil = Date.now() + 500;
    closeReaderSheets();
    return readerSelectedKey;
  })()`);
  assert.equal(keptOpen, '1:2');

  // 4. Waqf mark glue replaces justifying spaces before U+06D6-U+06DC with Word Joiner + NBSP span
  const waqfOut = run(`formatWaqfMarksHtml('قَالُوا۟ ۖ إِنَّا ۚ لَمُؤْمِنُونَ')`);
  assert.ok(waqfOut.includes('قَالُوا۟\u2060<span class="waqf-mark">\u00A0ۖ</span>'));
  assert.ok(waqfOut.includes('إِنَّا\u2060<span class="waqf-mark">\u00A0ۚ</span>'));
  assert.ok(!/ [\u06D6-\u06DC]/.test(waqfOut));

  // 5. attachAyahEndMarker wraps trailing word + .ayah-end in .ayah-tail-nowrap cleanly across plain, single-word & Tajweed HTML
  const tailPlain = run(`attachAyahEndMarker('قُلْ هُوَ ٱللَّهُ أَحَدٌ', '<span class="ayah-end">﴿١﴾</span>')`);
  assert.equal(tailPlain, 'قُلْ هُوَ ٱللَّهُ <span class="ayah-tail-nowrap">أَحَدٌ\u2060<span class="ayah-end">﴿١﴾</span></span>');
  const tailSingle = run(`attachAyahEndMarker('حم', '<span class="ayah-end">﴿١﴾</span>')`);
  assert.equal(tailSingle, '<span class="ayah-tail-nowrap">حم\u2060<span class="ayah-end">﴿١﴾</span></span>');
  const tailTj = run(`attachAyahEndMarker('إِنَّ ٱللَّهَ <tajweed class="madd">عَلِيمٌ</tajweed>', '<span class="ayah-end">﴿٥﴾</span>')`);
  assert.equal(tailTj, 'إِنَّ ٱللَّهَ <span class="ayah-tail-nowrap"><tajweed class="madd">عَلِيمٌ</tajweed>\u2060<span class="ayah-end">﴿٥﴾</span></span>');
});

test('15-Line Madinah Mushaf Phase 2: SW precache, Tajweed tag-balanced word slicer, HAFS glyph adapter & multi-segment rendering', () => {
  const { run } = loadApp();
  const root = path.join(__dirname, '..');

  // 1. sw.js precaches mushaf-lines-604.json and uthmanic-hafs.woff2
  const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.ok(swSrc.includes('./data/mushaf-lines-604.json'), 'sw.js missing ./data/mushaf-lines-604.json');
  assert.ok(swSrc.includes('./fonts/uthmanic-hafs.woff2'), 'sw.js missing ./fonts/uthmanic-hafs.woff2');

  // 2. Tag-balanced Tajweed word slicer closes/reopens cross-word <tajweed> tags and falls back on count mismatch
  const tjSlice = run(`tokenizeTajweedHtmlWords('إِ<tajweed class="ghunnah">نَّ</tajweed> مِ<tajweed class="idgham_ghunnah">ن نُّ</tajweed>طْفَةٍ ۖ أَمْشَاجٍۢ', 4)`);
  assert.equal(Array.isArray(tjSlice), true);
  assert.equal(tjSlice.length, 4);
  assert.equal(tjSlice[1], 'مِ<tajweed class="idgham_ghunnah">ن</tajweed>');
  assert.equal(tjSlice[2], '<tajweed class="idgham_ghunnah">نُّ</tajweed>طْفَةٍ ۖ');
  assert.equal(run(`tokenizeTajweedHtmlWords('كَلِمَةٌ وَاحِدَةٌ', 5)`), null);

  // 3. Render-time KFGQPC Uthmanic HAFS glyph adaptation preserves structure and removes raw U+06DF
  const adapted = run(`adaptUthmanicHafsGlyphsHtml('كَفَرُوا۟ ٱسْتَغْفِرْ')`);
  assert.ok(!adapted.includes('\u06DF'));
  assert.ok(adapted.includes('ا\u0652'));
  assert.ok(adapted.includes('س\u06E1'));

  // 4. Multi-segment 15-line HTML: exact line count on p.578, single ribbon/end marker per ayah, cumulative Stage-1 mask
  const mushaf = JSON.parse(fs.readFileSync(path.join(root, 'data', 'mushaf-uthmani-604.json'), 'utf8'));
  const linesJson = JSON.parse(fs.readFileSync(path.join(root, 'data', 'mushaf-lines-604.json'), 'utf8'));
  const sheetClasses = new Set();
  const mockSheet = {
    innerHTML: '',
    classList: {
      add: c => sheetClasses.add(c),
      remove: c => sheetClasses.delete(c),
      contains: c => sheetClasses.has(c),
      toggle: (c, f) => (f === undefined ? (sheetClasses.has(c) ? sheetClasses.delete(c) : sheetClasses.add(c)) : (f ? sheetClasses.add(c) : sheetClasses.delete(c)))
    },
    style: { setProperty() {}, removeProperty() {} },
    addEventListener() {},
    querySelectorAll: () => []
  };
  const noopStub = new Proxy(function () {}, {
    get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'length' ? 0 : k === 'value' ? '' : noopStub,
    set: () => true, apply: () => noopStub, construct: () => noopStub
  });
  const docProxy = new Proxy(noopStub, {
    get: (t, k) => k === 'getElementById' ? (id => id === 'mushafSheet' ? mockSheet : noopStub) : noopStub
  });
  const { run: runDom } = loadApp({}, { document: docProxy });
  const rendered = runDom(`((mushafPages, linePages) => {
    bundledMushafPages = mushafPages;
    bundledMushafLines = linePages;
    readerPage = 578;
    readerAyahs = mapBundledPageAyahs(578, mushafPages['578']);
    state.readingRibbon = { page: 578, ayahKey: '76:2', surah: 76, ayah: 2, updatedAt: todayStr() };
    renderReaderSheet();
    const normalHtml = document.getElementById('mushafSheet').innerHTML;

    // Mask mode Stage 1 on multi-line ayah 76:2 (spans L12 & L13)
    readerMaskMode = true;
    readerRevealStage = { '76:2': 1 };
    renderReaderSheet();
    const maskedHtml = document.getElementById('mushafSheet').innerHTML;

    // Safe fallback when bundledMushafLines is unavailable
    readerMaskMode = false;
    bundledMushafLines = null;
    renderReaderSheet();
    const fallbackHtml = document.getElementById('mushafSheet').innerHTML;
    return { normalHtml, maskedHtml, fallbackHtml };
  })(${JSON.stringify({ 578: mushaf.pages['578'] })}, ${JSON.stringify({ 578: linesJson.pages['578'] })})`);

  const lineMatches = rendered.normalHtml.match(/class="mushaf-line\b/g) || [];
  assert.equal(lineMatches.length, 15);
  assert.equal((rendered.normalHtml.match(/data-key="76:2"/g) || []).length, 2);
  assert.equal((rendered.normalHtml.match(/class="ribbon-inline-mark"/g) || []).length, 1);
  // Stage-1 hinted ayah 76:2 has first 2 words visible and remaining words blurred across both segments
  assert.ok(rendered.maskedHtml.includes('hinted-ayah" data-key="76:2"'));
  assert.ok(rendered.maskedHtml.includes('class="ayah-hint-rest"'));
  // Fallback omits .mushaf-page-15 cleanly
  assert.ok(!rendered.fallbackHtml.includes('mushaf-page-15'));
  assert.ok(rendered.fallbackHtml.includes('data-key="76:2"'));
});

test('KFGQPC QCF V2 (1441H): SW cross-origin persistent font cache, QCF V2 rendering with 0w+end (75:22), cumulative Stage-1 mask, offline fallback & Tajweed coexistence', () => {
  const root = path.join(__dirname, '..');

  // 1. sw.js precaches mushaf-qcf-v2-604.json, preserves atqin-qcf-v2-fonts-v1, intercepts cross-origin QCF V2 CDN BEFORE same-origin return
  const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.ok(swSrc.includes('./data/mushaf-qcf-v2-604.json'), 'sw.js missing ./data/mushaf-qcf-v2-604.json');
  assert.ok(swSrc.includes("QCF_FONT_CACHE = 'atqin-qcf-v2-fonts-v1'"), 'sw.js missing QCF_FONT_CACHE');
  assert.ok(swSrc.includes('k !== QCF_FONT_CACHE'), 'sw.js activate must preserve QCF_FONT_CACHE');
  const qcfIdx = swSrc.indexOf('QCF_V2_ORIGIN');
  const qcfFetchIdx = swSrc.indexOf('url.origin === QCF_V2_ORIGIN');
  const sameOriginIdx = swSrc.indexOf('if (url.origin !== self.location.origin) return;');
  assert.ok(qcfIdx > 0 && qcfFetchIdx > 0 && qcfFetchIdx < sameOriginIdx, 'sw.js must intercept QCF V2 CDN before same-origin early return');

  // 2. Render QCF V2 (1441H) on p.578 with mock DOM
  const mushaf = JSON.parse(fs.readFileSync(path.join(root, 'data', 'mushaf-uthmani-604.json'), 'utf8'));
  const linesJson = JSON.parse(fs.readFileSync(path.join(root, 'data', 'mushaf-lines-604.json'), 'utf8'));
  const qcfJson = JSON.parse(fs.readFileSync(path.join(root, 'data', 'mushaf-qcf-v2-604.json'), 'utf8'));

  const sheetClasses = new Set();
  const mockSheet = {
    innerHTML: '',
    classList: {
      add: (...cs) => cs.forEach(c => sheetClasses.add(c)),
      remove: (...cs) => cs.forEach(c => sheetClasses.delete(c)),
      contains: c => sheetClasses.has(c),
      toggle: (c, f) => (f === undefined ? (sheetClasses.has(c) ? sheetClasses.delete(c) : sheetClasses.add(c)) : (f ? sheetClasses.add(c) : sheetClasses.delete(c)))
    },
    style: { setProperty() {}, removeProperty() {} },
    addEventListener() {},
    querySelectorAll: () => []
  };
  const noopStub = new Proxy(function () {}, {
    get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'length' ? 0 : k === 'value' ? '' : noopStub,
    set: () => true, apply: () => noopStub, construct: () => noopStub
  });
  const docProxy = new Proxy(noopStub, {
    get: (t, k) => k === 'getElementById' ? (id => id === 'mushafSheet' ? mockSheet : noopStub) : noopStub
  });

  const { run } = loadApp({}, { document: docProxy });
  const res = run(`((mPages, lPages, qPages) => {
    bundledMushafPages = mPages;
    bundledMushafLines = lPages;
    qcfV2Pages = qPages;
    readerPage = 578;
    readerAyahs = mapBundledPageAyahs(578, mPages['578']);

    // A) Offline / unloaded font -> falls back cleanly to UthmanicHafs 15-line (NO tofu boxes / NO .mushaf-page-qcf)
    loadedQcfPageFonts.clear();
    renderReaderSheet();
    const fallbackHtml = document.getElementById('mushafSheet').innerHTML;
    const fallbackIsQcf = document.getElementById('mushafSheet').classList.contains('is-qcf');

    // B) Font loaded -> renders QCF V2 (1441H) with ornate banner, 0w+end segment for 75:22, and ribbon on word-bearing segment ONLY
    loadedQcfPageFonts.add(578);
    state.readingRibbon = { page: 578, ayahKey: '75:22', surah: 75, ayah: 22, updatedAt: todayStr() };
    renderReaderSheet();
    const qcfHtml = document.getElementById('mushafSheet').innerHTML;
    const qcfIsQcf = document.getElementById('mushafSheet').classList.contains('is-qcf');

    // C) Stage-1 cumulative Mask Mode on 75:22 (3w on L01 + 0w+end on L02)
    readerMaskMode = true;
    readerRevealStage = { '75:22': 1 };
    renderReaderSheet();
    const maskHtml = document.getElementById('mushafSheet').innerHTML;

    // D) Tajweed mode ON -> bypasses QCF V2 so interactive <tajweed> tags render cleanly
    readerMaskMode = false;
    readerTajweedMode = true;
    readerTajweedMap = { '75:20': 'كَلَّا بَلْ <tajweed class="ghunnah">تُحِبُّونَ</tajweed> ٱلْعَاجِلَةَ' };
    renderReaderSheet();
    const tjHtml = document.getElementById('mushafSheet').innerHTML;
    const tjIsQcf = document.getElementById('mushafSheet').classList.contains('is-qcf');

    return { fallbackHtml, fallbackIsQcf, qcfHtml, qcfIsQcf, maskHtml, tjHtml, tjIsQcf };
  })(${JSON.stringify({ 578: mushaf.pages['578'] })}, ${JSON.stringify({ 578: linesJson.pages['578'] })}, ${JSON.stringify({ 578: qcfJson.pages['578'] })})`);

  // A) Unloaded font falls back to UthmanicHafs 15-line
  assert.equal(res.fallbackIsQcf, false);
  assert.ok(res.fallbackHtml.includes('mushaf-page-15') && !res.fallbackHtml.includes('mushaf-page-qcf'));

  // B) Loaded font renders QCF V2 with 15 lines, ornate banner, 0w+end on 75:22, and 1 ribbon mark on word segment
  assert.equal(res.qcfIsQcf, true);
  assert.ok(res.qcfHtml.includes('mushaf-page-qcf') && res.qcfHtml.includes("--qcf-font:'QCF_V2_P578'"));
  assert.equal((res.qcfHtml.match(/class="mushaf-line\b/g) || []).length, 15);
  assert.ok(res.qcfHtml.includes('surah-banner is-ornate'));
  assert.equal((res.qcfHtml.match(/data-key="75:22"/g) || []).length, 2);
  assert.ok(res.qcfHtml.includes('is-end-only" data-key="75:22"'));
  assert.equal((res.qcfHtml.match(/class="ribbon-inline-mark"/g) || []).length, 1);

  // C) Stage-1 mask keeps 75:22 hinted across both L01 & L02, blurring word 3 while keeping end medallion clickable
  assert.ok(res.maskHtml.includes('hinted-ayah" data-key="75:22"'));
  assert.ok(res.maskHtml.includes('hinted-ayah is-end-only" data-key="75:22"'));
  assert.ok(res.maskHtml.includes('class="ayah-hint-rest"'));

  // D) Tajweed mode coexists cleanly without QCF PUA override
  assert.equal(res.tjIsQcf, false);
  assert.ok(!res.tjHtml.includes('mushaf-page-qcf'));
  assert.ok(res.tjHtml.includes('<tajweed class="ghunnah">'));

  // 7. CSS disables legacy QCF V2 GPOS kern pair on (U+FC41, U+FC42) so Word 1 & Word 2 never overlap
  const cssSrc = fs.readFileSync(path.join(__dirname, '..', 'css/styles.css'), 'utf8');
  const qcfRuleMatch = cssSrc.match(/\.mushaf-page-qcf\s+\.mushaf-line\.is-ayah-line\s*\{([^}]+)\}/);
  assert.ok(qcfRuleMatch, 'css/styles.css should define .mushaf-page-qcf .mushaf-line.is-ayah-line');
  assert.match(qcfRuleMatch[1], /font-kerning:\s*none\s*;/, 'QCF V2 ayah lines must disable font-kerning');
  assert.match(qcfRuleMatch[1], /font-feature-settings:\s*"kern"\s*0\s*;/, 'QCF V2 ayah lines must disable OpenType kern feature');
});

test('Tajweed Mode glyph repair & Auto-Fit cache separation: U+0672 -> U+0670, combining boundaries & tj-load vs tj-on', () => {
  const { run } = loadApp();

  // 1. Repair U+0672 (ٲ) + orphan combining marks starting a <tajweed> tag (e.g. ذَٰلِكَ on p.514)
  const sample = 'فَجَعَلَ مِن دُونِ ذ<tajweed class="madda_normal" data-tj="madda_normal" role="button" tabindex="0" aria-label="مدّ طبيعي">\u064E\u0672</tajweed>لِكَ';
  const repaired = run(`repairTajweedCombiningMarksHtml(${JSON.stringify(sample)})`);
  assert.ok(!repaired.includes('\u0672'), 'U+0672 must be replaced with U+0670 dagger alif');
  assert.ok(repaired.includes('<tajweed class="madda_normal" data-tj="madda_normal" role="button" tabindex="0" aria-label="مدّ طبيعي">ذ\u064E\u0670</tajweed>لِكَ'),
    `preceding base letter ذ must be pulled inside <tajweed> so combining marks stay attached; got: ${repaired}`);

  // 2. Small-waw/small-yah spacing marks (U+06E5/U+06E6) do NOT pull base letter, while combining U+06E2 does
  const iqlabSample = 'مَّعَرَّةُ<tajweed class="iqlab">\u06E2</tajweed>';
  const iqlabFixed = run(`repairTajweedCombiningMarksHtml(${JSON.stringify(iqlabSample)})`);
  assert.equal(iqlabFixed, 'مَّعَرَّ<tajweed class="iqlab">ةُ\u06E2</tajweed>');

  const smallWawSample = 'رَسُولَهُ<tajweed class="madda_normal">\u06E5</tajweed>';
  const smallWawFixed = run(`repairTajweedCombiningMarksHtml(${JSON.stringify(smallWawSample)})`);
  assert.equal(smallWawFixed, smallWawSample);

  // 3. adaptUthmanicHafsGlyphsHtml also normalizes stray U+0672 -> U+0670
  assert.equal(run(`adaptUthmanicHafsGlyphsHtml('ذَ\\u0672لِكَ')`), 'ذَ\u0670لِكَ');

  // 4. fitMushafToViewport distinguishes tj-load vs tj-on cache keys so async Tajweed arrival forces fresh fit
  const mushafSrc = fs.readFileSync(path.join(__dirname, '..', 'js/mushaf.js'), 'utf8');
  assert.ok(mushafSrc.includes("tajweedHtmlOn ? 'tj-on' : (tajweedBarOn ? 'tj-load' : '')"),
    'fitMushafToViewport must separate tj-load (pre-fetch plain fallback) from tj-on (rendered Tajweed HTML)');
});

test('PWA auto-update architecture: separated caches, network-first app shell, SKIP_WAITING & busy-session deferral', () => {
  const { run } = loadApp();
  const root = path.join(__dirname, '..');
  const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const uiSrc = fs.readFileSync(path.join(root, 'js/ui.js'), 'utf8');
  const stateSrc = fs.readFileSync(path.join(root, 'js/state.js'), 'utf8');
  const htmlSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

  // 1. Version stays synced between sw.js, js/state.js, and index.html badge (Semantic Versioning)
  const swVer = swSrc.match(/const APP_VERSION = '([^']+)'/)?.[1];
  const stVer = stateSrc.match(/export const APP_VERSION = '([^']+)'/)?.[1];
  assert.ok(swVer && swVer === stVer, `sw.js (${swVer}) and js/state.js (${stVer}) APP_VERSION must match`);
  assert.ok(/^\d+\.\d+\.\d+$/.test(swVer), `APP_VERSION (${swVer}) must follow Semantic Versioning (X.Y.Z)`);
  assert.ok(stateSrc.includes("export const STORAGE_KEY = 'miqyas_hifz_v3';"), 'STORAGE_KEY must stay miqyas_hifz_v3 to preserve user data');
  assert.ok(htmlSrc.includes(`id="appVersionBadge"`), 'index.html missing #appVersionBadge');
  assert.ok(htmlSrc.includes(`أتقن · الإصدار ${swVer}`), 'index.html footer version badge must match APP_VERSION');
  assert.ok(htmlSrc.includes('onclick="checkForAppUpdates()"'), 'index.html missing checkForAppUpdates button');

  // 2. sw.js separates APP_CACHE, STATIC_MEDIA_CACHE, AUDIO_OFFLINE_CACHE, and QCF_FONT_CACHE
  assert.ok(swSrc.includes('const APP_CACHE = `atqin-app-${APP_VERSION}`'));
  assert.ok(swSrc.includes("const STATIC_MEDIA_CACHE = 'atqin-media-v1'"));
  assert.ok(swSrc.includes("const AUDIO_OFFLINE_CACHE = 'atqin-audio-offline-v1'"));
  assert.ok(swSrc.includes("const QCF_FONT_CACHE = 'atqin-qcf-v2-fonts-v1'"));
  assert.ok(swSrc.includes("k.startsWith('atqin-app-') || k.startsWith('atqin-cache-')"));
  assert.ok(swSrc.includes('k !== STATIC_MEDIA_CACHE'));

  // 3. sw.js uses Network-First with 3.5s timeout + cache: 'no-cache' for app shell and supports SKIP_WAITING message
  assert.ok(swSrc.includes('NETWORK_TIMEOUT_MS = 3500'));
  assert.ok(swSrc.includes("cache: 'no-cache'"));
  assert.ok(swSrc.includes("event.data.type === 'SKIP_WAITING'"));
  assert.ok(!swSrc.includes('.then(() => self.skipWaiting())'), 'install must NOT call unconditional skipWaiting()');

  // 4. js/ui.js registers with updateViaCache: 'none', checks visibilitychange + online, and guards busy sessions
  assert.ok(uiSrc.includes("updateViaCache: 'none'"));
  assert.ok(uiSrc.includes("document.addEventListener('visibilitychange'"));
  assert.ok(uiSrc.includes("window.addEventListener('online'"));

  assert.equal(run('isUserBusyForAutoUpdate({ active: false }, null, { playing: false })'), false);
  assert.equal(run('isUserBusyForAutoUpdate({ active: true }, null, { playing: false })'), true);
  assert.equal(run('isUserBusyForAutoUpdate({ active: false }, { mode: "passage" }, { playing: false })'), true);
  assert.equal(run('isUserBusyForAutoUpdate({ active: false }, null, { playing: true })'), true);
  assert.equal(run('shouldAutoReloadOnSwControllerChange(false, false)'), false);
  assert.equal(run('shouldAutoReloadOnSwControllerChange(true, false)'), true);
  assert.equal(run('shouldAutoReloadOnSwControllerChange(true, true)'), false);
});

test('Uthmanic HAFS display adapter for Quiz/Radar/Search/Tafsir snippets: open tanween & connected mid-word small yeh', () => {
  const { run } = loadApp();

  // 1. Maryam 19:56-58: me_quran open-tanween hacks -> Unicode Open Tanween (U+08F0/08F1/08F2), zero stray small-meem
  assert.equal(run(`adaptUthmanicHafsGlyphsHtml('صِدِّيقًۭا')`), 'صِدِّيق\u08F0ا');
  assert.equal(run(`adaptUthmanicHafsGlyphsHtml('قَدِيرٌۭ')`), 'قَدِير\u08F1');
  assert.equal(run(`adaptUthmanicHafsGlyphsHtml('نُوحٍۢ')`), 'نُوح\u08F2');
  assert.equal(run(`adaptUthmanicHafsGlyphsHtml('سُجَّدًۭا')`), 'سُجَّد\u08F0ا');

  // 2. Real Iqlab marks (نۢ, ًۢ, ٌۢ, ٍۭ) remain completely preserved
  assert.equal(run(`adaptUthmanicHafsGlyphsHtml('مِنۢ بَعْدِ')`), 'مِن\u06E2 بَع\u06E1دِ');
  assert.equal(run(`adaptUthmanicHafsGlyphsHtml('أَلِيمٌۢ بِمَا')`), 'أَلِيمٌ\u06E2 بِمَا');
  assert.equal(run(`adaptUthmanicHafsGlyphsHtml('كَافِرٍۭ بِهِۦ')`), 'كَافِرٍ\u06ED بِهِۦ');

  // 3. Mid-word U+06E6 after dual-joining letters connects via ـۧ (U+0640 U+06E7); non-joining إِۦلَٰفِهِمْ & word-final يَسْتَحْيِۦ stay untouched
  assert.equal(run(`adaptUthmanicHafsGlyphsHtml('ٱلنَّبِيِّۦنَ')`), 'ٱلنَّبِيِّ\u0640\u06E7نَ');
  assert.equal(run(`adaptUthmanicHafsGlyphsHtml('إِبْرَٰهِۦمَ')`), 'إِب\u06E1رَٰهِ\u0640\u06E7مَ');
  assert.equal(run(`adaptUthmanicHafsGlyphsHtml('رَبَّٰنِيِّۦنَ')`), 'رَبَّٰنِيِّ\u0640\u06E7نَ');
  assert.equal(run(`adaptUthmanicHafsGlyphsHtml('إِۦلَٰفِهِمْ')`), 'إِ\u06E6لَٰفِهِم\u06E1');
  assert.equal(run(`adaptUthmanicHafsGlyphsHtml('يَسْتَحْيِۦ')`), 'يَس\u06E1تَح\u06E1يِ\u06E6');

  // 4. Quiz & snippet CSS uses KFGQPC Uthmanic Script HAFS and hides setup/hint when #tab-quiz.quiz-active
  const cssSrc = fs.readFileSync(path.join(__dirname, '..', 'css/styles.css'), 'utf8');
  assert.ok(cssSrc.includes('#tab-quiz.quiz-active #hint-quiz'), 'CSS must hide #hint-quiz during active quiz');
  assert.ok(/\.passage-reveal-box\s*\{[^}]*KFGQPC Uthmanic Script HAFS/.test(cssSrc), '.passage-reveal-box must use KFGQPC Uthmanic Script HAFS');
  assert.ok(/\.quiz-ayah-box\s*\{[^}]*KFGQPC Uthmanic Script HAFS/.test(cssSrc), '.quiz-ayah-box must use KFGQPC Uthmanic Script HAFS');
});

test('Tab 2 Dual-Wird Hub: 20÷5=4 distribution math, re-run clears stale deferrals, unified counters & independent Reading Wird', () => {
  const { run } = loadApp();

  // 1. Distributing 20 memorized pages over 5 days -> strictly 4 pages today + 4/day across days 1..5 (even if recently mastered!)
  const dist20 = run(`(() => {
    const t = todayStr();
    const yesterday = dateOffsetStr(1);
    for (let p = 1; p <= 20; p++) {
      state.pages[String(p)] = { status: p === 1 ? 'shaky' : 'mastered', note: '', lastReviewed: yesterday };
    }
    const plan1 = applyBacklogSpread(5, 'memorized');
    const q1 = buildReviewQueue();
    const sum1 = getTodayReviewSummary();
    const bucketSizes = plan1.buckets.map(b => b.length);

    // 2. Re-running distribution over 5 days clears previous deferrals cleanly (NEVER shrinks to 1 page!)
    const plan2 = applyBacklogSpread(5, 'memorized');
    const q2 = buildReviewQueue();
    const sum2 = getTodayReviewSummary();
    return {
      keep1: plan1.keepTodayCount,
      q1Len: q1.length,
      sum1: { goal: sum1.goal, doneToday: sum1.doneToday, remaining: sum1.remaining },
      bucketSizes,
      keep2: plan2.keepTodayCount,
      q2Len: q2.length,
      sum2: { goal: sum2.goal, doneToday: sum2.doneToday, remaining: sum2.remaining }
    };
  })()`);
  assert.equal(dist20.keep1, 4);
  assert.equal(dist20.q1Len, 4);
  assert.deepEqual(dist20.bucketSizes, [4, 4, 4, 4, 4]);
  assert.deepEqual(dist20.sum1, { goal: 4, doneToday: 0, remaining: 4 });
  assert.equal(dist20.keep2, 4);
  assert.equal(dist20.q2Len, 4);
  assert.deepEqual(dist20.sum2, { goal: 4, doneToday: 0, remaining: 4 });

  // 3. Re-running 'due' distribution also ignores old deferrals (20 due pages ÷ 5 days = 4 today both times!)
  const distDue = run(`(() => {
    state = defaultState();
    const old = dateOffsetStr(40);
    for (let p = 1; p <= 20; p++) {
      state.pages[String(p)] = { status: 'shaky', note: '', lastReviewed: old };
    }
    applyBacklogSpread(5, 'due');
    const len1 = buildReviewQueue().length;
    applyBacklogSpread(5, 'due');
    const len2 = buildReviewQueue().length;
    return { len1, len2 };
  })()`);
  assert.equal(distDue.len1, 4);
  assert.equal(distDue.len2, 4);

  // 4. Unified getTodayReviewSummary() prevents 1/21 vs 10 mismatch (1 done + 10 due with target 21 -> goal 11, remaining 10)
  const unified = run(`(() => {
    state = defaultState();
    state.settings.dailyTarget = 21;
    const t = todayStr();
    const old = dateOffsetStr(5);
    state.dailyLog[t] = [1];
    state.pages['1'] = { status: 'mastered', note: '', lastReviewed: t };
    for (let p = 2; p <= 11; p++) {
      state.pages[String(p)] = { status: 'shaky', note: '', lastReviewed: old };
    }
    const s = getTodayReviewSummary();
    return { goal: s.goal, doneToday: s.doneToday, remaining: s.remaining, sessionLen: s.sessionPages.length };
  })()`);
  assert.deepEqual(unified, { goal: 11, doneToday: 1, remaining: 10, sessionLen: 10 });

  // 5. Reading Wird math: fixed pages/day, Khatmah-in-N-days, extra pages beyond target, page 604 completion & legacy backup import
  const rwTest = run(`(() => {
    const daysPace = computeReadingDailyPages('days', 20, 30, 1); // ceil(604 / 30) = 21
    const daysPaceMid = computeReadingDailyPages('days', 20, 10, 505); // ceil(100 / 10) = 10

    const rw = defaultReadingWird();
    rw.enabled = true;
    rw.mode = 'pages';
    rw.pagesPerDay = 20;
    rw.currentPage = 21;
    const s0 = getReadingWirdSummary(rw, '2026-12-31');

    // Read 22 pages (2 extra pages past today's 20-page quota: 21 -> 43)
    const progExtra = recordReadingWirdPageProgress(rw, 43, { today: '2026-12-31' });
    const sAfterExtra = getReadingWirdSummary(rw, '2026-12-31');
    const sTomorrow = getReadingWirdSummary(rw, '2027-01-01');

    // Reaching & completing page 604 increments completedKhatmahs and resets to page 1
    rw.currentPage = 600;
    rw.lastReadDate = '2027-01-02';
    rw.todayStartPage = 600;
    rw.todayPagesRead = 0;
    const fin = recordReadingWirdPageProgress(rw, 604, { today: '2027-01-02', completeFinalPage: true });

    // Legacy backup JSON without readingWird imports cleanly with defaultReadingWird()
    const legacySan = sanitizeBackup({ pages: { '1': { status: 'mastered', note: '', lastReviewed: '2026-12-30' } } });

    return {
      daysPace,
      daysPaceMid,
      s0: { start: s0.todayStart, end: s0.todayEnd, rem: s0.remainingToday, pct: s0.khatmahPct },
      progExtra,
      sAfterExtra: { doneToday: sAfterExtra.doneToday, isDoneToday: sAfterExtra.isDoneToday, cur: sAfterExtra.currentPage },
      sTomorrow: { start: sTomorrow.todayStart, end: sTomorrow.todayEnd, doneToday: sTomorrow.doneToday },
      fin: { khatmahCompleted: fin.khatmahCompleted, currentPage: rw.currentPage, completedKhatmahs: rw.completedKhatmahs },
      legacyRwEnabled: legacySan.readingWird.enabled,
      legacyRwCur: legacySan.readingWird.currentPage
    };
  })()`);
  assert.equal(rwTest.daysPace, 21);
  assert.equal(rwTest.daysPaceMid, 10);
  assert.deepEqual(rwTest.s0, { start: 21, end: 40, rem: 20, pct: 3 });
  assert.equal(rwTest.progExtra.advancedBy, 22);
  assert.deepEqual(rwTest.sAfterExtra, { doneToday: 22, isDoneToday: true, cur: 43 });
  assert.deepEqual(rwTest.sTomorrow, { start: 43, end: 62, doneToday: 0 });
  assert.deepEqual(rwTest.fin, { khatmahCompleted: true, currentPage: 1, completedKhatmahs: 1 });
  assert.equal(rwTest.legacyRwEnabled, false);
  assert.equal(rwTest.legacyRwCur, 1);
});

test('Offline audio on multi-Surah page (p.221 Yunus/Hud): getTargetAudioSurah respects fromKey & offline Blob URL cache key matching', () => {
  const { run } = loadApp();

  // 1. On p.221 (starts with 10:107 Yunus, continues with 11:1 Hud), selecting من هود: 1 targets Surah 11 (NOT Surah 10!)
  const targetRes = run(`(() => {
    audioState.fromKey = '10:107';
    const sYunus = getTargetAudioSurah();
    audioState.fromKey = '11:1';
    const sHud = getTargetAudioSurah();
    audioState.fromKey = '';
    const urlsHud = getOfflineAudioUrls('Yasser_Ad-Dussary_128kbps', 11);
    return { sYunus, sHud, urlsHud };
  })()`);
  assert.equal(targetRes.sYunus, 10);
  assert.equal(targetRes.sHud, 11);
  assert.equal(targetRes.urlsHud.metaId, 'Yasser_Ad-Dussary_128kbps:11');
  assert.equal(targetRes.urlsHud.mp3Key, './_offline-audio/Yasser_Ad-Dussary_128kbps/11.mp3');
  assert.equal(targetRes.urlsHud.metaKey, './_offline-audio/Yasser_Ad-Dussary_128kbps/11.json');

  // 2. js/audio.js has no audioDeps.audioDeps typo and preserves AUDIO_OFFLINE_CACHE
  const audioSrc = fs.readFileSync(path.join(__dirname, '..', 'js/audio.js'), 'utf8');
  assert.ok(!audioSrc.includes('audioDeps.audioDeps.'), 'audioDeps.audioDeps typo must remain fixed');
  assert.ok(audioSrc.includes('getTargetAudioSurah()'), 'download/bar must use getTargetAudioSurah()');
  assert.ok(audioSrc.includes('export async function playSavedOfflineSurah('), 'playSavedOfflineSurah must be exported');

  // 3. playSavedOfflineSurah unlocks iOS audio synchronously BEFORE awaiting openPageReader
  const fnIdx = audioSrc.indexOf('export async function playSavedOfflineSurah(');
  const fnSlice = audioSrc.slice(fnIdx, fnIdx + 1200);
  const unlockIdx = fnSlice.indexOf('unlockAudioForIOS()');
  const awaitIdx = fnSlice.indexOf('await audioDeps.openPageReader(');
  assert.ok(unlockIdx > 0 && awaitIdx > unlockIdx, 'unlockAudioForIOS() must run synchronously before any await');

  // 4. Saved offline audio manager renders Play + Delete buttons side-by-side
  assert.ok(audioSrc.includes('offline-audio-actions'), 'Row must group actions in .offline-audio-actions');
  assert.ok(audioSrc.includes('▶ تشغيل'), 'Row must include green Play button');
});

test('Tab 5 «المزيد» elevated hub: bottom sheet panes, shareApp, dynamic subtitles & exact Arabic spelling', () => {
  const htmlSrc = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const uiSrc = fs.readFileSync(path.join(__dirname, '..', 'js/ui.js'), 'utf8');

  // Exact spelling & key sections
  assert.ok(htmlSrc.includes('رفيقك في رحلة إتقان القرآن'), 'Tagline must use exact spelling رفيقك');
  assert.ok(!htmlSrc.includes('مشتبهات'), 'Nav/UI must keep exact spelling متشابهات (not مشتبهات)');
  assert.ok(htmlSrc.includes('id="moreSheetModal"'), 'Unified Tab 5 Bottom Sheet modal must exist');
  for (const pane of ['fonts', 'audio', 'cache', 'backup', 'settings', 'credits']) {
    assert.ok(htmlSrc.includes(`data-more-pane="${pane}"`), `Missing Tab 5 bottom sheet pane: ${pane}`);
  }
  assert.ok(htmlSrc.includes('onclick="shareApp()"'), 'Share App button must be wired');
  assert.ok(uiSrc.includes('export async function shareApp()'), 'shareApp must be exported from js/ui.js');
  assert.ok(uiSrc.includes('export function openMoreSheet('), 'openMoreSheet must be exported from js/ui.js');
});

test('Mobile Bottom Sheets Swipe-to-Dismiss engine: idempotent helper, grab handles & all 10 sheets wired', () => {
  const uiSrc = fs.readFileSync(path.join(__dirname, '..', 'js/ui.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(__dirname, '..', 'css/styles.css'), 'utf8');
  const htmlSrc = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

  assert.ok(uiSrc.includes('export function enableSheetSwipeToDismiss('), 'enableSheetSwipeToDismiss must be exported');
  assert.ok(uiSrc.includes('export function initBottomSheetSwipeGestures()'), 'initBottomSheetSwipeGestures must be exported');
  assert.ok(uiSrc.includes('new WeakSet()'), 'Must guard against duplicate listener binding');
  assert.ok(uiSrc.includes("passive: false"), 'touchmove must use { passive: false } for Safari/Chrome drag lock');
  for (const id of ['ayahEditorContainer', 'tajweedExplainContainer', 'readerToolsSheet', 'readerMutSheet', 'tafsirModal', 'listenerSummaryModal', 'radarDiffModal', 'reviewSettingsModal', 'readingWirdModal', 'moreSheetModal']) {
    assert.ok(uiSrc.includes(id), `Expected bottom sheet ${id} to be wired in initBottomSheetSwipeGestures`);
  }
  assert.ok(cssSrc.includes('.sheet-grab-zone') && cssSrc.includes('.sheet-grab-pill'), 'Grab handle CSS classes must exist');
  assert.ok(htmlSrc.includes('sheet-grab-pill'), 'Bottom sheets must render grab handle pill');
});

test('Tab 4 «المتشابهات» & Tab 5 «المزيد» & .topbar declutter: minimal topbar, compact progress card & clean Radar', () => {
  const htmlSrc = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const radarSrc = fs.readFileSync(path.join(__dirname, '..', 'js/radar.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(__dirname, '..', 'css/styles.css'), 'utf8');

  // 1. Minimal topbar: bookmark button kept, theme moon & help ? removed from .topbar
  const topbarMatch = htmlSrc.match(/<header class="topbar">[\s\S]*?<\/header>/);
  assert.ok(topbarMatch, '.topbar must exist');
  assert.ok(topbarMatch[0].includes('id="topBmBtn"'), '.topbar must keep bookmark button');
  assert.ok(!topbarMatch[0].includes('id="themeBtn"'), '.topbar must NOT have themeBtn');
  assert.ok(!topbarMatch[0].includes('openGuideModal()'), '.topbar must NOT have Help ? button');

  // 2. Tab 5 decluttered: no mosque backdrop or medal, compact progress card + relocated Guide row
  assert.ok(!htmlSrc.includes('more-mosque-backdrop'), 'Tab 5 must not have mosque backdrop');
  assert.ok(!htmlSrc.includes('more-medal-badge'), 'Tab 5 must not have oversized medal SVG');
  assert.ok(htmlSrc.includes('id="moreProgressPages"') && htmlSrc.includes('id="moreProgressPct"'), 'Tab 5 must show real progress data');
  assert.ok(htmlSrc.includes('id="moreRowGuide"') && htmlSrc.includes('onclick="openGuideModal()"'), 'Guide modal must be accessible from Tab 5');

  // 3. Tab 4 decluttered: no mosque SVG, no الذكي, no يعمل أوفلاين بالكامل, airy UthmanicHafs preview
  assert.ok(htmlSrc.includes('mut-subtabs') && htmlSrc.includes('radar-header-row'), 'Tab 4 must render 3-segment pill bar & clean Radar header');
  assert.ok(!htmlSrc.includes('radar-banner-mosque'), 'Tab 4 must not have mosque silhouette');
  assert.ok(!htmlSrc.includes('رادار المتشابهات الذكي'), 'Radar heading must be shortened to رادار المتشابهات');
  assert.ok(!radarSrc.includes('يعمل أوفلاين بالكامل'), 'Radar subtitle must omit filler phrase');
  assert.ok(radarSrc.includes('radar-compare-btn'), 'Radar cards must use soft-sage compare pill button');
  assert.ok(/\.radar-list-preview\s*\{[^}]*KFGQPC Uthmanic Script HAFS/.test(cssSrc), 'Radar ayah preview must use KFGQPC Uthmanic Script HAFS');
});

test('Tab 2 «التدبر والعمل» engine: strictly 89 divine calls classified, mood priority, single living ayah, reflections & legacy backup', () => {
  const { run } = loadApp();
  const bundled = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data/mushaf-uthmani-604.json'), 'utf8'));

  // 1. Algorithmic «يا أيها الذين آمنوا» scan across bundled 604-page Mushaf finds STRICTLY 89 verses & 100% valid categories
  const callsRes = run(`(() => {
    const pages = ${JSON.stringify(bundled.pages)};
    const calls = scanDivineCalls(pages);
    const unmapped = calls.filter(c => !Object.hasOwn(DIVINE_CALL_CATEGORIES, c.key));
    const validCats = new Set(['command', 'prohibition', 'heart']);
    const invalidCats = calls.filter(c => !validCats.has(c.category));
    const counts = {
      command: calls.filter(c => c.category === 'command').length,
      prohibition: calls.filter(c => c.category === 'prohibition').length,
      heart: calls.filter(c => c.category === 'heart').length
    };
    return { total: calls.length, unmapped: unmapped.length, invalidCats: invalidCats.length, counts };
  })()`);
  assert.equal(callsRes.total, 89, 'Must find strictly 89 «يا أيها الذين آمنوا» verses');
  assert.equal(callsRes.unmapped, 0, 'All 89 calls must have explicit classification');
  assert.equal(callsRes.invalidCats, 0, 'All 89 calls must map to command/prohibition/heart');
  assert.equal(callsRes.counts.command + callsRes.counts.prohibition + callsRes.counts.heart, 89);

  // 2. «سكينة لقلبك» all 8 moods resolve valid verses from bundled JSON & prioritize memorized pages over unmemorized
  const moodRes = run(`(() => {
    const pages = ${JSON.stringify(bundled.pages)};
    const allValid = TADABBUR_MOODS.every(m =>
      m.verses.length >= 6 && m.verses.every(v => Boolean(lookupBundledVerse(v.surah, v.ayah, pages)))
    );
    // Empty memorization -> graceful full-Mushaf fallback (isMemorized === false)
    const emptyPick = getActiveMoodVerse('anxiety', {}, pages, {});
    // Memorize only p.596 (94:5) -> anxiety MUST prioritize 94:5 first with isMemorized === true!
    const memPick = getActiveMoodVerse('anxiety', { 596: { status: 'mastered', lastReviewed: todayStr() } }, pages, {});
    return {
      moodCount: TADABBUR_MOODS.length,
      allValid,
      emptyHasMem: emptyPick.hasMemorizedInMood,
      emptyKey: emptyPick.verse?.key,
      memHasMem: memPick.hasMemorizedInMood,
      memKey: memPick.verse?.key,
      memIsMem: memPick.verse?.isMemorized
    };
  })()`);
  assert.equal(moodRes.moodCount, 8);
  assert.equal(moodRes.allValid, true);
  assert.equal(moodRes.emptyHasMem, false);
  assert.ok(moodRes.emptyKey);
  assert.equal(moodRes.memHasMem, true);
  assert.equal(moodRes.memKey, '94:5');
  assert.equal(moodRes.memIsMem, true);

  // 3. «آية أعمل بها اليوم» enforces strictly 1 active verse, updates step, keeps for another day & logs completion
  const livingRes = run(`(() => {
    state = defaultState();
    setLivingAyah(3, 134, 67);
    updateLivingAyahStep('أكظم غيظي وأعفو اليوم');
    pickLivingAyahContext('في بيتي');
    // Setting another verse replaces the single active verse (never creates a list of multiple active verses)
    setLivingAyah(2, 153, 23, { step: 'أصلي بخشوع اليوم', context: 'في خلوتي' });
    state.tadabbur.livingAyah.startedDate = dateOffsetStr(2);
    keepLivingAyahAnotherDay();
    const keptDate = state.tadabbur.livingAyah.startedDate;
    const activeKey = state.tadabbur.livingAyah.surah + ':' + state.tadabbur.livingAyah.ayah;
    const done = completeLivingAyah();
    return {
      activeKey,
      keptIsToday: keptDate === todayStr(),
      afterDoneNull: state.tadabbur.livingAyah === null,
      histLen: state.tadabbur.completedHistory.length,
      doneKey: done.surah + ':' + done.ayah,
      doneStep: done.step,
      doneCtx: done.context
    };
  })()`);
  assert.equal(livingRes.activeKey, '2:153');
  assert.equal(livingRes.keptIsToday, true);
  assert.equal(livingRes.afterDoneNull, true);
  assert.equal(livingRes.histLen, 1);
  assert.equal(livingRes.doneKey, '2:153');
  assert.equal(livingRes.doneStep, 'أصلي بخشوع اليوم');
  assert.equal(livingRes.doneCtx, 'في خلوتي');

  // 4. Personal «وقفة تدبّرية» reflection resurfacing prefers >=7-day mature notes and falls back cleanly when empty
  const refRes = run(`(() => {
    const none = pickDailyPersonalReflection({}, todayStr());
    const bms = {
      '13:28': { key: '13:28', surah: 13, surahName: 'الرعد', ayah: 28, page: 252, reason: 'reflection', note: 'ذكر الله هو السكن الحقيقي', updatedAt: dateOffsetStr(10) },
      '2:186': { key: '2:186', surah: 2, surahName: 'البقرة', ayah: 186, page: 28, reason: 'reflection', note: 'ملاحظة اليوم', updatedAt: todayStr() },
      '2:1': { key: '2:1', surah: 2, surahName: 'البقرة', ayah: 1, page: 2, reason: 'forget', note: 'تردد', updatedAt: dateOffsetStr(15) }
    };
    const picked = pickDailyPersonalReflection(bms, todayStr());
    return { none, picked };
  })()`);
  assert.equal(refRes.none, null);
  assert.equal(refRes.picked.key, '13:28');
  assert.ok(refRes.picked.type.includes('من وقفاتك التدبّرية'));
  assert.equal(refRes.picked.text, 'ذكر الله هو السكن الحقيقي');

  // 5. Legacy JSON backup without tadabbur imports safely without losing existing pages, Khatmah, or readingWird
  const legacyRes = run(`(() => {
    const san = sanitizeBackup({
      pages: { 1: { status: 'mastered', note: '', lastReviewed: '2026-04-01' } },
      readingWird: { enabled: true, mode: 'pages', pagesPerDay: 15, currentPage: 40 },
      ayahBookmarks: { '13:28': { surah: 13, ayah: 28, page: 252, reason: 'reflection', note: 'تأمل قديم', updatedAt: '2026-04-01' } }
    });
    return {
      p1: san.pages[1].status,
      rwPage: san.readingWird.currentPage,
      bmReason: san.ayahBookmarks['13:28'].reason,
      tdLiving: san.tadabbur.livingAyah,
      tdHistLen: san.tadabbur.completedHistory.length,
      tdMood: san.tadabbur.lastMoodId
    };
  })()`);
  assert.equal(legacyRes.p1, 'mastered');
  assert.equal(legacyRes.rwPage, 40);
  assert.equal(legacyRes.bmReason, 'reflection');
  assert.equal(legacyRes.tdLiving, null);
  assert.equal(legacyRes.tdHistLen, 0);
  assert.equal(legacyRes.tdMood, 'anxiety');
});

test('Tab 1 UX refinements: 3-second target Ayah jump highlight & pinned Tajweed exit button (v83)', () => {
  const root = path.join(__dirname, '..');
  const mushafSrc = fs.readFileSync(path.join(root, 'js', 'mushaf.js'), 'utf8');
  const searchSrc = fs.readFileSync(path.join(root, 'js', 'search.js'), 'utf8');
  const tajweedSrc = fs.readFileSync(path.join(root, 'js', 'tajweed.js'), 'utf8');
  const tadabburSrc = fs.readFileSync(path.join(root, 'js', 'tadabbur.js'), 'utf8');
  const radarSrc = fs.readFileSync(path.join(root, 'js', 'radar.js'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');

  // 1. Unified 3s target Ayah jump highlight lifecycle in js/mushaf.js
  assert.ok(mushafSrc.includes('const AYAH_JUMP_HIGHLIGHT_MS = 3000;'), '3-second jump highlight duration constant missing');
  assert.ok(mushafSrc.includes('export function triggerAyahJumpHighlight('), 'triggerAyahJumpHighlight helper missing');
  assert.ok(mushafSrc.includes('export function clearAyahJumpHighlight('), 'clearAyahJumpHighlight helper missing');
  assert.ok(mushafSrc.includes('export function applyActiveAyahJumpHighlightToDom('), 'applyActiveAyahJumpHighlightToDom helper missing');
  assert.ok(mushafSrc.includes('if (highlightAyahKey) triggerAyahJumpHighlight(highlightAyahKey, currentReqPage);'), 'openPageReader must trigger 3s highlight on verse jumps');
  assert.ok((mushafSrc.match(/applyActiveAyahJumpHighlightToDom\(false\)/g) || []).length >= 3, 'renderReaderSheet must re-apply active jump highlight across QCF V2, 15-line, and flow branches');
  assert.ok(/export function handleReaderAyahClick\([^)]*\)\s*\{[\s\S]{0,160}clearAyahJumpHighlight\(\);/.test(mushafSrc), 'Tapping an Ayah must cancel active jump highlight immediately');

  // 2. All verse-specific jump callers route through openPageReader with ayahKey
  assert.ok(/await searchDeps\.openPageReader\([^,]+,\s*ayahKey \|\| null,\s*0\);/.test(searchSrc), 'Search jump must route through openPageReader with ayahKey');
  assert.ok(/tadabburDeps\.openPageReader\([^,]+,\s*ayahKey \|\| null\);/.test(tadabburSrc), 'Tadabbur jump must route through openPageReader with ayahKey');
  assert.ok(/radarDeps\.openPageReader\([^,]+,\s*targetAyahKey \|\| null,\s*0\);/.test(radarSrc), 'Radar diff jump must route through openPageReader with ayahKey');

  // 3. Zero-layout-shift highlight keyframes in Light & Dark modes
  assert.ok(cssSrc.includes('@keyframes ayahJumpHighlightLight'), 'Light mode jump highlight keyframes missing');
  assert.ok(cssSrc.includes('@keyframes ayahJumpHighlightDark'), 'Dark mode jump highlight keyframes missing');
  assert.ok(cssSrc.includes('.ayah-span.ayah-jump-highlight'), '.ayah-jump-highlight CSS rule missing');

  // 4. Pinned one-tap Tajweed close button in #tajweedBar & synchronized controls
  assert.ok(indexHtml.includes('id="btnCloseTajweedBar"'), 'Pinned Tajweed close button #btnCloseTajweedBar missing');
  assert.ok(indexHtml.includes('aria-label="إغلاق وضع التجويد"'), 'Accessible aria-label missing on Tajweed close button');
  assert.ok(indexHtml.includes('class="tajweed-bar-row"') && indexHtml.includes('class="tajweed-close-slot"'), 'Tajweed bar flex row and pinned close slot missing');
  assert.ok(tajweedSrc.includes("const toolsBtn = document.getElementById('toolsTajweedBtn');"), 'syncTajweedUI must sync #toolsTajweedBtn');
  assert.ok(cssSrc.includes('.tajweed-close-btn') && cssSrc.includes('touch-action: manipulation;'), 'Tajweed close button styles missing');
  assert.ok(mushafSrc.includes('function isExcludedSwipeTarget(target)') && mushafSrc.includes('.tajweed-bar, #tajweedBar, .tajweed-pills'), 'Mushaf swipe handler must ignore touches starting on Tajweed filter bar');
  assert.ok(cssSrc.includes('touch-action: pan-x;') && cssSrc.includes('overscroll-behavior-x: contain;'), 'Tajweed pills must isolate horizontal pan-x scroll');
});

test('v84 refinements: Splash screen, Fatir 35:32 Tab 5 footer & Friday Surah Al-Kahf independent bookmark', () => {
  const { run } = loadApp();
  const root = path.join(__dirname, '..');
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');
  const mainSrc = fs.readFileSync(path.join(root, 'js', 'main.js'), 'utf8');

  // 1. Friday visibility helper returns true on Friday (and Thu >= 18:00) and false on Sat–Wed & Thu morning
  const dayChecks = run(`(() => ({
    friMorning: isKahfFridayWindow(new Date(2027, 0, 1, 9, 0)),   // Fri 2027-01-01
    friNight:   isKahfFridayWindow(new Date(2027, 0, 1, 23, 30)), // Fri 2027-01-01
    thuEvening: isKahfFridayWindow(new Date(2026, 11, 31, 18, 30)), // Thu 18:30
    thuMorning: isKahfFridayWindow(new Date(2026, 11, 31, 11, 0)),  // Thu 11:00
    sat:        isKahfFridayWindow(new Date(2027, 0, 2, 12, 0)),  // Sat
    sun:        isKahfFridayWindow(new Date(2027, 0, 3, 12, 0)),  // Sun
    mon:        isKahfFridayWindow(new Date(2027, 0, 4, 12, 0)),  // Mon
    tue:        isKahfFridayWindow(new Date(2027, 0, 5, 12, 0)),  // Tue
    wed:        isKahfFridayWindow(new Date(2027, 0, 6, 12, 0)),  // Wed
    thuKey:     getKahfFridayWeekKey(new Date(2026, 11, 31, 19, 0)),
    friKey:     getKahfFridayWeekKey(new Date(2027, 0, 1, 14, 0))
  }))()`);
  assert.equal(dayChecks.friMorning, true);
  assert.equal(dayChecks.friNight, true);
  assert.equal(dayChecks.thuEvening, true);
  assert.equal(dayChecks.thuMorning, false);
  assert.equal(dayChecks.sat, false);
  assert.equal(dayChecks.sun, false);
  assert.equal(dayChecks.mon, false);
  assert.equal(dayChecks.tue, false);
  assert.equal(dayChecks.wed, false);
  assert.equal(dayChecks.thuKey, '2027-01-01');
  assert.equal(dayChecks.friKey, '2027-01-01');

  // 2. New Friday weekKey resets kahf.lastPage -> 293 and kahf.completed -> false
  const resetRes = run(`(() => {
    state.kahf = { weekKey: '2027-01-01', lastPage: 300, completed: true };
    const nextFri = new Date(2027, 0, 8, 10, 0); // Next Friday 2027-01-08
    const kf = ensureKahfState(nextFri);
    return { weekKey: kf.weekKey, lastPage: kf.lastPage, completed: kf.completed };
  })()`);
  assert.equal(resetRes.weekKey, '2027-01-08');
  assert.equal(resetRes.lastPage, 293);
  assert.equal(resetRes.completed, false);

  // 3. Updating kahf.lastPage between 293..304 never mutates state.readingWird.currentPage
  const indepRes = run(`(() => {
    state.readingWird = { ...defaultReadingWird(), enabled: true, currentPage: 87, pagesPerDay: 20 };
    state.kahf = { weekKey: '2027-01-01', lastPage: 293, completed: false };
    const fri = new Date(2027, 0, 1, 13, 0);
    recordKahfPageVisit(state.kahf, 297, fri);
    const mid = { kahfPage: state.kahf.lastPage, kahfDone: state.kahf.completed, rwPage: state.readingWird.currentPage };
    const on304 = recordKahfPageVisit(state.kahf, 304, fri);
    const at304 = { kahfPage: state.kahf.lastPage, kahfDone: state.kahf.completed, justCompleted: on304.justCompleted };
    const past304 = recordKahfPageVisit(state.kahf, 305, fri, { fromPage: 304 });
    return { mid, at304, endPage: state.kahf.lastPage, endDone: state.kahf.completed, justCompleted: past304.justCompleted, rwPageAfter: state.readingWird.currentPage };
  })()`);
  assert.equal(indepRes.mid.kahfPage, 297);
  assert.equal(indepRes.mid.kahfDone, false);
  assert.equal(indepRes.mid.rwPage, 87);
  assert.equal(indepRes.at304.kahfPage, 304);
  assert.equal(indepRes.at304.kahfDone, false);
  assert.equal(indepRes.at304.justCompleted, false);
  assert.equal(indepRes.endPage, 304);
  assert.equal(indepRes.endDone, true);
  assert.equal(indepRes.justCompleted, true);
  assert.equal(indepRes.rwPageAfter, 87);

  // 4. Legacy JSON backup without kahf imports cleanly with safe defaults
  const legacyKahf = run(`(() => {
    const san = sanitizeBackup({
      pages: { 1: { status: 'mastered', note: '', lastReviewed: '2026-12-01' } },
      readingWird: { enabled: true, mode: 'pages', pagesPerDay: 10, currentPage: 55 }
    });
    return { kahf: san.kahf, rwPage: san.readingWird.currentPage };
  })()`);
  assert.deepEqual(legacyKahf.kahf, { weekKey: null, lastPage: 293, completed: false });
  assert.equal(legacyKahf.rwPage, 55);

  // 5. Splash screen, Tab 5 Fatir 35:32 dataset hydration, and Kahf session bar markup/CSS present
  assert.ok(indexHtml.includes('id="appSplash"'), '#appSplash overlay missing');
  assert.ok(indexHtml.includes('﴿ثُمَّ أَوۡرَثۡنَا الۡكِتَابَ الَّذِينَ اصۡطَفَيۡنَا مِنۡ عِبَادِنَا﴾'), 'Splash verse missing (with Uthmanic U+06E1 sukun)');
  assert.ok(indexHtml.includes('id="moreFooterVerseText"') && indexHtml.includes('id="moreFooterVersion"'), 'Tab 5 Fatir 35:32 footer missing');
  assert.equal((indexHtml.match(/id="moreFooterVerse"/g) || []).length, 1, '#moreFooterVerse must appear exactly once (only inside Tab 5)');
  assert.ok(indexHtml.includes('id="kahfSessionBar"'), '#kahfSessionBar missing');
  assert.ok(mainSrc.includes('async function hydrateMoreFooterVerse()') && mainSrc.includes("pages?.['438']"), 'Fatir 35:32 must hydrate from bundled Quran dataset p.438');
  assert.ok(cssSrc.includes('.app-splash') && cssSrc.includes('#071A15') && cssSrc.includes('#FAF9F6'), 'Splash Light/Dark theme tokens missing');
});

test('iOS WebKit Mushaf fixes: CoreText tanween, QCF V2 ArrayBuffer/TTF loader, SW CORS & 15-line Auto-Fit (v86)', () => {
  const { run } = loadApp();
  const root = path.join(__dirname, '..');
  const mushafSrc = fs.readFileSync(path.join(root, 'js', 'mushaf.js'), 'utf8');
  const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

  // 1. Apple WebKit detector accurately distinguishes iOS Safari / CriOS / iPadOS / macOS Safari vs Android/Desktop Chrome
  const uaRes = run(`(() => ({
    iosSafari: isAppleWebKitEngine('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', 'iPhone', 5),
    iosChrome: isAppleWebKitEngine('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.0.0 Mobile/15E148 Safari/604.1', 'iPhone', 5),
    ipadDesktopUa: isAppleWebKitEngine('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15', 'MacIntel', 5),
    macSafari: isAppleWebKitEngine('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15', 'MacIntel', 0),
    androidChrome: isAppleWebKitEngine('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36', 'Linux armv81', 5),
    winChrome: isAppleWebKitEngine('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36', 'Win32', 0)
  }))()`);
  assert.equal(uaRes.iosSafari, true);
  assert.equal(uaRes.iosChrome, true);
  assert.equal(uaRes.ipadDesktopUa, true);
  assert.equal(uaRes.macSafari, true);
  assert.equal(uaRes.androidChrome, false);
  assert.equal(uaRes.winChrome, false);

  // 2. CoreText mode eliminates U+08F0/08F1/08F2 on كَصَيِّبٍۢ and قَدِيرٌۭ while preserving clean standard tanween
  const tanweenRes = run(`(() => {
    const kasayyib = 'كَصَيِّبٍۢ';
    const qadeer = 'قَدِيرٌۭ';
    const iosK = adaptUthmanicHafsGlyphsHtml(kasayyib, true);
    const iosQ = adaptUthmanicHafsGlyphsHtml(qadeer, true);
    const hbK = adaptUthmanicHafsGlyphsHtml(kasayyib, false);
    const hbQ = adaptUthmanicHafsGlyphsHtml(qadeer, false);
    return { iosK, iosQ, hbK, hbQ };
  })()`);
  assert.ok(!/[\u08F0-\u08F2\u06E2\u06ED]/.test(tanweenRes.iosK), 'iOS CoreText must not receive U+08F2 or stray U+06E2 on كَصَيِّبٍ');
  assert.ok(tanweenRes.iosK.includes('\u064D'), 'iOS CoreText keeps clean standard kasratan on كَصَيِّبٍ');
  assert.ok(!/[\u08F0-\u08F2\u06E2\u06ED]/.test(tanweenRes.iosQ), 'iOS CoreText must not receive U+08F1 or stray U+06ED on قَدِيرٌ');
  assert.ok(tanweenRes.iosQ.includes('\u064C'), 'iOS CoreText keeps clean standard dammatan on قَدِيرٌ');
  assert.ok(tanweenRes.hbK.includes('\u08F2') && tanweenRes.hbQ.includes('\u08F1'), 'HarfBuzz keeps open tanween glyphs');

  // 3. QCF V2 loader uses ArrayBuffer + TTF fallback + document.fonts LRU eviction, and SW handles both woff2 & ttf
  assert.ok(mushafSrc.includes('loadQcfFontFromBuffer(family, woff2Url)') && mushafSrc.includes('loadQcfFontFromBuffer(family, ttfUrl)'), 'QCF V2 must load via ArrayBuffer with TTF fallback');
  assert.ok(mushafSrc.includes('QCF_ACTIVE_FONTFACE_CAP') && mushafSrc.includes('document.fonts.delete(oldFace)'), 'QCF V2 must evict oldest FontFace entries for iOS WebKit memory hygiene');
  assert.ok(mushafSrc.includes('document.fonts.ready.then('), 'Mushaf must re-fit after bundled web fonts finish swapping in');
  assert.ok(mushafSrc.includes('isLineWrappedOrOverflowing('), '15-line Auto-Fit must use Range-backed wrap detection');
  assert.ok(swSrc.includes('woff2\\/p\\d+\\.woff2|ttf\\/p\\d+\\.ttf') && swSrc.includes("fetch(url.href, { mode: 'cors', credentials: 'omit' })"), 'SW must cache both woff2 & ttf with clean CORS fetch');
});

test('Friday Surah Al-Kahf completion & Undo flow: no premature 304 auto-complete, no duplicate toast, strict Undo revert (v87)', () => {
  const { run } = loadApp();

  const res = run(`(() => {
    const toasts = [];
    let currentReaderP = 304;
    initWirdModule({
      getReaderPage: () => currentReaderP,
      showToast: (msg, undoFn) => { toasts.push({ msg, hasUndo: typeof undoFn === 'function', undoFn }); },
      syncMobileFloatingHud: () => {},
      fitMushafToViewport: () => {},
      haptic: () => {}
    });

    // 1. Landing on p.304 updates kahf.lastPage = 304 while keeping kahf.completed === false
    state.kahf = { weekKey: getKahfFridayWeekKey(new Date()), lastPage: 303, completed: false };
    kahfSession.active = true;
    kahfSession.celebrated = false;
    kahfSession.lastVisitedPage = 303;
    onKahfSessionPageVisited(304);
    const afterLanding304 = {
      lastPage: state.kahf.lastPage,
      completed: state.kahf.completed,
      sessionActive: kahfSession.active,
      toastCount: toasts.length
    };

    // 2. Explicit completion sets completed = true and fires ONE toast with Undo; second call is a no-op
    const firstComplete = completeKahfFriday();
    const afterComplete = {
      firstComplete,
      completed: state.kahf.completed,
      lastPage: state.kahf.lastPage,
      sessionActive: kahfSession.active,
      toastCount: toasts.length,
      hasUndo: toasts[0]?.hasUndo === true,
      savedCompleted: JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')?.kahf?.completed
    };
    const secondComplete = completeKahfFriday();
    const toastCountAfterDuplicate = toasts.length;

    // 3. Invoking Undo strictly reverts kahf.completed = false, restores lastPage = 304, persists it & restores session bar
    toasts[0].undoFn();
    const persistedAfterUndo = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')?.kahf || null;
    const afterUndo = {
      completed: state.kahf.completed,
      lastPage: state.kahf.lastPage,
      sessionActive: kahfSession.active,
      persistedCompleted: persistedAfterUndo?.completed,
      persistedLastPage: persistedAfterUndo?.lastPage
    };

    // 4. Turning PAST p.304 -> p.305 completes once with Undo
    currentReaderP = 305;
    onKahfSessionPageVisited(305);
    const afterPast304 = {
      completed: state.kahf.completed,
      lastPage: state.kahf.lastPage,
      sessionActive: kahfSession.active,
      lastToastHasUndo: toasts[toasts.length - 1]?.hasUndo === true
    };

    return { afterLanding304, afterComplete, secondComplete, toastCountAfterDuplicate, afterUndo, afterPast304 };
  })()`);

  assert.equal(res.afterLanding304.lastPage, 304);
  assert.equal(res.afterLanding304.completed, false);
  assert.equal(res.afterLanding304.sessionActive, true);
  assert.equal(res.afterLanding304.toastCount, 0);

  assert.equal(res.afterComplete.firstComplete, true);
  assert.equal(res.afterComplete.completed, true);
  assert.equal(res.afterComplete.lastPage, 304);
  assert.equal(res.afterComplete.sessionActive, false);
  assert.equal(res.afterComplete.toastCount, 1);
  assert.equal(res.afterComplete.hasUndo, true);
  assert.equal(res.afterComplete.savedCompleted, true);
  assert.equal(res.secondComplete, false);
  assert.equal(res.toastCountAfterDuplicate, 1);

  assert.equal(res.afterUndo.completed, false);
  assert.equal(res.afterUndo.lastPage, 304);
  assert.equal(res.afterUndo.sessionActive, true);
  assert.equal(res.afterUndo.persistedCompleted, false);
  assert.equal(res.afterUndo.persistedLastPage, 304);

  assert.equal(res.afterPast304.completed, true);
  assert.equal(res.afterPast304.lastPage, 304);
  assert.equal(res.afterPast304.sessionActive, false);
  assert.equal(res.afterPast304.lastToastHasUndo, true);
});

test('Release 1.0.1 QA fixes: Auto-Fit safety valve, jump isolation, update cache safety, offlineAudioMeta sanitization, backup merge & Kahf polish', () => {
  const { run } = loadApp();
  const root = path.join(__dirname, '..');
  const mushafSrc = fs.readFileSync(path.join(root, 'js', 'mushaf.js'), 'utf8');
  const uiSrc = fs.readFileSync(path.join(root, 'js', 'ui.js'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');
  const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

  // 1. CRITICAL #1: bestRem is mutable (let) in the 15-line fallback branch and safety-valve branch does not throw TypeError
  assert.ok(/const seedRem = estimateMushafFitRem\((?:fitAyahs|readerAyahs), vw, availableH\);\r?\n  let bestRem = seededBinarySearchFitSize\(/.test(mushafSrc),
    'fallback bestRem must be declared with let so safety valve assignment never throws TypeError');
  const { run: runValve } = (() => {
    const noopStub = new Proxy(function () {}, {
      get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'length' ? 0 : k === 'value' ? '' : noopStub,
      set: () => true, apply: () => noopStub, construct: () => noopStub
    });
    const els = {};
    const customDoc = new Proxy(noopStub, {
      get(t, k) {
        if (k === 'getElementById') return (id) => els[id] || noopStub;
        if (k === 'querySelector') return (sel) => sel === '.view-section.active' ? { id: 'tab-mushaf' } : noopStub;
        return noopStub[k];
      }
    });
    return loadApp({}, {
      __valveEls: els,
      document: customDoc,
      innerWidth: 360,
      innerHeight: 800,
      matchMedia: () => ({ matches: false }),
      getComputedStyle: () => ({ paddingTop: '0', paddingBottom: '0', marginTop: '0', marginBottom: '0', fontSize: '16px', display: 'block', visibility: 'visible' })
    });
  })();
  const valveRes = runValve(`(() => {
    let curFontRem = 1.2;
    let curLh = 1.8;
    let inFitting = false;
    const fakeLine = {
      classList: { contains: () => true, add: () => {}, remove: () => {}, toggle: () => {} },
      style: { setProperty: () => {}, removeProperty: () => {}, wordSpacing: '', fontSize: '', lineHeight: '' },
      scrollWidth: 300,
      clientWidth: 340,
      textContent: 'test',
      getBoundingClientRect: () => ({
        top: 100,
        bottom: inFitting ? 680 : (curLh > 1.45 ? 999 : 680),
        height: 40,
        width: 300
      })
    };
    const fakePage15 = { classList: { contains: (c) => c === 'mushaf-page-15' } };
    const fakeSheet = {
      classList: {
        _set: new Set(['is-15line']),
        add(c) { this._set.add(c); if (c === 'is-fitting') inFitting = true; },
        remove(c) { this._set.delete(c); if (c === 'is-fitting') inFitting = false; },
        contains(c) { return this._set.has(c); }
      },
      style: {
        setProperty(k, v) {
          if (k === '--reader-font') curFontRem = parseFloat(v);
          if (k === '--reader-lh') curLh = parseFloat(v);
        },
        removeProperty() {}
      },
      scrollWidth: 340,
      clientWidth: 340,
      scrollHeight: 620,
      lastElementChild: fakeLine,
      querySelector(sel) {
        if (sel === '.mushaf-page-qcf') return null;
        if (sel === '.mushaf-page-15') return fakePage15;
        if (sel === '.mushaf-page-15 > .mushaf-line:last-child') return fakeLine;
        return null;
      },
      querySelectorAll(sel) {
        if (sel.includes('.mushaf-line')) return [fakeLine];
        return [];
      },
      getBoundingClientRect: () => ({ top: 80, bottom: 720, height: 640, width: 340 })
    };
    const fakeBody = {
      children: [fakeSheet],
      clientHeight: 740,
      scrollHeight: 740,
      style: { paddingTop: '0', paddingBottom: '0' },
      getBoundingClientRect: () => ({ top: 60, bottom: 800, height: 740, width: 360 })
    };
    __valveEls.mushafSheet = fakeSheet;
    __valveEls.readerBody = fakeBody;
    __valveEls.mobileNav = { getBoundingClientRect: () => ({ top: 750, bottom: 800, height: 50 }) };
    __valveEls.mushafRunPage = { getBoundingClientRect: () => ({ top: 740, bottom: 755, height: 15 }) };
    refreshViewportMetricsCache();
    state.settings.readerAutoFit = true;
    readerPage = 578;
    readerAyahs = [{ surah: 75, ayah: 20, text: 'كلا بل تحبون العاجلة' }];
    const out = fitMushafToViewport(true);
    return { ok: true, fontRem: out?.fontRem, lineHeight: out?.lineHeight, curLh };
  })()`);
  assert.equal(valveRes.ok, true, 'fitMushafToViewport safety valve must execute without throwing');
  assert.ok(Number.isFinite(valveRes.fontRem) && valveRes.lineHeight < 2.0, 'safety valve must run and reduce lineHeight below 2.34 without TypeError: ' + JSON.stringify(valveRes));

  // 2. CRITICAL #2: Unrelated / non-sequential jumps end Reading & Kahf sessions without crediting pages or completing Kahf
  const jumpRes = run(`(() => {
    const toasts = [];
    const openedPages = [];
    let curP = 26;
    initWirdModule({
      getReaderPage: () => curP,
      openPageReader: (p) => { curP = p; openedPages.push(p); },
      showToast: (msg, undoFn) => toasts.push({ msg, undoFn }),
      syncMobileFloatingHud: () => {},
      fitMushafToViewport: () => {},
      switchTab: () => {},
      haptic: () => {}
    });

    // Reading Wird: start at p.26, jump directly to p.200 (unrelated jump) -> session ends, 0 pages credited
    state.readingWird = { ...defaultReadingWird(), enabled: true, currentPage: 26, pagesPerDay: 20, lastReadDate: todayStr(), todayStartPage: 26, todayPagesRead: 0 };
    startReadingWirdSession();
    onReadingSessionPageVisited(200, { prevPage: 26, isSequentialTurn: false });
    const afterJumpRw = {
      active: readingSession.active,
      currentPage: state.readingWird.currentPage,
      todayPagesRead: state.readingWird.todayPagesRead
    };

    // Reading Wird: sequential +1 turn from p.26 -> p.27 credits 1 page cleanly
    startReadingWirdSession();
    onReadingSessionPageVisited(27, { prevPage: 26, isSequentialTurn: true });
    const afterSeqRw = {
      active: readingSession.active,
      currentPage: state.readingWird.currentPage,
      todayPagesRead: state.readingWird.todayPagesRead
    };

    // Kahf: active at p.295, jump directly to p.305 -> ends session, does NOT complete Kahf
    state.kahf = { weekKey: getKahfFridayWeekKey(new Date()), lastPage: 295, completed: false };
    kahfSession.active = true;
    kahfSession.lastVisitedPage = 295;
    onKahfSessionPageVisited(305, { prevPage: 295, isSequentialTurn: false });
    const afterJumpKahf = {
      active: kahfSession.active,
      completed: state.kahf.completed,
      lastPage: state.kahf.lastPage
    };

    // Kahf "إعادة فتح" opens p.293 for rereading WITHOUT erasing completed = true
    state.kahf = { weekKey: getKahfFridayWeekKey(new Date()), lastPage: 304, completed: true };
    startKahfSession(true);
    const afterReopenKahf = {
      active: kahfSession.active,
      completed: state.kahf.completed,
      openedLast: openedPages[openedPages.length - 1]
    };

    // Kahf 304 -> 305 completion + Undo navigates back to p.304 and resumes #kahfSessionBar
    state.kahf = { weekKey: getKahfFridayWeekKey(new Date()), lastPage: 304, completed: false };
    kahfSession.active = true;
    kahfSession.lastVisitedPage = 304;
    toasts.length = 0;
    onKahfSessionPageVisited(305, { prevPage: 304, isSequentialTurn: true });
    const completedBeforeUndo = state.kahf.completed;
    toasts[0].undoFn();
    const afterUndo305 = {
      completedBeforeUndo,
      completed: state.kahf.completed,
      lastPage: state.kahf.lastPage,
      sessionActive: kahfSession.active,
      navigatedBackTo: openedPages[openedPages.length - 1]
    };

    return { afterJumpRw, afterSeqRw, afterJumpKahf, afterReopenKahf, afterUndo305 };
  })()`);

  assert.equal(jumpRes.afterJumpRw.active, false);
  assert.equal(jumpRes.afterJumpRw.currentPage, 26);
  assert.equal(jumpRes.afterJumpRw.todayPagesRead, 0);
  assert.equal(jumpRes.afterSeqRw.active, true);
  assert.equal(jumpRes.afterSeqRw.currentPage, 27);
  assert.equal(jumpRes.afterSeqRw.todayPagesRead, 1);
  assert.equal(jumpRes.afterJumpKahf.active, false);
  assert.equal(jumpRes.afterJumpKahf.completed, false);
  assert.equal(jumpRes.afterJumpKahf.lastPage, 295);
  assert.equal(jumpRes.afterReopenKahf.active, true);
  assert.equal(jumpRes.afterReopenKahf.completed, true);
  assert.equal(jumpRes.afterReopenKahf.openedLast, 293);
  assert.equal(jumpRes.afterUndo305.completedBeforeUndo, true);
  assert.equal(jumpRes.afterUndo305.completed, false);
  assert.equal(jumpRes.afterUndo305.lastPage, 304);
  assert.equal(jumpRes.afterUndo305.sessionActive, true);
  assert.equal(jumpRes.afterUndo305.navigatedBackTo, 304);

  // 3. CRITICAL #3: checkForAppUpdates must never delete app-shell caches from the page
  assert.ok(!uiSrc.includes('clearAppShellCachesOnly'), 'clearAppShellCachesOnly must be removed from js/ui.js');
  assert.ok(!uiSrc.includes('caches.delete('), 'js/ui.js must never call caches.delete() from the page');

  // 4. MEDIUM #4 & #5: offlineAudioMeta sanitization (null/XSS) + mergeBackup preservation
  const backupRes = run(`(() => {
    const sanAudio = sanitizeOfflineAudioMeta({
      a: null,
      b: 'string',
      badXss: { reciterId: "yasser');alert(1)//", surah: 11, bytes: 1234 },
      badSurah: { reciterId: 'yasser', surah: 999, bytes: 1234 },
      good: { reciterId: 'yasser', surah: 11, bytes: 33300000, savedAt: 1700000000000 }
    });

    const cur = defaultState();
    cur.pages[5] = { status: 'mastered', note: 'ملاحظة محلية مهمة', lastReviewed: '2026-12-01' };
    cur.mutashabihat = [{ id: 'm1', p1: 10, p2: 20, note: 'تشابه موسى', streak: 1, masteryStatus: 'review', lastTested: '2026-12-01' }];
    cur.offlineAudioMeta = { 'yasser:11': { reciterId: 'yasser', surah: 11, bytes: 1000, savedAt: 1 } };

    const inc = sanitizeBackup({
      pages: { 5: { status: 'mastered', note: '', lastReviewed: '2026-12-10' } },
      mutashabihat: [{ id: 'm2', p1: 10, p2: 20, note: 'تشابه موسى', streak: 4, masteryStatus: 'solid', lastTested: '2026-12-15' }],
      settings: { dailyTarget: 15, staleDays: 21, theme: 'dark' },
      khatmahPlan: { startDate: '2026-12-01', targetDate: '2099-01-15', scope: 'memorized', totalPages: 60, reviewedPages: [5] },
      reviewDeferrals: { 5: '2099-01-01' },
      reviewSpreadPlan: { days: 5, pagesPerDay: 4, totalPages: 20, scope: 'due', startDate: '2026-12-01', endDate: '2099-01-01' },
      readingRibbon: { page: 88, ayahKey: '4:60', updatedAt: '2026-12-10' },
      readingWird: { enabled: false, mode: 'pages', pagesPerDay: 10, currentPage: 120, completedKhatmahs: 1 }
    });
    mergeBackup(cur, inc);
    return { sanAudio, merged: cur };
  })()`);

  assert.deepEqual(Object.keys(backupRes.sanAudio), ['yasser:11']);
  assert.equal(backupRes.sanAudio['yasser:11'].reciterId, 'yasser');
  assert.equal(backupRes.merged.pages[5].note, 'ملاحظة محلية مهمة', 'Merge must never wipe non-empty local page note with empty incoming note');
  assert.equal(backupRes.merged.mutashabihat.length, 1);
  assert.equal(backupRes.merged.mutashabihat[0].streak, 4, 'Merge must preserve higher Mutashabihat streak');
  assert.equal(backupRes.merged.mutashabihat[0].masteryStatus, 'solid', 'Merge must preserve higher Mutashabihat mastery');
  assert.equal(backupRes.merged.settings.dailyTarget, 15, 'Merge into fresh install preserves incoming non-default settings');
  assert.equal(backupRes.merged.settings.theme, 'dark');
  assert.equal(backupRes.merged.khatmahPlan?.targetDate, '2099-01-15', 'Merge preserves khatmahPlan');
  assert.equal(backupRes.merged.reviewDeferrals?.[5], '2099-01-01', 'Merge preserves reviewDeferrals');
  assert.equal(backupRes.merged.reviewSpreadPlan?.days, 5, 'Merge preserves reviewSpreadPlan');
  assert.equal(backupRes.merged.readingRibbon?.page, 88, 'Merge preserves readingRibbon');
  assert.equal(backupRes.merged.readingWird?.currentPage, 120, 'Merge preserves paused readingWird progress');
  assert.ok(backupRes.merged.offlineAudioMeta['yasser:11'], 'Merge preserves local offlineAudioMeta');

  // 5. MEDIUM #6 & MINOR #8/#9 & Version 1.0.1 checks
  assert.ok(indexHtml.includes('3500') && indexHtml.includes("document.getElementById('appSplash')"), 'Splash fail-safe inline timeout missing');
  assert.ok(!indexHtml.includes('سورة فاطر · ٣٢'), 'Middle dot in سورة فاطر · ٣٢ must be replaced with —');
  assert.equal((indexHtml.match(/سورة فاطر — ٣٢/g) || []).length, 2, 'Both #appSplash and #moreFooterVerse must use سورة فاطر — ٣٢');
  assert.ok(indexHtml.includes('id="mutSearch"') && indexHtml.includes('placeholder="ابحث..."'), '#mutSearch placeholder must be shortened for 360px');
  assert.ok(cssSrc.includes('::-webkit-search-cancel-button'), 'Native search cancel button must be hidden in CSS');
  assert.ok(swSrc.includes("const APP_VERSION = '1.1.3';"), 'sw.js APP_VERSION must be 1.1.3');
  assert.ok(indexHtml.includes('الإصدار 1.1.3') && indexHtml.includes('id="appVersionBadge" dir="ltr">1.1.3<'), 'index.html version badges must be 1.1.3');
});

test('Release 1.0.2 data/diff integrity: Hamza distinction, Uthmani rasm equivalence & unified QCF V2 ayah-to-page navigation', () => {
  const { run } = loadApp();
  const root = path.join(__dirname, '..');
  const uthPages = JSON.parse(fs.readFileSync(path.join(root, 'data', 'mushaf-uthmani-604.json'), 'utf8')).pages;
  const qcfPages = JSON.parse(fs.readFileSync(path.join(root, 'data', 'mushaf-qcf-v2-604.json'), 'utf8')).pages;
  const core = require(path.join(root, 'js', 'mutashabihat-core.js'));

  const byKey = new Map();
  for (const arr of Object.values(uthPages)) {
    for (const [s, a, txt] of arr) byKey.set(`${s}:${a}`, txt);
  }

  // 1. Hamza distinction in Mutashabihat diff: 9:63 vs 72:23 highlights فَأَنَّ vs فَإِنَّ as a difference
  const diff9_72 = core.computeAyahDiff(byKey.get('9:63'), byKey.get('72:23'), { surahA: 9, ayahA: 63, surahB: 72, ayahB: 23 });
  const faannaOp = diff9_72.ops.find(o => o.rawA && o.rawA.includes('فَأَنَّ'));
  assert.ok(faannaOp, '9:63 vs 72:23 diff must include فَأَنَّ');
  assert.equal(faannaOp.op, 'sub', 'فَأَنَّ (9:63) vs فَإِنَّ (72:23) must be highlighted as a difference, not eq');
  assert.equal(faannaOp.rawB, 'فَإِنَّ');
  assert.ok(faannaOp.letterDiff && faannaOp.letterDiff.a.some(sp => sp.diff && sp.text.includes('أ')), 'letterDiff must highlight أ in فَأَنَّ');
  assert.ok(faannaOp.letterDiff && faannaOp.letterDiff.b.some(sp => sp.diff && sp.text.includes('إ')), 'letterDiff must highlight إ in فَإِنَّ');

  // Also verify أَلَّا vs إِلَّا is flagged as a difference, while loose search normalization still unifies أ/إ/آ -> ا
  const diffAlla = core.computeAyahDiff('أَلَّا تَعْبُدُوٓا۟', 'إِلَّا تَعْبُدُوٓا۟');
  assert.equal(diffAlla.ops[0].op, 'sub', 'أَلَّا vs إِلَّا must be flagged as a difference');
  assert.equal(core.normalizeSearchText('فَأَنَّ'), core.normalizeSearchText('فَإِنَّ'), 'Search normalization must remain loose (أ/إ/آ -> ا)');
  assert.equal(core.normalizeSearchText('أَلَّا'), core.normalizeSearchText('إِلَّا'), 'Search normalization must remain loose for ألا/إلا');

  // 2. Pure Uthmani rasm/orthographic variants must NOT be falsely flagged as wording differences
  const diff2_5 = core.computeAyahDiff(byKey.get('2:231'), byKey.get('5:7'), { surahA: 2, ayahA: 231, surahB: 5, ayahB: 7 });
  const nimatOp = diff2_5.ops.find(o => (o.rawA || '').includes('نِعْمَت') && (o.rawB || '').includes('نِعْمَة'));
  assert.ok(nimatOp, '2:231 vs 5:7 must align نِعْمَتَ with نِعْمَةَ');
  assert.equal(nimatOp.op, 'eq', 'نِعْمَتَ (2:231) vs نِعْمَةَ (5:7) must match as eq (pure Uthmani rasm variant)');

  const rasmPairs = [
    ['رَحْمَتَ', 'رَحْمَةَ'],
    ['سُنَّتَ', 'سُنَّةَ'],
    ['لِسُنَّتِ', 'لِسُنَّةِ'],
    ['ٱلْمَلَأُ', 'ٱلْمَلَؤُا۟'],
    ['سَعَوْا۟', 'سَعَوْ'],
    ['يَسْتَأْخِرُونَ', 'يَسْتَـْٔخِرُونَ']
  ];
  for (const [a, b] of rasmPairs) {
    const d = core.computeAyahDiff(a, b);
    assert.equal(d.ops.length, 1);
    assert.equal(d.ops[0].op, 'eq', `Uthmani rasm pair ${a} vs ${b} must not be flagged as a diff`);
  }
  // Ensure singular vs plural is NOT falsely conflated (جَنَّة vs جَنَّٰت)
  assert.equal(core.computeAyahDiff('جَنَّةً', 'جَنَّٰتٍ').ops[0].op, 'sub', 'جَنَّة vs جَنَّٰت must remain distinct');

  // 3. Unified Ayah-to-Page navigation map: 5:90 -> p.122 and 94:5 -> p.597 in QCF V2 mode
  const navRes = run(`(() => {
    const qcfData = ${JSON.stringify(qcfPages)};
    const uthData = ${JSON.stringify(uthPages)};
    qcfV2Pages = qcfData;
    bundledMushafPages = uthData;
    readerTajweedMode = false;
    const p5_90_qcf = resolveAyahPage('5:90', 123);
    const p94_5_qcf = resolveAyahPage('94:5', 596);
    const p94_6_qcf = resolveAyahPage('94:6', 596);
    const p94_7_qcf = resolveAyahPage('94:7', 596);

    // In Tajweed / Uthmani fallback mode, resolves to Uthmani pages
    readerTajweedMode = true;
    const p5_90_uth = resolveAyahPage('5:90', 122);
    const p94_5_uth = resolveAyahPage('94:5', 597);
    readerTajweedMode = false;

    // Verify all 6,236 ayahs resolve to a QCF V2 page that genuinely contains them
    let checked = 0;
    let mismatches = 0;
    const map = buildQcfAyahToPageMap(qcfData);
    for (const [k, p] of map.entries()) {
      checked++;
      const lines = qcfData[String(p)] || [];
      const present = lines.some(ln => (ln[0] === 'a' || ln[0] === 'c') && ln[1].some(seg => seg[0] === k));
      if (!present) mismatches++;
    }
    return { p5_90_qcf, p94_5_qcf, p94_6_qcf, p94_7_qcf, p5_90_uth, p94_5_uth, checked, mismatches };
  })()`);

  assert.equal(navRes.p5_90_qcf, 122, '5:90 must resolve to QCF V2 page 122');
  assert.equal(navRes.p94_5_qcf, 597, '94:5 must resolve to QCF V2 page 597');
  assert.equal(navRes.p94_6_qcf, 597, '94:6 must resolve to QCF V2 page 597');
  assert.equal(navRes.p94_7_qcf, 597, '94:7 must resolve to QCF V2 page 597');
  assert.equal(navRes.p5_90_uth, 123, '5:90 must resolve to Uthmani page 123 in fallback/Tajweed mode');
  assert.equal(navRes.p94_5_uth, 596, '94:5 must resolve to Uthmani page 596 in fallback/Tajweed mode');
  assert.equal(navRes.checked, 6236, 'All 6,236 ayahs must be indexed in QCF V2 map');
  assert.equal(navRes.mismatches, 0, 'Every resolved QCF V2 page must actually contain its target ayah');
});

test('Release 1.0.3 offline 15-line UthmanicHafs fallback: strict nowrap, tightened Auto-Fit & font-swap re-fit', () => {
  const root = path.join(__dirname, '..');
  const cssSrc = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');
  const mushafSrc = fs.readFileSync(path.join(root, 'js', 'mushaf.js'), 'utf8');

  assert.ok(cssSrc.includes('.mushaf-page-15 > .mushaf-line {\n  white-space: nowrap;\n  flex-wrap: nowrap;') ||
    cssSrc.includes('.mushaf-page-15 > .mushaf-line {\r\n  white-space: nowrap;\r\n  flex-wrap: nowrap;'),
    '.mushaf-page-15 > .mushaf-line must enforce white-space: nowrap and flex-wrap: nowrap');
  assert.ok(/\.mushaf-line\.is-ayah-line\s*\{[^}]*white-space:\s*nowrap;/.test(cssSrc), '.mushaf-line.is-ayah-line must enforce white-space: nowrap');
  assert.ok(mushafSrc.includes('const fitMinRem = is15Line ? 0.62 :'), '15-line Auto-Fit must allow shrinking down to 0.62rem');
  assert.ok(mushafSrc.includes('lnEl.scrollWidth > lnEl.clientWidth + 0.5'), '15-line Auto-Fit must use 0.5px horizontal overflow tolerance');
  assert.ok(mushafSrc.includes("document.fonts.addEventListener('loadingdone'"), 'Mushaf must re-fit when UthmanicHafs finishes loading after initial paint');
  assert.ok(mushafSrc.includes("document.fonts.load(\"1em 'KFGQPC Uthmanic Script HAFS'\")"), '15-line fallback must explicitly trigger re-fit if UthmanicHafs loads asynchronously');
});

test('Release 1.1.0 smart QCF V2 prefetch & Tab 5 offline font pack: window clamping, cache skip, progress/resume & isolated cache delete', async () => {
  const root = path.join(__dirname, '..');
  const htmlSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');
  const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

  // 1. Tab 5 card markup, copy, reduced-motion & SW version checks
  assert.ok(htmlSrc.includes('id="qcfOfflineCard"') && htmlSrc.includes('id="qcfOfflineCardBody"'), 'Tab 5 QCF offline card missing');
  assert.ok(htmlSrc.includes('خطوط المصحف أوفلاين (QCF V2)'), 'Tab 5 QCF card title missing');
  assert.ok(htmlSrc.includes('تحميل الـ 604 صفحات للعمل بنفس رسم مصحف المدينة بدون إنترنت'), 'Tab 5 QCF card subtitle missing');
  assert.ok(cssSrc.includes('.qcf-offline-card') && cssSrc.includes('@media (prefers-reduced-motion: reduce)'), 'QCF offline card & reduced-motion CSS missing');
  assert.ok(swSrc.includes("const APP_VERSION = '1.1.3';") && swSrc.includes("const QCF_FONT_CACHE = 'atqin-qcf-v2-fonts-v1';"), 'SW version/cache constants missing');

  // 2. Behavioral unit tests with mock Cache API & fetch
  const cacheStores = new Map();
  const makeCache = (name) => {
    if (!cacheStores.has(name)) cacheStores.set(name, new Map());
    const store = cacheStores.get(name);
    return {
      async keys() { return Array.from(store.keys()).map((url) => ({ url })); },
      async match(req) {
        const u = typeof req === 'string' ? req : req?.url;
        return store.get(u) || undefined;
      },
      async put(req, res) {
        const u = typeof req === 'string' ? req : req?.url;
        store.set(u, res);
      }
    };
  };
  const mockCaches = {
    async open(name) { return makeCache(name); },
    async delete(name) { return cacheStores.delete(name); },
    async keys() { return Array.from(cacheStores.keys()); }
  };

  // Pre-seed pages 1..5 in QCF_FONT_CACHE + audio entry in AUDIO_OFFLINE_CACHE
  const dummyFontBuf = new Uint8Array(128).fill(77).buffer;
  const makeFontRes = () => ({
    ok: true,
    status: 200,
    type: 'cors',
    headers: { get: (k) => k.toLowerCase() === 'content-length' ? '128' : (k.toLowerCase() === 'content-type' ? 'font/woff2' : null) },
    async arrayBuffer() { return dummyFontBuf.slice(0); }
  });
  const qcfStore = await mockCaches.open('atqin-qcf-v2-fonts-v1');
  for (const p of [1, 2, 3, 4, 5]) {
    await qcfStore.put(`https://verses.quran.foundation/fonts/quran/hafs/v2/woff2/p${p}.woff2`, makeFontRes());
  }
  const audioStore = await mockCaches.open('atqin-audio-offline-v1');
  await audioStore.put('https://example.com/surah-11.mp3', { ok: true, status: 200 });

  const fetchedUrls = [];
  const mockFetch = async (url) => {
    fetchedUrls.push(String(url));
    return makeFontRes();
  };

  const { run, runAsync } = loadApp(
    { miqyas_hifz_v3: JSON.stringify({ pages: { 1: { status: 'mastered', note: 'keep me', lastReviewed: '2027-01-01' } } }) },
    { caches: mockCaches, fetch: mockFetch, Response: function (buf, init) {
      return {
        ok: true,
        status: init?.status || 200,
        type: 'cors',
        headers: { get: (k) => init?.headers?.[k] || init?.headers?.[k.toLowerCase()] || init?.headers?.['Content-Length'] && k.toLowerCase() === 'content-length' ? init.headers['Content-Length'] : null },
        async arrayBuffer() { return buf; }
      };
    } }
  );

  // 2a. Prefetch window clamping [p-2, p-1, p+1, p+2, p+3] strictly within 1..604 excluding p
  const winRes = run(`({
    p1: computeQcfPrefetchWindow(1).slice().sort((a,b) => a-b),
    p2: computeQcfPrefetchWindow(2).slice().sort((a,b) => a-b),
    p578: computeQcfPrefetchWindow(578).slice().sort((a,b) => a-b),
    p603: computeQcfPrefetchWindow(603).slice().sort((a,b) => a-b),
    p604: computeQcfPrefetchWindow(604).slice().sort((a,b) => a-b),
    bad: computeQcfPrefetchWindow(0)
  })`);
  assert.deepEqual(winRes.p1, [2, 3, 4], 'p=1 window must clamp cleanly to [2,3,4]');
  assert.deepEqual(winRes.p2, [1, 3, 4, 5], 'p=2 window must clamp cleanly to [1,3,4,5]');
  assert.deepEqual(winRes.p578, [576, 577, 579, 580, 581], 'p=578 window must be [p-2,p-1,p+1,p+2,p+3]');
  assert.deepEqual(winRes.p603, [601, 602, 604], 'p=603 window must clamp cleanly to [601,602,604]');
  assert.deepEqual(winRes.p604, [602, 603], 'p=604 window must clamp cleanly to [602,603]');
  assert.deepEqual(winRes.bad, [], 'Invalid page must return empty prefetch window');

  // 2b. Progress/resume counting & button label states + response validator
  const progRes = run(`({
    empty: computeQcfDownloadProgress(0, 604),
    partial: computeQcfDownloadProgress(120, 604),
    full: computeQcfDownloadProgress(604, 604),
    urlWoff2: getQcfV2FontUrl(578, 'woff2'),
    urlTtf: getQcfV2FontUrl(578, 'ttf'),
    extractedWoff2: extractQcfPageFromUrl(getQcfV2FontUrl(578, 'woff2')),
    extractedTtf: extractQcfPageFromUrl(getQcfV2FontUrl(578, 'ttf')),
    validFont: isValidQcfFontResponse({ ok: true, status: 200, type: 'cors', headers: { get: () => 'font/woff2' } }),
    rejectHtml: isValidQcfFontResponse({ ok: true, status: 200, type: 'cors', headers: { get: () => 'text/html; charset=utf-8' } }),
    reject404: isValidQcfFontResponse({ ok: false, status: 404, type: 'cors', headers: { get: () => 'font/woff2' } })
  })`);
  assert.equal(progRes.empty.actionLabel, 'تحميل الكل أوفلاين');
  assert.equal(progRes.partial.actionLabel, 'استكمال التحميل');
  assert.equal(progRes.partial.pct, 20);
  assert.equal(progRes.full.state, 'complete');
  assert.equal(progRes.full.pct, 100);
  assert.equal(progRes.extractedWoff2, 578);
  assert.equal(progRes.extractedTtf, 578);
  assert.equal(progRes.validFont, true);
  assert.equal(progRes.rejectHtml, false);
  assert.equal(progRes.reject404, false);

  // 2c. Cached page stats & skipping already-cached pages during downloadAllQcfFonts()
  const statsBefore = await runAsync(`getCachedQcfFontStats()`);
  assert.equal(statsBefore.count, 5, 'Should count the 5 pre-cached pages');
  assert.equal(statsBefore.bytes, 5 * 128, 'Should sum Content-Length bytes accurately');

  fetchedUrls.length = 0;
  await runAsync(`downloadAllQcfFonts()`);
  // Should skip pages 1..5 and fetch ONLY the remaining 599 pages!
  assert.equal(fetchedUrls.length, 599, 'Resume must strictly skip already-cached pages (599 fetched, 5 skipped)');
  assert.ok(!fetchedUrls.some((u) => /\/p[1-5]\.woff2$/.test(u)), 'Pages 1..5 must never be re-fetched');
  const countAfter = await runAsync(`countCachedQcfFonts()`);
  assert.equal(countAfter, 604, 'All 604 pages must be cached after completion');

  // 2d. clearAllQcfFonts(true) clears ONLY atqin-qcf-v2-fonts-v1, preserving audio cache & localStorage state
  await runAsync(`clearAllQcfFonts(true)`);
  const countAfterClear = await runAsync(`countCachedQcfFonts()`);
  assert.equal(countAfterClear, 0, 'QCF font cache must be empty after clearAllQcfFonts(true)');
  assert.equal(cacheStores.has('atqin-audio-offline-v1'), true, 'Offline audio cache must remain intact');
  assert.equal(cacheStores.get('atqin-audio-offline-v1').size, 1, 'Offline audio entries must remain intact');
  const savedAfterClear = run(`JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')`);
  assert.equal(savedAfterClear.pages?.[1]?.note, 'keep me', 'User localStorage state must remain 100% intact');
});

test('Release 1.1.1 3-slot RTL Mushaf carousel: renderSignature invalidation, boundary clamping & zero duplicate IDs', () => {
  const root = path.join(__dirname, '..');
  const htmlSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');
  const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const stateSrc = fs.readFileSync(path.join(root, 'js', 'state.js'), 'utf8');

  // 1. Version & persistent cache isolation checks
  assert.ok(swSrc.includes("const APP_VERSION = '1.1.3';") && swSrc.includes("const APP_CACHE = `atqin-app-${APP_VERSION}`;"), 'sw.js must be bumped to 1.1.3');
  assert.ok(stateSrc.includes("export const APP_VERSION = '1.1.3';"), 'js/state.js APP_VERSION must be 1.1.3');
  assert.ok(swSrc.includes("const QCF_FONT_CACHE = 'atqin-qcf-v2-fonts-v1';") && swSrc.includes("const AUDIO_OFFLINE_CACHE = 'atqin-audio-offline-v1';"), 'Persistent media/font caches must stay unchanged');

  // 2. Zero duplicate id="..." attributes anywhere in index.html + exact 3-slot carousel markup
  const idMatches = [...htmlSrc.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  const dupIds = idMatches.filter((id, idx) => idMatches.indexOf(id) !== idx);
  assert.deepEqual(dupIds, [], `Duplicate IDs found in index.html: ${dupIds.join(', ')}`);
  assert.ok(htmlSrc.includes('id="mushafCarouselViewport"') && htmlSrc.includes('id="mushafCarouselTrack"'), 'Carousel viewport & track must exist');
  assert.ok(htmlSrc.includes('data-slot="next"') && htmlSrc.includes('data-slot="curr"') && htmlSrc.includes('data-slot="prev"'), 'All 3 carousel slots must exist');
  assert.equal((htmlSrc.match(/class="mushaf-spine-gutter"/g) || []).length, 2, 'Exactly 2 spine gutters must separate the 3 slots');
  assert.equal((htmlSrc.match(/class="mushaf-sheet mushaf-slot-sheet"/g) || []).length, 3, 'All 3 slots must contain a .mushaf-slot-sheet');
  assert.equal((htmlSrc.match(/class="mushaf-slot-head"/g) || []).length, 3, 'All 3 slots must contain a per-slot running header');
  assert.equal((htmlSrc.match(/class="mushaf-slot-foot"/g) || []).length, 3, 'All 3 slots must contain a per-slot page badge footer');
  assert.ok(htmlSrc.includes('id="listenerMaskBtn"'), 'Listener bar must expose mask toggle button');
  assert.ok(!htmlSrc.includes('id="mushafSheet"') && !htmlSrc.includes('id="mushafRunningHead"') && !htmlSrc.includes('id="mushafRunPage"'), 'Legacy singleton Mushaf IDs must be replaced by slot-scoped classes');
  assert.ok(cssSrc.includes('.mushaf-carousel-track.is-animating') && cssSrc.includes('.mushaf-spine-gutter'), 'Carousel animation & spine gutter CSS must exist');

  // 3. Boundary clamping (p=1 and p=604) + renderSignature invalidation across all modes
  const { run } = loadApp();
  const res = run(`(() => {
    const bounds = {
      p1Prev: clampCarouselDelta(1, -1),
      p1Next: clampCarouselDelta(1, 1),
      p300Prev: clampCarouselDelta(300, -1),
      p300Next: clampCarouselDelta(300, 1),
      p604Prev: clampCarouselDelta(604, -1),
      p604Next: clampCarouselDelta(604, 1),
      zero: clampCarouselDelta(100, 0)
    };

    const sigBase = computeSlotRenderSignature(10);
    const sigPage11 = computeSlotRenderSignature(11);

    readerTajweedMode = true;
    const sigTjAll = computeSlotRenderSignature(10, { tajweedMap: { '2:62': 'x' } });
    state.settings.tajweedFilter = 'ghunnah';
    const sigTjGhunnah = computeSlotRenderSignature(10, { tajweedMap: { '2:62': 'x' } });
    readerTajweedMode = false;
    state.settings.tajweedFilter = 'all';

    listenerSession.active = true;
    const sigListener = computeSlotRenderSignature(10);
    readerMaskMode = true;
    const sigListenerMask = computeSlotRenderSignature(10);
    listenerSession.active = false;
    readerMaskMode = false;

    mushafFocusMode = true;
    const sigFocus = computeSlotRenderSignature(10);
    mushafFocusMode = false;

    state.settings.theme = 'dark';
    const sigDark = computeSlotRenderSignature(10);
    state.settings.theme = 'light';

    state.readingRibbon = { page: 10, ayahKey: '2:62' };
    const sigRibbon = computeSlotRenderSignature(10);
    state.readingRibbon = null;

    state.ayahBookmarks['2:62'] = { page: 10, key: '2:62', reason: 'general' };
    const sigBm = computeSlotRenderSignature(10);
    delete state.ayahBookmarks['2:62'];

    const beforeEpoch = computeSlotRenderSignature(10);
    bumpMushafModeEpoch();
    const afterEpoch = computeSlotRenderSignature(10);

    return {
      bounds, sigBase, sigPage11, sigTjAll, sigTjGhunnah,
      sigListener, sigListenerMask, sigFocus, sigDark, sigRibbon, sigBm, beforeEpoch, afterEpoch
    };
  })()`);

  assert.equal(res.bounds.p1Prev, 0, 'Page 1 must clamp prev delta to 0');
  assert.equal(res.bounds.p1Next, 1, 'Page 1 must allow next delta +1');
  assert.equal(res.bounds.p300Prev, -1, 'Mid-book must allow prev delta -1');
  assert.equal(res.bounds.p300Next, 1, 'Mid-book must allow next delta +1');
  assert.equal(res.bounds.p604Prev, -1, 'Page 604 must allow prev delta -1');
  assert.equal(res.bounds.p604Next, 0, 'Page 604 must clamp next delta to 0');
  assert.equal(res.bounds.zero, 0, 'Zero delta must stay 0');

  assert.notEqual(res.sigBase, res.sigPage11, 'Signature must differ across pages');
  assert.notEqual(res.sigBase, res.sigTjAll, 'Signature must invalidate when Tajweed toggles');
  assert.notEqual(res.sigTjAll, res.sigTjGhunnah, 'Signature must invalidate when Tajweed filter changes');
  assert.notEqual(res.sigBase, res.sigListener, 'Signature must invalidate when Listener Mode toggles');
  assert.notEqual(res.sigListener, res.sigListenerMask, 'Signature must invalidate when Mask Mode toggles inside Listener Mode');
  assert.notEqual(res.sigBase, res.sigFocus, 'Signature must invalidate when Focus Mode toggles');
  assert.notEqual(res.sigBase, res.sigDark, 'Signature must invalidate when Theme toggles');
  assert.notEqual(res.sigBase, res.sigRibbon, 'Signature must invalidate when Reading Ribbon changes on page');
  assert.notEqual(res.sigBase, res.sigBm, 'Signature must invalidate when Ayah Bookmark changes on page');
  assert.notEqual(res.beforeEpoch, res.afterEpoch, 'Signature must invalidate when modeEpoch bumps');
});

test('Release 1.1.2 zero-stutter carousel promotion: CSS containment, stable GPU layer, directional prefetch & zero duplicate FontFace registration', async () => {
  const root = path.join(__dirname, '..');
  const cssSrc = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');
  const mushafSrc = fs.readFileSync(path.join(root, 'js', 'mushaf.js'), 'utf8');

  // 1. CSS containment & permanent GPU compositor hygiene
  assert.ok(/\.mushaf-slot\s*\{[^}]*contain:\s*layout style paint;[^}]*backface-visibility:\s*hidden;/s.test(cssSrc),
    '.mushaf-slot must declare contain: layout style paint and backface-visibility: hidden');
  assert.ok(/\.mushaf-carousel-track\s*\{[^}]*will-change:\s*transform;[^}]*backface-visibility:\s*hidden;/s.test(cssSrc),
    '.mushaf-carousel-track must stay on a stable GPU layer without JS will-change toggling');
  assert.ok(!mushafSrc.includes("track.style.willChange"), 'js/mushaf.js must not toggle track.style.willChange on every swipe');

  // 2. Directional smart prefetch ordering & duplicate FontFace guard
  const addedFaces = [];
  const docFontsSet = new Set();
  const mockFonts = {
    add(f) { addedFaces.push(f.family); docFontsSet.add(f); },
    delete(f) { docFontsSet.delete(f); },
    [Symbol.iterator]() { return docFontsSet[Symbol.iterator](); }
  };
  const noopStub = new Proxy(function () {}, {
    get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'length' ? 0 : k === 'value' ? '' : noopStub,
    set: () => true, apply: () => noopStub, construct: () => noopStub
  });
  const customDoc = new Proxy(noopStub, {
    get: (t, k) => k === 'fonts' ? mockFonts : noopStub
  });
  const { run } = loadApp({}, { document: customDoc });
  const res = run(`(() => {
    const fwd = computeQcfPrefetchWindow(20, 1);
    const bwd = computeQcfPrefetchWindow(20, -1);
    const fakeFace = { family: 'QCF_V2_P20', status: 'loaded' };
    registerQcfFontFace(20, fakeFace);
    registerQcfFontFace(20, fakeFace);
    // Also simulate an evicted JS map entry while FontFace still lives in document.fonts
    loadedQcfFontFaces.delete(20);
    loadedQcfPageFonts.delete(20);
    registerQcfFontFace(20, fakeFace);
    return { fwd, bwd, loaded: isQcfPageFontLoaded(20) };
  })()`);

  assert.deepEqual(res.fwd, [21, 22, 19, 23, 18], 'Forward prefetch must prioritize p+1 and p+2 while keeping p-1 warm');
  assert.deepEqual(res.bwd, [19, 18, 21, 17, 22], 'Backward prefetch must prioritize p-1 and p-2 while keeping p+1 warm');
  assert.equal(res.loaded, true);
  assert.equal(addedFaces.filter(f => f === 'QCF_V2_P20').length, 1, 'document.fonts.add must never register a duplicate FontFace for the same page');
});

test('Release 1.1.3 neighbor QCF V2 upgrade hook & UthmanicHafs visual balance: cache key match, qcf vs hafs15 signature & Surah-start sizing', async () => {
  const root = path.join(__dirname, '..');
  const cssSrc = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');
  const mushafSrc = fs.readFileSync(path.join(root, 'js', 'mushaf.js'), 'utf8');
  const qcfPages = JSON.parse(fs.readFileSync(path.join(root, 'data', 'mushaf-qcf-v2-604.json'), 'utf8')).pages;

  // 1. CSS visual balance for offline UthmanicHafs fallback next to QCF V2
  assert.ok(cssSrc.includes('.mushaf-page-15:not(.mushaf-page-qcf) .mushaf-line.is-ayah-line'), 'Light-mode ink parity rule for .mushaf-page-15 missing');
  assert.ok(mushafSrc.includes('function attachQcfUpgradeHook('), 'Unified neighbor/curr QCF V2 upgrade hook missing');
  assert.ok(mushafSrc.includes('export async function hasCachedQcfPageFont('), 'O(1) cached QCF page check missing');

  // 2. Cache key consistency between Tab 5 downloader / prefetch and neighbor lookup + renderSignature qcf vs hafs15
  const cacheStore = new Map();
  const mockCaches = {
    async has(name) { return name === 'atqin-qcf-v2-fonts-v1'; },
    async open() {
      return {
        async match(url) { return cacheStore.get(String(url)) || undefined; },
        async put(url, res) { cacheStore.set(String(url), res); }
      };
    }
  };
  const { run, runAsync } = loadApp({}, { caches: mockCaches });

  const sigRes = run(`(() => {
    qcfV2Pages = { '322': ${JSON.stringify(qcfPages['322'])} };
    readerTajweedMode = false;
    loadedQcfPageFonts.delete(322);
    const sigFallback = computeSlotRenderSignature(322);
    loadedQcfPageFonts.add(322);
    const sigQcf = computeSlotRenderSignature(322);
    const url322 = getQcfV2FontUrl(322, 'woff2');
    return { sigFallback, sigQcf, url322 };
  })()`);

  assert.ok(sigRes.sigFallback.includes('r=hafs15'), 'Fallback signature must include r=hafs15');
  assert.ok(sigRes.sigQcf.includes('r=qcf'), 'QCF signature must include r=qcf');
  assert.notEqual(sigRes.sigFallback, sigRes.sigQcf, 'renderSignature must distinguish hafs15 from qcf so promotion never blocks upgrade');

  const uncachedBefore = await runAsync(`hasCachedQcfPageFont(322)`);
  assert.equal(uncachedBefore, false, 'Uncached p322 must report false');

  // Seed with exact Tab 5 / prefetch URL
  cacheStore.set(sigRes.url322, {
    ok: true,
    status: 200,
    type: 'cors',
    headers: { get: () => 'font/woff2' }
  });
  const cachedAfter = await runAsync(`hasCachedQcfPageFont(322)`);
  assert.equal(cachedAfter, true, 'Cached p322 under getQcfV2FontUrl key must match hasCachedQcfPageFont(322)');
});
