/* level/mistakes.js — the child's mistakes in a game with Maia, and what kind they are: the same rules as
   tools/maia_mistakes.py (docs/MAIA_LEVEL.md — «Ошибки, которых можно было легко избежать»), for the game viewer
   (app/game.js, «Анализировать»). An ES module, no DOM, no engines of its own:
   - sf(fen) → { score: { cp } | { mate, win }, best: uci | null } — Stockfish (White's side; mate: 0 — already mated);
   - deep(fen, ucis) → Map uci → score — a deeper Stockfish on those moves of a position, side by side (one search, ≈ 2 s:
     engines.js deep), each the judgement of the position after it (as sf of it would say); optional — none, no check;
   - maia(inputs) → [{ moves: Map uci → share, the most common first }] — Maia, inputs [{ fen, priorFens, selfElo, oppoElo }];
   - top(fen) → [{ uci, score }] — Stockfish's two best moves of a position, the best first (engines.js top; v161);
     optional — none, no «недооценили ответ соперника»;
   - core — ChessCore (src/core/chess.js): parseFEN, toFEN, findMove, make, status.
   A ply (as app/game.js pliesOf gives it): { ply, color, fen — the position before, prior — up to 7 before it, uci }.

   The rules:
   1. How much a move loses — of the mover's winning chances (Win%, as Lichess), the position before it against the
      position after it; the classes by the centipawns lost: 15 / 30 / 60 / 100 / 150 / 300 (MAXES; as on Lichess, by the winning chances).
   2. A move of the yellow-green class or worse is a mistake by Stockfish — unless it is Stockfish's best move there
      (its «loss» is only two judgements apart). Where the position after Stockfish's best move is judged worse for us
      than the position before it, the moves are measured against that one (a position is worth no more than its best
      move shows). For each, Maia at the level names the moves the players of that level
      play here (the most common, together COVER of all; Stockfish's best one too, with its own share, if it is rarer)
      and Stockfish judges them. A good answer is two classes better than the move played: yellow-green — dark green;
      yellow — light or dark green; orange and worse — yellow-green or better; Stockfish's best move — always (exact).
   2a. Still IDLE centipawns or more for us after it (a mate for us too) — «праздная ошибка» (green): won so much it does
      not matter; not looked at further (no Maia, no themes).
   2b. A tricky move (findTricky — the caller passes their plies: skip) is no mistake at all: it beats Stockfish's best
      move in its own way (v156).
   2c. Each mistake checked by a deeper Stockfish (deep, v156): the move played, the moves the level plays that pass as
      good answers and Stockfish's best one — judged again side by side; the position's worth — the best of them. No
      longer a mistake by that (or the deep best itself) — gone; still IDLE for us — idle; else its class and the good
      answers — by the deep judgements (a move not judged deeply is not a good answer).
   3. The good answers played by no more than AVOID of the level — «не ошибка на нашем уровне» (green), no themes.
   4. Else the theme: the good answers of one kind alone played by more than AVOID (only they are kept), checked in this
      order — the first that fits: «зевок фигуры» (Stockfish's best reply to the move takes a piece or a pawn of ours and
      wins material, our best reply does not win it back; the answers — moves of exactly the piece taken there),
      «не поставили мат», «не воспользовались висячей фигурой», «простая материальная
      тактика», «активность фигур (в дебюте)», «неудачное развитие фигур»; then (v161) «недооценили ответ соперника»:
      after the move Stockfish's best reply beats its second best by more than REPLY_CP centipawns (for the opponent,
      within ±1000, a mate — ±1000) — there was one strong answer the move did not see (the answers — all the good
      ones); none — unclassified (grey, all the good answers). A theme by more than RED of the level — red, else yellow.
      Development (v156): the answers — moves of a piece (not a pawn: the king — castling — is a piece) from the square
      it has stood on since the start; the move played a pawn's (even from its own square) or not from the start at all —
      «активность фигур» (too little developed), a piece's from the start — «неудачное развитие».
   The good moves (findGood; tools/maia_successes.py): a dark green move — if the dark green moves (the one played
   counted with them) are played by less than RARE of the level; a light green one — the light and dark green together;
   by less than VERY — «очень» (!!). Not where it was too good anyway: the average move of the level there (levelMean)
   gives IDLE_CP or more.
   The tricky moves (findTricky; the same tool): the move played B is not Stockfish's best A, yet after the opponent's
   common replies (Maia at the level, up to COVER, each by Stockfish) B gives on average at least TRICK_CP more than its
   own judgement by Stockfish (the opponent often goes wrong here) and at least BEAT_CP more than A on average (so it is
   the best one after all) — centipawns for us within ±1000, a mate — ±1000. Not where it was too good anyway (as above). */

