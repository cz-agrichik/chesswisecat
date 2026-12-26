/* «Анализ партии» on the site (app/game.js openPgn, v136): a PGN opened into the games' list, analysed both sides
   (when it is not known whose), with «История партии»:
   - the file read: the comments and clocks out, the moves by SAN; whose moves — asked (both, or a player by name);
   - the game in the list (📄, the names, the result as in the PGN), kept on this device only (not in the progress);
   - the viewer: both sides' levels, a level for each side, the analysis of both; the story: the intro, the moves as
     links, each side in numbers; ⇅ by ✏️ at the top;
   - the home tile opens the picker; deleting the game — gone from its store; maia-level.html leads to the games. */
const path = require('path');
const { openApp, onePlayer, assert, shot } = require('./helpers');

module.exports = {
  name: 'a PGN opened into the games: both sides analysed, the story of the game',
  browser: true,
  async run(browser) {
    const p = await openApp(browser, { width: 900, height: 1300, storage: onePlayer({ lang: 'ru', rating: 900 }) });
    await p.evaluate(() => App.openGame()); await p.waitForSelector('.games [data-open-pgn]');
    // a file with two games: the sample and one that can't be read
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-open-pgn]')]);
    const fs = require('fs'), os = require('os'), file = path.join(os.tmpdir(), 'two-games.pgn');
    fs.writeFileSync(file, fs.readFileSync(path.join(__dirname, 'pgn', 'fried-liver.pgn'), 'utf8') + '\n\n[Event "Bad"]\n[White "A"]\n[Black "B"]\n\n1. e4 e5 2. Qxx9 *\n');
    await fc.setFiles(file);
    await p.waitForSelector('.impask button');
    const ask = await p.evaluate(() => [document.querySelector('.impask h2').textContent, [...document.querySelectorAll('.impopts button')].map(b => b.textContent)]);
    assert(/^В файле партий: 1\. \(ещё 1 не прочитались\)$/.test(ask[0]) && ask[1][0] === '♔♚ Обе стороны' && ask[1].includes('👤 Тёма'), 'asked whose: ' + JSON.stringify(ask));
    await p.click('.impopts button');   // both sides
    await p.waitForSelector('.grow[data-gid^="i"]');
    const row = await p.evaluate(() => { const r = document.querySelector('.grow[data-gid^="i"]'); return { gid: r.dataset.gid, name: r.querySelector('.gname b').textContent, sub: r.querySelector('small:not(.gtime)').textContent, ic: r.querySelector('.gres').textContent,
      kept: !Progress.current().games, stored: App.game.importsOf(Progress.current()).length }; });
    assert(row.name === 'Analysis' && /^📄 Тёма — Maia-3 600 · 1-0 · обе стороны · 9 ходов$/.test(row.sub) && row.ic === '📄' && row.kept && row.stored === 1, 'the row: ' + JSON.stringify(row));
    await shot(p, 'import-list');

    // the viewer: a level for each side by name; ⇅ at the top by ✏️
    await p.click(`.grow[data-gid="${row.gid}"] [data-view]`); await p.waitForSelector('.gview');
    const v = await p.evaluate(() => ({ title: document.querySelector('.ptxt b').textContent, res: document.querySelector('.ptxt span').textContent,
      lv: [...document.querySelectorAll('.gvlvl span')].map(s => s.textContent), flipTop: !!document.querySelector('.gvinfo [data-flip]'), flipNav: !!document.querySelector('.gvnav [data-flip]') }));
    assert(v.title === 'Analysis' && v.res === 'Победа белых' && v.lv.join() === '♔ Тёма,♚ Maia-3 600' && v.flipTop && !v.flipNav, 'the viewer: ' + JSON.stringify(v));
    await p.click('[data-analyse]');
    await p.waitForSelector('.gvstory:not([hidden])', { timeout: 600000 });
    const st = await p.evaluate(id => {
      const got = App.game.mistakesOf(Progress.current(), id);
      return { lvs: got.lvs, sides: [...new Set(got.x.concat(got.ok, got.tr).map(e => e.ply % 2))].sort().join(),
        intro: document.querySelector('.gvst p').textContent, refs: document.querySelectorAll('.gvst .mref').length,
        sums: [...document.querySelectorAll('.gvst h3 ~ p')].map(x => x.textContent) };
    }, row.gid);
    assert(st.lvs && st.lvs.w >= 600 && st.lvs.b >= 600 && /^Тёма — Maia-3 600: победили белые, 9 ходов\. По ходам белые играли на уровне/.test(st.intro)
      && st.refs > 0 && st.sums.length === 2 && /^Тёма: в среднем ход терял \d+ сантипешек, точных ходов \d+%/.test(st.sums[0]) && /^Maia-3 600:/.test(st.sums[1]),
      'both sides analysed, the story: ' + JSON.stringify(st));
    await p.evaluate(() => document.querySelector('.gvstory').scrollIntoView());
    await shot(p, 'import-story');
    // a move in the story — that position
    const k = await p.evaluate(() => { const a = document.querySelector('.gvst .mref'); a.click(); return +a.dataset.k; });
    assert(await p.evaluate(k => document.querySelector('.gvm.on') && +document.querySelector('.gvm.on').dataset.k === k, k), 'a move of the story — its position');

    // the home tile: the picker over the games; deleting — gone from the store
    await p.evaluate(() => App.go('home'));
    const [fc2] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-level]')]);
    await fc2.setFiles([]);
    await p.waitForSelector('.games');
    await p.click(`.grow[data-gid="${row.gid}"] [data-del]`); await p.click('[data-yes]');
    assert(await p.evaluate(() => App.game.importsOf(Progress.current()).length === 0 && !document.querySelector('.grow[data-gid^="i"]')), 'deleted');
    // the old analyser's address (the app's tile opens it): straight to the games
    await p.evaluate(() => { location.href = 'maia-level.html'; });
    await p.waitForSelector('.games [data-open-pgn]', { timeout: 30000 });
    assert(await p.evaluate(() => !location.hash && /index\.html|\/$/.test(location.pathname)), 'maia-level.html leads to the games');
    await p.close();
  },
};
