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
  // the marks' colours — the board skin's (styles.css --mark-…, --mk-…): one set for the board, the lists, the graph
  const GOOD_COL = 'var(--mark-good)', TRICK_COL = 'var(--mark-trick)';   // a good move, a tricky one (!?)
  /** The tricky and the good moves as shown: one mark a move — a mistake first, then !?, then ! / !! (so the counts
      say what the moves show). */
  function shown(got) {
    const x = new Set((got.x || []).map(e => e.ply)), tr = (got.tr || []).filter(t => !x.has(t.ply)), t = new Set(tr.map(e => e.ply));
    return { tr, ok: (got.ok || []).filter(g => !x.has(g.ply) && !t.has(g.ply)) };
  }
  const moveNo = ply => `${Math.floor(ply / 2) + 1}${ply % 2 ? '…' : '.'}`;
  const pcText = q => (q > 0 && q < 0.0005 ? '<' + (0.1).toLocaleString(T.locale()) + '%'   // not «0%» for a move some do find
    : `${(100 * q).toLocaleString(T.locale(), { maximumFractionDigits: q < 0.1 ? 1 : 0 })}%`);
  const fullMoves = g => Math.ceil(Progress.gameMoves(g).length / 2);
  const RES_ICON = { win: '🏆', loss: '🙀', draw: '🤝' };
  // how it ended, as a small mark on the result's icon (the words — only in its hint: the list has no words for it)
  const WHY_MARK = { mate: '#', stalemate: '=', repetition: '↻', fifty: '50', material: '½', resign: '🏳', time: '⏱', agreed: '½' };
  const resText = g => (g.imp ? T.t('impResult')[g.R] || g.R : `${T.t('gameResult')[g.res]} · ${T.t('gameEnd')[g.why]}`);
  /** Who played whom, White first: «Тёма — Майя 900» — a game's name until it is given its own; an imported one — the
      names of its PGN. */
  const vsTitle = (pl, g) => (g.imp ? `${g.W} — ${g.B}` : (g.c === 'b' ? [oppName(g), pl.name] : [pl.name, oppName(g)]).join(' — '));
  /** A game of «Мои игры» played elsewhere (Progress.isOuterGame: «В мои игры»), not with Maia. */
  const outer = g => Progress.isOuterGame(g);
  /** The child's opponent in a game of theirs: «Майя 900», or the name of the one played elsewhere. */
  const oppName = g => (outer(g) ? g.op || T.t('outerOpp') : T.t('gamesVs', g.e));
  /** «с Майей 900» — or, played elsewhere, «с Opp1 (1480)». */
  const vsLabel = g => (outer(g) ? T.t('outerVs', g.op || T.t('outerOpp'), g.oe || '') : T.t('gamesVs', g.e));
  /** The sides a game's analysis looks at: the child's; an imported game whose side is not known — both. */
  const sidesOf = g => (g.c ? [g.c] : ['w', 'b']);
  const nameOf = (pl, g, c) => (g.imp ? (c === 'w' ? g.W : g.B) : c === g.c ? pl.name : oppName(g));

  /* ================= games from a PGN file («Открыть PGN»): on this device only ================= */
  // { playerId: [game] } — not in the progress (not synced: the account keeps the games with Maia, the app knows only
  // those): { id 'i…', imp: 1, t0 (its Date, else when opened), t, c ('w' | 'b' — the child's side; none — both looked
  // at), m (the moves, UCI), R ('1-0' | '0-1' | '1/2-1/2' | '*'), W, B (the names), WE, BE (Elo, if written), nm, ds,
  // pgn (the text as it came, for ⬇), src? ('lichess:<id>' — from Lichess: «уже открыта» there), mine? (1 — moved to
  // «Мои игры» («В мои игры»): the child's side c; listed there, not in «Анализ партии»; its mistakes go to «Ошибки») }
  const IMPORTS_KEY = 'chesswisecat.imports.v1', IMPORTS_MAX = 300;
  const importsAll = () => { try { return JSON.parse(localStorage.getItem(IMPORTS_KEY) || '{}') || {}; } catch (e) { return {}; } };
  const importsOf = pl => (pl && importsAll()[pl.id]) || [];
  function importsSave(pl, list) {
    const all = importsAll(); all[pl.id] = list.slice(0, IMPORTS_MAX);
    if (!all[pl.id].length) delete all[pl.id];
    try { localStorage.setItem(IMPORTS_KEY, JSON.stringify(all)); } catch (e) { UI.toast(T.t('impFull')); }
  }
  /** The games of a page: «Анализ партии» (imp) — the ones opened; «Мои игры» — the child's games (with Maia, and the
      ones played elsewhere, moved there: «В мои игры»). */
  const listOf = (pl, imp) => (imp ? importsOf(pl).filter(g => !g.mine) : pl.games || []);
  /** A game by its id: one played with Maia, or one opened from a PGN. */
  const recOf = (pl, id) => Progress.gameOf(pl, id) || importsOf(pl).find(g => g.id === id) || null;
  /** A file's text → its games: [{ tags, ucis, pgn }]; a game whose moves can't be read — dropped (bad — how many). */
  function readPgn(text) {
    const t = text.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
    const starts = []; const re = /^\[Event\s/gm; let mm;
    while ((mm = re.exec(t))) starts.push(mm.index);
    const parts = starts.length ? starts.map((x, i) => t.slice(x, starts[i + 1] ?? t.length)) : [t];
    const games = []; let bad = 0;
    for (const pgn of parts.filter(x => x.trim())) {
      const tags = {}; let body = pgn.replace(/^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]\s*$/gm, (_, k, v) => { tags[k] = v.replace(/\\(.)/g, '$1'); return ''; });
      if (tags.FEN && tags.SetUp === '1') { bad++; continue; }   // from a position of its own: not for now
      // the comments, the variations, the NAGs, the move numbers, the result — out; the moves (SAN) left
      body = body.replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
      for (let k = 0; k < 20 && /\([^()]*\)/.test(body); k++) body = body.replace(/\([^()]*\)/g, ' ');
      const toks = body.replace(/\$\d+/g, ' ').split(/\s+/).map(x => x.replace(/^\d+\.(\.\.)?/, '').replace(/[!?]+$/, '')).filter(x => x && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(x) && !/^\d+\.+$/.test(x));
      let st = ChessCore.parseFEN(GameController.START); const ucis = []; let ok = true;
      for (const san of toks) {
        const want = san.replace(/[+#]/g, '').replace(/^0-0-0$/, 'O-O-O').replace(/^0-0$/, 'O-O');
        const m = ChessCore.legal(st).find(x => GameController.san(st, x).replace(/[+#]/g, '') === want);
        if (!m) { ok = false; break; }
        ucis.push(ChessCore.uci(m)); st = ChessCore.make(st, m);
      }
      if (!ok || !ucis.length) { bad++; continue; }
      games.push({ tags, ucis, pgn: pgn.trim() });
    }
    return { games, bad };
  }
  /** A game read (readPgn) → a record of the store: c — the child's side (null — both); more — fields to add. */
  function impRec(g, c, now, i, more) {
    const W = (g.tags.White || '?').trim() || '?', B = (g.tags.Black || '?').trim() || '?';
    const d = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(g.tags.Date || ''), t0 = d ? new Date(+d[1], +d[2] - 1, +d[3], 12).getTime() : now;
    const ev = (g.tags.Event || '').trim();
    return Object.assign({ id: 'i' + (now + i).toString(36) + Math.random().toString(36).slice(2, 5), imp: 1, t0, t: now - i, c, m: g.ucis.join(' '),
      R: ['1-0', '0-1', '1/2-1/2'].includes(g.tags.Result) ? g.tags.Result : '*', W, B, WE: g.tags.WhiteElo || '', BE: g.tags.BlackElo || '',
      nm: ev && ev !== '?' ? ev.slice(0, Progress.GAME_NAME_MAX) : '', ds: '', pgn: g.pgn.slice(0, 20000) }, more || {});
  }
  /** Into «Анализ партии»: the records, newest first; the list redrawn. */
  function addImports(el, recs) {
    const pl = Progress.current();
    importsSave(pl, recs.concat(importsOf(pl)));
    UI.toast(T.t('impAdded', recs.length));
    if (el && el.isConnected) fill(el, Progress.current());
  }
  /** The games read (a file, the text pasted): whose moves to look at — asked (both sides, or a player of the games by
      name: in each game that player's side, the games without them — both); then into the list. */
  function askAndAdd(el, games, bad, found) {
    if (!games.length) { UI.toast(T.t('impNone')); return; }
    // the names met, the most frequent first
    const count = {};
    for (const g of games) for (const k of ['White', 'Black']) { const n = (g.tags[k] || '').trim(); if (n && n !== '?') count[n] = (count[n] || 0) + 1; }
    const names = Object.keys(count).sort((a, b) => count[b] - count[a]).slice(0, 6);
    const form = h(`<div class="impask"><h2></h2><p class="muted"></p><div class="impopts"></div></div>`);
    form.querySelector('h2').textContent = T.t(found || 'impFound', games.length) + (bad ? ` ${T.t('impBad', bad)}` : '');
    form.querySelector('p').textContent = T.t('impWhose');
    const close = UI.modal(form);
    const add = who => {
      close();
      const now = Date.now();
      addImports(el, games.map((g, i) => impRec(g, who == null ? null : (g.tags.White || '').trim() === who ? 'w' : (g.tags.Black || '').trim() === who ? 'b' : null, now, i)));
    };
    const opts = form.querySelector('.impopts');
    const btn = (text, who) => { const b = h('<button class="btn ghost"></button>'); b.textContent = text; b.onclick = () => add(who); opts.append(b); };
    btn(`♔♚ ${T.t('impBoth')}`, null);
    for (const n of names) btn(`👤 ${n}`, n);
  }
  /** «Открыть файл PGN»: the files picked → their games → askAndAdd. */
  function openPgn(el) {
    const inp = h('<input type="file" accept=".pgn,text/plain,application/x-chess-pgn" multiple hidden>');
    document.body.append(inp);
    inp.onchange = async () => {
      const files = [...inp.files]; inp.remove();
      if (!files.length) return;
      let games = [], bad = 0;
      for (const f of files) { const r = readPgn(await f.text()); games = games.concat(r.games); bad += r.bad; }
      askAndAdd(el, games, bad);
    };
    inp.click();
  }
  /** «Вставить PGN»: the text of one game or more → askAndAdd. */
  function pastePgn(el) {
    const form = h(`<form class="impask imppaste"><h2></h2><textarea name="t" rows="9" spellcheck="false" autocapitalize="off" autocorrect="off"></textarea>
      <div class="row2"><button class="btn" type="submit"></button></div></form>`);
    form.querySelector('h2').textContent = T.t('impPasteH');
    form.t.placeholder = T.t('impPastePh');
    form.querySelector('[type=submit]').textContent = T.t('impPasteGo');
    const close = UI.modal(form);
    setTimeout(() => form.t.focus(), 60);
    form.onsubmit = e => {
      e.preventDefault();
      const text = form.t.value.trim(); if (!text) return;
      const r = readPgn(text);
      if (!r.games.length) { UI.toast(T.t('impNoneText')); return; }
      close(); askAndAdd(el, r.games, r.bad, 'impFoundText');
    };
  }

  /* ---- «Партии с Lichess» / «Партии с Chess.com»: a player's games by the login (public — no sign-in), a page at a time,
     picked by hand. A site: how to know the player (the count by speed) and how to read the next page of their games —
     each game told the same way: { id, src, t, me, opp, oppR, speed, clock, res, n, opening, pgn, W, B, WE, BE, R }. ---- */
  const PICK_PAGE = 20;
  const lastLogin = (pl, key) => { try { return (JSON.parse(localStorage.getItem(key) || '{}') || {})[pl.id] || ''; } catch (e) { return ''; } };
  function keepLogin(pl, key, u) { try { const a = JSON.parse(localStorage.getItem(key) || '{}') || {}; a[pl.id] = u; localStorage.setItem(key, JSON.stringify(a)); } catch (e) { /* not kept */ } }
  const LI = 'https://lichess.org', CC = 'https://api.chess.com/pub';
  const liName = p => (p && p.user && p.user.name) || (p && p.aiLevel ? `Stockfish ${p.aiLevel}` : '?');
  const SITES = {
    // Lichess: /api/user (the count by speed), /api/games/user — newest first, a page before `until`, one speed or all
    li: { name: 'Lichess', tx: 'li', key: 'chesswisecat.lichess.v1', perfs: ['bullet', 'blitz', 'rapid', 'classical', 'correspondence'],
      async user(u) {
        const r = await fetch(`${LI}/api/user/${encodeURIComponent(u)}`, { headers: { Accept: 'application/json' } });
        if (r.status === 404) return null;
        if (!r.ok) throw new Error('lichess ' + r.status);
        const j = await r.json();
        if (!j || !j.id || j.disabled) return null;
        const perfs = j.perfs || {};
        return { id: j.id, name: j.username, total: (j.count && j.count.all) || 0, n: k => (perfs[k] && perfs[k].games) || 0 };
      },
      async page(user, st) {
        const q = new URLSearchParams({ max: PICK_PAGE, moves: 'true', pgnInJson: 'true', opening: 'true', perfType: st.perf || ['ultraBullet'].concat(this.perfs).join(',') });
        if (st.cur) q.set('until', String(st.cur));
        const r = await fetch(`${LI}/api/games/user/${encodeURIComponent(user.name)}?${q}`, { headers: { Accept: 'application/x-ndjson' } });
        if (!r.ok) throw new Error('lichess ' + r.status);
        const gs = (await r.text()).split('\n').filter(x => x.trim()).map(x => { try { return JSON.parse(x); } catch (e) { return null; } }).filter(Boolean);
        st.end = gs.length < PICK_PAGE;
        if (gs.length) st.cur = gs[gs.length - 1].createdAt - 1;
        // a game of the standard start, with moves (an aborted one, Chess960 and the like — not here)
        return gs.filter(x => x.variant === 'standard' && x.moves && x.pgn && !['aborted', 'noStart', 'created'].includes(x.status)).map(g => {
          const me = (g.players.white.user && g.players.white.user.id) === user.id ? 'w' : 'b', opp = g.players[me === 'w' ? 'black' : 'white'];
          return { id: g.id, src: 'lichess:' + g.id, t: g.createdAt, me, opp: liName(opp), oppR: opp.rating || '', speed: g.speed,
            clock: g.clock ? `${Math.round(g.clock.initial / 60 * 10) / 10}+${g.clock.increment}` : '',
            res: !g.winner ? 'draw' : (g.winner === 'white') === (me === 'w') ? 'win' : 'loss',
            n: Math.ceil(String(g.moves || '').split(' ').filter(Boolean).length / 2), opening: g.opening && g.opening.name, pgn: g.pgn,
            W: liName(g.players.white), B: liName(g.players.black), WE: String(g.players.white.rating || ''), BE: String(g.players.black.rating || ''),
            R: g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '1/2-1/2' };
        });
      } },
    // Chess.com (Published-Data API): the profile, the stats (the count by speed: the records), the monthly archives —
    // read newest first, a month at a time, as far as a page needs (one request at a time: their rule)
    cc: { name: 'Chess.com', tx: 'cc', key: 'chesswisecat.chesscom.v1', perfs: ['bullet', 'blitz', 'rapid', 'daily'],
      async user(u) {
        const get = async path => { const r = await fetch(`${CC}/player/${encodeURIComponent(u.toLowerCase())}${path}`); if (r.status === 404 || r.status === 410) return null; if (!r.ok) throw new Error('chess.com ' + r.status); return r.json(); };
        const prof = await get('');
        if (!prof || !prof.username || prof.status === 'closed' || /^closed/.test(prof.status || '')) return null;
        const stats = (await get('/stats')) || {}, arch = (await get('/games/archives')) || {};
        const n = k => { const rc = stats['chess_' + k] && stats['chess_' + k].record; return rc ? (rc.win || 0) + (rc.loss || 0) + (rc.draw || 0) : 0; };
        const name = (/\/member\/([^/?#]+)/.exec(prof.url || '') || [])[1] || prof.username;
        return { id: prof.username.toLowerCase(), name: decodeURIComponent(name), total: this.perfs.reduce((a, k) => a + n(k), 0), n, months: (arch.archives || []).slice().reverse() };
      },
      async page(user, st) {
        const c = st.cur || (st.cur = { mi: 0, buf: [] });
        const DRAW = ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'];
        while (c.buf.length < PICK_PAGE && c.mi < user.months.length) {
          const r = await fetch(user.months[c.mi++]);
          if (!r.ok) throw new Error('chess.com ' + r.status);
          const gs = ((await r.json()).games || []).filter(g => g.rules === 'chess' && g.pgn && !/\[SetUp "1"\]/.test(g.pgn) && (!st.perf || g.time_class === st.perf));
          c.buf.push(...gs.sort((x, y) => (y.end_time || 0) - (x.end_time || 0)));
        }
        const out = c.buf.splice(0, PICK_PAGE);
        st.end = !c.buf.length && c.mi >= user.months.length;
        return out.map(g => {
          const me = String(g.white.username).toLowerCase() === user.id ? 'w' : 'b', mine = g[me === 'w' ? 'white' : 'black'], opp = g[me === 'w' ? 'black' : 'white'];
          const [, kind, num] = /\/game\/(live|daily)\/(\d+)/.exec(g.url || '') || [];
          const tc = /^(\d+)(?:\+(\d+))?$/.exec(g.time_control || ''), eco = (/\[ECOUrl "[^"]*\/openings\/([^"]+)"\]/.exec(g.pgn) || [])[1];
          const nums = String(g.pgn).replace(/^\[[^\n]*\]\s*$/gm, '').replace(/\{[^}]*\}/g, ' ').match(/(?:^|\s)(\d+)\.(?!\.)/g) || [];   // the move numbers, not the clocks
          return { id: `${kind}:${num}`, src: kind ? `chesscom:${kind}:${num}` : '', t: (g.end_time || g.start_time || 0) * 1000, me, opp: opp.username, oppR: opp.rating || '',
            speed: g.time_class, clock: tc ? `${Math.round(+tc[1] / 60 * 10) / 10}+${tc[2] || 0}` : '',
            res: mine.result === 'win' ? 'win' : DRAW.includes(mine.result) ? 'draw' : 'loss',
            n: nums.length ? Math.max(...nums.map(x => parseInt(x.trim(), 10))) : 0, opening: eco ? decodeURIComponent(eco).replace(/-/g, ' ').replace(/\s*\d*\.\.\..*$/, '').trim() : '',
            pgn: g.pgn, W: g.white.username, B: g.black.username, WE: String(g.white.rating || ''), BE: String(g.black.rating || ''),
            R: g.white.result === 'win' ? '1-0' : g.black.result === 'win' ? '0-1' : '1/2-1/2' };
        }).filter(g => g.src);
      } },
  };
  /** The games of a login on a site: the count by speed, a page at a time (newest first), each with what it was (whom,
      when, which speed, how it went for them, how long); the ones opened before — marked, not picked again; «Открыть
      выбранные». */
  async function sitePick(el, site, login) {
    const pl = Progress.current(), S = SITES[site], tx = k => `${S.tx}${k}`;
    const form = h(`<div class="impask lipick"><h2></h2><p class="muted lisum"></p><div class="seg liperf" role="radiogroup"></div>
      <div class="lilist" role="list"></div>
      <div class="lifoot"><button class="btn ghost small" data-more hidden></button><button class="btn" data-open disabled></button></div></div>`);
    form.querySelector('h2').textContent = T.t(tx('Title'), login);
    const sum = form.querySelector('.lisum'), list = form.querySelector('.lilist'), more = form.querySelector('[data-more]'), open = form.querySelector('[data-open]');
    sum.textContent = T.t(tx('Loading'));
    const close = UI.modal(form);
    let user;
    try { user = await S.user(login); } catch (e) { console.warn(S.name + ':', e); sum.textContent = T.t(tx('Fail')); return; }
    if (!user) { sum.textContent = T.t(tx('NoUser'), login); return; }
    keepLogin(pl, S.key, user.name);
    form.querySelector('h2').textContent = T.t(tx('Title'), user.name);
    const had = new Set(importsOf(pl).map(g => g.src).concat((pl.games || []).map(g => g.src)).filter(Boolean));
    const st = { perf: '', cur: null, shown: [], picked: new Map(), end: false, busy: false };
    const seg = form.querySelector('.liperf');
    for (const k of [''].concat(S.perfs)) {
      const n = k ? user.n(k) : user.total;
      if (k && !n) continue;
      const b = h(`<button type="button" class="segb" role="radio"></button>`);
      b.dataset.perf = k; b.textContent = `${k ? T.t('liPerf')[k] : T.t('liAll')} · ${n}`;
      b.onclick = () => { if (st.busy || st.perf === k) return; st.perf = k; st.cur = null; st.shown = []; st.end = false; list.innerHTML = ''; mark(); page(); };
      seg.append(b);
    }
    const mark = () => seg.querySelectorAll('.segb').forEach(b => { const on = b.dataset.perf === st.perf; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    const df = new Intl.DateTimeFormat(T.locale(), { day: 'numeric', month: 'short', year: 'numeric' });
    const foot = () => {
      sum.textContent = T.t('liTotal', user.total, st.shown.length);
      more.hidden = st.end; more.textContent = T.t('liMore', PICK_PAGE);
      open.disabled = !st.picked.size; open.textContent = T.t('liOpen', st.picked.size);
    };
    const row = g => {
      const it = h(`<label class="liitem" role="listitem"><input type="checkbox"><span class="lires" aria-hidden="true"></span><span class="limain"><b></b><small></small></span></label>`);
      it.querySelector('.lires').textContent = `${g.me === 'w' ? '♔' : '♚'}${RES_ICON[g.res]}`;
      it.querySelector('b').textContent = T.t('liVs', g.opp, g.oppR);
      it.querySelector('small').textContent = [df.format(new Date(g.t)), `${T.t('liPerf')[g.speed] || g.speed}${g.clock && g.speed !== 'daily' && g.speed !== 'correspondence' ? ' ' + g.clock : ''}`,
        T.t('liRes')[g.res], g.n ? T.t('gamesMoves', g.n) : '', g.opening].filter(Boolean).join(' · ');
      const box = it.querySelector('input');
      if (had.has(g.src)) {   // opened before: ticked, not again; said first in the line under the name (not a column of its own — the name keeps its room)
        it.classList.add('had'); box.disabled = true; box.checked = true;
        const hd = h('<span class="lihad"></span>'); hd.textContent = T.t('liHad');
        it.querySelector('small').prepend(hd, ' · ');
      }
      box.onchange = () => { if (box.checked) st.picked.set(g.src, g); else st.picked.delete(g.src); foot(); };
      return it;
    };
    async function page() {
      st.busy = true; more.disabled = true; sum.textContent = T.t(tx('Loading'));
      const perf = st.perf;
      try {
        const gs = await S.page(user, st);
        if (!form.isConnected || perf !== st.perf) return;
        for (const g of gs) { st.shown.push(g); list.append(row(g)); }
        if (!st.shown.length && st.end) list.append(Object.assign(h('<p class="muted"></p>'), { textContent: T.t('liNone') }));
        foot();
      } catch (e) { console.warn(S.name + ':', e); sum.textContent = T.t(tx('Fail')); }
      finally { st.busy = false; more.disabled = false; }
    }
    more.onclick = () => { if (!st.busy) page(); };
    open.onclick = () => {
      const now = Date.now(), recs = [];
      [...st.picked.values()].sort((a, b) => b.t - a.t).forEach((g, i) => {
        const r = readPgn(g.pgn).games[0]; if (!r) return;
        recs.push(impRec(r, g.me, now, i, { t0: g.t, src: g.src, nm: '', W: g.W, B: g.B, WE: g.WE, BE: g.BE, R: g.R }));
      });
      close();
      if (recs.length) addImports(el, recs);
    };
    mark(); page();
  }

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
  let wantOpen = false;   // App.game.openPgn: the games' page opens with the file picker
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
      <div class="gmkbox"></div>
      <h2 class="gh gh-now" hidden></h2><div class="card glist" data-list="now" hidden></div>
      <div class="gh-row"><h2 class="gh gh-done"></h2><span class="gh-btns"><button class="btn ghost small" data-an-all hidden></button><button class="btn ghost small" data-pgn-all hidden></button></span></div>
      <div class="card gallprog" hidden><span class="gall-now"></span><span class="gbar gall-bar"><i></i></span></div>
      <div class="card glist" data-list="done"></div>
      <small class="gcredits"></small>
    </section>`);
    el.querySelector('h1').textContent = T.t('gamesTitle');
    el.querySelector('.gnew-h').textContent = T.t('gamesNew');
    el.querySelector('.gnew-h').after(LevelCard.game(pl.gameRating));   // the game rating as the puzzle one: the level, the badge
    el.querySelector('.glv-l').textContent = T.t('gamesLevel');
    el.querySelector('.gmkbox').append(levelLine(() => fill(el, Progress.current())));   // «Ошибки ищем на уровне …»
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
    el.querySelector('[data-an-all]').onclick = () => (live() ? stopRun() : analyseAll(el));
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

  /** «Анализ партии»: games from elsewhere — the same viewer and analysis as «Мои игры», but a page of their own: kept on
      this device only, both sides looked at (or the side asked), nothing from them goes to «Ошибки» or the lessons —
      until the child's own one goes «В мои игры» (the viewer). Three ways in: a PGN file, a PGN pasted, a Lichess login. */
  function analysisScreen() {
    const pl = Progress.current();
    const el = h(`<section class="page games imports" data-mode="imp"><h1></h1>
      <div class="card gnew impadd">
        <p class="gabout"></p>
        <div class="impways"><button class="btn big" data-open-pgn></button><button class="btn ghost" data-paste-pgn></button></div>
        <div class="imlis">
        <form class="imli" data-site="li"><span class="imli-l"></span><input name="u" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="40" enterkeyhint="search"><button class="btn ghost small" type="submit"></button></form>
        <form class="imli" data-site="cc"><span class="imli-l"></span><input name="u" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="40" enterkeyhint="search"><button class="btn ghost small" type="submit"></button></form>
        </div>
      </div>
      <div class="gh-row"><h2 class="gh gh-done"></h2><span class="gh-btns"><button class="btn ghost small" data-an-all hidden></button></span></div>
      <div class="card gallprog" hidden><span class="gall-now"></span><span class="gbar gall-bar"><i></i></span></div>
      <div class="card glist" data-list="done"></div>
      <small class="gcredits"></small>
    </section>`);
    el.querySelector('h1').textContent = T.t('levelTile');
    el.querySelector('.gabout').textContent = T.t('impAbout');
    el.querySelector('.gh-done').textContent = T.t('impList');
    el.querySelector('[data-open-pgn]').textContent = `📂 ${T.t('impOpen')}`;
    el.querySelector('[data-open-pgn]').onclick = () => openPgn(el);
    el.querySelector('[data-paste-pgn]').textContent = `📋 ${T.t('impPaste')}`;
    el.querySelector('[data-paste-pgn]').onclick = () => pastePgn(el);
    // a login on Lichess, on Chess.com: that player's games (sitePick); the last one asked, else the first nickname
    for (const f of el.querySelectorAll('.imli')) {
      const site = f.dataset.site, S = SITES[site];
      f.querySelector('.imli-l').textContent = `${site === 'li' ? '♞' : '♟'} ${T.t(S.tx + 'Label')}`;
      f.u.placeholder = T.t(S.tx + 'Ph');
      f.u.value = lastLogin(pl, S.key) || (pl.nicks && pl.nicks[0]) || '';
      f.querySelector('[type=submit]').textContent = T.t('liShow');
      f.onsubmit = e => { e.preventDefault(); const u = f.u.value.trim(); if (/^[\w-]{2,30}$/.test(u)) sitePick(el, site, u); else UI.toast(T.t(S.tx + 'Bad')); };
    }
    if (wantOpen) { wantOpen = false; setTimeout(() => openPgn(el), 0); }
    el.querySelector('[data-an-all]').onclick = () => (live() ? stopRun() : analyseAll(el));
    el.querySelector('.gcredits').innerHTML = credits();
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
  const MK_LEVEL = 800;   // the level of a side nobody set (an imported game not counted); the child's — Progress.mkLevel
  // the analysis's version: one kept from an earlier version (v: none — 1) counts as not analysed in the list — its
  // «Анализировать» comes back (and «Анализировать все» takes it), so new rules reach the games analysed before
  // (2 — «зевок фигуры», the good moves ! !!; 3 — idle mistakes)
  const MK_V = 10;   // 10 — development by pieces only, a tricky move no mistake, each mistake checked deeper (v156)   // 9 — measured against the best move's position where that is worse   // 8 — Stockfish's best move: among the moves looked at, always a good answer, never a mistake itself   // 7 — up: both sides at the level tried (as investigate)   // 6 — the thermometer (ev), «не ошибка на нашем уровне» tried at higher levels (up)   // earlier: 3 — idle mistakes; 4 — tricky (!?), good ones not where too good anyway; 5 — tricky: +60 own, +10 over the best
  const fresh = r => !!r && r.v === MK_V;
  /** A game's analysis up to date: of this version, and a game of the child's — at the level set now (Progress.mkLevel,
      v157: changed — the subjective part counted again; what Stockfish said, kept with the game, is not asked again). */
  const freshFor = (pl, g, r) => fresh(r) && (g.imp || !r.lv || r.lv === Progress.mkLevel(pl));
  // Two things about a mistake, two colours (v129):
  //  - how bad it is — SEV_COL by its class (level/mistakes.js classOf): the mark on the board and
  //    in the list (?! ? ??) — a blunder is dark red even if nobody of the level would have seen it;
  //  - what it teaches — MK_COL by its col: the frame (the bar in the list, the dot of the box, the chips): easy to
  //    avoid — red, could avoid — yellow, no theme — slate, expected at the level — grey (nothing to say), idle — green.
  const MK_COL = { r: 'var(--mk-r)', y: 'var(--mk-y)', n: 'var(--mk-n)', g: 'var(--mk-g)', i: 'var(--mk-i)' };
  const SEV_COL = [0, 1, 2, 3, 4, 5, 6].map(i => `var(--mark-sev${i})`);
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
  // The deeper check of each mistake (level/mistakes.js 2c, Engines.deep): a move of a position judged deeply once — the
  // answer kept with the game's analysis (dp: what Stockfish said is not asked again when the level changes, v157) and on
  // this device (SFD_KEY, the last SFD_MAX moves); the moves not judged yet — one search together.
  const SFD_KEY = 'chesswisecat.sfdeep.v2', SFD_MAX = 6000;
  try { localStorage.removeItem('chesswisecat.sfdeep.v1'); } catch (e) { /* none */ }   // v156's: by sets of moves
  let sfdStore = null, sfdTimer = 0;
  function sfdLoad() {
    if (sfdStore) return sfdStore;
    try { sfdStore = new Map(Object.entries(JSON.parse(localStorage.getItem(SFD_KEY)) || {})); } catch (e) { sfdStore = new Map(); }
    return sfdStore;
  }
  /** The deeper judgements of some moves of a position: Map uci → score; dp — the game's (key "position|uci"), filled. */
  async function deepFor(fen, ucis, dp) {
    const k = u => sfKey(fen) + '|' + u, st = sfdLoad(), out = new Map(), missing = [];
    for (const u of ucis) {
      const sc = dp.get(k(u)) || st.get(k(u));
      if (sc) { out.set(u, sc); dp.set(k(u), sc); } else missing.push(u);
    }
    if (missing.length) {
      const r = await Engines.deep(fen, missing);
      for (const [u, sc] of r) { out.set(u, sc); dp.set(k(u), sc); st.delete(k(u)); st.set(k(u), sc); }
      while (st.size > SFD_MAX) st.delete(st.keys().next().value);   // the oldest first
      clearTimeout(sfdTimer);
      sfdTimer = setTimeout(() => { try { localStorage.setItem(SFD_KEY, JSON.stringify(Object.fromEntries(sfdStore))); } catch (e) { /* full: kept for this visit */ } }, 800);
    }
    return out;
  }
  /** Find the mistakes and good moves in a game (Maia loaded if needed): of each side looked at (sidesOf — the child's;
      an imported game of nobody's — both), at its level (lvs { w, b }; a number — the child's side); kept on this
      device. onTick(text, 0…1). */
  async function countMistakes(pl, rec, lvs, onTick, stop = () => {}) {
    const M = await Engines.mistakes();
    await Engines.loadMaia(p => onTick(T.t('gLvLoading', Math.round(p * 100)), p));
    const plies = pliesOf(rec), maia = inputs => Engines.predictBatch(inputs), sides = sidesOf(rec);
    if (typeof lvs === 'number') lvs = { [sides[0]]: lvs };
    // what Stockfish said about this game before (v157, any version, any level): not asked again — each position's
    // judgement and best move (ev, bm), the moves judged deeply (dp); only the level's part is counted again
    let last = ChessCore.parseFEN(GameController.START);
    const fens = [ChessCore.toFEN(last)];
    for (const u of Progress.gameMoves(rec).slice(0, plies.length)) { last = ChessCore.make(last, ChessCore.findMove(last, u)); fens.push(ChessCore.toFEN(last)); }
    const before = mistakesOf(pl, rec.id), dp = new Map(Object.entries((before && before.dp) || {}));
    if (before && Array.isArray(before.ev) && Array.isArray(before.bm) && before.ev.length === fens.length) {
      fens.forEach((f, i) => { if (before.ev[i] && !sfMemo.has(sfKey(f))) sfMemo.set(sfKey(f), Promise.resolve({ score: before.ev[i], best: before.bm[i] || null })); });
    }
    const deep = (fen, ucis) => deepFor(fen, ucis, dp);
    const x = [], ok = [], tr = [];
    for (const [i, c] of sides.entries()) {
      const lv = lvs[c] || MK_LEVEL;
      const tk = (a, b) => g => { stop(); const f = (i + a + (b - a) * g) / sides.length; onTick(T.t('gvMkCounting', Math.round(100 * f)), f); };
      // the tricky moves first: no mistakes, those (level/mistakes.js 2b)
      const t = await M.findTricky({ core: ChessCore, sf: sfFor, maia, plies, colour: c, level: lv, onTick: tk(0, 0.3) });
      tr.push(...t);
      x.push(...await M.findMistakes({ core: ChessCore, sf: sfFor, maia, deep, top: f => Engines.top(f, 2).catch(() => null), plies, colour: c, level: lv, skip: t.map(e => e.ply), onTick: tk(0.3, 0.8) }));
      ok.push(...await M.findGood({ core: ChessCore, sf: sfFor, maia, plies, colour: c, level: lv, onTick: tk(0.8, 1) }));
    }
    const byPly = (a, b) => a.ply - b.ply;
    x.sort(byPly); ok.sort(byPly); tr.sort(byPly);
    const lv = rec.c ? lvs[rec.c] : null;
    // the thermometer: Stockfish on every position of the game (most already asked above) — and each one's best move,
    // kept (bm) with the moves judged deeply (dp): the objective part, for the next time (another level)
    const sfs = await Promise.all(fens.map(f => sfFor(f)));
    const ev = sfs.map(r => r.score), bm = sfs.map(r => r.best || null);
    stop();   // ⏹ while the last answers came: not kept
    mistakesSave(pl, rec.id, { v: MK_V, lv, lvs, t: Date.now(), x, ok, tr, ev, bm, dp: Object.fromEntries(dp) });
    if (App.mistakes && !rec.imp) App.mistakes.addGame(pl, rec, x, lv);   // and into «Ошибки» (app/mistakes.js) — the child's games
    return x;
  }

  let counting = null;   // the game whose level is being counted now (one at a time)
  /** Count a game's level: Maia (loaded if needed) on its moves; each side against the other's level as played
      (Maia's — the level chosen, the child's — its level then). onTick(text) — how far. */
  async function countLevel(pl, rec, onTick, stop = () => {}) {
    const L = await Engines.levelSearch();
    await Engines.loadMaia(p => onTick(T.t('gLvLoading', Math.round(p * 100)), p));
    const plies = pliesOf(rec), maiaC = rec.c === 'w' ? 'b' : 'w';
    const elo = x => Math.min(2600, Math.max(600, Math.round((+x || 1500) / 50) * 50));
    const oppo = rec.imp ? { w: elo(rec.BE), b: elo(rec.WE) }   // an imported game: the other side's Elo of the PGN (none — 1500)
      : outer(rec) ? { [rec.c]: elo(rec.e), [maiaC]: elo(rec.me) }   // played elsewhere: the Elo as written (on Maia's step)
      : { [rec.c]: rec.e, [maiaC]: rec.me || rec.e };   // the opponent of each side, as the game was played
    const n = Math.max(1, plies.filter(p => p.ply >= L.SKIP).length * 9);   // positions, about (5 coarse + some finer levels)
    let done = 0;
    const res = await L.levelOfGame(inputs => Engines.predictBatch(inputs), plies, oppo, k => {
      stop(); done += k; const f = Math.min(0.99, done / n); onTick(T.t('gLvCounting', Math.round(100 * f)), f);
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
    line.textContent = T.t('gLvGame', side('w'), side('b'), g.imp ? null : g.c);
    line.title = ['w', 'b'].filter(c => r[c].n).map(c => `${c === 'w' ? '♔' : '♚'} ${r[c].lo}–${r[c].hi}`).join(' · ');
    return line;
  }

  /* ================= a finished game: look through it, analyse it ================= */
  // The board and the moves: a move clicked, ◀ ▶ (and the arrow keys, Home, End) — its position; no ⏮ ⏭ buttons
  // (pressed by chance too easily; gvNav keeps their names: the app takes the list by index). «Анализировать» —
  // the level of White and Black by the moves (countLevel, once) and the child's mistakes at the level typed
  // (countMistakes; both kept on this device only): each marked in the list (?! ? ??, coloured by its kind), and the
  // one picked — its mark on the board, the arrows of the good answers and a line on what it was. PGN — from here too.
  /** How a game from elsewhere ended (Progress.GAME_ENDS): by its last position (mate, stalemate, too little material,
      a threefold repetition, fifty moves) — else by its PGN: lost on time («Termination» says so: Lichess's «Time
      forfeit»), else a win or a loss — resigned, a draw — agreed. */
  function whyOf(rec) {
    let st = ChessCore.parseFEN(GameController.START);
    const states = [st];
    for (const u of Progress.gameMoves(rec)) { const m = ChessCore.findMove(st, u); if (!m) break; st = ChessCore.make(st, m); states.push(st); }
    const end = GameController.outcome(states, states.map(GameController.key));
    if (end) return end.reason;
    const term = (/\[Termination "([^"]*)"\]/.exec(rec.pgn || '') || [])[1] || '';
    if (rec.R !== '1/2-1/2' && /time|forfeit/i.test(term)) return 'time';
    return rec.R === '1/2-1/2' ? 'agreed' : 'resign';
  }
  /** An opened game → the child's own (side c): into «Мои игры» (Progress.addOuterGame: synced, as any game of theirs),
      out of «Анализ партии»; its analysis goes with it, the child's side of it — into «Ошибки». The new game, or null
      (not finished; or older than the GAMES_MAX newest — not kept). */
  function outerFrom(pl, rec, c) {
    if (!['1-0', '0-1', '1/2-1/2'].includes(rec.R)) return null;
    const elo = x => (/^\d{3,4}$/.test(String(x || '').trim()) ? +x : 0);
    const res = rec.R === '1/2-1/2' ? 'draw' : (rec.R === '1-0') === (c === 'w') ? 'win' : 'loss';
    const g = Progress.addOuterGame(pl, { t0: rec.t0, c, m: rec.m, res, why: whyOf(rec), nm: rec.nm, ds: rec.ds,
      op: c === 'w' ? rec.B : rec.W, oe: elo(c === 'w' ? rec.BE : rec.WE), ye: elo(c === 'w' ? rec.WE : rec.BE), me: Progress.gameLevel(pl),
      src: rec.src || 'pgn' });
    if (!g) return null;
    importsSave(pl, importsOf(pl).filter(y => y.id !== rec.id));
    const got = mistakesOf(pl, rec.id), lv = levelsOf(pl)[rec.id];
    if (got) { mistakesSave(pl, g.id, Object.assign({}, got)); mistakesSave(pl, rec.id, null); }
    if (lv) levelsSave(pl, g.id, Object.assign({}, lv, { c }));
    if (got && fresh(got) && App.mistakes) {   // by today's rules, at the level it was analysed at (each mistake says it)
      const side = e => (e.ply % 2 ? 'b' : 'w') === c;
      App.mistakes.addGame(pl, g, got.x.filter(side), (got.lvs && got.lvs[c]) || got.lv);
    }
    return g;
  }
  /** v140 kept the games moved «В мои игры» among the opened ones (mine: 1) — now they are games of «Мои игры». */
  function migrateMine(pl) {
    for (const r of importsOf(pl).filter(y => y.mine && y.c)) {
      if (App.mistakes) App.mistakes.removeGame(pl, r.id);   // its mistakes come back under the new game's id
      outerFrom(pl, r, r.c);
    }
  }
  /** «В мои игры»: the child's side — by the nicknames of the player (players.js), else the side it was opened as, else
      asked; then outerFrom, and the viewer shows the game as one of «Мои игры». */
  function toMine(rec, after) {
    const pl = Progress.current(), nk = (pl.nicks || []).map(x => x.toLowerCase());
    if (!['1-0', '0-1', '1/2-1/2'].includes(rec.R)) { UI.toast(T.t('toMineUnfinished')); return; }
    const hit = ['w', 'b'].filter(c => nk.includes(String(c === 'w' ? rec.W : rec.B).trim().toLowerCase()));
    const go = c => {
      const g = outerFrom(pl, rec, c);
      if (!g) { UI.toast(T.t('toMineOld')); return; }
      UI.toast(T.t('toMineDone'));
      if (after) after(g); else App.viewGame(g.id, 'games');
    };
    if (rec.c && !hit.length) return go(rec.c);   // opened as one side's (a Lichess login, a name picked) — that side
    if (hit.length === 1) return go(hit[0]);
    const form = h(`<div class="impask"><h2></h2><p class="muted"></p><div class="impopts"></div></div>`);
    form.querySelector('h2').textContent = T.t('toMineQ');
    form.querySelector('p').textContent = T.t('toMineHint');
    const close = UI.modal(form), opts = form.querySelector('.impopts');
    for (const c of ['w', 'b']) {
      const b = h('<button class="btn ghost"></button>');
      b.textContent = `${c === 'w' ? '♔' : '♚'} ${c === 'w' ? rec.W : rec.B}`;
      b.onclick = () => { close(); go(c); };
      opts.append(b);
    }
  }

  let view = null;   // { board, k, states, moves, key }
  function viewScreen(arg) {   // the game's id, or { id, back } (App.viewGame: ✕ goes back there, e.g. the history)
    const id = arg && typeof arg === 'object' ? arg.id : arg, back = (arg && arg.back) || ((recOf(Progress.current(), id) || {}).imp ? 'analysis' : 'games');
    endView();
    const pl = Progress.current(), rec = recOf(pl, id);
    if (!rec) { setTimeout(() => App.show('games'), 0); return h('<section></section>'); }
    let st = ChessCore.parseFEN(GameController.START);
    const states = [st], moves = [], sans = [];
    for (const u of Progress.gameMoves(rec)) {
      const m = ChessCore.findMove(st, u); if (!m) break;
      sans.push(GameController.san(st, m)); moves.push(m); st = ChessCore.make(st, m); states.push(st);
    }
    const nav = T.t('gvNav');
    const el = h(`<section class="play game gview" data-gid="${esc(rec.id)}">
      <header class="playbar">
        <button class="icon-btn" data-quit aria-label="${esc(T.t('gameToList'))}">✕</button>
        <span class="pav" aria-hidden="true">${pl.avatar}</span>
        <div class="ptrack"><div class="ptxt"><b></b><span></span></div></div>
      </header>
      <div class="gvinfo"><div><small class="gvi-vs" hidden></small><p class="gvdesc"></p></div><span class="gvi-btns"><button class="btn small" data-mine hidden></button><button class="linkbtn" data-info></button></span></div>
      <div class="arena">
        <div class="gvleft">
          <div class="gvboard"><div class="gvtherm" hidden><i></i></div><div id="board"></div></div>
          <svg class="gvgraph" hidden viewBox="0 0 600 90" preserveAspectRatio="none" role="img"></svg>
        </div>
        <div class="side">
          <div class="card gvcard">
            <div class="gvnav">${[[1, '◀'], [2, '▶']].map(([i, x]) => `<button class="btn ghost small" data-nav="${i}" aria-label="${esc(nav[i])}">${x}</button>`).join('')}<button class="btn ghost small" data-flip title="${esc(T.t('gvFlip'))}" aria-label="${esc(T.t('gvFlip'))}">⇅</button></div>
            <div class="gvmoves" role="list"></div>
          </div>
          <div class="card gvmk" hidden></div>
          <div class="card gvan">
            <div class="gvan-h"><b></b><button class="btn small" data-analyse></button></div>
            <div class="gvlvls"></div>
            <div class="gvres"></div>
            <div class="gvmsum" hidden></div>
            <button class="linkbtn" data-pgn></button>
          </div>
        </div>
      </div>
      <div class="card gvstory" hidden><h2></h2><div class="gvst"></div></div>
    </section>`);
    // the top: the game's name (its own, else who played whom — «Тёма — Майя 1100») and how it ended; by the moves —
    // who played whom (when the game has its own name), the description (or «none yet») and ✏️ to change both
    const info = () => {
      const vs = vsTitle(pl, rec);
      el.querySelector('.ptxt b').textContent = rec.nm || vs;
      el.querySelector('.ptxt span').textContent = rec.res || rec.imp ? resText(rec) : '';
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
    // a game from elsewhere: «В мои игры» — the child's side by the player's nicknames, else asked
    const mineBtn = el.querySelector('[data-mine]');
    mineBtn.hidden = !rec.imp;
    mineBtn.textContent = `➕ ${T.t('toMine')}`;
    mineBtn.onclick = () => toMine(rec);

    // the moves: «1. e4 e5», each a button (its position); the start — before them
    const list = el.querySelector('.gvmoves');
    for (let i = 0; i < sans.length; i += 2) {
      const row = h(`<div class="gvrow" role="listitem"><span class="gvn">${i / 2 + 1}.</span></div>`);
      for (const k of [i, i + 1]) if (k < sans.length) row.append(h(`<button type="button" class="gvm" data-k="${k + 1}">${esc(fig(sans[k]))}</button>`));
      list.append(row);
    }
    if (!sans.length) list.append(h(`<p class="muted">${esc(T.t('gamesMoves', 0))}</p>`));

    const board = new BoardController(el.querySelector('#board'));
    view = { board, k: states.length - 1, states, moves, mk: new Map(), ok: new Map(), tr: new Map(), side: rec.c || 'w' };   // ply → the mistake, the good move, the tricky one; side — at the bottom
    const mkBox = el.querySelector('.gvmk');
    const sanAt = (k, u) => { const m = ChessCore.findMove(states[k], u); return m ? fig(GameController.san(states[k], m)) : u; };
    const lineSan = (k, ucis) => { let s = states[k]; return ucis.map(u => { const m = ChessCore.findMove(s, u); const t = fig(GameController.san(s, m)); s = ChessCore.make(s, m); return t; }).join(' '); };
    /** The mistake of move k (the position after it): its mark on the board, the good answers' arrows, a few words. */
    const pawns = cp => { const v = Math.round(cp / 10) / 10; return v ? `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}` : '0.0'; };
    /** The marks of move k (the position after it): a mistake, a tricky move, a good move — each a part of the box
        (the board's mark — the first of them), the arrows of the good answers / of Stockfish's best. */
    // Stockfish's thermometer: the position's chances (Win%) from the child's side — its colour from below
    const therm = el.querySelector('.gvtherm');
    // everything from the side at the bottom of the board (the child's; ⇅ — the other): the thermometer, the graph,
    // the judgements in words
    const ours = sc => { const w = 50 + 50 * (sc.mate != null ? (sc.win === 'w' ? 1 : -1) : 2 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, sc.cp)))) - 1); return view.side === 'w' ? w : 100 - w; };
    /** A judgement in words, from the bottom side: +1.2, −0.4, #3 (it mates), #−2 (it is mated). */
    const evText = sc => (sc.mate != null ? `#${(sc.win === view.side) ? '' : '−'}${sc.mate || ''}` : pawns((view.side === 'w' ? 1 : -1) * sc.cp));
    const thermo = k => {
      const ev = (mistakesOf(Progress.current(), rec.id) || {}).ev;
      therm.classList.toggle('w', view.side === 'w'); therm.classList.toggle('b', view.side !== 'w');
      therm.hidden = !ev || !ev[k];
      if (!therm.hidden) { therm.querySelector('i').style.height = `${ours(ev[k]).toFixed(1)}%`; therm.title = evText(ev[k]); }
    };
    // the graph of the whole game: the chances along it (as the thermometer, from the bottom side), 50% — the dashed
    // line; the marks of the moves on it (a mistake — the colour of how bad, !? — violet, ! !! — green); the position
    // looked at — the upright line; a click — to that position
    const gsvg = el.querySelector('.gvgraph');
    gsvg.setAttribute('aria-label', T.t('gvGraph'));
    const graph = k => {
      const got = mistakesOf(Progress.current(), rec.id) || {}, ev = got.ev;
      const off = !ev || ev.length < 2;
      gsvg.toggleAttribute('hidden', off);   // an svg has no .hidden — the attribute
      if (off) return;
      const W = 600, H = 90, n = ev.length - 1, X = i => (i / n) * W, Y = sc => H - (ours(sc) / 100) * H;
      const pts = ev.map((sc, i) => `${X(i).toFixed(1)},${Y(sc).toFixed(1)}`);
      const dots = [];
      for (const x of got.x || []) dots.push(`<circle cx="${X(x.ply + 1).toFixed(1)}" cy="${Y(ev[x.ply + 1]).toFixed(1)}" r="5" style="fill: ${SEV_COL[x.cls]}" stroke="#fff" stroke-width="1.5"/>`);
      for (const t of got.tr || []) if (!(got.x || []).some(x => x.ply === t.ply)) dots.push(`<circle cx="${X(t.ply + 1).toFixed(1)}" cy="${Y(ev[t.ply + 1]).toFixed(1)}" r="5" style="fill: ${TRICK_COL}" stroke="#fff" stroke-width="1.5"/>`);
      for (const g of got.ok || []) if (!(got.x || []).some(x => x.ply === g.ply) && !(got.tr || []).some(t => t.ply === g.ply)) dots.push(`<circle cx="${X(g.ply + 1).toFixed(1)}" cy="${Y(ev[g.ply + 1]).toFixed(1)}" r="4.5" style="fill: ${GOOD_COL}" stroke="#fff" stroke-width="1.5"/>`);
      const fillOurs = view.side === 'w' ? '#F7F4EC' : '#3A3A44', fillThem = view.side === 'w' ? '#3A3A44' : '#F7F4EC';
      gsvg.innerHTML = `<rect x="0" y="0" width="${W}" height="${H}" fill="${fillThem}"/>`
        + `<polygon points="0,${H} ${pts.join(' ')} ${W},${H}" fill="${fillOurs}"/>`
        + `<polyline points="${pts.join(' ')}" fill="none" stroke="#F08A24" stroke-width="2" vector-effect="non-scaling-stroke"/>`
        + `<line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="#9AA0A6" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>`
        + `<line x1="${X(k).toFixed(1)}" y1="0" x2="${X(k).toFixed(1)}" y2="${H}" stroke="#3B82F6" stroke-width="2" vector-effect="non-scaling-stroke"/>`
        + dots.join('');
    };
    gsvg.onclick = e => {
      const ev = (mistakesOf(Progress.current(), rec.id) || {}).ev; if (!ev) return;
      const r = gsvg.getBoundingClientRect();
      show(Math.round((e.clientX - r.left) / r.width * (ev.length - 1)));
    };
    /** Move k (the position after it): its name and how the thermometer moved; its marks — a mistake, a tricky move, a
        good move, each a part of the box (the board's mark — the first of them), the arrows of the good answers / of
        Stockfish's best; «Разобрать подробнее» — what the level plays there. */
    const showMistake = k => {
      // one verdict a move, as its mark in the list: a mistake first, then !?, then ! / !!
      const x = k ? view.mk.get(k - 1) : null, tr = k && !x ? view.tr.get(k - 1) : null, ok = k && !x && !tr ? view.ok.get(k - 1) : null;
      mkBox.hidden = !k;
      if (!k) return;
      const got = mistakesOf(Progress.current(), rec.id) || {}, m = moves[k - 1], lv = lvAt(k - 1), parts = [];
      // the numbers from White's side, as the thermometer above (the analysis keeps them for the side that moved)
      const wp = cp => pawns((k - 1) % 2 ? -cp : cp);
      const proof = g => `<small class="mkshare">${esc(T.t('gvProof', wp(g.playedCp ?? g.objB), wp(g.mean), lv))}</small>`;
      const ev = got.ev && got.ev[k - 1] && got.ev[k] ? ` <span class="gvdelta">${esc(evText(got.ev[k - 1]))} → ${esc(evText(got.ev[k]))}</span>` : '';
      // what matters first: the move with its mark (as in the list) and how the judgement moved; what it was and the better
      // move. The why (how many of the level play it, what it teaches, the replies, Stockfish's proof) — folded under
      // «Почему так» (open — stays open from move to move)
      const markOf = x ? [MARKS_OF(x), SEV_COL[x.cls]] : tr ? ['!?', TRICK_COL] : ok ? [GOOD_OF(ok), GOOD_COL] : null;
      parts.push(`<p class="gvmhead"><b>${esc(moveNo(k - 1))}${esc(fig(sans[k - 1]))}${markOf ? `<i class="mkm" style="color:${markOf[1]}">${esc(markOf[0])}</i>` : ''}</b>${ev}</p>`);
      const why = [];
      if (x) {
        const mark = MARKS_OF(x);
        board.showGlyph(m.to, mark, `sev${x.cls}`);
        for (const a of (x.col === 'g' && x.up ? x.up.alts : x.alts)) { const am = ChessCore.findMove(states[k - 1], a.uci); if (am) board.showArrow(am.from, am.to, 'alt'); }
        const altList = (list, extra, shares) => list.map(a => {
          const more = extra ? (a.mate ? ` (${T.t('mkMate', a.mate)})` : a.tactic ? ` (${lineSan(k - 1, a.tactic)})` : '') : '';
          return `<b>${esc(sanAt(k - 1, a.uci))}</b>${esc(more)}${shares ? ` <small>${esc(pcText(a.p))}</small>` : ''}`;
        }).join(', ');
        const better = x.col === 'g' && x.up ? x.up.alts : x.alts;
        parts.push(`<div class="mkh"><i style="background:${MK_COL[x.col]}"></i><b>${esc(T.t('mkThemes')[x.theme])}</b></div>`
          + (x.theme !== 9 && better.length ? `<p class="mkalts">${esc(T.t(x.col === 'g' ? 'mkBetter' : 'mkNeed'))}: ${altList(better, x.col !== 'g', false)}</p>` : ''));
        // what it teaches, in words: 💡 — something to learn (easy / could avoid), 🤷 — expected at the level
        const value = x.col === 'r' || x.col === 'y' ? `💡 ${T.t('mkLearnable')}` : x.col === 'g' ? `🤷 ${T.t('mkExpected')}` : '';
        why.push((value ? `<p class="mkvalue">${esc(value)}</p>` : '')
          + (x.theme === 9 ? `<small class="mkshare">${esc(T.t('mkIdle'))}</small>` : x.col === 'g' && x.up ? upText(x, k) : x.alts.length ? `<p class="mkalts">${esc(T.t(x.col === 'g' ? 'mkBetter' : 'mkNeed'))}: ${altList(x.alts, true, true)}</p>
          <small class="mkshare">${esc(T.t('mkShare', pcText(x.share), lv))}</small>` : `<small class="mkshare">${esc(T.t('mkNone', lv))}</small>`));
      }
      if (tr) {   // a tricky move: Stockfish's best beside it (an arrow), what each gives after the common replies
        board.showGlyph(m.to, '!?', 'trick');
        const bm = ChessCore.findMove(states[k - 1], tr.best); if (bm) board.showArrow(bm.from, bm.to, 'alt');
        const reps = tr.replies.map(([u, q, v]) => `${sanAt(k, u)} ${pcText(q)} (${wp(v)})`).join(', ');
        parts.push(`<div class="mkh"><i style="background:${TRICK_COL}"></i><b>${esc(T.t('gvTrick'))}</b></div>`);
        why.push(`<p class="mkalts">${esc(T.t('gvTrickWhy', sanAt(k - 1, tr.best), wp(tr.objA), wp(tr.objB), lv, wp(tr.avgB), wp(tr.avgA)))}</p>
          <small class="mkshare">${esc(T.t('gvTrickReplies', reps))}</small>${proof(tr)}`);
      }
      if (ok) {   // a good move: its mark, what kind, how few of the level play as good
        board.showGlyph(m.to, GOOD_OF(ok), 'good');
        parts.push(`<div class="mkh"><i style="background:${GOOD_COL}"></i><b>${esc(T.t('gvGoodKinds')[GOOD_KIND(ok)])}</b></div>`);
        why.push(`<small class="mkshare">${esc(T.t('gvGoodShare', pcText(ok.share), lv))}</small>${ok.mean != null ? proof(ok) : ''}`);
      }
      mkBox.innerHTML = parts.join('')
        + (why.length ? `<button class="linkbtn gvwhy-b" data-why aria-expanded="${whyOpen}">${whyOpen ? '▾' : '▸'} ${esc(T.t('gvWhy'))}</button><div class="gvwhy"${whyOpen ? '' : ' hidden'}>${why.join('')}</div>` : '')
        + `<button class="linkbtn gvmore-b" data-more>🔎 ${esc(T.t('gvMore'))}</button><div class="gvmore" hidden></div>`;
      const wb = mkBox.querySelector('[data-why]');
      if (wb) wb.onclick = () => {
        whyOpen = !whyOpen;
        mkBox.querySelector('.gvwhy').hidden = !whyOpen;
        wb.textContent = `${whyOpen ? '▾' : '▸'} ${T.t('gvWhy')}`; wb.setAttribute('aria-expanded', whyOpen);
      };
      mkBox.querySelector('[data-more]').onclick = () => { more.open = !more.open; drawMore(k); };
      if (more.open) drawMore(k);
    };
    /** «Не ошибка на нашем уровне», tried higher: from which level it is one, and what is played there. */
    const upText = (x, k) => {
      const alts = x.up.alts.map(a => `<b>${esc(sanAt(k - 1, a.uci))}</b> <small>${esc(pcText(a.p))}</small>`).join(', ');
      // first how it is at our level, then from which level it is a mistake and what is found there
      return `<p class="mkalts">${esc(T.t('mkUpOurs', lvAt(x.ply), pcText(x.share)))}</p>`
        + `<p class="mkalts">${esc(x.up.lv ? T.t('mkUp', x.up.lv, pcText(x.up.share)) : T.t('mkUpNone', 2600, pcText(x.up.share)))}</p>`
        + (alts ? `<p class="mkalts">${esc(x.up.lv ? T.t('mkUpAlts', x.up.lv) : T.t('mkUpBest', 2600))}: ${alts}</p>` : '');
    };
    /** The level a ply's side was looked at (each side its own: lvs), else the one level of the analysis. */
    const lvAt = ply => { const got = mistakesOf(Progress.current(), rec.id) || {}; return (got.lvs && got.lvs[ply % 2 ? 'b' : 'w']) || got.lv || (rec.imp ? MK_LEVEL : Progress.mkLevel(Progress.current())); };
    // «Разобрать подробнее»: the half-move the move was made from — what players of a level (ours by default) play there,
    // how often, how good (the colour of its class, Stockfish's judgement from the child's side); the move played marked
    const more = { open: false, lv: null, run: 0 };
    let whyOpen = false;   // «Почему так» of the move's box: open — stays open from move to move
    const drawMore = async k => {
      const box = mkBox.querySelector('.gvmore');
      if (!box) return;
      box.hidden = !more.open;
      if (!more.open) return;
      const lv = more.lv || lvAt(k - 1);
      const opts = []; for (let l = 600; l <= 2600; l += 100) opts.push(l);
      if (!opts.includes(lv)) opts.push(lv);
      // and the same position on Lichess's analysis board (from the side that moved), to look there too
      const li = `https://lichess.org/analysis/standard/${encodeURI(ChessCore.toFEN(states[k - 1]).replace(/ /g, '_'))}?color=${states[k - 1].turn === 'w' ? 'white' : 'black'}`;
      box.innerHTML = `<label class="gvmore-l"><span>${esc(T.t('gvMoreLevel'))}</span><select data-mlv>${opts.sort((a, b) => a - b).map(l => `<option value="${l}"${l === lv ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <a class="gvmore-li" href="${esc(li)}" target="_blank" rel="noopener">♞ ${esc(T.t('gvLichess'))} ↗</a>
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
      board.setPosition(states[k], view.side);
      if (k) board.setLastMove(moves[k - 1]);
      thermo(k);
      graph(k);
      showMistake(k);
      list.querySelectorAll('.gvm').forEach(b => b.classList.toggle('on', +b.dataset.k === k));
      const on = list.querySelector('.gvm.on'); if (on) inSight(list, on);
      el.querySelector('[data-nav="1"]').disabled = k === 0;
      el.querySelector('[data-nav="2"]').disabled = k === states.length - 1;
    };
    list.onclick = e => { const b = e.target.closest('.gvm'); if (b) show(+b.dataset.k); };
    /** The move in sight within the list (a phone: one line that scrolls sideways — the move about a third from the left;
        a column: scrolled to it), the page not moved (the move may be picked from the graph or the story below). */
    function inSight(box, item) {
      const b = box.getBoundingClientRect(), r = item.getBoundingClientRect();
      if (box.scrollWidth > box.clientWidth) box.scrollLeft += r.left - b.left - b.width / 3;
      if (box.scrollHeight > box.clientHeight && (r.top < b.top || r.bottom > b.bottom)) box.scrollTop += r.top - b.top - b.height / 3;
    }
    el.querySelector('[data-flip]').onclick = () => { view.side = view.side === 'w' ? 'b' : 'w'; show(view.k); };
    el.querySelector('.gvnav').onclick = e => {
      const b = e.target.closest('[data-nav]'); if (!b) return; show(+b.dataset.nav === 1 ? view.k - 1 : view.k + 1);
    };
    view.key = e => {
      if (e.target.closest('input, textarea')) return;
      if (e.key === 'f' || e.key === 'F') { view.side = view.side === 'w' ? 'b' : 'w'; show(view.k); return; }
      const k = { ArrowLeft: view.k - 1, ArrowRight: view.k + 1, Home: 0, End: states.length - 1 }[e.key];
      if (k != null) { e.preventDefault(); show(k); }
    };
    document.addEventListener('keydown', view.key);
    setTimeout(() => show(view.k), 0);   // once the board is on the page: the final position

    // the analysis: the levels of White and Black (counted once) and the child's mistakes at the level typed
    const res = el.querySelector('.gvres'), btn = el.querySelector('[data-analyse]'), sum = el.querySelector('.gvmsum');
    // the level of each side looked at: the child's — «Наш уровень»; both (an imported game) — each by its name
    const lvBox = el.querySelector('.gvlvls'), sides = sidesOf(rec);
    for (const c of sides) {
      const l = h(`<label class="gvlvl"><span></span><input type="number" data-level="${c}" min="600" max="2600" step="50" inputmode="numeric"></label>`);
      l.querySelector('span').textContent = sides.length > 1 ? `${c === 'w' ? '♔' : '♚'} ${nameOf(pl, rec, c)}` : T.t('gvLevel');
      l.querySelector('input').title = T.t('gvLevelHint');
      lvBox.append(l);
    }
    const lvIns = () => [...lvBox.querySelectorAll('[data-level]')];
    /** The levels to look at by default: as analysed before; an imported game — its sides' levels by the moves (on the
        step of 50), else MK_LEVEL. */
    const lvDefault = () => {
      const got = mistakesOf(Progress.current(), rec.id) || {}, r = levelsOf(Progress.current())[rec.id];
      for (const i of lvIns()) {
        const c = i.dataset.level, kept = (got.lvs && got.lvs[c]) || (c === rec.c && got.lv);
        if (!i.value && (kept || !rec.imp || r)) i.value = !rec.imp ? Progress.mkLevel(Progress.current()) : kept || (r && r[c] && r[c].n ? Math.round(r[c].best / 50) * 50 : MK_LEVEL);   // the child's game — the level set
        i.placeholder = T.t('impAuto');   // an imported game not counted yet: its level by the moves, at «Анализировать»
      }
    };
    lvDefault();
    const levels = () => {
      const r = levelsOf(Progress.current())[rec.id]; if (!r) return false;
      res.innerHTML = ['w', 'b'].map(c => {
        const d = r[c], who = nameOf(Progress.current(), rec, c);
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
      const { tr: trs, ok: oks } = shown(got);
      const lvs = sides.map(c => (got.lvs && got.lvs[c]) || got.lv).join(' / ');
      sum.innerHTML = `<b>${esc(got.x.length ? T.t('gvMistakes', got.x.length, lvs) : T.t('gvNoMistakes', lvs))}</b>`
        + (got.x.length ? `<div class="mkchips">${['r', 'y', 'n', 'g', 'i'].filter(c => c !== 'i' || n.i).map((c, i) => `<span><i style="background:${MK_COL[c]}"></i>${n[c]} ${esc(words[i])}</span>`).join('')}</div>` : '')
        + (oks.length ? `<div class="mkchips"><span><i style="background:${GOOD_COL}"></i>${esc(T.t('gvGoodSum', oks.filter(g => g.very).length, oks.filter(g => !g.very).length))}</span></div>` : '')
        + (trs.length ? `<div class="mkchips"><span><i style="background:${TRICK_COL}"></i>${esc(T.t('gvTrickSum', trs.length))}</span></div>` : '');
      if (view) { showMistake(view.k); thermo(view.k); graph(view.k); }
    };
    // «История партии»: the game told — from the analysis kept (so the same each time): who played whom and how it
    // ended, the levels; the moments in the order of the game — the mistakes (how bad, what they teach, the way out,
    // how the judgement changed, a mate missed or let in, the reply), the tricky moves, the good ones, the endgame;
    // a turning point (?? and the red ? — not an idle one) or a mistake begins a paragraph; then each side in numbers.
    // A move in the text — a link to it.
    const storyBox = el.querySelector('.gvstory');
    storyBox.querySelector('h2').textContent = `📖 ${T.t('stTitle')}`;
    storyBox.onclick = e => { const a = e.target.closest('[data-k]'); if (!a) return; e.preventDefault(); show(+a.dataset.k); el.querySelector('#board').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
    const story = async () => {
      const got = mistakesOf(Progress.current(), rec.id);
      if (!got || !got.ev) { storyBox.hidden = true; return; }
      const M = await Engines.mistakes(), ev = got.ev, N = Math.min(sans.length, ev.length - 1), P = Progress.current();
      const look = rec.c || 'w';   // the judgements in words — from the child's side (an imported game of both — White's)
      const evW = sc => (sc.mate != null ? `#${sc.win === look ? '' : '−'}${sc.mate || ''}` : pawns((look === 'w' ? 1 : -1) * sc.cp));
      const mref = (i, mark = '') => `<a href="#" class="mref" data-k="${i + 1}">${esc(moveNo(i) + fig(sans[i]) + mark)}</a>`;
      const side = i => (i % 2 ? 'b' : 'w');
      const loss = i => M.lossOf(ev[i], ev[i + 1], side(i));
      const altList = (i, alts) => alts.slice().sort((a, b) => b.p - a.p).slice(0, 3).map(a => `<b>${esc(sanAt(i, a.uci))}</b> (${esc(pcText(a.p))})`).join(', ');
      const out = [];
      const r = levelsOf(P)[rec.id];
      const ending = rec.imp ? (T.t('stEndImp')[rec.R] || T.t('stEndImp')['*']) : resText(rec).toLowerCase();
      out.push(`<p>${esc(T.t('stIntro', nameOf(P, rec, 'w'), nameOf(P, rec, 'b'), ending, Math.ceil(N / 2)))}`
        + (r ? ` ${esc(T.t('stLevels', ...['w', 'b'].map(c => (r[c].n ? `≈ ${r[c].best} (${r[c].lo}–${r[c].hi})` : '—'))))}` : '') + '</p>');
      // the endgame: little material left (as «Анализ партии»: 26 and less, both sides, a pawn 1 … a queen 9)
      const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
      const material = st => st.board.reduce((a, pc) => a + (pc ? VAL[pc.toLowerCase()] || 0 : 0), 0);
      const endFrom = states.findIndex(st => material(st) <= 26);
      const mk = new Map((got.x || []).map(x => [x.ply, x])), ok = new Map((got.ok || []).map(x => [x.ply, x])), tr = new Map((got.tr || []).map(x => [x.ply, x]));
      let para = [];
      const flush = () => { if (para.length) out.push(`<p class="tell">${para.join(' ')}</p>`); para = []; };
      for (let i = 0; i < N; i++) {
        const x = mk.get(i), t = tr.get(i), g = ok.get(i);
        if (x) {
          const turn = x.cls >= 5 && x.col !== 'i';
          flush();
          // the theme (not for «не ошибка на нашем уровне»: what it teaches says it), then what it teaches
          const th = T.t('mkThemes')[x.theme], val = x.col === 'g' ? T.t('stExpected', lvAt(i)) : T.t('stValue')[x.col];
          let s = (turn ? `<b class="turn">${esc(T.t('stTurn'))}</b> ` : '') + `${mref(i, MARKS_OF(x))} — `
            + esc(x.theme === 7 ? val : `${th[0].toLowerCase()}${th.slice(1)}: ${val}`);
          if (x.col === 'g' && x.up) s += x.up.lv ? ` ${esc(T.t('stUp', x.up.lv))}` : ` ${esc(T.t('stUpNone'))}`;
          s += '.';
          const alts = x.col === 'g' && x.up ? x.up.alts : x.alts;
          if (x.theme !== 9 && alts && alts.length) s += ` ${T.t('stNeed', altList(i, alts), x.col === 'g' && x.up ? (x.up.lv || 2600) : lvAt(i))}`;
          s += ` ${esc(T.t('stWas', evW(ev[i]), evW(ev[i + 1])))}`;
          const a = ev[i], b = ev[i + 1], c = side(i);
          if (a.mate && a.win === c && !(b.mate && b.win === c)) s += ` ${esc(T.t('stMissedMate', a.mate))}`;
          else if (b.mate && b.win !== c && !(a.mate && a.win !== c)) s += ` ${esc(T.t('stNowMate', b.mate))}`;
          if (i + 1 < N) {
            const rc = M.classOf(loss(i + 1));
            s += rc >= 4 ? ` ${T.t('stReplyBad', mref(i + 1))}` : rc === 3 ? ` ${T.t('stReplyInacc', mref(i + 1))}` : rc <= 1 && x.cls >= 4 ? ` ${T.t('stReplyGood', mref(i + 1))}` : '';
          }
          para.push(s);
          if (turn || x.cls >= 4) flush();
        } else if (t) {
          para.push(`${mref(i, '!?')} — ${T.t('stTrick', `<b>${esc(sanAt(i, t.best))}</b>`, ...[t.objA, t.objB].map(v => pawns(i % 2 ? -v : v)), lvAt(i), ...[t.avgB, t.avgA].map(v => pawns(i % 2 ? -v : v)))}`);
        } else if (g) {
          para.push(`${mref(i, GOOD_OF(g))} — ${esc(T.t('stGood', T.t('gvGoodKinds')[GOOD_KIND(g)].toLowerCase(), pcText(g.share), lvAt(i)))}`);
        }
        if (endFrom > 0 && i + 1 === endFrom && endFrom < N) para.push(T.t('stEndgame', mref(i)));
      }
      flush();
      if (!mk.size && !ok.size && !tr.size) out.push(`<p>${esc(T.t('stNothing'))}</p>`);
      // each side looked at, in numbers: the average loss (in centipawns, as on Lichess), the exact moves, the marks
      out.push(`<h3>${esc(T.t('stSumH'))}</h3>` + sidesOf(rec).map(c => {
        const mine = []; for (let i = c === 'w' ? 0 : 1; i < N; i += 2) mine.push(i);
        if (!mine.length) return '';
        const avg = Math.round(Math.min(1000, M.cpOfDrop(mine.reduce((a, i) => a + loss(i), 0) / mine.length)));
        const exact = Math.round(100 * mine.filter(i => M.classOf(loss(i)) === 0).length / mine.length);
        const xs = (got.x || []).filter(x => side(x.ply) === c), n = k => xs.filter(x => MARKS_OF(x) === k).length;
        const marks = xs.length ? T.t('stMarks', `?? ${n('??')} · ? ${n('?')} · ?! ${n('?!')}`, xs.filter(x => x.col === 'r' || x.col === 'y').length) : T.t('stNoMarks');
        return `<p>${esc(T.t('stSum', nameOf(P, rec, c), avg, exact, marks,
          shown(got).ok.filter(g => side(g.ply) === c).length, shown(got).tr.filter(t => side(t.ply) === c).length))}</p>`;
      }).join(''));
      storyBox.querySelector('.gvst').innerHTML = out.join('');
      storyBox.hidden = false;
    };
    levels(); marks(); story();
    if (sans.length <= 6) { btn.hidden = true; lvBox.hidden = true; res.innerHTML = `<p class="muted">${esc(T.t('gLvFew'))}</p>`; }
    else btn.onclick = async () => {
      if (counting || allRun) { UI.toast(T.t('gAllBusy')); return; }   // another analysis goes (one at a time; the strip says which)
      counting = rec.id; btn.disabled = true; lvIns().forEach(i => { i.disabled = true; });
      const run = allRun = { one: true, view: true, imp: !!rec.imp, stop: false, n: 1, k: 0, t0: Date.now(), cur: rec.id, f: 0, text: '' };
      const bar = h(`<div class="gvnow"><span class="glv-now"></span><span class="gvnow-row"><span class="gbar glv-bar"><i></i></span><button type="button" class="btn ghost small">⏹ ${esc(T.t('gStop'))}</button></span></div>`);
      bar.querySelector('button').onclick = stopRun;
      res.after(bar);
      const say = (t, f) => {
        run.text = t; if (f != null) run.f = f; paintBar();
        if (!bar.isConnected) return; bar.querySelector('.glv-now').textContent = t; if (f != null) bar.querySelector('.glv-bar i').style.width = Math.round(100 * f) + '%';
      };
      try {
        if (!levelsOf(Progress.current())[rec.id]) { say(T.t('gLvCounting', 0), 0); await countLevel(Progress.current(), rec, say, stopped); levels(); lvDefault(); }
        stopped();
        const lvs = {};
        for (const i of lvIns()) { i.value = lvs[i.dataset.level] = Math.max(600, Math.min(2600, Math.round(+i.value || (rec.imp ? MK_LEVEL : Progress.mkLevel(Progress.current()))))); }
        say(T.t('gvMkCounting', 0), 0);
        await countMistakes(Progress.current(), rec, lvs, say, stopped);
        bar.remove(); marks(); story();
      } catch (e) { if (run.stop) bar.remove(); else { console.warn('analysis:', e); say(T.t('gLvFail')); } }   // ⏹ — said already
      finally { counting = null; if (allRun === run) allRun = null; paintBar(); btn.disabled = false; lvIns().forEach(i => { i.disabled = false; }); afterRun(); }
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
    migrateMine(pl);
    const imp = el.dataset.mode === 'imp', games = listOf(pl, imp);   // two pages: one list each
    if (!imp) { drawAll(el, pl); el.querySelector('[data-pgn-all]').hidden = !games.some(g => g.res); }
    const allBtn = el.querySelector('[data-an-all]'), left = toAnalyse(pl, imp);
    const all = live() && allRun.imp === imp && !allRun.view;   // an analysis of this page going (all, or one game of it): ⏹
    allBtn.hidden = !all && !left.length;
    allBtn.textContent = all ? `⏹ ${T.t('gStop')}` : `🔍 ${T.t('gAnalyseAll', left.length)}`;
    allBtn.disabled = !!(allRun || counting) && !all;
    for (const [key, list] of [['now', games.filter(g => !g.res && !g.imp)], ['done', games.filter(g => g.res || g.imp)]]) {
      const box = el.querySelector(`[data-list="${key}"]`);
      if (!box) continue;   // «Анализ партий»: no games going
      box.innerHTML = '';
      // «Отложенные» (games not finished: left in the middle) — a way back, not a section: only when there are some
      if (key === 'now') { box.hidden = el.querySelector('.gh-now').hidden = !list.length; if (!list.length) continue; }
      if (!list.length) { box.append(h(`<p class="muted gempty">${esc(T.t(imp ? 'impEmpty' : 'gamesNoneDone'))}</p>`)); continue; }
      let day = null;
      for (const g of list.slice().sort((x, y) => y.t - x.t)) {
        const d = new Date(g.t).toDateString();
        if (d !== day) { day = d; const hd = h('<div class="gday"></div>'); hd.textContent = dayName(g.t); box.append(hd); }
        const side = g.imp ? (g.c ? T.t('impAs', g.c === 'w' ? g.W : g.B) : T.t('impBothShort')) : T.t(g.c === 'w' ? 'gamesAsW' : 'gamesAsB'), n = T.t('gamesMoves', fullMoves(g));
        const row = h(`<div class="grow" data-gid="${esc(g.id)}"><span class="gic"><span class="gres" aria-hidden="true"></span><small class="gtime"></small></span>
          <span class="gbody"><span class="gname"><b></b></span><small></small></span></div>`);
        row.querySelector('.gtime').textContent = tf.format(new Date(g.t));
        row.querySelector('b').textContent = g.nm || (g.imp ? vsTitle(pl, g) : vsLabel(g));
        row.querySelector('.gname').append(infoBtn(el, g));   // ✏️ — by the name, nowhere else
        const from = outer(g) ? `${/^lichess:/.test(g.src || '') ? '♞ Lichess' : /^chesscom:/.test(g.src || '') ? '♟ Chess.com' : '📄'} · ` : '';   // played elsewhere: where
        row.querySelector('small:not(.gtime)').textContent = (g.imp ? `📄 ${g.nm ? vsTitle(pl, g) + ' · ' : ''}${g.R} · ` : from + (g.nm || outer(g) ? `${vsLabel(g)} · ` : '')) + `${side} · ${n}`;
        if (g.ds) { const dd = h('<span class="gdesc"></span>'); dd.textContent = g.ds; row.querySelector('.gbody').append(dd); }
        const ic = row.querySelector('.gres');
        if (g.imp) {   // an imported game: as a finished one, its result as in the PGN
          row.classList.add('done');
          ic.textContent = '📄';
          row.querySelector('.gic').title = resText(g);
          const lvl = levelText(pl, g); if (lvl) row.querySelector('.gbody').append(lvl);
          const look = h(`<button class="btn small" data-view>👁</button>`);
          look.setAttribute('aria-label', T.t('gvView')); look.title = T.t('gvView');
          look.onclick = () => { UI.sound.unlock(); App.go('gameview', g.id); };
          row.append(look);
          if (!freshFor(pl, g, mistakesOf(pl, g.id)) && fullMoves(g) > 3) {
            const an = anBtn();
            an.onclick = () => { if (!counting && !allRun) analyseOne(el, g); };
            row.append(an);
          }
          // «В мои игры» — right here (a finished game; not while it is being analysed: its analysis goes with it)
          if (['1-0', '0-1', '1/2-1/2'].includes(g.R)) {
            const mine = h(`<button class="btn ghost small" data-mine>➕</button>`);   // the sign alone (the row is full), the words — for the reader and on hover
            mine.setAttribute('aria-label', T.t('toMine')); mine.title = T.t('toMine');
            mine.onclick = () => { if (counting === g.id) { UI.toast(T.t('gAllBusy')); return; } toMine(g, () => fill(el, Progress.current())); };
            row.append(mine);
          }
          row.append(pgnBtn(g), delBtn(el, g));
        } else if (!g.res) {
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
          if (!freshFor(pl, g, mistakesOf(pl, g.id)) && fullMoves(g) > 3) {   // not analysed yet, or by an earlier version (as the viewer: more than 6 plies)
            const an = anBtn();
            an.onclick = () => { if (!counting && !allRun) analyseOne(el, g); };
            row.append(an);
          }
          row.append(pgnBtn(g), delBtn(el, g));
        }
        box.append(row);
      }
      requestAnimationFrame(() => fitRows(box));   // laid out by then (the page may be being built)
    }
    if (live() && allRun.imp === imp) paintRun(el);   // a run going: drawn in (the page may be new — back from a game)
  }

  /* ---- «Анализировать» from the list: one game, or all not yet analysed (the level, then the mistakes at MK_LEVEL) ----
     A run goes on by itself, whatever page is open: a list page shows it when it is there (built again on the way
     back — the run found and drawn in: the bar over the list, the bar in the row of the game going now). */
  /* The analysis going — one at a time, on whatever screen is open (it goes on in the background): a game alone (one —
     from its row; view — from its own view) or «Анализировать все» of a list. Seen from the other screens in the strip
     at the top (#anbar); ⏹ — stopRun(): at once (the game going now is left unanalysed; the ones done are kept). */
  let allRun = null;   // { one, view, imp, stop, n, k, t0, cur: the game going now, f: how far in it, text: what now } while one goes
  const ABORT = 'analysis stopped';
  const live = () => !!allRun && !allRun.stop;
  /** ⏹: stopped at once — the counting ends at its next step (stopped() there), the screens say so now. */
  function stopRun() {
    if (!live()) return;
    allRun.stop = true;
    UI.toast(T.t('gStopped'));
    const el = livePage(allRun.imp);
    if (el) { el.querySelector('.gallprog').hidden = true; fill(el, Progress.current()); }
    paintBar();
  }
  /** In the counting, at each step: stopped (⏹) — it ends here. */
  const stopped = () => { if (allRun && allRun.stop) throw new Error(ABORT); };

  /** The strip of the analysis going (on every screen but its own: its list, its game's view): which game, what now,
      how far; tapped — there; ⏹ — at once. */
  let bar = null;
  function paintBar() {
    if (!bar) {
      bar = h(`<div id="anbar" hidden><button type="button" class="anb-go"><b></b><small></small><span class="gbar anb-bar"><i></i></span></button>
        <button type="button" class="btn ghost small anb-stop"></button></div>`);
      document.body.prepend(bar);
      bar.querySelector('.anb-stop').onclick = stopRun;
      bar.querySelector('.anb-go').onclick = () => {
        const r = allRun; if (!r) return;
        UI.sound.unlock();
        if (r.one) App.go('gameview', r.cur); else App.go(r.imp ? 'analysis' : 'games');
      };
      // another screen opened: shown or not (its own place — not)
      new MutationObserver(() => paintBar()).observe(document.querySelector('#app'), { childList: true });
    }
    const r = live() ? allRun : null;
    const own = r && (livePage(r.imp) && !r.view || (r.cur && document.querySelector(`section.gview[data-gid="${CSS.escape(r.cur)}"]`)));
    bar.hidden = !r || !!own;
    document.body.classList.toggle('anbar-on', !bar.hidden);
    if (bar.hidden) return;
    const pl = Progress.current(), g = r.cur && listOf(pl, r.imp).find(x => x.id === r.cur);
    bar.querySelector('b').textContent = `🔍 ${g ? g.nm || (g.imp ? vsTitle(pl, g) : vsLabel(g)) : T.t('gvAnalysis')}`;
    bar.querySelector('small').textContent = [r.text, r.one ? '' : T.t('gAllProgress', r.k, r.n)].filter(Boolean).join(' · ');
    bar.querySelector('.anb-stop').textContent = `⏹ ${T.t('gStop')}`;
    bar.querySelector('i').style.width = Math.round(100 * (r.one ? r.f : (r.k + r.f) / r.n)) + '%';
  }
  const toAnalyse = (pl, imp) => listOf(pl, imp).filter(g => (g.res || g.imp) && fullMoves(g) > 3 && !freshFor(pl, g, mistakesOf(pl, g.id)));
  /** The child's games analysed before (by any version, at any level) and not up to date now: counted again when the
      level changes (relevel) — not the ones never analysed. */
  const toRedo = pl => listOf(pl, false).filter(g => g.res && fullMoves(g) > 3 && mistakesOf(pl, g.id) && !freshFor(pl, g, mistakesOf(pl, g.id)));
  /** The list page of a run, if open now («Мои игры» or «Анализ партии»). */
  const livePage = imp => [...document.querySelectorAll('section.games')].find(e => (e.dataset.mode === 'imp') === !!imp) || null;
  /** The run on its page: the bar over the list (all: how many of how many, about how long still) and the row's. */
  function paintRun(page) {   // page: the one being built (not in the document yet), else the one open
    paintBar();
    const run = live() ? allRun : null, el = run && !run.view && (page || livePage(run.imp)); if (!el) return;
    const box = el.querySelector('.gallprog');
    if (!run.one) {
      const done = run.k + run.f, left = run.n - done, per = run.k ? (Date.now() - run.t0) / done : 0;
      box.hidden = false;
      box.querySelector('.gall-now').textContent = T.t('gAllProgress', run.k, run.n) + (per ? ` · ${T.t('gAllEta', Math.max(1, Math.round(left * per / 60000)))}` : '');
      box.querySelector('.gall-bar i').style.width = Math.round(100 * done / run.n) + '%';
    }
    const row = run.cur && el.querySelector(`.grow[data-gid="${CSS.escape(run.cur)}"]`);
    if (!row) return;
    let bar = row.querySelector('.gan');
    if (!bar) {
      bar = h('<span class="gan"><span class="gbar glv-bar"><i></i></span></span>');
      const btn = row.querySelector('[data-an]');
      if (btn) btn.replaceWith(bar); else row.append(bar);
    }
    bar.querySelector('i').style.width = Math.round(100 * run.f) + '%';
  }
  /** One game: the level (if not counted yet), then the mistakes; onFrac — how far (0…1). */
  async function analyseGame(g, onFrac) {
    counting = g.id;
    try {
      const pl = Progress.current();
      if (!levelsOf(pl)[g.id]) await countLevel(pl, g, (t, f) => { if (f != null) onFrac(f * 0.3, t); }, stopped);
      // the levels: the child's — the level set (Progress.mkLevel); an imported game's sides — their levels by the moves
      const r = levelsOf(pl)[g.id], lvs = {};
      for (const c of sidesOf(g)) lvs[c] = g.imp ? (r && r[c] && r[c].n ? Math.round(r[c].best / 50) * 50 : MK_LEVEL) : Progress.mkLevel(pl);
      await countMistakes(pl, g, lvs, (t, f) => { if (f != null) onFrac(0.3 + f * 0.7, t); }, stopped);
    } finally { counting = null; }
  }
  /** «Ошибки ищем на уровне 800 [− +]» (v157; «Мои игры», «Ошибки»): the level the child's games are analysed at —
      who of that level would have played what. Changed — kept at once (Progress.setMkLevel, synced), and a moment later
      (more taps — one change) the games analysed before are counted again in the background (relevel); onChange — the
      page drawn again. */
  function levelLine(onChange) {
    const P = Progress;
    const el = h(`<div class="card gmklv"><span class="gmklv-l"></span>
      <span class="gmklv-c"><button type="button" class="icon-btn small" data-mk="-1">−</button><b class="gmklv-n"></b><button type="button" class="icon-btn small" data-mk="1">+</button></span>
      <small class="muted gmklv-h"></small></div>`);
    const paint = () => {
      const lv = P.mkLevel(P.current());
      el.querySelector('.gmklv-n').textContent = lv;
      el.querySelector('[data-mk="-1"]').disabled = lv <= P.MK_MIN;
      el.querySelector('[data-mk="1"]').disabled = lv >= P.MK_MAX;
    };
    el.querySelector('.gmklv-l').textContent = T.t('mkLevelL');
    el.querySelector('.gmklv-h').textContent = T.t('mkLevelH');
    el.querySelector('[data-mk="-1"]').setAttribute('aria-label', T.t('mkLevelDown'));
    el.querySelector('[data-mk="1"]').setAttribute('aria-label', T.t('mkLevelUp'));
    for (const b of el.querySelectorAll('[data-mk]')) b.onclick = () => {
      const pl = P.current();
      P.setMkLevel(pl, P.mkLevel(pl) + P.MK_STEP * +b.dataset.mk);
      paint();
      clearTimeout(relevelTimer);
      relevelTimer = setTimeout(() => { relevel(); if (onChange && el.isConnected) onChange(); }, 1200);
    };
    paint();
    return el;
  }
  let relevelTimer = 0, relevelWait = false;
  /** The level changed: the child's games analysed before and not at it now — counted again, one after another in the
      background (the strip at the top, ⏹); another analysis going — stopped, then this one. */
  function relevel() {
    if (counting || allRun) { relevelWait = true; if (live()) stopRun(); return; }
    const list = toRedo(Progress.current()).sort((x, y) => y.t - x.t);
    if (list.length) { UI.toast(T.t('mkRelevel', Progress.mkLevel(Progress.current()), list.length)); runAnalysis(list, false, false); }
  }
  /** An analysis ended (or was stopped): a level change waiting — now. */
  function afterRun() { if (relevelWait && !counting && !allRun) { relevelWait = false; setTimeout(relevel, 0); } }
  /** A run: the games one after another; ⏹ (all) stops after the game going now. Then the list again, if open. */
  async function runAnalysis(list, imp, one) {
    if (!list.length || counting || allRun) return;
    const run = allRun = { one, imp, stop: false, n: list.length, k: 0, t0: Date.now(), cur: null, f: 0, text: '' };
    const refill = () => { const el = livePage(imp); if (el) { fill(el, Progress.current()); } };
    refill();
    for (const g of list) {
      if (run.stop) break;
      run.cur = g.id; run.f = 0; run.text = ''; paintRun();
      try { await analyseGame(g, (f, t) => { run.f = f; if (t) run.text = t; paintRun(); }); }
      catch (e) { if (!run.stop) { console.warn('analysis:', e); UI.toast(T.t('gLvFail')); } break; }   // ⏹ — said already
      run.k++; run.cur = null; run.f = 0;
      refill();
    }
    allRun = null; paintBar();
    const el = livePage(imp);
    if (el) { el.querySelector('.gallprog').hidden = true; fill(el, Progress.current()); }
    afterRun();
  }
  const analyseOne = (el, g) => runAnalysis([g], el.dataset.mode === 'imp', true);
  /** All not yet analysed (the newest first). */
  const analyseAll = el => { const imp = el.dataset.mode === 'imp'; return runAnalysis(toAnalyse(Progress.current(), imp).sort((x, y) => y.t - x.t), imp, false); };

  /** «🔍 Анализировать» of a row (on a narrow phone — the sign alone: fitRows; the words — for the reader). */
  function anBtn() {
    const b = h(`<button class="btn ghost small" data-an>🔍<span class="anw"> ${esc(T.t('gvAnalyse'))}</span></button>`);
    b.setAttribute('aria-label', T.t('gvAnalyse'));
    return b;
  }
  /** A phone: a row's buttons go on one line under its text, at the right; too many for that line (an opened game has
   *  five) — «🔍 Анализировать» keeps only its sign (.grow.tight). Again when the window changes. */
  function fitRows(box) {
    for (const row of box.querySelectorAll('.grow')) {
      row.classList.remove('tight');
      const bs = row.querySelectorAll(':scope > button');
      if (bs.length > 1 && bs[bs.length - 1].offsetTop > bs[0].offsetTop + 4) row.classList.add('tight');
    }
  }
  addEventListener('resize', () => document.querySelectorAll('section.games [data-list]').forEach(fitRows));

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
      const nmv = name === vs ? '' : name.slice(0, Progress.GAME_NAME_MAX), dsv = ds.value.replace(/\r\n?/g, '\n').trim().slice(0, Progress.GAME_DESC_MAX);
      if (g.imp) {   // an imported game: in its own store
        const pl = Progress.current(), list = importsOf(pl), x = list.find(y => y.id === g.id);
        if (x) { x.nm = nmv; x.ds = dsv; g.nm = nmv; g.ds = dsv; importsSave(pl, list); }
      } else Progress.setGameInfo(Progress.current(), g.id, { nm: nmv, ds: dsv });
      close(); after();
    };
  }

  /** 🗑 — delete a game, finished or not (asked first: it can't be brought back). */
  function delBtn(el, g) {
    const del = h(`<button class="icon-btn small" data-del>🗑</button>`);
    del.setAttribute('aria-label', T.t('gamesDelete'));
    del.onclick = () => UI.confirm(T.t('gamesDeleteAsk'), T.t('gamesDelete'), () => {
      const pl = Progress.current();
      if (g.imp) importsSave(pl, importsOf(pl).filter(x => x.id !== g.id)); else Progress.deleteGame(pl, g.id);
      levelsSave(pl, g.id, null); mistakesSave(pl, g.id, null);   // its level and mistakes go too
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
    if (g.imp) return g.pgn + '\n';   // an imported game — as it came
    let s = ChessCore.parseFEN(GameController.START);
    const sans = [];
    for (const u of Progress.gameMoves(g)) { const m = ChessCore.findMove(s, u); if (!m) break; sans.push(GameController.san(s, m)); s = ChessCore.make(s, m); }
    const d = new Date(g.t0), p2 = x => String(x).padStart(2, '0');
    const date = x => `${x.getFullYear()}.${p2(x.getMonth() + 1)}.${p2(x.getDate())}`, time = x => `${p2(x.getHours())}:${p2(x.getMinutes())}:${p2(x.getSeconds())}`;
    const udate = `${d.getUTCFullYear()}.${p2(d.getUTCMonth() + 1)}.${p2(d.getUTCDate())}`, utime = `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
    const far = outer(g);   // played elsewhere: whom with as written, both people; with Maia — a program, her level
    const me = pl.name || T.t('gameYou'), maia = far ? g.op || '?' : `Maia ${g.e}`, mine = g.c === 'w';
    const result = !g.res ? '*' : g.res === 'draw' ? '1/2-1/2' : (g.res === 'win') === mine ? '1-0' : '0-1';
    const TERM = { resign: 'Resignation', mate: 'Checkmate', stalemate: 'Stalemate', repetition: 'Threefold repetition', fifty: 'Fifty-move rule', material: 'Insufficient material',
      time: 'Time forfeit', agreed: 'Draw agreed' };
    // played on Lichess, on Chess.com: the game there
    const site = !far ? '' : /^lichess:/.test(g.src || '') ? `https://lichess.org/${g.src.slice(8)}` : /^chesscom:/.test(g.src || '') ? `https://www.chess.com/game/${g.src.slice(9).replace(':', '/')}` : '';
    const tag = (k, v) => `[${k} "${String(v).replace(/["\\]/g, '')}"]`;
    const side = (c, k) => (c === g.c ? k.me : k.maia);
    const head = [
      tag('Event', g.nm || `${T.t('appName')}: ${vsLabel(g)}`), tag('Site', site || 'https://wisecatchess.com'), tag('Date', date(d)), tag('Round', '-'),
      tag('White', mine ? me : maia), tag('Black', mine ? maia : me), tag('Result', result),
      tag('WhiteElo', side('w', far ? { me: g.ye || '', maia: g.oe || '' } : { me: g.me || '', maia: g.e })), tag('BlackElo', side('b', far ? { me: g.ye || '', maia: g.oe || '' } : { me: g.me || '', maia: g.e })),
      tag('WhiteType', side('w', { me: 'human', maia: far ? 'human' : 'program' })), tag('BlackType', side('b', { me: 'human', maia: far ? 'human' : 'program' })),
      tag('UTCDate', udate), tag('UTCTime', utime), tag('StartTime', time(d)), tag('TimeControl', '-'),
      tag('Termination', g.res ? (g.why === 'resign' ? 'Resignation' : g.why === 'time' ? 'Time forfeit' : 'Normal') : 'Unterminated'),
      ...(g.res ? [tag('EndReason', TERM[g.why] || g.why)] : []), tag('PlyCount', sans.length),
      tag('Annotator', far ? 'wisecatchess.com' : 'Maia-3 (CSSLab) · wisecatchess.com'),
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
    if (g.imp) return `${safe(g.nm) ? safe(g.nm) + ' - ' : ''}${safe(g.W) || 'White'} vs ${safe(g.B) || 'Black'} ${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}.pgn`;
    const who = safe(pl.name) || 'player';
    const opp = outer(g) ? safe(g.op) || 'opponent' : `Maia ${g.e}`;
    const [w, b] = g.c === 'w' ? [who, opp] : [opp, who];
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
  App.screen('analysis', analysisScreen);
  App.screen('game', gameScreen, end);
  App.screen('gameview', viewScreen, endView);
  App.game = { MK_V, levelLine, relevel, now: () => g, pgn: pgnOf, fileName: fileOf, allPgn, allFileName: allFileOf, myLevel, levelsOf, LEVELS_KEY, MISTAKES_KEY, mistakesOf, sfFor, SF_KEY, IMPORTS_KEY, importsOf, readPgn, recOf,
    openPgn: () => { wantOpen = true; App.go('analysis'); },
    // «Анализ партии»: the page as it is — the ways in are on it (a file is only one of them: no picker by itself)
    openAnalysis: () => { wantOpen = false; App.go('analysis'); } };
})();
