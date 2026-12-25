/* level/mistakes.js — the child's mistakes in a game with Maia, and what kind they are: the same rules as
   tools/maia_mistakes.py (docs/MAIA_LEVEL.md — «Ошибки, которых можно было легко избежать»), for the game viewer
   (app/game.js, «Анализировать»). An ES module, no DOM, no engines of its own:
   - sf(fen) → { score: { cp } | { mate, win }, best: uci | null } — Stockfish (White's side; mate: 0 — already mated);
   - maia(inputs) → [{ moves: Map uci → share, the most common first }] — Maia, inputs [{ fen, priorFens, selfElo, oppoElo }];
   - core — ChessCore (src/core/chess.js): parseFEN, toFEN, findMove, make, status.
   A ply (as app/game.js pliesOf gives it): { ply, color, fen — the position before, prior — up to 7 before it, uci }.

   The rules:
   1. How much a move loses — of the mover's winning chances (Win%, as Lichess), the position before it against the
      position after it; the classes — as the analyser's (src/level/annotate.js CLASSES: 15 / 30 / 60 / 100 / 150 / 300).
   2. A move of the yellow-green class or worse is a mistake by Stockfish. For each, Maia at the level names the moves
      the players of that level play here (the most common, together COVER of all) and Stockfish judges them. A good
      answer is two classes better than the move played: yellow-green — dark green; yellow — light or dark green;
      orange and worse — yellow-green or better.
   3. The good answers played by no more than AVOID of the level — «не ошибка на нашем уровне» (green), no themes.
   4. Else the theme: the good answers of one kind alone played by more than AVOID (only they are kept), checked in this
      order — the first that fits: «зевок фигуры» (Stockfish's best reply to the move takes a piece or a pawn of ours and
      wins material, our best reply does not win it back; the answers — moves of exactly the piece taken there),
      «не поставили мат», «не воспользовались висячей фигурой», «простая материальная
      тактика», «активность фигур (в дебюте)», «неудачное развитие фигур»; none — unclassified (grey, all the good
      answers). A theme by more than RED of the level — red, else yellow.
   The good moves (findGood; tools/maia_successes.py): a dark green move — if the dark green moves (the one played
   counted with them) are played by less than RARE of the level; a light green one — the light and dark green together;
   by less than VERY — «очень» (!!). */

export const AVOID = 0.3, RED = 0.6, COVER = 0.9, OPENING_MOVES = 10;
const K = 0.00368208;
const BOUNDS = [15, 30, 60, 100, 150, 300, Infinity];   // the centipawns each class loses at most (around equality)
const dropOfCp = cp => (cp < Infinity ? 100 * Math.tanh(K * cp / 4) : 100);
const cpOfDrop = d => (d >= 100 ? Infinity : 4 / K * Math.atanh(d / 100));
export const MAXES = BOUNDS.map(dropOfCp);
/** The mark of a mistake on the site: every mistake gets one (the yellow-green ones too). */
export const MARKS = ['', '', '?!', '?!', '?', '?', '??'];
/** The themes (their order — the order of the lists); the words — the site's dictionaries (mkThemes, by index). */
// The numbers are kept (stored and synced: the mistakes' book, the history), so the blunder — added later — is 8, though
// checked and listed first (ORDER).
export const DEV_OPENING = 0, DEV = 1, BAD_DEV = 2, HANGING = 3, TACTIC = 4, MATE = 5, UNCLASSIFIED = 6, NOT_OURS = 7, BLUNDER = 8;
/** The themes in the order of the lists (not «без темы», not «не ошибки на нашем уровне»). */
export const ORDER = [BLUNDER, DEV_OPENING, DEV, BAD_DEV, HANGING, TACTIC, MATE];
export const RARE = 0.3, VERY = 0.1;
/** A good move's mark, by its kind (goodKind): very exact, exact, very good, good. */
export const GOOD_MARKS = ['!!', '!', '!!', '!'];
export const goodKind = g => 2 * g.cls + (g.very ? 0 : 1);

