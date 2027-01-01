/* app/play.js — a lesson: the board, the cat's lines, hearts, the think-pause
   after a mistake and the result sheet after each card. A card is a puzzle
   (PuzzleController) or, with the player's share, an opening card (DrillController,
   game/drill.js) — while the checked openings have moves to learn — or, with its own share, a mistake of the
   player's games (app/mistakes.js inLesson: the «Ошибки» book, the volumes switched on — v162; none on — no share). The two shares together above 100% — no puzzles,
   openings and mistakes in proportion (pickKind). Opening cards and the books
   marked «more often» / «off» (PuzzleSource.pickLesson) are only for the main Solve (all books);
   a book chosen on the shelf gives its own puzzles and nothing else. Owns no chess logic. */
(function () {
  const { h, esc, $ } = UI;
  const T = Texts;
  let session = null;     // { vol, board, puzzle, z, card } while a lesson is open (card — an opening card)

  function start(vol) {
    const pl = Progress.current();
    end();
    session = { vol, board: null, puzzle: null, z: null };
    if (vol.mixed && Progress.mkShareOf(pl) > 0 && !App.mistakes) App.loadGame().catch(e => console.warn('mistakes:', e));   // the mistakes' code, for the next cards
    Progress.markBusy(pl.id, true);
    App.show('play');
    loadPuzzle();
  }
  function end() {
    if (!session) return;
    App.hidePause();
    if (App.mistakes && App.mistakes.session() && App.mistakes.session().lesson) App.mistakes.end();
    if (session.puzzle) session.puzzle.dispose();
    if (session.board) session.board.destroy();
    session.puzzle = null; session.board = null;
    const pl = Progress.current(); if (pl) Progress.markBusy(pl.id, false);
  }

  function playScreen() {
    const el = h(`<section class="play">
      <header class="playbar">
        <button class="icon-btn" data-quit aria-label="${esc(T.t('quit'))}">✕</button>
        <span class="pav" aria-hidden="true">${Progress.current().avatar}</span>
        <div class="ptrack"><div class="ptxt"><b></b><span></span></div><div class="bar"><i></i></div></div>
        <div class="hearts" aria-label="${esc(T.t('tries'))}"></div>
      </header>
      <div class="arena">
        <div id="board"></div>
        <div class="side">
          <div class="study">${UI.cat()}<div class="bubble" id="say" aria-live="polite"></div></div>
          <p class="mkfrom" hidden><b></b><span class="muted"></span></p>
          <div class="tools" id="tools"><span></span><div class="score" aria-label="${esc(T.t('ratingCap'))}">🏅 <b id="rating"></b></div></div>
          <div class="sheet card" id="sheet" hidden></div>
        </div>
      </div>
    </section>`);
    el.querySelector('[data-quit]').onclick = () => UI.confirm(T.t('quitConfirm'), T.t('quit'), () => App.go('home'));
    session.board = new BoardController(el.querySelector('#board'));
    return el;
  }

  function say(text) { const b = $('#say'); if (!b) return; b.textContent = text; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
  function updateHeader(L) {
    const pl = Progress.current(), GOAL = App.GOAL;
    L = L || App.lessonView(pl);
    $('.ptxt b').textContent = T.t('lessonN', L.num);
    $('.ptxt span').textContent = T.t('ofGoal', Math.min(L.pts, GOAL), GOAL);
    $('.ptrack .bar i').style.width = Math.min(100, Math.round(L.pts / GOAL * 100)) + '%';
    $('#rating').textContent = pl.rating;
  }
  function updateHearts(left, animate) {
    const el = $('.hearts'), tries = CONFIG.triesBeforeAnswer;
    el.innerHTML = Array.from({ length: tries }, (_, i) => UI.heart(i < left ? 'full' : 'lost')).join('');
    if (animate) { const s = el.querySelectorAll('svg')[left]; if (s) s.classList.add('lose'); }
  }

  /** The next card's kind in the main lesson by the player's shares (%): 'mistake', 'opening' or 'puzzle'; together
      above 100 — no puzzles, the two in proportion. A kind with nothing to play gives way to the next. */
  // the mistakes' share as it works: 0 while no volume of «Ошибки» is on (v162, Progress.mkShareOf)
  const sharesOf = pl => [Number.isFinite(pl.openingShare) ? pl.openingShare : CONFIG.drill.defaultShare, Progress.mkShareOf(pl)];
  function pickKind(pl) {
    const [o, m] = sharesOf(pl);
    const r = Math.random() * Math.max(100, o + m);
    return r < m ? 'mistake' : r < m + o ? 'opening' : 'puzzle';
  }
  function loadPuzzle(L) {
    if (L) return finishLesson(L);   // a mistake card ended the lesson
    App.hidePause();
    const pl = Progress.current(), lesson = !!session.vol.mixed;   // the main Solve; else one book from the shelf
    // no mistakes' share — as before: an opening card by its share (Drill.maybe), else a puzzle
    if (lesson && !(Progress.mkShareOf(pl) > 0)) { const c = Drill.maybe(pl); if (c) return loadCard(c); }
    const kind = lesson && Progress.mkShareOf(pl) > 0 ? pickKind(pl) : 'puzzle';
    const from = $('.mkfrom'); if (from) from.hidden = true;
    if (kind === 'mistake' && App.mistakes) {
      if (session.puzzle) { session.puzzle.dispose(); session.puzzle = null; }
      session.z = null; session.card = null;
      $('#sheet').hidden = true; $('#tools').hidden = false;
      updateHeader();
      if (App.mistakes.inLesson(session.board, loadPuzzle)) return;
    }
    // a mistake with none to play: an opening card if puzzles are off (the shares together 100 or more)
    const card = kind === 'opening' || (kind === 'mistake' && sharesOf(pl)[0] + sharesOf(pl)[1] >= 100) ? Drill.pick(pl) : null;
    if (card) return loadCard(card);
    session.card = null;
    $('.hearts').hidden = false;
    const z = session.z = lesson ? PuzzleSource.pickLesson(pl) : PuzzleSource.pickNext(session.vol, pl);
    if (session.puzzle) session.puzzle.dispose();
    $('#sheet').hidden = true; $('#tools').hidden = false;
    updateHeader(); updateHearts(CONFIG.triesBeforeAnswer);
    if (!z) { say(T.t('soonPuzzles')); return; }
    const pc = session.puzzle = new PuzzleController(session.board, z, {
      tries: CONFIG.triesBeforeAnswer,
      pauseMs: k => k * App.pauseSecOf(pl) * 1000,
      onEvent: (type, data) => {
        if (type === 'intro') say(T.cat.opponent());
        else if (type === 'your-turn') { say(data.first ? T.goal(z, pc.player) : T.cat.continueTurn()); }
        else if (type === 'correct') { UI.sound.good(); say(T.cat.correct()); }
        else if (type === 'wrong') { UI.sound.bad(); UI.vibrate(90); updateHearts(pc.left, true); say(T.cat.wrong(data.left)); }
        else if (type === 'pause') { App.showPause(session.board.el, data.ms); }
        else if (type === 'resume') { App.hidePause(); }
        else if (type === 'guided') { UI.sound.bad(); UI.vibrate(90); updateHearts(0, true); say(T.cat.guided()); }
        else if (type === 'guide-turn') { if (!data.first) say(T.cat.guideTurn()); }
        else if (type === 'guide-wrong') { UI.vibrate(40); say(T.cat.guideWrong()); }
        else if (type === 'done') onDone(z, data);
        else if (type === 'replay-start') { $('#sheet').hidden = true; $('#tools').hidden = false; say(T.cat.replay()); }
        else if (type === 'replay-done') { $('#sheet').hidden = false; $('#tools').hidden = true; say(T.cat.replayDone()); }
        else if (type === 'broken') { console.warn('Puzzle could not be played:', z.id); loadPuzzle(); }
      },
    });
    pc.start();
  }
  /* ---------- an opening card (game/drill.js): the way from the start, then the target move ---------- */
  function loadCard(card) {
    const pl = Progress.current();
    if (session.puzzle) session.puzzle.dispose();
    session.z = null; session.card = card;
    $('#sheet').hidden = true; $('#tools').hidden = false;
    $('.hearts').hidden = true;
    updateHeader();
    const name = T.openingName(card.g.id);
    const dc = session.puzzle = new DrillController(session.board, card, {
      player: pl,
      pauseMs: App.pauseSecOf(pl) * 1000,
      onEvent: (type, d) => {
        if (type === 'start') say(card.path.some(n => n.parent.state.turn === card.g.player) ? T.t('drillWay', name) : T.t('drillIntro', name));
        else if (type === 'route-turn') say(T.t('drillRoute'));
        else if (type === 'route-ok') { UI.sound.good(); say(T.cat.correct()); }
        else if (type === 'reached') { if (d.point) { UI.sound.win(); UI.confetti(70); say(T.t('drillReached')); } }
        else if (type === 'your-turn') say(d.arrow ? T.t('drillArrow', name) : T.t('drillPlay', name, card.g.player));
        else if (type === 'alt') { UI.sound.good(); blink(d.ms); say(T.t('opAlt')); }
        else if (type === 'wrong') { UI.sound.bad(); UI.vibrate(90); say(T.t(d.route ? 'drillWrongRoute' : 'drillWrong')); }
        else if (type === 'pause') App.showPause(session.board.el, d.ms);
        else if (type === 'resume') { App.hidePause(); say(T.cat.guideTurn()); }
        else if (type === 'guide-turn') say(T.cat.guideTurn());
        else if (type === 'done') onCardDone(card, d);
      },
    });
    dc.start();
  }
  /** A short green blink of the board: a good move, just not the one we learn. */
  function blink(ms) {
    const b = session && session.board && session.board.el; if (!b) return;
    b.classList.remove('good'); void b.offsetWidth; b.classList.add('good');
    setTimeout(() => b.classList.remove('good'), ms);
  }
  /** The move's level after a card: dots while it is being learned, then its colour (learned / for sure / perfectly). */
  function levelHtml(lv) {
    const D = CONFIG.drill;
    if (lv < D.maxLevel) return `<b>${'●'.repeat(lv)}${'○'.repeat(D.maxLevel - lv)}</b>`;
    const [cls, key] = lv >= D.darkLevel ? ['lv7', 'opLv7'] : lv > D.greenLevel ? ['lv6', 'opLv5'] : lv >= D.greenLevel ? ['lv5', 'opLv5'] : ['lv3', 'opLv3'];
    return `<b class="mv ${cls}">${esc(T.t(key))}</b>`;
  }
  function onCardDone(card, d) {
    const pl = Progress.current(), kind = d.kind;
    const rec = Progress.recordDrill(pl, card, d);
    updateHeader(rec.lesson);
    // fireworks only for points; meeting a new move (no points) — just the cat's kind words
    if (rec.points) { UI.sound.win(); UI.confetti(rec.learned ? 110 : 60); UI.vibrate(40); }
    else if (kind === 'shown') UI.sound.good();
    say(rec.lessonDone ? T.cat.lessonDone() : rec.routeFail ? T.t('drillRouteFail') : rec.learned ? T.t('drillLearned')
      : T.t(kind === 'shown' ? 'drillShown' : kind === 'wrong' ? 'drillAfterWrong' : 'drillGood'));
    const sh = $('#sheet');
    const badge = rec.points ? Array.from({ length: rec.points }, () => UI.star('on')).join('')
      : kind === 'shown' ? '<span class="sprout" aria-hidden="true">🤝</span>' : '<span class="sprout" aria-hidden="true">🌱</span>';
    sh.innerHTML = `<div class="res-row">
        <div class="starrow" role="img" aria-label="${esc('+' + T.points(rec.points))}">${badge}</div>
        ${rec.routeFail ? '' : `<div class="res-rating drill-lv"><small>${esc(T.t('drillLevel'))}</small>${levelHtml(rec.level)}</div>`}
      </div>
      <div class="row2"><button class="btn" data-next>${esc(rec.lessonDone ? T.t('lessonSummary') : T.t('next'))}</button></div>`;
    sh.hidden = false; $('#tools').hidden = true;
    sh.querySelector('[data-next]').onclick = () => (rec.lessonDone ? finishLesson(rec.lessonDone) : loadPuzzle());
    sh.querySelector('[data-next]').focus({ preventScroll: true });
  }

  /** After a puzzle: stars (or a sprout), rating change, next / again. */
  function onDone(z, result) {
    const pl = Progress.current();
    const rec = Progress.record(pl, z, result);
    const kind = result.guided ? 'shown' : result.mistakes ? 'mistakes' : 'clean';
    updateHeader(rec.lesson);
    setTimeout(() => {
      if (App.current() !== 'play' || !session || session.z !== z) return;
      if (kind !== 'shown') { UI.sound.win(); UI.confetti(kind === 'clean' ? 110 : 50); UI.vibrate(40); }
      say(rec.lessonDone ? T.cat.lessonDone() : T.cat.done(kind));
      const dCls = rec.delta > 0 ? 'up' : rec.delta < 0 ? 'down' : '';
      const badge = kind === 'shown'
        ? '<span class="sprout" aria-hidden="true">🌱</span>'
        : Array.from({ length: rec.points }, () => UI.star('on')).join('');
      const sh = $('#sheet');
      sh.innerHTML = `<div class="res-row">
          <div class="starrow ${kind}" role="img" aria-label="${esc(kind === 'shown' ? T.t('solutionShown') : '+' + T.points(rec.points))}">${badge}</div>
          <div class="res-rating"><small>${esc(T.t('rating'))}</small><b>${rec.rating}</b><em class="${dCls}">${T.signed(rec.delta)}</em></div>
        </div>
        <div class="row2">${kind === 'shown' ? `<button class="btn ghost" data-replay>${esc(T.t('again'))}</button>` : ''}<button class="btn" data-next>${esc(rec.lessonDone ? T.t('lessonSummary') : kind === 'shown' ? T.t('next') : T.t('nextPuzzle'))}</button></div>`;
      sh.querySelectorAll('.starrow .on').forEach((s, i) => { s.style.animationDelay = (i * 0.18) + 's'; });
      sh.hidden = false; $('#tools').hidden = true;
      sh.querySelector('[data-next]').onclick = () => (rec.lessonDone ? finishLesson(rec.lessonDone) : loadPuzzle());
      const rp = sh.querySelector('[data-replay]');
      if (rp) rp.onclick = () => session.puzzle.replaySolution();
      sh.querySelector('[data-next]').focus({ preventScroll: true });
    }, 350);
  }
  function finishLesson(L) {
    const run = Object.assign({ vol: session.vol }, L);
    end(); session = null;
    App.show('results', run);
    UI.sound.big(); UI.confetti(150);
  }

  App.screen('play', playScreen, end);
  App.play = { start, end, session: () => session, pickKind };
})();