export const AVOID = 0.3, RED = 0.6, COVER = 0.9, OPENING_MOVES = 10;
const K = 0.00368208;
const BOUNDS = [15, 30, 60, 100, 150, 300, Infinity];   // the centipawns each class loses at most (around equality)
const dropOfCp = cp => (cp < Infinity ? 100 * Math.tanh(K * cp / 4) : 100);
export const cpOfDrop = d => (d >= 100 ? Infinity : 4 / K * Math.atanh(d / 100));
export const MAXES = BOUNDS.map(dropOfCp);
/** The mark of a mistake on the site: every mistake gets one (the yellow-green ones too). */
export const MARKS = ['', '', '?!', '?!', '?', '?', '??'];
/** The themes (their order — the order of the lists); the words — the site's dictionaries (mkThemes, by index). */
// The numbers are kept (stored and synced: the mistakes' book, the history), so the blunder — added later — is 8, though
// checked and listed first (ORDER).
// 10 — «Обжалованные» (the book's own folder: app/mistakes.js), never given here; 11 — «недооценили ответ соперника» (v161)
export const DEV_OPENING = 0, DEV = 1, BAD_DEV = 2, HANGING = 3, TACTIC = 4, MATE = 5, UNCLASSIFIED = 6, NOT_OURS = 7, BLUNDER = 8, IDLE = 9,
  MISSED_REPLY = 11;
/** «Недооценили ответ соперника»: the best reply beats the second best by more than this (centipawns). */
export const REPLY_CP = 100;
/** Stockfish's two best (top) of the opponent `opp`: the best beats the second by more than REPLY_CP — the one reply
    («недооценили ответ соперника»; the page's «Лучший ответ соперника» marks it «!», v163). */
export const onlyReply = (r, opp) => !!(r && r.length >= 2 && cpOf(r[0].score, opp) - cpOf(r[1].score, opp) > REPLY_CP);
export const IDLE_CP = 600;   // «праздная ошибка»: still +6 pawns or more after it
/** The themes in the order of the lists (not «без темы», not «не ошибки на нашем уровне»). */
export const ORDER = [BLUNDER, DEV_OPENING, DEV, BAD_DEV, HANGING, TACTIC, MATE, MISSED_REPLY];
export const RARE = 0.3, VERY = 0.1, TRICK_CP = 60, BEAT_CP = 10;
/** «Не ошибка на нашем уровне»: tried again at the level + UP_STEP, + 2·UP_STEP… up to UP_TOP. */
export const UP_STEP = 200, UP_TOP = 2600;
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
/** A judgement in centipawns for colour c (a mate for him — +Infinity, against him — −Infinity). */
const cpFor = (sc, c) => (c === 'w' ? 1 : -1) * (sc.mate != null ? (sc.win === 'w' ? Infinity : -Infinity) : sc.cp);
/** A judgement in centipawns for colour c within ±1000 (a mate — ±1000): what averages are taken of. */
const cpOf = (sc, c) => (c === 'w' ? 1 : -1) * (sc.mate != null ? (sc.win === 'w' ? 1000 : -1000) : Math.max(-1000, Math.min(1000, sc.cp)));
/** The moves looked at in a position: the most common up to COVER, and Stockfish's best move too, with its own share,
    if the level plays it more rarely (else a position where only the best move holds would say «0% find a good move»,
    while «Разобрать подробнее» shows it): [[uci, share]]. */
