/* tools/export-fixtures.js — reference answers of the site's code for the Android app's tests (docs/ANDROID.md):
   the app's logic must answer exactly as the site's. Run after changing the site's logic or data/:
       node tools/export-fixtures.js
   → android/core/src/test/resources/fixtures/chess.json:
     positions: a sample of real positions (puzzles along their solutions, the openings' trees, special cases)
       with the legal moves (UCI, sorted), the status, and a hash of the FEN after every legal move;
     perft: move-tree sizes of standard test positions;
     rating, weights, lines, drill: Elo and points, puzzle picking, the openings' lines and cards;
     levels: the levels by the puzzle rating (game/levels.js) — of, rapidOf, forStudy;
     gameRules: a game's rules (game/game-controller.js) — SAN, the repetition key, the end — over random games;
     gamesStore: stored games cleaned (progress.js), their PGN and file name (app/game.js), the times in UTC.
   Also fixtures/maia.json (maia3-js: Maia's input and output) and fixtures/levelsearch.json (level/search.js: the level
   by a game). */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { loadCore, ROOT } = require('./load-core');
const ctx = loadCore(), C = ctx.ChessCore, Content = ctx.Content;
const hash = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);

const fens = new Set([
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',          // castling, pins (Kiwipete)
  '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',                                     // en passant, rook endings
  'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',              // promotions with capture
  'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',
  '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2',                                              // en passant available
  '4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'r3k2r/8/8/8/8/8/8/4K3 b kq - 0 1',          // castling both sides
  '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', '6rk/5Npp/8/8/8/8/8/6K1 b - - 0 1',             // stalemate, mate
  'k7/8/1K6/8/8/8/8/7R w - - 0 1', '3k4/3P4/3K4/8/8/8/8/8 b - - 0 1',
]);
// puzzles: every 12th, the start and each position along the solution
const books = Content.books();
let i = 0;
for (const b of books) for (const p of Content.puzzles(b.id)) {
  if (i++ % 12) continue;
  let s = C.parseFEN(p.fen);
  fens.add(C.toFEN(s));
  for (const u of p.moves) { s = C.make(s, C.findMove(s, u)); fens.add(C.toFEN(s)); }
}
// the openings: every position of the children's trees
for (const o of Content.openings()) {
  if (o.kind !== 'kids') continue;
  (function walk(n) { fens.add(n.fen); (n.children || []).forEach(walk); })(Content.tree(o.id).root);
}

const positions = [...fens].map(fen => {
  const s = C.parseFEN(fen), moves = C.legal(s).map(m => ({ u: C.uci(m), m })).sort((a, b) => (a.u < b.u ? -1 : a.u > b.u ? 1 : 0));
  return { fen, toFen: C.toFEN(s), moves: moves.map(x => x.u), status: C.status(s), after: hash(moves.map(x => C.toFEN(C.make(s, x.m))).join('\n')) };
});

function perft(s, d) { if (!d) return 1; let n = 0; for (const m of C.legal(s)) n += d === 1 ? 1 : perft(C.make(s, m), d - 1); return n; }
const perfts = [
  ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 3],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 4],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 3],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3],
].map(([fen, depth]) => ({ fen, depth, nodes: perft(C.parseFEN(fen), depth) }));

