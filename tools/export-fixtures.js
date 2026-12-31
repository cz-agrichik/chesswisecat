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
  of: [], study: [], game: [],
};
for (let r = -100; r <= 3200; r += 5) { const o = Lv.of(r); levels.of.push({ r, id: o.level.id, next: o.next ? o.next.id : null, phase: o.phase, toNext: o.toNext, rapid: Lv.rapidOf(r) }); }
for (let rapid = 400; rapid <= 2700; rapid += 25) for (const round of ['down', 'up']) levels.study.push({ rapid, round, id: Lv.forStudy(rapid, round).id });
// the game rating's level (the «Мои игры» card): every 5 points from below the floor to above Maia's top
for (let r = 50; r <= 3000; r += 5) { const o = Lv.ofGame(r); levels.game.push({ r, id: o.level.id, next: o.next ? o.next.id : null, phase: o.phase, toNext: o.toNext }); }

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
// pgnOf / fileOf use the helpers at the top of game.js (a game played elsewhere — outer, its opponent — oppName,
// «с Opp1 (1480)» — vsLabel): taken from there too, so they are the site's own
const helpers = ['outer', 'oppName', 'vsLabel'].map(n => {
  const m = new RegExp(`^  const ${n} = .*$`, 'm').exec(gameSrc);
  if (!m) throw new Error(`game.js: no helper ${n} for pgnOf`);
  return m[0];
}).join('\n');
const pgnSrc = gameSrc.slice(gameSrc.indexOf('  function pgnOf(pl, g) {'), gameSrc.indexOf('  function download(pl, g) {'));
const WORDS = { appName: () => 'Учёный Кот-Шахматист', gamesVs: n => `Майя ${n}`, gameYou: () => 'Ты:', outerOpp: () => 'соперник',
  outerVs: (o, r) => `с ${o}${r ? ` (${r})` : ''}` };
const pgnFns = new Function('ChessCore', 'GameController', 'Progress', 'T', helpers + '\n' + pgnSrc + '; return { pgnOf, fileOf, vsLabel };')(
  CC, GC, { gameMoves: g => (g.m ? g.m.split(' ') : []), isOuterGame: P.isOuterGame }, { t: (k, ...a) => WORDS[k](...a) });
const T0 = Date.UTC(2026, 11, 20, 18, 5, 7);
const pgnCases = [
  [{ name: 'Тёма' }, { id: 'gaaa1', t0: T0, t: T0 + 6e5, c: 'w', e: 800, me: 1050, m: gamesFx[0].slice(0, 2).map(x => x.uci).join(' '), res: 'loss', why: 'resign' }],
  [{ name: 'Аня' }, { id: 'gaaa2', t0: T0, t: T0, c: 'b', e: 1100, me: 900, m: gamesFx[1].slice(0, 61).map(x => x.uci).join(' ') }],
  [{ name: '' }, { id: 'gaaa3', t0: T0 - 864e5, t: T0, c: 'w', e: 600, me: 600, m: gamesFx[2].map(x => x.uci).join(' '), res: 'loss', why: 'mate',
    nm: 'Мой первый {мат}', ds: 'Строка 1\n\nСтрока 2 {в скобках} ' + 'слово '.repeat(14) + '%конец' }],
  [{ name: 'Па"па\\кот: <1>' }, { id: 'gaaa4', t0: T0, t: T0, c: 'b', e: 2600, me: 2600, m: 'e2e4 e7e5', res: 'draw', why: 'repetition', nm: 'Ничья: "тихая"/#1' }],
  [{ name: 'Тёма' }, { id: 'gaaa5', t0: T0, t: T0, c: 'w', e: 900, me: 0, m: '', res: 'win', why: 'material' }],
  // played elsewhere («В мои игры», v141): the opponent by name, both Elo as written, the game on Lichess / Chess.com
  [{ name: 'Тёма' }, { id: 'g_mjx1abc', t0: T0, t: T0, c: 'b', e: 1500, me: 1100, m: gamesFx[3].slice(0, 40).map(x => x.uci).join(' '), res: 'win', why: 'time',
    op: 'Opp1', oe: 1480, ye: 1103, src: 'lichess:AbCd1234' }],
  [{ name: 'Аня' }, { id: 'g_mjx2abc', t0: T0, t: T0, c: 'w', e: 1500, me: 900, m: 'e2e4 e7e5 g1f3', res: 'draw', why: 'agreed',
    op: 'Чужой "игрок"', ye: 950, src: 'chesscom:daily:123456789', nm: 'Турнир' }],
  [{ name: 'Тёма' }, { id: 'g_mjx3abc', t0: T0, t: T0, c: 'w', e: 1500, me: 1000, m: 'e2e4', res: 'loss', why: 'resign', src: 'chesscom:live:42', oe: 1200 }],
  [{ name: 'Тёма' }, { id: 'g_mjx4abc', t0: T0, t: T0, c: 'b', e: 1500, me: 1000, m: '', res: 'loss', why: 'mate', src: 'pgn' }],
].map(([pl, g]) => ({ player: pl.name, game: g, event: `${WORDS.appName()}: ${pgnFns.vsLabel(g)}`, pgn: pgnFns.pgnOf(pl, g), file: pgnFns.fileOf(pl, g) }));
const messy = [
  { id: 'gok1', t0: -5, t: 1.6e12, c: 'x', e: 100, me: 9000, m: '  e2e4   e7e5  ', res: 'win', why: 'nonsense', nm: '  a   b  ', ds: ' x \r\n\r\n\r\n\r\ny  \n' },
  { id: 'bad', t0: 1, t: 1, c: 'w', e: 900, me: 900, m: '' },
  { id: 'gok2', t0: 1, t: 2, c: 'b', e: 1234, me: 1300, m: 'e2e4 hello', res: 'maybe', why: 'mate', nm: 'я'.repeat(100) + '   ', ds: 'z'.repeat(1200) },
  { id: 'gok3', t0: 1, t: 2, c: 'w', e: 900, me: 900, m: 'e7e8q a1a2', nm: '   ', ds: '   ' },
  // played elsewhere: the name one line of at most 60, the Elo 1…4000, where from — only the known shapes; time / agreed kept
  { id: 'g_x1', t0: 1, t: 2, c: 'w', e: 1480, me: 1100, m: 'e2e4', res: 'loss', why: 'time', op: '  Opp   One  ' + 'x'.repeat(80), oe: 4500, ye: -3, src: 'lichess:short' },
  { id: 'g_x2', t0: 1, t: 2, c: 'b', e: 1500, me: 1500, m: '', res: 'draw', why: 'agreed', op: '   ', oe: 1, ye: 4000, src: 'chesscom:live:12345' },
  { id: 'g_x3', t0: 1, t: 2, c: 'w', e: 900, me: 900, m: '', res: 'win', why: 'time', op: 'B', src: 'chesscom:daily:1234567890123456' },
  { id: 'g_x4', t0: 1, t: 2, c: 'w', e: 900, me: 900, m: '', res: 'win', why: 'time', src: 'pgn' },
  { id: 'gok4', t0: 1, t: 2, c: 'w', e: 900, me: 900, m: '', res: 'draw', why: 'agreed' },
];
const cleaned = P._sync.sanitize('p1', { id: 'p1', v: 2, name: 'x', games: messy }).games;
// the game rating (progress.js settleRated, v124): one rated game ended → the rating after (Elo against Maia's level,
// K 40, floor 100); several — in the list's order, a game still going stays, one no longer there goes
const ratingCases = [];
for (const before of [100, 150, 600, 1000, 1500, 2600]) for (const e of [600, 800, 1500, 2600]) for (const res of ['win', 'draw', 'loss']) {
  const p = P._sync.sanitize('p1', { id: 'p1', v: 2, name: 'x', gameRating: before, ratedGames: ['gaaa1'],
    games: [{ id: 'gaaa1', t0: 1, t: 2, c: 'w', e, me: 600, m: '', res, why: res === 'draw' ? 'repetition' : 'mate' }] });
  const ch = P.settleRated(p);
  ratingCases.push({ before, e, res, after: p.gameRating, changes: ch.length, left: p.ratedGames });
}
const severalGames = [
  { id: 'gbbb3', t0: 3, t: 3, c: 'w', e: 900, me: 800, m: 'e2e4' },
  { id: 'gbbb2', t0: 2, t: 2, c: 'b', e: 1200, me: 800, m: '', res: 'win', why: 'resign' },
  { id: 'gbbb1', t0: 1, t: 1, c: 'w', e: 600, me: 800, m: '', res: 'loss', why: 'mate' }];
