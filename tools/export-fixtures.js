/* tools/export-fixtures.js — reference answers of the site's code for the Android app's tests (docs/ANDROID.md):
   the app's logic must answer exactly as the site's. Run after changing the site's logic or data/:
       node tools/export-fixtures.js
   → android/core/src/test/resources/fixtures/chess.json:
     positions: a sample of real positions (puzzles along their solutions, the openings' trees, special cases)
       with the legal moves (UCI, sorted), the status, and a hash of the FEN after every legal move;
     perft: move-tree sizes of standard test positions;
     rating, weights, lines, drill: Elo and points, puzzle picking, the openings' lines and cards;
     levels: the levels by the puzzle rating (game/levels.js) — of, rapidOf, forStudy. */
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
fs.writeFileSync(out, JSON.stringify({ about: 'made by tools/export-fixtures.js from the site\'s code — do not edit', positions, perft: perfts, rating, weights, lines, drill: drillCases, levels }) + '\n');
console.log(`${path.relative(ROOT, out)}: ${positions.length} positions, perft ${perfts.map(p => p.nodes).join(' / ')}, ${(fs.statSync(out).size / 1024).toFixed(0)} KB`);
