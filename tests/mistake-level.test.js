// The level the child's games are analysed at (v157): «Ошибки ищем на уровне 800 [− +]» on «Мои игры» and «Ошибки»;
// changed — the games analysed before are counted again in the background, and what Stockfish said about them (each
// position's judgement and best move, the moves judged deeply) is not asked again: only the level's part. Each mistake
// in the book says its level. The book keeps only the mistakes of today's analysis (v ≥ 10).
const { openApp, onePlayer, assert } = require('./helpers');

module.exports = {
  browser: true,
  name: 'mistakes: the level of the analysis — changed, counted again without asking Stockfish again; old ones gone',
  async run(browser) {
    const p = await openApp(browser, { storage: onePlayer({ lang: 'ru', rating: 900 }) });
    await p.evaluate(() => App.loadGame());
    // the book keeps today's mistakes only: one of an earlier analysis (no v / v 9) — not kept
    const kept = await p.evaluate(() => {
      const pl = Progress.current(), F = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
      const it = (id, v) => ({ id: `g${id}:4`, gid: `g${id}`, ply: 4, fen: F, uci: 'f1c4', cls: 4, theme: 3, col: 'y', alts: ['d2d4'], lv: 800, t: 5, v });
      Progress.setMistakeBook(pl, [it('old1'), it('old2', 9), it('new1', 10)]);
      return (pl.mbook || []).map(x => x.id);
    });
    assert(kept.join() === 'gnew1:4', 'the book: only today\'s analysis: ' + kept);
    await p.evaluate(() => Progress.setMistakeBook(Progress.current(), []));
    // a finished game with a blunder of the child's: analysed at 800 (the default)
    await p.evaluate(() => {
      const pl = Progress.current(), g = Progress.startGame(pl, { color: 'w', elo: 1100, me: 800 });
      for (const u of 'e2e4 e7e5 g1f3 d8h4 d2d3 h4h5 f1e2 h5g6 e1g1 d7d6 b1c3 g8f6 c1e3 b8c6'.split(' ')) Progress.gameMove(pl, g.id, u);
      Progress.endGame(pl, g.id, 'loss', 'resign');
      window.__gid = g.id;
    });
    await p.evaluate(() => App.go('games'));
    await p.waitForSelector('.gmklv');
    const line = await p.evaluate(() => [document.querySelector('.gmklv-l').textContent, document.querySelector('.gmklv-n').textContent]);
    assert(line.join('|') === 'Ошибки ищем на уровне|800', 'the level line on «Мои игры»: ' + line);
    await p.click(`.grow[data-gid="${await p.evaluate(() => window.__gid)}"] [data-an]`);
    await p.waitForFunction(() => { const r = App.game.mistakesOf(Progress.current(), window.__gid); return r && r.v === App.game.MK_V; }, null, { timeout: 240000 });
    const a = await p.evaluate(() => { const r = App.game.mistakesOf(Progress.current(), window.__gid); return { lv: r.lv, ev: r.ev.length, bm: (r.bm || []).length, dp: Object.keys(r.dp || {}).length, x: r.x.length }; });
    assert(a.lv === 800 && a.bm === a.ev && a.ev === 15, 'analysed at 800, each position\'s best move kept with it: ' + JSON.stringify(a));
    await p.waitForFunction(() => !document.querySelector('#anbar') || document.querySelector('#anbar').hidden, null, { timeout: 30000 });
    // another day: nothing kept on this device but the game's analysis (the shared caches of Stockfish gone, a new page)
    await p.waitForTimeout(1500);
    await p.evaluate(() => { localStorage.removeItem(App.game.SF_KEY); localStorage.removeItem('chesswisecat.sfdeep.v2'); });
    await p.reload(); await p.waitForFunction(() => typeof App !== 'undefined' && document.querySelector('#app > :not(.boot)'));
    await p.evaluate(() => { localStorage.removeItem('chesswisecat.sfcache.v1'); localStorage.removeItem('chesswisecat.sfdeep.v2'); });
    await p.evaluate(() => App.loadGame());
    await p.evaluate(() => { window.__gid = Progress.current().games[0].id; App.go('games'); });
    await p.waitForSelector('.gmklv');
    // Stockfish watched from here on: the positions of the game and the moves judged deeply — not asked again
    await p.evaluate(() => {
      const r = App.game.mistakesOf(Progress.current(), window.__gid), keys = new Set(Object.keys(r.dp || {}));
      window.__asked = []; window.__deepAgain = [];
      const fen4 = f => f.split(' ').slice(0, 4).join(' ');
      window.__gameFens = new Set();
      { let st = ChessCore.parseFEN(GameController.START); window.__gameFens.add(fen4(ChessCore.toFEN(st)));
        for (const u of Progress.gameMoves(Progress.gameOf(Progress.current(), window.__gid))) { st = ChessCore.make(st, ChessCore.findMove(st, u)); window.__gameFens.add(fen4(ChessCore.toFEN(st))); } }
      const an = Engines.analyse, dp = Engines.deep;
      Engines.analyse = f => { window.__asked.push(fen4(f)); return an(f); };
      Engines.deep = (f, ucis) => { for (const u of ucis) if (keys.has(fen4(f) + '|' + u)) window.__deepAgain.push(u); return dp(f, ucis); };
    });
    // the level up twice (one change): kept, then the game counted again at 1000 in the background
    await p.click('.gmklv [data-mk="1"]'); await p.click('.gmklv [data-mk="1"]');
    assert(await p.evaluate(() => Progress.mkLevel(Progress.current()) === 1000 && document.querySelector('.gmklv-n').textContent === '1000'), 'the level: 1000 at once');
    await p.waitForFunction(() => { const r = App.game.mistakesOf(Progress.current(), window.__gid); return r && r.lv === 1000; }, null, { timeout: 240000 });
    const again = await p.evaluate(() => ({ asked: window.__asked.filter(f => window.__gameFens.has(f)), deepAgain: window.__deepAgain }));
    assert(!again.asked.length && !again.deepAgain.length, 'counted again at 1000 — Stockfish not asked again about the game\'s positions or the moves judged deeply: ' + JSON.stringify(again));
    // the book says each mistake's level
    await p.evaluate(() => App.go('mistakes'));
    await p.waitForSelector('.mkpage .gmklv');
    const page = await p.evaluate(() => ({ n: document.querySelector('.gmklv-n').textContent, lv: (Progress.current().mbook || []).map(it => it.lv + ':' + it.v) }));
    assert(page.n === '1000' && page.lv.every(s => s === '1000:' + 10), 'the book: at 1000, today\'s version: ' + JSON.stringify(page));
    const vol = await p.$('.mkvol .mkvol-open');
    if (vol) {
      await vol.click(); await p.waitForSelector('.mkitem');
      const meta = await p.$eval('.mkitem small', s => s.textContent);
      assert(/ · (уровень 1000|ошибка с уровня \d+|не ошибка и на 2600)$/.test(meta), 'a mistake says its level: ' + meta);
    }
    await p.close();
  },
};
