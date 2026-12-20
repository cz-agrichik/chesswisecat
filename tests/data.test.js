/* Data and texts, no browser: data/ is built from content/ and up to date; every book has a title
   and every opening a name in every language; every puzzle is playable; every opening tree is legal
   and its FEN are right; every language has
   every key English has; the first line of a puzzle never hints at its theme. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const { loadCore, pageFiles, SRC } = require('../tools/load-core');
const { assert } = require('./helpers');

module.exports = {
  name: 'data: books, puzzles, translations',
  run() {
    const ctx = loadCore(), C = ctx.Content;
    // data/ is built from content/ and up to date (tools/build-data.js)
    const B = require('../tools/build-data');
    const stale = B.diff(B.build());
    assert(!stale.length, 'data/ is out of date — run node tools/build-data.js: ' + stale.join(', '));
    const ids = C.books().map(b => b.id).concat(C.openings().map(o => o.id));
    assert(new Set(ids).size === ids.length, 'duplicate id in the catalog');

    // every puzzle is valid. The same puzzle may sit in two books (Lichess themes overlap); the mixed
    // "Solve" pool counts it once.
    for (const b of C.books()) {
      const bad = C.puzzles(b.id).filter(p => !ctx.PuzzleSource.isValid(p)).map(p => p.id);
      assert(C.puzzles(b.id).length === b.count && !bad.length, `${b.id}: invalid puzzles ${bad.slice(0, 5).join(', ')}`);
    }

    // translations: same keys as English, a title for every book
    const T = ctx.Texts, langs = T.LANGS.map(l => l.code);
    assert(langs.includes('en'), 'no English');
    for (const code of langs) {
      for (const b of C.books()) {
        T.setLang(code);
        const t = T.bookTitle(b);
        assert(t && t !== b.id && b.title[code], `content/catalog.json: no ${code} title for book '${b.id}'`);
      }
    }
    const src = code => fs.readFileSync(path.join(SRC, 'i18n', code + '.js'), 'utf8');
    const topKeys = s => new Set([...s.matchAll(/^  (\w+):/gm)].map(m => m[1]));
    const en = topKeys(src('en'));
    for (const code of langs) {
      const k = topKeys(src(code));
      const missing = [...en].filter(x => !k.has(x));
      assert(!missing.length, `i18n/${code}.js is missing: ${missing.join(', ')}`);
    }

    // the task line never names the theme: same for a mate puzzle and any other
    for (const code of langs) {
      T.setLang(code);
      for (let i = 0; i < 30; i++) {
        const g = T.goal({ themes: ['mate', 'mateIn2', 'fork'] }, 'w');
        assert(!/mat|ματ|мат|fork|вилк|vilka|шанышқы|πιρούνι/i.test(g.replace(/^.*?[.!]\s/, '')), `${code}: the task line hints at the puzzle: "${g}"`);
      }
    }

    // openings: the trees of data/ are legal, the FEN of every node is the position after its move (the
    // position keys of the progress come from it); something to learn; a name in every language
    vm.runInContext(fs.readFileSync(path.join(SRC, 'game/opening-book.js'), 'utf8').replace(/^const (\w+) =/gm, 'var $1 ='), ctx);
    const OB = ctx.OpeningBook;
    for (const o of C.openings()) {
      const g = OB.get(o.id), t = C.tree(o.id);
      assert(g && g.player === o.player, `opening ${o.id}: not built`);
      (function check(n, j) {
        assert(ctx.ChessCore.toFEN(n.state) === j.fen, `${o.id}: FEN after ${n.san || 'start'}: ${ctx.ChessCore.toFEN(n.state)} ≠ ${j.fen}`);
        (j.children || []).forEach((c, i) => check(n.children[i], c));
      })(g.root, t.root);
      const L = ctx.Pgn.lines(g.start, g.player);
      assert(L.length && L.every(l => l.moves.length) && L.reduce((a, l) => a + l.moves.length, 0) === o.moves, `opening ${o.id}: nothing to learn / moves ≠ ${o.moves}`);
      assert(o.kind === 'kids' ? g.start === g.root : true, `${o.id}: a children's opening starts at the root`);
      for (const code of langs) { T.setLang(code); assert(T.openingName(o.id) !== o.id && o.name[code], `content/catalog.json: no ${code} name for opening '${o.id}'`); }
    }
    T.setLang('en');
    assert(C.opening('italian').moves === 26, 'italian: the study has 26 moves of ours, ' + C.opening('italian').moves);
    // the children's set: the Italian, the Scandinavian, Philidor's, the Russian and 1.e4 against the other
    // defences for White, the Sicilian and the Indian for Black (their PGNs have no Orientation — the side comes
    // from "--color black" in the Annotator)
    const kids = C.openings().filter(x => x.kind === 'kids').map(x => `${x.id}:${x.player}`).join();
    assert(kids === 'italian:w,scandinavian:w,philidor:w,russian:w,whiteother:w,sicilian:b,indian:b', 'the children\'s openings: ' + kids);
    const r = id => C.opening(id).rating + ':' + C.opening(id).round, kidIds = ['italian', 'scandinavian', 'philidor', 'russian', 'whiteother', 'sicilian', 'indian'];
    assert(kidIds.map(r).join() === '1000:down,1000:up,1200:down,1200:down,1200:down,1000:down,1000:up', 'ratings and rounding: ' + kidIds.map(r));
    // every opening has a picture the site draws (src/ui/opening-art.js) and an emoji for the app
    const art = { }; vm.createContext(art);
    vm.runInContext(fs.readFileSync(path.join(SRC, 'ui', 'opening-art.js'), 'utf8').replace(/^const (\w+) =/m, 'var $1 ='), art);
    for (const o of C.openings()) assert(art.OpeningArt.names.includes(o.art) && o.icon, `${o.id}: art '${o.art}' is not drawn in src/ui/opening-art.js (or no icon)`);
    for (const o of C.openings()) assert(o.kind === 'adult' ? [2000, 2200].includes(o.rating) : [1000, 1200].includes(o.rating), `${o.id}: the rating the study is for — ${o.rating}`);
    // the grown-up openings by folder: each in one of the catalog's groups, a folder — one study, one rating
    const G = C.groups(), adultOs = C.openings().filter(o => o.kind === 'adult');
    assert(G.map(g => g.id).join() === 'kings-rapid-2000,queens-blitz-2200,king-black-blitz-2200' && G.every(g => g.name.ru && g.name.en && g.name.kk), 'the folders: ' + JSON.stringify(G));
    assert(adultOs.every(o => G.some(g => g.id === o.group)) && !C.openings().some(o => o.kind === 'kids' && o.group), 'every grown-up opening in a folder, the children\'s in none');
    for (const g of G) { const r = new Set(adultOs.filter(o => o.group === g.id).map(o => o.rating)); assert(r.size === 1 && g.id.endsWith(String([...r][0])), `${g.id}: one rating, the folder's — ${[...r]}`); }
    assert(adultOs.filter(o => o.group === 'queens-blitz-2200').length === 16 && adultOs.filter(o => o.group === 'kings-rapid-2000').length === 14
      && adultOs.filter(o => o.group === 'king-black-blitz-2200').length === 8, 'the folders hold 14, 16 and 8');
    // a folder for Black: its chapters are Black's (the side from --color in the study's Annotator)
    for (const o of adultOs.filter(o => o.group === 'king-black-blitz-2200')) assert(OB.get(o.id).player === 'b', `${o.id}: for Black`);
    assert(pageFiles().includes('ui/opening-art.js'), 'the page loads ui/opening-art.js');
    assert(ctx.Pgn.parseGame('[Annotator "gen --color black"]\n\n1. e4 c5 *').player === 'b' && ctx.Pgn.parseGame('[Orientation "white"]\n[Annotator "--color black"]\n\n1. e4 *').player === 'w'
      && ctx.Pgn.parseGame('1. e4 *').player === 'w', 'the side: Orientation, else --color in Annotator, else White');
    assert(OB.get('a-center-4th').start !== OB.get('a-center-4th').root, 'a grown-up chapter that continues another starts after its first moves');

    // random order: the same lines and moves, one main line, depth first (each line parts from the one before)
    for (const o of C.openings().filter(x => x.kind === 'kids')) {
      const g = OB.get(o.id), L0 = ctx.Pgn.lines(g.root, g.player);
      const total = L0.reduce((a, l) => a + l.moves.length, 0);
      assert(L0[0].main && L0.filter(l => l.main).length === 1, `${o.id}: in PGN order the main line is first`);
      for (let t = 0; t < 50; t++) {
        const L = ctx.Pgn.lines(g.root, g.player, Math.random);
        assert(L.length === L0.length && L.reduce((a, l) => a + l.moves.length, 0) === total, `${o.id}: a random order changes the lines`);
        assert(L.filter(l => l.main).length === 1, `${o.id}: one main line`);
        const leaves = new Set(L.map(l => l.path[l.path.length - 1]));
        assert(L0.every(l => leaves.has(l.path[l.path.length - 1])), `${o.id}: a line is lost in a random order`);
      }
    }
    {
      // 3 moves vs 1 vs 1 → 60% / 20% / 20% for the first pick
      const w = { a: 3, b: 1, c: 1 }, cnt = { a: 0, b: 0, c: 0 }, N = 20000;
      for (let t = 0; t < N; t++) cnt[ctx.Pgn.weightedShuffle(['a', 'b', 'c'], x => w[x])[0]]++;
      const f = ['a', 'b', 'c'].map(x => cnt[x] / N);
      assert(Math.abs(f[0] - 0.6) < 0.02 && Math.abs(f[1] - 0.2) < 0.02 && Math.abs(f[2] - 0.2) < 0.02, 'weighted pick: ' + f.join());
    }

    // index.html loads files that exist
    for (const f of pageFiles()) assert(fs.existsSync(path.join(SRC, f)), `index.html loads missing src/${f}`);
  },
};
