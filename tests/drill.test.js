/* Opening cards inside a lesson (game/drill.js). The openings screen: "learn in lessons", the moves
   viewer (figurines / letters, colours, no brackets inside brackets). The lesson with the share 100%:
   - the first move: level 0 — the arrow (0 ⭐) → 1; another good move +1 ⭐ → 2; a mistake → 1;
     right twice → 3 (learned);
   - the next moves become "to learn" (red); a card starts at the start position and the way is played:
     a mistake on the way → the arrow, the card ends, that move −1 (red again); a right way → +1 ⭐ and
     that move +1 level (3 → 4 → 5); at 5+ (green) it is played by itself (no point for the way),
     but asked now and then (1/3 at 5, 1/9 at 6 …): right → +1, a miss → back to 4;
   - the history: the opening and "introduced / right / missed" with the move, a link to the position.
   Share 0 — no cards. The study is the Sicilian (we play Black: the opponent's 1.e4 comes by itself; our first
   move 1…c5 has other good moves — 1…e6, 1…d5 …). */
const { assert, openApp, onePlayer, shot } = require('./helpers');

const ID = 'sicilian', SEC = `.opsec[data-op="${ID}"]`;
const START = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3';        // after 1.e4: our 1…c5
const AFTER_E5 = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -';  // after 1.e4 c5 2.Nf3: our 2…e6
const st = p => p.evaluate(() => { const s = App.play.session(), c = s && s.card, dc = s && s.puzzle;
  return c ? { key: c.key, level: c.level, phase: dc.phase, arrow: dc.arrow, onTarget: dc.onTarget, i: dc.i } : { z: !!(s && s.z) }; });
async function waitTurn(p) { for (let i = 0; i < 80; i++) { const c = await st(p); if (!c.key || c.phase === 'player' || c.phase === 'done') return c; await p.waitForTimeout(50); } return st(p); }
const play = (p, kind) => p.evaluate(kind => {
  const s = App.play.session(), dc = s.puzzle, n = dc.node, b = dc.board.state;
  const acc = Drill.accepted(Progress.current(), n.parent.state);
  let m;
  if (kind === 'main') m = n.move;
  else if (kind === 'alt') { const u = [...acc].find(x => x !== n.uci); m = u && ChessCore.legal(b).find(x => ChessCore.uci(x) === u); }
  else m = ChessCore.legal(b).find(x => !acc.has(ChessCore.uci(x)));
  dc._attempt(m); return !!m;
}, kind);
const want = (p, key) => p.evaluate(k => { window.__want = k; }, key);
const lv = (p, key) => p.evaluate(k => Drill.stored(Progress.current(), 'sicilian', k), key);
async function card(p, key, actions) {
  await want(p, key);
  await p.evaluate(() => { const s = App.play.session(); if (!s.card || s.puzzle.phase === 'done') document.querySelector('#sheet [data-next]').click(); });
  await p.waitForTimeout(150);
  let c = await waitTurn(p);
  if (c.key !== key) throw new Error(`the card for ${key}, got ${JSON.stringify(c)}; levels ${JSON.stringify(await p.evaluate(() => Progress.current().drill.mv))}`);
  for (const a of actions) {
    if (a === 'wait') { await p.waitForTimeout(1200); c = await waitTurn(p); continue; }
    assert(await play(p, a), 'no move for ' + a);
    await p.waitForTimeout(80); c = await waitTurn(p);
  }
  for (let i = 0; i < 40 && c.phase !== 'done'; i++) { await p.waitForTimeout(50); c = await st(p); }
  await p.waitForTimeout(600);
  return c;
}

