/* app/mistakes.js — «Ошибки»: the child's own mistakes from their games («Мои игры»), to play again (comes with the games'
   code: app.js GAME_FILES — it needs Stockfish, game/engines.js).

   The book (in the progress — the player's mbook, synced with the account, with v143; the analysis itself stays on the
   device; till v142 it was localStorage MKBOOK_KEY — moved into the progress when first read): every mistake of our
   themes the analysis of a game finds (app/game.js «Анализировать» → level/mistakes.js) goes in at once (not «без
   темы», not «не ошибка на нашем уровне» — this book is the themes) — [{ id: gameId:ply, gid, ply, fen0 — the
   position before the opponent's last move (null: the
   child's first move of the game), opp — that move, fen — the position before the mistake, uci — the mistake,
   cls — its class (how bad: what a good move must beat), theme, col, alts — the good answers, lv — the level of the
   analysis, t; and how it went: n — times played, ok — solved without a slip, s — the last result, last }]
   (Progress.setMistakeBook: cleaned, newest first, up to Progress.MBOOK_MAX).
   lrn — how well it is learned: solved at once lrn times in a row). A game analysed again — its mistakes replaced (how
   each went kept); a game deleted — its mistakes go too. Games analysed before the book existed come in when the page
   opens (from the analysis kept, MISTAKES_KEY).

   The page ('mistakes'): «Играть мои ошибки» (the volumes switched on; an ordinary button — the big one is the main
   Solve's alone), then a volume for each of our themes (level/mistakes.js order) and «без темы» — each with a switch
   «В уроках» (v162, Progress.setMkOn: what the lessons and «Играть мои ошибки» take; none on by default — then no
   mistakes there, whatever the share); under them, apart, «не нашего уровня» and «Обжалованные» (no switch). A volume ('mktheme') — its mistakes to look through (as an
   opening): the list (the move played, the good answers, how well learned), the one picked on the board (the position
   before the mistake: the move played — a red arrow, the good answers — green ones), and «Играть эту тему».
   Playing ('mkplay'), inside the lesson of the puzzles (the same 40 stars, the same points: at once — 2, one slip — 1,
   the arrows — 0; Progress.recordMistake; no rating; into the history — k 'm'): the opponent's last move, then the child's turn. Not
   one right answer: the move is judged by Stockfish — a good move is two classes better than the mistake was
   (level/mistakes.js goodTo), a mate always. Two hearts: a wrong move — the heart, the grey think-pause (as in the
   puzzles); both gone — the arrows of all the good answers, and one of them to play. Which one next: at random, by
   weight — 1 for one not learned, solved at once — one third of it (1 → 1/3 → 1/9 …, lrn up), anything else — back to 1
   (lrn 0); never the one just played. */
