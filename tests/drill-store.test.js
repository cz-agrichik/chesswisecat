/* How the opening progress is kept: a level per MOVE IN A POSITION ("<position> <uci>", drill.mv), not per
   opening — the same move in the same position is the same knowledge in every opening (regrouping keeps it),
   another move in the same position is another knowledge. Old progress (drill.lv[opening][position]) is
   converted when the player is loaded; what can't be converted stays as it was. */
const { assert, openApp, onePlayer } = require('./helpers');

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
const AFTER_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6';

module.exports = {
  name: 'opening progress: per move in a position, the old format converted',
  browser: true,
  async run(browser) {
    const old = { on: { italian: true }, lv: { italian: { [START]: 3, [AFTER_E5]: 2 }, 'a-center-line': { [START]: 5 }, gone: { 'x w - -': 4 } } };
    // the history also has a card and a run of an opening that is gone from the catalog (chapters regrouped)
    const gone = [{ t: 3, k: 'd', id: 'a-center-main', v: AFTER_E5 + ' 0 2', m: '2.d4', x: 'ok', s: 0 }, { t: 2, k: 'o', id: 'a-center-main', s: 5 }];
    const p = await openApp(browser, { storage: onePlayer({ name: 'Папакот', drill: old, history: gone.concat([{ t: 1, id: 'z', v: 'fork', r: 500, s: 2, d: 0, R: 120 }]) }) });
    const r = await p.evaluate(([S, E]) => {
      const pl = Progress.current();
      return { mv: pl.drill.mv, lv: pl.drill.lv, it: Drill.levelOf(pl, 'italian', S), ac: Drill.levelOf(pl, 'a-center-line', S),
        qg: Drill.levelOf(pl, 'queens-gambit', S), e5: Drill.levelOf(pl, 'italian', E), acE5: Drill.levelOf(pl, 'a-center-line', E) };
    }, [START, AFTER_E5]);
    assert(r.mv[START + ' e2e4'] === 5 && r.mv[AFTER_E5 + ' g1f3'] === 2, 'converted to "<position> <move>", the higher of two openings: ' + JSON.stringify(r.mv));
    assert(JSON.stringify(r.lv) === JSON.stringify({ gone: { 'x w - -': 4 } }), 'what can\'t be converted stays: ' + JSON.stringify(r.lv));
    assert(r.it === 5 && r.ac === 5, '1.e4 is one knowledge in both openings');
    assert(r.qg === 0, '1.d4 in the same position is another knowledge');
    assert(r.e5 === 2 && r.acE5 === 0, 'after 1.e4 e5: Nf3 (King\'s Pawn) and d4 (Center Game) are different moves');
    // saved in the new format: a reload keeps it
    await p.reload(); await p.waitForFunction(() => typeof App !== 'undefined' && document.querySelector('#app > :not(.boot)'));
    const r2 = await p.evaluate(S => { const pl = Progress.current(); Drill.setLevel(pl, 'a-center-line', S, 6); return Drill.levelOf(pl, 'italian', S); }, START);
    assert(r2 === 6, 'learned in one opening — known in the other');
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('chesswisecat.v1')).players[0].drill);
    assert(saved.mv && saved.mv[START + ' e2e4'] === 5 && !(saved.lv && saved.lv.italian), 'stored in the new format');
    // the history: the gone opening's rows have no name, and never its id
    await p.evaluate(() => App.go('history')); await p.waitForTimeout(200);
    const rows = await p.$$eval('.hrow.op', a => a.map(x => x.innerText.replace(/\s+/g, ' ')));
    assert(rows.length === 2 && rows.every(t => !t.includes('a-center')) && rows.some(t => /: 2\.d4/.test(t)) && rows.some(t => /\+5 ⭐/.test(t)),
      'rows of an opening gone from the catalog: ' + rows.join(' | '));
    assert(!p.errors.length, p.errors.join('\n'));
    await p.close();
  },
};
