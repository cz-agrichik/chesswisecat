/* level/annotate.js — how good the moves of a game are, and the story of the game in words, for «Анализ партии»
   (maia-level.html; the rules — docs/MAIA_LEVEL.md). An ES module, no DOM: the page counts (Stockfish, Maia) and draws,
   this file only judges and tells.

   A game g (as the page keeps it): plies [{ ply, color, san, uci }], fens (the positions, before each ply and after the
   last), ev[i] (Stockfish on position i: { cp } or { mate, win }, best, depth), expect[i] (Maia's moves expected at the
   level: { elo, list [{ uci, p, after }], played { uci, p, rank } }), headers (PGN), level / lv (the levels).
   The judgements of the positions after the expected moves are in a cache (FEN → judgement): an Annotator reads it. */
import { Chess } from 'chess.js';

/* ---------- words ---------- */
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const FIG = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' };
export const fig = san => san.replace(/^[KQRBN]/, c => FIG[c]).replace(/=([QRBN])/, (_, c) => '=' + FIG[c]);
export const ru = (n, a, b, c) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? b : c}`;
export const moveName = (g, i) => `${Math.floor(g.plies[i].ply / 2) + 1}${g.plies[i].color === 'w' ? '.' : '…'}${fig(g.plies[i].san)}`;
/** A move in the text — a link to the position before it (what the side to move saw, and what was expected there). */
export const mref = (g, i, mark) => `<a class="mref" data-ply="${i}" href="#" title="Позиция перед этим ходом">${esc(moveName(g, i))}${mark || ''}</a>`;
export const sanAt = (fen, uci) => { try { return fig(new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san); } catch (e) { return uci; } };
export const pcText = q => `${(100 * q).toLocaleString('ru', { maximumFractionDigits: q < 0.1 ? 1 : 0 })}%`;

/* ---------- how good a move is: how much of the mover's winning chances it loses ---------- */
// As Lichess: Win% = 50 + 50 · (2 / (1 + e^(−0.00368208 · cp)) − 1) (chances() — the same on −1…1; a mate — 100 or 0).
// A move loses the Win% points between the position before it and the position after it, from the mover's side: so
// −8 → −10 costs little, the same 200 centipawns around equality — a lot. Counted in Win%, told in centipawns: a loss
// is shown as the centipawns that lose as much around equality (from +x/2 to −x/2) — so −8 → −10 is «−28», not «−200».
const K = 0.00368208;
/** White's winning chances, −1…1 (as Lichess counts them; the same as the game's judge, game-controller.js). */
export const chances = sc => (sc.mate != null ? (sc.win === 'w' ? 1 : -1) : 2 / (1 + Math.exp(-K * Math.max(-1000, Math.min(1000, sc.cp)))) - 1);
export const scoreText = sc => (sc.mate != null ? (sc.mate === 0 ? '#' : `#${sc.win === 'w' ? '' : '−'}${sc.mate}`) : `${sc.cp > 0 ? '+' : sc.cp < 0 ? '−' : ''}${Math.abs(sc.cp / 100).toFixed(1)}`);
export const winPct = sc => 50 + 50 * chances(sc);
/** The Win% points a move loses: the position before it against the position after it, from the mover's side. */
export const lossOf = (ref, after, c) => Math.max(0, (c === 'w' ? 1 : -1) * (winPct(ref) - winPct(after)));
/** Win% points ↔ the centipawns that lose as many around equality (from +cp/2 to −cp/2). */
export const dropOfCp = cp => (cp < Infinity ? 100 * Math.tanh(K * cp / 4) : Infinity);
export const cpOfDrop = d => (d >= 100 ? Infinity : 4 / K * Math.atanh(d / 100));
/** The classes, by the Win% points lost (up to `max`): the colour of the arrows, of the moves in the list, of Maia's
    expected moves; the marks ?! ? ?? go with them. The bounds — what 15, 30, 60, 100, 150, 300 centipawns lose around
    equality. Healthy — the three greens (k ≤ 2). */
