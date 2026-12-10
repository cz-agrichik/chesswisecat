/* tools/export-texts.js — the site's words (src/i18n/*.js) for the Android app: the same lines of the Cat and the
   same labels, in every language, without rewriting them by hand. Run after changing the words the app uses:
       node tools/export-texts.js
   → android/core/src/main/resources/i18n/texts.json (read by the app's core/Texts.kt).
   How: each language's words() is called with stand-in helpers, and every value the app uses is called with
   stand-in arguments; what comes out is a template:
     {0}, {1}…              the arguments
     {L3}                   a random line from list 3: { pick: [...], m: [... boys' extras], f: [... girls'] }
     {P1:очко|очка|очков}   the plural of argument 1 (ru: one|few|many; en, el, uz, kk: one|other)
     {G:он|она|оно}         by the child's gender (m|f|n)
   Values whose text depends on the arguments themselves (side('w'/'b'), wrong(1 try left), opMastery(…, 0, 0)) are exported
   per variant: { v: { name: value } } — the app names the variant (Texts.t(…, variant = …); none — by the first argument). */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..');

// the keys the app uses; [key, variants] — the arguments that change the text itself
const KEYS = [
  'appName', 'solve', 'shelf', 'next', 'cancel', 'save', 'done', 'quit', 'tries', 'ratingCap', 'loadFailed', 'tryAgain',
  'lessonProgress', 'lessonN', 'ofGoal', 'rating', 'pointsW', 'lessonsW', 'hello', 'welcomeBack', 'books',
  'opponent', ['side', { w: ['w'], b: ['b'] }], 'findBest', 'continueTurn', 'correct', ['wrong', { 1: [1], 2: [2] }],
  'guided', 'guideTurn', 'guideWrong', 'doneClean', 'doneMistakes', 'doneShown', 'lessonDone',
  'whoSolves', 'helloName', 'newPlayer', 'editPlayer', 'name', 'namePh', 'whoAreYou', 'language', 'genderQ', 'genders',
  'pauseLabel', 'sec', 'none', 'delPlayer', 'delTitle', 'delWarn', 'delType', 'delYes', 'openings', 'noPuzzles', 'defaultName', 'accTitle', 'accOut',
  'history', 'histTitle', 'histEmpty', 'histSolved', 'histCleanPct', 'histBest', 'histLast', 'today', 'yesterday', 'histDay',
  'histDrill', 'histDrillShown', 'histDrillOk', 'histDrillFail', 'histRatingSet',
  'volStats', 'solveBook', 'legClean', 'legMistakes', 'legGuided', 'legNone', 'resClean', 'resMistakes', 'resGuided',
  // openings: the list, the viewer, going through a whole opening, the cards in lessons
  'openingsSub', 'adultOpenings', 'adultOpeningsSub', 'forWhite', 'forBlack', 'opMoves', 'opBest', 'opNotYet', 'opWindow',
  'opMoveOf', 'lives', ['opStart', { w: ['{0}', 'w'], b: ['{0}', 'b'] }], 'opYourTurn', 'opCorrect', 'opAlt', 'opWrong', 'opWrongArrow',
  'opTour', 'opGuided', ['opMainDone', { 0: [0], b: ['{0}'] }], ['opLineDone', { 0: [0], b: ['{0}'] }], 'opNextLine', 'opDone',
  'opSheetMain', 'opSheetLines', 'opSheetLives', 'opSheetTour', 'opSheetRun', 'opSheetBefore', 'opSheetNew', 'opSheetTotal',
  'again', 'toOpenings', 'nag', 'opLearnInLessons', 'opView', 'opRun', 'opFamiliar',
  ['opMastery', { '': ['{0}', '{1}', 0, 0], s: ['{0}', '{1}', '{2}', 0], g: ['{0}', '{1}', 0, '{3}'], sg: ['{0}', '{1}', '{2}', '{3}'] }],
  'opLv0', 'opLv1', 'opLv3', 'opLv5', 'opLv7', 'drillShareLabel', 'drillShares',
  'drillIntro', 'drillArrow', 'drillPlay', 'drillWrong', 'drillShown', 'drillGood', 'drillAfterWrong', 'drillLearned', 'drillWay',
  'drillRoute', 'drillReached', 'drillWrongRoute', 'drillRouteFail', 'drillLevel', 'quitConfirm', 'quit',
  // the bookcase
  'soon', 'soonBook', 'bookAria',
];

function exportLang(file) {
  const lists = [];
  const list = (pick, m = [], f = []) => { lists.push({ pick, m, f }); return `{L${lists.length - 1}}`; };
  const argIdx = a => { const m = /^\{(\d+)\}$/.exec(String(a)); return m ? m[1] : null; };
  const helpers = {
    pick: l => list(l),
    pickG: (base, m, f) => list(base, m || [], f || []),
    g: (m, f, n) => `{G:${m}|${f}|${n}}`,
    plural: (n, forms) => (argIdx(n) != null ? `{P${argIdx(n)}:${forms.join('|')}}` : forms[0]),
  };
  let words = null, code = null;
  const ctx = { Texts: { add: (c, meta, w) => { code = c; words = w(helpers); } } };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx);
  const out = {};
  const KEEP = new Set(['drillShares', 'pointsW', 'lessonsW']);   // lists that are data (labels by index; the plural forms), not "pick one at random"
  const entry = (v, args, key) => {
    if (typeof v === 'function') v = v(...(args || ['{0}', '{1}', '{2}', '{3}']));
    if (Array.isArray(v) && KEEP.has(key)) return { map: Object.fromEntries(v.map((x, i) => [String(i), x])) };
    if (Array.isArray(v)) return { t: list(v) };
    if (v && typeof v === 'object') return { map: v };
    return { t: String(v) };
  };
  for (const k of KEYS) {
    const [key, variants] = Array.isArray(k) ? k : [k, null];
    if (!(key in words)) continue;
    out[key] = variants ? { v: Object.fromEntries(Object.entries(variants).map(([name, a]) => [name, entry(words[key], a, key)])) } : entry(words[key], null, key);
  }
  // only the lists the exported values use
  const used = {};
  const scan = s => { for (const m of String(s).matchAll(/\{L(\d+)\}/g)) if (!used[m[1]]) { used[m[1]] = lists[m[1]]; [...lists[m[1]].pick, ...lists[m[1]].m, ...lists[m[1]].f].forEach(scan); } };
  JSON.stringify(out, (kk, vv) => { if (typeof vv === 'string') scan(vv); return vv; });
  return { code, words: out, lists: used };
}

const langs = {};
for (const f of fs.readdirSync(path.join(ROOT, 'src', 'i18n')).sort()) {
  const r = exportLang(path.join(ROOT, 'src', 'i18n', f));
  langs[r.code] = { words: r.words, lists: r.lists };
}
const out = path.join(ROOT, 'android', 'core', 'src', 'main', 'resources', 'i18n', 'texts.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ about: 'made by tools/export-texts.js from the site\'s src/i18n — do not edit', langs }, null, 1) + '\n');
console.log(`${path.relative(ROOT, out)}: ${Object.keys(langs).join(', ')}; ${KEYS.length} keys`);
