/* app/home.js — the home screen and the shelf.
   Home: the cat with a word, the progress card (rating, points, lessons and the level they mean — on top: it
   matters most), the big Solve button, and the tiles that open the rest — the openings, games with Maia, «Ошибки»
   (the child's mistakes from them, app/mistakes.js), the puzzle shelf, the history, the level by a game (maia-level.html). The app's name is not shown (only for screen readers):
   the cat says who we are.
   Shelf ('shelf'): the bookcase with all the books — a tile on the home screen opens it. A book marked on its page
   (app/volume.js) has a mark: ⭐ more often in lessons, 🚫 off (dimmed); a line under the bookcase says what they mean. */
(function () {
  const { h, esc } = UI;
  const T = Texts;

  /** Rating, points, lessons — and under them the level by the puzzle rating (app/level-card.js). */
  function progressEl(pl) {
    const el = h(`<div class="progress card">
      <div class="meters">
        <div class="meter"><b>🏅 ${pl.rating}</b><small>${esc(T.t('rating'))}</small></div>
        <div class="meter"><b>⭐ ${pl.points}</b><small>${esc(T.word('pointsW', pl.points))}</small></div>
        <div class="meter"><b>🎓 ${pl.lessonsDone}</b><small>${esc(T.word('lessonsW', pl.lessonsDone))}</small></div>
      </div></div>`);
    el.append(LevelCard.el(pl.rating));
    return el;
  }

  /* ---------- the tiles' pictures: drawn like the pieces and the Cat (dark outline, flat colours) ---------- */
  const INK = '#23264A';
  const ol = (w = 2.6) => `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
  /** A small board: n × n squares from (x, y), each s wide. */
  const board = (x, y, n, s, light = '#FFF3C8', dark = '#79C9A0') => {
    let g = `<rect x="${x}" y="${y}" width="${n * s}" height="${n * s}" rx="5" fill="${light}" ${ol()}/>`;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if ((r + c) % 2) g += `<rect x="${x + c * s}" y="${y + r * s}" width="${s}" height="${s}" fill="${dark}"/>`;
    return g + `<rect x="${x}" y="${y}" width="${n * s}" height="${n * s}" rx="5" fill="none" ${ol()}/>`;
  };
  const pieceAt = (p, x, y, size, side) => `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 100 100" class="${side}"><use href="#pc-${p}" class="piece-svg"/></svg>`;
  const PICS = {
    // the openings: a knight jumps along a dotted arrow
    openings: () => `<svg viewBox="0 0 96 72" aria-hidden="true">${board(10, 10, 4, 13)}
      <path d="M30 52 Q36 20 62 22" fill="none" stroke="${INK}" stroke-width="3" stroke-dasharray="1 6" stroke-linecap="round"/>
      <path d="M57 15 L66 22 L57 28" fill="none" ${ol(3)}/>${pieceAt('n', 52, 6, 44, 'w')}</svg>`,
    // games with Maia: a board and two pieces facing each other
    games: () => `<svg viewBox="0 0 96 72" aria-hidden="true">${board(14, 8, 4, 14)}
      ${pieceAt('k', 6, 22, 44, 'b')}${pieceAt('q', 46, 22, 44, 'w')}</svg>`,
    // the shelf: books of the shelf's colours
    shelf: () => {
      const cs = ['#E53935', '#FB8C00', '#FDD835', '#43A047', '#29B6F6', '#3949AB', '#8E24AA'];
      const hs = [44, 50, 40, 52, 46, 42, 48];
      let x = 12, g = '';
      cs.forEach((c, i) => {
        const w = 9.5, y = 62 - hs[i];
        g += `<rect x="${x}" y="${y}" width="${w}" height="${hs[i]}" rx="2" fill="${c}" ${ol(2.2)}/><rect x="${x}" y="${y + 6}" width="${w}" height="4" fill="#fff" opacity=".6"/>`;
        x += w + 1.6;
      });
      return `<svg viewBox="0 0 96 72" aria-hidden="true">${g}<rect x="6" y="62" width="84" height="6" rx="2" fill="#A86B3C" ${ol(2.2)}/></svg>`;
    },
    // the game analyser: a score sheet and a line going up under a magnifier
    level: () => `<svg viewBox="0 0 96 72" aria-hidden="true">
      <rect x="14" y="8" width="56" height="58" rx="6" fill="#fff" ${ol()}/>
      <path d="M22 20 H46 M22 28 H40 M22 36 H44" ${ol(2)} opacity=".35"/>
      <path d="M22 56 L34 46 L44 50 L60 30" fill="none" stroke="#E89B0C" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="60" cy="30" r="4" fill="#E89B0C" ${ol(2)}/>
      <circle cx="70" cy="46" r="12" fill="#CFEAFF" ${ol(3)}/><path d="M79 55 L88 64" ${ol(5)}/></svg>`,
    // the history: a calendar page, one day with a star
    history: () => {
      let g = `<rect x="16" y="10" width="64" height="56" rx="7" fill="#fff" ${ol()}/><path d="M16 26 H80 V17 Q80 10 73 10 H23 Q16 10 16 17 Z" fill="#FF7A8A" ${ol()}/>`
        + `<path d="M30 6 V15 M66 6 V15" ${ol(4)}/>`;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) if (!(r === 1 && c === 3)) g += `<rect x="${22 + c * 11}" y="${31 + r * 11}" width="7" height="7" rx="2" fill="#23264A" opacity=".18"/>`;
      g += `<g transform="translate(58.5 45.5)"><path d="M0 -10 L3 -3.2 L10.5 -3 L4.6 1.8 L6.6 9 L0 5 L-6.6 9 L-4.6 1.8 L-10.5 -3 L-3 -3.2 Z" fill="#FFC83D" ${ol(2)}/></g>`;
      return `<svg viewBox="0 0 96 72" aria-hidden="true">${g}</svg>`;
    },
    // «Ошибки»: a small board, a pawn and a red question mark over it
    mistakes: () => `<svg viewBox="0 0 96 72" aria-hidden="true">${board(14, 12, 4, 13)}${pieceAt('p', 18, 22, 36, 'w')}
      <circle cx="62" cy="24" r="15" fill="#DF5353" ${ol(3)}/><text x="62" y="31" text-anchor="middle" font-size="22" font-weight="900" fill="#fff" font-family="system-ui, sans-serif">?</text></svg>`,
    // the grown-ups' openings (only for «Папакот»)
    adult: () => `<svg viewBox="0 0 96 72" aria-hidden="true">${board(18, 10, 4, 13, '#F0D9B5', '#B58863')}${pieceAt('k', 40, 10, 48, 'b')}</svg>`,
  };

  /** A tile: a picture on its colour, the name and one line under it. */
  function tile(kind, title, sub, attr) {
    const el = h(`<button class="tile2 t-${kind}" ${attr}><span class="tpic">${PICS[kind]()}</span><span class="ttxt"><b></b><small></small></span></button>`);
    el.querySelector('b').textContent = title;
    el.querySelector('small').textContent = sub;
    return el;
  }

  function homeScreen() {
    const pl = Progress.current(), vols = PuzzleSource.getVolumes(), all = App.allBooks();
    const L = App.lessonView(pl), GOAL = App.GOAL;
    const el = h(`<section class="home">
      <h1 class="title vh"></h1>
      <div class="hcol hcol-a"><div class="study">${UI.cat('big')}<div class="bubble" id="catSay"></div></div></div>
      <div class="hcol hcol-b">
        <button class="cta" data-go><span class="cta-play" aria-hidden="true"></span><span class="cta-txt"><b>${esc(T.t('solve'))}</b><small></small></span></button>
        <div class="tiles"></div>
      </div>
    </section>`);
    el.querySelector('.title').textContent = T.t('appName');
    el.querySelector('.hcol-a').append(progressEl(pl));
    el.querySelector('#catSay').textContent = !all ? T.t('soonPuzzles') : pl.played ? T.cat.welcomeBack(pl.name) : T.cat.hello(pl.name, GOAL);
    const cta = el.querySelector('[data-go]');
    if (all) {
      cta.querySelector('small').textContent = T.t('lessonProgress', L.num, L.pts, GOAL);
      cta.onclick = () => { UI.sound.unlock(); App.play.start(all); };
    } else { cta.disabled = true; cta.querySelector('small').textContent = T.t('noPuzzles'); }

    const tiles = el.querySelector('.tiles');
    const add = (t, fn) => { t.onclick = () => { UI.sound.unlock(); fn(); }; tiles.append(t); };
    add(tile('openings', T.t('openings'), T.t('tileOpeningsSub'), 'data-op'), () => App.go('openings'));
    if (App.isPapakot(pl)) add(tile('adult', T.t('adultOpenings'), T.t('tileAdultSub'), 'data-adult'), () => App.go('openings', 'adult'));   // only for «Папакот»
    if (App.gameAvailable()) add(tile('games', T.t('gamesBtn'), T.t('tileGamesSub'), 'data-game'), () => App.openGame());   // games with Maia: their code loads now (app/game.js)
    let solved = 0, n = 0;
    for (const v of vols) { const st = Progress.volumeStats(pl, v); solved += st.solved; n += st.n; }
    add(tile('shelf', T.t('shelf'), T.t('shelfSub', vols.length, n ? Math.round(solved / n * 100) : 0), 'data-shelf'), () => App.go('shelf'));
    if (App.gameAvailable()) {   // «Ошибки»: the child's mistakes from the games analysed (app/mistakes.js, with the games' code)
      // the book — in the progress (synced; with v143); one of this device not moved in yet (till v142) — counted too
      let n = (pl.mbook || []).filter(it => it.theme !== 7 && it.theme !== 10).length;   // the folders apart not counted (v156; «без темы» — a volume since v162)
      if (!pl.mbook) try { n = Object.keys((JSON.parse(localStorage.getItem('chesswisecat.mistakebook.v1') || '{}') || {})[pl.id] || {}).length; } catch (e) { /* none */ }
      add(tile('mistakes', T.t('mkSection'), n ? T.t('mkTileSub', n) : T.t('mkTileIdle'), 'data-mistakes'), () => App.openMistakes());
    }
    // the history: today's stars, as the history counts them (puzzles and openings; a game or a hand-set rating — none)
    const day = new Date().toDateString();
    const stars = (pl.history || []).filter(e => new Date(e.t).toDateString() === day && e.k !== 'r' && e.k !== 'g').reduce((a, e) => a + (e.s || 0), 0);
    add(tile('history', T.t('history'), stars ? `${T.t('today')}: ⭐ ${stars}` : T.t('tileHistoryIdle'), 'data-history'), () => App.go('history'));
    // «Анализ партии»: games from elsewhere (a PGN, Lichess, Chess.com) on a page of their own (app/game.js 'analysis') —
    // the viewer and the analysis as «Мои игры», but nothing from them goes to «Ошибки» till moved there
    if (App.gameAvailable()) add(tile('level', T.t('levelTile'), T.t('levelTileSub'), 'data-level'), () => App.openAnalysis());
    if (tiles.children.length % 2) tiles.lastElementChild.classList.add('wide');
    return el;
  }

  /* ---------- the shelf: all the books ---------- */
  function shelfScreen() {
    const pl = Progress.current(), vols = PuzzleSource.getVolumes();
    const el = h(`<section class="page shelfpage">
      <div class="bookcase"><div class="bc-top"></div><div class="bc-body"></div></div>
    </section>`);
    el.querySelector('.bc-top').textContent = T.t('shelf');
    // bookcase — grows with the number of books; the last slot always hints at more to come
    const body = el.querySelector('.bc-body');
    // usable shelf width, mirroring the CSS (.shelfpage: up to 760px)
    const cw = document.documentElement.clientWidth;
    const width = Math.min(760, cw - 32) - 36;
    const perShelf = Math.max(3, Math.min(12, Math.floor((width - 12 + 6) / 56)));
    // the "soon" slot and the plant only go where there is room: never a shelf of their own
    const items = vols.map(v => bookEl(v, pl));
    if (items.length % perShelf !== 0) items.push(h(`<div class="book soon" aria-label="${esc(T.t('soonBook'))}"><span class="book-num">…</span><span class="book-cap">${esc(T.t('soon'))}</span></div>`));
    for (let i = 0; i < items.length; i += perShelf) {
      const shelf = h('<div class="shelf"></div>');
      items.slice(i, i + perShelf).forEach(b => shelf.append(b));
      body.append(shelf);
    }
    const last = body.lastElementChild;
    if (last && last.children.length < perShelf) last.append(h('<span class="deco" aria-hidden="true">🪴</span>'));
    // the marks in use: what ⭐ and 🚫 mean
    const marks = T.t('bookMarks'), used = new Set(vols.map(v => Progress.bookMode(pl, v.id)).filter(Boolean));
    if (used.size) {
      const lg = h('<p class="shelfmarks"></p>');
      lg.textContent = ['p', 'off'].filter(m => used.has(m)).map(m => `${MARK[m]} ${marks[m]}`).join(' · ');
      el.append(lg);
    }
    return el;
  }

  const MARK = { p: '⭐', off: '🚫' };   // a book in lessons: more often / off (Progress.bookMode)
  function bookEl(vol, pl) {
    const st = Progress.volumeStats(pl, vol), c = App.bookColor(vol), m = Progress.bookMode(pl, vol.id);
    const b = h(`<button class="book tome${m ? ' bm-' + m : ''}" style="--c:${c};--sp:${App.spineInk(c)}">
      <span class="book-band"></span><span class="book-spine"></span><span class="book-cap">${Math.round(st.solved / st.n * 100)}%</span><span class="book-band low"></span>
      ${m ? `<span class="book-mark" aria-hidden="true">${MARK[m]}</span>` : ''}
    </button>`);
    b.querySelector('.book-spine').textContent = T.bookShort(vol);
    b.setAttribute('aria-label', T.t('bookAria', T.bookTitle(vol), st.solved, st.n) + (m ? ` · ${T.t('bookMarks')[m]}` : ''));
    b.onclick = () => App.go('volume', vol.id);
    return b;
  }

  App.screen('home', homeScreen);
  App.screen('shelf', shelfScreen);
})();
