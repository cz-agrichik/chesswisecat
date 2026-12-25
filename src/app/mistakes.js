/* app/mistakes.js — «Ошибки»: the child's own mistakes from the games with Maia, to play again (comes with the games'
   code: app.js GAME_FILES — it needs Stockfish, game/engines.js).

   The book (on this device only, like the analysis — localStorage MKBOOK_KEY, not in the progress, not synced):
   every mistake of our themes the analysis of a game finds (app/game.js «Анализировать» → level/mistakes.js) goes in
   at once (not «без темы», not «не ошибка на нашем уровне» — this book is the themes) —
   { playerId: { id: { id: gameId:ply, gid, ply, fen0 — the position before the opponent's last move (null: the
   child's first move of the game), opp — that move, fen — the position before the mistake, uci — the mistake,
   cls — its class (how bad: what a good move must beat), theme, col, alts — the good answers, lv — the level of the
   analysis, t; and how it went: n — times played, ok — solved without a slip, s — the last result, last } } }.
   A game analysed again — its mistakes replaced (their counts kept); a game deleted — its mistakes go too. Games
   analysed before the book existed come in when the page opens (from the analysis kept, MISTAKES_KEY).

   The page ('mistakes'): «Играть мои ошибки» (all), then a volume for each of our themes (level/mistakes.js order):
   how many, how many solved. Playing ('mkplay'): the opponent's last move, then the child's turn. Not one right answer:
   the move is judged by Stockfish — a good move is two classes better than the mistake was (level/mistakes.js goodTo),
   a mate always. Two hearts: a wrong move — the heart, the grey think-pause (as in the puzzles); both gone — the arrows
   of all the good answers, and one of them to play. Then the result and the next one: the ones not yet solved without
   a slip first, the ones played longest ago first. No rating, no history. */