function withBest(moves, ...extra) {   // extra: Stockfish's best move; for a good move — the move played too
  const exp = cut(moves), all = new Map(moves);
  for (const e of extra) if (e && !exp.some(([u]) => u === e) && all.get(e) != null) exp.push([e, all.get(e)]);
  return exp;
}
/** The most common moves (Maia's list) up to COVER: [[uci, share]]. */
function cut(moves) {
  const exp = [];
  let cum = 0;
  for (const [u, q] of moves) { if (cum >= COVER) break; exp.push([u, q]); cum += q; }
  return exp;
}
/** The average of Stockfish's judgements (cpOf for colour c) after the moves exp ([[uci, share]]) in state, weighted. */
async function meanOf(core, sf, state, exp, c) {
  const vals = await Promise.all(exp.map(async ([u, q]) => [q, cpOf((await sf(core.toFEN(core.make(state, core.findMove(state, u))))).score, c)]));
  const total = vals.reduce((a, [q]) => a + q, 0);
  return total ? vals.reduce((a, [q, v]) => a + q * v, 0) / total : 0;
}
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
/** A developing move: a piece (not a pawn) from the square it has stood on since the start (v156: pawns are not). */
const developing = (state, m, home) => fromHome(state, m, home) && state.board[m.from].toLowerCase() !== 'p';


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
    skip — the plies not judged (the tricky moves: findTricky); deep — the deeper check (2c; none — not checked).
    onTick(f) — how far, 0…1. */
