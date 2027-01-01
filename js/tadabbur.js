// ========================
// TADABBUR & ACTION («التدبر والعمل») ENGINE
// 100% offline, deterministic, zero AI, zero hardcoded Quranic text.
// Imports only ./state.js (strictly acyclic ES module DAG).
// ========================

import {
  state,
  todayStr,
  daysSince,
  saveState,
  getSurahName,
  isPageMemorizedIn,
  stripLeadingBasmala,
  adaptUthmanicHafsGlyphsHtml,
  escapeHtml,
  escapeAttr,
  defaultTadabburState,
  sanitizeTadabburState
} from './state.js';

let tadabburDeps = {
  getBundledMushafPages: () => null,
  loadBundledMushaf: async () => null,
  resolveAyahPage: (_ayahKey, fallbackPage) => fallbackPage,
  openPageReader: async () => {},
  showToast: () => {},
  haptic: () => {},
  syncLayerInertState: () => {},
  closeAyahEditor: () => {},
  switchTab: () => {},
  setWirdSubTab: () => {}
};

export function initTadabburModule(deps = {}) {
  tadabburDeps = { ...tadabburDeps, ...deps };
}

export const TADABBUR_CONTEXTS = ['في بيتي', 'مع الناس', 'في عملي', 'في خلوتي'];

