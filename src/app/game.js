/* app/game.js — «Игры с Майей» (loaded only when opened: App.openGame). Two screens:
   - 'games': a new game (Maia's level — by default the child's own, the rapid its puzzle rating means; the
     colour), the games being played (continue, delete) and the finished ones (view, delete; the level by the game,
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
  const fullMoves = g => Math.ceil(Progress.gameMoves(g).length / 2);
  const RES_ICON = { win: '🏆', loss: '🙀', draw: '🤝' };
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
      <div class="card glvall" hidden></div>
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
  // for now the level of White and Black by the moves (countLevel; kept on this device only). PGN — from here too.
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
      <div class="arena">
        <div id="board"></div>
        <div class="side">
          <div class="card gvcard">
            <div class="gvnav">${[[1, '◀'], [2, '▶']].map(([i, x]) => `<button class="btn ghost small" data-nav="${i}" aria-label="${esc(nav[i])}">${x}</button>`).join('')}</div>
            <div class="gvmoves" role="list"></div>
          </div>
          <div class="card gvinfo"><small class="gvi-vs" hidden></small><p class="gvdesc"></p><button class="linkbtn" data-info></button></div>
          <div class="card gvan">
            <div class="gvan-h"><b></b><button class="btn small" data-analyse></button></div>
            <div class="gvres"></div>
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
    view = { board, k: states.length - 1, states, moves };
    const show = k => {
      view.k = k = Math.max(0, Math.min(states.length - 1, k));
      board.setPosition(states[k], rec.c);
      if (k) board.setLastMove(moves[k - 1]);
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

    // the analysis: for now — the level of White and Black (a result kept → shown at once)
    const res = el.querySelector('.gvres'), btn = el.querySelector('[data-analyse]');
    const result = () => {
      const r = levelsOf(Progress.current())[rec.id]; if (!r) return false;
      res.innerHTML = ['w', 'b'].map(c => {
        const d = r[c], who = c === rec.c ? Progress.current().name : `Maia ${rec.e}`;
        return `<div class="gvlv"><span>${c === 'w' ? '♔' : '♚'} <b>${esc(who)}</b></span><b>${d.n ? `≈ ${d.best}` : '—'}</b>${d.n ? `<small>${esc(T.t('gvRange', d.lo, d.hi, d.n))}</small>` : ''}</div>`;
      }).join('');
      btn.hidden = true;
      return true;
    };
    if (sans.length <= 6) { btn.hidden = true; res.innerHTML = `<p class="muted">${esc(T.t('gLvFew'))}</p>`; }
    else if (!result()) btn.onclick = async () => {
      if (counting) return;
      counting = rec.id; btn.disabled = true;
      res.innerHTML = '<span class="glv-now"></span><span class="gbar glv-bar"><i></i></span>';
      const say = (t, f) => { if (!res.isConnected) return; res.querySelector('.glv-now').textContent = t; if (f != null) res.querySelector('.glv-bar i').style.width = Math.round(100 * f) + '%'; };
      say(T.t('gLvCounting', 0), 0);
      try { await countLevel(Progress.current(), rec, say); }
      catch (e) { console.warn('level:', e); say(T.t('gLvFail')); btn.disabled = false; return; }
      finally { counting = null; }
      if (res.isConnected) result();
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
  function fill(el, pl) {
    const fmt = new Intl.DateTimeFormat(T.locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
    const games = pl.games || [];
    drawAll(el, pl);
    for (const [key, list] of [['now', games.filter(g => !g.res)], ['done', games.filter(g => g.res)]]) {
      const box = el.querySelector(`[data-list="${key}"]`);
      box.innerHTML = '';
      if (!list.length) { box.append(h(`<p class="muted gempty">${esc(T.t(key === 'now' ? 'gamesNoneNow' : 'gamesNoneDone'))}</p>`)); continue; }
      for (const g of list) {
        const side = T.t(g.c === 'w' ? 'gamesAsW' : 'gamesAsB'), n = T.t('gamesMoves', fullMoves(g));
        const row = h(`<div class="grow"><span class="gic" aria-hidden="true"></span><span class="gbody"><b></b><small></small></span></div>`);
        // a game given a name: the name on top, what it would say there — the first thing under it; its description under that
        const head = g.res ? resText(g) : T.t('gamesVs', g.e);
        const rest = g.res ? `${T.t('gamesVs', g.e)} · ${side} · ${n} · ${fmt.format(new Date(g.t))}` : `${side} · ${n} · ${fmt.format(new Date(g.t))}`;
        row.querySelector('b').textContent = g.nm || head;
        row.querySelector('small').textContent = g.nm ? `${head} · ${rest}` : rest;
        if (g.ds) { const d = h('<span class="gdesc"></span>'); d.textContent = g.ds; row.querySelector('.gbody').append(d); }
        if (!g.res) {
          row.querySelector('.gic').textContent = g.c === 'w' ? '♔' : '♚';
          const b = h(`<button class="btn small" data-cont></button>`); b.textContent = T.t('gamesContinue');
          b.onclick = () => { UI.sound.unlock(); App.go('game', g.id); };
          row.append(b, infoBtn(el, g), delBtn(el, g));
        } else {
          row.classList.add('done');
          row.querySelector('.gic').textContent = RES_ICON[g.res];
          const lvl = levelText(pl, g); if (lvl) row.querySelector('.gbody').append(lvl);
          const look = h(`<button class="btn small" data-view>👁 ${esc(T.t('gvView'))}</button>`);
          look.onclick = () => { UI.sound.unlock(); App.go('gameview', g.id); };
          row.append(look, pgnBtn(g), infoBtn(el, g), delBtn(el, g));
        }
        box.append(row);
      }
    }
  }

  /** ⬇ — the game's PGN, straight from the list (the same file as «Скачать PGN» of the view). */
  function pgnBtn(g) {
    const b = h(`<button class="icon-btn small" data-pgn>⬇</button>`);
    b.setAttribute('aria-label', T.t('gamesPgn')); b.title = T.t('gamesPgn');
    b.onclick = () => download(Progress.current(), g);
    return b;
  }
  /** ✏️ — a game's name and description (then the list again). */
  function infoBtn(el, g) {
    const b = h(`<button class="icon-btn small" data-info>✏️</button>`);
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
      Progress.deleteGame(pl, g.id); levelsSave(pl, g.id, null);   // its level goes too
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
  function download(pl, g) {
    const name = fileOf(pl, g);
    const url = URL.createObjectURL(new Blob([pgnOf(pl, g)], { type: 'application/x-chess-pgn' }));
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
            <div class="gend" hidden><h2></h2><p></p>
              <div class="row2"><button class="btn ghost" data-list></button><button class="btn" data-again></button></div></div>
            <small class="gcredits"></small>
          </div>
        </div>
      </div>
    </section>`);
    el.querySelector('.ptxt b').textContent = T.t('gamesVs', rec.e);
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
    Progress.endGame(Progress.current(), g.id, d.result, d.reason);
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
  App.game = { now: () => g, pgn: pgnOf, fileName: fileOf, myLevel, levelsOf, LEVELS_KEY };
})();