export const CLASSES = [
  { cp: 15, col: '#16723A', name: 'точный ход' },
  { cp: 30, col: '#7CC46A', name: 'хороший ход' },
  { cp: 60, col: '#B5C934', name: 'сомнительный ход' },
  { cp: 100, col: '#F2C230', name: 'неточность', mark: '?!' },
  { cp: 150, col: '#F08A24', name: 'ошибка', mark: '?' },
  { cp: 300, col: '#D9343B', name: 'серьёзная ошибка', mark: '?' },
  { cp: Infinity, col: '#7A1428', name: 'зевок', mark: '??' },
].map(c => Object.assign(c, { max: dropOfCp(c.cp) }));
export const BLUE = '#2D7FF9', ORGANIC = '#16723A';
export const classOf = loss => CLASSES.findIndex(c => loss <= c.max);
/** A loss (Win% points), told in centipawns — those that lose as much around equality. */
export const lossText = loss => { const cp = cpOfDrop(loss); return cp < 0.5 ? '0' : cp >= 1000 ? '−1000+' : `−${Math.round(cp)}`; };

/* ---------- the moments of the game: the rules (docs/MAIA_LEVEL.md) ---------- */
// The shares are of Maia's moves expected at this level (90%); healthy — the three greens, not healthy — yellow and worse.
// The greens played: the moves expected that are not healthy weigh over bad[0] — important (over bad[1] «well done»);
// else a dark green move: the ones not dark green over notTop — worth a look («precise»); a light green move: the dark
// green ones over top — «unsure»; a yellow-green one: the dark and light green ones over top — «not tight».
// The mistakes (?! ? ??), by the share of the moves expected that are not healthy: under yellow[0] «out of nothing»,
// under yellow[1] «easily avoided», under yellow[2] «a very slippery position», up to yellow[3] «a very hard position»,
// over it «no chance to get out». In a slippery position: the move played the most common one and over organicMove
// likely — «an organic move, but slipped»; the most common move a dark green one (and not played) — «hard not to
// overthink it and just play the most principled move». alt — the shares of the mistake played for the alternatives;
// alts — at most so many alternatives.
export const MOMENT = { bad: [0.5, 0.75], notTop: 0.6, top: 0.6, alts: 3, yellow: [0.1, 0.35, 0.75, 0.9], organicMove: 0.4, alt: [0.5, 0.25] };

/** The pieces' material (no pawns, no kings) of a position, both sides together. */
const material = fen => [...fen.split(' ')[0]].reduce((n, ch) => n + ({ q: 9, r: 5, b: 3, n: 3 }[ch.toLowerCase()] || 0), 0);
/** How the game ended, in words: the final position first, then the PGN's own words (Termination). */
function endingText(g) {
  const H = g.headers, last = new Chess(g.fens[g.fens.length - 1]), r = H.Result || '*', t = String(H.Termination || '');
  const winner = r === '1-0' ? 'белых' : r === '0-1' ? 'чёрных' : '';
  if (last.isCheckmate()) return `закончилась матом: ${mref(g, g.plies.length - 1)} — победа ${winner || (last.turn() === 'w' ? 'чёрных' : 'белых')}`;
  if (last.isStalemate()) return 'закончилась патом — ничья';
  if (r === '1/2-1/2') return `закончилась ничьей${/repetition/i.test(t) ? ' (повторение позиции)' : /agreement|agreed/i.test(t) ? ' по соглашению' : /insufficient/i.test(t) ? ' (не хватает материала для мата)' : ''}`;
  if (winner) return `закончилась победой ${winner}${/time/i.test(t) ? ' по времени' : /resign/i.test(t) ? ': соперник сдался' : /abandon/i.test(t) ? ': соперник покинул партию' : ''}`;
  return 'не закончена (или результат не записан)';
}
const side = c => (c === 'w' ? 'белые' : 'чёрные'), Side = c => (c === 'w' ? 'Белые' : 'Чёрные');

/** Judges the moves of a game and tells its story, from Stockfish's judgements: the game's own (g.ev) and those of the
    positions after the expected moves (cache: FEN → judgement, filled as Stockfish goes on). */
export class Annotator {
  constructor(cache) { this.cache = cache; }

  /** The yardstick of position i: the position's own judgement, as on Lichess — the eval before the move against the
      eval after it, the very numbers the story shows. A search of the position after the best move may say a little
      more or less than the search of the position itself, so the best move may lose a little too. */
  refOf(g, i) { return g.ev[i] || null; }

