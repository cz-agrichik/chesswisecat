/* tools/export-texts.js — the site's words (src/i18n/*.js) for the Android app: the same lines of the Cat and the
   same labels, in every language, without rewriting them by hand. Run after changing the words the app uses:
       node tools/export-texts.js
   → android/core/src/main/resources/i18n/texts.json (read by the app's core/Texts.kt).
   How: each language's words() is called with stand-in helpers, and every value the app uses is called with
   stand-in arguments; what comes out is a template:
     {0}, {1}…              the arguments
     {L3}                   a random line from list 3: { pick: [...], m: [... boys' extras], f: [... girls'] }
     {P1:очко|очка|очков}   the plural of argument 1 (ru: one|few|many; en, el, uz, kk, es, id: one|other)
     {G:он|она|оно}         by the child's gender (m|f|n)
   The grown-up build (android/editions.json → audience "adult") has its own lines for some keys: android/i18n-adult/*.js
   (the same format as src/i18n, only the keys it changes) → texts-adult.json; the app takes them first there.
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
  // the account (the app writes to it — the same rules and words as the site's)
  'accIn', 'accUnsent', 'accStaleTitle', 'accStaleText', 'accAdopt', 'accAdopting', 'accAdoptFailed', 'accStaleWho', 'accStaleHere',
  'history', 'histTitle', 'histEmpty', 'histSolved', 'histCleanPct', 'histBest', 'histLast', 'today', 'yesterday', 'histDay',
  'histDrill', 'histDrillShown', 'histDrillOk', 'histDrillFail', 'histRatingSet',
  // the history's days (their stars, puzzles / openings by result), a run, a game with Maia
  'histDayStars', 'histDayPuzzles', 'histDayOpenings', 'histDayOk', 'histDayFail', 'histDayMet', 'histDayRun', 'histRun',
  'histGame', 'histGameStart', 'gameResult', 'gameEnd', 'gamesAsW', 'gamesAsB',
  // the history's charts (v110): a week / a month / all time — the rating, by level, by book; the kept history
  'histPeriods', 'histRatingAvg', 'histKept', 'histFrom', 'histByLevel', 'histByBook', 'histNone',
  // games with Maia (app/game.js): the list, a game, the view; a game's name and description
  'gamesBtn', 'tileGamesSub', 'gamesTitle', 'gamesNew', 'gamesLevel', 'gamesMine', 'gamesMineLow', 'gameWhite', 'gameBlack',
  'gamesNow', 'gamesDone', 'gamesNoneDone', 'gamesVs', 'gamesMoves', 'gamesContinue', 'gamesPgn', 'gamesDelete', 'gamesDeleteAsk',
  'gvView', 'gvNav', 'gInfo', 'gName', 'gDesc', 'gDescPh',
  // «Мои игры» (site v124…): the game rating and «▶ Играть», «Свой режим», the change at the end; all the PGN in one file;
  // the viewer: ✏️ «Изменить», no description yet, ⇅
  'gamesRating', 'gamesToNext', 'gamesPlay', 'gamesPlayHint', 'gamesCustom', 'gamesCustomHint', 'gameRated', 'gameRatingChange', 'gamesPgnAll',
  'gEdit', 'gNoDesc', 'gvFlip',
  // the books in lessons (site v114/v115): the book's page (as usual / ⭐ more often / 🚫 off), the shelf's marks, the flow's weight
  'bookModeQ', 'bookModes', ['bookModeHint', { '': ['', '{1}'], p: ['p', '{1}'], off: ['off', '{1}'] }], 'bookMarks',
  'bookFlowLabel', ['bookFlowHint', { none: [4, 0, '{2}', '{3}'], zero: [0, 2, '{2}', '{3}'], some: [4, 2, '{2}', '{3}'] }],
  // a game of «Мои игры» played elsewhere (the site's «В мои игры», v141): the opponent; «с Opp1 (1480)» — the Elo, if known
  'outerOpp', ['outerVs', { r: ['{0}', '{1}'], n: ['{0}', ''] }],
  // a mistake of the child's own played again (the site's «Ошибки», history k 'm'): the section, its themes, how it went
  'mkSection', 'mkThemes', 'histMkClean', 'histMkSlip', 'histMkShown',
  // «Ошибки» (site v132/v143): the tile, the page and its volumes, a mistake played again, the share in lessons; a count of
  // one — its own variant (some languages say it by `n === 1`), the rest by the plural forms
  ['mkTileSub', { 1: [1], n: ['{0}'] }], 'mkTileIdle', 'mkPlayAll', 'mkNoneYet', 'mkEmpty', ['mkCount', { 1: [1, '{1}'], n: ['{0}', '{1}'] }],
  'mkVolCount', 'mkAside', 'mkAsideHint', 'mkAsideNames', 'mkLevelL', 'mkLevelH', 'mkLevelDown', 'mkLevelUp', 'mkAtLevel', 'mkUpLevel', 'mkUpNone', 'mkRelevel', 'mkFrom', 'mkFromImp', 'mkGoal', 'mkChecking', 'mkGuided', 'mkShownDone', 'mkWas', 'mkAlso', 'mkPlayTheme', 'mkLookCap',
  // «Апеллировать» in a volume (site v158–160): Stockfish looks longer; won — the folder «Обжалованные»
  'mkAppeal', 'mkAppealing', 'mkAppealWon', 'mkAppealLost', 'mkAppealFail', 'mkAppealedNote', 'mkAppealedSub',
  // «👀 Лучший ответ соперника» in a volume (site v161)
  'mkReply', 'mkReplyBack', 'mkReplyThinking', 'mkReplyCap', 'mkReplyNone',
  'mkNotTried', 'mkNotYet', 'mkBadCount', ['mkLearn', { 0: [0], 1: [1], n: ['{0}'] }], 'mkBetter',
  'mkShareLabel', 'mkShares', 'mkShareOver',
  // «Анализировать» in the viewer (site v119…v137): the summary, a mistake's box (its theme, what it teaches, the good
  // answers, «не ошибка на нашем уровне» tried higher), the tricky and the good moves, the graph
  'gvMkCounting', 'gvMistakes', 'gvNoMistakes', 'mkCols', 'gvGoodSum', 'gvTrickSum', 'mkLearnable', 'mkExpected', 'mkIdle', 'mkNeed',
  'mkShare', 'mkNone', 'mkMate', 'mkUpOurs', 'mkUp', 'mkUpNone', 'mkUpAlts', 'mkUpBest', 'gvTrick', 'gvTrickWhy', 'gvTrickReplies',
  'gvGoodKinds', 'gvGoodShare', 'gvProof', 'gvGraph',
  // «Разобрать подробнее», «Наш уровень», «📖 История партии», «Анализировать все» (site v121…v138)
  'gvMore', 'gvMoreLevel', 'gvMoreCounting', 'gvMoreHead', 'gvMorePlayed', 'gvClasses', 'gvLichess', 'gvLevel', 'gvLevelHint',
  'stTitle', 'stTurn', 'stIntro', 'stLevels', 'stExpected', 'stValue', 'stUp', 'stUpNone', 'stNeed', 'stWas', 'stMissedMate',
  'stNowMate', 'stReplyBad', 'stReplyInacc', 'stReplyGood', 'stTrick', 'stGood', 'stEndgame', 'stNothing', 'stSumH', 'stSum',
  'stMarks', 'stNoMarks', 'gAnalyseAll', 'gStop', 'gStopped', 'gvWhy', 'gAllProgress', 'gAllEta', 'gAllBusy',
  // «Анализ партии» (site v139…v141): a PGN file or text, whose moves, the list, «В мои игры», the nicknames
  'impAbout', 'impList', 'impOpen', 'impPaste', 'impPasteH', 'impPastePh', 'impPasteGo', 'impFound', 'impFoundText', 'impBad', 'impWhose',
  'impBoth', 'impBothShort', 'impNone', 'impNoneText', 'impAdded', 'impEmpty', 'impAs', 'impResult', 'impAuto', 'stEndImp',
  'toMine', 'toMineQ', 'toMineHint', 'toMineDone', 'toMineOld', 'toMineUnfinished', 'nicksLabel', 'nicksPh', 'nicksHint', 'pfTab_who', 'pfTab_learn', 'pfTab_nicks',
  // a login's games on Lichess and Chess.com (site v142…v144)
  'liLabel', 'liPh', 'liShow', 'liBad', 'liTitle', 'liLoading', 'liFail', 'liNoUser', 'liTotal', 'liAll', 'liPerf', 'liMore', 'liOpen', 'liHad', 'liNone',
  ['liVs', { r: ['{0}', '{1}'], n: ['{0}', ''] }], 'liRes', 'ccLabel', 'ccPh', 'ccBad', 'ccTitle', 'ccLoading', 'ccFail', 'ccNoUser',
  'gameLoading', 'gameLoadFail', 'gameStartW', 'gameStartB', 'gameResume', 'gameYourTurn', 'gameMaiaThinks', 'gameCheck', 'gameYou', 'gameMaia',
  'gameResign', 'gameResignAsk', 'gameToList', 'gameAgain', 'gameWon', 'gameLost', 'gameDrawn', 'gameReasons', 'gameSayWon', 'gameSayLost',
  'gameSayDraw', 'gameCredits', 'save', 'cancel', 'stay',
  // the account card's privacy link (privacy.html)
  'accPrivacy',
  // deleting the account (the card's «Удалить аккаунт»; the account deleted on another device)
  'accDelete', 'accDelTitle', ['accDelText', { g: ['Google'] }], 'accDelUndo', 'accDelYes', 'accDeleting', 'accToastDeleted', 'accGone',
  'accDelMismatch', 'accDelFailed', 'accBack',
  // the level by a game (the view's «Анализировать») and by all the games (the games' list)
  'gvAnalysis', 'gvAnalyse', 'gvRange', 'gLvLoading', 'gLvCounting', 'gLvFail', 'gLvFew', ['gLvGame', { w: ['{0}', '{1}', 'w'], b: ['{0}', '{1}', 'b'], n: ['{0}', '{1}', null] }],
  'gLvAll', 'gLvAllSub',
  // the level by the puzzle rating (app/level-card.js), who an opening study is for
  'lvName', 'lvColor', 'lvShort', 'lvTo', 'lvBegin', 'lvExp', 'lvToNext', 'lvRank', 'lvRankHint', 'lvRankNone',
  'lvRapid', 'lvRapidLow', 'lvRapidNote', 'lvOpLevel',
  'volStats', 'solveBook', 'legClean', 'legMistakes', 'legGuided', 'legNone', 'resClean', 'resMistakes', 'resGuided',
  // openings: the list, the viewer, going through a whole opening, the cards in lessons
  'openingsSub', 'adultOpenings', 'adultOpeningsSub', 'forWhite', 'forBlack', 'opMoves', 'opBest', 'opNotYet', 'opWindow',
  'opMoveOf', 'lives', ['opStart', { w: ['{0}', 'w'], b: ['{0}', 'b'] }], 'opYourTurn', 'opCorrect', 'opAlt', 'opWrong', 'opWrongArrow',
  'opTour', 'opGuided', ['opMainDone', { 0: [0], b: ['{0}'] }], ['opLineDone', { 0: [0], b: ['{0}'] }], 'opNextLine', 'opDone',
  'opSheetMain', 'opSheetLines', 'opSheetLives', 'opSheetTour', 'opSheetRun', 'opSheetBefore', 'opSheetNew', 'opSheetTotal',
  'again', 'toOpenings', 'nag', 'opLearnInLessons', 'opView', 'opRun', 'opFamiliar',
  ['opMastery', { '': ['{0}', '{1}', 0, 0], s: ['{0}', '{1}', '{2}', 0], g: ['{0}', '{1}', 0, '{3}'], sg: ['{0}', '{1}', '{2}', '{3}'] }],
  'opLv0', 'opLv1', 'opLv3', 'opLv5', 'opLv7', 'drillShareLabel', 'drillShares',
  'opQueue', 'opQueueSub', 'opQueueEmpty', 'opQueueOff', 'opQueueMore', 'opQueueWeight', 'opCount',
  'drillIntro', 'drillArrow', 'drillPlay', 'drillWrong', 'drillShown', 'drillGood', 'drillAfterWrong', 'drillLearned', 'drillWay',
  'drillRoute', 'drillReached', 'drillWrongRoute', 'drillRouteFail', 'drillLevel', 'quitConfirm', 'quit',
  // the bookcase
  'soon', 'soonBook', 'bookAria',
  // the home tiles (app/home.js), the analyser's tile (it opens maia-level.html on the site: since v137 it leads to the games, «Открыть PGN»)
  'tileOpeningsSub', 'shelfSub', 'tileHistoryIdle', 'levelTile', 'levelTileSub', 'home',
  // the player's form (a sheet): «✓ Saved» after each change
  'saved',
  // the end of a lesson (app/results.js), the sheet after a puzzle, leaving a lesson, a promotion, the puzzle level, sound
  'lessonPassed', 'resAllClean', 'resUp', 'resGood', 'noMistakes', 'puzzlesW', 'toShelf', 'nextLesson', 'lessonSummary',
  'nextPuzzle', 'stay', 'promoAsk', 'pieceName', 'levelLabel', 'levelAuto', 'levelHint', 'sound',
  // the solution shown again ("Again" after the arrows), the think-pause badge
  'replay', 'replayDone', 'think',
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
  const KEEP = new Set(['drillShares', 'pointsW', 'lessonsW', 'puzzlesW', 'histPeriods', 'gvNav', 'mkThemes', 'bookModes', 'mkShares', 'mkCols', 'gvGoodKinds', 'gvClasses', 'mkAsideNames']);   // lists that are data (labels by index; the plural forms), not "pick one at random"
  const entry = (v, args, key) => {
    if (typeof v === 'function') v = v(...(args || ['{0}', '{1}', '{2}', '{3}', '{4}', '{5}']));   // up to 6 arguments (gvTrickWhy)
    if (Array.isArray(v) && KEEP.has(key)) return { map: Object.fromEntries(v.map((x, i) => [String(i), x])) };
    if (Array.isArray(v)) return { t: list(v) };
    // an object's values are words; a value that is a function of a word (lvBegin / lvExp in es, id: «{0} principiante») — a template
    if (v && typeof v === 'object') return { map: Object.fromEntries(Object.entries(v).map(([k2, x]) => [k2, typeof x === 'function' ? x('{0}') : x])) };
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

/** Every language file of a folder → { code: { words, lists } }. */
function exportDir(dir) {
  const langs = {};
  for (const f of fs.readdirSync(dir).sort()) {
    if (!f.endsWith('.js')) continue;
    const r = exportLang(path.join(dir, f));
    langs[r.code] = { words: r.words, lists: r.lists };
  }
  return langs;
}
const RES = path.join(ROOT, 'android', 'core', 'src', 'main', 'resources', 'i18n');
fs.mkdirSync(RES, { recursive: true });
// the site's words; then the grown-up build's own lines (android/i18n-adult: only the words it changes, same format)
for (const [dir, file, about] of [
  [path.join(ROOT, 'src', 'i18n'), 'texts.json', 'made by tools/export-texts.js from the site\'s src/i18n — do not edit'],
  [path.join(ROOT, 'android', 'i18n-adult'), 'texts-adult.json', 'made by tools/export-texts.js from android/i18n-adult (the grown-up build) — do not edit'],
]) {
  const langs = exportDir(dir), out = path.join(RES, file);
  fs.writeFileSync(out, JSON.stringify({ about, langs }, null, 1) + '\n');
  const n = Object.values(langs).reduce((a, l) => Math.max(a, Object.keys(l.words).length), 0);
  console.log(`${path.relative(ROOT, out)}: ${Object.keys(langs).join(', ')}; ${n} keys`);
}