(function () {
  const { h, esc, $ } = UI;
  const T = Texts;
  const MKBOOK_KEY = 'chesswisecat.mistakebook.v1';
  const LIVES = 2;
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const COL = { r: '#DF5353', y: '#E8B10C', n: '#9AA0A6', g: '#22AC38' };   // as the game viewer (app/game.js MK_COL)

  /* ---------- the book ---------- */
  const all = () => { try { return JSON.parse(localStorage.getItem(MKBOOK_KEY) || '{}') || {}; } catch (e) { return {}; } };
  const save = a => { try { localStorage.setItem(MKBOOK_KEY, JSON.stringify(a)); } catch (e) { /* storage full or unavailable */ } };
  // only the mistakes of our themes (level/mistakes.js: 0…5 — activity, poor development, a hanging piece, a tactic, a mate);
  // «без темы» and «не ошибка на нашем уровне» are not for this book
  const THEMED = 6;
  const itemsOf = pl => Object.values(all()[pl.id] || {}).filter(it => it.theme < THEMED);

  /** A game's mistakes into the book (those of an earlier analysis of it replaced; how each went — kept). */
  function addGame(pl, rec, x, lv) {
    const a = all(), mine = a[pl.id] || (a[pl.id] = {});
    const old = {};
    for (const [id, it] of Object.entries(mine)) if (it.gid === rec.id) { old[id] = it; delete mine[id]; }
    const ms = String(rec.m || '').split(' ').filter(Boolean), fens = [START];
    let s = ChessCore.parseFEN(START);
    for (const u of ms) { const m = ChessCore.findMove(s, u); if (!m) break; s = ChessCore.make(s, m); fens.push(ChessCore.toFEN(s)); }
    for (const e of x) {
      if (e.ply >= fens.length - 1 || e.theme >= THEMED) continue;
      const id = `${rec.id}:${e.ply}`, was = old[id] || {};
      mine[id] = { id, gid: rec.id, ply: e.ply, fen0: e.ply ? fens[e.ply - 1] : null, opp: e.ply ? ms[e.ply - 1] : null, fen: fens[e.ply],
        uci: e.uci, cls: e.cls, theme: e.theme, col: e.col, alts: e.alts.map(a => a.uci), lv, t: was.t || Date.now(),
        n: was.n || 0, ok: was.ok || 0, s: was.s || null, last: was.last || 0 };
    }
    save(a);
  }
  function removeGame(pl, gid) {
    const a = all(), mine = a[pl.id]; if (!mine) return;
    for (const [id, it] of Object.entries(mine)) if (it.gid === gid) delete mine[id];
    save(a);
  }
  /** Games analysed before the book: their mistakes in (once — a game already there is not touched). */
  function importOld(pl) {
    const have = new Set(itemsOf(pl).map(it => it.gid));
    for (const g of pl.games || []) {
      if (have.has(g.id)) continue;
      const r = App.game.mistakesOf(pl, g.id);
      if (r && r.x && r.x.some(e => e.theme < THEMED)) addGame(pl, g, r.x, r.lv);
    }
  }
  function record(pl, id, kind) {
    const a = all(), it = (a[pl.id] || {})[id]; if (!it) return;
    it.n++; it.last = Date.now(); it.s = kind; if (kind === 'clean') it.ok++;
    save(a);
  }
  /** The next one: not yet solved without a slip first, then the one played longest ago (not the one just played). */
  function pick(items, lastId) {
    const pool = items.length > 1 ? items.filter(it => it.id !== lastId) : items;
    return pool.slice().sort((a, b) => (a.ok > 0) - (b.ok > 0) || a.last - b.last || Math.random() - 0.5)[0] || null;
  }

  /* ---------- the page: all, then the volumes by theme ---------- */
  function pageScreen() {
    const pl = Progress.current();
    importOld(pl);
    const items = itemsOf(pl), names = T.t('mkThemes');
    const el = h(`<section class="page mkpage"><h1></h1>
      <button class="cta" data-all><span class="cta-play" aria-hidden="true"></span><span class="cta-txt"><b></b><small></small></span></button>
      <div class="mkvols"></div></section>`);
    el.querySelector('h1').textContent = T.t('mkSection');
    const cta = el.querySelector('[data-all]');
    cta.querySelector('b').textContent = T.t('mkPlayAll');
    if (!items.length) {
      cta.disabled = true; cta.querySelector('small').textContent = T.t('mkNoneYet');
      el.append(h(`<p class="card mkempty">${esc(T.t('mkEmpty'))}</p>`));
      return el;
    }
    cta.querySelector('small').textContent = T.t('mkCount', items.length, items.filter(it => it.ok).length);
    cta.onclick = () => { UI.sound.unlock(); start(null); };
    const vols = el.querySelector('.mkvols');
    names.forEach((name, th) => {
      const its = items.filter(it => it.theme === th); if (!its.length) return;
      const ok = its.filter(it => it.ok).length;
      const b = h(`<button class="card mkvol" data-theme="${th}"><b></b><small></small><span class="bar"><i style="width:${Math.round(ok / its.length * 100)}%"></i></span></button>`);
      b.querySelector('b').textContent = name;
      b.querySelector('small').textContent = T.t('mkVolCount', ok, its.length);
      b.onclick = () => { UI.sound.unlock(); start(th); };
      vols.append(b);
    });
    return el;
  }

  /* ---------- playing ---------- */
  let session = null;   // { theme, board, it, lastId, M (level/mistakes.js), timers }
  function start(theme) {
    end();
    session = { theme, board: null, it: null, lastId: null, M: null, timers: new Set() };
    Progress.markBusy(Progress.current().id, true);
    App.show('mkplay');
    Engines.mistakes().then(M => { if (session) { session.M = M; next(); } }, e => { console.warn('mistakes:', e); say(T.t('gLvFail')); });
  }
  function end() {
    if (!session) return;
    App.hidePause();
    for (const t of session.timers) clearTimeout(t);
    if (session.board) { session.board.setInteractive(null); session.board.onAttempt = () => {}; session.board.destroy(); }
    const pl = Progress.current(); if (pl) Progress.markBusy(pl.id, false);
    session = null;
  }
  const later = (ms, fn) => { const s = session; const t = setTimeout(() => { if (session === s) { s.timers.delete(t); fn(); } }, ms); s.timers.add(t); };
  function say(text) { const b = $('#say'); if (!b) return; b.textContent = text; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
  function hearts(left, animate) {
    const el = $('.hearts'); if (!el) return;
    el.innerHTML = Array.from({ length: LIVES }, (_, i) => UI.heart(i < left ? 'full' : 'lost')).join('');
    if (animate) { const s = el.querySelectorAll('svg')[left]; if (s) s.classList.add('lose'); }
  }
  const sf = fen => Engines.analyse(fen);
  const sanOf = (state, u) => { const m = ChessCore.findMove(state, u); return m ? GameController.san(state, m) : u; };

  function playScreen() {
    const el = h(`<section class="play mkplay">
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
          <p class="mkfrom"><b></b><span class="muted"></span></p>
          <div class="sheet card" id="sheet" hidden></div>
        </div>
      </div>
    </section>`);
    el.querySelector('[data-quit]').onclick = () => App.go('mistakes');
    session.board = new BoardController(el.querySelector('#board'));
    say(T.t('mkPrep'));
    return el;
  }

  function next() {
    const pl = Progress.current(), s = session;
    const items = itemsOf(pl).filter(it => s.theme == null || it.theme === s.theme);
    const it = s.it = pick(items, s.lastId);
    $('#sheet').hidden = true;
    if (!it) { say(T.t('mkEmpty')); return; }
    s.lastId = it.id; s.left = LIVES; s.slips = 0; s.guided = false; s.phase = 'intro';
    const ok = items.filter(x => x.ok).length;
    $('.ptxt b').textContent = T.t('mkSection');   // the theme — under the cat (its names are long)
    $('.ptxt span').textContent = T.t('mkVolCount', ok, items.length);
    $('.ptrack .bar i').style.width = Math.round(ok / items.length * 100) + '%';
    const g = (pl.games || []).find(x => x.id === it.gid);
    $('.mkfrom b').textContent = T.t('mkThemes')[it.theme];
    $('.mkfrom span').textContent = g ? T.t('mkFrom', g.e, new Date(g.t0).toLocaleDateString(T.locale(), { day: 'numeric', month: 'short' })) : '';
    hearts(LIVES);
    const board = s.board, st = ChessCore.parseFEN(it.fen);
    s.player = st.turn;
    s.ref = sf(it.fen);   // the yardstick, while the opponent moves
    board.onAttempt = m => attempt(m);
    board.setInteractive(null);
    if (it.fen0 && it.opp) {
      const s0 = ChessCore.parseFEN(it.fen0), om = ChessCore.findMove(s0, it.opp);
      board.setPosition(s0, s.player);
      say(T.cat.opponent());
      later(900, () => { if (om) board.playMove(om); s.oppMove = om; toPlayer(); });
    } else { board.setPosition(st, s.player); s.oppMove = null; toPlayer(); }
  }
  function toPlayer() {
    const s = session;
    s.phase = 'player'; s.board.setInteractive(s.player);
    if (s.guided) say(T.t('mkGuided')); else say(T.t('mkGoal'));
  }
  /** The arrows of the good answers (none kept — Stockfish's best). */
  async function guide() {
    const s = session, it = s.it;
    s.guided = true;
    let arrows = it.alts.slice();
    if (!arrows.length) { const r = await sf(it.fen); if (r.best) arrows = [r.best]; }
    if (session !== s) return;
    s.arrows = arrows;
    s.board.clearHints();
    const st = ChessCore.parseFEN(it.fen);
    for (const u of arrows) { const m = ChessCore.findMove(st, u); if (m) s.board.showArrow(m.from, m.to, 'solution'); }
    toPlayer();
  }

  async function attempt(m) {
    const s = session; if (!s || s.phase !== 'player') return;
    const it = s.it, u = ChessCore.uci(m);
    if (s.guided) {   // the arrows: one of them, nothing else
      if (!s.arrows.includes(u)) { s.board.reject(m); UI.vibrate(40); say(T.cat.guideWrong()); return; }
      s.board.playMove(m); return done('shown', u);
    }
    s.phase = 'checking'; s.board.setInteractive(null);
    const status = s.board.playMove(m);
    say(T.t('mkChecking'));
    let good;
    if (status === 'mate') good = true;
    else {
      try {
        const [ref, after] = await Promise.all([s.ref, sf(ChessCore.toFEN(s.board.state))]);
        good = s.M.lossOf(ref.score, after.score, s.player) <= s.M.goodTo(it.cls);
      } catch (e) { console.warn('mistakes:', e); good = it.alts.includes(u); }   // no Stockfish: the answers kept
    }
    if (session !== s) return;
    if (good) { UI.sound.good(); return done(s.slips ? 'mistakes' : 'clean', u); }
    // wrong: the heart, back to the position, the think-pause (both hearts gone — the arrows)
    UI.sound.bad(); UI.vibrate(90);
    s.slips++; s.left--;
    hearts(s.left, true);
    s.board.setPosition(ChessCore.parseFEN(it.fen), s.player);
    if (s.oppMove) s.board.setLastMove(s.oppMove);
    if (s.left <= 0) { say(T.cat.guided()); s.phase = 'guided-wait'; later(900, guide); return; }
    say(T.cat.wrong(s.left));
    const ms = App.pauseSecOf(Progress.current()) * 1000 * s.slips;
    if (ms > 0) {
      s.phase = 'paused'; App.showPause(s.board.el, ms);
      later(ms, () => { App.hidePause(); toPlayer(); });
    } else toPlayer();
  }

  function done(kind, u) {
    const s = session, it = s.it, pl = Progress.current();
    s.phase = 'done'; s.board.setInteractive(null);
    record(pl, it.id, kind);
    if (kind !== 'shown') { UI.sound.win(); UI.confetti(kind === 'clean' ? 90 : 40); }
    say(kind === 'shown' ? T.t('mkShownDone') : T.cat.done(kind));
    // the other good answers too: as arrows, and named
    const st = ChessCore.parseFEN(it.fen), others = it.alts.filter(a => a !== u);
    s.board.clearHints();
    for (const a of others) { const m = ChessCore.findMove(st, a); if (m) s.board.showArrow(m.from, m.to, 'alt'); }
    const sh = $('#sheet');
    const badge = kind === 'shown' ? '🌱' : kind === 'clean' ? '🎉' : '👍';
    sh.innerHTML = `<div class="mkres"><span class="mkbadge" aria-hidden="true">${badge}</span>
        <div><b>${esc(T.t('mkWas', sanOf(st, it.uci)))}</b>${others.length ? `<small>${esc(T.t('mkAlso', others.map(a => sanOf(st, a)).join(', ')))}</small>` : ''}</div></div>
      <div class="row2"><button class="btn" data-next>${esc(T.t('next'))}</button></div>`;
    sh.hidden = false;
    sh.querySelector('[data-next]').onclick = () => next();
    sh.querySelector('[data-next]').focus({ preventScroll: true });
  }

  App.screen('mistakes', pageScreen);
  App.screen('mkplay', playScreen, end);
  App.mistakes = { addGame, removeGame, itemsOf, KEY: MKBOOK_KEY, session: () => session, COL };
})();
