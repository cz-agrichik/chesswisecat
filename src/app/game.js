/* app/game.js — «Игры с Майей» (loaded only when opened: App.openGame). Two screens:
   - 'games': a new game — «Играть» (rated: Maia at the child's game rating, the colour by chance; the game rating —
     Elo against Maia's level, Progress.settleRated) or «Свой режим» (Maia's level and the colour chosen; not rated), the games being played (continue, delete) and the finished ones (view, delete; the level by the game,
     if counted; on top — the child's level by all the games counted);
   - 'gameview' (arg — the game's id): a finished game looked through (the moves, ◀ ▶, the arrow keys) and analysed —
     for now the level of White and Black by Maia (level/search.js); the PGN from here. The levels are counted in
     this browser and kept only here (LEVELS_KEY): not synced;
   - 'game' (arg — the game's id): the game on the board against Maia (game/game-controller.js). Every move is
     saved at once (Progress.gameMove), so a game can be left and continued; the start and the end go to the
     history. A live game is not judged: no marks, no «so many play this», no balance — only the moves (the
     controller's judge: false); how good the moves were is for the analysis after the game. */
(function () {
  const { h, esc, $ } = UI;
  const T = Texts;
  const G = CONFIG.game;
  const FIG = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' };
  const fig = san => san.replace(/^[KQRBN]/, c => FIG[c]).replace(/=([QRBN])/, (_, c) => '=' + FIG[c]);
  const MARKS_OF = x => ['', '', '?!', '?!', '?', '?', '??'][x.cls] || '?';   // a mistake's mark (level/mistakes.js MARKS)
  const GOOD_OF = g => (g.very ? '!!' : '!');   // a good move's mark (level/mistakes.js GOOD_MARKS)
  const GOOD_KIND = g => 2 * g.cls + (g.very ? 0 : 1);   // very exact, exact, very good, good (gvGoodKinds)
  const GOOD_COL = '#1B8A2E', TRICK_COL = '#9B59D0';   // a good move, a tricky one (!?)
  const moveNo = ply => `${Math.floor(ply / 2) + 1}${ply % 2 ? '…' : '.'}`;
  const pcText = q => `${(100 * q).toLocaleString(T.locale(), { maximumFractionDigits: q < 0.1 ? 1 : 0 })}%`;
  const fullMoves = g => Math.ceil(Progress.gameMoves(g).length / 2);
  const RES_ICON = { win: '🏆', loss: '🙀', draw: '🤝' };
  // how it ended, as a small mark on the result's icon (the words — only in its hint: the list has no words for it)
  const WHY_MARK = { mate: '#', stalemate: '=', repetition: '↻', fifty: '50', material: '½', resign: '🏳' };
  const resText = g => `${T.t('gameResult')[g.res]} · ${T.t('gameEnd')[g.why]}`;
  /** Who played whom, White first: «Тёма — Майя 900» — a game's name until it is given its own. */
  const vsTitle = (pl, g) => (g.c === 'b' ? [T.t('gamesVs', g.e), pl.name] : [pl.name, T.t('gamesVs', g.e)]).join(' — ');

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
  /** A rated game: Maia at the child's game rating, the colour by chance. */
  function playRated(how = 'go') {
    UI.sound.unlock();
    const p = Progress.current(), lv = Progress.gameLevel(p);
    const g = Progress.startGame(p, { color: Math.random() < 0.5 ? 'w' : 'b', elo: lv, me: lv, rated: true });
    App[how]('game', g.id);
  }
  function gamesScreen() {
    const pl = Progress.current();
    Progress.settleRated(pl);   // rated games ended elsewhere (the app) — counted now
    const mine = Progress.gameLevel(pl);
    const lv = pickedLevel || mine;
    const el = h(`<section class="page games"><h1></h1>
      <div class="card gnew">
        <b class="gnew-h"></b>
        <p class="gabout"></p>
        <div class="grating"><span class="grating-l"></span> <b class="grating-n"></b></div>
        <button class="btn big" data-play></button>
        <small class="gplay-hint"></small>
        <details class="gcustom"${pickedLevel ? ' open' : ''}><summary></summary>
          <small class="gcustom-hint"></small>
          <label class="glevel"><span><span class="glv-l"></span> <b class="glv-n"></b></span>
            <input type="range" min="${G.min}" max="${G.max}" step="${G.step}" value="${lv}"></label>
          <div class="row2"><button class="btn ghost" data-color="w"></button><button class="btn ghost" data-color="b"></button></div>
        </details>
      </div>
      <div class="card glvall" hidden></div>
      <h2 class="gh gh-now"></h2><div class="card glist" data-list="now"></div>
      <div class="gh-row"><h2 class="gh gh-done"></h2><span class="gh-btns"><button class="btn ghost small" data-an-all hidden></button><button class="btn ghost small" data-pgn-all hidden></button></span></div>
      <div class="card gallprog" hidden><span class="gall-now"></span><span class="gbar gall-bar"><i></i></span></div>
      <div class="card glist" data-list="done"></div>
      <small class="gcredits"></small>
    </section>`);
    el.querySelector('h1').textContent = T.t('gamesTitle');
    el.querySelector('.gnew-h').textContent = T.t('gamesNew');
    el.querySelector('.gabout').textContent = T.t('gameAbout');
    el.querySelector('.glv-l').textContent = T.t('gamesLevel');
    el.querySelector('.grating-l').textContent = T.t('gamesRating');
    el.querySelector('.grating-n').textContent = pl.gameRating;
    el.querySelector('[data-play]').textContent = `▶ ${T.t('gamesPlay')}`;
    el.querySelector('[data-play]').onclick = () => playRated();
    el.querySelector('.gplay-hint').textContent = T.t('gamesPlayHint', mine);
    el.querySelector('.gcustom summary').textContent = T.t('gamesCustom');
    el.querySelector('.gcustom-hint').textContent = T.t('gamesCustomHint');
    el.querySelector('[data-color="w"]').textContent = T.t('gameWhite');
    el.querySelector('[data-color="b"]').textContent = T.t('gameBlack');
    el.querySelector('.gh-now').textContent = T.t('gamesNow');
    el.querySelector('.gh-done').textContent = T.t('gamesDone');
    el.querySelector('[data-pgn-all]').textContent = `⬇ ${T.t('gamesPgnAll')}`;
    el.querySelector('[data-pgn-all]').onclick = () => downloadAll(Progress.current());
    el.querySelector('[data-an-all]').onclick = () => (allRun ? (allRun.stop = true) : analyseAll(el));
    el.querySelector('.gcredits').innerHTML = credits();
    const range = el.querySelector('input[type="range"]'), num = el.querySelector('.glv-n');
    range.setAttribute('aria-label', T.t('gamesLevel'));
    const show = () => { num.textContent = range.value; };
    range.oninput = () => { pickedLevel = +range.value; show(); };
    show();
    el.querySelectorAll('[data-color]').forEach(b => b.onclick = () => {
      UI.sound.unlock();
      const g = Progress.startGame(Progress.current(), { color: b.dataset.color, elo: +range.value, me: Progress.gameLevel(Progress.current()) });
      App.go('game', g.id);
    });
    fill(el, pl);
    return el;
  }

  /* ================= the level by the games played ================= */
  // Counted on this device, kept only here (not in the progress, so not synced): { playerId: { gameId: { w, b, c, t } } };
  // w, b — level/search.js levelOfGame: { n, best, lo, hi, grid } or { n: 0 }; c — the child's colour.
  const LEVELS_KEY = 'chesswisecat.levels.v1';
  const levelsAll = () => { try { return JSON.parse(localStorage.getItem(LEVELS_KEY) || '{}') || {}; } catch (e) { return {}; } };
  const levelsOf = pl => levelsAll()[pl.id] || {};
  function levelsSave(pl, gid, rec) {
    const all = levelsAll(), mine = all[pl.id] || (all[pl.id] = {});
    if (rec) mine[gid] = rec; else delete mine[gid];
    try { localStorage.setItem(LEVELS_KEY, JSON.stringify(all)); } catch (e) { /* storage full or unavailable */ }
  }
  /** A stored game → its plies as the level search wants them: the position before, up to 7 before it, the move. */
  function pliesOf(rec) {
    let st = ChessCore.parseFEN(GameController.START);
    const fens = [ChessCore.toFEN(st)], out = [], moves = Progress.gameMoves(rec);
    for (let i = 0; i < moves.length; i++) {
      const m = ChessCore.findMove(st, moves[i]); if (!m) break;
      out.push({ ply: i, color: i % 2 ? 'b' : 'w', fen: fens[i], prior: fens.slice(Math.max(0, i - 7), i), uci: moves[i] });
      st = ChessCore.make(st, m); fens.push(ChessCore.toFEN(st));
    }
    return out;
  }
  /* ---- the child's mistakes in a game (level/mistakes.js), at a level typed in the viewer: on this device only ----
     { playerId: { gameId: { lv, t, x: [the mistakes as findMistakes gives them] } } } — not in the progress, not synced */
  const MISTAKES_KEY = 'chesswisecat.mistakes.v1';
  const mistakesAll = () => { try { return JSON.parse(localStorage.getItem(MISTAKES_KEY) || '{}') || {}; } catch (e) { return {}; } };
  const mistakesOf = (pl, gid) => (mistakesAll()[pl.id] || {})[gid] || null;
  function mistakesSave(pl, gid, rec) {
    const all = mistakesAll(), mine = all[pl.id] || (all[pl.id] = {});
    if (rec) mine[gid] = rec; else delete mine[gid];
    try { localStorage.setItem(MISTAKES_KEY, JSON.stringify(all)); } catch (e) { /* storage full or unavailable */ }
  }
  const MK_LEVEL = 800;   // the level typed by default (for now)
  // the analysis's version: one kept from an earlier version (v: none — 1) counts as not analysed in the list — its
  // «Анализировать» comes back (and «Анализировать все» takes it), so new rules reach the games analysed before
  // (2 — «зевок фигуры», the good moves ! !!; 3 — idle mistakes)
  const MK_V = 7;   // 7 — up: both sides at the level tried (as investigate)   // 6 — the thermometer (ev), «не ошибка на нашем уровне» tried at higher levels (up)   // earlier: 3 — idle mistakes; 4 — tricky (!?), good ones not where too good anyway; 5 — tricky: +60 own, +10 over the best
  const fresh = r => !!r && r.v === MK_V;
  // Two things about a mistake, two colours (v129):
  //  - how bad it is — SEV_COL by its class (as the analysis page: level/annotate.js CLASSES): the mark on the board and
  //    in the list (?! ? ??) — a blunder is dark red even if nobody of the level would have seen it;
  //  - what it teaches — MK_COL by its col: the frame (the bar in the list, the dot of the box, the chips): easy to
  //    avoid — red, could avoid — yellow, no theme — slate, expected at the level — grey (nothing to say), idle — green.
  const MK_COL = { r: '#DF5353', y: '#E8B10C', n: '#7C8DB5', g: '#9AA0A6', i: '#22AC38' };
  const SEV_COL = ['#16723A', '#7CC46A', '#B5C934', '#F2C230', '#F08A24', '#D9343B', '#7A1428'];
  // Stockfish for the analysis: the same position asked once — and its answer kept on this device (SF_KEY, the last
  // SF_MAX positions), so the analysis, «Разобрать подробнее» and playing the mistakes (app/mistakes.js) judge a
  // position alike even on another day: Stockfish with a time limit answers a little differently each time, and at
  // a few centipawns that changes a move's class. The key — the position, the side, castling, en passant (no clocks).
  const SF_KEY = 'chesswisecat.sfcache.v1', SF_MAX = 6000;
  const sfMemo = new Map();
  let sfStore = null, sfTimer = 0;
  const sfKey = fen => fen.split(' ').slice(0, 4).join(' ');
  function sfLoad() {
    if (sfStore) return sfStore;
    try { sfStore = new Map(Object.entries(JSON.parse(localStorage.getItem(SF_KEY)) || {})); } catch (e) { sfStore = new Map(); }
    return sfStore;
  }
  function sfKeep(key, r) {
    const st = sfLoad();
    st.delete(key); st.set(key, [r.score, r.best || null]);
    while (st.size > SF_MAX) st.delete(st.keys().next().value);   // the oldest first
    clearTimeout(sfTimer);
    sfTimer = setTimeout(() => { try { localStorage.setItem(SF_KEY, JSON.stringify(Object.fromEntries(sfStore))); } catch (e) { /* full: kept for this visit */ } }, 800);
  }
  function sfFor(fen) {
    const key = sfKey(fen);
    if (!sfMemo.has(key)) {
      const s = ChessCore.parseFEN(fen), st = ChessCore.status(s), kept = sfLoad().get(key);
      sfMemo.set(key, st === 'mate' ? Promise.resolve({ score: { mate: 0, win: ChessCore.other(s.turn) }, best: null })
        : st === 'stalemate' ? Promise.resolve({ score: { cp: 0 }, best: null })
        : kept ? Promise.resolve({ score: kept[0], best: kept[1] })
        : Engines.analyse(fen).then(r => { sfKeep(key, r); return r; }, e => { sfMemo.delete(key); throw e; }));
    }
    return sfMemo.get(key);
  }
  /** Find the child's mistakes and good moves in a game at `lv` (Maia loaded if needed); kept on this device.
      onTick(text, 0…1). */
  async function countMistakes(pl, rec, lv, onTick) {
    const M = await Engines.mistakes();
    await Engines.loadMaia(p => onTick(T.t('gLvLoading', Math.round(p * 100)), p));
    const plies = pliesOf(rec), maia = inputs => Engines.predictBatch(inputs);
    const part = (a, b) => f => { const g = a + (b - a) * f; onTick(T.t('gvMkCounting', Math.round(100 * g)), g); };
    const x = await M.findMistakes({ core: ChessCore, sf: sfFor, maia, plies, colour: rec.c, level: lv, onTick: part(0, 0.45) });
    const ok = await M.findGood({ core: ChessCore, sf: sfFor, maia, plies, colour: rec.c, level: lv, onTick: part(0.45, 0.7) });
    const tr = await M.findTricky({ core: ChessCore, sf: sfFor, maia, plies, colour: rec.c, level: lv, onTick: part(0.7, 1) });
    // the thermometer: Stockfish on every position of the game (most already asked above)
    let last = ChessCore.parseFEN(GameController.START);
    for (const u of Progress.gameMoves(rec).slice(0, plies.length)) last = ChessCore.make(last, ChessCore.findMove(last, u));
    const ev = (await Promise.all(plies.map(p => p.fen).concat(ChessCore.toFEN(last)).map(f => sfFor(f)))).map(r => r.score);
    mistakesSave(pl, rec.id, { v: MK_V, lv, t: Date.now(), x, ok, tr, ev });
    if (App.mistakes) App.mistakes.addGame(pl, rec, x, lv);   // and into «Ошибки» (app/mistakes.js)
    return x;
  }

  let counting = null;   // the game whose level is being counted now (one at a time)
  /** Count a game's level: Maia (loaded if needed) on its moves; each side against the other's level as played
      (Maia's — the level chosen, the child's — its level then). onTick(text) — how far. */
  async function countLevel(pl, rec, onTick) {
    const L = await Engines.levelSearch();
    await Engines.loadMaia(p => onTick(T.t('gLvLoading', Math.round(p * 100)), p));
    const plies = pliesOf(rec), maiaC = rec.c === 'w' ? 'b' : 'w';
    const oppo = { [rec.c]: rec.e, [maiaC]: rec.me || rec.e };   // the opponent of each side, as the game was played
    const n = Math.max(1, plies.filter(p => p.ply >= L.SKIP).length * 9);   // positions, about (5 coarse + some finer levels)
    let done = 0;
    const res = await L.levelOfGame(inputs => Engines.predictBatch(inputs), plies, oppo, k => {
      done += k; const f = Math.min(0.99, done / n); onTick(T.t('gLvCounting', Math.round(100 * f)), f);
    });
    levelsSave(pl, rec.id, { w: res.w, b: res.b, c: rec.c, t: Date.now() });
    return res;
  }
  /** The child's level by all the games counted: each game's curve of its side, added up (level/search.js total). */
  async function drawAll(el, pl) {
    const box = el.querySelector('.glvall'), got = levelsOf(pl), ids = new Set((pl.games || []).map(g => g.id));
    const mine = Object.entries(got).filter(([id, r]) => ids.has(id) && r[r.c] && r[r.c].n).map(([, r]) => r[r.c]);
    if (!mine.length) { box.hidden = true; return; }
    const L = await Engines.levelSearch(), v = L.total(mine.map(s => s.grid));
    box.hidden = false;
    box.innerHTML = `<b>${esc(T.t('gLvAll', v.best))}</b><small>${esc(T.t('gLvAllSub', v.lo, v.hi, mine.length, mine.reduce((a, s) => a + s.n, 0)))}</small>`;
  }
  /** A finished game's levels, if counted: «Уровень: белые ≈ … (ты) · чёрные ≈ …» (the ranges in the hint); null — not yet. */
  function levelText(pl, g) {
    const r = levelsOf(pl)[g.id]; if (!r) return null;
    const side = c => (r[c].n ? `≈ ${r[c].best}` : '—');
    const line = h('<span class="glv"></span>');
    line.textContent = T.t('gLvGame', side('w'), side('b'), g.c);
    line.title = ['w', 'b'].filter(c => r[c].n).map(c => `${c === 'w' ? '♔' : '♚'} ${r[c].lo}–${r[c].hi}`).join(' · ');
    return line;
  }

  /* ================= a finished game: look through it, analyse it ================= */
  // The board and the moves: a move clicked, ◀ ▶ (and the arrow keys, Home, End) — its position; no ⏮ ⏭ buttons
  // (pressed by chance too easily; gvNav keeps their names: the app takes the list by index). «Анализировать» —
  // the level of White and Black by the moves (countLevel, once) and the child's mistakes at the level typed
  // (countMistakes; both kept on this device only): each marked in the list (?! ? ??, coloured by its kind), and the
  // one picked — its mark on the board, the arrows of the good answers and a line on what it was. PGN — from here too.
  let view = null;   // { board, k, states, moves, key }
  function viewScreen(arg) {   // the game's id, or { id, back } (App.viewGame: ✕ goes back there, e.g. the history)
    const id = arg && typeof arg === 'object' ? arg.id : arg, back = (arg && arg.back) || 'games';
    endView();
    const pl = Progress.current(), rec = Progress.gameOf(pl, id);
    if (!rec) { setTimeout(() => App.show('games'), 0); return h('<section></section>'); }
    let st = ChessCore.parseFEN(GameController.START);
    const states = [st], moves = [], sans = [];
    for (const u of Progress.gameMoves(rec)) {
      const m = ChessCore.findMove(st, u); if (!m) break;
      sans.push(GameController.san(st, m)); moves.push(m); st = ChessCore.make(st, m); states.push(st);
    }
    const nav = T.t('gvNav');
    const el = h(`<section class="play game gview">
      <header class="playbar">
        <button class="icon-btn" data-quit aria-label="${esc(T.t('gameToList'))}">✕</button>
        <span class="pav" aria-hidden="true">${pl.avatar}</span>
        <div class="ptrack"><div class="ptxt"><b></b><span></span></div></div>
      </header>
      <div class="gvinfo"><div><small class="gvi-vs" hidden></small><p class="gvdesc"></p></div><button class="linkbtn" data-info></button></div>
      <div class="arena">
        <div class="gvboard"><div class="gvtherm" hidden><i></i></div><div id="board"></div></div>
        <div class="side">
          <div class="card gvcard">
            <div class="gvnav">${[[1, '◀'], [2, '▶']].map(([i, x]) => `<button class="btn ghost small" data-nav="${i}" aria-label="${esc(nav[i])}">${x}</button>`).join('')}</div>
            <div class="gvmoves" role="list"></div>
          </div>
          <div class="card gvmk" hidden></div>
          <div class="card gvan">
            <div class="gvan-h"><b></b><button class="btn small" data-analyse></button></div>
            <label class="gvlvl"><span></span><input type="number" data-level min="600" max="2600" step="50" inputmode="numeric"></label>
            <div class="gvres"></div>
            <div class="gvmsum" hidden></div>
            <button class="linkbtn" data-pgn></button>
          </div>
        </div>
      </div>
    </section>`);
    // the top: the game's name (its own, else who played whom — «Тёма — Майя 1100») and how it ended; by the moves —
    // who played whom (when the game has its own name), the description (or «none yet») and ✏️ to change both
    const info = () => {
      const vs = vsTitle(pl, rec);
      el.querySelector('.ptxt b').textContent = rec.nm || vs;
      el.querySelector('.ptxt span').textContent = rec.res ? resText(rec) : '';
      const w = el.querySelector('.gvi-vs'); w.textContent = vs; w.hidden = !rec.nm;
      const d = el.querySelector('.gvdesc'); d.textContent = rec.ds || T.t('gNoDesc'); d.classList.toggle('none', !rec.ds);
    };
    info();
    el.querySelector('[data-info]').textContent = `✏️ ${T.t('gEdit')}`;
    el.querySelector('[data-info]').setAttribute('aria-label', T.t('gInfo'));
    el.querySelector('[data-info]').onclick = () => editInfo(rec, info);
    el.querySelector('.gvan-h b').textContent = T.t('gvAnalysis');
    el.querySelector('[data-analyse]').textContent = `🔍 ${T.t('gvAnalyse')}`;
    el.querySelector('[data-pgn]').textContent = `⬇ ${T.t('gamesPgn')}`;
    el.querySelector('[data-pgn]').onclick = () => download(Progress.current(), rec);
    el.querySelector('[data-quit]').onclick = () => App.go(back);

    // the moves: «1. e4 e5», each a button (its position); the start — before them
    const list = el.querySelector('.gvmoves');
    for (let i = 0; i < sans.length; i += 2) {
      const row = h(`<div class="gvrow" role="listitem"><span class="gvn">${i / 2 + 1}.</span></div>`);
      for (const k of [i, i + 1]) if (k < sans.length) row.append(h(`<button type="button" class="gvm" data-k="${k + 1}">${esc(fig(sans[k]))}</button>`));
      list.append(row);
    }
    if (!sans.length) list.append(h(`<p class="muted">${esc(T.t('gamesMoves', 0))}</p>`));

    const board = new BoardController(el.querySelector('#board'));
    view = { board, k: states.length - 1, states, moves, mk: new Map(), ok: new Map(), tr: new Map() };   // ply → the mistake, the good move, the tricky one
    const mkBox = el.querySelector('.gvmk');
    const sanAt = (k, u) => { const m = ChessCore.findMove(states[k], u); return m ? fig(GameController.san(states[k], m)) : u; };
    const lineSan = (k, ucis) => { let s = states[k]; return ucis.map(u => { const m = ChessCore.findMove(s, u); const t = fig(GameController.san(s, m)); s = ChessCore.make(s, m); return t; }).join(' '); };
    /** The mistake of move k (the position after it): its mark on the board, the good answers' arrows, a few words. */
    const pawns = cp => { const v = Math.round(cp / 10) / 10; return v ? `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}` : '0.0'; };
    /** The marks of move k (the position after it): a mistake, a tricky move, a good move — each a part of the box
        (the board's mark — the first of them), the arrows of the good answers / of Stockfish's best. */
    // Stockfish's thermometer: the position's chances (Win%) from the child's side — its colour from below
    const therm = el.querySelector('.gvtherm');
    therm.classList.add(rec.c === 'w' ? 'w' : 'b');
    const ours = sc => { const w = 50 + 50 * (sc.mate != null ? (sc.win === 'w' ? 1 : -1) : 2 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, sc.cp)))) - 1); return rec.c === 'w' ? w : 100 - w; };
    /** A judgement in words, from the child's side: +1.2, −0.4, #3 (we mate), #−2 (we are mated). */
    const evText = sc => (sc.mate != null ? `#${(sc.win === rec.c) ? '' : '−'}${sc.mate}` : pawns((rec.c === 'w' ? 1 : -1) * sc.cp));
    const thermo = k => {
      const ev = (mistakesOf(Progress.current(), rec.id) || {}).ev;
      therm.hidden = !ev || !ev[k];
      if (!therm.hidden) { therm.querySelector('i').style.height = `${ours(ev[k]).toFixed(1)}%`; therm.title = evText(ev[k]); }
    };
    /** Move k (the position after it): its name and how the thermometer moved; its marks — a mistake, a tricky move, a
        good move, each a part of the box (the board's mark — the first of them), the arrows of the good answers / of
        Stockfish's best; «Разобрать подробнее» — what the level plays there. */
    const showMistake = k => {
      const x = k ? view.mk.get(k - 1) : null, tr = k ? view.tr.get(k - 1) : null, ok = k ? view.ok.get(k - 1) : null;
      mkBox.hidden = !k;
      if (!k) return;
      const got = mistakesOf(Progress.current(), rec.id) || {}, m = moves[k - 1], lv = got.lv, parts = [];
      const proof = g => `<small class="mkshare">${esc(T.t('gvProof', pawns(g.playedCp), pawns(g.mean), lv))}</small>`;
      const ev = got.ev && got.ev[k - 1] && got.ev[k] ? ` <span class="gvdelta">${esc(evText(got.ev[k - 1]))} → ${esc(evText(got.ev[k]))}</span>` : '';
      parts.push(`<p class="gvmhead"><b>${esc(moveNo(k - 1))}${esc(fig(sans[k - 1]))}</b>${ev}</p>`);
      if (x) {
        const mark = MARKS_OF(x);
        board.showGlyph(m.to, mark, SEV_COL[x.cls]);
        for (const a of (x.col === 'g' && x.up ? x.up.alts : x.alts)) { const am = ChessCore.findMove(states[k - 1], a.uci); if (am) board.showArrow(am.from, am.to, 'alt'); }
        const alts = x.alts.map(a => {
          const extra = a.mate ? ` (${T.t('mkMate', a.mate)})` : a.tactic ? ` (${lineSan(k - 1, a.tactic)})` : '';
          return `<b>${esc(sanAt(k - 1, a.uci))}</b>${esc(extra)} <small>${esc(pcText(a.p))}</small>`;
        }).join(', ');
        // what it teaches, in words: 💡 — something to learn (easy / could avoid), 🤷 — expected at the level
        const value = x.col === 'r' || x.col === 'y' ? `💡 ${T.t('mkLearnable')}` : x.col === 'g' ? `🤷 ${T.t('mkExpected')}` : '';
        parts.push(`<div class="mkh"><i style="background:${MK_COL[x.col]}"></i><b>${esc(T.t('mkThemes')[x.theme])}</b></div>
          ${value ? `<p class="mkvalue">${esc(value)}</p>` : ''}
          <p class="mkmove">${esc(moveNo(x.ply))}${esc(sanAt(k - 1, x.uci))}${esc(mark)}</p>`
          + (x.theme === 9 ? `<small class="mkshare">${esc(T.t('mkIdle'))}</small>` : x.col === 'g' && x.up ? upText(x, k) : x.alts.length ? `<p class="mkalts">${esc(T.t(x.col === 'g' ? 'mkBetter' : 'mkNeed'))}: ${alts}</p>
          <small class="mkshare">${esc(T.t('mkShare', pcText(x.share), lv))}</small>` : `<small class="mkshare">${esc(T.t('mkNone', lv))}</small>`));
      }
      if (tr) {   // a tricky move: Stockfish's best beside it (an arrow), what each gives after the common replies
        if (!x) board.showGlyph(m.to, '!?', TRICK_COL);
        const bm = ChessCore.findMove(states[k - 1], tr.best); if (bm) board.showArrow(bm.from, bm.to, 'alt');
        const reps = tr.replies.map(([u, q, v]) => `${sanAt(k, u)} ${pcText(q)} (${pawns(v)})`).join(', ');
        parts.push(`<div class="mkh"><i style="background:${TRICK_COL}"></i><b>${esc(T.t('gvTrick'))}</b></div>
          <p class="mkmove">${esc(moveNo(tr.ply))}${esc(sanAt(k - 1, tr.uci))}!?</p>
          <p class="mkalts">${esc(T.t('gvTrickWhy', sanAt(k - 1, tr.best), pawns(tr.objA), pawns(tr.objB), lv, pawns(tr.avgB), pawns(tr.avgA)))}</p>
          <small class="mkshare">${esc(T.t('gvTrickReplies', reps))}</small>${proof(tr)}`);
      }
      if (ok) {   // a good move: its mark, what kind, how few of the level play as good
        if (!x && !tr) board.showGlyph(m.to, GOOD_OF(ok), GOOD_COL);
        parts.push(`<div class="mkh"><i style="background:${GOOD_COL}"></i><b>${esc(T.t('gvGoodKinds')[GOOD_KIND(ok)])}</b></div>
          <p class="mkmove">${esc(moveNo(ok.ply))}${esc(sanAt(k - 1, ok.uci))}${esc(GOOD_OF(ok))}</p>
          <small class="mkshare">${esc(T.t('gvGoodShare', pcText(ok.share), lv))}</small>${ok.mean != null ? proof(ok) : ''}`);
      }
      mkBox.innerHTML = parts.join('<hr class="mksep">')
        + `<button class="linkbtn gvmore-b" data-more>🔎 ${esc(T.t('gvMore'))}</button><div class="gvmore" hidden></div>`;
      mkBox.querySelector('[data-more]').onclick = () => { more.open = !more.open; drawMore(k); };
      if (more.open) drawMore(k);
    };
    /** «Не ошибка на нашем уровне», tried higher: from which level it is one, and what is played there. */
    const upText = (x, k) => {
      const alts = x.up.alts.map(a => `<b>${esc(sanAt(k - 1, a.uci))}</b> <small>${esc(pcText(a.p))}</small>`).join(', ');
      // first how it is at our level, then from which level it is a mistake and what is found there
      return `<p class="mkalts">${esc(T.t('mkUpOurs', lv0(), pcText(x.share)))}</p>`
        + `<p class="mkalts">${esc(x.up.lv ? T.t('mkUp', x.up.lv, pcText(x.up.share)) : T.t('mkUpNone', 2600, pcText(x.up.share)))}</p>`
        + (alts ? `<p class="mkalts">${esc(T.t('mkUpAlts', x.up.lv || 2600))}: ${alts}</p>` : '');
    };
    const lv0 = () => (mistakesOf(Progress.current(), rec.id) || {}).lv || MK_LEVEL;
    // «Разобрать подробнее»: the half-move the move was made from — what players of a level (ours by default) play there,
    // how often, how good (the colour of its class, Stockfish's judgement from the child's side); the move played marked
    const more = { open: false, lv: null, run: 0 };
    const drawMore = async k => {
      const box = mkBox.querySelector('.gvmore');
      if (!box) return;
      box.hidden = !more.open;
      if (!more.open) return;
      const lv = more.lv || lv0();
      const opts = []; for (let l = 600; l <= 2600; l += 100) opts.push(l);
      if (!opts.includes(lv)) opts.push(lv);
      box.innerHTML = `<label class="gvmore-l"><span>${esc(T.t('gvMoreLevel'))}</span><select data-mlv>${opts.sort((a, b) => a - b).map(l => `<option value="${l}"${l === lv ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <p class="muted gvmore-now">${esc(T.t('gvMoreCounting'))}</p>`;
      box.querySelector('[data-mlv]').onchange = e => { more.lv = +e.target.value; drawMore(k); };
      const run = ++more.run;
      try {
        const M = await Engines.mistakes();
        await Engines.loadMaia();
        const plies = pliesOf(rec), p = plies[k - 1];
        const got = await M.investigate({ core: ChessCore, sf: sfFor, maia: inputs => Engines.predictBatch(inputs), fen: p.fen, prior: p.prior, level: lv, played: p.uci });
        if (run !== more.run || !box.isConnected) return;
        const names = T.t('gvClasses');
        box.querySelector('.gvmore-now').outerHTML = `<p class="muted gvmore-now">${esc(T.t('gvMoreHead', moveNo(k - 1) + fig(sans[k - 1]), lv))}</p><ul class="gvmore-list">${got.moves.map(mv => `<li${mv.uci === p.uci ? ' class="on"' : ''}><i style="background:${SEV_COL[mv.cls]}"></i><b>${esc(sanAt(k - 1, mv.uci))}</b> <span>${esc(pcText(mv.p))}</span> <small>${esc(names[mv.cls])} (${esc(evText(mv.sc))})</small>${mv.uci === p.uci ? ` <em>← ${esc(T.t('gvMorePlayed'))}</em>` : ''}</li>`).join('')}</ul>`;
      } catch (e) {
        console.warn('investigate:', e);
        if (run === more.run && box.isConnected) box.querySelector('.gvmore-now').textContent = T.t('gLvFail');
      }
    };
    const show = k => {
      view.k = k = Math.max(0, Math.min(states.length - 1, k));
      board.setPosition(states[k], rec.c);
      if (k) board.setLastMove(moves[k - 1]);
      thermo(k);
      showMistake(k);
      list.querySelectorAll('.gvm').forEach(b => b.classList.toggle('on', +b.dataset.k === k));
      const on = list.querySelector('.gvm.on'); if (on) on.scrollIntoView({ block: 'nearest' });
      el.querySelector('[data-nav="1"]').disabled = k === 0;
      el.querySelector('[data-nav="2"]').disabled = k === states.length - 1;
    };
    list.onclick = e => { const b = e.target.closest('.gvm'); if (b) show(+b.dataset.k); };
    el.querySelector('.gvnav').onclick = e => { const b = e.target.closest('[data-nav]'); if (!b) return; show(+b.dataset.nav === 1 ? view.k - 1 : view.k + 1); };
    view.key = e => {
      if (e.target.closest('input, textarea')) return;
      const k = { ArrowLeft: view.k - 1, ArrowRight: view.k + 1, Home: 0, End: states.length - 1 }[e.key];
      if (k != null) { e.preventDefault(); show(k); }
    };
    document.addEventListener('keydown', view.key);
    setTimeout(() => show(view.k), 0);   // once the board is on the page: the final position

    // the analysis: the levels of White and Black (counted once) and the child's mistakes at the level typed
    const res = el.querySelector('.gvres'), btn = el.querySelector('[data-analyse]'), sum = el.querySelector('.gvmsum');
    const lvIn = el.querySelector('[data-level]');
    el.querySelector('.gvlvl span').textContent = T.t('gvLevel');
    lvIn.title = T.t('gvLevelHint');
    lvIn.value = (mistakesOf(pl, rec.id) || {}).lv || MK_LEVEL;
    const levels = () => {
      const r = levelsOf(Progress.current())[rec.id]; if (!r) return false;
      res.innerHTML = ['w', 'b'].map(c => {
        const d = r[c], who = c === rec.c ? Progress.current().name : `Maia ${rec.e}`;
        return `<div class="gvlv"><span>${c === 'w' ? '♔' : '♚'} <b>${esc(who)}</b></span><b>${d.n ? `≈ ${d.best}` : '—'}</b>${d.n ? `<small>${esc(T.t('gvRange', d.lo, d.hi, d.n))}</small>` : ''}</div>`;
      }).join('');
      return true;
    };
    /** The mistakes found (kept): marked in the list, counted by kind under the levels. */
    const marks = () => {
      const got = mistakesOf(Progress.current(), rec.id);
      view.mk = new Map(((got && got.x) || []).map(x => [x.ply, x]));
      view.ok = new Map(((got && got.ok) || []).map(x => [x.ply, x]));
      view.tr = new Map(((got && got.tr) || []).map(x => [x.ply, x]));
      list.querySelectorAll('.gvm').forEach(b => {   // the mark in the list: a mistake's, else a tricky one's, else a good one's
        const k = +b.dataset.k - 1, x = view.mk.get(k), tr = !x && view.tr.get(k), ok = !x && !tr && view.ok.get(k);
        b.classList.toggle('mk', !!(x || tr || ok)); b.classList.toggle('ok', !!ok); b.classList.toggle('tr', !!tr);
        b.style.setProperty('--mk', x ? MK_COL[x.col] : tr ? TRICK_COL : ok ? GOOD_COL : '');
        b.style.setProperty('--sev', x ? SEV_COL[x.cls] : '');
        b.querySelectorAll('.mkm, .mklamp').forEach(e => e.remove());
        if (x || tr || ok) b.append(h(`<i class="mkm">${esc(x ? MARKS_OF(x) : tr ? '!?' : GOOD_OF(ok))}</i>`));
        if (x && (x.col === 'r' || x.col === 'y')) b.append(h(`<i class="mklamp" title="${esc(T.t('mkLearnable'))}">💡</i>`));   // something to learn
      });
      if (!got) { sum.hidden = true; return; }
      const n = { r: 0, y: 0, n: 0, g: 0, i: 0 }; for (const x of got.x) n[x.col]++;
      const words = T.t('mkCols');
      sum.hidden = false;
      sum.innerHTML = `<b>${esc(got.x.length ? T.t('gvMistakes', got.x.length, got.lv) : T.t('gvNoMistakes', got.lv))}</b>`
        + (got.x.length ? `<div class="mkchips">${['r', 'y', 'n', 'g', 'i'].filter(c => c !== 'i' || n.i).map((c, i) => `<span><i style="background:${MK_COL[c]}"></i>${n[c]} ${esc(words[i])}</span>`).join('')}</div>` : '')
        + (got.ok && got.ok.length ? `<div class="mkchips"><span><i style="background:${GOOD_COL}"></i>${esc(T.t('gvGoodSum', got.ok.filter(g => g.very).length, got.ok.filter(g => !g.very).length))}</span></div>` : '')
        + (got.tr && got.tr.length ? `<div class="mkchips"><span><i style="background:${TRICK_COL}"></i>${esc(T.t('gvTrickSum', got.tr.length))}</span></div>` : '');
      if (view) showMistake(view.k);
    };
    levels(); marks();
    if (sans.length <= 6) { btn.hidden = true; el.querySelector('.gvlvl').hidden = true; res.innerHTML = `<p class="muted">${esc(T.t('gLvFew'))}</p>`; }
    else btn.onclick = async () => {
      if (counting) return;
      const lv = Math.max(600, Math.min(2600, Math.round(+lvIn.value || MK_LEVEL)));
      lvIn.value = lv;
      counting = rec.id; btn.disabled = true; lvIn.disabled = true;
      const bar = h('<div class="gvnow"><span class="glv-now"></span><span class="gbar glv-bar"><i></i></span></div>');
      res.after(bar);
      const say = (t, f) => { if (!bar.isConnected) return; bar.querySelector('.glv-now').textContent = t; if (f != null) bar.querySelector('.glv-bar i').style.width = Math.round(100 * f) + '%'; };
      try {
        if (!levelsOf(Progress.current())[rec.id]) { say(T.t('gLvCounting', 0), 0); await countLevel(Progress.current(), rec, say); levels(); }
        say(T.t('gvMkCounting', 0), 0);
        await countMistakes(Progress.current(), rec, lv, say);
        bar.remove(); marks();
      } catch (e) { console.warn('analysis:', e); say(T.t('gLvFail')); }
      finally { counting = null; btn.disabled = false; lvIn.disabled = false; }
    };
    return el;
  }
  function endView() {
    if (!view) return;
    document.removeEventListener('keydown', view.key);
    view.board.destroy();
    view = null;
  }

  /** The two lists: being played (continue) and finished (PGN, delete). */
  /** The lists: by day (newest first); a row — the result's icon (how it ended — a small mark, the words in its hint)
      with the time under it, the name (✏️ by it), who and how long, the description, the levels; then its buttons:
      a game going — continue, 🗑; finished — 👁, «Анализировать» (until analysed), ⬇ PGN, 🗑. */
  function fill(el, pl) {
    const tf = new Intl.DateTimeFormat(T.locale(), { hour: '2-digit', minute: '2-digit', hour12: false });
    const df = new Intl.DateTimeFormat(T.locale(), { weekday: 'short', day: 'numeric', month: 'long' });
    const today = new Date().toDateString(), yest = new Date(Date.now() - 864e5).toDateString();
    const dayName = t => { const d = new Date(t).toDateString(); return d === today ? T.t('today') : d === yest ? T.t('yesterday') : df.format(new Date(t)); };
    const games = pl.games || [];
    drawAll(el, pl);
    el.querySelector('[data-pgn-all]').hidden = !games.some(g => g.res);
    const allBtn = el.querySelector('[data-an-all]'), left = toAnalyse(pl);
    allBtn.hidden = !allRun && !left.length;
    allBtn.textContent = allRun ? `⏹ ${T.t('gStop')}` : `🔍 ${T.t('gAnalyseAll', left.length)}`;
    for (const [key, list] of [['now', games.filter(g => !g.res)], ['done', games.filter(g => g.res)]]) {
      const box = el.querySelector(`[data-list="${key}"]`);
      box.innerHTML = '';
      if (!list.length) { box.append(h(`<p class="muted gempty">${esc(T.t(key === 'now' ? 'gamesNoneNow' : 'gamesNoneDone'))}</p>`)); continue; }
      let day = null;
      for (const g of list.slice().sort((x, y) => y.t - x.t)) {
        const d = new Date(g.t).toDateString();
        if (d !== day) { day = d; const hd = h('<div class="gday"></div>'); hd.textContent = dayName(g.t); box.append(hd); }
        const side = T.t(g.c === 'w' ? 'gamesAsW' : 'gamesAsB'), n = T.t('gamesMoves', fullMoves(g));
        const row = h(`<div class="grow" data-gid="${esc(g.id)}"><span class="gic"><span class="gres" aria-hidden="true"></span><small class="gtime"></small></span>
          <span class="gbody"><span class="gname"><b></b></span><small></small></span></div>`);
        row.querySelector('.gtime').textContent = tf.format(new Date(g.t));
        row.querySelector('b').textContent = g.nm || T.t('gamesVs', g.e);
        row.querySelector('.gname').append(infoBtn(el, g));   // ✏️ — by the name, nowhere else
        row.querySelector('small:not(.gtime)').textContent = (g.nm ? `${T.t('gamesVs', g.e)} · ` : '') + `${side} · ${n}`;
        if (g.ds) { const dd = h('<span class="gdesc"></span>'); dd.textContent = g.ds; row.querySelector('.gbody').append(dd); }
        const ic = row.querySelector('.gres');
        if (!g.res) {
          ic.textContent = g.c === 'w' ? '♔' : '♚';
          const b = h(`<button class="btn small" data-cont></button>`); b.textContent = T.t('gamesContinue');
          b.onclick = () => { UI.sound.unlock(); App.go('game', g.id); };
          row.append(b, delBtn(el, g));
        } else {
          row.classList.add('done');
          ic.innerHTML = `${RES_ICON[g.res]}${WHY_MARK[g.why] ? `<i class="gwhy">${esc(WHY_MARK[g.why])}</i>` : ''}`;
          row.querySelector('.gic').title = resText(g);
          row.querySelector('.gic').setAttribute('aria-label', resText(g));
          const lvl = levelText(pl, g); if (lvl) row.querySelector('.gbody').append(lvl);
          const look = h(`<button class="btn small" data-view>👁</button>`);
          look.setAttribute('aria-label', T.t('gvView')); look.title = T.t('gvView');
          look.onclick = () => { UI.sound.unlock(); App.go('gameview', g.id); };
          row.append(look);
          if (!fresh(mistakesOf(pl, g.id)) && fullMoves(g) > 3) {   // not analysed yet, or by an earlier version (as the viewer: more than 6 plies)
            const an = h(`<button class="btn ghost small" data-an>🔍 ${esc(T.t('gvAnalyse'))}</button>`);
            an.onclick = () => { if (!counting && !allRun) analyseOne(el, g); };
            row.append(an);
          }
          row.append(pgnBtn(g), delBtn(el, g));
        }
        box.append(row);
      }
    }
  }

  /* ---- «Анализировать» from the list: one game, or all not yet analysed (the level, then the mistakes at MK_LEVEL) ---- */
  let allRun = null;   // { stop, n, k, t0 } while «Анализировать все» goes
  const toAnalyse = pl => (pl.games || []).filter(g => g.res && fullMoves(g) > 3 && !fresh(mistakesOf(pl, g.id)));
  /** One game: its row's button turns into a bar while it goes; then the list again (the button gone, the levels in). */
  async function analyseGame(el, g, onFrac) {
    const row = el.querySelector(`.grow[data-gid="${CSS.escape(g.id)}"]`), btn = row && row.querySelector('[data-an]');
    const bar = h('<span class="gan"><span class="gbar glv-bar"><i></i></span></span>');
    if (btn) btn.replaceWith(bar);
    const say = (t, f) => { if (f != null) { bar.querySelector('i').style.width = Math.round(100 * f) + '%'; if (onFrac) onFrac(f); } bar.title = t; };
    counting = g.id;
    try {
      const pl = Progress.current();
      if (!levelsOf(pl)[g.id]) await countLevel(pl, g, (t, f) => say(t, f == null ? null : f * 0.3));
      await countMistakes(pl, g, MK_LEVEL, (t, f) => say(t, f == null ? null : 0.3 + f * 0.7));
    } finally { counting = null; }
  }
  async function analyseOne(el, g) {
    try { await analyseGame(el, g); } catch (e) { console.warn('analysis:', e); UI.toast(T.t('gLvFail')); }
    if (el.isConnected) fill(el, Progress.current());
  }
  /** All not yet analysed, one after another (the newest first): the bar over the list — how many of how many, and
      about how long still (by the time the ones done took); ⏹ stops after the game going now. */
  async function analyseAll(el) {
    const list = toAnalyse(Progress.current()).sort((x, y) => y.t - x.t);
    if (!list.length || counting) return;
    const run = allRun = { stop: false, n: list.length, k: 0, t0: Date.now() };
    const box = el.querySelector('.gallprog'), now = box.querySelector('.gall-now'), bar = box.querySelector('.gall-bar i');
    const show = f => {
      if (!box.isConnected) return;
      const done = run.k + f, left = run.n - done, per = run.k ? (Date.now() - run.t0) / done : 0;
      now.textContent = T.t('gAllProgress', run.k, run.n) + (per ? ` · ${T.t('gAllEta', Math.max(1, Math.round(left * per / 60000)))}` : '');
      bar.style.width = Math.round(100 * done / run.n) + '%';
    };
    box.hidden = false; fill(el, Progress.current()); show(0);
    for (const g of list) {
      if (run.stop || !el.isConnected) break;
      try { await analyseGame(el, g, show); } catch (e) { console.warn('analysis:', e); UI.toast(T.t('gLvFail')); break; }
      run.k++; show(0);
      if (el.isConnected) fill(el, Progress.current());
    }
    allRun = null;
    if (el.isConnected) { box.hidden = true; fill(el, Progress.current()); }
  }

  /** ⬇ — the game's PGN, straight from the list (the same file as «Скачать PGN» of the view). */
  function pgnBtn(g) {
    const b = h(`<button class="icon-btn small" data-pgn>⬇</button>`);
    b.setAttribute('aria-label', T.t('gamesPgn')); b.title = T.t('gamesPgn');
    b.onclick = () => download(Progress.current(), g);
    return b;
  }
  /** ✏️ — a game's name and description (then the list again): a small one, by the name. */
  function infoBtn(el, g) {
    const b = h(`<button class="gedit" data-info>✏️</button>`);
    b.setAttribute('aria-label', T.t('gInfo')); b.title = T.t('gInfo');
    b.onclick = () => editInfo(g, () => fill(el, Progress.current()));
    return b;
  }
  /** The form: the name (one line; empty — «Майя 1100») and the description (lines). Saved — kept with the game
      (Progress.setGameInfo: in the account too), in its PGN (Event and a comment before the moves). */
  function editInfo(g, after) {
    const el = h(`<form class="ginfo"><h2></h2>
      <label class="field"><span class="gi-n"></span><input name="nm" maxlength="${Progress.GAME_NAME_MAX}" autocomplete="off"></label>
      <label class="field"><span class="gi-d"></span><textarea name="ds" rows="5" maxlength="${Progress.GAME_DESC_MAX}"></textarea></label>
      <div class="row2"><button type="button" class="btn ghost" data-no></button><button type="submit" class="btn" data-yes></button></div>
    </form>`);
    el.querySelector('h2').textContent = T.t('gInfo');
    el.querySelector('.gi-n').textContent = T.t('gName');
    el.querySelector('.gi-d').textContent = T.t('gDesc');
    // the name as it is shown: its own, else who played whom; left so (or emptied) — the game has no name of its own
    const nm = el.querySelector('[name="nm"]'), ds = el.querySelector('[name="ds"]'), vs = vsTitle(Progress.current(), g);
    nm.value = g.nm || vs; nm.placeholder = vs;
    ds.value = g.ds || ''; ds.placeholder = T.t('gDescPh');
    el.querySelector('[data-no]').textContent = T.t('cancel');
    el.querySelector('[data-yes]').textContent = T.t('save');
    const close = UI.modal(el);
    el.querySelector('[data-no]').onclick = () => close();
    el.onsubmit = e => {
      e.preventDefault();
      const name = nm.value.replace(/\s+/g, ' ').trim();
      Progress.setGameInfo(Progress.current(), g.id, { nm: name === vs ? '' : name, ds: ds.value }); close(); after();
    };
  }

  /** 🗑 — delete a game, finished or not (asked first: it can't be brought back). */
  function delBtn(el, g) {
    const del = h(`<button class="icon-btn small" data-del>🗑</button>`);
    del.setAttribute('aria-label', T.t('gamesDelete'));
    del.onclick = () => UI.confirm(T.t('gamesDeleteAsk'), T.t('gamesDelete'), () => {
      const pl = Progress.current();
      Progress.deleteGame(pl, g.id); levelsSave(pl, g.id, null); mistakesSave(pl, g.id, null);   // its level and mistakes go too
      if (App.mistakes) App.mistakes.removeGame(pl, g.id);   // from «Ошибки» too
      fill(el, pl);
    });
    return del;
  }

  /** A finished (or any) game as PGN: the headers and the moves in short notation. */
  /** A game as PGN: the seven tags (Event — the game's name if it has one, Site, Date, Round, White, Black, Result), then
      who played whom (the child — by name, a human; Maia — a program, her level), when (local and UTC), how it ended,
      how many plies; its description — a comment before the moves; the moves in short notation, lines up to 80
      characters. Any game: one not finished yet — «*». */
  function pgnOf(pl, g) {
    let s = ChessCore.parseFEN(GameController.START);
    const sans = [];
    for (const u of Progress.gameMoves(g)) { const m = ChessCore.findMove(s, u); if (!m) break; sans.push(GameController.san(s, m)); s = ChessCore.make(s, m); }
    const d = new Date(g.t0), p2 = x => String(x).padStart(2, '0');
    const date = x => `${x.getFullYear()}.${p2(x.getMonth() + 1)}.${p2(x.getDate())}`, time = x => `${p2(x.getHours())}:${p2(x.getMinutes())}:${p2(x.getSeconds())}`;
    const udate = `${d.getUTCFullYear()}.${p2(d.getUTCMonth() + 1)}.${p2(d.getUTCDate())}`, utime = `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
    const me = pl.name || T.t('gameYou'), maia = `Maia ${g.e}`, mine = g.c === 'w';
    const result = !g.res ? '*' : g.res === 'draw' ? '1/2-1/2' : (g.res === 'win') === mine ? '1-0' : '0-1';
    const TERM = { resign: 'Resignation', mate: 'Checkmate', stalemate: 'Stalemate', repetition: 'Threefold repetition', fifty: 'Fifty-move rule', material: 'Insufficient material' };
    const tag = (k, v) => `[${k} "${String(v).replace(/["\\]/g, '')}"]`;
    const side = (c, k) => (c === g.c ? k.me : k.maia);
    const head = [
      tag('Event', g.nm || `${T.t('appName')}: ${T.t('gamesVs', g.e)}`), tag('Site', 'https://wisecatchess.com'), tag('Date', date(d)), tag('Round', '-'),
      tag('White', mine ? me : maia), tag('Black', mine ? maia : me), tag('Result', result),
      tag('WhiteElo', side('w', { me: g.me || '', maia: g.e })), tag('BlackElo', side('b', { me: g.me || '', maia: g.e })),
      tag('WhiteType', side('w', { me: 'human', maia: 'program' })), tag('BlackType', side('b', { me: 'human', maia: 'program' })),
      tag('UTCDate', udate), tag('UTCTime', utime), tag('StartTime', time(d)), tag('TimeControl', '-'),
      tag('Termination', g.res ? (g.why === 'resign' ? 'Resignation' : 'Normal') : 'Unterminated'),
      ...(g.res ? [tag('EndReason', TERM[g.why] || g.why)] : []), tag('PlyCount', sans.length),
      tag('Annotator', 'Maia-3 (CSSLab) · wisecatchess.com'),
    ].filter(x => !/ ""\]$/.test(x));   // a tag with no value — left out (the child's level of an old game)
    // the description — a comment before the moves (on one line: PGN's comment can't hold «}»)
    const note = g.ds ? `{${g.ds.replace(/[{}]/g, c => (c === '{' ? '(' : ')')).replace(/\s+/g, ' ').trim()}} ` : '';
    const body = note + sans.map((x, i) => (i % 2 ? '' : `${i / 2 + 1}. `) + x).join(' ') + ' ' + result;
    // lines of at most 80 characters, as PGN asks
    const lines = []; let line = '';
    for (const w of body.split(' ')) { if (line && (line + ' ' + w).length > 80) { lines.push(line); line = w; } else line = line ? line + ' ' + w : w; }
    if (line) lines.push(line);
    // a line that starts with «%» is an escape in PGN: a description's word there gets a space before it
    return head.join('\n') + '\n\n' + lines.map(l => (l[0] === '%' ? ' ' + l : l)).join('\n') + '\n';
  }
  /** The file: «<name> vs Maia 1100 2026-12-20 18-05.pgn» (the child's name as typed, minus what a file name can't hold);
      a game given a name — that first: «Мой первый мат - Тёма vs Maia 1100 2026-12-20 18-05.pgn». */
  function fileOf(pl, g) {
    const d = new Date(g.t0), p2 = x => String(x).padStart(2, '0');
    const safe = x => String(x || '').replace(/[\\/:*?"<>|#&'%]+/g, '').replace(/\s+/g, ' ').trim();
    const who = safe(pl.name) || 'player';
    const [w, b] = g.c === 'w' ? [who, `Maia ${g.e}`] : [`Maia ${g.e}`, who];
    return `${safe(g.nm) ? safe(g.nm) + ' - ' : ''}${w} vs ${b} ${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}-${p2(d.getMinutes())}.pgn`;
  }
  function download(pl, g) { saveFile(fileOf(pl, g), pgnOf(pl, g)); }
  /** «Скачать все PGN»: every finished game in one file, the oldest first, a blank line between them. */
  function allPgn(pl) {
    return (pl.games || []).filter(g => g.res).sort((a, b) => a.t0 - b.t0).map(g => pgnOf(pl, g)).join('\n');
  }
  function allFileOf(pl) {
    const d = new Date(), p2 = x => String(x).padStart(2, '0'), n = (pl.games || []).filter(g => g.res).length;
    const who = String(pl.name || '').replace(/[\\/:*?"<>|#&'%]+/g, '').replace(/\s+/g, ' ').trim() || 'player';
    return `${who} vs Maia - ${n} games ${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}.pgn`;
  }
  function downloadAll(pl) { saveFile(allFileOf(pl), allPgn(pl)); }
  function saveFile(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/x-chess-pgn' }));
    const a = h(`<a download="${esc(name)}" href="${url}" hidden></a>`);
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ================= a game ================= */
  let g = null;   // the game on screen: { id, board, ctrl, color }

  function gameScreen(id) {
    end();   // drawn again (a refresh): the old board and controller go, the game goes on from its saved moves
    const pl = Progress.current(), rec = Progress.gameOf(pl, id);
    if (!rec || rec.res) { setTimeout(() => App.show('games'), 0); return h('<section></section>'); }
    const el = h(`<section class="play game">
      <header class="playbar">
        <button class="icon-btn" data-quit aria-label="${esc(T.t('gameToList'))}">✕</button>
        <span class="pav" aria-hidden="true">${pl.avatar}</span>
        <div class="ptrack"><div class="ptxt"><b></b><span></span></div></div>
        <button class="btn ghost small gresign" data-resign></button>
      </header>
      <div class="arena">
        <div id="board"></div>
        <div class="side">
          <div class="study">${UI.cat()}<div class="bubble" id="say" aria-live="polite"></div></div>
          <div class="card gpanel">
            <div class="gload" hidden><div class="gbar"><i></i></div><small></small></div>
            <div class="gnow" hidden>
              <div class="gme"><span class="glab"></span> <b class="gsan"></b></div>
              <div class="gher"><span class="glab"></span> <b class="gsan"></b></div>
            </div>
            <div class="gend" hidden><h2></h2><p></p><p class="grate" hidden></p>
              <div class="row2"><button class="btn ghost" data-list></button><button class="btn" data-again></button></div></div>
            <small class="gcredits"></small>
          </div>
        </div>
      </div>
    </section>`);
    const rated = Progress.isRated(pl, id);
    el.querySelector('.ptxt b').textContent = T.t('gamesVs', rec.e) + (rated ? ` · ${T.t('gameRated')}` : '');
    el.querySelector('.gme .glab').textContent = T.t('gameYou');
    el.querySelector('.gher .glab').textContent = T.t('gameMaia');
    el.querySelector('[data-resign]').textContent = `🏳️ ${T.t('gameResign')}`;
    el.querySelector('[data-list]').textContent = T.t('gameToList');
    el.querySelector('[data-again]').textContent = T.t('gameAgain');
    el.querySelector('.gcredits').innerHTML = credits();

    const board = new BoardController(el.querySelector('#board'), { onAttempt: m => g && g.ctrl && g.ctrl.attempt(m) });
    board.setPosition(ChessCore.parseFEN(GameController.START), rec.c);
    g = { id, board, ctrl: null, color: rec.c };
    el.querySelector('[data-quit]').onclick = () => App.go('games');   // the game stays: it can be continued
    // resign: always there (on the top bar, by ✕), even while Maia and Stockfish load or if they failed to
    el.querySelector('[data-resign]').onclick = () => UI.confirm(T.t('gameResignAsk'), T.t('gameResign'), () => {
      if (!g) return;
      if (g.ctrl) g.ctrl.resign();
      else finish({ result: 'loss', reason: 'resign' });   // no engines yet: the game ends all the same
    });
    el.querySelector('[data-list]').onclick = () => App.go('games');
    el.querySelector('[data-again]').onclick = () => {   // rated — another rated game (at the new rating); else the same level and colour
      if (rated) { end(); playRated('show'); return; }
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
    // the bar — only while the model really downloads (the first time): from the cache it starts in a moment, with
    // no «собирается… (в первый раз — около 40 МБ)» that would look like a new download every time
    const show = p => { if (!box || g !== mine) return; box.hidden = false; box.querySelector('i').style.width = Math.round(p * 100) + '%'; box.querySelector('small').textContent = T.t('gameLoading', Math.round(p * 100)); };
    try { await Engines.load(show); await Engines.newGame(); }
    catch (e) {
      console.warn('game engines:', e);
      if (g !== mine) return;
      box.hidden = false; box.querySelector('i').style.width = '0'; box.querySelector('small').textContent = T.t('gameLoadFail');
      say(T.t('gameLoadFail'));
      return;
    }
    if (g !== mine) return;
    box.hidden = true;
    Progress.markBusy(Progress.current().id, true);
    g.ctrl = new GameController(g.board, { color: rec.c, elo: rec.e, me: rec.me, moves, judge: false, onEvent });   // a live game: not judged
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
        now.querySelector('.gher').hidden = true;
      } else {
        now.querySelector('.gher').hidden = false;
        now.querySelector('.gher .gsan').textContent = fig(d.san);
        if (!g.ctrl.over) say(/[+#]$/.test(d.san) ? T.t('gameCheck') : T.t('gameYourTurn'));
      }
    } else if (type === 'over') finish(d);
    else if (type === 'error') { console.warn('game:', d.engine, d.error); if (d.engine === 'maia') say(T.t('gameLoadFail')); }
  }

  function finish(d) {
    const ch = Progress.endGame(Progress.current(), g.id, d.result, d.reason);
    if (ch) {
      const r = $('.grate'), dd = ch.after - ch.before;
      r.hidden = false;
      r.textContent = T.t('gameRatingChange', ch.before, ch.after, (dd > 0 ? '+' : dd < 0 ? '−' : '±') + Math.abs(dd));
    }
    const rb = $('[data-resign]'); if (rb) rb.hidden = true;
    $('.gload').hidden = true;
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
  App.screen('gameview', viewScreen, endView);
  App.game = { now: () => g, pgn: pgnOf, fileName: fileOf, allPgn, allFileName: allFileOf, myLevel, levelsOf, LEVELS_KEY, MISTAKES_KEY, mistakesOf, sfFor, SF_KEY };
})();
