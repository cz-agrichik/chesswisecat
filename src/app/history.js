/* app/history.js — what the player solved and how it went: totals, a rating line and
   the last puzzles grouped by day. The data is player.history (game/progress.js keeps
   the last Progress.HISTORY_MAX puzzles). A row opens the puzzle on Lichess. */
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
    const puzzles = g.items.filter(e => !e.k), clean = puzzles.filter(e => e.s >= CONFIG.points.clean).length;
    const r0 = first.R - first.d, r1 = last.R;
    const head = h(`<div class="hday-h"><b></b><span></span><em class="${r1 > r0 ? 'up' : r1 < r0 ? 'down' : ''}">🏅 ${r0} → ${r1}</em></div>`);
    head.querySelector('b').textContent = g.k === today ? T.t('today') : g.k === yest ? T.t('yesterday') : fmtDay.format(new Date(last.t));
    head.querySelector('span').textContent = puzzles.length ? T.t('histDay', puzzles.length, clean) : '';
    const list = h('<div class="card hlist"></div>');
    for (const e of g.items) {
      if (e.k === 'o') { list.append(openingRow(e, fmtTime)); continue; }
      if (e.k === 'd') { list.append(drillRow(e, fmtTime)); continue; }
      if (e.k === 'r') { list.append(ratingRow(e, fmtTime)); continue; }
      const vol = PuzzleSource.getVolume(e.v), res = App.resultMark(e.s);
      const row = h(`<a class="hrow" target="_blank" rel="noopener" href="https://lichess.org/training/${encodeURIComponent(e.id)}">
        <small class="htime">${fmtTime.format(new Date(e.t))}</small>
        <i class="hdot" style="--c:${vol ? App.bookColor(vol) : 'var(--grey)'}"></i><span class="hbook"></span>
        <span class="hpr">${e.r}</span><span class="vc ${res[0]}" title="${esc(T.t(res[2]))}">${res[1]}</span>
        <em class="${e.d > 0 ? 'up' : e.d < 0 ? 'down' : ''}">${T.signed(e.d)}</em></a>`);
      row.querySelector('.hbook').textContent = vol ? T.bookTitle(vol) : e.v;
      list.append(row);
    }
    return [head, list];
  }

  /** An opening run: its name and the points it gave. */
  function openingRow(e, fmtTime) {
    const o = (typeof OPENINGS !== 'undefined' ? OPENINGS : []).concat(typeof ADULT_OPENINGS !== 'undefined' ? ADULT_OPENINGS : []).find(x => x.id === e.id);
    const row = h(`<div class="hrow op"><small class="htime">${fmtTime.format(new Date(e.t))}</small>
      <i class="hicon" aria-hidden="true">${o && o.icon || '♞'}</i><span class="hbook"></span><span class="hpr"></span>
      <span class="hpts">+${e.s} ⭐</span></div>`);
    row.querySelector('.hbook').textContent = e.k === 'd' ? T.t('histDrill', T.openingName(e.id)) : `${T.t('openings')}: ${T.openingName(e.id)}`;
    return row;
  }

  /** An opening card: the opening and how it went with our move ("Introduced to 1…c5" / "Right: …" /
      "Missed: …"); opens the position on Lichess (the analysis board, from our side). */
  const FIG = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' };
  function drillRow(e, fmtTime) {
    const o = (typeof OPENINGS !== 'undefined' ? OPENINGS : []).concat(typeof ADULT_OPENINGS !== 'undefined' ? ADULT_OPENINGS : []).find(x => x.id === e.id);
    const fen = e.v && e.v.split(' ').length >= 4 ? e.v : '';
    const side = fen.split(' ')[1] === 'b' ? 'black' : 'white';
    const row = h(fen ? `<a class="hrow op" target="_blank" rel="noopener" href="https://lichess.org/analysis/standard/${encodeURIComponent(fen.replace(/ /g, '_')).replace(/%2F/g, '/')}?color=${side}"></a>` : '<div class="hrow op"></div>');
    row.innerHTML = `<small class="htime">${fmtTime.format(new Date(e.t))}</small><i class="hicon" aria-hidden="true">${o && o.icon || '♞'}</i>
      <span class="hbook"><b></b><br><span class="hsit"></span></span><span class="hpr"></span><span class="hpts">${e.s ? `+${e.s} ⭐` : ''}</span>`;
    row.querySelector('.hbook b').textContent = T.openingName(e.id);
    const move = (e.m || '').replace(/(^|[.…])([KQRBN])/, (_, a, c) => a + FIG[c]).replace(/=([QRBN])/, (_, c) => '=' + FIG[c]);
    row.querySelector('.hsit').textContent = move ? T.t(e.x === 'shown' ? 'histDrillShown' : e.x === 'fail' ? 'histDrillFail' : 'histDrillOk', move) : T.t('histDrill', '');
    if (e.x) row.classList.add('d-' + e.x);
    return row;
  }

  /** The rating set by hand: before → after. */
  function ratingRow(e, fmtTime) {
    const row = h(`<div class="hrow rset"><small class="htime">${fmtTime.format(new Date(e.t))}</small>
      <i class="hicon" aria-hidden="true">✏️</i><span class="hbook"></span><span class="hpr">${e.r} → ${e.R}</span><span></span>
      <em class="${e.d > 0 ? 'up' : e.d < 0 ? 'down' : ''}">${T.signed(e.d)}</em></div>`);
    row.querySelector('.hbook').textContent = T.t('histRatingSet');
    return row;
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