  /** Ply i: { loss, k — its class, mark, organic } once both positions are judged. Organic: a mistake, but none of the
      moves expected at this level is of a better class — the level's own mistake, not the player's. */
  judgeMove(g, i) {
    const a = this.refOf(g, i), b = g.ev[i + 1]; if (!a || !b) return null;
    const c = g.plies[i].color, loss = lossOf(a, b, c), k = classOf(loss), mark = CLASSES[k].mark || null;
    const ex = g.expect && g.expect[i];
    let organic = false;
    if (mark && ex && ex.list.every(x => this.cache.has(x.after))) organic = Math.min(...ex.list.map(x => classOf(lossOf(a, this.cache.get(x.after), c)))) >= k;
    return { loss, k, mark, organic };
  }

  /** An expected move x of position i: { loss, k } (null — Stockfish hasn't got to it yet). */
  expClass(g, i, x) {
    const a = this.refOf(g, i), b = this.cache.get(x.after); if (!a || !b) return null;
    const loss = lossOf(a, b, g.fens[i].split(' ')[1] === 'b' ? 'b' : 'w'); return { loss, k: classOf(loss) };
  }

  /** Position i: the share of the moves expected that are not healthy — how likely a mistake was there; null until all
      of them are judged. */
  badShare(g, i) {
    const ex = g.expect && g.expect[i]; if (!ex) return null;
    let n = 0;
    for (const x of ex.list) { const cl = this.expClass(g, i, x); if (!cl) return null; if (cl.k > 2) n += x.p; }
    return n;
  }

  /** The colour of a mark ?! ? ??: by how likely the mistake was — under MOMENT.yellow[1] red (easy to avoid), up to
      MOMENT.yellow[2] yellow (a slippery position), over it green (almost everyone goes wrong here); until known — the
      colour of the move's class. */
  markCol(g, i, j) {
    const b = this.badShare(g, i);
    return b == null ? CLASSES[j.k].col : b < MOMENT.yellow[1] ? '#D9343B' : b <= MOMENT.yellow[2] ? '#E2A800' : ORGANIC;
  }

  /** Stockfish's best move of position i, when it gets an arrow of its own: not one of the expected moves, and none of
      them is of the best class (as far as is known). Not a move of this level — the arrow is dashed. */
  ownBest(g, i, ex = g.expect && g.expect[i]) {
    const ev = g.ev[i];
    if (!ev || !ev.best) return null;
    if (ex && (ex.list.some(x => x.uci === ev.best) || ex.list.some(x => { const cl = this.expClass(g, i, x); return cl && cl.k === 0; }))) return null;
    return ev.best;
  }

