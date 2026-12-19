/* app/history.js — what the player solved and how it went: the totals (solved, the best rating), the rating line
   (a week / a month / all time, a moving average of 3 / 10 / 30 puzzles), the puzzles by their level (by 100:
   ★★ / ★ / 🌱 — green, yellow, red), then the days, each folded (a tap opens what was done that day).
   The data is player.history (game/progress.js keeps the last Progress.HISTORY_MAX entries — «all time» is those).
   A row opens the puzzle on Lichess.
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
    el.append(h(`<div class="meters card two">
      <div class="meter"><b>✅ ${pl.played}</b><small>${esc(T.t('histSolved'))}</small></div>
      <div class="meter"><b>🏆 ${pl.bestRating}</b><small>${esc(T.t('histBest'))}</small></div>
    </div>`));
    if (!H.length) { el.append(h(`<p class="card hempty">${esc(T.t('histEmpty'))}</p>`)); return el; }
    el.append(periodCard('rating', H, ratingChart), periodCard('levels', H, levelChart));
    const nPuzzles = H.filter(e => !e.k).length;
    if (nPuzzles) el.append(h(`<p class="muted hlast">${esc(T.t('histLast', nPuzzles))}</p>`));
    for (const g of byDay(H)) el.append(...dayBlock(g));
    return el;
  }

  /* ---------- the charts: a week / a month / all time ---------- */
  // a period: how far back, and the moving average of the rating over so many puzzles
  const PERIODS = [{ id: 'week', days: 7, avg: 3 }, { id: 'month', days: 30, avg: 10 }, { id: 'all', days: Infinity, avg: 30 }];
  const period = { rating: 'week', levels: 'week' };   // the choice of each chart, kept while the site is open

  /** A card with a period switch on top; draw(H, period) gives the chart (redrawn in place on a switch). */
  function periodCard(key, H, draw) {
    const card = h(`<div class="card hchart" data-chart="${key}"><div class="hseg" role="group"></div><div class="hc-body"></div></div>`);
    const seg = card.querySelector('.hseg'), body = card.querySelector('.hc-body');
    const names = T.t('histPeriods');
    const show = () => {
      seg.innerHTML = PERIODS.map((q, i) => `<button type="button" data-p="${q.id}" aria-pressed="${q.id === period[key]}">${esc(names[i])}</button>`).join('');
      body.replaceChildren(draw(H, PERIODS.find(q => q.id === period[key])));
    };
    seg.onclick = e => { const b = e.target.closest('[data-p]'); if (b) { period[key] = b.dataset.p; show(); } };
    show();
    return card;
  }
  const since = q => (q.days < Infinity ? Date.now() - q.days * 864e5 : -Infinity);
  const none = () => h(`<p class="muted hc-none">${esc(T.t('histNone'))}</p>`);

  /** The rating over the period: each point — the average of the rating after the last q.avg puzzles (the ones before
      the period count too, so the line starts right); a hand-set rating is a point as well. Hover — the value. */
  function ratingChart(H, q) {
    const all = H.filter(e => !e.k || e.k === 'r').reverse();   // oldest → newest
    const avg = all.map((e, i) => { const w = all.slice(Math.max(0, i - q.avg + 1), i + 1); return w.reduce((a, b) => a + b.R, 0) / w.length; });
    const from = since(q), pts = all.map((e, i) => ({ t: e.t, v: Math.round(avg[i]) })).filter(p => p.t >= from);
    const cap = h(`<div class="hc-lbl"><b>${esc(T.t('histRatingAvg', q.avg))}</b><small class="hc-val"></small></div>`);
    if (!pts.length) return frag(cap, none());
    const W = 320, Hh = 110, pad = 8, lo = Math.min(...pts.map(p => p.v)), hi = Math.max(...pts.map(p => p.v)), span = Math.max(20, hi - lo);
    const x = i => pad + i * (W - 2 * pad) / Math.max(1, pts.length - 1);
    const y = v => Hh - pad - (v - lo) * (Hh - 2 * pad) / span;
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
    const fmt = new Intl.DateTimeFormat(T.locale(), { day: 'numeric', month: 'short' });
    const val = cap.querySelector('.hc-val'), rest = `🏅 ${pts[pts.length - 1].v} · ↑ ${hi} · ↓ ${lo}`;
    val.textContent = rest;
    const box = h(`<div class="hc-plot"><svg viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none" aria-hidden="true">
        <path d="${d}L${x(pts.length - 1).toFixed(1)},${Hh}L${x(0).toFixed(1)},${Hh}Z" class="hc-fill"/><path d="${d}" class="hc-line"/>
        <line class="hc-x" y1="0" y2="${Hh}" visibility="hidden"/></svg></div>`);
    const cross = box.querySelector('.hc-x');
    box.onpointermove = e => {   // the nearest point: its value and day
      const rc = box.getBoundingClientRect(), i = Math.round(((e.clientX - rc.left) / rc.width * W - pad) / ((W - 2 * pad) / Math.max(1, pts.length - 1)));
      const p = pts[Math.max(0, Math.min(pts.length - 1, i))], k = pts.indexOf(p);
      cross.setAttribute('x1', x(k)); cross.setAttribute('x2', x(k)); cross.setAttribute('visibility', 'visible');
      val.textContent = `🏅 ${p.v} · ${fmt.format(new Date(p.t))}`;
    };
    box.onpointerleave = () => { cross.setAttribute('visibility', 'hidden'); val.textContent = rest; };
    return frag(cap, box);
  }

  /** The puzzles of the period by their level (by 100): how many went ★★ (green), ★ (yellow), 🌱 (red) — a bar each,
      green at the bottom; the number of puzzles on top, the counts in the hint. */
  function levelChart(H, q) {
    const P = CONFIG.points, from = since(q), B = new Map();
    for (const e of H) {
      if (e.k || !e.r || e.t < from) continue;
      const b = Math.floor(e.r / 100) * 100, n = B.get(b) || [0, 0, 0];
      n[(e.s || 0) >= P.clean ? 0 : (e.s || 0) >= P.withMistakes ? 1 : 2]++; B.set(b, n);
    }
    const cap = h(`<div class="hc-lbl"><b>${esc(T.t('histByLevel'))}</b></div>`);
    if (!B.size) return frag(cap, none());
    const lo = Math.min(...B.keys()), hi = Math.max(...B.keys()), bins = [];
    for (let b = lo; b <= hi; b += 100) bins.push([b, B.get(b) || [0, 0, 0]]);
    const top = Math.max(...bins.map(([, n]) => n[0] + n[1] + n[2]));
    const cols = ['var(--meadow)', 'var(--sun)', 'var(--berry)'], marks = ['★★', '★', '🌱'];
    const legend = [T.t('resClean'), T.t('resMistakes'), T.t('resGuided')].map((w, k) => `<span><i style="background:${cols[k]}"></i>${marks[k]} ${esc(w)}</span>`).join('');
    const bars = h(`<div class="hlv" style="--n:${bins.length}"></div>`);
    for (const [b, n] of bins) {
      const tot = n[0] + n[1] + n[2];
      const col = h(`<div class="hlv-c" title="${b}–${b + 99}: ★★ ${n[0]} · ★ ${n[1]} · 🌱 ${n[2]}"><small>${tot || ''}</small>
        <div class="hlv-bar" style="height:${(100 * tot / top).toFixed(1)}%">${[2, 1, 0].map(k => (n[k] ? `<i style="flex-grow:${n[k]};background:${cols[k]}"></i>` : '')).join('')}</div>
        <span class="hlv-x">${b}</span></div>`);
      bars.append(col);
    }
    if (bins.length > 12) bars.classList.add('dense');   // every other level under the bars
    return frag(cap, bars, h(`<div class="hlv-legend">${legend}</div>`));
  }
  const frag = (...els) => { const f = document.createDocumentFragment(); f.append(...els); return f; };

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
    // a day — folded: its head (stars, results, rating) is the summary, what was done opens on a tap
    const day = h(`<details class="hday"><summary class="hday-h"><div class="hday-top"><b></b><span class="hday-st" title="${esc(T.t('histDayStars'))}">⭐ ${S.stars}</span></div>
      <div class="hday-s"></div></summary></details>`), head = day.querySelector('.hday-h');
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
    day.append(list);
    return [day];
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

  App.screen('history', historyScreen);
})();