export async function findMistakes({ core, sf, maia, deep, top, plies, colour, level, oppo, skip, onTick }) {
  const tick = onTick || (() => {});
  const skipped = new Set(skip || []);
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
  const evs = await Promise.all(mine.flatMap(x => [x.p.fen, x.after]).map(f => sf(f).then(r => { tick(0.5 * ++done / all); return r; })));
  const bad = [], idle = [];
  mine.forEach((x, i) => { x.ref = evs[2 * i].score; x.aft = evs[2 * i + 1].score; x.best = evs[2 * i].best; });
  // the position is worth no more than its best move shows: where the position after Stockfish's best move is judged
  // worse for us than the position before it, the moves are measured against that (the same footing — positions after
  // a move), else a move as good as the best one would «lose» only by the judgements being apart
  const cand = mine.filter(x => goodTo(classOf(lossOf(x.ref, x.aft, colour))) != null && x.best && x.p.uci !== x.best && core.findMove(x.state, x.best));
  await Promise.all(cand.map(async x => {
    const b = (await sf(core.toFEN(core.make(x.state, core.findMove(x.state, x.best))))).score;
    if (lossOf(x.ref, b, colour) > 0) x.ref = b;
  }));
  for (const x of mine) {
    x.loss = lossOf(x.ref, x.aft, colour); x.cls = classOf(x.loss);
    // Stockfish's best move is not a mistake: a «loss» there is only the judgements of two positions apart
    // a tricky move — no mistake at all (2b)
    if (goodTo(x.cls) != null && x.p.uci !== x.best && !skipped.has(x.p.ply)) (cpFor(x.aft, colour) >= IDLE_CP ? idle : bad).push(x);
  }
  const idles = idle.map(x => ({ ply: x.p.ply, uci: x.p.uci, cls: x.cls, loss: x.loss, theme: IDLE, share: 0, avoid: 0, pPlayed: null, col: 'i', alts: [] }));
  if (!bad.length) { tick(1); return idles; }
  // 2. Maia at the level; 3. Stockfish on the moves expected
  const res = await maia(bad.map(x => ({ fen: x.p.fen, priorFens: x.p.prior, selfElo: level, oppoElo: oppo || level })));
  bad.forEach((x, i) => { x.exp = withBest(res[i].moves, x.best); });
  const kids = bad.flatMap(x => x.exp.filter(([u]) => u !== x.p.uci).map(([u]) => core.toFEN(core.make(x.state, core.findMove(x.state, u)))));
  done = 0;
  const kidEv = new Map();
  await Promise.all([...new Set(kids)].map(f => sf(f).then(r => { kidEv.set(f, r.score); tick(0.5 + 0.2 * ++done / Math.max(1, kids.length)); })));
  for (const x of bad) {   // each move looked at: its judgement (the deep one, if 2c gives it)
    x.ev = new Map(x.exp.filter(([u]) => u !== x.p.uci).map(([u]) => [u, kidEv.get(core.toFEN(core.make(x.state, core.findMove(x.state, u))))]));
  }
  // 2c. the deeper check: the move played, the moves that pass as good answers, the best — side by side
  if (deep) {
    done = 0;
    await Promise.all(bad.map(async x => {
      const lim = goodTo(x.cls);
      const ucis = [...new Set([x.p.uci, x.best, ...x.exp.filter(([u]) => u !== x.p.uci && (u === x.best || lossOf(x.ref, x.ev.get(u), colour) <= lim)).map(([u]) => u)])].filter(Boolean);
      const d = await deep(x.p.fen, ucis);
      tick(0.7 + 0.2 * ++done / bad.length);
      if (!d || !d.get(x.p.uci)) return;   // no deep answer for the move played: as it was
      let ref = null, best = null;   // the best of them (the first of equals: the move played as good as the best — no mistake)
      for (const u of ucis) { const sc = d.get(u); if (sc && (!ref || lossOf(sc, ref, colour) > 0)) { ref = sc; best = u; } }
      x.ref = ref; x.aft = d.get(x.p.uci); x.best = best;
      x.loss = lossOf(x.ref, x.aft, colour); x.cls = classOf(x.loss);
      x.ev = new Map(ucis.filter(u => u !== x.p.uci && (d.get(u) || x.ev.get(u))).map(u => [u, d.get(u) || x.ev.get(u)]));   // the rest — not good answers (4)
      x.deep = true;
      x.gone = goodTo(x.cls) == null || x.p.uci === x.best;
      if (!x.gone && cpFor(x.aft, colour) >= IDLE_CP) { x.gone = true; idle.push(x); }
    }));
    bad.splice(0, bad.length, ...bad.filter(x => !x.gone));
  }
  idles.splice(0, idles.length, ...idle.map(x => ({ ply: x.p.ply, uci: x.p.uci, cls: x.cls, loss: x.loss, theme: IDLE, share: 0, avoid: 0, pPlayed: null, col: 'i', alts: [] })));
  // 4. the good answers, the themes
  const out = [];
  for (const x of bad) {
    const lim = goodTo(x.cls), good = [];
    for (const [u, q] of x.exp) {
      if (u === x.p.uci || !x.ev.has(u)) continue;
      const sc = x.ev.get(u), l = lossOf(x.ref, sc, colour);
      if (l <= lim || u === x.best) good.push({ uci: u, p: q, cls: u === x.best ? 0 : classOf(l), loss: l, sc });   // the best — exact
    }
    const avoid = good.reduce((a, g) => a + g.p, 0);
    const pPlayed = (x.exp.find(([u]) => u === x.p.uci) || [])[1] ?? null;
    for (const g of good) g.dev = developing(x.state, core.findMove(x.state, g.uci), x.home);   // a piece from its square (v156: not a pawn)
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
          // the move played: a piece from the start — developed, but not that one; a pawn (even from its square) or not
          // from the start — too little developed (v156)
          theme = !developing(x.state, x.m, x.home) ? (Math.floor(x.p.ply / 2) + 1 <= OPENING_MOVES ? DEV_OPENING : DEV) : BAD_DEV;
          alts = dev;
        }
      }
      if (theme === UNCLASSIFIED && top) {
        // «недооценили ответ соперника» (v161): one reply far above the rest — the move did not see it
        const r = await top(x.after), opp = colour === 'w' ? 'b' : 'w';
        if (onlyReply(r, opp)) theme = MISSED_REPLY;
      }
    }
    const share = alts.reduce((a, g) => a + g.p, 0);
    const col = theme === NOT_OURS ? 'g' : theme === UNCLASSIFIED ? 'n' : share > RED ? 'r' : 'y';
    out.push({ ply: x.p.ply, uci: x.p.uci, cls: x.cls, loss: x.loss, theme, share, avoid, pPlayed, col,
      alts: alts.map(g => ({ uci: g.uci, p: g.p, cls: g.cls, loss: g.loss, dev: !!g.dev, grab: !!g.grab, tactic: g.tactic || null, mate: g.mate || null, save: !!g.save })) });
  }
  // 5. not a mistake at our level: at which level it becomes one — +UP_STEP at a time, up to UP_TOP (Maia there, its
  //    moves by Stockfish, the good answers as above): up = { lv (null — not even at UP_TOP), share, alts — there }
  let left = out.map((o, i) => [o, bad[i]]).filter(([o]) => o.theme === NOT_OURS);
  for (let L = level + UP_STEP; left.length; L += UP_STEP) {
    const lv = Math.min(L, UP_TOP), next = [];
    // both sides at that level — as «Разобрать подробнее» (investigate) asks Maia, so the two give the same numbers
    const r = await maia(left.map(([, x]) => ({ fen: x.p.fen, priorFens: x.p.prior, selfElo: lv, oppoElo: lv })));
    await Promise.all(left.map(async ([o, x], i) => {
      const lim = goodTo(x.cls);
      const good = (await Promise.all(withBest(r[i].moves, x.best).filter(([u]) => u !== x.p.uci).map(async ([u, q]) => {
        // judged as in 4 where it was (deeply, if 2c judged it), else by Stockfish
        const l = lossOf(x.ref, (x.deep ? x.ev.get(u) : null) || (await sf(core.toFEN(core.make(x.state, core.findMove(x.state, u))))).score, colour);
        return l <= lim || u === x.best ? { uci: u, p: q, cls: u === x.best ? 0 : classOf(l), loss: l } : null;
      }))).filter(Boolean);
      const share = good.reduce((a, g) => a + g.p, 0);
      if (share > AVOID || lv >= UP_TOP) o.up = { lv: share > AVOID ? lv : null, share, alts: good };
      else next.push([o, x]);
    }));
    tick(0.9 + 0.1 * Math.min(1, (lv - level) / Math.max(1, UP_TOP - level)));
    left = next;
    if (lv >= UP_TOP) break;
  }
  tick(1);
  return out.concat(idles).sort((a, b) => a.ply - b.ply);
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
    const exp = withBest(res[i].moves, (await sf(x.p.fen)).best, x.p.uci);   // the move played — its own share, not «0%»
    x.exp = exp;
    const pPlayed = (exp.find(([u]) => u === x.p.uci) || [])[1] ?? null;
    let good = pPlayed || 0, rest = exp.reduce((a, [u, q]) => a + (u === x.p.uci ? 0 : q), 0);
    for (const [u, q] of exp) {
      if (good >= RARE || good + rest < VERY || (good >= VERY && good + rest < RARE)) break;   // clear already
      if (u === x.p.uci) continue;
      const sc = (await sf(core.toFEN(core.make(x.state, core.findMove(x.state, u))))).score;
      if (classOf(lossOf(x.ref, sc, colour)) <= x.cls) good += q;
      rest -= q;
    }
    let found = null;
    if (good < RARE) {   // the average move of the level here: too good anyway — not a good move to mark
      const mean = await meanOf(core, sf, x.state, exp, colour);
      if (mean < IDLE_CP) found = { ply: x.p.ply, uci: x.p.uci, cls: x.cls, loss: x.loss, share: good, very: good < VERY, pPlayed, mean, playedCp: cpOf(evs[2 * mine.indexOf(x) + 1], colour) };
    }
    tick(0.3 + 0.7 * ++done / cand.length);
    return found;
  }));
  tick(1);
  return out.filter(Boolean);
}