const chances = sc => (sc.mate != null ? (sc.win === 'w' ? 1 : -1) : 2 / (1 + Math.exp(-K * Math.max(-1000, Math.min(1000, sc.cp)))) - 1);
const winPct = sc => 50 + 50 * chances(sc);
/** The Win% points a move of colour c loses: the position before (ref) against the position after. */
export const lossOf = (ref, after, c) => Math.max(0, (c === 'w' ? 1 : -1) * (winPct(ref) - winPct(after)));
export const classOf = loss => MAXES.findIndex(m => loss <= m);
/** What a move loses, told in centipawns: «0», «−96», «−1000+». */
export const lossText = loss => { const cp = cpOfDrop(loss); return cp < 0.5 ? '0' : cp >= 1000 ? '−1000+' : `−${Math.round(cp)}`; };
/** For a move of class k: null — not a mistake; else the most a good answer may lose — two classes better. */
export const goodTo = k => (k < 2 ? null : MAXES[Math.min(k - 2, 2)]);
/** After our move: in how many of our moves (that one counted) we mate by force — or null. */
const mateIn = (sc, c) => (sc.mate != null && sc.win === c ? sc.mate + 1 : null);

const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
/** The material balance for colour c: his pieces minus the opponent's (1, 3, 3, 5, 9). */
function material(state, c) {
  let s = 0;
  for (const p of state.board) if (p) s += VALUES[p.toLowerCase()] * ((p < 'a' ? 'w' : 'b') === c ? 1 : -1);
  return s;
}

/* ---------- the initial squares: a piece or a pawn that has stood there since the start ---------- */
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
function homeSquares(core, state) {
  const start = core.parseFEN(START).board, out = new Set();
  start.forEach((p, i) => { if (p && state.board[i] === p) out.add(i); });
  return out;
}
/** The initial squares kept after a move: whatever leaves or is taken on a square — gone (castling — the rook's too). */
function afterMove(home, m) {
  const out = new Set(home);
  out.delete(m.from); out.delete(m.to);
  if (m.flag === 'k') out.delete(m.to + 1);
  if (m.flag === 'q') out.delete(m.to - 2);
  return out;
}
const fromHome = (state, m, home) => !!state.board[m.from] && home.has(m.from);

/* ---------- the kinds of answers ---------- */
/** A blunder of a piece: the opponent's best reply to move m takes something of ours and is ahead in material than
    before it, and our best reply then does not win it back (by Stockfish). Then the square that piece stood on before
    m (the piece m itself moved — the square it came from), else null. */
async function blunderPiece(core, sf, state, c, m) {
  const before = material(state, c), s1 = core.make(state, m);
  const r1 = (await sf(core.toFEN(s1))).best; if (!r1) return null;
  const m1 = core.findMove(s1, r1); if (!m1) return null;
  const taken = m1.flag === 'e' ? (m1.from & ~7) | (m1.to & 7) : m1.to;
  if (!s1.board[taken]) return null;   // not a capture
  const s2 = core.make(s1, m1);
  if (material(s2, c) >= before) return null;
  const r2 = (await sf(core.toFEN(s2))).best; if (!r2) return null;
  const m2 = core.findMove(s2, r2); if (!m2) return null;
  if (material(core.make(s2, m2), c) >= before) return null;
  return taken === m.to ? m.from : taken;
}
/** The moves (ucis) that win material which stays after the opponent's best reply (by Stockfish). */
async function grabs(core, sf, state, c, ucis) {
  const before = material(state, c), out = new Set();
  await Promise.all(ucis.map(async u => {
    const s1 = core.make(state, core.findMove(state, u));
    if (material(s1, c) <= before) return;
    const r = (await sf(core.toFEN(s1))).best;
    if (!r) { if (core.status(s1) === 'mate') out.add(u); return; }
    const s2 = core.make(s1, core.findMove(s1, r));
    if (material(s2, c) > before) out.add(u);
  }));
  return out;
}
/** The moves of a simple material tactic, by Stockfish's best moves: the move takes nothing, the reply takes nothing,
    our next move wins material — not by taking the very piece that reply has moved — and the reply does not win it
    back. Map uci → the line [the move, the reply, our next move] (ucis). */
async function tactics(core, sf, state, c, ucis) {
  const before = material(state, c), out = new Map();
  await Promise.all(ucis.map(async u => {
    let s = core.make(state, core.findMove(state, u));
    if (material(s, c) !== before) return;
    const line = [u];
    let reply = null;   // the opponent's reply (step 0)
    for (let step = 0; step < 3; step++) {   // the opponent's reply, our next move, the opponent's reply
      const r = (await sf(core.toFEN(s))).best;
      if (!r) return;   // mate or stalemate on the way — another story
      const m = core.findMove(s, r);
      if (!m) return;
      if (step === 0) reply = m;
      if (step === 1) {   // our winning move must not take the piece the opponent has just moved
        const taken = m.flag === 'e' ? (m.from & ~7) | (m.to & 7) : m.to;
        if (taken === reply.to) return;
      }
      s = core.make(s, m);
      const mat = material(s, c);
      if (step === 0 ? mat !== before : mat <= before) return;
      line.push(r);
    }
    out.set(u, line.slice(0, 3));
  }));
  return out;
}