const several = P._sync.sanitize('p1', { id: 'p1', v: 2, name: 'x', gameRating: 800, ratedGames: ['gbbb3', 'gbbb2', 'gnone', 'gbbb1'], games: severalGames });
const severalChanges = P.settleRated(several);
const gameRating = { cases: ratingCases, several: { games: severalGames, rated: ['gbbb3', 'gbbb2', 'gnone', 'gbbb1'], start: 800,
  changes: severalChanges, after: several.gameRating, left: several.ratedGames }, levels: [50, 600, 624, 625, 1337, 2600, 3000].map(r => [r, P.gameLevel({ gameRating: r })]) };
// a player's book marks, flow's weight, game rating, rated games as read (sanitize, v114 / v115 / v124)
const extrasMessy = [
  { id: 'p2', v: 2, name: 'y', books: Object.assign({ b1: 'p', b2: 'off', b3: 'maybe', ['k'.repeat(50)]: 'p' }, Object.fromEntries(Array.from({ length: 205 }, (_, i) => ['x' + i, 'off']))),
    bookFlow: 11, gameRating: 50, ratedGames: ['gaaa1', 'bad', 'g_ok1'].concat(Array.from({ length: 25 }, (_, i) => 'gr' + i)) },
  { id: 'p3', v: 2, name: 'z', bookFlow: -1, gameRating: 3000 },
  { id: 'p4', v: 2, name: 'z', bookFlow: 0, gameRating: 100, books: {} },
  { id: 'p5', v: 2, name: 'z', bookFlow: 7 },
];
const extras = extrasMessy.map(v => { const c = P._sync.sanitize(v.id, v); return { messy: v, books: c.books, bookFlow: c.bookFlow, gameRating: c.gameRating, ratedGames: c.ratedGames }; });
// «Ошибки» (progress.js cleanMbook, v143): the book as read — a bad item left out, each id once (the first), newest
// first, at most 400 (v156: the aside folders' 6, 7 — kept; idle 9 — not; v157: of the analysis before 10 — not, ulv of a 7); the shares of mistakes in lessons (mistakeShare — the openings' shares, else 0)
const MF = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', MF0 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2';
const mbookMessy = [
  { id: 'gaaa1:4', gid: 'gaaa1', ply: 4, fen0: MF0, opp: 'b8c6', fen: MF, uci: 'f1c4', cls: 4, theme: 8, col: 'r', alts: ['d2d4', 'xx', 'b1c3', 5], lv: 800, t: 30, n: 2, ok: 1, lrn: 1, s: 'clean', last: 99, extra: 'a newer field', v: 10 },
  { id: 'gaaa1:4', gid: 'gaaa1', ply: 4, fen: MF, uci: 'f1c4', theme: 8, t: 31, v: 10 },
  { id: 'gaaa2:0', gid: 'gaaa2', ply: 0, fen0: null, opp: 'e7e5', fen: MF, uci: 'e2e4', cls: 9, theme: '0', col: 'z', alts: 'no', lv: 5000, t: 50, n: -2, s: 'maybe', v: 10 },
  { id: 'gaaa3:7', gid: 'gaaa3', ply: 7, fen0: 'bad fen', opp: 'e7e5', fen: MF, uci: 'e2e4', cls: 2, theme: 3, t: 40, v: 10 },
  { id: 'gaaa4:1', gid: 'gaaa4', fen: MF, uci: 'e2e4', theme: 6, t: 1, v: 10 },
  { id: 'gaab1:3', gid: 'gaab1', fen: MF, uci: 'e2e4', theme: 7, col: 'g', t: 2, v: 10, ulv: 1200 },
  { id: 'gaab2:3', gid: 'gaab2', fen: MF, uci: 'e2e4', theme: 9, col: 'i', t: 3, v: 10 },
  { id: 'gbbb5:1', gid: 'gaaa4', fen: MF, uci: 'e2e4', theme: 8, t: 1, v: 10 },
  { id: 'gaaa6:2', gid: 'gaaa6', fen: 'nonsense', uci: 'e2e4', theme: 8, t: 1, v: 10 },
  { id: 'gaaa7:2', gid: 'gaaa7', fen: MF, uci: 'e2e9', theme: 8, t: 1, v: 10 },
  { id: 'gaaa8:2', gid: 'gaaa8', fen: MF, uci: 'e2e4', t: 1, v: 10 },
  { id: 'gaaa9:2', gid: 'gaaa9', fen: MF, uci: 'e2e4', theme: null, t: 60, alts: ['g1f3', 'g1f3'], v: 10 },
  { id: 'g_out1:5', gid: 'g_out1', ply: 5, fen0: MF0, opp: 'b8c6', fen: MF, uci: 'd2d4', cls: 6, theme: 5, col: 'y', alts: [], t: 45, lrn: 3, n: 4, ok: 3, s: 'mistakes', v: 10 },
  { id: 'gold1:4', gid: 'gold1', ply: 4, fen: MF, uci: 'f1c4', theme: 3, t: 70, v: 9 },
  { id: 'gold2:4', gid: 'gold2', ply: 4, fen: MF, uci: 'f1c4', theme: 3, t: 71 },
  'junk', null, 7,
];
const mbookBig = Array.from({ length: 405 }, (_, i) => ({ id: `gbig${i}:1`, gid: `gbig${i}`, ply: 1, fen: MF, uci: 'e2e4', theme: 8, t: i, v: 10 }));
const mbook = {
  messy: mbookMessy, cleaned: P._sync.sanitize('p6', { id: 'p6', v: 2, name: 'm', mbook: mbookMessy }).mbook,
  bigFirst: P._sync.sanitize('p7', { id: 'p7', v: 2, name: 'm', mbook: mbookBig }).mbook.map(x => x.id),
  shares: [0, 20, 28, 36, 50, 100, 15, -5, 101].map(x => [x, P._sync.sanitize('p8', { id: 'p8', v: 2, name: 'm', mistakeShare: x }).mistakeShare]),
};
const gamesStore = { pgn: pgnCases, messy, cleaned, rating: gameRating, extras, mbook };