/** The child's tricky moves in a game: [{ ply, uci, best, objA, objB, avgA, avgB, gain, mean, replies: [[uci, share, cp]]
    — the most common 4 after B }], in the order of the game. onTick(f) — how far, 0…1. */
export async function findTricky({ core, sf, maia, plies, colour, level, oppo, onTick }) {
  const tick = onTick || (() => {});
  const mine = [];
  for (const p of plies) {
    const state = core.parseFEN(p.fen), m = core.findMove(state, p.uci);
    if (!m) break;
    if (p.color === colour) mine.push({ p, state });
  }
  const refs = await Promise.all(mine.map(x => sf(x.p.fen)));
  const cand = mine.filter((x, i) => { x.best = refs[i].best; return x.best && x.best !== x.p.uci && core.findMove(x.state, x.best); });
  if (!cand.length) { tick(1); return []; }
  // the positions after A and after B (the opponent to move): his common replies there, each by Stockfish
  const slots = cand.flatMap(x => [x.best, x.p.uci].map(u => {
    const s = core.make(x.state, core.findMove(x.state, u)), st = core.status(s);
    return { x, s, fen: core.toFEN(s), over: st === 'mate' || st === 'stalemate' };
  }));
  let done = 0;
  /** Some slots judged: Stockfish there, Maia's common replies, each by Stockfish, their average. */
  const judge = async (list, from, to) => {
    const ask = list.filter(sl => !sl.over);
    const res = ask.length ? await maia(ask.map(sl => ({ fen: sl.fen, priorFens: [...sl.x.p.prior, sl.x.p.fen].slice(-7), selfElo: oppo || level, oppoElo: level }))) : [];
    ask.forEach((sl, i) => { sl.exp = cut(res[i].moves); });
    done = 0;
    await Promise.all(list.map(async sl => {
      sl.obj = cpOf((await sf(sl.fen)).score, colour);
      if (sl.over) { sl.avg = sl.obj; sl.replies = []; }
      else {
        sl.replies = await Promise.all(sl.exp.map(async ([u, q]) => [u, q, cpOf((await sf(core.toFEN(core.make(sl.s, core.findMove(sl.s, u))))).score, colour)]));
        const total = sl.replies.reduce((a, r) => a + r[1], 0);
        sl.avg = total ? sl.replies.reduce((a, r) => a + r[1] * r[2], 0) / total : sl.obj;
      }
      tick(from + (to - from) * ++done / list.length);
    }));
  };
  // B first; A only where B gains TRICK_CP on its own judgement — most of the work saved
  const Bs = cand.map((x, i) => slots[2 * i + 1]);
  await judge(Bs, 0, 0.4);
  const keep = Bs.map(B => B.avg - B.obj >= TRICK_CP);
  await judge(cand.map((x, i) => slots[2 * i]).filter((A, i) => keep[i]), 0.4, 0.8);
  const found = [];
  cand.forEach((x, i) => {
    const A = slots[2 * i], B = slots[2 * i + 1];
    if (keep[i] && B.avg - B.obj >= TRICK_CP && B.avg - A.avg >= BEAT_CP) found.push({ x, A, B });
  });
  if (!found.length) { tick(1); return []; }
  // the average move of the level here: too good anyway — not a tricky move to mark
  const ours = await maia(found.map(({ x }) => ({ fen: x.p.fen, priorFens: x.p.prior, selfElo: level, oppoElo: oppo || level })));
  const out = [];
  for (const [i, { x, A, B }] of found.entries()) {
    const mean = await meanOf(core, sf, x.state, withBest(ours[i].moves, x.best, x.p.uci), colour);   // as findGood (and the tool)
    if (mean >= IDLE_CP) continue;
    out.push({ ply: x.p.ply, uci: x.p.uci, best: x.best, objA: A.obj, objB: B.obj, avgA: A.avg, avgB: B.avg, gain: B.avg - B.obj, mean,
      replies: B.replies.slice().sort((a, b) => b[1] - a[1]).slice(0, 4) });
  }
  tick(1);
  return out;
}