module.exports = {
  name: 'opening cards in lessons: levels, the way from the start, green moves, history',
  browser: true,
  async run(browser) {
    const p = await openApp(browser, { width: 400, height: 860, storage: onePlayer({ lang: 'ru', openingShare: 100 }) });
    assert((await p.evaluate(() => CONFIG.drill.defaultShare)) === 0, 'by default: no opening cards');
    // the openings screen: check the Sicilian
    await p.click('[data-op]'); await p.waitForTimeout(200);
    assert((await p.$$('.opsec')).length === 7, 'seven sections');
    await p.click(`${SEC} >> .opcheck`); await p.waitForTimeout(100);
    assert((await p.evaluate(() => Progress.current().drill.on)).sicilian, 'checked');
    await shot(p, 'drill-openings');
    // the viewer: figurines, the first move red (to learn), the rest grey, no brackets in brackets
    await p.click(`${SEC} >> [data-view]`); await p.waitForTimeout(150);
    let txt = await p.innerText('.opmoves');
    assert(txt.includes('♘f3') && !txt.includes('Nf3'), 'figurine notation by default');
    assert(!(await p.$('.opmoves .mv.alt')) && !txt.includes('(1… e6') && !txt.includes('(1…e6'), 'our other good moves are not shown');
    assert((await p.$$('.opmoves .mv.lv1')).length === 1 && (await p.$$('.opmoves .mv.lv0')).length > 5, 'only the first move is red');
    assert(await p.$$eval('.opmoves .var', vs => vs.every(v => !v.querySelector('.var'))), 'no brackets inside brackets');
    assert((await p.$$('.opmoves .opline')).length > 2, 'branching replies get their own paragraphs');
    await shot(p, 'drill-viewer');
    await p.click('.opfig [data-f="0"]'); await p.waitForTimeout(80);
    txt = await p.innerText('.opmoves');
    assert(txt.includes('Nf3') && !txt.includes('♘'), 'letters on the switch');
    await p.click('.opview [data-close]'); await p.waitForTimeout(100);

    // the lesson; the test chooses which card comes (window.__want)
    // levels by the opening's position, as the test thinks of them (stored per move: Drill.setLevel / stored)
    await p.evaluate(() => { window.LV = (pl, reset) => { if (reset) pl.drill.mv = {};
      return new Proxy({}, { set: (_, k, v) => { Drill.setLevel(pl, 'sicilian', k, v); return true; }, get: (_, k) => Drill.stored(pl, 'sicilian', k) }); }; });
    await p.evaluate(() => { DrillController.prototype.rnd = () => (window.__rnd ?? 0.99); Drill.maybe = pl => { const c = Drill.cards(pl); return c.find(x => x.key === window.__want) || null; }; App.go('home'); });
    await want(p, START);
    await p.click('[data-go]'); await p.waitForTimeout(200);
    const pts0 = await p.evaluate(() => Progress.current().points);
    const pts = () => p.evaluate(p0 => Progress.current().points - p0, pts0);

    // the first move 1…c5: arrow → 1, another good move → 2, a mistake → 1, right → 2 → 3
    let c = await waitTurn(p);
    assert(c.key === START && c.arrow, 'level 0: the arrow at once');
    await card(p, START, ['bad', 'main']);
    assert(await lv(p, START) === 1 && await pts() === 0, 'met: level 1, no points');
    await shot(p, 'drill-shown');
    await card(p, START, ['alt', 'wait', 'main']);
    assert(await lv(p, START) === 2 && await pts() === 1, 'another good move: +1 ⭐, level 2');
    await card(p, START, ['bad', 'main']);
    assert(await lv(p, START) === 1 && await pts() === 1, 'a mistake: level 1, no point');
    await card(p, START, ['main']); await card(p, START, ['main']);
    assert(await lv(p, START) === 3 && await pts() === 3, 'learned: level 3');

    // the next moves are to learn now: one per reply of the opponent (2.Nf3, 2.Bc4, 2.d4, 2.Nc3); the card
    // starts at the start: 1…c5 is played by the child
    const cards = await p.evaluate(S => [Drill.cards(Progress.current()).length, Drill.items(OpeningBook.get('sicilian')).filter(it => it.before.join() === S).length], START);
    assert(cards[0] === cards[1] && cards[0] >= 3, 'a move to learn after each reply of the opponent, got ' + cards);
    await card(p, AFTER_E5, ['bad', 'main']);   // a mistake on the way: the card ends
    assert(await lv(p, START) === 2 && await pts() === 3 && await lv(p, AFTER_E5) === 0, 'a mistake on the way: 1…c5 → 2, the target not reached');
    await card(p, START, ['main']);              // 1…c5 is red again: learn it back
    assert(await lv(p, START) === 3 && await pts() === 4, '1…c5 learned again');
    await card(p, AFTER_E5, ['main', 'main']);   // the way (+1 ⭐, 1…c5 → 4), then the new move by the arrow
    assert(await lv(p, START) === 4 && await lv(p, AFTER_E5) === 1 && await pts() === 5, 'the way: +1 ⭐; met the new move');
    await shot(p, 'drill-way');
    await card(p, AFTER_E5, ['main', 'main']);   // the way (+1, 1…c5 → 5 green) and the move by heart (+1)
    assert(await lv(p, START) === 5 && await lv(p, AFTER_E5) === 2 && await pts() === 7, 'way + move: +2 ⭐, 1…c5 green');
    await card(p, AFTER_E5, ['main']);           // 1…c5 green: played by itself, no point for the way
    assert(await lv(p, AFTER_E5) === 3 && await pts() === 8, 'green moves are played by themselves');

    // the history
    const D = (await p.evaluate(() => Progress.current().history)).filter(e => e.k === 'd');
    const xs = D.map(e => e.x).reverse().join();
    assert(xs === 'shown,ok,fail,ok,ok,fail,ok,shown,ok,ok', 'history: ' + xs);
    await p.evaluate(() => App.go('history')); await p.waitForTimeout(200); await p.$$eval('details.hday', a => a.forEach(d => { d.open = true; }));   // the days are folded
    const rows = await p.$$eval('a.hrow.op', a => a.map(x => [x.innerText.replace(/\s+/g, ' '), x.href]));
    assert(rows.some(([t]) => /Сицилианская защита.*(Ознакомл\w*|Знакомство) с 1…c5/.test(t)) && rows.some(([t]) => /Успешно: 2…e6/.test(t)) && rows.some(([t]) => /Неуспешно: 1…c5/.test(t)), 'history rows: ' + rows.map(r => r[0]).join(' | '));
    const link = rows.find(([t]) => /2…e6/.test(t))[1];
    assert(link.startsWith('https://lichess.org/analysis/standard/rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R_b_KQkq_') && link.endsWith('?color=black'), 'the link opens the position: ' + link);
    await shot(p, 'drill-history');

    // the viewer: 1…c5 green, 2…e6 (after 2.Nf3) yellow, the moves after the other replies and after 2…e6 red
    await p.evaluate(() => App.go('openings')); await p.waitForTimeout(150);
    await p.click(`${SEC} >> [data-view]`); await p.waitForTimeout(150);
    const reds = await p.evaluate(() => { const pl = Progress.current(), g = OpeningBook.get('sicilian'); return Drill.items(g).filter(it => Drill.colour(pl, g, it.key) === 'red').length; });
    const seen = await p.$$eval('.opmoves .mv', ms => ['lv5', 'lv3', 'lv1'].map(c => ms.filter(m => m.classList.contains(c)).map(m => m.textContent)));
    // red: every red move at least once (a transposition shows the same move twice: 2.Nf3 e6 3.Bc4 a6 = 2.Bc4 e6 3.Nf3 a6)
    assert(seen[0].length === 1 && seen[1].length === 1 && seen[2].length >= reds && reds > 2, `colours: green, yellow, red ×${reds}: ` + JSON.stringify(seen));
    await shot(p, 'drill-viewer-learned');
    await p.click('.opview [data-close]');

    // green moves are asked now and then (the test forces it): right → +1 level, light → green
    await p.evaluate(() => { window.__rnd = 0; App.go('home'); });
    const next = () => p.evaluate(() => Drill.cards(Progress.current())[0].key);
    const lesson = async () => { const k = await next(); await want(p, k); await p.click('[data-go]'); await p.waitForTimeout(200); return k; };
    await card(p, await lesson(), ['main', 'main', 'main']);
    assert(await lv(p, START) === 6, 'a green move asked and played right: 5 → 6, got ' + await lv(p, START));
    // a dark move (10) asked and missed: back to yellow (4), the card ends, a fail row in the history
    await p.evaluate(k => { Drill.setLevel(Progress.current(), 'sicilian', k, 10); Progress.save(); }, START);
    await p.evaluate(() => App.go('openings')); await p.waitForTimeout(150);
    await p.click(`${SEC} >> [data-view]`); await p.waitForTimeout(150);
    assert((await p.$$('.opmoves .mv.lv7')).length === 1, 'level 10: dark green');
    await p.click('.opview [data-close]');
    await p.evaluate(() => App.go('home'));
    await card(p, await lesson(), ['bad', 'main']);   // the arrow shows the move, then the card ends
    assert(await lv(p, START) === 4, 'a dark move missed: back to 4, got ' + await lv(p, START));
    const last = (await p.evaluate(() => Progress.current().history)).find(e => e.k === 'd');
    assert(last.x === 'fail' && last.v.startsWith('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b'), 'the miss is in the history');
    await p.evaluate(() => { window.__rnd = 0.99; });

    // the leaves (our last move of a line) keep coming back: yellow ones like red, green ones less often
    const W = await p.evaluate(() => {
      const pl = Progress.current(), g = OpeningBook.get('sicilian'), its = Drill.items(g), lv = LV(pl, true);
      for (const it of its) lv[it.key] = 3;
      const leaves = its.filter(it => it.leaf), c3 = Drill.cards(pl);
      const okLeaves = c3.length === leaves.length && c3.every(c => c.leaf && c.weight === 1);
      for (const it of its) lv[it.key] = 5;
      const c5 = Drill.cards(pl).map(c => c.weight);
      lv[leaves[0].key] = 7;
      const w7 = Drill.cards(pl).find(c => c.key === leaves[0].key).weight;
      Progress.save();
      return { n: its.length, leaves: leaves.length, okLeaves, c5: [...new Set(c5)], w7, key: leaves[0].key, deep: leaves[0].before.length };
    });
    assert(W.leaves > 1 && W.leaves < W.n && W.okLeaves, 'all yellow: only the leaves are cards, as likely as red ones ' + JSON.stringify(W));
    assert(W.c5.length === 1 && Math.abs(W.c5[0] - 1 / 3) < 1e-9 && Math.abs(W.w7 - 1 / 27) < 1e-9, 'green leaves: 1/3 at 5, 1/27 at 7 ' + JSON.stringify(W));
    await p.evaluate(k => { const lv = LV(Progress.current()), its = Drill.items(OpeningBook.get('sicilian'));
      its.slice(0, 4).forEach(it => { lv[it.key] = 6; }); its.slice(4, 7).forEach(it => { lv[it.key] = 3; }); its.slice(7, 9).forEach(it => { lv[it.key] = 1; }); lv[its[0].key] = 8; App.go('openings'); });
    await p.waitForTimeout(150);
    const widths = await p.$$eval(`${SEC} >> .mbar i`, is => is.map(i => i.style.width));
    assert(widths.filter(w => parseFloat(w) > 0).length === 5, 'the bar: dark, green, light, yellow, red — ' + widths);
    await shot(p, 'drill-bar-green');
    await p.evaluate(k => { const lv = LV(Progress.current()), its = Drill.items(OpeningBook.get('sicilian'));
      for (const it of its) lv[it.key] = 5; lv[k] = 7; Progress.save(); }, W.key);
    // a green leaf card (the way by itself): right → +1 (7 → 8), then a mistake → back to yellow (4)
    await p.evaluate(() => App.go('home'));
    await want(p, W.key); await p.click('[data-go]'); await p.waitForTimeout(200);
    await card(p, W.key, ['wait', 'wait', 'main']);   // a long way: all by itself
    const lvi = k => p.evaluate(k => Drill.stored(Progress.current(), 'sicilian', k), k);
    assert(await lvi(W.key) === 8, 'a green leaf right: 7 → 8, got ' + await lvi(W.key));
    assert(await p.isVisible('#sheet .drill-lv b.mv.lv7'), 'the level shows as "know perfectly"');
    await card(p, W.key, ['wait', 'wait', 'bad', 'main']);
    assert(await lvi(W.key) === 4, 'a green leaf missed: back to 4, got ' + await lvi(W.key));

    // "All familiar": every move at least level 1 — no meeting by the arrow
    await p.evaluate(() => { const pl = Progress.current(); pl.drill.mv = {}; Progress.save(); App.go('openings'); });
    await p.waitForTimeout(150);
    const famBox = `${SEC} >> .opfam input`;
    assert(!(await p.isChecked(famBox)), '"all familiar" is off at first');
    await p.check(famBox); await p.waitForTimeout(100);
    const F = await p.evaluate(() => { const pl = Progress.current(), g = OpeningBook.get('sicilian');
      return { fam: Drill.isFam(pl, 'sicilian'), lv: Drill.levelOf(pl, 'sicilian', Drill.items(g)[0].key), card: Drill.cards(pl).map(c => c.level) }; });
    assert(F.fam && F.lv === 1 && F.card.length === 1 && F.card[0] === 1, '"all familiar": level 1, no arrow ' + JSON.stringify(F));
    assert(/(учим|1)/.test(await p.innerText(`${SEC} >> .opmastery small`)), 'the mastery line');
    await shot(p, 'drill-familiar');
    await p.evaluate(() => App.go('home'));
    await want(p, START); await p.click('[data-go]'); await p.waitForTimeout(200);
    const cf = await waitTurn(p);
    assert(cf.key === START && !cf.arrow, 'a familiar move is asked by heart at once');
    await card(p, START, ['main']);
    assert(await lv(p, START) === 2, 'familiar 1 → 2');
    await p.evaluate(() => { Progress.setDrillFam(Progress.current(), 'sicilian', false); });

    // share 0: no opening cards even with moves to learn
    await p.evaluate(() => { Progress.updatePlayer(Progress.current().id, { openingShare: 0 }); delete Drill.maybe; App.go('home'); });
    assert(!p.errors.length, p.errors.join('\n'));
    await p.close();
  },
};