// How much a move loses by Stockfish and its class (level/mistakes.js: lossOf, classOf, goodTo, MAXES, lossText — the
// judge of «Ошибки» and of the analysis): every pair of judgements below, for either colour → sfRules (SfTest)
const sfRules = (() => {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'level', 'mistakes.js'), 'utf8').replace(/^export /gm, '');
  const M = new Function(src + '\nreturn { MAXES, lossOf, classOf, goodTo, lossText, cpOfDrop };')();
  const scores = [-1500, -1000, -600, -300, -150, -61, -15, 0, 9, 45, 99, 150, 299, 700, 1000, 1400].map(cp => ({ cp }))
    .concat([{ mate: 0, win: 'w' }, { mate: 0, win: 'b' }, { mate: 3, win: 'w' }, { mate: 1, win: 'b' }]);
  const cases = [];
  for (const ref of scores) for (const after of scores) for (const c of ['w', 'b']) {
    const loss = M.lossOf(ref, after, c), cls = M.classOf(loss);
    cases.push({ ref, after, c, loss, cls, goodTo: M.goodTo(cls), text: M.lossText(loss) });
  }
  return { maxes: M.MAXES.map(x => (Number.isFinite(x) ? x : null)), cases, cpOfDrop: [0, 1, 5, 20, 49.5, 80, 99.9].map(d => [d, M.cpOfDrop(d)]) };
})();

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
fs.writeFileSync(out, JSON.stringify({ about: 'made by tools/export-fixtures.js from the site\'s code — do not edit', positions, perft: perfts, rating, weights, lines, drill: drillCases, levels, gameRules, gamesStore, sfRules }) + '\n');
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

