/* app/history.js — what the player solved and how it went: totals, a rating line and
   the last puzzles grouped by day. The data is player.history (game/progress.js keeps
   the last Progress.HISTORY_MAX puzzles). A row opens the puzzle on Lichess.
   A day: its stars (⭐ — every point of the day, puzzles and openings together), then puzzles by
   result (★★ / ★ / 🌱), openings by result (✓ right / ✗ missed / 🌱 met / ▶ gone through whole)
   and the rating. Every row is the same: time, icon, what + how it went, the stars it gave, the rating
   change (a column of its own: puzzles and a hand-set rating; openings do not move the rating). */
(function () {
  const { h, esc } = UI;
  const T = Texts;

  function historyScreen() {
    const pl = Progress.current(), H = pl.history || [];
    const el = h('<section class="page history"><h1></h1></section>');
    el.querySelector('h1').textContent = T.t('histTitle', pl.name);
    const pct = pl.played ? Math.round(pl.clean / pl.played * 100) : 0;
    el.append(h(`<div class="meters card">
      <div class="meter"><b>✅ ${pl.played}</b><small>${esc(T.t('histSolved'))}</small></div>
      <div class="meter"><b>★★ ${pct}%</b><small>${esc(T.t('histCleanPct'))}</small></div>
      <div class="meter"><b>🏆 ${pl.bestRating}</b><small>${esc(T.t('histBest'))}</small></div>
    </div>`));
    el.append(LevelCard.el(pl.rating));   // the level by the puzzle rating and the Lichess rapid it means
    if (!H.length) { el.append(h(`<p class="card hempty">${esc(T.t('histEmpty'))}</p>`)); return el; }
    el.append(ratingChart(H));
    const nPuzzles = H.filter(e => !e.k).length;
    if (nPuzzles) el.append(h(`<p class="muted hlast">${esc(T.t('histLast', nPuzzles))}</p>`));
    for (const g of byDay(H)) el.append(...dayBlock(g));
    return el;
  }

  /** Entries (newest first) grouped by calendar day. */
  function byDay(H) {
    const groups = [];
    for (const e of H) {
      const k = new Date(e.t).toDateString();
      if (!groups.length || groups[groups.length - 1].k !== k) groups.push({ k, items: [] });
      groups[groups.length - 1].items.push(e);
    }
    return groups;
  }

  function dayBlock(g) {
    const today = new Date().toDateString(), yest = new Date(Date.now() - 864e5).toDateString();
    const fmtDay = new Intl.DateTimeFormat(T.locale(), { weekday: 'short', day: 'numeric', month: 'long' });
    const fmtTime = new Intl.DateTimeFormat(T.locale(), { hour: '2-digit', minute: '2-digit', hour12: false });
    const first = g.items[g.items.length - 1], last = g.items[0];
    const r0 = first.R - first.d, r1 = last.R, S = dayStats(g.items);
    const head = h(`<div class="hday-h"><div class="hday-top"><b></b><span class="hday-st" title="${esc(T.t('histDayStars'))}">⭐ ${S.stars}</span></div>
      <div class="hday-s"></div></div>`);
    head.querySelector('b').textContent = g.k === today ? T.t('today') : g.k === yest ? T.t('yesterday') : fmtDay.format(new Date(last.t));
    // "label n: ★★ 4 · ★ 2 — ⭐ 10" (the stars of the kind only when the day has both kinds)
    const both = S.pz && S.op;
    const line = (label, n, parts, stars) => `<span class="hds"><b>${esc(label)} ${n}</b>: ${parts.filter(x => x[0])
      .map(([k, sym, cls, word]) => `<span class="${cls}" title="${esc(word)}">${sym}&nbsp;${k}</span>`).join(' · ')}${both ? `&nbsp;— ⭐&nbsp;${stars}` : ''}</span>`;
    const stats = [];
    if (S.pz) stats.push(line(T.t('histDayPuzzles'), S.pz, [[S.c2, '★★', 'r-good', T.t('resClean')], [S.c1, '★', 'r-mid', T.t('resMistakes')], [S.c0, '🌱', 'r-bad', T.t('resGuided')]], S.pzStars));
    if (S.op) stats.push(line(T.t('histDayOpenings'), S.op, [[S.ok, '✓', 'r-good', T.t('histDayOk')], [S.fail, '✗', 'r-bad', T.t('histDayFail')], [S.met, '🌱', 'r-met', T.t('histDayMet')], [S.run, '▶', 'r-met', T.t('histDayRun')]], S.opStars));
    stats.push(`<em class="${r1 > r0 ? 'up' : r1 < r0 ? 'down' : ''}">🏅 ${r1 === r0 ? r1 : `${r0} → ${r1}`}</em>`);
    head.querySelector('.hday-s').innerHTML = stats.join('');
    const list = h('<div class="card hlist"></div>');
    for (const e of g.items) list.append(e.k === 'o' ? openingRow(e, fmtTime) : e.k === 'd' ? drillRow(e, fmtTime) : e.k === 'r' ? ratingRow(e, fmtTime)
      : e.k === 'g' ? gameRow(e, fmtTime) : puzzleRow(e, fmtTime));
    return [head, list];
  }

  /** A day's totals: all its stars; puzzles by result (c2 ★★ / c1 ★ / c0 🌱) and their stars; openings
      (cards: ok / fail / met; runs) and their stars. */
  function dayStats(items) {
    const P = CONFIG.points, S = { stars: 0, pz: 0, pzStars: 0, c2: 0, c1: 0, c0: 0, op: 0, opStars: 0, ok: 0, fail: 0, met: 0, run: 0 };
    for (const e of items) {
      if (e.k === 'r' || e.k === 'g') continue;   // a hand-set rating, a game with Maia: no stars
      const st = e.s || 0;
      S.stars += st;
      if (!e.k) { S.pz++; S.pzStars += st; S[st >= P.clean ? 'c2' : st >= P.withMistakes ? 'c1' : 'c0']++; }
      else { S.op++; S.opStars += st; S[e.k === 'o' ? 'run' : e.x === 'fail' ? 'fail' : e.x === 'shown' ? 'met' : 'ok']++; }
    }
    return S;
  }

  /** One row, the same for every kind: time, icon, what (+ extra after the name, how it went below), the
      stars it gave, the rating change (only where the rating can move: delta true). */
  function row(e, fmtTime, { href, cls = '', icon, title, extra = '', sub, stars = true, delta = false }) {
    const r = h(href ? `<a class="hrow ${cls}" target="_blank" rel="noopener"></a>` : `<div class="hrow ${cls}"></div>`);
    if (href) r.href = href;
    const d = e.d || 0;
    r.innerHTML = `<small class="htime">${fmtTime.format(new Date(e.t))}</small>${icon}
      <span class="hbody"><b class="hbook"><span class="hname"></span>${extra}</b><span class="hsit">${sub}</span></span>
      <span class="hpts ${stars && !e.s ? 'zero' : ''}">${stars ? `${e.s ? '+' + e.s : 0}&nbsp;⭐` : ''}</span>
      <em class="hdelta ${delta ? (d > 0 ? 'up' : d < 0 ? 'down' : 'zero') : ''}" title="${delta ? esc(T.t('histDelta')) : ''}">${delta ? `${T.signed(d)}&nbsp;🏅` : ''}</em>`;
    r.querySelector('.hname').textContent = title;
    return r;
  }
  const openingIcon = o => OpeningArt.html(o, 'hicon');

  /** A puzzle: the book and the puzzle's rating ("Long defence (1123)", its word in the hint); how it went;
      the rating change in its column. */
  function puzzleRow(e, fmtTime) {
    const vol = PuzzleSource.getVolume(e.v), res = App.resultMark(e.s);
    return row(e, fmtTime, {
      href: `https://lichess.org/training/${encodeURIComponent(e.id)}`, cls: 'pz',
      icon: `<i class="hdot" style="--c:${vol ? App.bookColor(vol) : 'var(--grey)'}"></i>`,
      title: vol ? T.bookTitle(vol) : e.v,
      extra: e.r ? ` <span class="hpr" title="${esc(T.t('histPuzzleLv', e.r))}">(${e.r})</span>` : '',
      sub: `<span class="res ${res[0]}">${esc(T.t(res[2]))}</span>`, delta: true,
    });
  }

  /** An opening run: its name; the run's result (the stars: only what was not earned yet in the window). */
  function openingRow(e, fmtTime) {
    const o = Content.opening(e.id);
    // an opening no longer in the catalog (regrouped, removed): no name — not its id
    return row(e, fmtTime, { cls: 'op run', icon: openingIcon(o), title: o ? T.openingName(e.id) : T.t('openings'), sub: esc(T.t('histRun', e.r)) });
  }

  /** An opening card: the opening and how it went with our move ("Introduced to 1…c5" / "Right: …" /
      "Missed: …"); opens the position on Lichess (the analysis board, from our side). */
  const FIG = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' };
  function drillRow(e, fmtTime) {
    const o = Content.opening(e.id);
    const fen = e.v && e.v.split(' ').length >= 4 ? e.v : '';
    const side = fen.split(' ')[1] === 'b' ? 'black' : 'white';
    const move = (e.m || '').replace(/(^|[.…])([KQRBN])/, (_, a, c) => a + FIG[c]).replace(/=([QRBN])/, (_, c) => '=' + FIG[c]);
    return row(e, fmtTime, {
      href: fen && `https://lichess.org/analysis/standard/${encodeURIComponent(fen.replace(/ /g, '_')).replace(/%2F/g, '/')}?color=${side}`,
      cls: 'op' + (e.x ? ' d-' + e.x : ''), icon: openingIcon(o),
      title: o ? T.openingName(e.id) : T.t('openings'),   // gone from the catalog: no id
      sub: esc(move ? T.t(e.x === 'shown' ? 'histDrillShown' : e.x === 'fail' ? 'histDrillFail' : 'histDrillOk', move) : T.t('histDrill', '')),
    });
  }

  /** The rating set by hand: before → after; the change in its column. */
  function ratingRow(e, fmtTime) {
    return row(e, fmtTime, { cls: 'rset', icon: '<i class="hicon" aria-hidden="true">✏️</i>', title: T.t('histRatingSet'),
      sub: `🏅 ${e.r} → ${e.R}`, stars: false, delta: true });
  }

  /** A game with Maia: begun (and the colour) or how it ended and why. A tap opens the games (to continue one). */
  function gameRow(e, fmtTime) {
    const res = { win: 'c2', loss: 'c0', draw: 'c1' }[e.v];
    const sub = e.v === 'start' ? `${esc(T.t('histGameStart'))} · ${esc(T.t(e.m === 'b' ? 'gamesAsB' : 'gamesAsW'))}`
      : `<span class="res ${res}">${esc(T.t('gameResult')[e.v])}</span>${e.x ? ' · ' + esc(T.t('gameEnd')[e.x]) : ''}`;
    const r = row(e, fmtTime, { cls: 'gm', icon: `<i class="hicon" aria-hidden="true">${e.v === 'start' ? (e.m === 'b' ? '♚' : '♔') : { win: '🏆', loss: '🙀', draw: '🤝' }[e.v]}</i>`,
      title: T.t('histGame', e.r), sub, stars: false });
    if (App.gameAvailable()) { r.setAttribute('role', 'button'); r.tabIndex = 0; r.onclick = () => App.openGame(); }
    return r;
  }

  /** Small rating line over the stored history (oldest → newest). */
  function ratingChart(H) {
    const pts = H.slice().reverse().map(e => e.R);
    pts.unshift(H[H.length - 1].R - H[H.length - 1].d);
    const W = 320, Hh = 90, pad = 6, lo = Math.min(...pts), hi = Math.max(...pts), span = Math.max(20, hi - lo);
    const x = i => pad + i * (W - 2 * pad) / Math.max(1, pts.length - 1);
    const y = v => Hh - pad - (v - lo) * (Hh - 2 * pad) / span;
    const d = pts.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    return h(`<div class="card hchart"><div class="hc-lbl"><b>🏅 ${pts[pts.length - 1]}</b><small>↑ ${hi} · ↓ ${lo}</small></div>
      <svg viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none" aria-hidden="true">
        <path d="${d}L${x(pts.length - 1).toFixed(1)},${Hh}L${x(0).toFixed(1)},${Hh}Z" class="hc-fill"/><path d="${d}" class="hc-line"/></svg></div>`);
  }

  App.screen('history', historyScreen);
})();