/* ---------- the game ---------- */
/** The child's mistakes in a game: [{ ply, uci, cls, loss, theme, share, avoid, pPlayed, col: 'g'|'y'|'r'|'n',
    alts: [{ uci, p, cls, loss, dev, grab, tactic: [ucis] | null, mate: n | null }] }], in the order of the game.
    onTick(f) — how far, 0…1. */
export async function findMistakes({ core, sf, maia, plies, colour, level, oppo, onTick }) {
  const tick = onTick || (() => {});
  if (!plies.length) return [];
  const mine = [];
  let home = homeSquares(core, core.parseFEN(plies[0].fen));
  for (const p of plies) {
    const state = core.parseFEN(p.fen), m = core.findMove(state, p.uci);
    if (!m) break;
    if (p.color === colour) mine.push({ p, state, m, home, after: core.toFEN(core.make(state, m)) });
    home = afterMove(home, m);
  }
  // 1. the moves played (≈ half of the work)
  let done = 0;
  const all = mine.length * 2;
  const evs = await Promise.all(mine.flatMap(x => [x.p.fen, x.after]).map(f => sf(f).then(r => { tick(0.5 * ++done / all); return r.score; })));
  const bad = [];
  mine.forEach((x, i) => {
    x.ref = evs[2 * i]; x.aft = evs[2 * i + 1];
    x.loss = lossOf(x.ref, x.aft, colour); x.cls = classOf(x.loss);
    if (goodTo(x.cls) != null) bad.push(x);
  });
  if (!bad.length) { tick(1); return []; }
  // 2. Maia at the level; 3. Stockfish on the moves expected
  const res = await maia(bad.map(x => ({ fen: x.p.fen, priorFens: x.p.prior, selfElo: level, oppoElo: oppo || level })));
  bad.forEach((x, i) => {
    let cum = 0;
    x.exp = [];
    for (const [u, q] of res[i].moves) { if (cum >= COVER) break; x.exp.push([u, q]); cum += q; }
  });
  const kids = bad.flatMap(x => x.exp.filter(([u]) => u !== x.p.uci).map(([u]) => core.toFEN(core.make(x.state, core.findMove(x.state, u)))));
  done = 0;
  const kidEv = new Map();
  await Promise.all([...new Set(kids)].map(f => sf(f).then(r => { kidEv.set(f, r.score); tick(0.5 + 0.4 * ++done / Math.max(1, kids.length)); })));
  // 4. the good answers, the themes
  const out = [];
  for (const x of bad) {
    const lim = goodTo(x.cls), good = [];
    for (const [u, q] of x.exp) {
      if (u === x.p.uci) continue;
      const sc = kidEv.get(core.toFEN(core.make(x.state, core.findMove(x.state, u)))), l = lossOf(x.ref, sc, colour);
      if (l <= lim) good.push({ uci: u, p: q, cls: classOf(l), loss: l, sc });
    }
    const avoid = good.reduce((a, g) => a + g.p, 0);
    const pPlayed = (x.exp.find(([u]) => u === x.p.uci) || [])[1] ?? null;
    for (const g of good) g.dev = fromHome(x.state, core.findMove(x.state, g.uci), x.home);
    let theme = NOT_OURS, alts = good;
    if (avoid > AVOID) {
      // a kind counts unless the move played is of that kind itself
      const grab = (await grabs(core, sf, x.state, colour, [x.p.uci])).size ? new Set()
        : await grabs(core, sf, x.state, colour, good.map(g => g.uci));
      const tac = (await tactics(core, sf, x.state, colour, [x.p.uci])).size ? new Map()
        : await tactics(core, sf, x.state, colour, good.filter(g => !grab.has(g.uci)).map(g => g.uci));
      const mates = mateIn(x.aft, colour) ? new Map() : new Map(good.filter(g => mateIn(g.sc, colour)).map(g => [g.uci, mateIn(g.sc, colour)]));
      const sq = await blunderPiece(core, sf, x.state, colour, x.m);
      for (const g of good) {
        g.grab = grab.has(g.uci); g.tactic = tac.get(g.uci) || null; g.mate = mates.get(g.uci) || null;
        g.save = sq != null && core.findMove(x.state, g.uci).from === sq;
      }
      const share = lst => lst.reduce((a, g) => a + g.p, 0);
      theme = UNCLASSIFIED;
      for (const [th, has] of [[BLUNDER, g => g.save], [MATE, g => g.mate], [HANGING, g => g.grab], [TACTIC, g => g.tactic]]) {
        const lst = good.filter(has);
        if (share(lst) > AVOID) { theme = th; alts = lst; break; }
      }
      if (theme === UNCLASSIFIED) {
        const dev = good.filter(g => g.dev);
        if (share(dev) > AVOID) {
          theme = !fromHome(x.state, x.m, x.home) ? (Math.floor(x.p.ply / 2) + 1 <= OPENING_MOVES ? DEV_OPENING : DEV) : BAD_DEV;
          alts = dev;
        }
      }
    }
    const share = alts.reduce((a, g) => a + g.p, 0);
    const col = theme === NOT_OURS ? 'g' : theme === UNCLASSIFIED ? 'n' : share > RED ? 'r' : 'y';
    out.push({ ply: x.p.ply, uci: x.p.uci, cls: x.cls, loss: x.loss, theme, share, avoid, pPlayed, col,
      alts: alts.map(g => ({ uci: g.uci, p: g.p, cls: g.cls, loss: g.loss, dev: !!g.dev, grab: !!g.grab, tactic: g.tactic || null, mate: g.mate || null, save: !!g.save })) });
  }
  tick(1);
  return out;
}