// The analysis of a game (level/mistakes.js — «Анализировать»: the mistakes, their kinds and good answers, the good
// moves, the tricky ones; «Разобрать подробнее»): the site's own code on the random games above with a made-up
// Stockfish and a made-up Maia — the app's MistakeFinderTest asks its port with the very same ones. → fixtures/analysis.json
// The made-up Stockfish: a mate in one if there is one, else the biggest capture (first in UCI order), else a move by the
// position's hash; the judgement — White's material + the capture for the side to move + a little by the hash. The
// made-up Maia: each legal move a bump around a level of its own (by the hash of the position and the move), a capture
// much more (by what it takes), normalised, the most common first — so the answers of every kind come up. Both use the
// same hash as the level search above. The made-up deeper Stockfish (deep, v156): each move — the made-up judgement of
// the position after it, a centipawn one moved by the hash of the position and the move (±40), so the check matters.
// The made-up two best moves (top, v161): the made-up Stockfish's move and judgement, then the first other legal move in
// UCI order, 0…199 centipawns worse for the side to move by the hash (a mate first — from the material), so about half
// the unclassified mistakes become «недооценили ответ соперника».
// The tricky moves first, their plies not judged as mistakes (as app/game.js countMistakes).
(async () => {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'level', 'mistakes.js'), 'utf8').replace(/^export /gm, '');
  const M = new Function(src + '\nreturn { findMistakes, findGood, findTricky, investigate };')();
  const pliesSrc = gameSrc.slice(gameSrc.indexOf('  function pliesOf(rec) {'), gameSrc.indexOf('  /* ---- the child\'s mistakes in a game'));
  const pliesOf = new Function('ChessCore', 'GameController', 'Progress', pliesSrc + '; return pliesOf;')(CC, GC, { gameMoves: g => (g.m ? g.m.split(' ') : []) });
  const hash = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 1000003; return h; };
  const VAL = { p: 100, n: 300, b: 300, r: 500, q: 900, k: 0 };
  const byUci = st => CC.legal(st).map(m => [CC.uci(m), m]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const matW = st => st.board.reduce((a, pc) => a + (pc ? VAL[pc.toLowerCase()] * (pc < 'a' ? 1 : -1) : 0), 0);
  let asks = 0;
  const sf = fen => {
    asks++;
    const st = CC.parseFEN(fen), status = CC.status(st);
    if (status === 'mate') return Promise.resolve({ score: { mate: 0, win: st.turn === 'w' ? 'b' : 'w' }, best: null });
    if (status === 'stalemate') return Promise.resolve({ score: { cp: 0 }, best: null });
    const legal = byUci(st), h = hash(fen);
    let best = null, bestV = 0;
    for (const [u, m] of legal) {
      if (CC.status(CC.make(st, m)) === 'mate') return Promise.resolve({ score: { mate: 1, win: st.turn }, best: u });
      const t = m.flag === 'e' ? 'p' : st.board[m.to], v = t ? VAL[t.toLowerCase()] : 0;
      if (v > bestV) { bestV = v; best = u; }
    }
    if (!best) best = legal[h % legal.length][0];
    return Promise.resolve({ score: { cp: matW(st) + (st.turn === 'w' ? 1 : -1) * bestV + (h % 41) - 20 }, best });
  };
  const maia = inputs => Promise.resolve(inputs.map(q => {
    const st = CC.parseFEN(q.fen);
    const w = byUci(st).map(([u, m]) => {
      const d = (q.selfElo - (700 + hash(q.fen + u) % 1600)) / 350, t = m.flag === 'e' ? 'p' : st.board[m.to];
      return [u, 0.02 + Math.exp(-(d * d)) + 0.001 * (q.priorFens.length + q.oppoElo % 7) + (t ? 1 + VAL[t.toLowerCase()] / 100 : 0)];
    });
    const t = w.reduce((a, x) => a + x[1], 0);
    return { moves: new Map(w.map(([u, v]) => [u, v / t]).sort((a, b) => b[1] - a[1])) };
  }));
  const deep = async (fen, ucis) => {
    const st = CC.parseFEN(fen), out = new Map();
    for (const u of ucis) {
      const sc = (await sf(CC.toFEN(CC.make(st, CC.findMove(st, u))))).score;
      out.set(u, sc.mate != null ? sc : { cp: sc.cp + hash(fen + '|' + u) % 81 - 40 });
    }
    return out;
  };
  const top = async fen => {
    const st = CC.parseFEN(fen), legal = byUci(st);
    if (legal.length < 2) return [];
    const r = await sf(fen), s = st.turn === 'w' ? 1 : -1, best = r.best || legal[0][0];
    const second = legal.find(([u]) => u !== best)[0];
    return [{ uci: best, score: r.score }, { uci: second, score: { cp: (r.score.mate != null ? matW(st) : r.score.cp) - s * (hash(fen + '|top') % 200) } }];
  };
  const runs = [];
  for (const [gi, n, colour, level, oppo] of [[0, 90, 'w', 800], [0, 90, 'b', 1200, 1500], [1, 120, 'b', 600], [2, 70, 'w', 2500], [3, 160, 'w', 1000], [4, 100, 'b', 1800]]) {
    const moves = gamesFx[gi].slice(0, n).map(x => x.uci), plies = pliesOf({ m: moves.join(' ') });
    const args = { core: CC, sf, maia, plies, colour, level, oppo };
    const tr = await M.findTricky(args);
    runs.push({ moves, colour, level, oppo: oppo || null, x: await M.findMistakes(Object.assign({ deep, top, skip: tr.map(t => t.ply) }, args)), ok: await M.findGood(args), tr });
  }
  const looks = [];
  for (const [gi, k, level] of [[0, 10, 800], [1, 33, 1500], [2, 51, 600], [3, 20, 2600]]) {
    const plies = pliesOf({ m: gamesFx[gi].map(x => x.uci).join(' ') }), p = plies[k];
    looks.push({ fen: p.fen, prior: p.prior, level, played: p.uci, out: await M.investigate({ core: CC, sf, maia, fen: p.fen, prior: p.prior, level, played: p.uci }) });
  }
  // a game's mistakes into the book «Ошибки» (app/mistakes.js addGame): the first run's, into a book with this game's
  // mistakes of an earlier analysis (how they went — kept; one not a mistake any more — gone) and another game's
  const mkSrc = fs.readFileSync(path.join(ROOT, 'src', 'app', 'mistakes.js'), 'utf8');
  const bookSrc = mkSrc.slice(mkSrc.indexOf('  /* ---------- the book ---------- */'), mkSrc.indexOf('  /** Games analysed before the book'));
  const NOW = 1798450000000;
  const B = new Function('ChessCore', 'Progress', 'GameController', 'START', 'MKBOOK_KEY', 'Date', bookSrc + '; return { addGame, removeGame };')(
    CC, P, GC, GC.START, 'chesswisecat.mistakebook.v1', { now: () => NOW });
  const r0 = runs[0], gid = 'gfx0', fensOf = ms => { let s = CC.parseFEN(GC.START); const f = [CC.toFEN(s)]; for (const u of ms) { s = CC.make(s, CC.findMove(s, u)); f.push(CC.toFEN(s)); } return f; };
  const f0 = fensOf(r0.moves), themed = r0.x.filter(e => [8, 0, 1, 2, 3, 4, 5, 11].includes(e.theme));   // (6, 7 go in too, v156 — the aside folders)
  const item = (g, ply, extra) => Object.assign({ id: `${g}:${ply}`, gid: g, ply, fen0: ply ? f0[ply - 1] : null, opp: ply ? r0.moves[ply - 1] : null, fen: f0[ply],
    uci: r0.moves[ply], cls: 3, theme: 1, col: 'y', alts: [], lv: 800, t: NOW - 5e8, n: 0, ok: 0, lrn: 0, s: null, last: 0, v: 10 }, extra);
  const before = [item(gid, themed[0].ply, { n: 3, ok: 2, lrn: 2, s: 'clean', last: NOW - 1e6, t: NOW - 9e8 }), item(gid, themed[1].ply, { n: 1, s: 'shown', last: NOW - 2e6 }),
    item(gid, 1, { theme: 3 }), item('gother1', 4, { t: NOW - 1e8 }), item('gother1', 6, { t: NOW + 1e8 }), item('gother2', 4, { v: 9 }),
    item(gid, themed[2].ply, { theme: 10, n: 2, lrn: 1 })];   // an appeal won (v159): stays in «Обжалованные» through a new analysis
  const pl = { id: 'p1', mbook: P._sync.sanitize('p1', { id: 'p1', v: 2, name: 'm', mbook: before }).mbook };
  B.addGame(pl, { id: gid, m: r0.moves.join(' ') }, r0.x, 800, 10);
  const book = { before, gid, moves: r0.moves, x: r0.x, lv: 800, now: NOW, after: pl.mbook };
  const file = path.join(ROOT, 'android', 'core', 'src', 'test', 'resources', 'fixtures', 'analysis.json');
  fs.writeFileSync(file, JSON.stringify({ runs, looks, book }));
  const n = k => runs.reduce((a, r) => a + r[k].length, 0);
  console.log(`${path.relative(ROOT, file)}: ${n('x')} mistakes, ${n('ok')} good, ${n('tr')} tricky, ${looks.length} looks; ${asks} judgements, ${Math.round(fs.statSync(file).size / 1024)} KB`);
})().catch(e => { console.error('analysis.json:', e); process.exitCode = 1; });

