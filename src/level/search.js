/* level/search.js — a player's level by Maia: how likely the moves played are for players of each level, searched
   coarse to fine. Shared by «Анализ партии» (maia-level.html) and the games with Maia (app/game.js — the child's level
   by the games played). An ES module, no DOM, no engine of its own: Maia's answers come through predict(inputs) —
   a batch of { fen, priorFens, selfElo, oppoElo } → [{ moves: Map uci → share, the most common first }]. A round's
   batches are asked all at once: predict decides how many run side by side (one per copy of Maia it has).
   A ply: { ply, color, fen — the position before, prior — up to 7 earlier positions, uci }. */

export const MIN = 600, MAX = 2600;
// Every 500 first; then each gap between two levels next to a likely one (within KEEP of the best log-likelihood)
// is halved, until the steps there are 100. Far from the likely levels the steps stay coarse.
export const COARSE = [600, 1100, 1600, 2100, 2600], FINE = 100, KEEP = 3, CHUNK = 24;
/** The opening is usually learnt, not thought up at the board: so many plies are not counted for the level (the
    games with Maia; a child's opening ends early. maia-level.html has its own field, 8 by default). */
export const SKIP = 4;

/** A side's levels so far → { levels (sorted), ll — the sum of log P over its plies at each }. */
export const curveOf = M => { const levels = [...M.keys()].sort((a, b) => a - b); return { levels, ll: Float64Array.from(levels, E => M.get(E).lp.reduce((a, b) => a + b, 0)) }; };

/** The next levels to try for a side: the middles of the gaps next to the likely levels. */
export function refine(M) {
  if (!M.size) return [];
  const { levels, ll } = curveOf(M), top = Math.max(...ll), add = new Set();
  for (let k = 0; k + 1 < levels.length; k++) {
    const x = levels[k], y = levels[k + 1];
    if (y - x > FINE && Math.max(ll[k], ll[k + 1]) >= top - KEEP) {
      const mid = Math.round((x + y) / 2 / FINE) * FINE;
      if (mid > x && mid < y) add.add(mid);
    }
  }
  return [...add];
}

/** One search for both sides: S[c] — Map level → { lp, top } over that side's plies (P[c]). start(c) — the first
    levels; oppoOf(c, E) — the opponent's level. onChunk(n) — n positions done; onRound(S, round) — a new round. */
export async function search(predict, plies, start, oppoOf, onChunk = () => {}, onRound = () => {}) {
  const P = { w: plies.filter(p => p.color === 'w'), b: plies.filter(p => p.color === 'b') };
  const S = { w: new Map(), b: new Map() };
  let want = { w: P.w.length ? start('w') : [], b: P.b.length ? start('b') : [] };
  for (let round = 1; want.w.length || want.b.length; round++) {
    const jobs = [];
    for (const c of ['w', 'b']) for (const E of want[c]) {
      const e = { lp: new Float64Array(P[c].length), top: new Array(P[c].length) };
      S[c].set(E, e);
      P[c].forEach((p, i) => jobs.push({ c, E, p, i, e }));
    }
    onRound(S, round);
    // all the round's batches asked at once: predict runs as many side by side as it has Maias (the rest wait)
    const parts = []; for (let a = 0; a < jobs.length; a += CHUNK) parts.push(jobs.slice(a, a + CHUNK));
    await Promise.all(parts.map(part => predict(part.map(j => ({ fen: j.p.fen, priorFens: j.p.prior, selfElo: j.E, oppoElo: oppoOf(j.c, j.E) }))).then(res => {
      res.forEach((r, k) => {
        const j = part[k], pr = r.moves.get(j.p.uci) || 0;
        j.e.lp[j.i] = Math.log(Math.max(pr, 1e-9));
        const [u, q] = r.moves.entries().next().value;   // sorted, the most common first
        j.e.top[j.i] = { uci: u, p: q, mine: pr };
      });
      onChunk(part.length);
    })));
    want = { w: refine(S.w), b: refine(S.b) };
  }
  return { S, P };
}

/** The best level and the plausible range (within 2 of the best log-likelihood ≈ 95%). */
export function verdict(levels, ll) {
  let b = 0; for (let k = 1; k < ll.length; k++) if (ll[k] > ll[b]) b = k;
  const ok = levels.filter((_, k) => ll[k] >= ll[b] - 2);
  return { best: levels[b], lo: ok[0], hi: ok[ok.length - 1], k: b };
}

/** A curve on the full grid 600…2600 by 100 (linear between the levels searched) — to add up several games. */
export const GRID = []; for (let v = MIN; v <= MAX; v += FINE) GRID.push(v);
export function onGrid(levels, ll) {
  return Float64Array.from(GRID, v => {
    let k = levels.findIndex(x => x >= v);
    if (k < 0) return ll[ll.length - 1];
    if (levels[k] === v || k === 0) return ll[k];
    const x0 = levels[k - 1], x1 = levels[k];
    return ll[k - 1] + (ll[k] - ll[k - 1]) * (v - x0) / (x1 - x0);
  });
}

/** Several games of one player added up: curves on GRID → the verdict on GRID. */
export const total = curves => { const t = new Float64Array(GRID.length); for (const c of curves) for (let k = 0; k < GRID.length; k++) t[k] += c[k]; return verdict(GRID, t); };

/** One game of the games with Maia, one search: each side's level against the other's (known: the opponent's level
    played — oppo[c]). plies — all the game's plies, the first SKIP not counted. → { w, b }: { n — plies counted,
    best, lo, hi, grid — the curve on GRID (to add up games) } or { n: 0 }. */
export async function levelOfGame(predict, plies, oppo, onChunk) {
  const counted = plies.filter(p => p.ply >= SKIP);
  const { S, P } = await search(predict, counted, () => COARSE, c => oppo[c], onChunk);
  const out = {};
  for (const c of ['w', 'b']) {
    if (!P[c].length) { out[c] = { n: 0 }; continue; }
    const { levels, ll } = curveOf(S[c]), v = verdict(levels, ll);
    out[c] = { n: P[c].length, best: v.best, lo: v.lo, hi: v.hi, grid: Array.from(onGrid(levels, ll), x => Math.round(x * 1000) / 1000) };
  }
  return out;
}
