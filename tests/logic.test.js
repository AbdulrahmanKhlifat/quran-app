// Run: node --test tests/   (no dependencies; the page itself is replaced by a do-nothing stub)
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function loadApp(saved = {}) {
  const stub = new Proxy(function () {}, {
    get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'length' ? 0 : k === 'value' ? '' : stub,
    set: () => true, apply: () => stub, construct: () => stub
  });
  const store = { ...saved };
  const localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
  const ctx = vm.createContext({
    document: stub, navigator: {}, history: { state: null }, localStorage, Audio: stub, MutationObserver: stub,
    requestAnimationFrame() {}, setTimeout() {}, clearTimeout() {}, console
  });
  ctx.window = ctx;
  ctx.addEventListener = () => {};
  const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  vm.runInContext(read('data.js') + read('app.js'), ctx);
  return { run: code => JSON.parse(vm.runInContext(`JSON.stringify(${code})`, ctx) ?? 'null'), store };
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