// 8 Curated Mood States — every verse resolved dynamically by { surah, ayah } from bundled Mushaf JSON
export const TADABBUR_MOODS = [
  {
    id: 'anxiety',
    label: 'قلق وخوف',
    verses: [
      { surah: 13, ayah: 28, reflection: 'طمأنينة القلب لا تأتي من السيطرة على الغيب، بل من السكون إلى ذكر الله.' },
      { surah: 65, ayah: 3, reflection: 'من توكّل على الله بصدقٍ كفاه ما أهمّه، وبلّغه أمره في وقته المقدّر.' },
      { surah: 9, ayah: 40, reflection: 'معيّة الله الخاصّة تبدّد وحشة الخوف مهما ضاقت الأسباب من حولك.' },
      { surah: 94, ayah: 5, reflection: 'اليسر ليس بعد العسر فحسب، بل يولد معه ويرافقه بلطفٍ خفي.' },
      { surah: 2, ayah: 186, reflection: 'لستَ وحدك في قلقك؛ ربك قريب يسمع نداء قلبك قبل أن ينطق به لسانك.' },
      { surah: 3, ayah: 173, reflection: 'تفويض الأمر للوكيل سبحانه يطفئ نار القلق ويملأ الصدر ثباتاً.' }
    ]
  },
  {
    id: 'grief',
    label: 'حزن وفقد',
    verses: [
      { surah: 2, ayah: 156, reflection: 'الاسترجاع الصادق يردّ القلب إلى مالكه ويبدّل الانكسار سكينةً ورضا.' },
      { surah: 12, ayah: 86, reflection: 'الشكوى إلى الله لا تنافي الصبر، بل هي باب الفرج وأصدق درجات العبودية.' },
      { surah: 93, ayah: 3, reflection: 'مهما طال الصمت أو اشتدّ الألم، ما ودّعك ربك وما قلاك.' },
      { surah: 2, ayah: 286, reflection: 'لا يحمّلك الله من البلاء فوق طاقتك؛ كل ثقلٍ يمرّ بك قد جُعل فيك ما يحتمله.' },
      { surah: 15, ayah: 97, reflection: 'ربك يعلم ضيق صدرك بما لا تستطيع وصفه، ويكفيك علمُه برحمته.' },
      { surah: 39, ayah: 10, reflection: 'أجر الصابرين عند الله بلا حدّ ولا عدّ؛ فاحتسب وجعك عند أكرم الأكرمين.' }
    ]
  },
  {
    id: 'remorse',
    label: 'ذنب وندم',
    verses: [
      { surah: 39, ayah: 53, reflection: 'أعظم بابٍ للرجاء: لا ذنبَ يعظم على مغفرة الله ما دمتَ مُقبِلاً عليه.' },
      { surah: 25, ayah: 70, reflection: 'التوبة الصادقة لا تمحو السيئات فقط، بل تبدّلها بفضل الله حسناتٍ مشرقة.' },
      { surah: 4, ayah: 110, reflection: 'بادر بالاستغفار فور الزلّة؛ فالغفور الرحيم يفتح بابه لكل من عاد إليه.' },
      { surah: 3, ayah: 135, reflection: 'شيمة المتقين ليست العصمة، بل سرعة الذكر والاستغفار وترك الإصرار.' },
      { surah: 11, ayah: 114, reflection: 'أتبع السيئة بحسنةٍ وصلاةٍ خاشعة؛ فإن الحسنات يذهبن السيئات.' },
      { surah: 2, ayah: 222, reflection: 'توبتك المتكررة كلما ضعفتَ محبوبةٌ عند الله ما دامت صادقةً بلا يأس.' }
    ]
  },
  {
    id: 'anger',
    label: 'غضب وأذى',
    verses: [
      { surah: 3, ayah: 134, reflection: 'كظم الغيظ والعفو عند القدرة قوّةٌ عالية يرفعك الله بها إلى مقام الإحسان.' },
      { surah: 41, ayah: 34, reflection: 'دفع الإساءة بالتي هي أحسن يُطفئ العداوة ويصون قلبك من التكدّر.' },
      { surah: 42, ayah: 40, reflection: 'العفو مع الإصلاح أجره مضمون على الله، وهو أهنأ للنفس من الانتصار لها.' },
      { surah: 7, ayah: 199, reflection: 'خذ العفو وتغافل عن الزلّات وأعرض عن المراء؛ ففي ذلك راحة قلبك.' },
      { surah: 24, ayah: 22, reflection: 'كما تحب أن يغفر الله لك زلّاتك، تكرّم بالعفو والصفح عن عباده.' },
      { surah: 73, ayah: 10, reflection: 'الهجر الجميل صبرٌ بلا أذى ولا قطيعةٍ فاجرة، يحفظ كرامة القلب وصفاءه.' }
    ]
  },
  {
    id: 'confusion',
    label: 'تشتّت وحيرة',
    verses: [
      { surah: 29, ayah: 69, reflection: 'الصدق في المجاهدة يفتح لك سُبل الهداية ولو كانت الطريق أمامك غائمة.' },
      { surah: 18, ayah: 10, reflection: 'الْتَجِئ إلى دعاء الفتية: رحمةٌ من عند الله ورشدٌ يرتّب شتات أمرك.' },
      { surah: 2, ayah: 216, reflection: 'قد تختبئ الخيرة فيما تكره؛ سلّم قياد اختيارك لمن يعلم وأنت لا تعلم.' },
      { surah: 26, ayah: 62, reflection: 'عند انسداد المسالك يبقى يقين «إن معي ربي سيهدين» بوصلةً لا تخيب.' },
      { surah: 65, ayah: 2, reflection: 'تقوى الله في مواضع الحيرة تجعل لك مخرجاً لم يكن في حسبانك.' },
      { surah: 28, ayah: 22, reflection: 'توجّه بقلبك إلى الله واسأله سواء السبيل، فسيهديك بأيسر مما تظن.' }
    ]
  },
  {
    id: 'burnout',
    label: 'فتور وكسل',
    verses: [
      { surah: 94, ayah: 7, reflection: 'جدّد نشاط قلبك بالتنقّل بين الطاعات، واجعل فراغك موصولاً بالرغبة إلى الله.' },
      { surah: 17, ayah: 19, reflection: 'كل سعيٍ صادقٍ للآخرة — وإن بدا قليلاً — مشكورٌ عند الله لا يضيع.' },
      { surah: 3, ayah: 139, reflection: 'انهض من فتورك ولا تستسلم للحزن؛ الإيمان يرفع صاحبه ويعيد له همّته.' },
      { surah: 53, ayah: 39, reflection: 'لا تنتظر الكمال لتبدأ؛ يكفيك أن تسعى اليوم خطوةً صادقة وستراها عند الله.' },
      { surah: 73, ayah: 20, reflection: 'دينك دين يُسر؛ فاقرأ ما تيسّر بقلبٍ حاضر واستدم القليل ولا تنقطع.' },
      { surah: 18, ayah: 30, reflection: 'العمل الصالح — وإن صغر في عينك — محفوظٌ عند من لا يضيع أجر المحسنين.' }
    ]
  },
  {
    id: 'trial',
    label: 'تعب وبلاء',
    verses: [
      { surah: 21, ayah: 83, reflection: 'تأدّب بدعاء أيوب عليه السلام: اعرض ضعفك على أرحم الراحمين واطمئنّ.' },
      { surah: 2, ayah: 153, reflection: 'الصبر والصلاة هما العون الحقيقي حين تثقل الأيام وتشتدّ المحن.' },
      { surah: 94, ayah: 6, reflection: 'تكرار البشارة باليسر تأكيدٌ إلهي أن الشدة عابرة والفرج أقرب مما تظن.' },
      { surah: 21, ayah: 87, reflection: 'التسبيح والاعتراف بالتقصير في ظلمات الكرب مفتاحٌ للنجاة وتفريج الغم.' },
      { surah: 2, ayah: 45, reflection: 'الصلاة الخاشعة تُخفّف أثقال الطريق وتسكب في الروح قدرةً على المواصلة.' },
      { surah: 2, ayah: 286, reflection: 'كل ابتلاءٍ ينزل بك محفوفٌ بلطف الله ورحمته وبما يوافق وسعك.' }
    ]
  },
  {
    id: 'gratitude',
    label: 'شكر ورضا',
    verses: [
      { surah: 14, ayah: 7, reflection: 'الشكر قيدٌ للنعم الموجودة ومفتاحٌ للزيادة والبركة في كل ما أُوتيت.' },
      { surah: 93, ayah: 11, reflection: 'تحدّث بنعم الله اعترافاً بفضله لا تفاخراً، فيزداد قلبك امتناناً وسكينة.' },
      { surah: 2, ayah: 152, reflection: 'اذكر الله في الرخاء واشكره يذكرك سبحانه في الملأ الأعلى.' },
      { surah: 16, ayah: 53, reflection: 'كل نعمةٍ تنعم بها — ظاهرةً أو خفية — محض فضلٍ من الله وحده.' },
      { surah: 27, ayah: 19, reflection: 'اسأل الله أن يوزعك شكر نعمته وأن يوفّقك لعملٍ صالحٍ يرضاه.' },
      { surah: 31, ayah: 12, reflection: 'نفع الشكر يعود إلى قلبك بركةً ورضا وطمأنينة، والله غنيّ حميد.' }
    ]
  }
];

export const CALL_CATEGORY_META = {
  command: { label: 'أوامر', badgeLabel: 'أمر', cls: 'is-command' },
  prohibition: { label: 'نواهٍ', badgeLabel: 'نهي', cls: 'is-prohibition' },
  heart: { label: 'توجيهات للقلب', badgeLabel: 'توجيه للقلب', cls: 'is-heart' }
};