  /** The moments of the game: notes[i] — { k: 0 a turning point, 1 important, 2 worth a look; html } of move i (the
      comment on it — in the story and under the board after the move). */
  moments(g) {
    const N = g.plies.length, J = g.plies.map((_, i) => this.judgeMove(g, i)), ev = g.ev;
    const best = i => (ev[i] && ev[i].best ? sanAt(g.fens[i], ev[i].best) : null);
    const notes = [];
    J.forEach((j, i) => {
      if (!j) return;
      const pl = g.plies[i], c = pl.color, ex = g.expect && g.expect[i];
      const ks = ex ? ex.list.map(x => this.expClass(g, i, x)) : null, ready = ks && !ks.some(x => !x);   // all the moves expected judged
      const weight = test => ex.list.reduce((n, x, k) => n + (test(ks[k].k) ? x.p : 0), 0);
      const opts = ready ? ex.list.map((x, n) => ({ x, k: ks[n] })) : [];
      // the alternatives — the most common of the moves expected of the classes asked (at most MOMENT.alts), coloured by
      // their class; the class, the loss and the share — in the hint
      const top3 = test => opts.filter(o => test(o.k.k)).sort((a, b) => b.x.p - a.x.p).slice(0, MOMENT.alts);
      const fmt = list => list.map(o => `<span class="alt" style="color:${CLASSES[o.k.k].col}" title="${CLASSES[o.k.k].name} ${lossText(o.k.loss)}; так играют ${pcText(o.x.p)}">${esc(sanAt(g.fens[i], o.x.uci))}</span>`).join(', ');
      if (j.mark) { notes[i] = this.mistake(g, i, j, J, { ex, ready, weight, opts, fmt, best }); return; }
      if (!ready || j.k > 2) return;   // only the greens (dark, light, yellow-green), once all the moves expected are judged
      const bad = weight(k => k > 2), better = weight(k => k < j.k), notTop = weight(k => k > 0);
      const worse = test => { const l = top3(test); return l.length ? ` Хуже было бы: ${fmt(l)}.` : ''; };
      // the better moves: «simpler and better» — played more often at this level than the move played; «better, though
      // not so simple» — less often
      const betterAlts = () => {
        const l = top3(k => k < j.k), pp = ex.played ? ex.played.p : 0, easy = l.filter(o => o.x.p > pp), hard = l.filter(o => o.x.p <= pp);
        return (easy.length ? ` Проще и лучше было бы: ${fmt(easy)}.` : '') + (hard.length ? ` Лучше, хотя и не так просто: ${fmt(hard)}.` : '');
      };
      if (bad > MOMENT.bad[0]) {
        // a light green or a yellow-green move with better ones among the expected: those first («even better»), then
        // «avoided anyway»
        const even = j.k > 0 ? fmt(top3(k => k < j.k)) : '';
        const avoided = `${side(c)}${bad > MOMENT.bad[1] ? ' молодцы,' : ''} избежали ошибки`;
        notes[i] = { k: 1, html: even ? `${mref(g, i)} — было бы ещё лучше: ${even}, но во всяком случае ${avoided}.${worse(k => k > 2)}`
          : `${mref(g, i)} — ${avoided}.${worse(k => k > 2)}` };
      }
      else if (j.k === 0 && notTop > MOMENT.notTop) notes[i] = { k: 2, html: `${mref(g, i)} — точный ход.${worse(k => k > 0)}` };
      else if (j.k === 1 && better > MOMENT.top) notes[i] = { k: 2, html: `${mref(g, i)} — неуверенный ход.${betterAlts()}` };
      else if (j.k === 2 && better > MOMENT.top) notes[i] = { k: 2, html: `${mref(g, i)} — неплотный ход.${betterAlts()}` };
    });
    g.notes = notes;
    return { notes, J };
  }