// «Анализ партии» (app/game.js, v139…v141): reading a PGN (readPgn — a file of several games, the tags, the comments,
// the variations, the NAGs, the move numbers; a game from a position of its own or with a move that can't be — bad),
// a game read → the record kept (impRec; its id and when — made here), how a game from elsewhere ended (whyOf), the
// nicknames (cleanNicks), «В мои игры» (outerFrom → Progress.addOuterGame) — the site's own code → fixtures/imports.json
(() => {
  const src = gameSrc.slice(gameSrc.indexOf('  /** A file\'s text → its games'), gameSrc.indexOf('  /** Into «Анализ партии»: the records'));
  const why = gameSrc.slice(gameSrc.indexOf('  function whyOf(rec) {'), gameSrc.indexOf('  /** v140 kept the games moved'));
  const F = new Function('ChessCore', 'GameController', 'Progress', 'importsSave', 'importsOf', 'mistakesOf', 'levelsOf', 'mistakesSave', 'levelsSave', 'fresh', 'App',
    src + why + '; return { readPgn, impRec, whyOf, outerFrom };')(CC, GC, P, () => {}, () => [], () => null, () => ({}), () => {}, () => {}, () => false, {});
  const NB = '\u00a0';
  const texts = [
    '\uFEFF[Event "Club \\"Spring\\" cup"]\r\n[Site "?"]\r\n[Date "2024.03.09"]\r\n[White "Tema"]\r\n[Black "Opp One"]\r\n[Result "1-0"]\r\n[WhiteElo "1480"]\r\n[BlackElo "1350"]\r\n\r\n' +
      '1. e4 {best by test} e5 2. Nf3 Nc6 (2... d6 3. d4 (3. Bc4) exd4) 3. Bc4 Bc5?! 4. c3 $1 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Bd2 Bxd2+ 8. Nbxd2 d5 9. exd5 Nxd5 10. Qb3 Nce7 11. O-O O-O 12. Rfe1 c6 1-0\r\n\r\n' +
      '[Event "?"]\n[White "Opp Two"]\n[Black "Tema"]\n[Result "0-1"]\n[Termination "Time forfeit"]\n\n1.d4 d5 2.c4 e6 3.Nc3 Nf6 4.Bg5 Be7 5.e3 0-0 6.Nf3 h6 7.Bh4 b6 ; a line comment\n8.cxd5 Nxd5 9.Bxe7 Qxe7 0-1\n\n' +
      '[Event "Scholar"]\n[White "Tema"]\n[Black "Kid"]\n[Result "1-0"]\n[Date "2024.13.40"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6?? 4. Qxf7# 1-0\n\n' +
      '[Event "From a position"]\n[SetUp "1"]\n[FEN "8/8/8/8/8/8/8/K6k w - - 0 1"]\n[Result "*"]\n\n1. Kb1 *\n\n' +
      '[Event "Broken"]\n[White "A"]\n[Black "B"]\n[Result "*"]\n\n1. e4 e5 2. Ke3 *\n\n' +
      `[Event "Draw"]\n[White "Tema"]\n[Black "Opp${NB}Three"]\n[Result "1/2-1/2"]\n\n1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be2!? e5 1/2-1/2\n`,
    '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 *',
    'just some words, no game',
    `[Event "Rated blitz game"]\n[Site "https://lichess.org/AbCdEfGh"]\n[White "tema2015"]\n[Black "someone"]\n[Result "0-1"]\n[WhiteElo "1500"]\n[BlackElo "?"]\n[Termination "Normal"]\n\n` +
      '1. f3 { [%clk 0:03:00] } e5 { [%clk 0:03:00] } 2. g4 { [%clk 0:02:58] } Qh4# { [%clk 0:02:57] } 0-1\n',
  ];
  const NOW = 1798450000000;
  const reads = texts.map(t => { const r = F.readPgn(t); return { text: t, games: r.games, bad: r.bad }; });
  const recs = [], whys = [], outers = [];
  reads.forEach(r => r.games.forEach((g, i) => {
    for (const c of [null, 'w', 'b']) { const x = F.impRec(g, c, NOW, i); delete x.id; recs.push({ g, c, i, rec: x }); }
    const rec = F.impRec(g, null, NOW, i); rec.id = `itest${i}`;   // its own id is random: one of the fixture's
    whys.push({ m: rec.m, R: rec.R, pgn: rec.pgn, why: F.whyOf(rec) });
    for (const c of ['w', 'b']) {
      const pl = { id: 'p1', name: 'Tema', gameRating: 820, games: [{ id: 'gold1', t0: 1, t: NOW - 1e10, c: 'w', e: 900, me: 800, m: 'e2e4', res: 'win', why: 'resign' }, { id: 'gnow1', t0: NOW, t: NOW, c: 'b', e: 700, me: 800, m: 'e2e4' }] };
      const out = F.outerFrom(pl, rec, c);
      outers.push({ rec, c, games: pl.games.map(x => Object.assign({}, x, { id: x.id.startsWith('g_') ? 'NEW' : x.id })), got: !!out });
    }
  }));
  const nicks = [[' Tema  2015 , tema 2015;Kid_Chess\nkid_chess, , x'], ['a'.repeat(50)], Array.from({ length: 12 }, (_, i) => `n${i}`)].map(v => [v, P.cleanNicks(v.length === 1 && typeof v[0] === 'string' ? v[0] : v)]);
  const file = path.join(ROOT, 'android', 'core', 'src', 'test', 'resources', 'fixtures', 'imports.json');
  fs.writeFileSync(file, JSON.stringify({ now: NOW, reads, recs, whys, outers, nicks }));
  console.log(`${path.relative(ROOT, file)}: ${reads.reduce((a, r) => a + r.games.length, 0)} games read, ${reads.reduce((a, r) => a + r.bad, 0)} bad, ${outers.length} moved`);
})();

