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
    const p = await openPage(browser, 'maia-level.html?lang=ru', { width: 900, height: 1200 });   // the Russian words (the browser's would be English)
    await p.waitForFunction(() => window.MaiaLevel);

    const split = await p.evaluate(() => {
      const two = '[Event "a"]\n[White "X"]\n\n1. e4 { [%clk 0:03:00] } e5 (1... c5 2. Nf3) 2. Nf3 $1 *\n\n[Event "b"]\n[White "Y"]\n\n1. d4 d5 *\n';
      const games = MaiaLevel.splitGames(two).map(MaiaLevel.parseGame);
      // Lichess: two comments in a row (chess.js alone refuses them), a comment in a variation, a line comment
      const li = MaiaLevel.parseGame('[Event "c {x}"]\n[White "Z"]\n\n1. d4 { [%eval 0.0] [%clk 0:05:00] } 1... d5 { [%eval 0.27] } { D00 Queen\'s Pawn } 2. Bf4?! { (0.1 → 0.5) Inaccuracy. } (2. c4 { best }) 2... c5 ; a remark\n3. c3 1/2-1/2\n');
      if (li.plies.map(x => x.uci).join() !== 'd2d4,d7d5,c1f4,c7c5,c2c3' || li.headers.Event !== 'c {x}') throw new Error('lichess: ' + li.plies.map(x => x.uci) + ' ' + li.headers.Event);
      return [games.length, games.map(g => g.headers.White + ':' + g.plies.map(x => x.uci).join(' ')).join(' | '), MaiaLevel.splitGames('1. e4 e5 *').length,
        games[0].plies[2].prior.length, games[0].plies[2].fen.split(' ')[1]];
    });
    assert(split.join() === '2,X:e2e4 e7e5 g1f3 | Y:d2d4 d7d5,1,2,w', 'games split, comments and variations skipped, history kept: ' + split);

    await p.setInputFiles('#file', path.join(__dirname, 'pgn', 'fried-liver.pgn'));
    await p.waitForFunction(() => document.querySelector('#out section') && document.querySelector('#progress').hidden, null, { timeout: 180000 });
    const v = await p.$$eval('.verdict', vs => vs.map(x => [x.querySelector('.lv').textContent, x.querySelector('small').textContent]));
    assert(v[0][0] === '≈ 2100' && /^правдоподобно 800–2600; ходов 5; как сыграла бы Майя 2100 — 100%$/.test(v[0][1]), 'White as the Python tool: ' + v[0]);
    assert(v[1][0] === '≈ 900' && /^правдоподобно 600–1700; ходов 4;/.test(v[1][1]), 'Black (Maia-3 600) as the Python tool: ' + v[1]);
    // the pools: as many Maias as MAIA_N (all loaded), Stockfish — up to SF_N workers, more than one when there are cores
    const pools = await p.evaluate(() => MaiaLevel.pools());
    assert(pools.maia === pools.MAIA_N && pools.sf >= 1 && pools.sf <= pools.SF_N && (pools.SF_N === 1 || pools.sf > 1), 'Maia\'s copies and Stockfish\'s workers: ' + JSON.stringify(pools));
    if (process.env.CORES) console.log('    pools:', JSON.stringify(pools));
    const parts = await p.evaluate(() => [!!document.querySelector('svg.chart polyline'), document.querySelectorAll('.curve').length, document.querySelectorAll('table tr').length]);
    assert(parts[0] && parts[1] === 2 && parts[2] === 6, 'the chart, two likelihood curves, the table of 5 moves: ' + parts);
    // the levels: searched coarse to fine — fewer than the 21 of the full grid, the same verdicts
    const checked = await p.$$eval('details p.muted', ps => ps.map(x => x.textContent).filter(t => t.startsWith('Проверено')).map(t => +t.split(' ')[1]));
    assert(checked.length === 2 && checked.every(n => n >= 5 && n <= 21) && checked.some(n => n < 21), 'levels searched coarse to fine (White here is likely almost anywhere — all 21; Black — fewer): ' + checked);

    // the analyser: the game on the board, Stockfish on every position, the moves to step through
    assert(await p.isVisible('#viewer') && (await p.$$('#moves .mv')).length === 17, 'the board and the 17 moves of the game');
    await p.waitForFunction(() => document.querySelector('#stSF').classList.contains('ok'), null, { timeout: 180000 });
    const sf = await p.evaluate(() => { const g = MaiaLevel.games()[0]; return [g.ev.length, g.ev.every(Boolean), JSON.stringify({ mate: g.ev[17].mate, win: g.ev[17].win })]; });
    assert(sf[0] === 18 && sf[1] && sf[2] === '{"mate":0,"win":"w"}', 'Stockfish judged all 18 positions, the last one — White mated: ' + sf);
    await p.click('[data-go="last"]');
    assert(await p.textContent('#moves .mv.on') === '♕f7#' && (await p.textContent('#sfline')).includes('#'), '⏭ — the last position, mate');
    await p.click('[data-go="first"]'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
    assert(await p.evaluate(() => MaiaLevel.state.ply) === 2 && await p.textContent('#moves .mv.on') === 'e5', 'the arrows step through the moves');
    assert((await p.$$('#board img')).length === 32 && (await p.$$('#board .sq.last')).length === 2, 'the position on the board, the last move marked');
    await p.click('#moves .mv[data-ply="11"]');
    assert(await p.evaluate(() => MaiaLevel.state.ply) === 11 && (await p.$$('#board img')).length === 29, 'a move clicked → its position (6. Nxf7: three pawns taken by then)');
    // Maia's expectations at the levels found: every position but the mate, the moves that make 90%
    const ex = await p.evaluate(() => { const g = MaiaLevel.games()[0]; return { n: g.expect.filter(Boolean).length, x0: g.expect[0], x11: g.expect[11], last: g.expect[17] }; });
    assert(ex.n === 17 && !ex.last, 'expectations for the 17 positions before the mate: ' + ex.n);
    assert(ex.x0.c === 'w' && ex.x0.elo === 2100 && ex.x0.oppo === 900 && ex.x0.cum >= 0.9 && ex.x0.cum - ex.x0.list[ex.x0.list.length - 1].p < 0.9 && ex.x0.played.uci === 'e2e4',
      'the start: White at ≈ 2100 against ≈ 900, 90% of the moves: ' + JSON.stringify(ex.x0).slice(0, 300));
    assert(ex.x11.c === 'b' && ex.x11.elo === 900 && ex.x11.played.uci === 'e8f7', 'after 6. Nxf7: Black at ≈ 900, played 6… Kxf7: ' + JSON.stringify(ex.x11).slice(0, 200));
    await p.click('#moves .mv[data-ply="10"]');
    const box = await p.textContent('#maiabox');
    assert(/Чего ждать от белых уровня ≈ 2100/.test(box) && (await p.textContent('#maiabox .played .xm')).startsWith('♘xf7'), 'the panel under the board, the move played marked: ' + box);
    // the arrows: one per expected move, in its class's colour once Stockfish has judged it (blue before); Stockfish's
    // best move outside them — one more, dark green, only when none of them is dark green
    await p.waitForFunction(() => document.querySelector('#stSF').classList.contains('ok'), null, { timeout: 180000 });
    for (const ply of [0, 4, 10, 11, 14]) {
      await p.evaluate(n => MaiaLevel.go(n), ply);
      const a = await p.evaluate(n => {
        const g = MaiaLevel.games()[0], ex = g.expect[n], best = g.ev[n].best, C = MaiaLevel.CLASSES, lines = [...document.querySelectorAll('#board svg.arrows line')];
        const ks = ex.list.map(x => MaiaLevel.expClass(g, n, x).k), cols = ks.map(k => C[k].col), own = !ex.list.some(x => x.uci === best) && !ks.includes(0);
        return { n: lines.length, want: ex.list.length + (own ? 1 : 0), blue: lines.filter(l => l.getAttribute('stroke') === '#2D7FF9').length,
          same: lines.slice(0, ex.list.length).every((l, k) => l.getAttribute('stroke') === cols[k]),
          extra: !own || (lines[lines.length - 1].getAttribute('stroke') === C[0].col && lines[lines.length - 1].hasAttribute('stroke-dasharray')
            && /Лучший ход Stockfish/.test(document.querySelector('#maiabox').textContent)),
          dashed: document.querySelectorAll('#board svg.arrows line[stroke-dasharray]').length === (own ? 1 : 0), tag: document.querySelectorAll('#maiabox .sft').length };
      }, ply);
      assert(a.n === a.want && !a.blue && a.same && a.extra && a.dashed && !a.tag, `ply ${ply}: arrows ${JSON.stringify(a)}`);
    }
    // the views under the board: players 300 stronger (2100 → 2400), and back; the arrows follow the view shown
    await p.evaluate(() => MaiaLevel.go(0));
    await p.click('#maiabox [data-shift="300"]');
    await p.waitForFunction(() => /Чего ждать от белых уровня ≈ 2400/.test(document.querySelector('#maiabox').textContent), null, { timeout: 60000 });
    await p.waitForFunction(() => { const g = MaiaLevel.games()[0], ex = MaiaLevel.viewExpect(g, 0); return ex.list.every(x => MaiaLevel.expClass(g, 0, x)); }, null, { timeout: 120000 });
    const vw = await p.evaluate(() => { const g = MaiaLevel.games()[0], ex = MaiaLevel.viewExpect(g, 0); return { elo: ex.elo, oppo: ex.oppo, n: ex.list.length, own: MaiaLevel.ownBest(g, 0, ex) ? 1 : 0, lines: document.querySelectorAll('#board svg.arrows line').length }; });
    assert(vw.elo === 2400 && vw.oppo === 900 && vw.lines === vw.n + vw.own, 'the view +300: ' + JSON.stringify(vw));
    await p.click('#maiabox [data-shift="0"]');
    assert(/Чего ждать от белых уровня ≈ 2100/.test(await p.textContent('#maiabox')), 'back to the level found');
    // the moves: each in its class (centipawns lost); a mark goes with the class; organic — no expected move of a better class
    const mv = await p.evaluate(() => {
      const g = MaiaLevel.games()[0], C = MaiaLevel.CLASSES;
      return g.plies.map((pl, i) => {
        const j = MaiaLevel.judgeMove(g, i), ex = g.expect[i];
        const better = ex.list.some(x => MaiaLevel.expClass(g, i, x).k < j.k);
        return { ok: j.mark === (C[j.k].mark || null) && (!j.organic || (!!j.mark && !better)) && (!j.mark || j.organic === !better), k: j.k, mark: j.mark, organic: j.organic };
      });
    });
    assert(mv.every(x => x.ok) && (await p.$$('#moves .mv.cl')).length === 17, 'the classes and the marks of the moves: ' + JSON.stringify(mv));
    // the story: who, how it ended, the moves as links to the board
    await p.waitForFunction(() => !document.querySelector('#story').hidden && /Итог/.test(document.querySelector('#storytext').textContent));
    const st = await p.textContent('#storytext');
    const marks = await p.evaluate(() => { const g = MaiaLevel.games()[0]; return g.plies.map((_, i) => MaiaLevel.judgeMove(g, i).mark).filter(Boolean); });
    // the mistakes are moments: yellow and orange — important, red and maroon — turning points; each mark coloured by how
    // likely the mistake was (red — easy to avoid, yellow — slippery, green — almost everyone goes wrong)
    const mk = await p.evaluate(() => { const g = MaiaLevel.games()[0]; return g.plies.map((_, i) => ({ i, j: MaiaLevel.judgeMove(g, i), b: MaiaLevel.badShare(g, i) })).filter(x => x.j.mark); });
    // the story goes in the order of the game; a turning point or an important moment begins a paragraph, the ones worth
    // a look go on in it; every mistake is told
    const tell = await p.evaluate(() => {
      const g = MaiaLevel.games()[0], ps = [...document.querySelectorAll('#storytext p.tell')];
      const order = ps.flatMap(p => [...p.querySelectorAll('.mref')].map(a => +a.dataset.ply));
      const notes = g.notes.map((n, i) => (n ? { i, k: n.k } : null)).filter(Boolean);
      const turns = ps.filter(p => p.querySelector('.turn')).map(p => p.textContent.startsWith('Переломный момент.') && +p.querySelector('.mref').dataset.ply);
      return { order, notes, starts: ps.map(p => +p.querySelector('.mref').dataset.ply), turns };
    });
    const firsts = tell.notes.map(n => n.i);
    assert(mk.every(x => x.b != null) && mk.every(x => tell.notes.some(n => n.i === x.i && n.k === (x.j.k >= 5 ? 0 : 1))), 'every mistake told, as a turning point or an important moment: ' + JSON.stringify(tell.notes));
    assert(tell.notes.filter(n => n.k < 2).every(n => tell.starts.includes(n.i)) && firsts.every((x, k) => !k || x > firsts[k - 1])
      && tell.order.filter(x => firsts.includes(x)).every((x, k, a) => !k || x >= a[k - 1]), 'in the order of the game, a paragraph per important moment: ' + JSON.stringify(tell));
    assert(!/Переломные моменты|Важные моменты|Достойно внимания/.test(st), 'no group headings any more');
    const turnNotes = tell.notes.filter(n => n.k === 0).map(n => n.i);
    assert(JSON.stringify(tell.turns) === JSON.stringify(turnNotes), 'each turning point — a paragraph beginning «Переломный момент.»: ' + JSON.stringify([tell.turns, turnNotes]));
    // the comment on a half-move — under the board in the position after it only (the story's link opens the one before)
    const ni = tell.notes[0].i;
    await p.evaluate(n => MaiaLevel.go(n), ni);
    const n1 = await p.evaluate(() => document.querySelector('#note').hidden || document.querySelectorAll('#note .nt').length);
    await p.evaluate(n => MaiaLevel.go(n + 1), ni);
    const n2 = await p.evaluate(n => document.querySelectorAll('#note .nt').length === 1 && document.querySelector(`#note .nt > .mref[data-ply="${n}"]`) != null, ni);
    assert(n1 === true && n2, 'the comment on the move under the board, after it only: ' + [n1, n2]);
    const cols = await p.$$eval('#moves .mv .mk', ms => ms.map(m => m.style.color));
    const want = mk.map(x => (x.b < 0.35 ? 'rgb(217, 52, 59)' : x.b <= 0.75 ? 'rgb(226, 168, 0)' : 'rgb(22, 114, 58)'));
    assert(JSON.stringify(cols) === JSON.stringify(want), 'the marks coloured by how likely the mistake was: ' + JSON.stringify([cols, want]));
    assert(/Белые — Тёма/.test(st) && /закончилась матом: 9\.♕f7# — победа белых/.test(st) && /Майя оценивает белых на ≈ 2100/.test(st) && /Итог/.test(st), 'the story: ' + st.slice(0, 400));
    await p.click('#storytext .mref'); const ref = await p.evaluate(() => [MaiaLevel.state.ply, document.querySelector('#maiabox').textContent]);
    assert(ref[0] === 16 && /Чего ждать от белых/.test(ref[1]), 'a move in the story (9.♕f7#) → the position before it, what was expected of White there: ' + ref);
    // the levels by hand: «Пересчитать» → Maia's expectations at them, the story rebuilt; the notifier shows the work
    assert(await p.inputValue('#lvw') === '2100' && await p.inputValue('#lvb') === '900' && /автоматически/.test(await p.textContent('#lvnote')), 'the levels found, in the control');
    await p.fill('#lvw', '1200'); await p.fill('#lvb', '1500'); await p.click('#relevel');
    await p.waitForFunction(() => { const g = MaiaLevel.games()[0]; return g.lv && g.lv.manual; }, null, { timeout: 120000 });
    const re = await p.evaluate(() => { const g = MaiaLevel.games()[0]; return [g.expect[0].elo, g.expect[0].oppo, g.expect[11].elo]; });
    assert(JSON.stringify(re) === '[1200,1500,1500]', 'the expectations at the levels set by hand: ' + re);
    await p.waitForFunction(() => /заданных вручную: белые 1200, чёрные 1500/.test(document.querySelector('#storytext').textContent) && /вручную/.test(document.querySelector('#lvnote').textContent));
    await p.waitForFunction(() => document.querySelector('#bg').classList.contains('done') && /Всё посчитано за \d+:\d\d/.test(document.querySelector('#bgtext').textContent), null, { timeout: 180000 });
    // the board turned: White at the top, the h1 rook in the top left corner
    await p.click('[data-go="first"]'); await p.click('#flip');
    assert(await p.evaluate(() => MaiaLevel.state.flip && document.querySelector('#board .sq img').getAttribute('src') === PIECES_CLASSIC.R), 'the board turned for Black');
    await p.keyboard.press('f');
    assert(await p.evaluate(() => !MaiaLevel.state.flip && document.querySelector('#board .sq img').getAttribute('src') === PIECES_CLASSIC.r), 'F turns it back');
    await shot(p, 'level-page', true);
    // the languages: the switch draws everything again — the page, the story, the results — in the language picked;
    // no Russian left in the others, no key shown for a word
    const KEYS = /\b(sfOwn|stepSF|introLevels|organicNote|expectHead|curveSum|readyCopies|sumH|replyGood|lvAuto|showOnBoard)\b/;   // camelCase keys: never words
    for (const [l, word] of [['en', 'Game analysis'], ['el', 'Ανάλυση παρτίδας'], ['uz', 'Partiya tahlili'], ['kk', 'Партияны талдау']]) {
      await p.selectOption('#lang', l); await p.waitForTimeout(150);
      const page = await p.evaluate(() => ({ h1: document.querySelector('h1').textContent, lang: document.documentElement.lang, text: document.querySelector('main').innerText,
        story: document.querySelector('#storytext').innerText, url: location.search }));
      assert(page.h1 === word && page.lang === l && page.url.includes('lang=' + l), `${l}: the page — ` + JSON.stringify([page.h1, page.lang, page.url]));
      assert(!KEYS.test(page.text), `${l}: a key instead of a word: ` + (page.text.match(KEYS) || [])[0]);
      if (l !== 'kk') assert(!/[А-Яа-яЁё]{3,}/.test(page.text.replace(/Тёма|Барсик|Русский|Қазақша/g, '')), `${l}: Russian left: ` + (page.text.replace(/Тёма|Барсик|Русский|Қазақша/g, '').match(/.{0,40}[А-Яа-яЁё]{3,}.{0,40}/) || [])[0]);
      assert(page.story.length > 300, `${l}: the story drawn again`);
    }
    await p.selectOption('#lang', 'en');   // the story is drawn again on the next frame
    await p.waitForFunction(() => /White — Тёма/.test(document.querySelector('#storytext').textContent), null, { timeout: 5000 }).catch(() => {});
    assert(/White — Тёма/.test(await p.textContent('#storytext')) && /Summary/.test(await p.textContent('#storytext')), 'the story in English');
    await shot(p, 'level-page-en', true);
    await p.selectOption('#lang', 'ru');
    await p.waitForFunction(() => /Белые — Тёма/.test(document.querySelector('#storytext').textContent), null, { timeout: 5000 }).catch(() => {});
    { const st = await p.textContent('#storytext'); assert(/Белые — Тёма/.test(st), 'and back in Russian: ' + st.slice(0, 200)); }
    assert(!p.errors.length, p.errors.join('\n'));
    await p.close();
  },
};
