(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.MutashabihatCore = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const COMBINING_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/;
  const STRIP_NON_ORTHO_DIACRITICS_RE = /[\u0610-\u061A\u064B-\u065F\u06D6-\u06E5\u06E7-\u06ED\u0640]/g;
  const STANDALONE_MARK_RE = /^[\u06D6-\u06ED\u06DE\u06E9\u06DD\u0640\s]+$/;
  const EDGE_MARK_LEAD_RE = /^([\u06DE\u06E9\u06D6-\u06ED]+\s+)/;
  const EDGE_MARK_TRAIL_RE = /(\s+[\u06DE\u06E9\u06D6-\u06ED]+)$/;

  const TYPE_CODE_TO_NAME = { d: 'diff', o: 'opening', e: 'exact' };
  const TYPE_NAME_TO_CODE = { diff: 'd', opening: 'o', exact: 'e' };

  let BASMALA_NORM = '';

  function stripLeadingBasmala(text, surah, ayah) {
    const raw = String(text || '').trim();
    if (Number(surah) === 1 || Number(surah) === 9 || Number(ayah) !== 1) return raw;
    const words = raw.split(/\s+/);
    if (words.length <= 4) return raw;
    if (!BASMALA_NORM) {
      BASMALA_NORM = ['بِسْمِ', 'ٱللَّهِ', 'ٱلرَّحْمَٰنِ', 'ٱلرَّحِيمِ'].map(normalizeWord).join(' ');
    }
    const first4Norm = words.slice(0, 4).map(normalizeWord).join(' ');
    if (first4Norm === BASMALA_NORM) {
      return words.slice(4).join(' ').trim();
    }
    return raw;
  }

  // Pure Uthmani rasm/orthographic equivalence rules for diff comparison:
  // Identical spoken words in Hafs that differ ONLY in Quranic spelling (rasm) must NOT be flagged as hifz differences.
  // Singular Uthmani Taa Maftuha (ت) nouns written with ة elsewhere (never matches plurals like جنات/كلمات or verbs).
  const UTHMANI_TAA_MAFTUHA_RE = /^([وفبلك]{0,2}(?:ال)?)?(نعم|رحم|سن|شجر|امرأ|كلم|لعن|جن|فطر|بقي|قر|ابن|معصي)ت$/;

  function normalizeGraphemeForDiff(word) {
    return String(word || '')
      .replace(STRIP_NON_ORTHO_DIACRITICS_RE, '')
      .replace(/[\u06DE\u06E9\u06DD]/g, '')
      // Preserve Hamza distinction (أ vs إ vs آ vs bare ا), while unifying Alif Wasla (ٱ -> ا)
      .replace(/ٱ/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      .replace(/(^|[^ايوهأإآ])\u0670/g, '$1ا')
      .replace(/\u0670/g, '')
      .replace(/\u06E6(?=[\u0621-\u064A])/g, 'ي')
      .replace(/\u06E6/g, '')
      .replace(/[^\u0621-\u064A]/g, '')
      .trim();
  }

  function normalizeWordForDiff(word) {
    let s = normalizeGraphemeForDiff(word);
    // 1. Taa Maftuha vs Taa Marbuta (نعمة/نعمت, رحمة/رحمت, سنة/سنت, etc. — ة is already mapped to ه)
    s = s.replace(UTHMANI_TAA_MAFTUHA_RE, '$1$2ه');
    // 2. الملأ / الملؤا (ؤ -> و turns الملؤا into الملوا)
    s = s.replace(/^([وفبلك]?ال)?مل(?:أ|وا)$/, '$1ملأ');
    // 3. سعوا / سعو and وعتوا / وعتو (silent trailing alif al-fariqa omitted in Uthmani rasm)
    s = s.replace(/^([وف]?)سعوا?$/, '$1سعو');
    s = s.replace(/^([وف])عتوا?$/, '$1عتو');
    // 4. يستأخرون (7:34) / يستـٔخرون (10:49, 16:61 — tatweel+hamza stripped to يستخرون)
    s = s.replace(/^([وف]?)يستخرون$/, '$1يستأخرون');
    // 5. Silent-alif rasm variants (ثمودا۟/ثمود, قواريرا۟/قوارير, يعفوا۟/يعفو)
    s = s.replace(/^([وف]?)ثمودا$/, '$1ثمود');
    s = s.replace(/^([وف]?)قواريرا$/, '$1قوارير');
    s = s.replace(/^([وف]?)يعفوا$/, '$1يعفو');
    return s;
  }

  function normalizeWord(word) {
    return String(word || '')
      .replace(STRIP_NON_ORTHO_DIACRITICS_RE, '')
      .replace(/[\u06DE\u06E9\u06DD]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      // Uthmani orthography unification: dagger alif (ٰ) after consonants -> ا (matches بظلٰم == بظلام),
      // while ignoring ٰ over ي/ا/و (علىٰ, صلوٰة); word-internal small yeh (ۦ) -> ي (إبرٰهۦم == إبراهيم)
      .replace(/(^|[^ايوه])\u0670/g, '$1ا')
      .replace(/\u0670/g, '')
      .replace(/\u06E6(?=[\u0621-\u064A])/g, 'ي')
      .replace(/\u06E6/g, '')
      .replace(/[^\u0621-\u064A]/g, '')
      .trim();
  }

  /**
   * Dual word representation: exact Uthmani `rawWords` paired 1-to-1 with normalized `normWords`.
   * Standalone Quranic waqf/Hizb marks (ۖ ۗ ۚ ۛ ۜ ۞ ۩) are preserved on adjacent `rawWords`
   * without inflating token counts or shifting word indices.
   */
  function tokenizeAyah(rawText, surah, ayah) {
    const cleaned = stripLeadingBasmala(rawText, surah, ayah);
    if (!cleaned) return { rawWords: [], normWords: [] };

    const pieces = cleaned.split(/\s+/).filter(Boolean);
    const rawWords = [];
    const normWords = [];
    let pendingPrefix = '';

    for (let i = 0; i < pieces.length; i++) {
      const piece = pieces[i];
      const norm = normalizeWord(piece);
      if (!norm || STANDALONE_MARK_RE.test(piece)) {
        if (rawWords.length > 0 && !/[\u06DE]/.test(piece)) {
          rawWords[rawWords.length - 1] += ' ' + piece;
        } else {
          pendingPrefix = pendingPrefix ? `${pendingPrefix} ${piece}` : piece;
        }
        continue;
      }
      rawWords.push(pendingPrefix ? `${pendingPrefix} ${piece}` : piece);
      normWords.push(norm);
      pendingPrefix = '';
    }

    if (pendingPrefix && rawWords.length > 0) {
      rawWords[rawWords.length - 1] += ' ' + pendingPrefix;
    }

    return { rawWords, normWords };
  }

  /**
   * Segments an Arabic Uthmani word into grapheme clusters (base character + all trailing
   * combining Harakat/Shadda/Dagger-Alif/Quranic marks) so highlighting a single differing
   * letter never detaches or breaks its diacritics.
   */
  function splitArabicGraphemes(word) {
    const str = String(word || '');
    const clusters = [];
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (COMBINING_RE.test(ch)) {
        if (clusters.length > 0) {
          clusters[clusters.length - 1] += ch;
        } else {
          clusters.push(ch);
        }
      } else {
        clusters.push(ch);
      }
    }
    return clusters;
  }

  function levenshtein(a, b) {
    const m = a.length;
    const n = b.length;
    if (m === 0) return n;
    if (n === 0) return m;
    if (a === b) return 0;

    let prev = new Uint16Array(n + 1);
    let curr = new Uint16Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;

    for (let i = 1; i <= m; i++) {
      curr[0] = i;
      const ca = a.charCodeAt(i - 1);
      for (let j = 1; j <= n; j++) {
        const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
        const del = prev[j] + 1;
        const ins = curr[j - 1] + 1;
        const sub = prev[j - 1] + cost;
        curr[j] = del < ins ? (del < sub ? del : sub) : (ins < sub ? ins : sub);
      }
      const tmp = prev;
      prev = curr;
      curr = tmp;
    }
    return prev[n];
  }

  function computeWordSimilarity(normA, normB) {
    if (!normA && !normB) return 1;
    if (!normA || !normB) return 0;
    if (normA === normB) return 1;
    const maxLen = Math.max(normA.length, normB.length);
    if (maxLen === 0) return 1;
    return 1 - levenshtein(normA, normB) / maxLen;
  }

  function mergeLetterSpans(spans) {
    const out = [];
    for (let i = 0; i < spans.length; i++) {
      const s = spans[i];
      if (!s.text) continue;
      if (out.length > 0 && out[out.length - 1].diff === s.diff) {
        out[out.length - 1].text += s.text;
      } else {
        out.push({ text: s.text, diff: Boolean(s.diff) });
      }
    }
    return out;
  }

  function stripEdgeMarks(rawWord) {
    let lead = '';
    let trail = '';
    let core = String(rawWord || '');
    const lm = core.match(EDGE_MARK_LEAD_RE);
    if (lm) {
      lead = lm[1];
      core = core.slice(lead.length);
    }
    const tm = core.match(EDGE_MARK_TRAIL_RE);
    if (tm) {
      trail = tm[1];
      core = core.slice(0, core.length - trail.length);
    }
    return { lead, core, trail };
  }

  /**
   * Grapheme-safe letter-level diff between two aligned Uthmani words.
   * Aligns normalized base letters while preserving all Harakat/Shadda on their base glyphs.
   */
  function computeLetterDiff(rawWordA, rawWordB) {
    const pA = stripEdgeMarks(rawWordA);
    const pB = stripEdgeMarks(rawWordB);

    const gA = splitArabicGraphemes(pA.core);
    const gB = splitArabicGraphemes(pB.core);
    const nA = gA.map(c => normalizeGraphemeForDiff(c));
    const nB = gB.map(c => normalizeGraphemeForDiff(c));

    const m = gA.length;
    const n = gB.length;
    const cols = n + 1;
    const dp = new Int16Array((m + 1) * cols);
    const bt = new Uint8Array((m + 1) * cols); // 1=diag, 2=up(del A), 3=left(ins B)

    for (let i = 1; i <= m; i++) {
      dp[i * cols] = -2 * i;
      bt[i * cols] = 2;
    }
    for (let j = 1; j <= n; j++) {
      dp[j] = -2 * j;
      bt[j] = 3;
    }

    for (let i = 1; i <= m; i++) {
      const aNorm = nA[i - 1];
      for (let j = 1; j <= n; j++) {
        const bNorm = nB[j - 1];
        const eq = (aNorm === bNorm) && (aNorm !== '' || gA[i - 1] === gB[j - 1]);
        const diag = dp[(i - 1) * cols + (j - 1)] + (eq ? 3 : -1);
        const up = dp[(i - 1) * cols + j] - 2;
        const left = dp[i * cols + (j - 1)] - 2;
        let best = diag;
        let dir = 1;
        if (up > best) { best = up; dir = 2; }
        if (left > best) { best = left; dir = 3; }
        dp[i * cols + j] = best;
        bt[i * cols + j] = dir;
      }
    }

    const spansA = [];
    const spansB = [];
    let i = m;
    let j = n;
    while (i > 0 || j > 0) {
      const dir = bt[i * cols + j];
      if (dir === 1 && i > 0 && j > 0) {
        const same = nA[i - 1] === nB[j - 1];
        spansA.push({ text: gA[i - 1], diff: !same });
        spansB.push({ text: gB[j - 1], diff: !same });
        i--;
        j--;
      } else if (dir === 2 && i > 0) {
        // Tatweel-only clusters (no base Arabic letter) shouldn't flash as letter diffs
        spansA.push({ text: gA[i - 1], diff: nA[i - 1] !== '' });
        i--;
      } else if (j > 0) {
        spansB.push({ text: gB[j - 1], diff: nB[j - 1] !== '' });
        j--;
      } else {
        break;
      }
    }

    spansA.reverse();
    spansB.reverse();

    if (pA.lead) spansA.unshift({ text: pA.lead, diff: false });
    if (pA.trail) spansA.push({ text: pA.trail, diff: false });
    if (pB.lead) spansB.unshift({ text: pB.lead, diff: false });
    if (pB.trail) spansB.push({ text: pB.trail, diff: false });

    return {
      a: mergeLetterSpans(spansA),
      b: mergeLetterSpans(spansB)
    };
  }

  /**
   * Weighted Needleman-Wunsch alignment over ayah words.
   * Aligns words with Levenshtein similarity >= 0.60 as `sub` (with grapheme-safe letterDiff),
   * tags extra/missing words as `ins`/`del`, and pairs isolated 1-to-1 lexical swaps into `sub`.
   */
  function computeAyahDiff(inputA, inputB, opts = {}) {
    const rawA = Array.isArray(inputA) ? inputA : tokenizeAyah(inputA, opts.surahA, opts.ayahA).rawWords;
    const rawB = Array.isArray(inputB) ? inputB : tokenizeAyah(inputB, opts.surahB, opts.ayahB).rawWords;
    const normA = rawA.map(normalizeWordForDiff);
    const normB = rawB.map(normalizeWordForDiff);
    const simThreshold = typeof opts.simThreshold === 'number' ? opts.simThreshold : 0.60;

    const m = normA.length;
    const n = normB.length;
    const cols = n + 1;
    const dp = new Float32Array((m + 1) * cols);
    const bt = new Uint8Array((m + 1) * cols); // 1=diag, 2=up(del A), 3=left(ins B)
    const GAP = -1.75;

    for (let i = 1; i <= m; i++) {
      dp[i * cols] = GAP * i;
      bt[i * cols] = 2;
    }
    for (let j = 1; j <= n; j++) {
      dp[j] = GAP * j;
      bt[j] = 3;
    }

    const simMatrix = new Float32Array(m * n);
    for (let i = 0; i < m; i++) {
      for (let j = 0; j < n; j++) {
        simMatrix[i * n + j] = computeWordSimilarity(normA[i], normB[j]);
      }
    }

    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const sim = simMatrix[(i - 1) * n + (j - 1)];
        let matchScore;
        if (normA[i - 1] === normB[j - 1]) {
          matchScore = 3.0;
        } else if (sim >= simThreshold) {
          matchScore = 0.8 + 1.8 * sim;
        } else {
          matchScore = -2.6;
        }
        const diag = dp[(i - 1) * cols + (j - 1)] + matchScore;
        const up = dp[(i - 1) * cols + j] + GAP;
        const left = dp[i * cols + (j - 1)] + GAP;
        let best = diag;
        let dir = 1;
        if (up > best) { best = up; dir = 2; }
        if (left > best) { best = left; dir = 3; }
        dp[i * cols + j] = best;
        bt[i * cols + j] = dir;
      }
    }

    const rawOps = [];
    let i = m;
    let j = n;
    while (i > 0 || j > 0) {
      const dir = bt[i * cols + j];
      if (dir === 1 && i > 0 && j > 0) {
        const ia = i - 1;
        const jb = j - 1;
        if (normA[ia] === normB[jb]) {
          rawOps.push({ op: 'eq', rawA: rawA[ia], rawB: rawB[jb], normA: normA[ia], normB: normB[jb], idxA: ia, idxB: jb });
        } else {
          const sim = simMatrix[ia * n + jb];
          rawOps.push({
            op: 'sub',
            mode: sim >= simThreshold ? 'letter' : 'word',
            similarity: Math.round(sim * 100) / 100,
            rawA: rawA[ia],
            rawB: rawB[jb],
            normA: normA[ia],
            normB: normB[jb],
            idxA: ia,
            idxB: jb,
            letterDiff: sim >= simThreshold ? computeLetterDiff(rawA[ia], rawB[jb]) : null
          });
        }
        i--;
        j--;
      } else if (dir === 2 && i > 0) {
        rawOps.push({ op: 'del', rawA: rawA[i - 1], rawB: null, normA: normA[i - 1], normB: null, idxA: i - 1, idxB: -1 });
        i--;
      } else if (j > 0) {
        rawOps.push({ op: 'ins', rawA: null, rawB: rawB[j - 1], normA: null, normB: normB[j - 1], idxA: -1, idxB: j - 1 });
        j--;
      } else {
        break;
      }
    }
    rawOps.reverse();

    // Merge isolated 1-to-1 del+ins (or ins+del) localized swaps into a single lexical `sub`
    const ops = [];
    for (let k = 0; k < rawOps.length; k++) {
      const cur = rawOps[k];
      const nxt = rawOps[k + 1];
      const prev = ops[ops.length - 1];
      const after = rawOps[k + 2];
      const flankedByAnchor = (!prev || prev.op === 'eq' || prev.op === 'sub') &&
        (!after || after.op === 'eq' || after.op === 'sub');
      if (nxt && flankedByAnchor && ((cur.op === 'del' && nxt.op === 'ins') || (cur.op === 'ins' && nxt.op === 'del'))) {
        const dOp = cur.op === 'del' ? cur : nxt;
        const iOp = cur.op === 'ins' ? cur : nxt;
        const sim = computeWordSimilarity(dOp.normA, iOp.normB);
        ops.push({
          op: 'sub',
          mode: sim >= simThreshold ? 'letter' : 'word',
          similarity: Math.round(sim * 100) / 100,
          rawA: dOp.rawA,
          rawB: iOp.rawB,
          normA: dOp.normA,
          normB: iOp.normB,
          idxA: dOp.idxA,
          idxB: iOp.idxB,
          letterDiff: sim >= simThreshold ? computeLetterDiff(dOp.rawA, iOp.rawB) : null
        });
        k++;
        continue;
      }
      ops.push(cur);
    }

    let eqCount = 0;
    let subCount = 0;
    let delCount = 0;
    let insCount = 0;
    for (let k = 0; k < ops.length; k++) {
      const op = ops[k].op;
      if (op === 'eq') eqCount++;
      else if (op === 'sub') subCount++;
      else if (op === 'del') delCount++;
      else if (op === 'ins') insCount++;
    }

    return {
      ops,
      stats: { eqCount, subCount, delCount, insCount, lenA: m, lenB: n }
    };
  }

  function decodeRadarLinks(rawList) {
    if (!Array.isArray(rawList)) return [];
    return rawList.map(item => {
      if (Array.isArray(item)) {
        return {
          targetKey: String(item[0]),
          type: TYPE_CODE_TO_NAME[item[1]] || 'diff',
          score: Number(item[2]) || 0,
          spanA: [Number(item[3]) || 0, Number(item[4]) || 0],
          spanB: [Number(item[5]) || 0, Number(item[6]) || 0]
        };
      }
      return item;
    });
  }

  function encodeRadarLink(link) {
    const code = TYPE_NAME_TO_CODE[link.type] || 'd';
    return [
      link.targetKey,
      code,
      Math.round(Number(link.score) || 0),
      link.spanA[0],
      link.spanA[1],
      link.spanB[0],
      link.spanB[1]
    ];
  }

  /**
   * Imla'i-friendly Quranic search normalizer over Uthmani text.
   * Handles Tashkeel, Hamza/Alif forms, classic Waw-Alif spellings (الصلوٰة/الصلاة, الزكوٰة/الزكاة,
   * الحيوٰة/الحياة, الغدوٰة/الغداة, مشكوٰة/مشكاة, الربوٰا/الربا), dagger alif, and يا أيها.
   */
  function normalizeSearchText(str, keepDaggerAsAlif = true) {
    let s = String(str || '')
      .replace(STRIP_NON_ORTHO_DIACRITICS_RE, '')
      .replace(/[\u06DE\u06E9\u06DD]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/ئ(?=ي)/g, '')
      .replace(/ئ/g, 'ي')
      .replace(/ؤ/g, 'و')
      // Classic Uthmani Waw-Alif orthography -> Imla'i Alif (الصلوٰه -> الصلاه, الربوٰا -> الربا)
      .replace(/و\u0670(?=ه)/g, 'ا')
      .replace(/ربو\u0670ا/g, 'ربا')
      .replace(/(^|\s)(ال)?ربوا(?=\s|$)/g, '$1$2ربا');

    if (keepDaggerAsAlif) {
      s = s.replace(/(^|[^ايه\s])\u0670/g, '$1ا');
    }
    s = s
      .replace(/\u0670/g, '')
      .replace(/\u06E6(?=[\u0621-\u064A])/g, 'ي')
      .replace(/\u06E6/g, '')
      .replace(/ء/g, '')
      // Vocative يا أيها (Uthmani single word يَٰٓأَيُّهَا -> يا ايها) & السموات/السماوات parity
      .replace(/(^|\s)ياايها(?=\s|$)/g, '$1يا ايها')
      .replace(/(^|\s)يايها(?=\s|$)/g, '$1يا ايها')
      .replace(/سموات/g, 'سماوات')
      .replace(/[^\u0621-\u064A0-9:\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return s;
  }

  return {
    TYPE_CODE_TO_NAME,
    TYPE_NAME_TO_CODE,
    stripLeadingBasmala,
    normalizeWord,
    normalizeWordForDiff,
    normalizeSearchText,
    tokenizeAyah,
    splitArabicGraphemes,
    levenshtein,
    computeWordSimilarity,
    computeLetterDiff,
    computeAyahDiff,
    decodeRadarLinks,
    encodeRadarLink
  };
});