// Complete deterministic classification for all 89 «يا أيها الذين آمنوا» calls in the Mushaf (0 uncategorized)
export const DIVINE_CALL_CATEGORIES = {
  // Prohibitions (34)
  '2:104': 'prohibition', '2:264': 'prohibition', '3:100': 'prohibition', '3:118': 'prohibition',
  '3:130': 'prohibition', '3:149': 'prohibition', '3:156': 'prohibition', '4:19': 'prohibition',
  '4:29': 'prohibition', '4:43': 'prohibition', '4:144': 'prohibition', '5:2': 'prohibition',
  '5:51': 'prohibition', '5:57': 'prohibition', '5:87': 'prohibition', '5:90': 'prohibition',
  '5:95': 'prohibition', '5:101': 'prohibition', '8:15': 'prohibition', '8:27': 'prohibition',
  '9:23': 'prohibition', '9:28': 'prohibition', '24:21': 'prohibition', '24:27': 'prohibition',
  '33:53': 'prohibition', '33:69': 'prohibition', '49:1': 'prohibition', '49:2': 'prohibition',
  '49:11': 'prohibition', '49:12': 'prohibition', '58:9': 'prohibition', '60:1': 'prohibition',
  '60:13': 'prohibition', '63:9': 'prohibition',
  // Heart & Spiritual Guidance (26)
  '2:153': 'heart', '2:208': 'heart', '3:102': 'heart', '3:200': 'heart',
  '4:136': 'heart', '5:11': 'heart', '5:35': 'heart', '5:54': 'heart',
  '5:94': 'heart', '5:105': 'heart', '8:24': 'heart', '8:29': 'heart',
  '8:45': 'heart', '9:34': 'heart', '9:38': 'heart', '9:119': 'heart',
  '33:9': 'heart', '33:41': 'heart', '33:70': 'heart', '47:7': 'heart',
  '57:28': 'heart', '59:18': 'heart', '61:2': 'heart', '61:10': 'heart',
  '64:14': 'heart', '66:8': 'heart',
  // Actionable Commands (29)
  '2:172': 'command', '2:178': 'command', '2:183': 'command', '2:254': 'command',
  '2:267': 'command', '2:278': 'command', '2:282': 'command', '4:59': 'command',
  '4:71': 'command', '4:94': 'command', '4:135': 'command', '5:1': 'command',
  '5:6': 'command', '5:8': 'command', '5:106': 'command', '8:20': 'command',
  '9:123': 'command', '22:77': 'command', '24:58': 'command', '33:49': 'command',
  '33:56': 'command', '47:33': 'command', '49:6': 'command', '58:11': 'command',
  '58:12': 'command', '60:10': 'command', '61:14': 'command', '62:9': 'command',
  '66:6': 'command'
};

// --- Pure Bundled Mushaf Index & Algorithmic 89 Divine Calls Scanner ---
let _verseIndexCache = null;
let _verseIndexRef = null;
let _divineCallsCache = null;
let _divineCallsRef = null;

export function normalizeForDivineCallScan(str) {
  return String(str || '')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u08F0-\u08F3]/g, '')
    .replace(/[\u0622\u0623\u0625\u0671]/g, 'ا')
    .replace(/\u0621\u0627/g, 'ا')
    .replace(/\u0649/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getBundledVerseIndex(mushafPages = null) {
  const pages = mushafPages || tadabburDeps.getBundledMushafPages();
  if (!pages) return null;
  if (_verseIndexRef === pages && _verseIndexCache) return _verseIndexCache;
  const map = new Map();
  for (let p = 1; p <= 604; p++) {
    const tuples = pages[String(p)];
    if (!Array.isArray(tuples)) continue;
    for (let i = 0; i < tuples.length; i++) {
      const s = Number(tuples[i][0]);
      const a = Number(tuples[i][1]);
      const rawTxt = String(tuples[i][2] || '');
      map.set(`${s}:${a}`, {
        key: `${s}:${a}`,
        surah: s,
        ayah: a,
        page: p,
        surahName: getSurahName(s),
        text: stripLeadingBasmala(rawTxt, s, a)
      });
    }
  }
  _verseIndexRef = pages;
  _verseIndexCache = map;
  return map;
}

export function lookupBundledVerse(surah, ayah, mushafPages = null) {
  const idx = getBundledVerseIndex(mushafPages);
  if (!idx) return null;
  return idx.get(`${Number(surah)}:${Number(ayah)}`) || null;
}

export function scanDivineCalls(mushafPages = null) {
  const pages = mushafPages || tadabburDeps.getBundledMushafPages();
  if (!pages) return [];
  if (_divineCallsRef === pages && _divineCallsCache) return _divineCallsCache;
  const list = [];
  for (let p = 1; p <= 604; p++) {
    const tuples = pages[String(p)];
    if (!Array.isArray(tuples)) continue;
    for (let i = 0; i < tuples.length; i++) {
      const s = Number(tuples[i][0]);
      const a = Number(tuples[i][1]);
      const rawTxt = String(tuples[i][2] || '');
      const cleanTxt = stripLeadingBasmala(rawTxt, s, a);
      const norm = normalizeForDivineCallScan(cleanTxt);
      if (/(?:يا|ي)ايها الذين امنوا/.test(norm)) {
        const key = `${s}:${a}`;
        const category = DIVINE_CALL_CATEGORIES[key] || 'command';
        list.push({
          key,
          surah: s,
          ayah: a,
          page: p,
          surahName: getSurahName(s),
          text: cleanTxt,
          category
        });
      }
    }
  }
  _divineCallsRef = pages;
  _divineCallsCache = list;
  return list;
}

// --- Pure Mood Selection (Memorization-First Priority) ---
export function getMoodVersesWithPriority(moodId, pagesMap = null, mushafPages = null) {
  const mood = TADABBUR_MOODS.find(m => m.id === moodId) || TADABBUR_MOODS[0];
  const pMap = pagesMap || state.pages || {};
  const memList = [];
  const otherList = [];
  for (let i = 0; i < mood.verses.length; i++) {
    const spec = mood.verses[i];
    const v = lookupBundledVerse(spec.surah, spec.ayah, mushafPages);
    if (!v) continue;
    const isMemorized = isPageMemorizedIn(pMap, v.page);
    const enriched = { ...v, reflection: spec.reflection, isMemorized };
    if (isMemorized) memList.push(enriched);
    else otherList.push(enriched);
  }
  const hasMemorizedInMood = memList.length > 0;
  // Prioritize memorized verses first; when memorized exist, cycle through them first cleanly
  const ordered = hasMemorizedInMood ? [...memList, ...otherList] : otherList;
  return { mood, ordered, memCount: memList.length, hasMemorizedInMood };
}

export function getActiveMoodVerse(moodId, pagesMap = null, mushafPages = null, cursorMap = null) {
  const info = getMoodVersesWithPriority(moodId, pagesMap, mushafPages);
  if (!info.ordered.length) return { ...info, verse: null, index: 0, poolLength: 0 };
  const cMap = cursorMap || ensureTadabburState().moodCursor || {};
  const pool = info.hasMemorizedInMood ? info.ordered.slice(0, info.memCount) : info.ordered;
  const rawIdx = Number(cMap[info.mood.id]) || 0;
  const index = ((rawIdx % pool.length) + pool.length) % pool.length;
  return { ...info, verse: pool[index], index, poolLength: pool.length };
}

// --- Pure Spaced-Repetition Personal Reflection Resurfacing ---
export function getSavedPersonalReflections(ayahBookmarks = null) {
  const map = ayahBookmarks || state?.ayahBookmarks || {};
  return Object.values(map)
    .filter(b => b && b.reason === 'reflection' && typeof b.note === 'string' && b.note.trim().length > 0)
    .sort((a, b) => (a.updatedAt || '').localeCompare(b.updatedAt || ''));
}

export function pickDailyPersonalReflection(ayahBookmarks = null, dateStr = todayStr()) {
  const list = getSavedPersonalReflections(ayahBookmarks);
  if (!list.length) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  const utcDay = m ? Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000) : 0;
  // Surface personal reflections periodically (on even days or whenever >=7-day mature reflections exist on spaced cadence)
  const mature = list.filter(b => b.updatedAt && daysSince(b.updatedAt) >= 7);
  const pool = mature.length ? mature : list;
  const picked = pool[((utcDay % pool.length) + pool.length) % pool.length];
  if (!picked) return null;
  const sName = picked.surahName || getSurahName(picked.surah);
  return {
    type: `من وقفاتك التدبّرية — سورة ${sName} · ص ${picked.page}`,
    text: picked.note.trim(),
    source: `آية ${picked.ayah} من سورة ${sName}${picked.updatedAt ? ` (${picked.updatedAt})` : ''}`,
    key: picked.key,
    page: picked.page,
    isPersonalReflection: true
  };
}