// rating (Elo) and points after a puzzle: game/progress.js → record (a fresh player each time)
const P = (() => {   // game/progress.js in the same context, with the browser bits stubbed
  const vm = require('vm');
  const store = {};
  ctx.localStorage = { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  ctx.Cloud = { push() {}, markBusy() {}, markDeleted() {}, init() {} };
  ctx.Account = { progressSaved() {} };
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', 'game', 'progress.js'), 'utf8').replace(/^const (\w+) =/gm, 'var $1 ='), ctx);
  return ctx.Progress;
})();
const rating = [];
for (const r0 of [0, 100, 450, 1200]) for (const pr of [300, 800, 1500]) for (const res of [
  { mistakes: 0, guided: false }, { mistakes: 1, guided: false }, { mistakes: 2, guided: false }, { mistakes: 3, guided: true }]) {
  const p = { rating: r0, bestRating: r0, points: 0, played: 0, clean: 0, best: {}, recent: [], history: [], lesson: null, lessonsDone: 0 };
  const r = P.record(p, { id: 'z', rating: pr, vol: 'fork' }, res);
  rating.push({ rating: r0, puzzle: pr, result: res, after: p.rating, points: r.points, win: r.win });
}
// how likely a puzzle is picked by its rating: core/puzzle-source.js → ratingWeight
const weights = [];
for (const x of [100, 500, 1000]) for (let pr = 0; pr <= 1600; pr += 50) weights.push({ player: x, puzzle: pr, w: ctx.PuzzleSource.ratingWeight(pr, x) });

// openings: the lines to learn (core/pgn.js → lines, in PGN order), and the opening cards (game/drill.js):
// a player with some levels → the colours, the cards with their weights, the mastery; then recordDrill outcomes
const vm2 = require('vm');
ctx.App = { isPapakot: () => true };
for (const f of ['game/opening-book.js', 'game/drill.js']) vm2.runInContext(fs.readFileSync(path.join(ROOT, 'src', f), 'utf8').replace(/^const (\w+) =/gm, 'var $1 ='), ctx);
const OB = ctx.OpeningBook, Drill = ctx.Drill;
const lines = {};
for (const g of OB.visible(true)) lines[g.id] = ctx.Pgn.lines(g.start, g.player).map(l => ({ path: l.path.map(n => n.uci), from: l.from, moves: l.moves, main: l.main }));
const fresh = () => ({ id: 'p', v: 2, name: 'T', rating: 300, bestRating: 300, points: 0, played: 0, clean: 0, best: {}, recent: [], history: [], lesson: null, lessonsDone: 0,
  openings: {}, openingShare: 100, drill: { on: {}, mv: {} } });
const drillCases = [];
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
for (const setup of ['empty', 'some', 'most', 'fam']) {
  const p = fresh();
  for (const g of OB.visible(true)) {
    if (g.kind === 'kids' || g.id === 'a-center-line' || g.id === 'a-sicilian-nd4') p.drill.on[g.id] = true;   // 1.e4 learned in one, played by itself in the other
    if (setup === 'fam' && g.id === 'sicilian') (p.drill.fam = {})[g.id] = true;
    for (const it of Drill.items(g)) {
      const r = rnd();
      const lv = setup === 'empty' || setup === 'fam' ? 0 : setup === 'some' ? (r < 0.3 ? 3 + Math.floor(r * 20) : r < 0.5 ? 1 : 0) : Math.floor(r * 9);
      if (lv) Drill.setLevel(p, g.id, it.key, lv);
    }
  }
  const per = {};
  for (const g of OB.visible(true)) per[g.id] = {
    items: Drill.items(g).map(it => ({ key: it.key, uci: it.move.uci, leaf: it.leaf, before: it.before, colour: Drill.colour(p, g, it.key), level: Drill.levelOf(p, g.id, it.key) })),
    mastery: Drill.mastery(p, g),
  };
  const cs = Drill.cards(p), chances = Drill.chances(cs);
  // the card, its chance among the cards (the queue «🎲 Ходы в обучении»), the checked openings that have its move
  const cards = cs.map((c, i) => ({ id: c.g.id, key: c.key, level: c.level, weight: c.weight, path: c.path.map(n => n.uci), chance: chances[i],
    with: Drill.openingsWith(p, Drill.moveKey(c.key, c.move.uci)).map(g => g.id) }));
  const accepted = {};
  for (const c of cards.slice(0, 12)) accepted[c.key] = [...Drill.accepted(p, Drill.items(OB.get(c.id)).find(it => it.key === c.key).node.state)].sort();
  // recordDrill on a copy, for a few cards and every kind of result
  const records = [];
  for (const c of cards.slice(0, 6)) for (const kind of ['shown', 'clean', 'alt', 'wrong', 'route-fail']) {
    const q = JSON.parse(JSON.stringify(p)); q.history = []; q.lesson = null;
    const card = Drill.cards(q).find(x => x.g.id === c.id && x.key === c.key);
    const ours = card.path.filter(n => n.parent.state.turn === card.g.player);
    const okKeys = kind === 'route-fail' ? ours.slice(0, -1).map(n => Drill.keyOf(n.parent.state)) : ours.map(n => Drill.keyOf(n.parent.state));
    const failNode = kind === 'route-fail' ? (ours[ours.length - 1] || card.move) : null;
    const r = ctx.Progress.recordDrill(q, card, { kind, okKeys, failNode, point: kind !== 'route-fail' && ours.length > 0 });
    const e = q.history[0];
    records.push({ id: c.id, key: c.key, kind, okKeys, failKey: failNode ? Drill.keyOf(failNode.parent.state) : null,
      points: r.points, level: r.level, learned: r.learned, mv: q.drill.mv, entry: { v: e.v, m: e.m, x: e.x, r: e.r, s: e.s } });
  }
  drillCases.push({ setup, drill: JSON.parse(JSON.stringify(p.drill)), per, cards, accepted, records });
}

// the level by the puzzle rating (game/levels.js): the levels, of / rapidOf every 5 points, forStudy for rapids
vm2.runInContext(fs.readFileSync(path.join(ROOT, 'src', 'game', 'levels.js'), 'utf8').replace(/^const (\w+) =/gm, 'var $1 ='), ctx);
const Lv = ctx.Levels;
const levels = {
  list: Lv.LEVELS.map(l => ({ id: l.id, at: Number.isFinite(l.at) ? l.at : null, colour: l.colour || null, piece: l.piece || null, num: l.num || null, metal: l.metal || null })),
  of: [], study: [],
};
for (let r = -100; r <= 3200; r += 5) { const o = Lv.of(r); levels.of.push({ r, id: o.level.id, next: o.next ? o.next.id : null, phase: o.phase, toNext: o.toNext, rapid: Lv.rapidOf(r) }); }
for (let rapid = 400; rapid <= 2700; rapid += 25) for (const round of ['down', 'up']) levels.study.push({ rapid, round, id: Lv.forStudy(rapid, round).id });

// a game's rules (game/game-controller.js — its static part: SAN, the repetition key, too few pieces, the end): random
// games (a seeded generator — the same every time) and special positions
vm2.runInContext(fs.readFileSync(path.join(ROOT, 'src', 'game', 'game-controller.js'), 'utf8').replace(/^class GameController/m, 'var GameController = class GameController'), ctx);
const GC = ctx.GameController, CC = ctx.ChessCore;
let gseed = 12345;
const grnd = () => { gseed = (gseed * 1103515245 + 12345) % 2147483648; return gseed / 2147483648; };
const gamesFx = [];
for (let n = 0; n < 8; n++) {
  let s = CC.parseFEN(GC.START);
  const states = [s], keys = [GC.key(s)], plies = [];
  for (let ply = 0; ply < 160; ply++) {
    const legal = CC.legal(s);
    // every 3rd ply: every legal move's SAN (disambiguation, checks, mates); always: the move played
    const all = ply % 3 === 0 ? legal.map(m => [CC.uci(m), GC.san(s, m)]) : null;
    const m = legal[Math.floor(grnd() * legal.length)], san = GC.san(s, m);
    s = CC.make(s, m); states.push(s); keys.push(GC.key(s));
    const o = GC.outcome(states, keys);
    plies.push(Object.assign({ uci: CC.uci(m), san, key: keys[keys.length - 1], over: o ? (o.winner || '-') + ':' + o.reason : null }, all ? { all } : {}));
    if (o) break;
  }
  gamesFx.push(plies);
}
const special = ['rnbqkbnr/pppppppp/8/8/3P4/5N2/PPP1PPPP/RNBQKB1R w KQkq - 0 2', 'r3k2r/pppqbppp/2np1n2/4p3/2B1P1b1/2NP1N2/PPPBQPPP/R3K2R w KQkq - 6 8',
  '7k/4P3/8/8/8/8/8/K7 w - - 0 1', 'rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3', 'k7/8/8/8/8/8/4K3/R6R w - - 0 1',
  '6k1/5ppp/8/8/8/8/8/K2R4 w - - 0 1', 'k7/8/1Q6/8/8/8/8/K7 b - - 0 1', '7k/8/8/8/8/8/8/KB6 w - - 0 1', '7k/8/8/8/8/8/8/KBb5 w - - 0 1',
  '7k/8/8/8/8/8/8/KB1b4 w - - 0 1', 'k7/8/8/8/8/8/8/KN6 b - - 99 80', 'k7/8/8/8/8/8/8/KR6 b - - 100 80', '4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1',
  'R6R/8/8/8/8/8/8/k1K5 w - - 0 1', '1k6/8/8/8/8/8/1q6/K7 w - - 0 1', '3qk3/8/8/8/8/8/8/3QK3 w - - 0 1', 'rnbqkbnr/pp1ppppp/8/2pP4/8/8/PPP1PPPP/RNBQKBNR w KQkq c6 0 2']
  .map(fen => { const st = CC.parseFEN(fen), o = GC.outcome([st], [GC.key(st)]); return { fen, key: GC.key(st), over: o ? (o.winner || '-') + ':' + o.reason : null, all: CC.legal(st).map(m => [CC.uci(m), GC.san(st, m)]) }; });
// a line that repeats (the knights out and back twice — the start position the third time) and one that mates
const sequences = ['g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8', 'f2f3 e7e5 g2g4 d8h4'].map(line => {
  let st = CC.parseFEN(GC.START); const states = [st], keys = [GC.key(st)];
  return line.split(' ').map(u => { const m = CC.findMove(st, u), san = GC.san(st, m); st = CC.make(st, m); states.push(st); keys.push(GC.key(st));
    const o = GC.outcome(states, keys); return { uci: u, san, key: keys[keys.length - 1], over: o ? (o.winner || '-') + ':' + o.reason : null }; });
});
const gameRules = { games: gamesFx.concat(sequences), special };

// stored games (game/progress.js → sanitize: cleanGame) and their PGN and file name (app/game.js pgnOf, fileOf — taken
// from there and run with its words stubbed; the times in UTC)
process.env.TZ = 'UTC';
const gameSrc = fs.readFileSync(path.join(ROOT, 'src', 'app', 'game.js'), 'utf8');
const pgnSrc = gameSrc.slice(gameSrc.indexOf('  function pgnOf(pl, g) {'), gameSrc.indexOf('  function download(pl, g) {'));
const WORDS = { appName: () => 'Учёный Кот-Шахматист', gamesVs: n => `Майя ${n}`, gameYou: () => 'Ты:' };
const pgnFns = new Function('ChessCore', 'GameController', 'Progress', 'T', pgnSrc + '; return { pgnOf, fileOf };')(
  CC, GC, { gameMoves: g => (g.m ? g.m.split(' ') : []) }, { t: (k, ...a) => WORDS[k](...a) });
const T0 = Date.UTC(2026, 11, 20, 18, 5, 7);
const pgnCases = [
  [{ name: 'Тёма' }, { id: 'gaaa1', t0: T0, t: T0 + 6e5, c: 'w', e: 800, me: 1050, m: gamesFx[0].slice(0, 2).map(x => x.uci).join(' '), res: 'loss', why: 'resign' }],
  [{ name: 'Аня' }, { id: 'gaaa2', t0: T0, t: T0, c: 'b', e: 1100, me: 900, m: gamesFx[1].slice(0, 61).map(x => x.uci).join(' ') }],
  [{ name: '' }, { id: 'gaaa3', t0: T0 - 864e5, t: T0, c: 'w', e: 600, me: 600, m: gamesFx[2].map(x => x.uci).join(' '), res: 'loss', why: 'mate',
    nm: 'Мой первый {мат}', ds: 'Строка 1\n\nСтрока 2 {в скобках} ' + 'слово '.repeat(14) + '%конец' }],
  [{ name: 'Па"па\\кот: <1>' }, { id: 'gaaa4', t0: T0, t: T0, c: 'b', e: 2600, me: 2600, m: 'e2e4 e7e5', res: 'draw', why: 'repetition', nm: 'Ничья: "тихая"/#1' }],
  [{ name: 'Тёма' }, { id: 'gaaa5', t0: T0, t: T0, c: 'w', e: 900, me: 0, m: '', res: 'win', why: 'material' }],
].map(([pl, g]) => ({ player: pl.name, game: g, pgn: pgnFns.pgnOf(pl, g), file: pgnFns.fileOf(pl, g) }));
const messy = [
  { id: 'gok1', t0: -5, t: 1.6e12, c: 'x', e: 100, me: 9000, m: '  e2e4   e7e5  ', res: 'win', why: 'nonsense', nm: '  a   b  ', ds: ' x \r\n\r\n\r\n\r\ny  \n' },
  { id: 'bad', t0: 1, t: 1, c: 'w', e: 900, me: 900, m: '' },
  { id: 'gok2', t0: 1, t: 2, c: 'b', e: 1234, me: 1300, m: 'e2e4 hello', res: 'maybe', why: 'mate', nm: 'я'.repeat(100) + '   ', ds: 'z'.repeat(1200) },
  { id: 'gok3', t0: 1, t: 2, c: 'w', e: 900, me: 900, m: 'e7e8q a1a2', nm: '   ', ds: '   ' },
];
const cleaned = P._sync.sanitize('p1', { id: 'p1', v: 2, name: 'x', games: messy }).games;
const gamesStore = { pgn: pgnCases, messy, cleaned };

// the openings' data for the app's tests (they have no network): data/index.json and data/openings/*.json
{
  const dst = path.join(ROOT, 'android', 'core', 'src', 'test', 'resources', 'fixtures', 'data');
  fs.mkdirSync(path.join(dst, 'openings'), { recursive: true });
  const idx = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'index.json'), 'utf8'));
  fs.writeFileSync(path.join(dst, 'index.json'), JSON.stringify(Object.assign({}, idx, { books: [] })));
  for (const o of idx.openings) fs.copyFileSync(path.join(ROOT, 'data', o.file), path.join(dst, o.file));
}

