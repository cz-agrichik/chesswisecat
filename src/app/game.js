/* app/game.js — «Игры с Майей» (loaded only when opened: App.openGame). Two screens:
   - 'games': a new game (Maia's level — by default the child's own, the rapid its puzzle rating means; the
     colour), the games being played (continue) and the finished ones (download as PGN, delete);
   - 'game' (arg — the game's id): the game on the board against Maia (game/game-controller.js). Every move is
     saved at once (Progress.gameMove), so a game can be left and continued; the start and the end go to the
     history. After each move of the child: how often players of the child's level make it (Maia) and the
     balance (Stockfish), with ?! / ? / ?? on the board when the move lost a lot. */
(function () {
  const { h, esc, $ } = UI;
  const T = Texts;
  const G = CONFIG.game;
  const FIG = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' };
  const fig = san => san.replace(/^[KQRBN]/, c => FIG[c]).replace(/=([QRBN])/, (_, c) => '=' + FIG[c]);
  const fullMoves = g => Math.ceil(Progress.gameMoves(g).length / 2);
  const RES_ICON = { win: '🏆', loss: '🙀', draw: '🤝' };

  /** The child's level for games: the Lichess rapid its puzzle rating means (game/levels.js), on the step. */
  function myLevel(pl) {
    const r = Levels.rapidOf(pl.rating);
    return Math.min(G.max, Math.max(G.min, Math.round((r || G.min) / G.step) * G.step));
  }
  const credits = () => T.t('gameCredits')
    .replace('Maia-3', '<a href="https://github.com/CSSLab/maia3" target="_blank" rel="noopener">Maia-3</a>')
    .replace('Stockfish', '<a href="https://stockfishchess.org" target="_blank" rel="noopener">Stockfish</a>');

  /* ================= the list ================= */
  let pickedLevel = null;   // the level chosen on the list (kept while the site is open)
  function gamesScreen() {
    const pl = Progress.current(), mine = myLevel(pl);
    const lv = pickedLevel || mine;
    const el = h(`<section class="page games"><h1></h1>
      <div class="card gnew">
        <b class="gnew-h"></b>
        <p class="gabout"></p>
        <label class="glevel"><span><span class="glv-l"></span> <b class="glv-n"></b></span>
          <input type="range" min="${G.min}" max="${G.max}" step="${G.step}" value="${lv}"></label>
        <small class="glv-me"></small>
        <div class="row2"><button class="btn" data-color="w"></button><button class="btn" data-color="b"></button></div>
      </div>
      <h2 class="gh gh-now"></h2><div class="card glist" data-list="now"></div>
      <h2 class="gh gh-done"></h2><div class="card glist" data-list="done"></div>
      <small class="gcredits"></small>
    </section>`);
    el.querySelector('h1').textContent = T.t('gamesTitle');
    el.querySelector('.gnew-h').textContent = T.t('gamesNew');
    el.querySelector('.gabout').textContent = T.t('gameAbout');
    el.querySelector('.glv-l').textContent = T.t('gamesLevel');
    el.querySelector('.glv-me').textContent = Levels.rapidOf(pl.rating) ? T.t('gamesMine', mine) : T.t('gamesMineLow', G.min);
    el.querySelector('[data-color="w"]').textContent = T.t('gameWhite');
    el.querySelector('[data-color="b"]').textContent = T.t('gameBlack');
    el.querySelector('.gh-now').textContent = T.t('gamesNow');
    el.querySelector('.gh-done').textContent = T.t('gamesDone');
    el.querySelector('.gcredits').innerHTML = credits();
    const range = el.querySelector('input[type="range"]'), num = el.querySelector('.glv-n');
    range.setAttribute('aria-label', T.t('gamesLevel'));
    const show = () => { num.textContent = range.value; };
    range.oninput = () => { pickedLevel = +range.value; show(); };
    show();
    el.querySelectorAll('[data-color]').forEach(b => b.onclick = () => {
      UI.sound.unlock();
      const g = Progress.startGame(Progress.current(), { color: b.dataset.color, elo: +range.value, me: mine });
      App.go('game', g.id);
    });
    fill(el, pl);
    return el;
  }

  /** The two lists: being played (continue) and finished (PGN, delete). */
  function fill(el, pl) {
    const fmt = new Intl.DateTimeFormat(T.locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
    const games = pl.games || [];
    for (const [key, list] of [['now', games.filter(g => !g.res)], ['done', games.filter(g => g.res)]]) {
      const box = el.querySelector(`[data-list="${key}"]`);
      box.innerHTML = '';
      if (!list.length) { box.append(h(`<p class="muted gempty">${esc(T.t(key === 'now' ? 'gamesNoneNow' : 'gamesNoneDone'))}</p>`)); continue; }
      for (const g of list) {
        const side = T.t(g.c === 'w' ? 'gamesAsW' : 'gamesAsB'), n = T.t('gamesMoves', fullMoves(g));
        const row = h(`<div class="grow"><span class="gic" aria-hidden="true"></span><span class="gbody"><b></b><small></small></span></div>`);
        if (!g.res) {
          row.querySelector('.gic').textContent = g.c === 'w' ? '♔' : '♚';
          row.querySelector('b').textContent = T.t('gamesVs', g.e);
          row.querySelector('small').textContent = `${side} · ${n} · ${fmt.format(new Date(g.t))}`;
          const b = h(`<button class="btn small" data-cont></button>`); b.textContent = T.t('gamesContinue');
          b.onclick = () => { UI.sound.unlock(); App.go('game', g.id); };
          row.append(b);
        } else {
          row.classList.add('done');
          row.querySelector('.gic').textContent = RES_ICON[g.res];
          row.querySelector('b').textContent = `${T.t('gameResult')[g.res]} · ${T.t('gameEnd')[g.why]}`;
          row.querySelector('small').textContent = `${T.t('gamesVs', g.e)} · ${side} · ${n} · ${fmt.format(new Date(g.t))}`;
          const pgn = h(`<button class="btn ghost small" data-pgn>PGN</button>`);
          pgn.setAttribute('aria-label', T.t('gamesPgn'));
          pgn.onclick = () => download(pl, g);
          const del = h(`<button class="icon-btn small" data-del>🗑</button>`);
          del.setAttribute('aria-label', T.t('gamesDelete'));
          del.onclick = () => UI.confirm(T.t('gamesDeleteAsk'), T.t('gamesDelete'), () => { Progress.deleteGame(Progress.current(), g.id); fill(el, Progress.current()); });
          row.append(pgn, del);
        }
        box.append(row);
      }
    }
  }

  /** A finished (or any) game as PGN: the headers and the moves in short notation. */
  function pgnOf(pl, g) {
    let s = ChessCore.parseFEN(GameController.START);
    const sans = [];
    for (const u of Progress.gameMoves(g)) { const m = ChessCore.findMove(s, u); if (!m) break; sans.push(GameController.san(s, m)); s = ChessCore.make(s, m); }
    const d = new Date(g.t0), p2 = x => String(x).padStart(2, '0');
    const me = pl.name, maia = `Maia ${g.e}`, white = g.c === 'w' ? me : maia, black = g.c === 'w' ? maia : me;
    const result = !g.res ? '*' : g.res === 'draw' ? '1/2-1/2' : (g.res === 'win') === (g.c === 'w') ? '1-0' : '0-1';
    const tag = (k, v) => `[${k} "${String(v).replace(/["\\]/g, '')}"]`;
    const head = [tag('Event', 'Game with Maia'), tag('Site', location.host || 'wisecatchess.com'), tag('Date', `${d.getFullYear()}.${p2(d.getMonth() + 1)}.${p2(d.getDate())}`),
      tag('White', white), tag('Black', black), tag('Result', result),
      tag(g.c === 'w' ? 'BlackElo' : 'WhiteElo', g.e), tag('Termination', g.why === 'resign' ? 'Resignation' : g.res ? 'Normal' : 'Unterminated')];
    const body = sans.map((x, i) => (i % 2 ? '' : `${i / 2 + 1}. `) + x).join(' ') + ' ' + result;
    // lines of at most 80 characters, as PGN asks
    const lines = []; let line = '';
    for (const w of body.split(' ')) { if (line && (line + ' ' + w).length > 80) { lines.push(line); line = w; } else line = line ? line + ' ' + w : w; }
    if (line) lines.push(line);
    return head.join('\n') + '\n\n' + lines.join('\n') + '\n';
  }
  function download(pl, g) {
    const d = new Date(g.t0), p2 = x => String(x).padStart(2, '0');
    const name = `maia-${g.e}-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}.pgn`;
    const url = URL.createObjectURL(new Blob([pgnOf(pl, g)], { type: 'application/x-chess-pgn' }));
    const a = h(`<a download="${esc(name)}" href="${url}" hidden></a>`);
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ================= a game ================= */
  let g = null;   // the game on screen: { id, board, ctrl, color }

  /** A number of pawns from the child's side: +0,4 / −1,2 (the language's decimal comma or point). */
  function pawns(cp) {
    const v = Math.round(cp / 10) / 10;
    const s = Math.abs(v).toLocaleString(T.lang(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    return (v > 0 ? '+' : v < 0 ? '−' : '') + s;
  }
  /** Stockfish's score in words, from the child's side. */
  function evalWords(sc) {
    if (sc.mate != null) return sc.mate === 0 ? T.t('gameMateNow') : T.t(sc.mine ? 'gameMateMe' : 'gameMateHer', sc.mate);
    const a = Math.abs(sc.cp), me = sc.cp > 0;
    const k = a < 50 ? 'gameEqual' : a < 150 ? (me ? 'gameEdgeMe' : 'gameEdgeHer') : a < 300 ? (me ? 'gameBetterMe' : 'gameBetterHer') : (me ? 'gameWinMe' : 'gameWinHer');
    return `${pawns(sc.cp)} — ${T.t(k)}`;
  }
  const short = sc => (sc.mate != null ? (sc.mine ? '#' : '−#') + sc.mate : pawns(sc.cp));
  const pct = p => (p > 0 && p < 0.01 ? '<1' : String(Math.round(p * 100)));

  function gameScreen(id) {
    end();   // drawn again (a refresh): the old board and controller go, the game goes on from its saved moves
    const pl = Progress.current(), rec = Progress.gameOf(pl, id);
    if (!rec || rec.res) { setTimeout(() => App.show('games'), 0); return h('<section></section>'); }
    const el = h(`<section class="play game">
      <header class="playbar">
        <button class="icon-btn" data-quit aria-label="${esc(T.t('gameToList'))}">✕</button>
        <span class="pav" aria-hidden="true">${pl.avatar}</span>
        <div class="ptrack"><div class="ptxt"><b></b><span></span></div></div>
      </header>
      <div class="arena">
        <div id="board"></div>
        <div class="side">
          <div class="study">${UI.cat()}<div class="bubble" id="say" aria-live="polite"></div></div>
          <div class="card gpanel">
            <div class="gload" hidden><div class="gbar"><i></i></div><small></small></div>
            <div class="gnow" hidden>
              <div class="gme"><span class="glab"></span> <b class="gsan"></b> <span class="gmark" hidden></span></div>
              <div class="gmaia"><span aria-hidden="true">👥</span> <span class="gshare"></span><small class="gtop"></small></div>
              <div class="gsf"><span aria-hidden="true">🐟</span> <span class="geval"></span><small class="gwas"></small>
                <div class="gbar ev"><i></i></div></div>
              <div class="gher"><span class="glab"></span> <b class="gsan"></b></div>
            </div>
            <div class="gend" hidden><h2></h2><p></p>
              <div class="row2"><button class="btn ghost" data-list></button><button class="btn" data-again></button></div></div>
            <div class="gtools" hidden><button class="btn ghost" data-resign></button></div>
            <small class="gcredits"></small>
          </div>
        </div>
      </div>
    </section>`);
    el.querySelector('.ptxt b').textContent = T.t('gamesVs', rec.e);
    el.querySelector('.gme .glab').textContent = T.t('gameYou');
    el.querySelector('.gher .glab').textContent = T.t('gameMaia');
    el.querySelector('[data-resign]').textContent = T.t('gameResign');
    el.querySelector('[data-list]').textContent = T.t('gameToList');
    el.querySelector('[data-again]').textContent = T.t('gameAgain');
    el.querySelector('.gcredits').innerHTML = credits();

    const board = new BoardController(el.querySelector('#board'), { onAttempt: m => g && g.ctrl && g.ctrl.attempt(m) });
    board.setPosition(ChessCore.parseFEN(GameController.START), rec.c);
    g = { id, board, ctrl: null, color: rec.c };
    el.querySelector('[data-quit]').onclick = () => App.go('games');   // the game stays: it can be continued
    el.querySelector('[data-resign]').onclick = () => UI.confirm(T.t('gameResignAsk'), T.t('gameResign'), () => g && g.ctrl && g.ctrl.resign());
    el.querySelector('[data-list]').onclick = () => App.go('games');
    el.querySelector('[data-again]').onclick = () => {   // the same level and colour
      const n = Progress.startGame(Progress.current(), { color: rec.c, elo: rec.e, me: rec.me });
      end(); App.show('game', n.id);
    };
    setTimeout(() => begin(rec), 0);   // once the screen is on the page
    return el;
  }

  function say(text) { const b = $('#say'); if (!b) return; b.textContent = text; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }

  /** The engines (the first time ≈ 40 MB), then the game from its moves. */
  async function begin(rec) {
    const mine = g; if (!mine) return;
    const moves = Progress.gameMoves(rec);
    say(T.t(moves.length ? 'gameResume' : rec.c === 'w' ? 'gameStartW' : 'gameStartB'));
    const box = $('.gload');
    const show = p => { if (!box || g !== mine) return; box.hidden = false; box.querySelector('i').style.width = Math.round(p * 100) + '%'; box.querySelector('small').textContent = T.t('gameLoading', Math.round(p * 100)); };
    const slow = setTimeout(() => show(0), 400);
    try { await Engines.load(show); await Engines.newGame(); }
    catch (e) {
      clearTimeout(slow); console.warn('game engines:', e);
      if (g !== mine) return;
      box.hidden = false; box.querySelector('i').style.width = '0'; box.querySelector('small').textContent = T.t('gameLoadFail');
      say(T.t('gameLoadFail'));
      return;
    }
    clearTimeout(slow);
    if (g !== mine) return;
    box.hidden = true; $('.gtools').hidden = false;
    Progress.markBusy(Progress.current().id, true);
    g.ctrl = new GameController(g.board, { color: rec.c, elo: rec.e, me: rec.me, moves, onEvent });
    g.ctrl.start();
  }

  function onEvent(type, d) {
    const now = $('.gnow'); if (!now || !g) return;
    if (type === 'turn') {
      $('.ptxt span').textContent = d.me ? T.t('gameYourTurn') : T.t('gameMaiaThinks');
      if (!d.me && g.ctrl.moves.length) say(T.t('gameMaiaThinks'));
    } else if (type === 'move') {
      Progress.gameMove(Progress.current(), g.id, ChessCore.uci(d.move));   // saved at once
      if (d.me) {
        now.hidden = false;
        now.querySelector('.gme .gsan').textContent = fig(d.san);
        now.querySelector('.gmark').hidden = true;
        now.querySelector('.gshare').textContent = '…'; now.querySelector('.gtop').textContent = '';
        now.querySelector('.geval').textContent = T.t('gameCounting'); now.querySelector('.gwas').textContent = '';
        now.querySelector('.gher').hidden = true;
      } else {
        now.querySelector('.gher').hidden = false;
        now.querySelector('.gher .gsan').textContent = fig(d.san);
        if (!g.ctrl.over) say(/[+#]$/.test(d.san) ? T.t('gameCheck') : T.t('gameYourTurn'));
      }
    } else if (type === 'share') {
      now.querySelector('.gshare').textContent = T.t('gameShare', pct(d.share), g.ctrl.me);
      now.querySelector('.gtop').textContent = d.top.uci === d.uci ? T.t('gameShareTop') : T.t('gameShareOther', fig(d.top.san), pct(d.top.share));
    } else if (type === 'eval') {
      const bar = now.querySelector('.gbar.ev i');
      bar.style.width = Math.round((GameController.chances(d.after) + 1) * 50) + '%';
      bar.parentElement.classList.toggle('dark', g.color === 'b');
      if (!d.me) return;
      now.querySelector('.geval').textContent = evalWords(d.after);
      now.querySelector('.gwas').textContent = T.t('gameWas', short(d.before));
      const mk = now.querySelector('.gmark');
      mk.hidden = !d.mark;
      if (d.mark) { mk.textContent = `${d.mark} ${T.t('gameMarks')[d.mark]}`; mk.dataset.m = d.mark; }
    } else if (type === 'over') finish(d);
    else if (type === 'error') { console.warn('game:', d.engine, d.error); if (d.engine === 'maia') say(T.t('gameLoadFail')); }
  }

  function finish(d) {
    Progress.endGame(Progress.current(), g.id, d.result, d.reason);
    $('.gtools').hidden = true;
    const box = $('.gend');
    box.hidden = false;
    box.querySelector('h2').textContent = T.t(d.result === 'win' ? 'gameWon' : d.result === 'loss' ? 'gameLost' : 'gameDrawn');
    box.querySelector('h2').classList.toggle('calm', d.result !== 'win');
    box.querySelector('p').textContent = T.t('gameReasons')[d.reason];
    if (d.result === 'win') { UI.sound.big(); UI.confetti(140); say(T.t('gameSayWon')); }
    else if (d.result === 'draw') { UI.sound.win(); say(T.t('gameSayDraw')); }
    else say(T.t('gameSayLost'));
    $('.ptxt span').textContent = '';
    const pl = Progress.current(); if (pl) Progress.markBusy(pl.id, false);
  }

  function end() {
    if (!g) return;
    if (g.ctrl) g.ctrl.dispose();
    g.board.destroy();
    const pl = Progress.current(); if (pl) Progress.markBusy(pl.id, false);
    g = null;
  }

  App.screen('games', gamesScreen);
  App.screen('game', gameScreen, end);
  App.game = { now: () => g, pgn: pgnOf, myLevel };
})();
