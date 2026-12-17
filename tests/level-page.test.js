/* maia-level.html — the level of a game by Maia-3, in the browser (the page version of tools/maia_level.py):
   a PGN file with several games is split into games (comments, clocks, variations — the main line only); a game
   opened from the file gives each player's verdict, the chart move by move, the likelihood by level and the
   untypical moves; the numbers are the Python tool's for the same game (fried-liver.pgn: White ≈ 2100, 800–2600;
   Black — Maia-3 600 — ≈ 900, 600–1700). Maia comes from jsDelivr (answered from node_modules). */
const path = require('path');
const { openPage, assert, shot, pkgDir } = require('./helpers');

module.exports = {
  name: 'the level page: a PGN → each player\'s level by Maia',
  browser: true,
  async run(browser) {
    assert(pkgDir('maia3-js') && pkgDir('onnxruntime-web') && pkgDir('chess.js'), 'npm install first (devDependencies: maia3-js, onnxruntime-web, chess.js)');
    const p = await openPage(browser, 'maia-level.html', { width: 900, height: 1200 });
    await p.waitForFunction(() => window.MaiaLevel);

    const split = await p.evaluate(() => {
      const two = '[Event "a"]\n[White "X"]\n\n1. e4 { [%clk 0:03:00] } e5 (1... c5 2. Nf3) 2. Nf3 $1 *\n\n[Event "b"]\n[White "Y"]\n\n1. d4 d5 *\n';
      const games = MaiaLevel.splitGames(two).map(MaiaLevel.parseGame);
      return [games.length, games.map(g => g.headers.White + ':' + g.plies.map(x => x.uci).join(' ')).join(' | '), MaiaLevel.splitGames('1. e4 e5 *').length,
        games[0].plies[2].prior.length, games[0].plies[2].fen.split(' ')[1]];
    });
    assert(split.join() === '2,X:e2e4 e7e5 g1f3 | Y:d2d4 d7d5,1,2,w', 'games split, comments and variations skipped, history kept: ' + split);

    await p.setInputFiles('#file', path.join(__dirname, 'pgn', 'fried-liver.pgn'));
    await p.waitForFunction(() => document.querySelector('#out section') && document.querySelector('#progress').hidden, null, { timeout: 180000 });
    const v = await p.$$eval('.verdict', vs => vs.map(x => [x.querySelector('.lv').textContent, x.querySelector('small').textContent]));
    assert(v[0][0] === '≈ 2100' && /^правдоподобно 800–2600; ходов 5; как сыграла бы Майя 2100 — 100%$/.test(v[0][1]), 'White as the Python tool: ' + v[0]);
    assert(v[1][0] === '≈ 900' && /^правдоподобно 600–1700; ходов 4;/.test(v[1][1]), 'Black (Maia-3 600) as the Python tool: ' + v[1]);
    const parts = await p.evaluate(() => [!!document.querySelector('svg.chart polyline'), document.querySelectorAll('.curve').length, document.querySelectorAll('table tr').length]);
    assert(parts[0] && parts[1] === 2 && parts[2] === 6, 'the chart, two likelihood curves, the table of 5 moves: ' + parts);
    await shot(p, 'level-page', true);
    assert(!p.errors.length, p.errors.join('\n'));
    await p.close();
  },
};