(function () {
  const { h, esc, $ } = UI;
  const T = Texts;
  const MKBOOK_KEY = 'chesswisecat.mistakebook.v1';
  const LIVES = 2;
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const COL = c => `var(--mk-${['r', 'y', 'n', 'g', 'i'].includes(c) ? c : 'y'})`;   // the skin's, as the game viewer (styles.css --mk-…)

  /** Where a mistake came from: «Из партии с Майей 800, 27 дек.» — or, a game the child played elsewhere («В мои
      игры», Progress.isOuterGame), «Из партии с <the opponent>, …»; a game with its own name (✏️, `nm`) — by the name,
      as the list of games (v163): «Из партии «Турнир в школе», …». */
  function fromText(pl, it, fmt) {
    const g = (pl.games || []).find(x => x.id === it.gid);
    if (!g) return '';
    const d = fmt(new Date(g.t0));
    return g.nm ? T.t('mkFromNamed', g.nm, d) : Progress.isOuterGame(g) ? T.t('mkFromImp', g.op || T.t('outerOpp'), d) : T.t('mkFrom', g.e, d);
  }
  /** At which level a mistake is one (v157, said outright): found at — «уровень 800»; «не ошибка на нашем уровне» — from
      which level it is one («ошибка с уровня 1200»; none — «не ошибка и на 2600»). */
  const lvText = it => (it.theme === 10 ? T.t('mkAppealedNote') : it.theme === 7 ? (it.ulv ? T.t('mkUpLevel', it.ulv) : T.t('mkUpNone')) : it.lv ? T.t('mkAtLevel', it.lv) : '');
  const fromLv = (pl, it, fmt) => [fromText(pl, it, fmt), lvText(it)].filter(Boolean).join(' · ');

  /* ---------- the book ---------- */
  /** The player's book by id (copies: changed, then kept by keep()); the one of this device till v142 — moved in once. */
  function bookOf(pl) {
    if (!pl.mbook) {
      let local = null;
      try { local = (JSON.parse(localStorage.getItem(MKBOOK_KEY) || '{}') || {})[pl.id]; } catch (e) { /* none */ }
      if (local && Object.keys(local).length) {
        Progress.setMistakeBook(pl, Object.values(local));
        try { const a = JSON.parse(localStorage.getItem(MKBOOK_KEY) || '{}') || {}; delete a[pl.id]; localStorage.setItem(MKBOOK_KEY, JSON.stringify(a)); } catch (e) { /* kept */ }
      }
    }
    const o = {};
    for (const it of pl.mbook || []) o[it.id] = Object.assign({}, it, { alts: (it.alts || []).slice() });
    return o;
  }
  const keep = (pl, o) => Progress.setMistakeBook(pl, Object.values(o));
  // the mistakes of our themes, in the order of the list (level/mistakes.js ORDER: 8 — a blunder, 0…5 — activity,
  // poor development, a hanging piece, a tactic, a mate, 11 — the reply missed), and «без темы» (6) after them — since
  // v162 a volume like the others (a switch too; v156–161 it was apart); apart — «не ошибка на нашем уровне» (7): kept,
  // a folder under the themes, to look at or play there, not in «Играть мои ошибки», not in the lessons, not counted on
  // the tile; idle ones (9) — not kept; and (v159) «Обжалованные» (10): an appeal won — Stockfish, looking longer, says
  // the move is not a mistake at all; only to look at (nothing to play), kept through a new analysis of the game
  const ORDER = [8, 0, 1, 2, 3, 4, 5, 11], MAIN = ORDER.concat(6), ASIDE = [7, 10];
  const main = th => MAIN.includes(th), kept = th => main(th) || ASIDE.includes(th);
  /** A volume's name: a theme's, or a folder's (mkAsideNames: «без темы», «не нашего уровня», «Обжалованные»). */
  const volName = th => ([6, 7, 10].includes(th) ? T.t('mkAsideNames')[[6, 7, 10].indexOf(th)] : T.t('mkThemes')[th]);
  // a move in words, with the pieces' figurines (as the game viewer: ♘xh4)
  const FIG = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' };
  const sanOf = (state, u) => {
    const m = ChessCore.findMove(state, u); if (!m) return u;
    return GameController.san(state, m).replace(/^[KQRBN]/, c => FIG[c]).replace(/=([QRBN])/, (_, c) => '=' + FIG[c]);
  };
  const allOf = pl => Object.values(bookOf(pl)).filter(it => kept(it.theme));
  /** The book's mistakes of the main volumes — our themes and «без темы» (the folders apart not: allOf). */
  const itemsOf = pl => allOf(pl).filter(it => main(it.theme));
  /** Those the lessons and «Играть мои ошибки» take: of the volumes switched on (v162, Progress.mkOn). */
  const onItems = pl => { const on = Progress.mkOn(pl); return allOf(pl).filter(it => on.includes(it.theme)); };

  /** A game's mistakes into the book (those of an earlier analysis of it replaced; how each went — kept). */
  function addGame(pl, rec, x, lv, v = App.game.MK_V) {
    const mine = bookOf(pl);
    const old = {};
    for (const [id, it] of Object.entries(mine)) if (it.gid === rec.id) { old[id] = it; delete mine[id]; }
    const ms = String(rec.m || '').split(' ').filter(Boolean), fens = [START];
    let s = ChessCore.parseFEN(START);
    for (const u of ms) { const m = ChessCore.findMove(s, u); if (!m) break; s = ChessCore.make(s, m); fens.push(ChessCore.toFEN(s)); }
    for (const e of x) {
      if (e.ply >= fens.length - 1 || !kept(e.theme)) continue;
      const id = `${rec.id}:${e.ply}`, was = old[id] || {};
      const appealed = was.theme === 10 && was.uci === e.uci;   // an appeal won stays won
      mine[id] = { id, gid: rec.id, ply: e.ply, fen0: e.ply ? fens[e.ply - 1] : null, opp: e.ply ? ms[e.ply - 1] : null, fen: fens[e.ply],
        uci: e.uci, cls: e.cls, theme: appealed ? 10 : e.theme, col: e.col, alts: e.alts.map(a => a.uci), lv, t: was.t || Date.now(),
        n: was.n || 0, ok: was.ok || 0, lrn: was.lrn || 0, s: was.s || null, last: was.last || 0,
        v, ulv: !appealed && e.theme === 7 && e.up ? e.up.lv || null : undefined };   // the analysis's version; from which level it is one
    }
    keep(pl, mine);
  }
  function removeGame(pl, gid) {
    const mine = bookOf(pl), ids = Object.keys(mine).filter(id => mine[id].gid === gid);
    if (!ids.length) return;
    for (const id of ids) delete mine[id];
    keep(pl, mine);
  }
  /** Games analysed before the book: their mistakes in (once — a game already there is not touched). */
  function importOld(pl) {
    const have = new Set(allOf(pl).map(it => it.gid));
    for (const g of pl.games || []) {
      if (have.has(g.id)) continue;
      const r = App.game.mistakesOf(pl, g.id);
      if (r && r.x && r.v === App.game.MK_V && r.x.some(e => kept(e.theme))) addGame(pl, g, r.x, r.lv, r.v);   // by today's rules only
    }
  }
  /** How it went: at once — one step more learned (its weight a third), else back to not learned (weight 1). */
  function record(pl, id, kind) {
    const mine = bookOf(pl), it = mine[id]; if (!it) return;
    it.n++; it.last = Date.now(); it.s = kind;
    if (kind === 'clean') { it.ok++; it.lrn = (it.lrn || 0) + 1; } else it.lrn = 0;
    keep(pl, mine);
  }
  /** «Апеллировать»: Stockfish looks longer at the position (CONFIG.game.appealMs: half the whole position, half the
      move of the game against Stockfish's best, side by side — Engines.deep) → { loss (win % lost), mistake }. Not a
      mistake — the move is Stockfish's best, or it loses too little to be one (level/mistakes.js: goodTo of its class
      is null, as the analysis decides). */
  async function appealOf(it) {
    const M = await Engines.mistakes(), half = { ms: Math.round(CONFIG.game.appealMs / 2), depth: 40 };
    const c = it.fen.split(' ')[1] === 'b' ? 'b' : 'w';
    const top = await Engines.analyse(it.fen, half);
    if (top.best === it.uci) return { loss: 0, mistake: false };
    const d = await Engines.deep(it.fen, [...new Set([it.uci, top.best].filter(Boolean))], half);
    let after = d.get(it.uci);
    if (!after) {   // no exact line of the move (a mate, say): the position after it, on its own
      const st = ChessCore.parseFEN(it.fen), m = ChessCore.findMove(st, it.uci);
      after = (await Engines.analyse(ChessCore.toFEN(ChessCore.make(st, m)), half)).score;
    }
    const ref = (top.best && d.get(top.best)) || top.score;
    const loss = M.lossOf(ref, after, c);
    return { loss, mistake: M.goodTo(M.classOf(loss)) != null };
  }
  /** An appeal won: the move goes to the folder «Обжалованные» (theme 10) — not played, not counted; a new
      «Анализировать» of the game keeps it there (addGame). */
  function dismiss(pl, id) {
    const mine = bookOf(pl), it = mine[id]; if (!it) return;
    it.theme = 10; delete it.ulv;
    keep(pl, mine);
  }
  const weight = it => Math.pow(3, -(it.lrn || 0));
  /** The next one: at random by weight (1, 1/3, 1/9 … by how well learned), never the one just played. */
  function pick(items, lastId) {
    const pool = items.length > 1 ? items.filter(it => it.id !== lastId) : items;
    let r = Math.random() * pool.reduce((a, it) => a + weight(it), 0);
    for (const it of pool) { r -= weight(it); if (r <= 0) return it; }
    return pool[pool.length - 1] || null;
  }
  /** How well learned, in dots: ●●○○○ (solved at once n times in a row; more than 5 — still 5). */
  /** How a mistake stands: 'new' — not tried yet (grey), 'bad' — tried, and the last time not solved at once (red: work
      to do here), 'ok' — solved at once lrn times in a row (the dots). */
  const stateOf = it => (!it.n ? 'new' : !it.lrn ? 'bad' : 'ok');
  const lvDots = it => {
    const st = stateOf(it), n = it.lrn || 0;
    const words = st === 'new' ? T.t('mkNotTried') : st === 'bad' ? T.t('mkNotYet') : T.t('mkLearn', n);
    return `<span class="mklv ${st}" title="${esc(words)}">${'●'.repeat(Math.min(5, n))}${'○'.repeat(Math.max(0, 5 - n))}`
      + `${st === 'ok' ? '' : ` <em>${esc(words)}</em>`}</span>`;
  };
  /** «исправлено 2 из 7 · не получилось 3» — the red part only when there is one. */
  const countText = its => T.t('mkVolCount', its.filter(it => it.lrn).length, its.length);
  const badCount = its => its.filter(it => stateOf(it) === 'bad').length;

  /* ---------- the page: all, then the volumes by theme ---------- */
  /** The switch «В уроках» of a main volume (v162): on — its mistakes go into the lessons and «Играть мои ошибки». */
  function onSwitch(pl, th, onChange) {
    const sw = h(`<button type="button" class="mksw" role="switch" data-sw="${th}"><span class="knob" aria-hidden="true"></span><em></em></button>`);
    const show = () => { const on = Progress.mkOn(pl).includes(th); sw.setAttribute('aria-checked', on); sw.classList.toggle('on', on); };
    sw.querySelector('em').textContent = T.t('mkOnLabel');
    sw.setAttribute('aria-label', `${T.t('mkOnLabel')}: ${volName(th)}`);
    sw.onclick = e => { e.stopPropagation(); Progress.setMkOn(pl, th, !Progress.mkOn(pl).includes(th)); show(); if (onChange) onChange(); };
    show();
    return sw;
  }
  function pageScreen() {
    const pl = Progress.current();
    importOld(pl);
    const items = itemsOf(pl), aside = allOf(pl).filter(it => ASIDE.includes(it.theme));
    const el = h(`<section class="page mkpage"><h1></h1>
      <div class="mkall"><button class="btn" data-all></button><small class="muted"></small></div>
      <p class="muted mkonline" hidden></p>
      <div class="mklvbox"></div>
      <div class="mkvols"></div>
      <div class="mkaside" hidden><h2 class="mkaside-h"></h2><p class="muted mkaside-p"></p><div class="mkvols"></div></div></section>`);
    el.querySelector('h1').textContent = T.t('mkSection');
    el.querySelector('.mklvbox').append(App.game.levelLine(() => App.go('mistakes')));   // «Ошибки ищем на уровне …» (app/game.js)
    const all = el.querySelector('[data-all]');
    all.textContent = `▶ ${T.t('mkPlayAll')}`;
    if (!items.length && !aside.length) {
      all.disabled = true; el.querySelector('.mkall small').textContent = T.t('mkNoneYet');
      el.append(h(`<p class="card mkempty">${esc(T.t('mkEmpty'))}</p>`));
      return el;
    }
    // «Играть мои ошибки» — the volumes switched on; none on — how to; the share of the lessons beside
    all.onclick = () => { UI.sound.unlock(); start(null); };
    const showAll = () => {
      const on = onItems(pl), small = el.querySelector('.mkall small'), line = el.querySelector('.mkonline');
      all.disabled = !on.length;
      small.textContent = on.length ? T.t('mkCount', on.length, on.filter(it => it.lrn).length) : items.length ? T.t('mkOnNone') : T.t('mkNoneYet');
      line.hidden = !Progress.mkOn(pl).length || !items.length;
      line.textContent = Progress.mkShareOf(pl) > 0 ? T.t('mkOnShare', Progress.mkShareOf(pl)) : T.t('mkOnShare0');
    };
    showAll();
    const vols = el.querySelector('.mkvols');
    // the aside folders: under the themes, apart — their own heading, «not in Играть мои ошибки», a quieter look
    if (aside.length) {
      const box = el.querySelector('.mkaside');
      box.hidden = false;
      box.querySelector('h2').textContent = T.t('mkAside');
      box.querySelector('p').textContent = T.t('mkAsideHint');
    }
    // a volume: a card to open (its name, how it goes, the bar); a main one — with its switch «В уроках» under it
    MAIN.concat(ASIDE).forEach(th => {
      const name = volName(th), its = (ASIDE.includes(th) ? aside : items).filter(it => it.theme === th); if (!its.length) return;
      const ok = its.filter(it => it.lrn).length;
      const bad = badCount(its);
      const b = h(`<div class="card mkvol" data-theme="${th}"><button type="button" class="mkvol-open"><b></b><small></small><span class="bar"><i style="width:${Math.round(ok / its.length * 100)}%"></i><i class="bad" style="width:${Math.round(bad / its.length * 100)}%"></i></span></button></div>`);
      b.querySelector('b').textContent = name;
      b.querySelector('small').textContent = th === 10 ? T.t('mkAppealedSub', its.length) : countText(its);
      if (th === 10) b.querySelector('.bar').remove();
      if (bad) b.querySelector('small').append(' · ', h(`<span class="mkbad">${esc(T.t('mkBadCount', bad))}</span>`));
      b.querySelector('.mkvol-open').onclick = () => App.go('mktheme', th);
      if (ASIDE.includes(th)) { b.classList.add('aside'); el.querySelector('.mkaside .mkvols').append(b); return; }
      b.append(onSwitch(pl, th, () => { b.classList.toggle('off', !Progress.mkOn(pl).includes(th)); showAll(); }));
      b.classList.toggle('off', !Progress.mkOn(pl).includes(th));
      vols.append(b);
    });
    return el;
  }

  /* ---------- a volume: its mistakes to look through, and «Играть эту тему» ---------- */
  let look = null;   // the board of the volume's page
  function themeScreen(th) {
    const pl = Progress.current();
    // «не нашего уровня» (v162): by the level it is a mistake from — the lowest first, none (not one even at 2600) last
    const upOf = it => (it.ulv ? it.ulv : Infinity);
    const items = allOf(pl).filter(it => it.theme === th)
      .sort((a, b) => (th === 7 ? upOf(a) - upOf(b) : 0) || b.t - a.t || a.ply - b.ply);
    const el = h(`<section class="page mktheme"><button class="linkbtn mkback" data-back></button><h1></h1>
      <div class="mkall"><button class="btn" data-play></button><small class="muted"></small></div>
      <div class="mklook"><div class="mkboard"><div id="board"></div><p class="mkcap muted"></p>
        <div class="mkacts"><a class="mkli" target="_blank" rel="noopener"></a><button class="btn small ghost" data-reply></button><button class="btn small ghost" data-appeal></button></div>
        <p class="mkappres" hidden></p></div><div class="card mklist"></div></div></section>`);
    el.querySelector('[data-back]').textContent = `← ${T.t('mkSection')}`;
    el.querySelector('[data-back]').onclick = () => App.go('mistakes');
    el.querySelector('h1').textContent = volName(th) || '';
    const play = el.querySelector('[data-play]');
    play.textContent = `▶ ${T.t('mkPlayTheme')}`;
    play.disabled = !items.length || th === 10;   // «Обжалованные» — not mistakes: nothing to play
    play.hidden = th === 10;
    play.onclick = () => { UI.sound.unlock(); start(th); };
    el.querySelector('.mkall small').textContent = th === 10 ? T.t('mkAppealedSub', items.length) : countText(items);
    if (badCount(items)) el.querySelector('.mkall small').append(' · ', h(`<span class="mkbad">${esc(T.t('mkBadCount', badCount(items)))}</span>`));
    if (main(th)) el.querySelector('.mkall').append(onSwitch(pl, th));   // «В уроках» here too
    look = new BoardController(el.querySelector('#board'));
    const list = el.querySelector('.mklist'), cap = el.querySelector('.mkcap');
    const li = el.querySelector('.mkli'), appeal = el.querySelector('[data-appeal]'), res = el.querySelector('.mkappres');
    const reply = el.querySelector('[data-reply]'), replies = new Map();   // item id → { best: Stockfish's reply (uci | null), only }
    let shown = null, replyOn = false;
    const df = new Intl.DateTimeFormat(T.locale(), { day: 'numeric', month: 'short' });
    const show = it => {
      const st = ChessCore.parseFEN(it.fen), mv = ChessCore.findMove(st, it.uci);
      look.setPosition(st, st.turn); look.setLastMove(null);
      if (mv) look.showArrow(mv.from, mv.to, 'bad');
      replyOn = false; reply.disabled = false; reply.textContent = `👀 ${T.t('mkReply')}`;
      for (const u of it.alts) { const m = ChessCore.findMove(st, u); if (m) look.showArrow(m.from, m.to, 'alt'); }
      cap.textContent = T.t('mkLookCap');
      list.querySelectorAll('.mkitem').forEach(r => r.classList.toggle('on', r.dataset.id === it.id));
      // the position on Lichess's analysis board (from the side that moved), as the game viewer
      li.href = `https://lichess.org/analysis/standard/${encodeURI(it.fen.replace(/ /g, '_'))}?color=${st.turn === 'w' ? 'white' : 'black'}`;
      li.textContent = `♞ ${T.t('gvLichess')} ↗`;
      // «Апеллировать»: in every folder but «Обжалованные» (v160: «не нашего уровня» too — won, it goes to «Обжалованные»)
      shown = it;
      appeal.hidden = it.theme === 10; appeal.disabled = false; appeal.textContent = `⚖️ ${T.t('mkAppeal')}`;
      res.hidden = true; res.className = 'mkappres';
    };
    // «Лучший ответ соперника»: the position after the mistake, the mistake as the last move — still its red arrow (the
    // reply is to it), Stockfish's best reply — a neutral arrow (v163: theirs, not a move for us); far above the rest
    // (level/mistakes.js onlyReply, as «недооценили ответ соперника») — «!» on it and in the caption; again — back
    reply.onclick = async () => {
      const it = shown; if (!it) return;
      if (replyOn) { show(it); return; }
      const st = ChessCore.parseFEN(it.fen), mv = ChessCore.findMove(st, it.uci); if (!mv) return;
      const after = ChessCore.make(st, mv);
      if (!replies.has(it.id)) {
        reply.disabled = true; reply.textContent = `⏳ ${T.t('mkReplyThinking')}`;
        let best = null, only = false;
        try {
          const [M, r] = await Promise.all([Engines.mistakes(), Engines.top(ChessCore.toFEN(after), 2)]);
          best = r.length ? r[0].uci : null; only = M.onlyReply(r, after.turn);
        } catch (e) {
          console.warn('mistakes: reply (two best)', e);
          try { best = (await Engines.analyse(ChessCore.toFEN(after))).best; } catch (e2) { console.warn('mistakes: reply', e2); }
        }
        replies.set(it.id, { best, only });
        if (shown !== it || !el.isConnected) return;
      }
      const { best, only } = replies.get(it.id), rm = best && ChessCore.findMove(after, best);
      look.setPosition(after, st.turn); look.setLastMove(mv);
      look.showArrow(mv.from, mv.to, 'bad');
      if (rm) { look.showArrow(rm.from, rm.to, 'reply'); if (only) look.showGlyph(rm.to, '!', 'reply'); }
      const no = k => `${Math.floor(k / 2) + 1}${k % 2 ? '…' : '.'}`;
      cap.textContent = rm ? T.t('mkReplyCap', no(it.ply) + sanOf(st, it.uci), no(it.ply + 1) + sanOf(after, best) + (only ? '!' : '')) : T.t('mkReplyNone');
      replyOn = true; reply.disabled = false; reply.textContent = `↩ ${T.t('mkReplyBack')}`;
    };
    appeal.onclick = async () => {
      const it = shown; if (!it) return;
      appeal.disabled = true; appeal.textContent = `⏳ ${T.t('mkAppealing', Math.round(CONFIG.game.appealMs / 1000))}`;
      res.hidden = true;
      let v;
      try { v = await appealOf(it); } catch (e) { console.warn('mistakes: appeal', e); v = null; }
      if (shown !== it || !el.isConnected) return;
      appeal.textContent = `⚖️ ${T.t('mkAppeal')}`;
      res.hidden = false;
      if (!v) { appeal.disabled = false; res.className = 'mkappres bad'; res.textContent = T.t('mkAppealFail'); return; }
      const p = Math.round(v.loss);
      if (!v.mistake) {
        dismiss(Progress.current(), it.id); it.theme = 10;
        res.className = 'mkappres ok'; res.textContent = T.t('mkAppealWon', p, volName(10));
        appeal.hidden = true;
        const row = list.querySelector(`.mkitem[data-id="${CSS.escape(it.id)}"]`);
        if (row) row.classList.add('gone');
      } else { res.className = 'mkappres bad'; res.textContent = T.t('mkAppealLost', p); }
    };
    let group = null;
    for (const it of items) {
      // «не нашего уровня»: a heading where the level changes — «Ошибки с уровня 1200» …, «Выше 2600 — непонятные»
      if (th === 7 && upOf(it) !== group) {
        group = upOf(it);
        list.append(h(`<h3 class="mkgroup">${esc(group === Infinity ? T.t('mkUpHeadNone') : T.t('mkUpHead', group))}</h3>`));
      }
      const st = ChessCore.parseFEN(it.fen);
      const no = `${Math.floor(it.ply / 2) + 1}${it.ply % 2 ? '…' : '.'}`, mark = ['', '', '?!', '?!', '?', '?', '??'][it.cls] || '?';
      const row = h(`<button class="mkitem" data-id="${esc(it.id)}"><span class="mkmv"><b></b><i></i></span><span class="mkgood"></span><small></small>${it.theme === 10 ? '' : lvDots(it)}</button>`);
      row.querySelector('.mkmv b').textContent = `${no}${sanOf(st, it.uci)}`;
      row.querySelector('.mkmv i').textContent = mark;
      row.querySelector('.mkmv i').style.color = COL(it.col);
      row.querySelector('.mkgood').textContent = it.alts.length ? `${T.t('mkBetter')}: ${it.alts.map(u => sanOf(st, u)).join(', ')}` : '';
      row.querySelector('small').textContent = fromLv(pl, it, d => df.format(d));
      row.onclick = () => show(it);
      list.append(row);
    }
    if (items.length) show(items[0]); else look.setPosition(ChessCore.parseFEN(START), 'w');
    return el;
  }
  function themeLeave() { if (look) { look.destroy(); look = null; } }

  /* ---------- playing ---------- */
  let session = null;   // { theme, board, it, lastId, M (level/mistakes.js), timers, lesson? }
  // lesson — a mistake played inside the main lesson (app/play.js, the player's share): its board and screen are the
  // lesson's; { onNext } — the lesson's next card; the board is not ours to destroy
  let lastInLesson = null;   // the last mistake played in lessons: not twice in a row
  /** One mistake as a card of the main lesson, on its board: false — none to play (the lesson plays something else). */
  function inLesson(board, onNext) {
    const pl = Progress.current();
    if (!onItems(pl).length) return false;   // the volumes switched on only (v162)
    end();
    session = { theme: null, board, it: null, lastId: lastInLesson, M: null, timers: new Set(), lesson: { onNext } };
    say(T.t('mkPrep'));
    const s = session;
    Engines.mistakes().then(M => { if (session === s) { s.M = M; next(); } }, e => { console.warn('mistakes:', e); if (session === s) { end(); onNext(); } });
    return true;
  }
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
    if (session.board) {
      session.board.setInteractive(null); session.board.onAttempt = () => {};
      if (session.lesson) { session.board.clearHints(); session.board.clearGlyphs(); } else session.board.destroy();
    }
    const from = $('.mkfrom'); if (session.lesson && from) from.hidden = true;
    if (!session.lesson) { const pl = Progress.current(); if (pl) Progress.markBusy(pl.id, false); }
    session = null;
  }
  const later = (ms, fn) => { const s = session; const t = setTimeout(() => { if (session === s) { s.timers.delete(t); fn(); } }, ms); s.timers.add(t); };
  function say(text) { const b = $('#say'); if (!b) return; b.textContent = text; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
  function hearts(left, animate) {
    const el = $('.hearts'); if (!el) return;
    el.innerHTML = Array.from({ length: LIVES }, (_, i) => UI.heart(i < left ? 'full' : 'lost')).join('');
    if (animate) { const s = el.querySelectorAll('svg')[left]; if (s) s.classList.add('lose'); }
  }
  // Stockfish as the analysis asked it (app/game.js sfFor: kept on this device) — the same judgement of a position
  const sf = fen => (App.game && App.game.sfFor ? App.game.sfFor(fen) : Engines.analyse(fen));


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
    el.querySelector('[data-quit]').onclick = () => (session && session.theme != null ? App.go('mktheme', session.theme) : App.go('mistakes'));
    session.board = new BoardController(el.querySelector('#board'));
    say(T.t('mkPrep'));
    return el;
  }

  /** The header: the lesson (as the puzzles: «Урок N», ⭐ points of the goal). */
  function lessonBar(L) {
    const GOAL = CONFIG.lessonGoal;
    $('.ptxt b').textContent = T.t('lessonN', L.num);
    $('.ptxt span').textContent = T.t('ofGoal', Math.min(L.pts, GOAL), GOAL);
    $('.ptrack .bar i').style.width = Math.round(Math.min(1, L.pts / GOAL) * 100) + '%';
  }
  function next() {
    const pl = Progress.current(), s = session;
    const items = s.theme == null ? onItems(pl) : allOf(pl).filter(it => it.theme === s.theme);   // all — the volumes switched on
    const it = s.it = pick(items, s.lastId);
    $('#sheet').hidden = true;
    if (!it) { say(T.t('mkEmpty')); return; }
    s.lastId = it.id; s.left = LIVES; s.slips = 0; s.guided = false; s.phase = 'intro';
    if (s.lesson) lastInLesson = it.id;
    $('#tools') && ($('#tools').hidden = false);
    const from = $('.mkfrom'); if (from) from.hidden = false;
    const hs = $('.hearts'); if (hs) hs.hidden = false;
    s.board.clearHints(); s.board.clearGlyphs();
    lessonBar(Progress.lessonOf(pl));   // the lesson of the puzzles: the same 40 stars
    $('.mkfrom b').textContent = it.theme === 6 ? volName(6) : T.t('mkThemes')[it.theme];
    $('.mkfrom span').textContent = fromLv(pl, it, d => d.toLocaleDateString(T.locale(), { day: 'numeric', month: 'short' }));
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
    // a good answer shown with the mistake (its arrows, «Лучше было: …») — always right, whatever Stockfish says now
    // (its judgements jitter between runs); a mate — too; else Stockfish judges it: its best move, or a move that
    // loses no more than a good answer may (two classes better than the mistake)
    if (status === 'mate' || it.alts.includes(u)) good = true;
    else {
      try {
        const [ref, after] = await Promise.all([s.ref, sf(ChessCore.toFEN(s.board.state))]);
        good = u === ref.best || s.M.lossOf(ref.score, after.score, s.player) <= s.M.goodTo(it.cls);
      } catch (e) { console.warn('mistakes:', e); good = false; }   // no Stockfish: only the answers kept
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

  /** Solved (or shown): the points into the lesson (2 / 1 / 0), how it went into the book; the stars, the move of the
      game and the other good answers (their arrows); «Дальше» — or the lesson's summary when the 40 are reached. */
  function done(kind, u) {
    const s = session, it = s.it, pl = Progress.current();
    s.phase = 'done'; s.board.setInteractive(null);
    record(pl, it.id, kind);
    const st0 = ChessCore.parseFEN(it.fen), label = `${Math.floor(it.ply / 2) + 1}${it.ply % 2 ? '…' : '.'}${GameController.san(st0, ChessCore.findMove(st0, it.uci))}`;
    const rec = Progress.recordMistake(pl, { id: it.id, fen: it.fen, theme: it.theme, move: label }, { mistakes: kind === 'mistakes' ? 1 : 0, guided: kind === 'shown' });
    lessonBar(rec.lesson);
    if (kind !== 'shown') { UI.sound.win(); UI.confetti(kind === 'clean' ? 90 : 40); }
    say(rec.lessonDone ? T.cat.lessonDone() : kind === 'shown' ? T.t('mkShownDone') : T.cat.done(kind));
    // the other good answers too: as arrows, and named; the move found — «!»; the move of the game — a red arrow with
    // its mark (?! ? ??, by how bad it was: level/mistakes.js MARKS)
    const st = ChessCore.parseFEN(it.fen), others = it.alts.filter(a => a !== u);
    s.board.clearHints(); s.board.clearGlyphs();
    for (const a of others) { const m = ChessCore.findMove(st, a); if (m) s.board.showArrow(m.from, m.to, 'alt'); }
    const mine = ChessCore.findMove(st, u), was = ChessCore.findMove(st, it.uci);
    if (was) s.board.showArrow(was.from, was.to, 'bad');
    if (mine) s.board.showGlyph(mine.to, '!');
    // the colour — how bad it was (as the analysis page: level/annotate.js CLASSES)
    if (was) s.board.showGlyph(was.to, ['', '', '?!', '?!', '?', '?', '??'][it.cls] || '?', `sev${it.cls}`, !!mine && mine.to === was.to);
    const sh = $('#sheet');
    const badge = kind === 'shown' ? '<span class="sprout" aria-hidden="true">🌱</span>' : Array.from({ length: rec.points }, () => UI.star('on')).join('');
    sh.innerHTML = `<div class="res-row"><div class="starrow ${kind}" role="img" aria-label="${esc(kind === 'shown' ? T.t('solutionShown') : '+' + T.points(rec.points))}">${badge}</div>
        <div class="mkres"><b>${esc(T.t('mkWas', sanOf(st, it.uci)))}</b>${others.length ? `<small>${esc(T.t('mkAlso', others.map(a => sanOf(st, a)).join(', ')))}</small>` : ''}</div></div>
      <div class="row2"><button class="btn" data-next>${esc(rec.lessonDone ? T.t('lessonSummary') : T.t('next'))}</button></div>`;
    sh.querySelectorAll('.starrow .on').forEach((x, i) => { x.style.animationDelay = (i * 0.18) + 's'; });
    sh.hidden = false;
    sh.querySelector('[data-next]').onclick = () => {
      if (s.lesson) { end(); return rec.lessonDone ? s.lesson.onNext(rec.lessonDone) : s.lesson.onNext(); }   // the main lesson goes on
      if (!rec.lessonDone) return next();
      end(); App.show('results', Object.assign({ vol: PuzzleSource.getMixed() }, rec.lessonDone)); UI.sound.big(); UI.confetti(150);
    };
    sh.querySelector('[data-next]').focus({ preventScroll: true });
  }

  App.screen('mistakes', pageScreen);
  App.screen('mktheme', themeScreen, themeLeave);
  App.screen('mkplay', playScreen, end);
  App.mistakes = { addGame, removeGame, itemsOf, KEY: MKBOOK_KEY, session: () => session, COL, weight, pick, inLesson, end };
})();
