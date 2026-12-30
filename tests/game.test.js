/* A game with Maia (app/game.js, game/game-controller.js, game/engines.js):
   - the rules a game needs beyond ChessCore: short notation (SAN), the end (mate, stalemate, too few pieces,
     50 moves, three repetitions), winning chances;
   - the flow with stand-in engines: Maia moves first when the child plays Black, the child's move gets Maia's
     share and Stockfish's balance before / after, a big drop marks it ?? on the board, mate ends the game;
   - a stored game continued from its moves;
   - the real thing: the home button → the games (Maia's level — the child's own by default), a new game, Maia
     (Maia-3) answers, the panel shows only the moves (a live game is not judged), every move saved, leave and continue, resign (on the top bar) → finished: PGN (⬇ in the list too, and all in one file), delete; an unfinished game deleted; a finished game viewed (moves, ◀ ▶, keys) and
     analysed — the levels of White and Black (kept on this device only), the child's by all on the list; the child's
     mistakes at the level typed (800 by default), marked and explained;
     the start and the end in the history. */
const { openApp, onePlayer, assert, shot, pkgDir } = require('./helpers');

module.exports = {
  name: 'a game with Maia: rules, flow, the real engines',
  browser: true,
  async run(browser) {
    // Maia comes from the jsDelivr CDN; the tests answer it from node_modules
    const miss = ['maia3-js', 'onnxruntime-web', 'chess.js'].filter(n => !pkgDir(n));
    assert(!miss.length, `npm install first (devDependencies: ${miss.join(', ')})`);
    const p = await openApp(browser, { width: 400, height: 900, storage: onePlayer({ lang: 'ru', rating: 1100 }) });
    // nothing of the game at start: no code, no import map, no requests to the CDN
    const atStart = await p.evaluate(() => [typeof Engines, typeof GameController, !!document.querySelector('script[type="importmap"]'),
      performance.getEntriesByType('resource').filter(r => /jsdelivr|huggingface|vendor\//.test(r.name)).length]);
    assert(atStart.join() === 'undefined,undefined,false,0', 'nothing of the game at start: ' + atStart);
    await p.evaluate(() => App.loadGame());

    const rules = await p.evaluate(() => {
      const G = GameController, F = s => ChessCore.parseFEN(s), M = (s, u) => G.san(s, ChessCore.findMove(s, u));
      const start = F(G.START);
      const knights = F('rnbqkbnr/pppppppp/8/8/3P4/5N2/PPP1PPPP/RNBQKB1R w KQkq - 0 2');   // Nb1 and Nf3 both reach d2
      const castle = F('r3k2r/pppqbppp/2np1n2/4p3/2B1P1b1/2NP1N2/PPPBQPPP/R3K2R w KQkq - 6 8');
      const promo = F('7k/4P3/8/8/8/8/8/K7 w - - 0 1');
      const ep = F('rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3');
      const rooks = F('k7/8/8/8/8/8/4K3/R6R w - - 0 1');
      const san = [M(start, 'e2e4'), M(start, 'g1f3'), M(knights, 'b1d2'), M(castle, 'e1g1'), M(castle, 'e1c1'), M(promo, 'e7e8q'),
        M(ep, 'e5f6'), M(rooks, 'a1d1'), M(F('6k1/5ppp/8/8/8/8/8/K2R4 w - - 0 1'), 'd1d8')];
      const out = (fen, keys) => { const s = F(fen); const o = G.outcome([s], keys || [G.key(s)]); return o ? (o.winner || '-') + ':' + o.reason : 'none'; };
      const r3 = G.key(start);
      return {
        san,
        ends: [out('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3'), out('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'),
          out('8/8/4k3/8/8/2KB4/8/8 w - - 0 1'), out('8/8/4k3/8/8/2KN4/8/8 w - - 0 1'), out('8/8/4bk2/8/8/2KB4/8/8 w - - 0 1'),
          out('8/8/3bk3/8/8/2KB4/8/8 w - - 0 1'), out('8/8/4k3/8/8/2KR4/8/8 w - - 99 80'), out('8/8/4k3/8/8/2KR4/8/8 w - - 100 80'),
          out(G.START, [r3, 'x', r3, 'y', r3]), out(G.START, [r3, 'x', r3])],
        ch: [G.chances({ cp: 0 }), G.chances({ cp: 300 }).toFixed(2), G.chances({ mate: 3, mine: false })],
      };
    });
    assert(rules.san.join() === 'e4,Nf3,Nbd2,O-O,O-O-O,e8=Q+,exf6,Rad1,Rd8#', 'short notation: ' + rules.san.join());
    assert(rules.ends.join() === 'b:mate,-:stalemate,-:material,-:material,-:material,none,none,-:fifty,-:repetition,none', 'the end of a game: ' + rules.ends.join());
    assert(rules.ch[0] === 0 && rules.ch[1] === '0.50' && rules.ch[2] === -1, 'winning chances: ' + rules.ch);

    // the flow with stand-in engines: the child is Black; Maia plays f3, g4; the child e5 (Stockfish: +5 for
    // White — a blunder for Black, ??), then Qh4# — the child wins
    const flow = await p.evaluate(async () => {
      const el = document.createElement('div'); document.body.append(el);
      const board = new BoardController(el), events = [];
      const maiaMoves = ['f2f3', 'g2g4'];
      const fake = {
        ask: async (fen) => { const s = ChessCore.parseFEN(fen), moves = new Map(ChessCore.legal(s).map(m => [ChessCore.uci(m), 0.01]));
          if (fen.startsWith('rnbqkbnr/pppppppp/8/8/8/5P2')) moves.set('e7e5', 0.4).set('d7d5', 0.5);
          return { moves, move: s.turn === 'w' ? maiaMoves.shift() : 'e7e5' }; },
        evaluate: async fen => (fen.startsWith('rnbqkbnr/pppp1ppp/8/4p3/8/5P2') ? { cp: 500 } : fen.includes('6Pq') ? { mate: 0, win: 'b' } : { cp: 0 }),
      };
      const c = new GameController(board, { color: 'b', engines: fake, delayMs: 0, onEvent: (t, d) => events.push([t, d]) });
      c.start();
      const until = async f => { for (let i = 0; i < 100 && !f(); i++) await new Promise(r => setTimeout(r, 20)); };
      await until(() => c.myTurn);
      const first = c.moves.join();
      c.attempt(ChessCore.findMove(c.state, 'e7e5'));
      await until(() => c.myTurn);
      const glyph = !!el.querySelector('.glyph');
      c.attempt(ChessCore.findMove(c.state, 'd8h4'));
      await until(() => c.over);
      await new Promise(r => setTimeout(r, 50));
      const pick = t => events.filter(e => e[0] === t).map(e => e[1]);
      const share = pick('share')[0], ev = pick('eval').filter(e => e.me);
      return { first, moves: c.moves.join(), glyph, share: [share.uci, share.share, share.top.san], marks: ev.map(e => e.mark),
        before: ev[0] && ev[0].before, after: ev[0] && ev[0].after, over: pick('over')[0], sans: pick('move').map(e => e.san).join(' ') };
    });
    assert(flow.first === 'f2f3', 'Maia moves first when the child plays Black: ' + flow.first);
    assert(flow.sans === 'f3 e5 g4 Qh4#' && flow.over.result === 'win' && flow.over.reason === 'mate', 'the game to mate: ' + JSON.stringify(flow));
    assert(flow.share.join() === 'e7e5,0.4,d5', 'Maia\'s share of the child\'s move and the most common one: ' + flow.share);
    assert(flow.marks[0] === '??' && flow.glyph && flow.before.cp === 0 && flow.after.cp === -500, 'a blunder: ' + JSON.stringify(flow));

    // a stored game continued: its moves are replayed, the child (White) moves next
    const resumed = await p.evaluate(() => {
      const el = document.createElement('div'); document.body.append(el);
      const c = new GameController(new BoardController(el), { color: 'w', moves: ['e2e4', 'e7e5', 'zz', 'g1f3'], engines: { ask: async () => ({ moves: new Map(), move: '' }), evaluate: async () => ({ cp: 0 }) } });
      return [c.moves.join(), c.myTurn];
    });
    assert(resumed.join() === 'e2e4,e7e5,true', 'a game continued from its moves (up to the first bad one): ' + resumed);

    // the real thing: home → the games → «Свой режим»: Maia's level (the child's game level by default) → White → e4 → Maia answers,
    // the panel fills → to the list (the game stays) → continue → resign → finished: PGN, delete; the history
    await p.goto(p.url()); await p.waitForFunction(() => typeof App !== 'undefined' && document.querySelector('.home'));
    await p.click('[data-game]');
    await p.waitForSelector('.games');
    assert(await p.$eval('[data-pgn-all]', b => b.hidden), 'no finished games — no «Скачать все PGN»');
    assert(await p.evaluate(() => document.querySelector('.gh-now').hidden && document.querySelector('[data-list="now"]').hidden), 'no games left in the middle — no «Отложенные»');
    const lv = await p.evaluate(() => [document.querySelector('.grcard .lvrapid').textContent.replace(/\s+/g, ' '), document.querySelector('[data-play]').textContent,
      document.querySelector('.gcustom').open, document.querySelector('.games input[type="range"]').value]);
    assert(lv.join('|') === 'игровой рейтинг600|▶ Играть|false|600', 'the game rating, «Играть»; the custom mode folded, Maia\'s level there — the child\'s: ' + lv);
    await p.click('.gcustom summary');
    await p.$eval('.games input[type="range"]', r => { r.value = '800'; r.dispatchEvent(new Event('input')); });
    await shot(p, 'games-list');
    await p.click('[data-color="w"]');
    await p.waitForFunction(() => App.game.now() && App.game.now().ctrl && App.game.now().ctrl.myTurn, null, { timeout: 60000 });
    const rec0 = await p.evaluate(() => { const g = Progress.current().games[0]; return [g.c, g.e, g.me, g.m, Progress.current().history[0].k, Progress.current().history[0].v]; });
    assert(rec0.join() === 'w,800,600,,g,start', 'a new game stored and begun in the history: ' + rec0);
    await p.evaluate(() => { const c = App.game.now().ctrl; c.attempt(ChessCore.findMove(c.state, 'e2e4')); });
    await p.waitForFunction(() => { const c = App.game.now().ctrl; return c.moves.length === 2 && c.myTurn; }, null, { timeout: 30000 });
    await p.waitForTimeout(1500);   // time enough for any judge to speak, were there one
    // a live game is not judged: only the moves — no marks on the board, no «so many play this», no balance
    const panel = await p.evaluate(() => ({ me: document.querySelector('.gme .gsan').textContent, her: document.querySelector('.gher .gsan').textContent,
      judged: ['.gshare', '.geval', '.gmark', '.gwas'].filter(q => document.querySelector(q)), glyphs: document.querySelectorAll('#board .glyph').length,
      saved: Progress.current().games[0].m }));
    assert(panel.me === 'e4' && panel.her && !panel.judged.length && !panel.glyphs, 'a live game, not judged: ' + JSON.stringify(panel));
    assert(/^e2e4 [a-h][1-8][a-h][1-8]$/.test(panel.saved), 'both moves saved at once: ' + panel.saved);
    await shot(p, 'game-move');
    await p.click('[data-quit]'); await p.waitForSelector('.games');
    const now = await p.$$eval('[data-list="now"] .grow', rs => rs.map(r => r.innerText.replace(/\s+/g, ' ')));
    assert(now.length === 1 && /Майя 800/.test(now[0]) && /белыми · 1 ход/.test(now[0]), 'the game stays to be continued: ' + now);
    assert(await p.evaluate(() => !document.querySelector('.gh-now').hidden && document.querySelector('.gh-now').textContent === 'Отложенные'), 'left in the middle — «Отложенные»');
    await p.click('[data-list="now"] [data-cont]');
    await p.waitForFunction(() => App.game.now() && App.game.now().ctrl && App.game.now().ctrl.myTurn, null, { timeout: 30000 });
    assert(await p.evaluate(() => App.game.now().ctrl.moves.length === 2), 'continued from its moves');
    assert(await p.$eval('.playbar [data-resign]', b => !b.hidden && b.getBoundingClientRect().width > 0 && /Сдаться/.test(b.textContent)), 'resign — on the top bar');
    await p.click('[data-resign]'); await p.waitForTimeout(150);
    await p.click('[data-yes]'); await p.waitForTimeout(200);
    const end = await p.evaluate(() => [document.querySelector('.gend').hidden, document.querySelector('.gend h2').textContent, document.querySelector('.gend p').textContent]);
    assert(!end[0] && end[1] === 'Майя победила' && end[2] === 'Партия сдана.', 'resigned: ' + end);
    await shot(p, 'game-over');
    await p.click('.gend [data-list]'); await p.waitForSelector('.games');
    const done = await p.evaluate(() => ({ rows: [...document.querySelectorAll('[data-list="done"] .grow')].map(r => r.innerText.replace(/\s+/g, ' ')),
      now: document.querySelectorAll('[data-list="now"] .grow').length, pgn: App.game.pgn(Progress.current(), Progress.current().games[0]),
      hist: Progress.current().history.slice(0, 2).map(e => [e.k, e.v, e.x || '', e.r, e.m].join(':')) }));
    // a row: the day over it; the icon with how it ended (no words — they are its hint) and the time; the name, ✏️; 👁 ⬇ 🗑
    const look = await p.evaluate(() => ({ day: document.querySelector('[data-list="done"] .gday').textContent, hint: document.querySelector('[data-list="done"] .gic').title }));
    assert(done.now === 0 && done.rows.length === 1 && /^🙀 🏳 \d\d:\d\d Майя 800 ✏️ белыми · 1 ход 👁 ⬇ 🗑$/.test(done.rows[0]) && look.day === 'Сегодня' && look.hint === 'Поражение · сдача', 'finished: ' + JSON.stringify([done.rows, look]));
    // the PGN: the seven tags first, the child by name (a human), Maia (a program) with her level, how it ended
    const tags = done.pgn.split('\n').filter(l => l.startsWith('[')).map(l => l.match(/^\[(\w+) "(.*)"\]$/)).map(m => [m[1], m[2]]);
    const T7 = tags.slice(0, 7).map(t => t[0]).join(), V = Object.fromEntries(tags);
    assert(T7 === 'Event,Site,Date,Round,White,Black,Result' && V.White === 'Тёма' && V.Black === 'Maia 800' && V.Result === '0-1'
      && V.WhiteElo === '600' && V.BlackElo === '800' && V.WhiteType === 'human' && V.BlackType === 'program' && V.Termination === 'Resignation'
      && V.EndReason === 'Resignation' && V.PlyCount === '2' && /^Учёный Кот-Шахматист: Майя 800$/.test(V.Event) && /^\d{4}\.\d\d\.\d\d$/.test(V.Date)
      && /\n\n1\. e4 \S+ 0-1\n$/.test(done.pgn), 'the PGN: ' + done.pgn);
    assert(done.hist.join() === 'g:loss:resign:800:w,g:start::800:w', 'the history: begun and ended: ' + done.hist);
    // ⬇ in the list: the same PGN, at once (no need to open the view)
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-list="done"] .grow [data-pgn]')]);
    const file = require('fs').readFileSync(await dl.path(), 'utf8');
    const want = await p.evaluate(() => App.game.fileName(Progress.current(), Progress.current().games[0]));
    // (without a UTF-8 locale Chromium names a file with Cyrillic letters «download»)
    const named = dl.suggestedFilename() === want || (dl.suggestedFilename() === 'download' && !/utf-?8/i.test(process.env.LC_ALL || process.env.LANG || ''));
    assert(file === done.pgn && /^Тёма vs Maia 800 .*\.pgn$/.test(want) && named, 'the PGN from the list: ' + dl.suggestedFilename() + ' / ' + want);
    // ⬇ «Скачать все PGN» over the finished games: all of them in one file, the oldest first
    const [dl2] = await Promise.all([p.waitForEvent('download'), p.click('[data-pgn-all]')]);
    const all = require('fs').readFileSync(await dl2.path(), 'utf8');
    const allName = await p.evaluate(() => [App.game.allFileName(Progress.current()), document.querySelector('[data-pgn-all]').textContent]);
    assert(all === done.pgn && /^Тёма vs Maia - 1 games \d{4}-\d\d-\d\d\.pgn$/.test(allName[0]) && allName[1] === '⬇ Скачать все PGN', 'all the PGN: ' + allName);
    const both = await p.evaluate(() => {
      const pl = Progress.current(), g0 = pl.games[0], old = Object.assign({}, g0, { id: 'gold1', t0: g0.t0 - 864e5, t: g0.t - 864e5, m: 'd2d4', res: 'win', why: 'resign' });
      const pgn = App.game.allPgn(Object.assign({}, pl, { games: [g0, old] }));
      return pgn.split(/\n(?=\[Event )/).map(x => (x.match(/\n\n(1\. \S+)/) || [])[1]);
    });
    assert(both.join() === '1. d4,1. e4', 'two games in one file, the oldest first: ' + both);
    // the history after a reload (the stored player goes through sanitize): begun and finished today — one row, how it
    // ended, «Просмотр» → the game view, ✕ → back to the history
    await p.reload(); await p.waitForFunction(() => typeof App !== 'undefined' && document.querySelector('#app > :not(.boot)'));
    await p.evaluate(() => App.go('home')); await p.click('[data-history]'); await p.waitForTimeout(200); await p.$$eval('details.hday', a => a.forEach(d => { d.open = true; }));   // the days are folded
    const rows = await p.$$eval('.hrow.gm', rs => rs.map(r => r.innerText.replace(/\s+/g, ' ')));
    assert(rows.length === 1 && /Игра с Майей 800 Поражение · сдача 👁 Просмотр$/.test(rows[0]), 'one game row in the history (begun and ended today): ' + rows);
    await shot(p, 'history-games');
    await p.click('.hrow.gm .hview'); await p.waitForSelector('.gview');
    await p.click('.gview [data-quit]'); await p.waitForSelector('.history');
    // begun yesterday, finished today: today — how it ended; yesterday — that it began
    await p.evaluate(() => { const H = Progress.current().history; H[1].t -= 864e5; App.go('history'); }); await p.waitForTimeout(150);
    await p.$$eval('details.hday', a => a.forEach(d => { d.open = true; }));
    const two = await p.$$eval('.hrow.gm', rs => rs.map(r => r.innerText.replace(/\s+/g, ' ')));
    assert(two.length === 2 && /Поражение · сдача/.test(two[0]) && /началась · белыми$/.test(two[1]) && !/Просмотр/.test(two[1]), 'two days — two rows: ' + two);
    // delete the finished game
    await p.evaluate(() => App.openGame()); await p.waitForSelector('.games');
    await p.click('[data-list="done"] [data-del]'); await p.waitForTimeout(150); await p.click('[data-yes]'); await p.waitForTimeout(150);
    assert(await p.evaluate(() => !Progress.current().games && !document.querySelector('[data-list="done"] .grow')), 'the game deleted');
    // an unfinished game can be deleted too
    await p.evaluate(() => { Progress.startGame(Progress.current(), { color: 'b', elo: 900, me: 800 }); App.go('games'); }); await p.waitForTimeout(150);
    await p.click('[data-list="now"] [data-del]'); await p.waitForTimeout(150); await p.click('[data-yes]'); await p.waitForTimeout(150);
    assert(await p.evaluate(() => !Progress.current().games && !document.querySelector('[data-list="now"] .grow')), 'the unfinished game deleted');
    // the level by a finished game: counted here (Maia), kept on this device only (not in the progress), White's and
    // Black's; on top — the child's level by all the games counted; deleted with its game
    const gid = await p.evaluate(() => {
      const pl = Progress.current(), g = Progress.startGame(pl, { color: 'w', elo: 1100, me: 1050 });
      for (const u of 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3 f8c5 c2c3 d7d6 e1g1 e8g8 b1d2 a7a6 c4b3 c5a7 f1e1 c8e6 b3e6 f7e6 d2f1 d8e8 f1g3 e8g6'.split(' ')) Progress.gameMove(pl, g.id, u);
      Progress.endGame(pl, g.id, 'draw', 'repetition'); App.go('games'); return g.id;
    });
    await p.waitForTimeout(200);
    // the list: 👁 «Просмотр», «Анализировать» (not analysed yet), «Анализировать все (1)»; no level yet, nothing on top
    assert(await p.$eval('[data-list="done"] [data-view]', b => b.getAttribute('aria-label') === 'Просмотр') && await p.$('[data-list="done"] [data-an]')
      && await p.$eval('[data-an-all]', b => !b.hidden && b.textContent === '🔍 Анализировать все (1)')
      && !(await p.$('[data-list="done"] .glv')) && await p.$eval('.glvall', e => e.hidden), 'the list: view, analyse, analyse all; no level yet');
    await p.click('[data-list="done"] [data-view]'); await p.waitForSelector('.gview');
    // the viewer: the final position; a move clicked → its position; ◀ ▶ and the keys; the start
    const pos = () => p.evaluate(() => [document.querySelector('.gvm.on') ? document.querySelector('.gvm.on').textContent : '', document.querySelectorAll('#board .pc').length]);
    await p.waitForTimeout(100);
    let at = await pos(); assert(at[0] === '♕g6' && at[1] === 30, 'the viewer opens on the final position: ' + at);
    await p.click('.gvm[data-k="1"]'); at = await pos(); assert(at[0] === 'e4' && at[1] === 32, 'a move clicked — its position: ' + at);
    await p.click('[data-nav="2"]'); at = await pos(); assert(at[0] === 'e5', '▶: ' + at);
    await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); at = await pos(); assert(at[0] === '♘c6', '→ →: ' + at);
    await p.keyboard.press('Home'); at = await pos();
    assert(at[0] === '' && await p.$eval('[data-nav="1"]', b => b.disabled) && !(await p.$('[data-nav="0"], [data-nav="3"]')), 'Home — the start, ◀ off; no ⏮ ⏭: ' + at);
    await shot(p, 'game-view');
    // «Анализировать»: the levels, with a bar, the page alive (Maia in a worker)
    await p.evaluate(() => { window.__fr = { n: 0, t0: performance.now(), bar: 0 }; const tick = () => { __fr.n++; const i = document.querySelector('.glv-bar i'); if (i) __fr.bar = Math.max(__fr.bar, parseFloat(i.style.width) || 0); if (!__fr.stop) requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    assert(await p.$eval('[data-level]', i => i.value === '800' && !i.disabled), 'the level for the mistakes: 800 by default');
    await p.click('[data-analyse]');
    await p.waitForFunction(() => document.querySelectorAll('.gvres .gvlv').length === 2, null, { timeout: 120000 });
    const fr = await p.evaluate(() => { __fr.stop = true; const sec = (performance.now() - __fr.t0) / 1000; return { fps: __fr.n / sec, sec, bar: __fr.bar }; });
    assert(fr.fps > 15 && fr.bar > 0, 'counting, the page doesn\'t freeze (Maia in a worker) and the bar moves: ' + JSON.stringify(fr));
    const vres = await p.$$eval('.gvres .gvlv', a => a.map(x => x.innerText.replace(/\s+/g, ' ').trim()));
    assert(/^♔ Тёма ≈ \d+ правдоподобно \d+–\d+ · по 10 ходам$/.test(vres[0]) && /^♚ Майя 1100 ≈ \d+ правдоподобно/.test(vres[1]), 'the analysis — the levels: ' + vres);
    // then the child's mistakes at 800 (Stockfish and Maia, level/mistakes.js): counted by kind, kept on this device only;
    // each marked in the list; the one picked — its mark on the board, the good answers' arrows, a few words
    await p.waitForFunction(() => !document.querySelector('.gvmsum').hidden && !document.querySelector('[data-analyse]').disabled, null, { timeout: 300000 });
    const mk = await p.evaluate(id => ({ sum: document.querySelector('.gvmsum').innerText.replace(/\s+/g, ' ').trim(), marked: document.querySelectorAll('.gvm.mk').length, good: [...document.querySelectorAll('.gvm.ok .mkm')].map(i => i.textContent),
      stored: JSON.parse(localStorage.getItem(App.game.MISTAKES_KEY))[Progress.current().id][id], inProgress: JSON.stringify(Progress.current()).includes('"col"') }), gid);
    // and the good moves (! — exact or good, !! — very): marked too, counted under the mistakes
    assert(mk.stored.v === 10 && Array.isArray(mk.stored.ev) && mk.stored.ev.length === 25 && mk.stored.x.filter(x => x.col === 'g').every(x => x.up && (x.up.lv === null || x.up.lv > 800) && Array.isArray(x.up.alts)) && Array.isArray(mk.stored.tr) && mk.stored.tr.every(t => t.gain >= 60 && t.avgB - t.objB >= 60 && t.avgB - t.avgA >= 10 && t.best !== t.uci && t.mean < 600) && mk.stored.ok.every(g => g.mean < 600 && typeof g.playedCp === 'number') && Array.isArray(mk.stored.ok) && mk.good.join() === mk.stored.ok.filter(g => !mk.stored.x.some(e => e.ply === g.ply) && !mk.stored.tr.some(e => e.ply === g.ply)).map(g => (g.very ? '!!' : '!')).join()
      && mk.stored.ok.every(g => g.cls <= 1 && g.share < 0.3) && (!mk.stored.ok.length || /Удачные ходы: !! — \d+, ! — \d+/.test(mk.sum)),
      'the good moves: ' + JSON.stringify([mk.good, mk.sum, mk.stored.v, (mk.stored.ev || []).length, mk.stored.x.map(x => [x.col, x.up])]));
    if (mk.stored.ok.length) {   // a good move picked: its mark on the board, what kind, how few play as good
      await p.click('.gvm.ok'); await p.waitForTimeout(100);
      const gb = await p.evaluate(() => [document.querySelector('.gvmk').hidden, document.querySelector('.gvmk .mkh b').textContent, document.querySelector('#board .glyph') && document.querySelector('#board .glyph').textContent]);
      assert(!gb[0] && /^(Очень )?(точный|хороший|Точный|Хороший) ход$/.test(gb[1]) && /^!!?$/.test(gb[2]), 'a good move picked: ' + gb);
      await shot(p, 'game-view-good');
    }
    // a tricky move (as findTricky keeps it; put in by hand — a short game rarely has one): «!?», Stockfish's best as an
    // arrow, what each gives after the common replies, the replies, the proof
    const trk = await p.evaluate(id => {
      const K = App.game.MISTAKES_KEY, all = JSON.parse(localStorage.getItem(K)), r = all[Progress.current().id][id];
      const taken = new Set([...r.x, ...r.ok].map(e => e.ply)), ply = [0, 2, 4, 6, 8].find(k => !taken.has(k));
      const g = Progress.gameOf(Progress.current(), id), ms = Progress.gameMoves(g);
      let st = ChessCore.parseFEN(GameController.START); for (let i = 0; i < ply; i++) st = ChessCore.make(st, ChessCore.findMove(st, ms[i]));
      const best = ChessCore.legal(st).map(m => ChessCore.uci(m)).find(u => u !== ms[ply]);
      let s2 = ChessCore.make(st, ChessCore.findMove(st, ms[ply])); const rep = ChessCore.uci(ChessCore.legal(s2)[0]);
      r.tr = [{ ply, uci: ms[ply], best, objA: 110, objB: 70, avgA: 180, avgB: 550, gain: 370, mean: 20, playedCp: 70, replies: [[rep, 0.27, 640]] }];
      localStorage.setItem(K, JSON.stringify(all)); App.show('gameview', id);
      return ply;
    }, gid);
    await p.waitForSelector('.gview'); await p.click(`.gvm[data-k="${trk + 1}"]`); await p.waitForTimeout(100);
    // the gist first (the move with its mark, what it was), the why — folded: «Почему так» opens it
    assert(await p.evaluate(() => document.querySelector('.gvmk .gvwhy').hidden && /^\d+\.\S+!\?/.test(document.querySelector('.gvmk .gvmhead b').textContent)), 'the why folded');
    await p.click('.gvmk [data-why]');
    const tb = await p.evaluate(() => ({ head: document.querySelector('.gvmk .mkh b').textContent, text: document.querySelector('.gvmk').innerText.replace(/\s+/g, ' '),
      glyph: document.querySelector('#board .glyph text').textContent, mark: document.querySelector('.gvm.tr .mkm').textContent, arrows: document.querySelectorAll('#board .arrow.alt').length }));
    assert(tb.head === 'Хитрый ход' && tb.glyph === '!?' && tb.mark === '!?' && tb.arrows === 1
      && /Первый выбор Stockfish — (\S+) \(после него \+1\.1, после этого хода \+0\.7\), но после частых ответов игроков 800 он сам — с \+0\.7 до \+5\.5 в среднем, а \1 — \+1\.8\. Частые ответы: .+ 27% \(\+6\.4\) По Stockfish после хода в партии \+0\.7, а средний ход игроков 800 здесь — \+0\.2\./.test(tb.text),
      'a tricky move: ' + JSON.stringify(tb));
    await shot(p, 'game-view-tricky');
    assert(mk.stored.lv === 800 && Array.isArray(mk.stored.x) && mk.marked === new Set([...mk.stored.x, ...mk.stored.ok, ...mk.stored.tr].map(e => e.ply)).size && !mk.inProgress, 'the mistakes kept here, not in the progress: ' + JSON.stringify(mk).slice(0, 300));
    assert(mk.stored.x.every(x => ['r', 'y', 'n', 'g', 'i'].includes(x.col) && x.ply % 2 === 0 && x.cls >= 2 && x.theme >= 0 && x.theme <= 9 && (x.theme === 9) === (x.col === 'i')), 'each a mistake of the child (White), of a kind: ' + JSON.stringify(mk.stored.x).slice(0, 300));
    assert(mk.stored.x.length ? new RegExp('^Ошибки на уровне 800: ' + mk.stored.x.length + ' .*легко было избежать.*можно было избежать.*без темы.*не ошибки на нашем уровне( \\d+ праздные ошибки)?( Удачные ходы: [^Х]*)?( Хитрые ходы \\(!\\?\\): \\d+)?$').test(mk.sum) : /^Ошибок на уровне 800 не нашлось( Удачные ходы: [^Х]*)?( Хитрые ходы \(!\?\): \d+)?$/.test(mk.sum), 'the summary: ' + mk.sum);
    assert(await p.$eval('[data-analyse]', b => !b.hidden), 'the button stays: another level can be tried');
    await shot(p, 'game-view-levels');
    await p.click('[data-quit]'); await p.waitForSelector('.games');
    await p.waitForFunction(() => /^Уровень: белые ≈ \d+ \(ты\) · чёрные ≈ \d+$/.test((document.querySelector('[data-list="done"] .glv') || {}).textContent || '') && !document.querySelector('.glvall').hidden);
    const lvs = await p.evaluate(id => ({ line: document.querySelector('[data-list="done"] .glv').textContent, all: document.querySelector('.glvall').innerText.replace(/\s+/g, ' '),
      stored: JSON.parse(localStorage.getItem(App.game.LEVELS_KEY))[Progress.current().id][id], inProgress: JSON.stringify(Progress.current()).includes('grid') }), gid);
    const w = lvs.stored.w;
    assert(w.n === 10 && w.best >= 600 && w.best <= 2600 && w.lo <= w.best && w.hi >= w.best && w.grid.length === 21 && lvs.stored.b.n === 10 && lvs.stored.c === 'w', 'stored per game, both sides: ' + JSON.stringify(lvs.stored).slice(0, 200));
    assert(!lvs.inProgress, 'the levels are not in the progress (not synced)');
    assert(new RegExp('Твой уровень по партиям ≈ ' + w.best + ' .*партий: 1, ходов: 10 · считается и хранится только на этом устройстве').test(lvs.all), 'the child\'s level by all games: ' + lvs.all);
    await shot(p, 'games-levels');
    await p.click('[data-list="done"] [data-del]'); await p.waitForTimeout(150); await p.click('[data-yes]'); await p.waitForTimeout(200);
    assert(await p.evaluate(id => !(JSON.parse(localStorage.getItem(App.game.LEVELS_KEY))[Progress.current().id] || {})[id] && document.querySelector('.glvall').hidden, gid), 'its level deleted with it');
    assert(await p.evaluate(id => !(JSON.parse(localStorage.getItem(App.game.MISTAKES_KEY))[Progress.current().id] || {})[id], gid), 'its mistakes deleted with it');
    // a game with a plain mistake: Maia (Black) leaves her queen to be taken (2…Qh4), the child doesn't take it (3.d3) —
    // «не воспользовались висячей фигурой»: marked in the list; picked — the mark on the board, the arrow of Nxh4, its words
    const gid2 = await p.evaluate(() => {
      const pl = Progress.current(), g = Progress.startGame(pl, { color: 'w', elo: 800, me: 800 });
      for (const u of 'e2e4 e7e5 g1f3 d8h4 d2d3 h4h5 f1e2 h5g6 e1g1 d7d6'.split(' ')) Progress.gameMove(pl, g.id, u);
      Progress.endGame(pl, g.id, 'loss', 'resign'); App.viewGame(g.id); return g.id;
    });
    await p.waitForSelector('.gview');
    await p.click('[data-analyse]');
    await p.waitForFunction(() => !document.querySelector('.gvmsum').hidden && !document.querySelector('[data-analyse]').disabled, null, { timeout: 300000 });
    const hang = await p.evaluate(id => JSON.parse(localStorage.getItem(App.game.MISTAKES_KEY))[Progress.current().id][id].x.find(x => x.ply === 4), gid2);
    assert(hang && hang.theme === 3 && hang.alts.some(a => a.uci === 'f3h4' && a.grab) && ['r', 'y'].includes(hang.col), '3.d3 — a missed hanging piece: ' + JSON.stringify(hang));
    assert(await p.$eval('.gvm[data-k="5"]', b => b.classList.contains('mk') && /\?/.test(b.querySelector('.mkm').textContent)), '3.d3 marked in the list');
    await p.click('.gvm[data-k="5"]');
    const pick = await p.evaluate(() => ({ box: document.querySelector('.gvmk').hidden ? '' : document.querySelector('.gvmk').innerText.replace(/\s+/g, ' '),
      glyph: document.querySelectorAll('#board .glyph').length, arrows: document.querySelectorAll('#board .arrow.alt').length }));
    // the gist: the move with its mark, what it was, the move needed; the why folded — opened: what it teaches, how many play it
    assert(pick.glyph === 1 && pick.arrows === hang.alts.length && /^3\.d3\?+ [+−]\d\.\d → [+−]\d\.\d Не воспользовались висячей фигурой Надо было: ♘xh4.* ▸ Почему так 🔎 Разобрать подробнее$/.test(pick.box), 'picked — the mark, the arrows, the words: ' + JSON.stringify(pick));
    await p.click('.gvmk [data-why]');
    const why = await p.evaluate(() => document.querySelector('.gvmk').innerText.replace(/\s+/g, ' '));
    assert(/▾ Почему так 💡 Есть чему научиться Надо было: ♘xh4 .*Так сыграли бы \d+% игроков 800 🔎 Разобрать подробнее$/.test(why), 'the why: ' + why);
    assert(await p.evaluate(() => document.querySelector('.gvm[data-k="5"] .mklamp') && document.querySelector('.gvm[data-k="5"] .mklamp').textContent === '💡'), 'the lamp in the list: something to learn');
    // the thermometer: the child's chances, from below (it is White here); after 3.d3 (the queen left hanging) — lower
    const th = await p.evaluate(() => ({ shown: !document.querySelector('.gvtherm').hidden, h: parseFloat(document.querySelector('.gvtherm i').style.height), w: document.querySelector('.gvtherm').classList.contains('w') }));
    await p.click('.gvm[data-k="4"]'); const before = await p.evaluate(() => parseFloat(document.querySelector('.gvtherm i').style.height));
    await p.click('.gvm[data-k="5"]');
    assert(th.shown && th.w && th.h > 0 && th.h < before, 'the thermometer after 3.d3 — down: ' + JSON.stringify([th, before]));
    await shot(p, 'game-view-mistakes');
    // the graph of the whole game: shown, a dot for 3.d3 (its colour — how bad); a click on its left end — the start
    const gr = await p.evaluate(() => ({ shown: !document.querySelector('.gvgraph').hasAttribute('hidden'), dots: [...document.querySelectorAll('.gvgraph circle')].map(c => getComputedStyle(c).fill) }));
    assert(gr.shown && gr.dots.includes('rgb(122, 20, 40)'), 'the graph with the marks (the skin\'s --mark-sev6): ' + JSON.stringify(gr));
    const gb = await p.$eval('.gvgraph', g => { const r = g.getBoundingClientRect(); return [r.left + 2, r.top + r.height / 2]; });
    await p.mouse.click(gb[0], gb[1]);
    const gStart = await p.evaluate(() => [document.querySelector('.gvm.on') && document.querySelector('.gvm.on').dataset.k]);
    assert(!gStart[0], 'a click on the graph — the start: ' + JSON.stringify([gStart, gb]));
    await p.click('.gvm[data-k="5"]');
    // ⇅: White at the top now — the thermometer is Black's (its chances), the judgements from Black's side; again — back
    const fl = await p.evaluate(() => { const before = document.querySelector('.gvmhead .gvdelta').textContent; document.querySelector('[data-flip]').click();
      const r = [before, document.querySelector('.gvmhead .gvdelta').textContent, document.querySelector('.gvtherm').classList.contains('b')]; document.querySelector('[data-flip]').click(); return r; });
    assert(fl[2] && fl[0] !== fl[1], 'flipped: ' + JSON.stringify(fl));
    // «Разобрать подробнее»: what players of the level play before 3.d3 — the move played among them, marked
    await p.click('[data-more]');
    await p.waitForSelector('.gvmore-list li', { timeout: 120000 });
    const mo = await p.evaluate(() => ({ lv: document.querySelector('[data-mlv]').value, rows: [...document.querySelectorAll('.gvmore-list li')].map(li => li.innerText.replace(/\s+/g, ' ')), on: document.querySelector('.gvmore-list li.on') && document.querySelector('.gvmore-list li.on').innerText }));
    assert(mo.lv === '800' && mo.rows.length >= 2 && mo.rows.every(r => /^\S+ [\d.,]+% (точный ход|хороший ход|сомнительный ход|неточность|ошибка|серьёзная ошибка|зевок) \(/.test(r)) && /^d3 .*← в партии$/.test(mo.on.replace(/\s+/g, ' ')),
      'investigate more: ' + JSON.stringify(mo));
    // and the same position on Lichess (the analysis board, from the side that moved), in a new tab
    const li = await p.evaluate(() => { const a = document.querySelector('.gvmore-li'); return a && [a.href, a.target, a.textContent]; });
    assert(li && li[0] === 'https://lichess.org/analysis/standard/rnb1kbnr/pppp1ppp/8/4p3/4P2q/5N2/PPPP1PPP/RNBQKB1R_w_KQkq_-_2_3?color=white' && li[1] === '_blank' && /Эта позиция на Lichess/.test(li[2]),
      'the position on Lichess: ' + JSON.stringify(li));
    // the same Stockfish as the analysis (kept on this device): the move played judged here as in the move's line above
    const same = await p.evaluate(() => [document.querySelector('.gvmhead .gvdelta').textContent.split('→')[1].trim(), /\(([^)]+)\)/.exec(document.querySelector('.gvmore-list li.on small').textContent)[1],
      Object.keys(JSON.parse(localStorage.getItem(App.game.SF_KEY)) || {}).length]);
    assert(same[0] === same[1] && same[2] > 10, 'the same judgement as the analysis, kept: ' + same);
    await shot(p, 'game-view-more');
    await p.selectOption('[data-mlv]', '1500');
    await p.waitForFunction(() => /игроки 1500/.test(document.querySelector('.gvmore-now').textContent), null, { timeout: 120000 });
    // «не ошибка на нашем уровне», tried higher (as findMistakes keeps it — put in by hand): from which level it is one,
    // what is played there (and their arrows)
    const up = await p.evaluate(id => {
      const K = App.game.MISTAKES_KEY, all = JSON.parse(localStorage.getItem(K)), r = all[Progress.current().id][id], x = r.x.find(e => e.ply === 4);
      Object.assign(x, { col: 'g', theme: 7, up: { lv: 1200, share: 0.34, alts: [{ uci: 'f3h4', p: 0.34, cls: 0, loss: 0 }] } });
      localStorage.setItem(K, JSON.stringify(all)); App.show('gameview', id);
      return true;
    }, gid2);
    await p.waitForSelector('.gview'); await p.click('.gvm[data-k="5"]'); await p.click('.gvmk [data-why]');
    const upt = await p.evaluate(() => [document.querySelector('.gvmk').innerText.replace(/\s+/g, ' '), document.querySelectorAll('#board .arrow.alt').length]);
    assert(up && /🤷 Ожидаемая ошибка.*На уровне 800 хороший ход здесь находят только \d+% игроков\. Ошибкой это становится с уровня 1200: там хороший ход находят 34% игроков\. Игроки 1200 нашли бы: ♘xh4 34%/.test(upt[0]) && upt[1] === 1, 'not ours, tried higher: ' + JSON.stringify(upt));
    // another move — Maia's: its name and the thermometer's change; nothing of a mistake; the section kept open there
    await p.click('.gvm[data-k="2"]');
    const op = await p.evaluate(() => ({ head: document.querySelector('.gvmhead').innerText.replace(/\s+/g, ' '), glyph: !!document.querySelector('#board .glyph'), mk: !!document.querySelector('.gvmk .mkh') }));
    assert(/^1…e5 [+−]\d\.\d → [+−]\d\.\d$/.test(op.head) && !op.glyph && !op.mk, 'another move picked — its name and the change only: ' + JSON.stringify(op));
    await p.click('[data-quit]'); await p.waitForSelector('.games');
    // «Анализировать все»: the games not analysed, one after another — the bar over the list (how many of how many),
    // each one's «Анализировать» gone when it is done; then the button itself
    assert(await p.evaluate(() => !document.querySelector('[data-list="done"] [data-an]') && document.querySelector('[data-an-all]').hidden), 'all analysed: no buttons');
    // an analysis kept by an earlier version (no v): not analysed for the list — «Анализировать» comes back, for the new rules
    const again = await p.evaluate(() => {
      const K = App.game.MISTAKES_KEY, all = JSON.parse(localStorage.getItem(K)), mine = all[Progress.current().id], id = Object.keys(mine)[0], keep = mine[id].v;
      delete mine[id].v; localStorage.setItem(K, JSON.stringify(all)); App.go('games');
      const got = [!!document.querySelector('[data-list="done"] [data-an]'), document.querySelector('[data-an-all]').textContent];
      mine[id].v = keep; localStorage.setItem(K, JSON.stringify(all)); App.go('games');
      return got.concat(!!document.querySelector('[data-list="done"] [data-an]'));
    });
    assert(again.join() === 'true,🔍 Анализировать все (1),false', 'an old analysis — to analyse again: ' + again);
    await p.evaluate(() => {
      const pl = Progress.current();
      for (const ms of ['d2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5 f8e7 e2e3 e8g8', 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6']) {
        const g = Progress.startGame(pl, { color: 'w', elo: 800, me: 800 });
        for (const u of ms.split(' ')) Progress.gameMove(pl, g.id, u);
        Progress.endGame(pl, g.id, 'draw', 'repetition');
      }
      App.go('games');
    });
    await p.waitForSelector('[data-an-all]:not([hidden])');
    assert(await p.$$eval('[data-list="done"] [data-an]', b => b.length) === 2, 'two to analyse');
    await p.click('[data-an-all]');
    await p.waitForFunction(() => !document.querySelector('.gallprog').hidden && /^Разобрано \d из 2/.test(document.querySelector('.gall-now').textContent)
      && document.querySelector('[data-an-all]').textContent === '⏹ Остановить');
    await shot(p, 'games-analyse-all');
    await p.waitForFunction(() => document.querySelectorAll('[data-list="done"] [data-an]').length === 1, null, { timeout: 300000 });   // one done: its button gone
    await p.waitForFunction(() => document.querySelector('.gallprog').hidden && document.querySelector('[data-an-all]').hidden, null, { timeout: 300000 });
    assert(await p.evaluate(() => Progress.current().games.filter(g => g.res).every(g => App.game.mistakesOf(Progress.current(), g.id))
      && !document.querySelector('[data-list="done"] [data-an]') && document.querySelectorAll('[data-list="done"] .glv').length === 3), 'all analysed: the levels in, no buttons');
    assert(!p.errors.length, p.errors.join('\n'));
    await p.close();
  },
};
