/* Which opening card comes: a red move by weight 1 + every move of ours behind it in the checked openings
   (the same move in several openings — all their trees; a chapter that starts after it, its first moves
   played by themselves, too), so the trunk is learned first: 1.e4 that many openings start with comes
   before anything else. Leaves keep their weights (yellow 1, green less). */
const { assert, openApp, onePlayer } = require('./helpers');

module.exports = {
  name: 'opening cards: a move weighs as much as it opens',
  browser: true,
  async run(browser) {
    const p = await openApp(browser, { storage: onePlayer({ name: 'Папакот', drill: { on: { italian: true }, mv: {} } }) });
    const r = await p.evaluate(() => {
      const pl = Progress.current(), mk = it => it.key + ' ' + it.move.uci;
      const one = Drill.cards(pl), its = Drill.items(OpeningBook.get('italian'));
      // one opening: only its first move can be asked, and everything is behind it
      const a = { n: one.length, w: one[0] && one[0].weight, items: its.length, first: one[0] && mk(one[0]) === mk(its[0]) };
      // two openings that start with 1.e4: one card, the moves behind it in both
      pl.drill.on['a-center-line'] = true;
      const two = Drill.cards(pl), cl = Drill.items(OpeningBook.get('a-center-line'));
      const e4 = two.filter(c => c.key === its[0].key && c.move.uci === 'e2e4');
      const behind = new Set(its.slice(1).map(mk).concat(cl.filter(it => it.before.includes(its[0].key)).map(mk)));
      behind.delete(mk(its[0]));
      // learn 1.e4: the next moves of both openings come, each by what is behind it
      Drill.setLevel(pl, 'italian', its[0].key, 3);
      const next = Drill.cards(pl).map(c => ({ uci: c.move.uci, w: c.weight, b: c.behind, leaf: c.leaf }));
      // a chapter that starts after 1.e4 c5 (1.e4 played by itself) is behind 1.e4 too
      pl.drill.on = { 'a-center-line': true, 'a-sicilian-nd4': true }; pl.drill.mv = {};   // 1.e4 not learned again
      const nd4 = Drill.items(OpeningBook.get('a-sicilian-nd4'));
      const cl1 = Drill.cards(pl).find(c => c.g.id === 'a-center-line' && c.move.uci === 'e2e4');
      const all = new Set(cl.filter(it => it.before.includes(its[0].key)).map(mk).concat(nd4.map(mk)));
      return { a, e4: e4.length, w: e4[0] && e4[0].weight, union: behind.size + 1, next, trunk: { w: cl1 && cl1.weight, want: all.size + 1, nd4: nd4.length } };
    });
    assert(r.a.n === 1 && r.a.first && r.a.w === r.a.items, 'one opening: its first move weighs all its moves ' + JSON.stringify(r.a));
    assert(r.e4 === 1 && r.w === r.union && r.w > r.a.w, `1.e4 of two openings: one card, weight ${r.w}, the union ${r.union}`);
    assert(r.next.length > 1 && r.next.every(c => c.w === 1 + c.b) && r.next.some(c => c.b > 0) && !r.next.some(c => c.uci === 'e2e4'),
      'after 1.e4: every red move weighs 1 + what is behind it ' + JSON.stringify(r.next));
    assert(r.trunk.w === r.trunk.want && r.trunk.nd4 > 0, 'a chapter that starts later counts behind its first moves: ' + JSON.stringify(r.trunk));
    assert(!p.errors.length, p.errors.join('\n'));
    await p.close();
  },
};
