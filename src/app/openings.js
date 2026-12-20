/* app/openings.js — the openings screen ('openings'; arg 'adult' — the grown-up openings, only
   for «Папакот») and the old "go through the whole opening" mode ('opening').
   A section per opening: "learn in lessons" (the opening cards of game/drill.js), how much is
   learned, the moves viewer (the study as moves, our moves coloured by level; figurines or
   letters), and "go through" — learning the whole opening at once (game/opening-controller.js).
   A section's header: white for White, the black pieces' blue for Black; under the king — the pupils' level
   the study is for (game/levels.js: the study's Lichess rapid → a level, rounded down or up as the catalog
   says — app/level-card.js draws it). Above the list, «🎲 Ходы в обучении»: every move that can be an opening card now, the most likely
   first, with its chance (Drill.chances) and weight. */
(function () {
  const { h, esc, $ } = UI;
  const T = Texts;
  const P = CONFIG.openings;
  let run = null;              // { id, g, board, ctrl } while an opening is gone through
  let figurine = true;         // the viewer: ♘ or N

  const gameOf = id => OpeningBook.get(id);
  const movesToLearn = g => Pgn.lines(g.start || g.root, g.player).reduce((a, l) => a + l.moves.length, 0);

  /* ---------- the list ---------- */
  function listScreen(kind) {
    const pl = Progress.current();
    const adult = kind === 'adult' && App.isPapakot(pl);
    const el = h(`<section class="page openings ${adult ? 'adultlist' : ''}"><h1></h1><p class="muted opsub"></p>
      <button class="btn ghost small opqbtn" data-queue>🎲 <span></span></button><div class="oplist"></div></section>`);
    el.querySelector('h1').textContent = T.t(adult ? 'adultOpenings' : 'openings');
    el.querySelector('.opsub').textContent = T.t(adult ? 'adultOpeningsSub' : 'openingsSub');
    el.querySelector('[data-queue] span').textContent = T.t('opQueue');
    el.querySelector('[data-queue]').onclick = () => queue(pl);
    const list = el.querySelector('.oplist'), games = OpeningBook.list(adult ? 'adult' : 'kids');
    // the grown-up openings by folder (the catalog's groups: a study each — «Королевский рапид 2000», …); a tap opens
    // one; the openings in no folder — after them
    const groups = adult ? Content.groups().filter(gr => games.some(g => g.group === gr.id)) : [];
    for (const gr of groups) list.append(folder(pl, gr, games.filter(g => g.group === gr.id)));
    for (const g of games) if (!groups.some(gr => gr.id === g.group)) list.append(section(pl, g));
    return el;
  }

  const opened = new Set();   // the folders open now (kept while the site is open: back from a run — as they were)
  /** A folder: its name, how many openings and moves; opened — its openings, as in the list. */
  function folder(pl, gr, games) {
    const el = h(`<details class="opfolder" data-group="${esc(gr.id)}"><summary><span class="opf-ic" aria-hidden="true">📁</span>
      <span class="opf-txt"><b></b><small></small></span></summary><div class="oplist"></div></details>`);
    el.querySelector('b').textContent = Content.text(gr.name, T.lang());
    el.querySelector('small').textContent = `${T.t('opCount', games.length)} · ${T.t('opMoves', games.reduce((a, g) => a + movesToLearn(g), 0))}`;
    const inner = el.querySelector('.oplist');
    let filled = false;
    const fill = () => { if (!filled) { filled = true; for (const g of games) inner.append(section(pl, g)); } };   // its cards — when opened
    if (opened.has(gr.id)) { el.open = true; fill(); }
    el.addEventListener('toggle', () => { if (el.open) { opened.add(gr.id); fill(); } else opened.delete(gr.id); });
    return el;
  }

  /** One opening: name, "learn in lessons", how much is learned, the moves, go through. */
  function section(pl, g) {
    const st = (pl.openings || {})[g.id];
    // the header's colour is the side (white / the black pieces' blue); the card's yellow — "learn in lessons"
    const el = h(`<section class="card opsec side-${g.player}" data-op="${g.id}">
      <div class="ophead">${OpeningArt.html(g, 'opicon')}
        <span class="optxt"><b></b><small class="opside"></small><small class="opmain"></small></span>
        <span class="opright"><span class="opking ${g.player}" aria-hidden="true">${UI.piece(g.player === 'w' ? 'K' : 'k')}</span>
        <span class="oplevel"></span></span></div>
      <label class="opcheck"><input type="checkbox"><span></span></label>
      <label class="opcheck opfam"><input type="checkbox"><span></span></label>
      <div class="opmastery"><div class="mbar" aria-hidden="true"><i class="m7"></i><i class="m6"></i><i class="m5"></i><i class="m3"></i><i class="m12"></i></div><small></small></div>
      <div class="row2"><button class="btn ghost small" data-view>📖 ${esc(T.t('opView'))}</button><button class="btn small" data-run>▶ ${esc(T.t('opRun'))}</button></div>
      <small class="opbest muted"></small>
    </section>`);
    el.querySelector('b').textContent = T.openingName(g.id);
    // who the study is for: the pupils' level of its Lichess rapid, rounded as the catalog says
    if (g.rating) el.querySelector('.oplevel').append(LevelCard.pill(Levels.forStudy(g.rating, g.round), T.t('lvOpLevel', g.rating)));
    el.querySelector('.opside').textContent = `${T.t(g.player === 'w' ? 'forWhite' : 'forBlack')} · ${T.t('opMoves', movesToLearn(g))}`;
    const main = T.openingMain(g.id), mEl = el.querySelector('.opmain');
    if (main) mEl.textContent = main; else mEl.remove();
    const cb = el.querySelector('.opcheck:not(.opfam) input');
    cb.checked = Drill.isOn(pl, g.id);
    el.querySelector('.opcheck:not(.opfam) span').textContent = T.t('opLearnInLessons');
    // "All familiar": the moves skip meeting by the arrow (level 1 at least); the bar and the colours follow
    const fam = el.querySelector('.opfam input');
    fam.checked = Drill.isFam(pl, g.id);
    el.querySelector('.opfam span').textContent = T.t('opFamiliar');
    fam.onchange = () => { Progress.setDrillFam(pl, g.id, fam.checked); bar(); };
    cb.onchange = () => { Progress.setDrillOn(pl, g.id, cb.checked); el.classList.toggle('on', cb.checked); };
    el.classList.toggle('on', cb.checked);
    const bar = () => {
      const M = Drill.mastery(pl, g), pct = x => (M.total ? x / M.total * 100 : 0).toFixed(2) + '%';
      for (const [c, n] of [['m7', M.dark], ['m6', M.green6], ['m5', M.light], ['m3', M.yellow], ['m12', M.red]]) el.querySelector('.' + c).style.width = pct(n);
      el.querySelector('.opmastery small').textContent = T.t('opMastery', M.learned, M.total, M.studying, M.green);
    };
    bar();
    const w = Progress.openingWindow(pl, g.id), MAX = OpeningController.max(g);
    // a record over today's maximum (the study got shorter since): shown as the maximum
    el.querySelector('.opbest').textContent = w && w.got ? T.t('opWindow', Math.min(w.got, MAX), MAX, Math.max(1, Math.ceil((w.ends - Date.now()) / 3600e3)))
      : st && st.n ? T.t('opBest', Math.min(st.best, MAX), MAX) : T.t('opNotYet');
    el.querySelector('[data-view]').onclick = () => viewer(pl, g);
    el.querySelector('[data-run]').onclick = () => { UI.sound.unlock(); start(g.id); };
    return el;
  }

  /* ---------- the moves viewer ---------- */
  const FIG = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' };
  const sanOf = (n, fig) => {
    let s = n.san;
    if (fig) s = s.replace(/^[KQRBN]/, c => FIG[c]).replace(/=([QRBN])/, (_, c) => '=' + FIG[c]);
    return s + (n.nag || '');
  };
  const LV = { grey: 'lv0', red: 'lv1', yellow: 'lv3', light: 'lv5', green: 'lv6', dark: 'lv7' };
  /** The study as moves (paragraphs). Our moves are coloured by Drill.colour: grey — later, red — to
      learn, yellow — learned, green — known for sure (played by itself in the cards). */
  function movesHtml(pl, g, fig) {
    const before = new Set(); for (let n = g.start; n && n.parent; n = n.parent) before.add(n);
    const cls = n => {
      if (before.has(n)) return 'pre';
      if (n.parent.state.turn !== g.player) return 'opp';
      if (n !== n.parent.children[0]) return 'alt';
      return LV[Drill.colour(pl, g, Drill.keyOf(n.parent.state))];
    };
    const num = (n, force) => {
      const s = n.parent.state;
      return s.turn === 'w' ? `<span class="mn">${s.full}.</span>` : force ? `<span class="mn">${s.full}…</span>` : '';
    };
    const mv = (n, force) => `${num(n, force)}<span class="mv ${cls(n)}">${esc(sanOf(n, fig))}</span>`;
    // our other good moves are not shown; the opponent's other replies are. A reply line with no
    // branches of its own goes in brackets; one with branches gets its own paragraph (indented,
    // starting from its first move), and the line it left goes on in a new paragraph — so there
    // are never brackets inside brackets.
    const kids = n => (n.state.turn === g.player ? n.children.slice(0, 1) : n.children);
    const complex = a => { for (let x = a; kids(x).length; x = kids(x)[0]) if (kids(x).length > 1) return true; return false; };
    const paras = [];
    const para = depth => { const P = { depth, t: [] }; paras.push(P); return P; };
    (function walk(n, depth, P, force) {
      while (kids(n).length) {
        const [main, ...rest] = kids(n);
        P.t.push(mv(main, force)); force = false;
        const alts = rest.filter(a => !complex(a)).concat(rest.filter(complex));   // the bracketed ones first
        for (const a of alts) {
          if (!complex(a)) {
            const t = [mv(a, true)]; for (let x = a; kids(x).length; x = kids(x)[0]) t.push(mv(kids(x)[0], false));
            P.t.push(`<span class="var">(${t.join(' ')})</span>`);
          } else {
            const Q = para(depth + 1); Q.t.push(mv(a, true)); walk(a, depth + 1, Q, false);
            P = para(depth);
          }
          force = true;
        }
        n = main;
      }
    })(g.root, 0, para(0), true);
    return paras.filter(P => P.t.length).map(P => `<p class="opline" style="--d:${P.depth}">${P.t.join(' ')}</p>`).join('');
  }
  function viewer(pl, g) {
    const M = Drill.mastery(pl, g);
    const el = h(`<div class="opview"><h2></h2>
      <div class="seg opfig" role="radiogroup"><button type="button" class="segb" data-f="1">♘ ♗ ♖</button><button type="button" class="segb" data-f="0">N B R</button></div>
      <div class="oplegend"><span class="mv lv0"></span><span class="mv lv1"></span><span class="mv lv3"></span><span class="mv lv5"></span><span class="mv lv7"></span></div>
      <div class="opmoves"></div><small class="muted"></small>
      <button class="btn wide" data-close></button></div>`);
    el.querySelector('h2').textContent = T.openingName(g.id);
    const [l0, l1, l3, l5, l7] = el.querySelectorAll('.oplegend .mv');
    l0.textContent = T.t('opLv0'); l1.textContent = T.t('opLv1'); l3.textContent = T.t('opLv3'); l5.textContent = T.t('opLv5'); l7.textContent = T.t('opLv7');
    el.querySelector('small.muted').textContent = T.t('opMastery', M.learned, M.total, M.studying, M.green);
    el.querySelector('[data-close]').textContent = T.t('done');
    const draw = () => {
      el.querySelector('.opmoves').innerHTML = movesHtml(pl, g, figurine);
      el.querySelectorAll('.opfig .segb').forEach(b => { const on = (b.dataset.f === '1') === figurine; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    };
    el.querySelectorAll('.opfig .segb').forEach(b => b.onclick = () => { figurine = b.dataset.f === '1'; draw(); });
    draw();
    const close = UI.modal(el);
    el.querySelector('[data-close]').onclick = () => close();
  }

  /* ---------- the moves being learned, by chance ---------- */
  /** 34% · 4,2% · 0,3% · <0,1% (in the language's number format). */
  function pctOf(x) {
    const v = x * 100, loc = T.locale(), f = n => n.toLocaleString(loc, { maximumFractionDigits: 1 });
    return (v >= 10 ? Math.round(v) : v >= 0.1 ? f(v) : '<' + f(0.1)) + '%';
  }
  /** A weight: 246, 1, 1/3, 1/9… */
  const weightOf = w => (w >= 1 ? String(Math.round(w * 100) / 100) : '1/' + Math.round(1 / w));
  /** The whole line from the study's first move to the target move (the target coloured by its level). */
  function lineHtml(target, cls, fig) {
    const ns = []; for (let n = target; n && n.parent; n = n.parent) ns.unshift(n);
    return ns.map((n, i) => {
      const s = n.parent.state, num = s.turn === 'w' ? `<span class="mn">${s.full}.</span>` : i === 0 ? `<span class="mn">${s.full}…</span>` : '';
      return `${num}<span class="mv ${n === target ? cls : 'pre'}">${esc(sanOf(n, fig))}</span>`;
    }).join(' ');
  }
  /** Every move that can be an opening card now (Drill.cards — red moves and the leaves), the most likely
      first: the chance among the opening cards and the weight (red: 1 + the moves of ours behind it), the
      line, the opening (+ how many other checked openings have the same move, Drill.openingsWith). */
  function queue(pl) {
    const cs = Drill.cards(pl).sort((a, b) => b.weight - a.weight), ch = Drill.chances(cs);
    const el = h(`<div class="opqueue"><h2></h2><p class="muted oqsub"></p><p class="oqoff" hidden></p><ol class="oqlist"></ol>
      <button class="btn wide" data-close></button></div>`);
    el.querySelector('h2').textContent = T.t('opQueue');
    el.querySelector('.oqsub').textContent = T.t(cs.length ? 'opQueueSub' : 'opQueueEmpty');
    const share = Number.isFinite(pl.openingShare) ? pl.openingShare : CONFIG.drill.defaultShare;
    if (cs.length && share <= 0) { const o = el.querySelector('.oqoff'); o.hidden = false; o.textContent = T.t('opQueueOff'); }
    const list = el.querySelector('.oqlist');
    cs.forEach((c, i) => {
      const more = Drill.openingsWith(pl, Drill.moveKey(c.key, c.move.uci)).filter(g => g !== c.g).length;
      const li = h(`<li><div class="oqp"><b></b><small></small></div><div class="oqbody"><div class="oqline">${lineHtml(c.move, LV[Drill.colour(pl, c.g, c.key)], figurine)}</div><small></small></div></li>`);
      li.querySelector('.oqp b').textContent = pctOf(ch[i]);
      li.querySelector('.oqp small').textContent = T.t('opQueueWeight', weightOf(c.weight));
      li.querySelector('.oqbody small').textContent = T.openingName(c.g.id) + (more ? ' ' + T.t('opQueueMore', more) : '');
      list.append(li);
    });
    el.querySelector('[data-close]').textContent = T.t('done');
    const close = UI.modal(el);
    el.querySelector('[data-close]').onclick = () => close();
  }

  /* ---------- learning one opening ---------- */
  function start(id) {
    end();
    const g = gameOf(id); if (!g) return;
    run = { id, g, board: null, ctrl: null };
    Progress.markBusy(Progress.current().id, true);
    App.show('opening');
    begin();
  }
  function end() {
    if (!run) return;
    App.hidePause();
    if (run.ctrl) run.ctrl.dispose();
    if (run.board) run.board.destroy();
    run.ctrl = null; run.board = null;
    const pl = Progress.current(); if (pl) Progress.markBusy(pl.id, false);
  }

  function runScreen() {
    if (!run) { App.show('openings'); return null; }
    const el = h(`<section class="play opening">
      <header class="playbar">
        <button class="icon-btn" data-quit aria-label="${esc(T.t('quit'))}">✕</button>
        <span class="pav" aria-hidden="true">${Progress.current().avatar}</span>
        <div class="ptrack"><div class="ptxt"><b></b><span></span></div><div class="bar"><i></i></div></div>
        <div class="hearts lives5" aria-label="${esc(T.t('lives'))}"></div>
      </header>
      <div class="arena">
        <div id="board"></div>
        <div class="side">
          <div class="study">${UI.cat()}<div class="bubble" id="say" aria-live="polite"></div></div>
          <div class="sheet card" id="sheet" hidden></div>
        </div>
      </div>
    </section>`);
    el.querySelector('.ptxt b').innerHTML = `${OpeningArt.html(run.g, 'ptart')} ${esc(T.openingName(run.id))}`;
    el.querySelector('[data-quit]').onclick = () => UI.confirm(T.t('quitConfirm'), T.t('quit'), () => App.go('openings', listArg()));
    run.board = new BoardController(el.querySelector('#board'));
    return el;
  }

  /** Back to the list the opening came from. */
  const listArg = () => (run && run.g.kind === 'adult' ? 'adult' : undefined);
  function say(text) { const b = $('#say'); if (!b) return; b.textContent = text; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
  function hearts(lives, animate) {
    const el = $('.hearts'); if (!el) return;
    el.innerHTML = Array.from({ length: P.lives }, (_, i) => UI.heart(i < lives ? 'full' : 'lost')).join('');
    if (animate) { const s = el.querySelectorAll('svg')[lives]; if (s) s.classList.add('lose'); }
  }
  function progress() {
    const c = run && run.ctrl; if (!c) return;
    $('.ptxt span').textContent = T.t('opMoveOf', Math.min(c.done + 1, c.total), c.total);
    $('.ptrack .bar i').style.width = Math.round(c.done / c.total * 100) + '%';
  }
  /** A short green blink of the board: a good move, just not the one we learn. */
  function blink(ms) {
    const b = run && run.board && run.board.el; if (!b) return;
    b.classList.remove('good'); void b.offsetWidth; b.classList.add('good');
    setTimeout(() => b.classList.remove('good'), ms);
  }

  function begin() {
    const pl = Progress.current();
    $('#sheet').hidden = true;
    hearts(P.lives);
    const c = run.ctrl = new OpeningController(run.board, run.g, {
      lives: P.lives,
      pauseMs: App.pauseSecOf(pl) * 1000,
      onEvent: (type, d) => {
        if (type === 'line-start') { say(d.index ? T.t('opNextLine') : T.t('opStart', T.openingName(run.id), run.g.player)); progress(); }
        else if (type === 'your-turn') { if (!d.first) say(T.t('opYourTurn')); progress(); }
        else if (type === 'correct') { UI.sound.good(); say((d.node.nag && T.t('nag')[d.node.nag]) || T.t('opCorrect')); progress(); }
        else if (type === 'guided-move') { say(T.t('opGuided')); progress(); }
        else if (type === 'alt') { UI.sound.good(); blink(d.ms); say(T.t('opAlt')); }
        else if (type === 'wrong') { UI.sound.bad(); UI.vibrate(90); hearts(c.lives, d.lives > 0); say(d.arrow ? T.t('opWrongArrow') : T.t('opWrong', d.lives)); }
        else if (type === 'pause') App.showPause(run.board.el, d.ms);
        else if (type === 'resume') App.hidePause();
        else if (type === 'tour') { UI.sound.bad(); UI.vibrate(90); hearts(0, true); say(T.t('opTour')); }
        else if (type === 'guide-turn') progress();
        else if (type === 'guide-wrong') { UI.vibrate(40); say(T.cat.guideWrong()); }
        else if (type === 'line-done') { if (!d.last) { UI.sound.win(); UI.confetti(d.main ? 60 : 40); say(T.t(d.main ? 'opMainDone' : 'opLineDone', d.bonus)); } }
        else if (type === 'done') finish(d);
      },
    });
    progress();
    c.start();
  }

  function finish(d) {
    const pl = Progress.current();
    const rec = Progress.recordOpening(pl, run.id, d.total);
    UI.sound.big(); UI.confetti(rec.award ? 140 : 40); progress();
    say(T.t('opDone', rec.award));
    $('.ptrack .bar i').style.width = '100%';
    const sh = $('#sheet');
    sh.innerHTML = `<div class="opres">
        <div><span>${esc(T.t('opSheetMain'))}</span><b>+${d.main}</b></div>
        ${run.ctrl.lines.length > 1 ? `<div><span>${esc(T.t('opSheetLines'))}</span><b>+${d.lines}</b></div>` : ''}
        <div><span>${esc(d.tour ? T.t('opSheetTour') : T.t('opSheetLives', d.lives))}</span><b>+${d.end}</b></div>
        ${rec.before ? `<div class="sub"><span>${esc(T.t('opSheetRun'))}</span><b>${d.total}</b></div>
        <div class="sub"><span>${esc(T.t('opSheetBefore'))}</span><b>−${Math.min(rec.before, d.total)}</b></div>
        <div class="tot"><span>${esc(T.t('opSheetNew'))}</span><b>⭐ +${rec.award}</b></div>`
        : `<div class="tot"><span>${esc(T.t('opSheetTotal'))}</span><b>⭐ ${d.total}</b></div>`}
      </div>
      <div class="row2"><button class="btn ghost" data-again>${esc(T.t('again'))}</button><button class="btn" data-next>${esc(rec.lessonDone ? T.t('lessonSummary') : T.t('toOpenings'))}</button></div>`;
    sh.hidden = false;
    sh.querySelector('[data-again]').onclick = () => start(run.id);
    sh.querySelector('[data-next]').onclick = () => {
      if (rec.lessonDone) { end(); run = null; App.show('results', Object.assign({ vol: PuzzleSource.getMixed() }, rec.lessonDone)); UI.sound.big(); }
      else App.go('openings', listArg());
    };
    sh.querySelector('[data-next]').focus({ preventScroll: true });
  }

  App.screen('openings', listScreen);
  App.screen('opening', runScreen, () => { end(); run = null; });
  App.openings = { start, run: () => run, movesHtml };
})();