/** The child's good moves in a game: [{ ply, uci, cls: 0 | 1, loss, share, very, pPlayed }], in the order of the game —
    a dark (0) or light (1) green move whose as good moves (it counted) the level plays less than RARE; very — less than
    VERY. The moves of the level are judged most common first, only until it is clear (the same answer as judging them
    all). onTick(f) — how far, 0…1. */
export async function findGood({ core, sf, maia, plies, colour, level, oppo, onTick }) {
  const tick = onTick || (() => {});
  const mine = [];
  for (const p of plies) {
    const state = core.parseFEN(p.fen), m = core.findMove(state, p.uci);
    if (!m) break;
    if (p.color === colour) mine.push({ p, state, after: core.toFEN(core.make(state, m)) });
  }
  if (!mine.length) { tick(1); return []; }
  let done = 0;
  const all = mine.length * 2;
  const evs = await Promise.all(mine.flatMap(x => [x.p.fen, x.after]).map(f => sf(f).then(r => { tick(0.3 * ++done / all); return r.score; })));
  const cand = [];
  mine.forEach((x, i) => {
    x.ref = evs[2 * i]; x.loss = lossOf(x.ref, evs[2 * i + 1], colour); x.cls = classOf(x.loss);
    if (x.cls <= 1) cand.push(x);
  });
  if (!cand.length) { tick(1); return []; }
  const res = await maia(cand.map(x => ({ fen: x.p.fen, priorFens: x.p.prior, selfElo: level, oppoElo: oppo || level })));
  done = 0;
  const out = await Promise.all(cand.map(async (x, i) => {
    const exp = [];
    let cum = 0;
    for (const [u, q] of res[i].moves) { if (cum >= COVER) break; exp.push([u, q]); cum += q; }
    const pPlayed = (exp.find(([u]) => u === x.p.uci) || [])[1] ?? null;
    let good = pPlayed || 0, rest = exp.reduce((a, [u, q]) => a + (u === x.p.uci ? 0 : q), 0);
    for (const [u, q] of exp) {
      if (good >= RARE || good + rest < VERY || (good >= VERY && good + rest < RARE)) break;   // clear already
      if (u === x.p.uci) continue;
      const sc = (await sf(core.toFEN(core.make(x.state, core.findMove(x.state, u))))).score;
      if (classOf(lossOf(x.ref, sc, colour)) <= x.cls) good += q;
      rest -= q;
    }
    tick(0.3 + 0.7 * ++done / cand.length);
    return good < RARE ? { ply: x.p.ply, uci: x.p.uci, cls: x.cls, loss: x.loss, share: good, very: good < VERY, pPlayed } : null;
  }));
  tick(1);
  return out.filter(Boolean);
}