// --- State Management Helpers ---
export function ensureTadabburState() {
  if (!state.tadabbur || typeof state.tadabbur !== 'object') {
    state.tadabbur = defaultTadabburState();
  } else {
    state.tadabbur = sanitizeTadabburState(state.tadabbur);
  }
  return state.tadabbur;
}

export function setLivingAyah(surah, ayah, page, opts = {}) {
  const td = ensureTadabburState();
  const s = Number(surah);
  const a = Number(ayah);
  const p = Number(page);
  if (!Number.isInteger(s) || s < 1 || s > 114 || !Number.isInteger(a) || a < 1 || !Number.isInteger(p) || p < 1 || p > 604) {
    return null;
  }
  const same = td.livingAyah && td.livingAyah.surah === s && td.livingAyah.ayah === a;
  td.livingAyah = {
    surah: s,
    ayah: a,
    page: p,
    step: typeof opts.step === 'string' ? opts.step.trim().slice(0, 240) : (same ? td.livingAyah.step : ''),
    context: typeof opts.context === 'string' ? opts.context.trim().slice(0, 40) : (same ? td.livingAyah.context : ''),
    startedDate: todayStr()
  };
  saveState(true, ['review']);
  renderTadabbur();
  return td.livingAyah;
}

export function updateLivingAyahStep(stepText) {
  const td = ensureTadabburState();
  if (!td.livingAyah) return null;
  td.livingAyah.step = String(stepText || '').trim().slice(0, 240);
  saveState(false);
  return td.livingAyah;
}

export function pickLivingAyahContext(ctx) {
  const td = ensureTadabburState();
  if (!td.livingAyah) return null;
  const clean = TADABBUR_CONTEXTS.includes(ctx) ? ctx : '';
  td.livingAyah.context = td.livingAyah.context === clean ? '' : clean;
  saveState(false);
  renderTadabbur();
  tadabburDeps.haptic(6);
  return td.livingAyah;
}

export function completeLivingAyah() {
  const td = ensureTadabburState();
  if (!td.livingAyah) return null;
  const doneEntry = {
    ...td.livingAyah,
    completedDate: todayStr()
  };
  td.completedHistory = [doneEntry, ...(td.completedHistory || [])].slice(0, 300);
  td.livingAyah = null;
  saveState(true, ['review']);
  renderTadabbur();
  tadabburDeps.haptic(14);
  tadabburDeps.showToast('بارك الله في عملك — حُفظت في سجل أثرك ✓');
  return doneEntry;
}

export function keepLivingAyahAnotherDay() {
  const td = ensureTadabburState();
  if (!td.livingAyah) return null;
  td.livingAyah.startedDate = todayStr();
  saveState(false);
  renderTadabbur();
  tadabburDeps.haptic(6);
  tadabburDeps.showToast('بارك الله في حرصك — أبقيناها معك ليوم آخر بهدوء');
  return td.livingAyah;
}

