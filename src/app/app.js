/* app/app.js — the router and what the screens share. Each screen lives in its own
   file (home, volume, play, results, history, players) and registers itself with
   App.screen(name, render). Screens build DOM with UI.h and take all words from Texts.

   Flow: shelf (home) → volume page → lesson (play) → lesson results. A lesson is endless
   puzzles picked by PuzzleSource.pickNext until CONFIG.lessonGoal points are collected;
   the lesson's progress lives in the player record, so leaving and coming back
   continues it. */
const App = (function () {
  const { h, esc, $ } = UI;
  const T = Texts;
  const GOAL = CONFIG.lessonGoal;
  const screens = {};
  let screen = 'home', screenArg = null;

  /** A screen: render(arg) → element. onLeave() runs when another screen is opened. */
  function register(name, render, onLeave) { screens[name] = { render, onLeave }; }

  /** Open a screen (leaving the current one). */
  function go(name, arg) {
    if (screen !== name && screens[screen] && screens[screen].onLeave) screens[screen].onLeave();
    show(name, arg);
  }
  /** Switch screens without the leave hook (a screen handing over to the next one itself). */
  function show(name, arg) { screen = name; screenArg = arg; render(); window.scrollTo(0, 0); }

  /** The Easter egg: the player named «Папакот» (any case, spaces or dashes) gets the grown-up
      openings and the grown-up board (classic pieces and colours, <html class="adult">). */
  const PAPAKOT = ['папакот', 'papakot'];
  const isPapakot = pl => !!pl && PAPAKOT.includes(String(pl.name || '').toLowerCase().replace(/ё/g, 'е').replace(/[\s\-_.]/g, ''));

  /** Language and gender of the current player (or the last language used when nobody is chosen). */
  function applyLang() {
    const pl = Progress.current();
    document.documentElement.classList.toggle('adult', isPapakot(pl));
    T.setLang(pl ? pl.lang : Progress.state.lang);
    T.setGender(pl ? pl.gender : 'n');
    document.documentElement.lang = T.lang();
    document.title = T.t('docTitle', T.t('appName'));
  }
  function render() {
    applyLang();
    const app = $('#app'); app.innerHTML = '';
    if (!Progress.current() && screen !== 'players') screen = 'players';
    if (screen !== 'play' && screen !== 'opening') app.append(topbar());
    const s = screens[screen] || screens.home;
    const node = s.render(screenArg);   // null: the screen redirected elsewhere and rendered that
    if (node) app.append(node);
  }
  /** Data changed elsewhere (e.g. another device): redraw unless a puzzle or a dialog is open. */
  function refresh() { if (screen !== 'play' && screen !== 'opening' && !document.querySelector('.modal-bd')) render(); }

  /* ---------- top bar: player, home, sound ---------- */
  function topbar() {
    const pl = Progress.current();
    const bar = h('<header class="topbar"></header>');
    if (pl) {
      const chip = h(`<button class="chip" aria-label="${esc(T.t('players'))}"><span class="av">${pl.avatar}</span><span class="name"></span></button>`);
      chip.querySelector('.name').textContent = pl.name;
      chip.onclick = () => go('players');
      bar.append(chip);   // the history: a tile on the home screen (app/home.js)
    }
    bar.append(h('<span class="spacer"></span>'));
    if (screen !== 'home' && pl) { const b = h(`<button class="icon-btn" aria-label="${esc(T.t('home'))}">🏠</button>`); b.onclick = () => go('home'); bar.append(b); }
    const snd = h(`<button class="icon-btn" aria-label="${esc(T.t('sound'))}">${Progress.state.muted ? '🔇' : '🔊'}</button>`);
    snd.onclick = () => { Progress.setMuted(!Progress.state.muted); UI.sound.setMuted(Progress.state.muted); snd.textContent = Progress.state.muted ? '🔇' : '🔊'; };
    bar.append(snd);
    return bar;
  }

  /* ---------- shared helpers ---------- */
  const BOOK_COLORS = ['#FF8A7A', '#6CCB8C', '#72C8F2', '#B7A6F2', '#FFC83D', '#FF7396', '#4FC2B4', '#F59E5B'];
  const bookColor = vol => vol.color || BOOK_COLORS[Math.max(0, vol.index) % BOOK_COLORS.length];
  /** Spine text colour: white or dark ink, whichever reads better on the book colour (WCAG contrast). */
  function spineInk(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '#23264A';
    const lum = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255)
      .map(c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    const L = 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2];
    return 1.05 / (L + 0.05) >= (L + 0.05) / 0.0687 ? '#fff' : '#23264A';   // 0.0687 = luminance of #23264A + 0.05
  }
  const lessonView = pl => pl.lesson || { num: pl.lessonsDone + 1, pts: 0, n: 0, clean: 0 };
  const allBooks = () => (PuzzleSource.getVolumes().length ? PuzzleSource.getMixed() : null);
  const pauseSecOf = p => (p && Number.isFinite(p.pauseSec) ? p.pauseSec : CONFIG.mistakePauseSec);
  /** Result of a puzzle by points: [css class, mark, text key]. */
  function resultMark(pts) {
    const P = CONFIG.points;
    return pts >= P.clean ? ['c2', '★★', 'resClean'] : pts >= P.withMistakes ? ['c1', '★', 'resMistakes'] : ['c0', '🌱', 'resGuided'];
  }

  /* ---------- think-pause after a mistake (puzzles and openings) ---------- */
  let pauseTimer = 0;
  /** Grey the board and show a small hourglass with a countdown above its top edge. */
  function showPause(board, ms) {
    hidePause();
    if (!board) return;
    board.classList.add('paused');
    const endAt = Date.now() + ms;
    const badge = h(`<div class="pause-badge" role="timer" aria-label="${esc(T.t('think'))}"><span class="hg" aria-hidden="true">⏳</span><b></b><i style="animation-duration:${ms}ms"></i></div>`);
    const tick = () => { const s = Math.max(0, Math.ceil((endAt - Date.now()) / 1000)); badge.querySelector('b').textContent = s; };
    tick(); pauseTimer = setInterval(tick, 200);
    board.append(badge);
  }
  function hidePause() {
    clearInterval(pauseTimer); pauseTimer = 0;
    document.querySelectorAll('.pause-badge').forEach(x => x.remove());
    document.querySelectorAll('.board.paused').forEach(x => x.classList.remove('paused'));
  }

  /* ---------- boot ---------- */
  function boot() {
    UI.injectSprite();
    Progress.load();
    AccountUI.init();   // signed in with Google: compare with the account / write to it (game/account.js)
    UI.sound.setMuted(Progress.state.muted);
    Progress.onChange(refresh);
    screen = Progress.current() ? 'home' : 'players';
    render();
    Progress.initCloud();
    // index.html#games — straight to the games with Maia; #analysis — to «Анализ партий» (the old analyser's address
    // maia-level.html leads there: the app's tile «Анализ партии» opens it)
    if (location.hash === '#games' || location.hash === '#analysis') {
      const to = location.hash;
      history.replaceState(null, '', location.pathname + location.search);
      if (Progress.current() && gameAvailable()) (to === '#games' ? openGame() : openAnalysis());
    }
    let lastW = window.innerWidth;
    window.addEventListener('resize', () => { if ((screen === 'home' || screen === 'shelf') && Math.abs(window.innerWidth - lastW) > 30) { lastW = window.innerWidth; render(); } });
  }

  /* ---- «Игры с Майей»: their code is not loaded with the site (index.html FILES) — only when the games are
     opened; the engines load later still, on the screen of a game (game/engines.js). Nothing of it at start. ---- */
  const GAME_FILES = ['game/engines.js', 'game/game-controller.js', 'app/game.js', 'app/mistakes.js'];   // + «Ошибки»: Stockfish
  const gameLoaded = new Set();
  let gameCode = null;
  /** Can this browser play: the site over http(s) (not the single-file artifact), WebAssembly, workers, import maps. */
  function gameAvailable() {
    return !window.ARTIFACT_BUILD && /^https?:/.test(location.protocol) && typeof WebAssembly === 'object'
      && typeof Worker === 'function' && !!(window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('importmap'));
  }
  /** The game's code, once (a file that failed is tried again next time; the ones that came stay). First — is there a
      newer version of the site (index.html: siteUpdate)? Then the whole page reloads: the server gives the newest files
      whatever ?v= asks, and new game code with the old texts in memory would show the texts' keys. */
  function loadGame() {
    if (!gameCode) gameCode = (gameLoaded.size || !window.siteUpdate ? Promise.resolve(false) : window.siteUpdate())
      .then(reloading => (reloading ? new Promise(() => {}) : null))   // reloading: nothing more here
      .then(() => GAME_FILES.reduce((p, f) => p.then(() => gameLoaded.has(f) || new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = `src/${f}?v=${typeof VERSION === 'string' ? VERSION : ''}`;
      s.onload = () => { gameLoaded.add(f); res(); };
      s.onerror = () => { s.remove(); rej(new Error('not loaded: ' + f)); };
      document.head.append(s);
    })), Promise.resolve())).catch(e => { gameCode = null; throw e; });
    return gameCode;
  }
  /** The games' list (or a game: its id). */
  function openGame(id) {
    return loadGame().then(() => (id ? go('game', id) : go('games')), e => { console.warn('game:', e); UI.toast(T.t('gameLoadFail')); });
  }
  /** A finished game to look through (app/game.js → 'gameview'); ✕ there goes back to `back` (the games by default). */
  /** «Ошибки» (app/mistakes.js — with the games' code: it needs Stockfish). */
  function openMistakes() {
    return loadGame().then(() => go('mistakes'), e => { console.warn('game:', e); UI.toast(T.t('gameLoadFail')); });
  }
  /** «Анализ партий»: the games from elsewhere (app/game.js 'analysis'). */
  function openAnalysis() {
    return loadGame().then(() => App.game.openAnalysis(), e => { console.warn('game:', e); UI.toast(T.t('gameLoadFail')); });
  }
  /** «Анализ партии» on the home page: that page with the file picker (app/game.js openPgn). */
  function openPgn() {
    return loadGame().then(() => App.game.openPgn(), e => { console.warn('game:', e); UI.toast(T.t('gameLoadFail')); });
  }
  function viewGame(id, back) {
    return loadGame().then(() => go('gameview', { id, back }), e => { console.warn('game:', e); UI.toast(T.t('gameLoadFail')); });
  }

  return {
    screen: register, go, show, render, refresh, applyLang, boot, isPapakot, gameAvailable, loadGame, openGame, viewGame, openMistakes, openPgn, openAnalysis,
    current: () => screen,
    GOAL, bookColor, spineInk, lessonView, allBooks, pauseSecOf, resultMark, showPause, hidePause,
    debug: () => ({ screen, session: App.play && App.play.session() }),
  };
})();
