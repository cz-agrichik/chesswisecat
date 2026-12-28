/* «Анализировать все» goes on by itself, whatever page is open (app/game.js runAnalysis): a game opened while it goes and
   back — the list page, built again, shows the run (⏹, the bar over the list, the bar in the row of the game going
   now), not a list «neither one nor the other»; the run ends — the list as after it. And «В мои игры» right in the
   list of «Анализ партии». */
const fs = require('fs'), path = require('path');
const { openApp, onePlayer, assert, shot } = require('./helpers');
const PGN = fs.readFileSync(path.join(__dirname, 'pgn', 'fried-liver.pgn'), 'utf8');
const PGN2 = '[Event "Club"]\n[White "Тёма"]\n[Black "Opp"]\n[Result "0-1"]\n\n1. e4 e5 2. Nf3 Qh4 3. d3 Qh5 4. Be2 Qg6 5. O-O d6 6. Nc3 Nf6 7. Nh4 Qg5 8. Nf3 Qg6 0-1\n';

module.exports = {
  name: '«Анализировать все»: goes on across pages, drawn in on the way back; «В мои игры» in the list',
  browser: true,
  async run(browser) {
    const p = await openApp(browser, { width: 900, height: 1300, storage: onePlayer({ lang: 'ru', rating: 900 }) });
    await p.evaluate(() => App.loadGame().then(() => App.go('analysis'))); await p.waitForSelector('.imports [data-paste-pgn]');
    for (const t of [PGN, PGN2]) {
      await p.click('[data-paste-pgn]'); await p.waitForSelector('.imppaste textarea');
      await p.fill('.imppaste textarea', t); await p.click('.imppaste [type=submit]');
      await p.waitForSelector('.impopts button'); await p.click('.impopts button:nth-child(2)');   // Тёма's side
      await p.waitForFunction(n => App.game.importsOf(Progress.current()).length === n, [PGN, PGN2].indexOf(t) + 1);
    }
    await p.waitForSelector('[data-an-all]:not([hidden])');
    assert(await p.evaluate(() => document.querySelector('[data-an-all]').textContent === '🔍 Анализировать все (2)'), 'two to analyse');
    await p.click('[data-an-all]');
    await p.waitForFunction(() => !document.querySelector('.gallprog').hidden && document.querySelector('.grow .gan'));
    // a game opened while it goes, then back
    const first = await p.evaluate(() => document.querySelector('.grow .gan').closest('.grow').dataset.gid);
    await p.evaluate(id => App.viewGame(id), first); await p.waitForSelector('.gview');
    await p.click('[data-analyse]');
    assert(await p.evaluate(() => /Сейчас идёт анализ/.test(document.querySelector('.toast') ? document.querySelector('.toast').textContent : document.body.innerText)), 'the viewer: one at a time');
    await p.click('[data-quit]'); await p.waitForSelector('.imports');
    const back = await p.evaluate(() => ({ btn: document.querySelector('[data-an-all]').textContent, box: !document.querySelector('.gallprog').hidden,
      now: document.querySelector('.gall-now').textContent, rowBar: document.querySelectorAll('.grow .gan').length }));
    assert(back.btn === '⏹ Остановить' && back.box && /из 2/.test(back.now) && back.rowBar === 1, 'back: the run drawn in: ' + JSON.stringify(back));
    await shot(p, 'analyse-all-back');
    // it ends: both analysed, the bar gone, no «Анализировать» left
    await p.waitForFunction(() => App.game.importsOf(Progress.current()).every(g => App.game.mistakesOf(Progress.current(), g.id)), null, { timeout: 600000 });
    await p.waitForFunction(() => document.querySelector('.gallprog').hidden);
    const after = await p.evaluate(() => ({ all: document.querySelector('[data-an-all]').hidden, an: document.querySelectorAll('.grow [data-an]').length, bars: document.querySelectorAll('.grow .gan').length }));
    assert(after.all && !after.an && !after.bars, 'after the run: ' + JSON.stringify(after));
    // «В мои игры» right in the list: the side asked when opened (Тёма) — the game goes, the list again
    const g2 = await p.evaluate(() => App.game.importsOf(Progress.current()).find(g => g.B === 'Opp').id);
    await p.click(`.grow[data-gid="${g2}"] [data-mine]`);
    await p.waitForFunction(id => !document.querySelector(`.grow[data-gid="${id}"]`) && (Progress.current().games || []).length === 1, g2);
    const moved = await p.evaluate(() => { const g = Progress.current().games[0]; return [g.op, g.c, g.res, App.mistakes.itemsOf(Progress.current()).filter(i => i.gid === g.id).length > 0]; });
    assert(JSON.stringify(moved) === '["Opp","w","loss",true]', 'moved from the list, its mistakes in «Ошибки»: ' + JSON.stringify(moved));
    assert(await p.evaluate(() => document.querySelector('.gview') === null && !!document.querySelector('.imports')), 'stays on the list');
    await shot(p, 'analyse-list-mine');
    await p.close();
  },
};