export function clearLivingAyah() {
  const td = ensureTadabburState();
  if (!td.livingAyah) return;
  td.livingAyah = null;
  saveState(true, ['review']);
  renderTadabbur();
}

// --- UI Actions & Renderers ---
export function selectTadabburMood(moodId) {
  const td = ensureTadabburState();
  if (!TADABBUR_MOODS.some(m => m.id === moodId)) return;
  td.lastMoodId = moodId;
  saveState(false);
  renderTadabbur();
  tadabburDeps.haptic(6);
}

export function cycleTadabburMoodVerse() {
  const td = ensureTadabburState();
  const moodId = td.lastMoodId || 'anxiety';
  const cur = Number(td.moodCursor[moodId]) || 0;
  td.moodCursor[moodId] = (cur + 1) % 24;
  saveState(false);
  renderTadabbur();
  tadabburDeps.haptic(6);
}

export function openTadabburVerseInMushaf(page, ayahKey = null) {
  closeCallsRadarSheet();
  closeTadabburHistorySheet();
  closeLivingStepSheet();
  const targetPage = ayahKey
    ? tadabburDeps.resolveAyahPage(ayahKey, Number(page))
    : Number(page);
  tadabburDeps.openPageReader(Number(targetPage) || Number(page), ayahKey || null);
}

export function promoteMoodVerseToLiving() {
  const td = ensureTadabburState();
  const active = getActiveMoodVerse(td.lastMoodId || 'anxiety');
  if (!active.verse) return;
  setLivingAyah(active.verse.surah, active.verse.ayah, active.verse.page);
  openLivingStepSheet();
}

export function promoteAyahToLivingFromMushaf(surah, ayah, page) {
  setLivingAyah(surah, ayah, page);
  tadabburDeps.closeAyahEditor();
  tadabburDeps.switchTab('review');
  tadabburDeps.setWirdSubTab('tadabbur');
  openLivingStepSheet();
}

export function inspireLivingAyahFromMushaf() {
  const pages = tadabburDeps.getBundledMushafPages();
  const calls = scanDivineCalls(pages);
  if (!calls.length) return;
  const memCalls = calls.filter(c => isPageMemorizedIn(state.pages, c.page));
  const pool = memCalls.length ? memCalls : calls;
  const td = ensureTadabburState();
  const curKey = td.livingAyah ? `${td.livingAyah.surah}:${td.livingAyah.ayah}` : '';
  const filtered = pool.length > 1 ? pool.filter(c => c.key !== curKey) : pool;
  const pick = filtered[Math.floor(Math.random() * filtered.length)] || pool[0];
  setLivingAyah(pick.surah, pick.ayah, pick.page);
  openLivingStepSheet();
}

function formatAyahSnippetHtml(text) {
  return adaptUthmanicHafsGlyphsHtml(escapeHtml(text || ''));
}