const out = path.join(ROOT, 'android', 'core', 'src', 'test', 'resources', 'fixtures', 'chess.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ about: 'made by tools/export-fixtures.js from the site\'s code — do not edit', positions, perft: perfts, rating, weights, lines, drill: drillCases, levels, gameRules, gamesStore }) + '\n');
console.log(`${path.relative(ROOT, out)}: ${positions.length} positions, perft ${perfts.map(p => p.nodes).join(' / ')}, ${(fs.statSync(out).size / 1024).toFixed(0)} KB`);

// Maia-3's view of a position (the npm package maia3-js — the site's games and level page use it): how a position and
// the moves before it become the model's input (tokens 64 × 96: nonzero cells), which of the 4352 outputs are legal
// moves, the masked softmax over made-up outputs, the WDL, the sampling — for the app's own port (core/Maia.kt).
// → fixtures/maia.json (MaiaTest). Needs the devDependencies (maia3-js, chess.js): npm install.
(async () => {
  const { pathToFileURL } = require('url');
  // the package exports no subpaths: its folder among node's module folders (NODE_PATH too)
  const dir = (require.resolve.paths('maia3-js') || []).concat((process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean))
    .map(d => path.join(d, 'maia3-js')).find(d => fs.existsSync(path.join(d, 'package.json')));
  if (!dir) { console.warn('maia.json: no maia3-js (npm install) — skipped'); return; }
  const imp = f => import(pathToFileURL(path.join(dir, 'dist', f)).href);
  const enc = await imp('encoding.js'), hist = await imp('history.js'), mv = await imp('moves.js'), ut = await imp('utils.js');
  const { Chess } = await import(pathToFileURL(path.join(path.dirname(dir), 'chess.js', 'dist', 'esm', 'chess.js')).href);
  const cases = [];
  const add = (fen, priorMoves, k) => {
    const boards = hist.resolveHistory(priorMoves.length ? { fen, priorMoves } : { fen });
    const tokens = enc.buildHistoryTokens(boards), nz = [];
    for (let i = 0; i < tokens.length; i++) if (tokens[i]) nz.push(i);
    const cur = boards[boards.length - 1], mirrored = cur.turn() === 'b', idx = mv.getMoveToIndex();
    const legal = [], mask = new Uint8Array(mv.NUM_MOVES);
    for (const m of cur.moves({ verbose: true })) {
      const uci = `${m.from}${m.to}${m.promotion || ''}`, i = idx.get(mirrored ? ut.mirrorMove(uci) : uci);
      if (i === undefined) continue;
      mask[i] = 1; legal.push([uci, i]);
    }
    // made-up outputs, the same every time; temperature 1 → the masked softmax over them
    const logits = new Float64Array(mv.NUM_MOVES);
    for (let i = 0; i < mv.NUM_MOVES; i++) logits[i] = mask[i] ? Math.sin(i * 0.7 + k) * 4 : -Infinity;
    const probs = ut.softmax(logits, mask);
    const value = [Math.sin(k), Math.cos(k * 1.3), Math.sin(k * 0.4 + 1)], wdl = ut.wdlFromValueLogits(value);
    cases.push({ fen, priorMoves, nonzero: nz, legal, k, probs: legal.map(([u, i]) => probs[i]), value, wdl: [wdl.win, wdl.draw, wdl.loss] });
  };
  // from the random games above: a position every 7 plies, with all the moves before it
  gamesFx.forEach((plies, gi) => {
    const ch = new Chess(), moves = [];
    plies.forEach((p, i) => { ch.move(p.uci.length > 4 ? { from: p.uci.slice(0, 2), to: p.uci.slice(2, 4), promotion: p.uci[4] } : { from: p.uci.slice(0, 2), to: p.uci.slice(2, 4) }); moves.push(p.uci);
      if (i % 7 === 3 && !ch.isGameOver()) add(ch.fen(), moves.slice(), gi * 100 + i); });
  });
  // no moves before: the start, Black to move (mirrored), promotions both ways, castling rights, en passant
  for (const [fen, k] of [[GC.START, 1], ['rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2', 2], ['8/8/8/8/8/8/1p5k/K7 b - - 0 1', 3],
    ['8/1P5k/8/8/8/8/8/K7 w - - 0 1', 4], ['r3k2r/pppqbppp/2np1n2/4p3/2B1P1b1/2NP1N2/PPPBQPPP/R3K2R b KQkq - 6 8', 5],
    ['rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3', 6]]) add(fen, [], k);
  // the sampling: probabilities and a random number → the index picked (top-p 1)
  const probs = [[0.1, 0.6, 0.3], [0.25, 0.25, 0.5], [1], [0.05, 0.05, 0.05, 0.85]];
  const sampling = [];
  for (const p of probs) for (const r of [0, 0.2, 0.5, 0.75, 0.999]) sampling.push({ probs: p, r, i: ut.sampleIndex(p, 1, () => r) });
  const vocab = [0, 1, 7, 8, 63, 64, 795, 4095, 4096, 4097, 4351].map(i => [i, mv.indexToMove(i)]);
  const file = path.join(path.dirname(out), 'maia.json');
  fs.writeFileSync(file, JSON.stringify({ cases, sampling, vocab }));
  console.log(`${path.relative(ROOT, file)}: ${cases.length} positions, ${Math.round(fs.statSync(file).size / 1024)} KB`);
})().catch(e => { console.error('maia.json:', e); process.exitCode = 1; });

