/* «🎲 Ходы в обучении» on the openings screen: every move that can be an opening card now, the most likely
   first. The chance counts in that pick() never gives the same card twice in a row (Drill.chances:
   ∝ w·(W − w), not w/W) — checked against real picks. Nothing checked → "nothing yet"; openings off in the
   player settings → a warning; the grown-up list: 1.e4 first, shared by every other opening. */
const { assert, openApp, onePlayer, shot } = require('./helpers');

const rows = p => p.evaluate(() => [...document.querySelectorAll('.oqlist li')].map(li => ({
  pct: li.querySelector('.oqp b').textContent, w: li.querySelector('.oqp small').textContent, line: li.querySelector('.oqline').textContent.trim(),
  target: li.querySelector('.oqline .mv:not(.pre)').className, note: li.querySelector('.oqbody small').textContent })));
const num = s => (s.startsWith('<') ? 0 : parseFloat(s.replace(',', '.')));

module.exports = {
  name: 'openings: the moves being learned, by chance',
  browser: true,
  async run(browser) {
    const kids = { italian: true, scandinavian: true, sicilian: true };
    let p = await openApp(browser, { storage: onePlayer({ lang: 'ru', drill: { on: kids, mv: {} } }) });

    // the list: openings off in the settings (the default) → a warning above it; 1.e4 of the Italian and
    // the Scandinavian is one move, first; then 1…c5
    await p.click('[data-op]'); await p.waitForTimeout(200);
    assert((await p.innerText('[data-queue]')).includes('Ходы в обучении'), 'the button above the list');
    await p.click('[data-queue]'); await p.waitForTimeout(150);
    let r = await rows(p);
    assert(r.length === 2 && r[0].line === '1.e4' && r[0].note.includes('и ещё в 1 дебюте') && r[1].line === '1.e4 c5', 'two first moves: ' + JSON.stringify(r));
    assert(r.every(x => /lv1/.test(x.target) && /^вес \d+$/.test(x.w)), 'red, with a weight: ' + JSON.stringify(r));
    assert(num(r[0].pct) >= num(r[1].pct), 'the most likely first: ' + r.map(x => x.pct).join(' '));
    assert(await p.isVisible('.oqoff'), 'openings are off in the settings: a warning');
    await shot(p, 'opqueue-kids');
    await p.click('[data-close]'); await p.waitForTimeout(100);
    assert(!(await p.isVisible('.opqueue')), 'closed');

    // 1.e4 learned: three cards (2.♘f3 after 1…e5, 2.exd5 after 1…d5, 1…c5); the chances against 6000 real
    // picks (the same card never twice in a row)
    const sim = await p.evaluate(() => {
      const pl = Progress.current(); pl.openingShare = 28;
      Drill.setLevel(pl, 'italian', Drill.items(OpeningBook.get('italian'))[0].key, 3);
      const cs = Drill.cards(pl), ch = Drill.chances(cs), W = cs.reduce((s, c) => s + c.weight, 0);
      const mk = c => c.key + ' ' + c.move.uci, n = {}, N = 6000;
      for (let i = 0; i < N; i++) { const c = Drill.pick(pl); n[mk(c)] = (n[mk(c)] || 0) + 1; }
      return cs.map((c, i) => ({ uci: c.move.uci, chance: ch[i], naive: c.weight / W, got: (n[mk(c)] || 0) / N }));
    });
    assert(sim.length === 3 && Math.abs(sim.reduce((s, x) => s + x.chance, 0) - 1) < 1e-9, 'three cards, the chances add up to 1 ' + JSON.stringify(sim));
    assert(sim.every(x => Math.abs(x.got - x.chance) < 0.025), 'the real picks follow the chances ' + JSON.stringify(sim));
    const low = sim.reduce((a, b) => (a.naive < b.naive ? a : b));
    assert(low.got > low.naive + 0.02, 'the lightest card comes more often than w/W: no repeats ' + JSON.stringify(low));

    // openings on → no warning; the next moves of both white openings, with their lines
    await p.click('[data-queue]'); await p.waitForTimeout(150);
    r = await rows(p);
    assert(!(await p.isVisible('.oqoff')), 'openings on: no warning');
    assert(r.length === 3 && !r.some(x => x.line === '1.e4') && r.some(x => /^1\.e4 e5 2\./.test(x.line)) && r.some(x => /^1\.e4 d5 2\./.test(x.line)), 'after 1.e4: its next moves, with the lines: ' + JSON.stringify(r));
    assert(r.every((x, i) => !i || num(r[i - 1].pct) >= num(x.pct)), 'the most likely first: ' + r.map(x => x.pct).join(' '));
    await p.click('[data-close]');
    assert(!p.errors.length, p.errors.join('\n'));
    await p.close();

    // nothing checked
    p = await openApp(browser, { storage: onePlayer({ lang: 'ru', openingShare: 28 }) });
    await p.click('[data-op]'); await p.waitForTimeout(200);
    await p.click('[data-queue]'); await p.waitForTimeout(150);
    assert((await rows(p)).length === 0 && (await p.innerText('.oqsub')).includes('Учить в уроках'), 'nothing checked: "nothing yet"');
    assert(!p.errors.length, p.errors.join('\n'));
    await p.close();

    // the grown-up list, every opening on: 1.e4 first, in all the other openings too
    p = await openApp(browser, { storage: onePlayer({ name: 'Папакот', lang: 'ru', openingShare: 28, drill: { on: {}, mv: {} } }) });
    // the first folder («Королевский рапид 2000»: 1.e4) on; then the second («Ферзевый блиц 2200»: 1.d4)
    const n = await p.evaluate(() => { const pl = Progress.current(); const ids = OpeningBook.list('adult').filter(g => g.group === 'kings-rapid-2000').map(g => g.id); ids.forEach(id => { pl.drill.on[id] = true; }); return ids.length; });
    await p.evaluate(() => App.go('openings', 'adult')); await p.waitForTimeout(250);
    await p.click('[data-queue]'); await p.waitForTimeout(200);
    r = await rows(p);
    assert(r[0].line === '1.e4' && r[0].w === 'вес 246' && r[0].note.includes(`и ещё в ${n - 1} дебютах`), 'grown-up: 1.e4 first, shared by the rest: ' + JSON.stringify(r[0]));
    assert(r.every((x, i) => !i || num(r[i - 1].pct) >= num(x.pct)), 'the most likely first: ' + r.map(x => x.pct).join(' '));
    await shot(p, 'opqueue-adult');
    await p.setViewportSize({ width: 1100, height: 800 }); await p.waitForTimeout(150);
    await shot(p, 'opqueue-adult-wide');
    await p.evaluate(() => { const pl = Progress.current(); pl.drill.on = {}; OpeningBook.list('adult').filter(g => g.group === 'queens-blitz-2200').forEach(g => { pl.drill.on[g.id] = true; }); Progress.save(); });
    await p.reload(); await p.waitForFunction(() => typeof App !== 'undefined' && document.querySelector('#app > :not(.boot)')); await p.waitForTimeout(150);
    await p.evaluate(() => App.go('openings', 'adult')); await p.waitForTimeout(250);
    await p.click('[data-queue]'); await p.waitForTimeout(200);
    const rq = await rows(p);
    assert(rq.length && rq.every(x => x.line.startsWith('1.d4')) && /и ещё в \d+ дебютах/.test(rq[0].note), 'the London folder: only its lines (1.d4…), the most shared first: ' + JSON.stringify(rq[0]));
    assert(!p.errors.length, p.errors.join('\n'));
    await p.close();
  },
};