export async function renderTadabbur() {
  const host = document.getElementById('wirdPanelTadabbur');
  if (!host) return;

  let pages = tadabburDeps.getBundledMushafPages();
  if (!pages) {
    host.innerHTML = `<div class="card empty-state">جاري تجهيز ركن التدبر والعمل...</div>`;
    pages = await tadabburDeps.loadBundledMushaf();
    if (!pages) {
      host.innerHTML = `<div class="card empty-state">تعذر تحميل المصحف المحلي.</div>`;
      return;
    }
  }

  const td = ensureTadabburState();
  const moodInfo = getActiveMoodVerse(td.lastMoodId || 'anxiety', state.pages, pages, td.moodCursor);
  const mv = moodInfo.verse;

  // Card 1: «سكينة لقلبك»
  const moodChipsHtml = TADABBUR_MOODS.map(m => {
    const active = m.id === moodInfo.mood.id;
    return `<button type="button" class="td-mood-chip${active ? ' active' : ''}" role="radio" aria-checked="${active ? 'true' : 'false'}" onclick="selectTadabburMood('${m.id}')">${escapeHtml(m.label)}</button>`;
  }).join('');

  const mvPage = mv ? tadabburDeps.resolveAyahPage(mv.key, mv.page) : null;
  const moodSourcePill = mv
    ? (mv.isMemorized
      ? `<span class="td-origin-pill is-mem"><span class="td-origin-dot" aria-hidden="true"></span>سورة ${escapeHtml(mv.surahName)} · ص ${mvPage} — من محفوظك</span>`
      : `<span class="td-origin-pill">سورة ${escapeHtml(mv.surahName)} · ص ${mvPage} — من المصحف</span>`)
    : '';

  const card1Html = `
    <div class="card td-card">
      <div class="td-card-head">
        <div>
          <div class="td-card-title">سكينة لقلبك</div>
          <p class="td-card-sub">بماذا يشعر قلبك الآن؟ لنتدبر آية من محفوظك</p>
        </div>
      </div>
      <div class="td-mood-strip" role="radiogroup" aria-label="اختر حال قلبك">${moodChipsHtml}</div>
      ${mv ? `
        <div class="td-verse-box">
          <div class="td-verse-meta">${moodSourcePill}</div>
          <div class="td-verse-text">﴿ ${formatAyahSnippetHtml(mv.text)} ﴾</div>
          <p class="td-verse-reflection">«${escapeHtml(mv.reflection)}»</p>
        </div>
        <div class="td-card-actions">
          <button type="button" class="btn btn-primary btn-sm td-act-primary" onclick="promoteMoodVerseToLiving()">✓ أعمل بها اليوم</button>
          <button type="button" class="btn btn-outline btn-sm" onclick="cycleTadabburMoodVerse()">آية أخرى ↻</button>
          <button type="button" class="btn btn-outline btn-sm" onclick="openTadabburVerseInMushaf(${mv.page}, '${escapeAttr(mv.key)}')">افتح في المصحف</button>
        </div>
      ` : ''}
    </div>
  `;

  // Card 2: «آية أعمل بها اليوم» (Strictly 1 active verse)
  const historyCount = (td.completedHistory || []).length + getSavedPersonalReflections().length;
  const historyBtnHtml = `<button type="button" class="td-history-pill" onclick="openTadabburHistorySheet('completed')">سجل أثري (${historyCount})</button>`;

  let card2Body = '';
  if (!td.livingAyah) {
    card2Body = `
      <div class="td-empty-living">
        <p class="td-empty-living-txt">على هدي الصحابة رضي الله عنهم: اختر آيةً واحدةً تعيش بها وتعمل بمقتضاها اليوم دون تراكم.</p>
        <div class="td-card-actions">
          <button type="button" class="btn btn-primary btn-sm" onclick="openCallsRadarSheet()">اختر من رادار النداءات</button>
          <button type="button" class="btn btn-outline btn-sm" onclick="inspireLivingAyahFromMushaf()">استلهم من المصحف</button>
        </div>
      </div>
    `;
  } else {
    const la = td.livingAyah;
    const lv = lookupBundledVerse(la.surah, la.ayah, pages);
    const sName = lv ? lv.surahName : getSurahName(la.surah);
    const laPage = tadabburDeps.resolveAyahPage(`${la.surah}:${la.ayah}`, la.page);
    const showKeepAnotherDay = Boolean(la.startedDate && la.startedDate < todayStr());
    const contextPillsHtml = TADABBUR_CONTEXTS.map(ctx => {
      const sel = la.context === ctx;
      return `<button type="button" class="td-ctx-pill${sel ? ' active' : ''}" onclick="pickLivingAyahContext('${escapeAttr(ctx)}')">${escapeHtml(ctx)}</button>`;
    }).join('');

    card2Body = `
      <div class="td-verse-box">
        <div class="td-verse-meta">
          <button type="button" class="td-origin-pill is-link" onclick="openTadabburVerseInMushaf(${laPage}, '${la.surah}:${la.ayah}')">سورة ${escapeHtml(sName)} · ص ${laPage}</button>
        </div>
        <div class="td-verse-text">﴿ ${formatAyahSnippetHtml(lv ? lv.text : '')} ﴾</div>
      </div>
      <div class="td-step-panel">
        <label for="tdLivingStepInput" class="td-step-label">خطوتي العملية اليوم:</label>
        <input type="text" id="tdLivingStepInput" class="input td-step-input" value="${escapeAttr(la.step || '')}"
          placeholder="اكتب خطوة عملية بسيطة تطبقها اليوم..."
          oninput="updateLivingAyahStep(this.value)" onchange="updateLivingAyahStep(this.value)" />
        <div class="td-ctx-row" role="group" aria-label="سياق التطبيق">${contextPillsHtml}</div>
      </div>
      <div class="td-living-actions">
        <button type="button" class="btn btn-primary btn-sm td-act-primary" onclick="completeLivingAyah()">✓ بفضل الله عملت بها</button>
        ${showKeepAnotherDay ? `<button type="button" class="btn btn-outline btn-sm" onclick="keepLivingAyahAnotherDay()">أُبقيها ليوم آخر</button>` : ''}
        <button type="button" class="btn btn-soft btn-sm" onclick="openCallsRadarSheet()" title="تغيير الآية">تغيير</button>
      </div>
    `;
  }

  const card2Html = `
    <div class="card td-card">
      <div class="td-card-head">
        <div class="td-card-title">آية أعمل بها اليوم</div>
        ${historyBtnHtml}
      </div>
      ${card2Body}
    </div>
  `;

  // Card 3: «رادار النداءات» (89 Divine Calls — 100% algorithmic offline)
  const allCalls = scanDivineCalls(pages);
  const memCalls = allCalls.filter(c => isPageMemorizedIn(state.pages, c.page));
  const useMemCounts = memCalls.length > 0;
  const countSource = useMemCounts ? memCalls : allCalls;
  const cCmd = countSource.filter(c => c.category === 'command').length;
  const cProh = countSource.filter(c => c.category === 'prohibition').length;
  const cHeart = countSource.filter(c => c.category === 'heart').length;
  const callsSub = useMemCounts
    ? `${memCalls.length} نداءً إلهياً في محفوظك (من أصل ${allCalls.length} في المصحف)`
    : `${allCalls.length} نداءً إلهياً «يا أيها الذين آمنوا» في المصحف`;

  const card3Html = `
    <div class="card td-card">
      <div class="td-card-head">
        <div>
          <div class="td-card-title">رادار النداءات</div>
          <p class="td-card-sub">${callsSub}</p>
        </div>
      </div>
      <div class="td-calls-counts">
        <span class="td-cat-pill is-command">${cCmd} أوامر</span>
        <span class="td-cat-pill is-prohibition">${cProh} نواهٍ</span>
        <span class="td-cat-pill is-heart">${cHeart} توجيهات للقلب</span>
      </div>
      <button type="button" class="btn btn-primary td-calls-open-btn" onclick="openCallsRadarSheet()">تصفح النداءات ←</button>
    </div>
  `;

  host.innerHTML = card1Html + card2Html + card3Html;
}

// --- «رادار النداءات» Bottom Sheet (#callsRadarSheet) ---
let _callsScope = 'memorized';
let _callsCategory = 'all';

export function openCallsRadarSheet() {
  const modal = document.getElementById('callsRadarSheet');
  if (!modal) return;
  const allCalls = scanDivineCalls();
  const hasMemCalls = allCalls.some(c => isPageMemorizedIn(state.pages, c.page));
  _callsScope = hasMemCalls ? 'memorized' : 'all';
  _callsCategory = 'all';
  renderCallsRadarSheet();
  modal.classList.add('open');
  tadabburDeps.syncLayerInertState();
  tadabburDeps.haptic(8);
}

