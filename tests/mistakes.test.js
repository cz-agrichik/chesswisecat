/* «Ошибки» (app/mistakes.js): the mistakes of a game analysed go into the book (this device only), the home tile counts
   them, the page has a volume per theme; playing one — the opponent's last move first, then the child's; a move judged
   by Stockfish (not one right answer): wrong — a heart and the position back; both hearts gone — the arrows of the good
   answers, only those then; a good move — the result and how it went kept. Real engines (Stockfish, Maia). */
const { assert, openApp, onePlayer, shot } = require('./helpers');

module.exports = {
  browser: true,
  name: 'mistakes: the book from the analysis, the volumes, playing one (Stockfish judges, two hearts, the arrows)',
  async run(browser) {
    const p = await openApp(browser, { width: 420, height: 900, storage: onePlayer({ lang: 'ru', rating: 900 }) });
    // no games analysed: the tile says where they come from; the page — empty, how to fill it
    assert(await p.$eval('[data-mistakes] small', e => e.textContent === 'Из твоих партий с Майей'), 'the tile, nothing yet');
    await p.click('[data-mistakes]');
    await p.waitForSelector('.mkpage');
    assert(await p.evaluate(() => document.querySelector('[data-all]').disabled && /Просмотр.*Анализировать/.test(document.querySelector('.mkempty').textContent)), 'the page, empty');

    // a game: Maia leaves her queen (2…Qh4), the child doesn't take it (3.d3) — analysed in the viewer
    const gid = await p.evaluate(() => {
      const pl = Progress.current(), g = Progress.startGame(pl, { color: 'w', elo: 800, me: 800 });
      for (const u of 'e2e4 e7e5 g1f3 d8h4 d2d3 h4h5 f1e2 h5g6 e1g1 d7d6'.split(' ')) Progress.gameMove(pl, g.id, u);
      Progress.endGame(pl, g.id, 'loss', 'resign'); App.viewGame(g.id); return g.id;
    });
    await p.waitForSelector('.gview');
    await p.click('[data-analyse]');
    await p.waitForFunction(() => !document.querySelector('.gvmsum').hidden && !document.querySelector('[data-analyse]').disabled, null, { timeout: 300000 });
    const book = await p.evaluate(() => Object.values(JSON.parse(localStorage.getItem(App.mistakes.KEY))[Progress.current().id]));
    const it = book.find(x => x.ply === 4);
    assert(book.length && it && it.id === `${gid}:4` && it.opp === 'd8h4' && it.uci === 'd2d3' && it.theme === 3 && it.alts.includes('f3h4') && it.n === 0
      && it.fen0 === 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', 'the book: the position before Maia\'s move, her move, the mistake, the answers: ' + JSON.stringify(it));
    assert(await p.evaluate(() => !JSON.stringify(Progress.current()).includes('"alts"')), 'not in the progress (not synced)');
    assert(book.every(x => x.theme < 6), 'only our themes — not «без темы», not «не ошибка на нашем уровне»: ' + book.map(x => x.theme));

    // home: the tile counts; the page: all + a volume per theme
    await p.evaluate(() => App.go('home'));
    await p.waitForSelector('[data-mistakes]');
    const tileSub = await p.$eval('[data-mistakes] small', e => e.textContent);
    assert(new RegExp(`^${book.length} ошиб\\S+ из твоих партий$`).test(tileSub), 'the tile counts: ' + tileSub);
    await p.click('[data-mistakes]');
    await p.waitForSelector('.mkvol');
    const vols = await p.$$eval('.mkvol', bs => bs.map(b => [+b.dataset.theme, b.querySelector('b').textContent, b.querySelector('small').textContent]));
    assert(vols.some(([th, name, sub]) => th === 3 && name === 'Не воспользовались висячей фигурой' && /^исправлено 0 из \d+$/.test(sub))
      && vols.every(([th]) => th < 6), 'the volumes — our themes only: ' + JSON.stringify(vols));
    await shot(p, 'mistakes-page');

    // play the hanging piece: Maia's 2…Qh4 is shown, then the child's turn
    await p.click('.mkvol[data-theme="3"]');
    await p.waitForFunction(() => App.mistakes.session() && App.mistakes.session().phase === 'player', null, { timeout: 60000 });
    const s0 = await p.evaluate(() => { const s = App.mistakes.session(); return { id: s.it.id, fen: ChessCore.toFEN(s.board.state), say: document.querySelector('#say').textContent, hearts: document.querySelectorAll('.hearts svg').length }; });
    assert(s0.id === it.id && s0.fen === it.fen && s0.hearts === 2 && /Найди хороший ход/.test(s0.say), 'the opponent\'s move played, the child to move: ' + JSON.stringify(s0));
    const tryMove = u => p.evaluate(u => { const s = App.mistakes.session(); s.board.onAttempt(ChessCore.findMove(s.board.state, u)); }, u);
    // a wrong move (Stockfish): a heart, the position back
    await tryMove('a2a3');
    await p.waitForFunction(() => App.mistakes.session().left === 1 && App.mistakes.session().phase !== 'checking', null, { timeout: 30000 });
    assert(await p.evaluate(f => ChessCore.toFEN(App.mistakes.session().board.state) === f && document.querySelectorAll('.hearts .lose').length === 1, it.fen), 'wrong: a heart, back to the position');
    await p.waitForFunction(() => App.mistakes.session().phase === 'player', null, { timeout: 30000 });
    // the second: the arrows of the good answers; only they are taken then
    await tryMove('h2h3');
    await p.waitForFunction(() => App.mistakes.session().guided && App.mistakes.session().phase === 'player', null, { timeout: 30000 });
    const arrows = await p.evaluate(() => document.querySelectorAll('#board .arrow.solution').length);
    assert(arrows === it.alts.length && /Стрелки/.test(await p.textContent('#say')), 'the arrows of all the good answers: ' + arrows);
    await shot(p, 'mistakes-guided');
    await tryMove('a2a4');
    assert(await p.evaluate(() => App.mistakes.session().phase === 'player'), 'another move — not taken');
    await tryMove('f3h4');
    await p.waitForSelector('#sheet:not([hidden]) [data-next]');
    const done = await p.evaluate(id => ({ sheet: document.querySelector('#sheet').innerText.replace(/\s+/g, ' '), it: JSON.parse(localStorage.getItem(App.mistakes.KEY))[Progress.current().id][id] }), it.id);
    assert(done.it.n === 1 && done.it.s === 'shown' && done.it.ok === 0 && /В партии было d3/.test(done.sheet), 'shown — kept: ' + JSON.stringify(done));

    // again, right away: a good move of its own (Stockfish says so) — solved without a slip
    await p.evaluate(() => App.go('mistakes'));
    await p.waitForSelector('.mkvol');
    await p.click('.mkvol[data-theme="3"]');
    await p.waitForFunction(() => App.mistakes.session() && App.mistakes.session().phase === 'player', null, { timeout: 60000 });
    const id2 = await p.evaluate(() => App.mistakes.session().it.id);
    if (id2 === it.id) {
      await tryMove('f3h4');
      await p.waitForSelector('#sheet:not([hidden]) [data-next]');
      const again = await p.evaluate(id => JSON.parse(localStorage.getItem(App.mistakes.KEY))[Progress.current().id][id], it.id);
      assert(again.n === 2 && again.ok === 1 && again.s === 'clean', 'solved — counted: ' + JSON.stringify(again));
      await shot(p, 'mistakes-solved');
    }
    // the game deleted — its mistakes go too
    await p.evaluate(id => { App.mistakes.removeGame(Progress.current(), id); }, gid);
    assert(await p.evaluate(() => !Object.keys(JSON.parse(localStorage.getItem(App.mistakes.KEY))[Progress.current().id]).length), 'gone with the game');
    await p.close();
  },
};