// The level by a game (level/search.js — the games with Maia's «Анализировать», the level by all the games): the search
// coarse to fine, the verdict, the curve on the grid, the sum of games — run on the site's own code with a made-up Maia
// (each legal move's share — a bump around a level of its own, from a hash of the position and the move), over the random
// games above; the plies — app/game.js pliesOf. → fixtures/levelsearch.json (LevelSearchTest; Maia itself — MaiaTest).
(async () => {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'level', 'search.js'), 'utf8').replace(/^export /gm, '');
  const L = new Function(src + '\nreturn { MIN, MAX, COARSE, FINE, KEEP, CHUNK, SKIP, search, verdict, onGrid, total, levelOfGame, GRID, curveOf };')();
  const pliesSrc = gameSrc.slice(gameSrc.indexOf('  function pliesOf(rec) {'), gameSrc.indexOf('  let counting = null;'));
  const pliesOf = new Function('ChessCore', 'GameController', 'Progress', pliesSrc + '; return pliesOf;')(CC, GC, { gameMoves: g => (g.m ? g.m.split(' ') : []) });
  const hash = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 1000003; return h; };
  // the made-up Maia: not normalised (the search only reads the share of the move played)
  const share = (fen, u, self, oppo) => { const d = (self - (700 + hash(fen + u) % 1600)) / 350; return (0.02 + 0.9 * Math.exp(-(d * d))) * (0.9 + (oppo % 200) / 2000); };
  let asked = 0;
  const predict = inputs => { asked += inputs.length; return Promise.resolve(inputs.map(q => {
    const s = CC.parseFEN(q.fen);
    return { moves: new Map(CC.legal(s).map(m => [CC.uci(m), share(q.fen, CC.uci(m), q.selfElo, q.oppoElo)])) };
  })); };
  const games = [];
  for (const [gi, e, me, c] of [[0, 800, 1050, 'w'], [1, 1600, 900, 'b'], [2, 2600, 600, 'w'], [3, 1100, 1100, 'b'], [4, 600, 2000, 'w']]) {
    const rec = { m: gamesFx[gi].map(x => x.uci).join(' '), c, e, me };
    const plies = pliesOf(rec), maiaC = c === 'w' ? 'b' : 'w', oppo = { [c]: e, [maiaC]: me };
    asked = 0;
    const res = await L.levelOfGame(predict, plies, oppo, () => {});
    const n = asked;
    const { S } = await L.search(predict, plies.filter(p => p.ply >= L.SKIP), () => L.COARSE, x => oppo[x]);
    games.push({ moves: rec.m, c, e, me, oppo, plies: plies.map(p => ({ ply: p.ply, color: p.color, fen: p.fen, prior: p.prior.length, uci: p.uci })),
      res, asked: n, tried: { w: [...S.w.keys()].sort((a, b) => a - b), b: [...S.b.keys()].sort((a, b) => a - b) } });
  }
  // a short game: too few plies for one side or both
  const short = await L.levelOfGame(predict, pliesOf({ m: 'e2e4 e7e5 g1f3 b8c6 f1c4' }), { w: 900, b: 900 }, () => {});
  const grids = games.flatMap(g => ['w', 'b'].filter(x => g.res[x].n).map(x => g.res[x].grid));
  const file = path.join(ROOT, 'android', 'core', 'src', 'test', 'resources', 'fixtures', 'levelsearch.json');
  fs.writeFileSync(file, JSON.stringify({ grid: L.GRID, games, short, total: L.total(grids), totalOf: grids.length }));
  console.log(`${path.relative(ROOT, file)}: ${games.length} games, ${Math.round(fs.statSync(file).size / 1024)} KB`);
})().catch(e => { console.error('levelsearch.json:', e); process.exitCode = 1; });