export function closeCallsRadarSheet() {
  const modal = document.getElementById('callsRadarSheet');
  if (!modal || !modal.classList.contains('open')) return;
  modal.classList.remove('open');
  tadabburDeps.syncLayerInertState();
}

export function setCallsRadarScope(scope) {
  _callsScope = scope === 'all' ? 'all' : 'memorized';
  renderCallsRadarSheet();
}

export function setCallsRadarCategory(cat) {
  _callsCategory = ['all', 'command', 'prohibition', 'heart'].includes(cat) ? cat : 'all';
  renderCallsRadarSheet();
}

export function promoteCallToLiving(surah, ayah, page) {
  setLivingAyah(surah, ayah, page);
  closeCallsRadarSheet();
  openLivingStepSheet();
}

export function renderCallsRadarSheet() {
  const body = document.getElementById('callsRadarSheetBody');
  if (!body) return;
  const allCalls = scanDivineCalls();
  const memCalls = allCalls.filter(c => isPageMemorizedIn(state.pages, c.page));
  const scoped = _callsScope === 'memorized' ? memCalls : allCalls;
  const filtered = _callsCategory === 'all' ? scoped : scoped.filter(c => c.category === _callsCategory);

  body.innerHTML = `
    <div class="td-sheet-filters">
      <div class="radar-banner-scopes" role="group" aria-label="نطاق النداءات">
        <button type="button" class="pill radar-scope-btn${_callsScope === 'memorized' ? ' active' : ''}" onclick="setCallsRadarScope('memorized')">ضمن محفوظي (${memCalls.length})</button>
        <button type="button" class="pill radar-scope-btn${_callsScope === 'all' ? ' active' : ''}" onclick="setCallsRadarScope('all')">المصحف كاملاً (${allCalls.length})</button>
      </div>
      <div class="pills radar-type-chips" role="group" aria-label="تصفية نوع النداء">
        <button type="button" class="pill${_callsCategory === 'all' ? ' active' : ''}" onclick="setCallsRadarCategory('all')">الكل (${scoped.length})</button>
        <button type="button" class="pill${_callsCategory === 'command' ? ' active' : ''}" onclick="setCallsRadarCategory('command')">أوامر</button>
        <button type="button" class="pill${_callsCategory === 'prohibition' ? ' active' : ''}" onclick="setCallsRadarCategory('prohibition')">نواهٍ</button>
        <button type="button" class="pill${_callsCategory === 'heart' ? ' active' : ''}" onclick="setCallsRadarCategory('heart')">توجيهات للقلب</button>
      </div>
    </div>
    ${!filtered.length ? `
      <div class="empty-state">
        <div style="font-weight:800;color:var(--text);margin-bottom:4px;">لا توجد نداءات ضمن هذا النطاق</div>
        <div class="help-text">${_callsScope === 'memorized' ? 'جرّب التبديل إلى «المصحف كاملاً» لعرض جميع الـ 89 نداءً.' : 'اختر تصنيفاً آخر.'}</div>
      </div>
    ` : `
      <div class="td-calls-list">
        ${filtered.map(c => {
          const meta = CALL_CATEGORY_META[c.category] || CALL_CATEGORY_META.command;
          const displayPage = tadabburDeps.resolveAyahPage(c.key, c.page);
          return `
            <div class="td-call-item">
              <div class="td-call-head">
                <span class="td-call-ref">سورة ${escapeHtml(c.surahName)} (آية ${c.ayah}) · ص ${displayPage}</span>
                <span class="td-cat-pill ${meta.cls}">${meta.badgeLabel}</span>
              </div>
              <div class="td-call-text">${formatAyahSnippetHtml(c.text)}</div>
              <div class="td-card-actions">
                <button type="button" class="btn btn-primary btn-sm" onclick="promoteCallToLiving(${c.surah}, ${c.ayah}, ${displayPage})">✓ أعمل بها اليوم</button>
                <button type="button" class="btn btn-outline btn-sm" onclick="openTadabburVerseInMushaf(${displayPage}, '${escapeAttr(c.key)}')">افتح في المصحف</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `}
  `;
}

// --- «سجل أثري» Bottom Sheet (#tadabburHistorySheet) ---
let _historyTab = 'completed';

export function openTadabburHistorySheet(tab = 'completed') {
  const modal = document.getElementById('tadabburHistorySheet');
  if (!modal) return;
  _historyTab = tab === 'reflections' ? 'reflections' : 'completed';
  renderTadabburHistorySheet();
  modal.classList.add('open');
  tadabburDeps.syncLayerInertState();
  tadabburDeps.haptic(8);
}

export function closeTadabburHistorySheet() {
  const modal = document.getElementById('tadabburHistorySheet');
  if (!modal || !modal.classList.contains('open')) return;
  modal.classList.remove('open');
  tadabburDeps.syncLayerInertState();
}

export function setTadabburHistoryTab(tab) {
  _historyTab = tab === 'reflections' ? 'reflections' : 'completed';
  renderTadabburHistorySheet();
}

export function renderTadabburHistorySheet() {
  const body = document.getElementById('tadabburHistorySheetBody');
  if (!body) return;
  const td = ensureTadabburState();
  const completed = td.completedHistory || [];
  const reflections = getSavedPersonalReflections();

  body.innerHTML = `
    <div class="radar-banner-scopes" style="margin-bottom:12px;" role="tablist" aria-label="أقسام سجل الأثر">
      <button type="button" class="pill radar-scope-btn${_historyTab === 'completed' ? ' active' : ''}" onclick="setTadabburHistoryTab('completed')">آيات عملتُ بها (${completed.length})</button>
      <button type="button" class="pill radar-scope-btn${_historyTab === 'reflections' ? ' active' : ''}" onclick="setTadabburHistoryTab('reflections')">وقفاتي التدبّرية (${reflections.length})</button>
    </div>
    ${_historyTab === 'completed' ? (
      !completed.length
        ? `<div class="empty-state">لم تسجّل آيات عملتَ بها بعد. اختر آيةً اليوم وابدأ بخطوةٍ يسيرة.</div>`
        : `<div class="td-calls-list">${completed.map(h => {
          const v = lookupBundledVerse(h.surah, h.ayah);
          const sName = v ? v.surahName : getSurahName(h.surah);
          const hPage = tadabburDeps.resolveAyahPage(`${h.surah}:${h.ayah}`, h.page);
          return `
            <div class="td-call-item">
              <div class="td-call-head">
                <span class="td-call-ref">سورة ${escapeHtml(sName)} (آية ${h.ayah}) · ص ${hPage}</span>
                <span class="td-origin-pill">${escapeHtml(h.completedDate || '')}</span>
              </div>
              ${v ? `<div class="td-call-text">${formatAyahSnippetHtml(v.text)}</div>` : ''}
              ${h.step ? `<div class="td-hist-step"><b>العمل:</b> ${escapeHtml(h.step)}${h.context ? ` · <span class="td-hist-ctx">${escapeHtml(h.context)}</span>` : ''}</div>` : ''}
              <div class="td-card-actions">
                <button type="button" class="btn btn-outline btn-sm" onclick="openTadabburVerseInMushaf(${hPage}, '${h.surah}:${h.ayah}')">افتح في المصحف</button>
              </div>
            </div>
          `;
        }).join('')}</div>`
    ) : (
      !reflections.length
        ? `<div class="empty-state">لا توجد وقفات تدبّرية محفوظة بعد. اضغط على أي آية في المصحف واختر «وقفة تدبّرية» لحفظ تأملك.</div>`
        : `<div class="td-calls-list">${reflections.slice().reverse().map(r => {
          const sName = r.surahName || getSurahName(r.surah);
          const rPage = tadabburDeps.resolveAyahPage(r.key, r.page);
          return `
            <div class="td-call-item">
              <div class="td-call-head">
                <span class="td-call-ref">سورة ${escapeHtml(sName)} (آية ${r.ayah}) · ص ${rPage}</span>
                ${r.updatedAt ? `<span class="td-origin-pill">${escapeHtml(r.updatedAt)}</span>` : ''}
              </div>
              ${r.text ? `<div class="td-call-text">${formatAyahSnippetHtml(r.text)}</div>` : ''}
              <div class="td-hist-step">${escapeHtml(r.note)}</div>
              <div class="td-card-actions">
                <button type="button" class="btn btn-primary btn-sm" onclick="setLivingAyah(${r.surah}, ${r.ayah}, ${rPage}, { step: '${escapeAttr(r.note.slice(0, 140))}' }); closeTadabburHistorySheet();">✓ أعمل بها اليوم</button>
                <button type="button" class="btn btn-outline btn-sm" onclick="openTadabburVerseInMushaf(${rPage}, '${escapeAttr(r.key)}')">افتح في المصحف</button>
              </div>
            </div>
          `;
        }).join('')}</div>`
    )}
  `;
}

// --- Quick 1-Line Step Prompt Sheet (#livingStepSheet) ---
let _draftStepContext = '';

export function openLivingStepSheet() {
  const modal = document.getElementById('livingStepSheet');
  const td = ensureTadabburState();
  if (!modal || !td.livingAyah) return;
  const la = td.livingAyah;
  _draftStepContext = la.context || '';
  const v = lookupBundledVerse(la.surah, la.ayah);
  const sName = v ? v.surahName : getSurahName(la.surah);

  const previewEl = document.getElementById('livingStepPreview');
  if (previewEl) {
    previewEl.innerHTML = `
      <div class="td-verse-meta"><span class="td-origin-pill">سورة ${escapeHtml(sName)} · آية ${la.ayah} · ص ${la.page}</span></div>
      ${v ? `<div class="td-verse-text">﴿ ${formatAyahSnippetHtml(v.text)} ﴾</div>` : ''}
    `;
  }
  const inp = document.getElementById('livingStepSheetInput');
  if (inp) inp.value = la.step || '';
  syncLivingStepContextDraftUI();
  modal.classList.add('open');
  tadabburDeps.syncLayerInertState();
  tadabburDeps.haptic(8);
}

export function closeLivingStepSheet() {
  const modal = document.getElementById('livingStepSheet');
  if (!modal || !modal.classList.contains('open')) return;
  modal.classList.remove('open');
  tadabburDeps.syncLayerInertState();
}

function syncLivingStepContextDraftUI() {
  document.querySelectorAll('#livingStepCtxChips .td-ctx-pill').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.ctx === _draftStepContext);
  });
}

export function selectLivingStepContextDraft(ctx) {
  _draftStepContext = _draftStepContext === ctx ? '' : (TADABBUR_CONTEXTS.includes(ctx) ? ctx : '');
  syncLivingStepContextDraftUI();
}

export function saveLivingStepFromSheet() {
  const td = ensureTadabburState();
  if (!td.livingAyah) return closeLivingStepSheet();
  const inp = document.getElementById('livingStepSheetInput');
  td.livingAyah.step = String(inp?.value || '').trim().slice(0, 240);
  td.livingAyah.context = _draftStepContext;
  saveState(true, ['review']);
  closeLivingStepSheet();
  renderTadabbur();
  tadabburDeps.haptic(10);
  tadabburDeps.showToast('تم اعتماد آية اليوم وخطوتك العملية ✓');
}