// «Партии с Lichess / Chess.com» (app/game.js SITES, v142…v144): the site's own code on canned answers — the addresses
// asked (in order, with the Accept header), the player read, each page (the games as the picker shows them, the end),
// and the games picked as «Анализ партии» keeps them → fixtures/sites.json (core Sites, SitesTest).
(async () => {
  const sitesSrc = gameSrc.slice(gameSrc.indexOf('  const PICK_PAGE = 20;'), gameSrc.indexOf('  /** The games of a login on a site:'));
  const impSrc = gameSrc.slice(gameSrc.indexOf('  /** A file\'s text → its games'), gameSrc.indexOf('  /** Into «Анализ партии»: the records'));
  const calls = [], responses = {};
  const fetchFake = async (url, opts) => {
    calls.push({ url, accept: (opts && opts.headers && opts.headers.Accept) || null });
    const r = responses[url] || { status: 404, body: '' };
    return { status: r.status, ok: r.status >= 200 && r.status < 300, json: async () => JSON.parse(r.body), text: async () => r.body };
  };
  const F = new Function('fetch', 'ChessCore', 'GameController', 'Progress', 'localStorage', sitesSrc + impSrc + '; return { SITES, PICK_PAGE, readPgn, impRec };')(
    fetchFake, CC, GC, P, { getItem: () => null, setItem: () => {} });
  const LI = 'https://lichess.org', CCOM = 'https://api.chess.com/pub';
  const SANS = ['e4 e5 Nf3 Nc6 Bc4 Nf6 d4 exd4 O-O Nxe4', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5', 'f3 e5 g4 Qh4#'];
  const text = (s, clk) => s.split(' ').map((m, i) => (i % 2 ? (clk ? `${(i + 1) / 2}... ` : '') : `${i / 2 + 1}. `) + m + (clk ? ` {[%clk 0:0${9 - (i % 5)}:5${i % 10}.${i % 3}]}` : '')).join(' ');
  const T0 = 1798300000000, set = (url, body, status = 200) => { responses[url] = { status, body: typeof body === 'string' ? body : JSON.stringify(body) }; };
  // Lichess: TemaChess — 20 games on the first page (some not for us), 5 on the second (and a broken line), 2 of blitz
  set(`${LI}/api/user/TemaChess`, { id: 'temachess', username: 'TemaChess', count: { all: 57 }, perfs: { bullet: { games: 3 }, blitz: { games: 40 }, rapid: { games: 14 }, classical: { games: 0 } } });
  set(`${LI}/api/user/closed1`, { id: 'closed1', username: 'closed1', disabled: true });
  set(`${LI}/api/user/broken`, 'oops', 500);
  const liGame = (i, o = {}) => {
    const s = SANS[i % 4], temaW = i % 5 !== 0 && i !== 14, R = o.winner === undefined ? (i % 3 ? 'white' : 'black') : o.winner;
    const tema = { user: { name: 'TemaChess', id: 'temachess' }, rating: 1480 + i }, opp = o.ai ? { aiLevel: 3 } : { user: { name: `Opp${i}`, id: `opp${i}` }, ...(o.noR ? {} : { rating: 1400 + 10 * i }) };
    const players = temaW ? { white: tema, black: opp } : { white: opp, black: tema };
    const res = R === 'white' ? '1-0' : R === 'black' ? '0-1' : '1/2-1/2';
    const g = { id: `li${String(i).padStart(6, '0')}`, createdAt: T0 - i * 3600000 - (o.page2 ? 1e9 : 0), variant: o.variant || 'standard', speed: o.speed || (i % 2 ? 'blitz' : 'rapid'),
      status: o.status || (s.endsWith('#') ? 'mate' : 'resign'), players, moves: o.moves !== undefined ? o.moves : s,
      pgn: `[Event "Rated game"]\n[Site "https://lichess.org/li${i}"]\n[Date "2026.12.2${i % 8}"]\n[White "${temaW ? 'TemaChess' : `Opp${i}`}"]\n[Black "${temaW ? `Opp${i}` : 'TemaChess'}"]\n[Result "${res}"]\n\n${text(s, true)} ${res}\n` };
    if (R) g.winner = R;
    if (!o.noClock) g.clock = o.clock || { initial: i % 2 ? 180 : 600, increment: i % 2 ? 2 : 0, totalTime: 0 };
    if (!o.noOpening) g.opening = { eco: 'C50', name: `Opening ${i}`, ply: 4 };
    return g;
  };
  const special = { 3: { variant: 'chess960' }, 4: { status: 'aborted' }, 6: { moves: '' }, 7: { ai: true }, 8: { winner: null }, 9: { clock: { initial: 15, increment: 0 }, speed: 'ultraBullet' },
    10: { noClock: true, speed: 'correspondence' }, 11: { noR: true }, 12: { noOpening: true }, 13: { status: 'noStart' }, 14: { winner: 'white' } };
  const li1 = Array.from({ length: 20 }, (_, i) => liGame(i, special[i]));
  const li2 = Array.from({ length: 5 }, (_, i) => liGame(20 + i, { page2: true }));
  const perfAll = ['ultraBullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence'].join(',');
  const liUrl = (perf, until) => { const q = new URLSearchParams({ max: 20, moves: 'true', pgnInJson: 'true', opening: 'true', perfType: perf }); if (until) q.set('until', String(until)); return `${LI}/api/games/user/TemaChess?${q}`; };
  set(liUrl(perfAll), li1.map(g => JSON.stringify(g)).join('\n') + '\n');
  set(liUrl(perfAll, li1[19].createdAt - 1), [...li2.slice(0, 2).map(g => JSON.stringify(g)), '{broken', ...li2.slice(2).map(g => JSON.stringify(g))].join('\n'));
  set(liUrl('blitz'), [liGame(30, { speed: 'blitz' }), liGame(31, { speed: 'blitz', winner: null })].map(g => JSON.stringify(g)).join('\n'));
  // Chess.com: Tema_Kid — three months (the newest first), some not for us; a closed one, a gone one, a broken one
  set(`${CCOM}/player/tema_kid`, { username: 'tema_kid', url: 'https://www.chess.com/member/Tema%5FKid', status: 'basic' });
  set(`${CCOM}/player/tema_kid/stats`, { chess_rapid: { record: { win: 5, loss: 3, draw: 1 } }, chess_blitz: { record: { win: 10, loss: 12, draw: 2 } }, chess_daily: { record: { win: 1, loss: 0, draw: 0 } } });
  const months = ['2026/10', '2026/11', '2026/12'].map(m => `${CCOM}/player/tema_kid/games/${m}`);
  set(`${CCOM}/player/tema_kid/games/archives`, { archives: months });
  set(`${CCOM}/player/shut`, { username: 'shut', status: 'closed:fair_play_violations' });
  set(`${CCOM}/player/gone`, '', 410);
  set(`${CCOM}/player/err1`, 'oops', 500);
  const DRAWS = ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'], LOSS = ['resigned', 'checkmated', 'timeout', 'abandoned'];
  const ECO = ['Italian-Game-Two-Knights-Defense', 'Kings-Pawn-Opening-1...e5', 'Queen%27s-Gambit-Declined-Normal-Defense', 'Sicilian-Defense-Open-Najdorf-Variation-6.Be2'];
  const ccGame = (m, j, o = {}) => {
    const k = m * 100 + j, s = SANS[k % 4], temaW = (k % 3) !== 1, how = k % 4;
    const tema = { username: 'Tema_Kid', rating: 1200 + k }, opp = { username: `Rival${k}`, rating: 1100 + k };
    const [wr, br] = how === 0 ? ['win', LOSS[k % 4]] : how === 1 ? [LOSS[k % 4], 'win'] : [DRAWS[k % 6], DRAWS[k % 6]];
    const white = { ...(temaW ? tema : opp), result: wr }, black = { ...(temaW ? opp : tema), result: br };
    const res = wr === 'win' ? '1-0' : br === 'win' ? '0-1' : '1/2-1/2';
    const daily = o.daily;
    const g = { url: o.noUrl ? undefined : `https://www.chess.com/game/${daily ? 'daily' : 'live'}/${1000000 + k}`,
      pgn: o.noPgn ? undefined : `[Event "Live Chess"]\n[Site "Chess.com"]\n[Date "2026.12.01"]\n[White "${white.username}"]\n[Black "${black.username}"]\n[Result "${res}"]\n${o.setup ? '[SetUp "1"]\n[FEN "8/8/8/8/8/8/8/K6k w - - 0 1"]\n' : ''}[ECO "C50"]\n[ECOUrl "https://www.chess.com/openings/${ECO[k % 4]}"]\n[TimeControl "600"]\n\n${text(s, true)} ${res}\n`,
      time_control: daily ? '1/86400' : k % 2 ? '180+2' : '600', end_time: 1798000000 - m * 2600000 - ((j * 7) % 12) * 3600, rules: o.rules || 'chess',
      time_class: daily ? 'daily' : k % 2 ? 'blitz' : 'rapid', white, black };
    return g;
  };
  const ccSpecial = { 2: { rules: 'chess960' }, 3: { setup: true }, 4: { noPgn: true }, 5: { noUrl: true }, 6: { daily: true } };
  set(months[2], { games: Array.from({ length: 12 }, (_, j) => ccGame(0, j, ccSpecial[j])) });
  set(months[1], { games: Array.from({ length: 15 }, (_, j) => ccGame(1, j)) });
  set(months[0], { games: Array.from({ length: 4 }, (_, j) => ccGame(2, j)) });
  // the steps: a player, then pages (a new speed — from the start)
  const steps = [];
  const norm = g => ({ id: g.id, src: g.src, t: g.t, me: g.me, opp: String(g.opp), oppR: String(g.oppR), speed: String(g.speed || ''), clock: g.clock, res: g.res, n: g.n,
    opening: g.opening || '', pgn: g.pgn, W: g.W, B: g.B, WE: g.WE, BE: g.BE, R: g.R });
  const NOW = 1798450000000;
  for (const [site, login, pages] of [['li', 'TemaChess', ['', '', 'blitz']], ['li', 'nobody', []], ['li', 'closed1', []], ['li', 'broken', []],
    ['cc', 'Tema_Kid', ['', '', 'rapid', 'rapid']], ['cc', 'shut', []], ['cc', 'gone', []], ['cc', 'err1', []]]) {
    const S = F.SITES[site];
    calls.length = 0;
    let user = null, err = null;
    try { user = await S.user(login); } catch (e) { err = e.message; }
    steps.push({ site, op: 'user', login, calls: calls.slice(), err,
      user: user && { id: user.id, name: user.name, total: user.total, n: Object.fromEntries(S.perfs.map(k => [k, user.n(k)])), months: user.months || [] } });
    if (!user) continue;
    let st = null;
    for (const perf of pages) {
      if (!st || st.perf !== perf) st = { perf, cur: null, end: false };
      calls.length = 0;
      const gs = await S.page(user, st);
      // the games picked → «Анализ партии» (as sitePick's «Открыть выбранные»: the newest first)
      const opened = gs.slice().sort((a, b) => b.t - a.t).map((g, i) => {
        const r = F.readPgn(g.pgn).games[0]; if (!r) return null;
        const x = F.impRec(r, g.me, NOW, i, { t0: g.t, src: g.src, nm: '', W: g.W, B: g.B, WE: g.WE, BE: g.BE, R: g.R }); delete x.id; return x;
      });
      steps.push({ site, op: 'page', perf, calls: calls.slice(), games: gs.map(norm), end: st.end, opened });
    }
  }
  const file = path.join(ROOT, 'android', 'core', 'src', 'test', 'resources', 'fixtures', 'sites.json');
  fs.writeFileSync(file, JSON.stringify({ now: NOW, page: F.PICK_PAGE, responses, steps }));
  console.log(`${path.relative(ROOT, file)}: ${steps.filter(s => s.op === 'page').reduce((a, s) => a + s.games.length, 0)} games on ${steps.filter(s => s.op === 'page').length} pages, ${steps.filter(s => s.op === 'user').length} players`);
})().catch(e => { console.error('sites:', e); process.exitCode = 1; });