/** A position looked into («Разобрать подробнее»): what players of `level` play there (Maia, both sides at it, up to
    COVER; the move played and Stockfish's best too, if not among them), each by Stockfish — { ref, moves: [{ uci, p, sc,
    loss, cls, best }] },
    the most common first; loss — for the side to move. */
export async function investigate({ core, sf, maia, fen, prior, level, played }) {
  const state = core.parseFEN(fen), mover = state.turn;
  const [r] = await maia([{ fen, priorFens: prior, selfElo: level, oppoElo: level }]);
  const all = new Map(r.moves), exp = cut(r.moves);
  if (played && !exp.some(([u]) => u === played) && core.findMove(state, played)) exp.push([played, all.get(played) || 0]);
  const top = await sf(fen);
  // Stockfish's best move always there, with its share, even if the level hardly plays it
  if (top.best && !exp.some(([u]) => u === top.best) && core.findMove(state, top.best)) exp.push([top.best, all.get(top.best) || 0]);
  const scs = await Promise.all(exp.map(async ([u]) => (await sf(core.toFEN(core.make(state, core.findMove(state, u))))).score));
  // as findMistakes: the position is worth no more than its best move shows
  const bi = exp.findIndex(([u]) => u === top.best);
  const ref = bi >= 0 && lossOf(top.score, scs[bi], mover) > 0 ? scs[bi] : top.score;
  const moves = exp.map(([u, q], i) => {
    const sc = scs[i], loss = lossOf(ref, sc, mover);
    return { uci: u, p: q, sc, loss, cls: u === top.best ? 0 : classOf(loss), best: u === top.best };   // the best — exact by definition
  });
  return { ref, moves: moves.sort((a, b) => b.p - a.p) };
}