  /** A mistake (?! ? ??) at ply i: how slippery the position was and the way out, how the eval changed, the reply.
      Yellow and orange — important, red and maroon — turning points. */
  mistake(g, i, j, J, { ex, ready, weight, opts, fmt, best }) {
    const N = g.plies.length, pl = g.plies[i], c = pl.color, ev = g.ev;
    let what = '';
    if (ready) {
      // the way out (MOMENT.alt — the shares are of the mistake played, p): the main alternative —
      //   1) dark green over A[0]·p — only them; else 2) dark green over A[1]·p or light green over A[0]·p; else
      //   3) yellow-green over A[0]·p or light green over A[1]·p; else 4) anything — the healthy moves expected, the most
      //   common first, none — Stockfish's best move; then «или хотя бы» — a healthy move more common than the mistake
      //   that is not among them; in the cases 2 and 3 — «или можно было найти и правильный ход» — the dark green ones
      //   left out. At most MOMENT.alts in all: the extras only fill the places the main ones left; the most common first.
      const bad = weight(k => k > 2), Y = MOMENT.yellow, A = MOMENT.alt, p0 = ex.played ? ex.played.p : 0;
      const others = opts.filter(o => o.x.uci !== pl.uci);
      const pick = test => others.filter(test).sort((a, b) => b.x.p - a.x.p).slice(0, MOMENT.alts);
      let tier = 1, main = pick(o => o.k.k === 0 && o.x.p > A[0] * p0);
      if (!main.length) { tier = 2; main = pick(o => (o.k.k === 0 && o.x.p > A[1] * p0) || (o.k.k === 1 && o.x.p > A[0] * p0)); }
      if (!main.length) { tier = 3; main = pick(o => (o.k.k === 2 && o.x.p > A[0] * p0) || (o.k.k === 1 && o.x.p > A[1] * p0)); }
      if (!main.length) { tier = 4; main = pick(o => o.k.k <= 2); }
      const inMain = o => main.some(m => m.x.uci === o.x.uci);
      // the extras only fill up to MOMENT.alts in all: «или хотя бы» first, then «правильный ход»
      const atLeast = pick(o => o.k.k <= 2 && o.x.p > p0 && !inMain(o)).slice(0, MOMENT.alts - main.length);
      const right = tier === 2 || tier === 3 ? pick(o => o.k.k === 0 && !inMain(o) && !atLeast.includes(o)).slice(0, MOMENT.alts - main.length - atLeast.length) : [];
      const sf = best(i) ? `<span class="alt" style="color:${CLASSES[0].col}" title="лучший ход Stockfish">${esc(best(i))}</span> (Stockfish)` : '';
      const out = (main.length ? fmt(main) : sf) + (atLeast.length ? `, или хотя бы ${fmt(atLeast)}` : '')
        + (right.length ? `; или можно было найти и правильный ход: ${fmt(right)}` : '');
      const inacc = j.k === 3;   // yellow ?! — «неточность», not «ошибка»
      const first = opts.length ? opts.reduce((a, b) => (b.x.p > a.x.p ? b : a)) : null;   // the most common move expected
      what = bad < Y[0] ? `${inacc ? 'неточность' : 'ошибка'} на ровном месте: лучше было что угодно${out ? `, например ${out}` : ''}`
        : bad < Y[1] ? `${inacc ? 'неточность' : 'ошибку'} можно было легко избежать${out ? `: ${out}` : ''}`
        : bad < Y[2] ? (ex.played && ex.played.rank === 1 && ex.played.p > MOMENT.organicMove
          ? `${side(c)} сделали органический ход, но ${inacc ? 'он был неточным' : 'поскользнулись'}${out ? `; нужно было действовать тоньше: ${out}` : ''}`   // the level's own move, and slipped
          : first && first.x.uci !== pl.uci && first.k.k === 0
            ? `очень скользкая позиция: тут было тяжело не перемудрить и просто выбрать самый принципиальный ход — ${fmt([first])}`   // the most common move was the right one
            : `очень скользкая позиция, и не удержались${out ? `; удержаться можно было: ${out}` : ''}`)
        : bad <= Y[3] ? (ex.played && ex.played.rank === 1
          ? `очень тяжёлая позиция: ход органичный, от него было очень тяжело отказаться${out ? `; нужно было найти: ${out}` : ''}`   // the level's most likely move
          : `очень тяжёлая позиция${out ? `; выход был: ${out}` : ''}`)
        : `здесь было без шансов выбраться${out ? `; выход был: ${out}` : ''}`;
    }
    // then only how the eval changed: «Было +0.7, стало +1.4»
    const was = `было ${scoreText(ev[i])}, стало ${scoreText(ev[i + 1])}`;
    let s = `${mref(g, i, `<b style="color:${this.markCol(g, i, j)}">${j.mark}</b>`)} — ${what ? `${what}. ${was[0].toUpperCase()}${was.slice(1)}` : was}`;
    const a = ev[i], b = ev[i + 1];
    if (a.mate && a.win === c && !(b.mate && b.win === c)) s += ` — упущен мат в ${ru(a.mate, 'ход', 'хода', 'ходов')}`;
    else if (b.mate && b.win !== c && b.mate > 0 && !(a.mate && a.win !== c)) s += ` — теперь мат в ${ru(b.mate, 'ход', 'хода', 'ходов')} соперника`;
    s += '.';
    const r = J[i + 1];
    if (i + 1 < N && r) {
      s += r.k >= 4 ? ` В ответ ${mref(g, i + 1, r.mark)} — ${side(g.plies[i + 1].color)} не воспользовались и ошиблись сами.`
        : r.k === 3 ? ` В ответ ${mref(g, i + 1, r.mark)} — неточность.`
        : r.k === 2 ? ` В ответ ${mref(g, i + 1)} — не лучший ответ.`
        : ` ${Side(g.plies[i + 1].color)} ответили точно: ${mref(g, i + 1)}.`;
    } else if (i + 1 >= N) s += ' Это был последний ход партии.';
    return { k: j.k >= 5 ? 0 : 1, html: s };   // red and maroon — turning points; yellow and orange — important
  }

  /** The story of the game, HTML: who played and how it ended, the levels, the moments in the order of the game (a
      turning point or an important one begins a paragraph, the ones worth a look go on in it), each player in numbers.
      pending — Stockfish is still counting. */
  story(g, { pending = false } = {}) {
    const N = g.plies.length, H = g.headers;
    const nm = c => esc(H[c === 'w' ? 'White' : 'Black'] || (c === 'w' ? 'Белые' : 'Чёрные')), elo = c => H[c === 'w' ? 'WhiteElo' : 'BlackElo'];
    const out = [];
    out.push(`<p>Белые — <b>${nm('w')}</b>${elo('w') ? ` (рейтинг ${esc(elo('w'))})` : ''}, чёрные — <b>${nm('b')}</b>${elo('b') ? ` (${esc(elo('b'))})` : ''}. `
      + `Партия ${endingText(g)}, ${ru(Math.ceil(N / 2), 'ход', 'хода', 'ходов')}.</p>`);
    if (g.level) {
      const s = c => { const d = g.level[c]; return d && d.n ? `${c === 'w' ? 'белых' : 'чёрных'} на ≈ ${d.v.best} (правдоподобно ${d.v.lo}–${d.v.hi})` : `${c === 'w' ? 'белых' : 'чёрных'} не оценить (мало ходов)`; };
      out.push(`<p>По ходам Майя оценивает ${s('w')}, ${s('b')}. <span class="muted">Шкала — блиц Lichess; по одной партии оценка грубая.</span></p>`);
    }
    if (g.lv && g.lv.manual) out.push(`<p>Ожидания Майи и моменты ниже — для уровней, заданных вручную: белые ${g.lv.w}, чёрные ${g.lv.b}.</p>`);
    const { notes, J } = this.moments(g), judged = J.filter(Boolean).length;
    if (!judged) { out.push('<p class="muted">Stockfish ещё не дошёл до ходов партии — рассказ появится, как только он их оценит.</p>'); return out.join(''); }

    // the game in order: a turning point or an important moment — a new paragraph; worth a look — on in the same one
    const endFrom = g.fens.findIndex(f => material(f) <= 26);   // the endgame: little material left on the board
    let para = [];
    const flush = () => { if (para.length) out.push(`<p class="tell">${para.join(' ')}</p>`); para = []; };
    for (let i = 0; i < N; i++) {
      const n = notes[i];
      if (n && n.k < 2) flush();
      if (n) para.push(n.k === 0 ? `<b class="turn">Переломный момент.</b> ${n.html}` : n.html);
      if (endFrom > 0 && i + 1 === endFrom && endFrom < g.fens.length - 1) para.push(`После ${mref(g, i)} начался эндшпиль.`);
    }
    flush();
    if (!notes.some(Boolean) && judged === N) out.push('<p>Ничего особенного: ни ошибок, ни трудных мест.</p>');

    // each player, in numbers
    out.push('<h3>Итог</h3>' + ['w', 'b'].map(c => {
      const mine = J.map((j, i) => (j && g.plies[i].color === c ? { j, i } : null)).filter(Boolean);
      if (!mine.length) return '';
      const n = { '?!': 0, '?': 0, '??': 0 }; let org = 0, exact = 0, loss = 0, inExp = 0, withExp = 0;
      for (const { j, i } of mine) {
        loss += j.loss; if (j.k === 0) exact++; if (j.mark) { n[j.mark]++; if (j.organic) org++; }
        const ex = g.expect && g.expect[i]; if (ex && ex.played) { withExp++; if (ex.list.some(x => x.uci === ex.played.uci)) inExp++; }
      }
      return `<p><b>${nm(c)}</b> (${side(c)}): в среднем −${ru(Math.round(Math.min(1000, cpOfDrop(loss / mine.length))), 'сантипешка', 'сантипешки', 'сантипешек')} за ход; точных ходов — ${Math.round(100 * exact / mine.length)}%; `
        + `?? ${n['??']} · ? ${n['?']} · ?! ${n['?!']}${org ? `, из них органических ${org}` : ''}`
        + `${withExp ? `; ходов из ожидаемых Майей — ${Math.round(100 * inExp / withExp)}%` : ''}.</p>`;
    }).join(''));
    if (judged < N || (g.expect && pending)) out.push('<p class="muted">Stockfish ещё считает — рассказ дополнится.</p>');
    else if (!g.expect) out.push('<p class="muted">Моменты партии и органические ошибки появятся, когда Майя определит уровень (шаг 2).</p>');
    return out.join('');
  }
}
