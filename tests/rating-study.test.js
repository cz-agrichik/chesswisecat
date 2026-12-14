/* tools/rating-study.js without the network: on a made-up sample with a known relation (rapid = 0.8·puzzle
   + noise, FIDE = rapid − 150) the analysis keeps only players who really solve puzzles and play rapid, finds
   that relation (medians, the offset, the thresholds where the median rapid reaches each norm + offset), the
   sample survives the CSV without names, and --write's block turns game/levels.js into a working one. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const { assert } = require('./helpers');
const S = require('../tools/rating-study');

module.exports = {
  name: 'rating study: the analysis on a made-up sample',
  run() {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
    const perf = (rating, games, prov = false) => ({ rating: Math.round(rating), rd: 60, games, prov });
    const players = [];
    for (let i = 0; i < 6000; i++) {
      const puz = 1000 + rnd() * 1500, rap = 0.8 * puz + 100 + gauss() * 120;
      players.push({ seen: Math.floor(rnd() * 30), bad: rnd() < 0.02, puz: perf(puz, 300 + rnd() * 2000), rap: perf(rap, 50 + rnd() * 500), fide: rnd() < 0.1 ? Math.round(rap - 150 + gauss() * 60) : null, rcf: null });
    }
    // noise that must not count: puzzle-only, provisional, too few puzzles, gone for long
    for (let i = 0; i < 2000; i++) players.push({ seen: 3, bad: false, puz: perf(2500, 10), rap: perf(900, 100), fide: null });
    for (let i = 0; i < 500; i++) players.push({ seen: 3, bad: false, puz: perf(800, 500), rap: perf(2400, 100, true), fide: null });
    for (let i = 0; i < 500; i++) players.push({ seen: 400, bad: false, puz: perf(900, 500), rap: perf(2400, 100), fide: null });

    // the arena list of a real history page (a piece of lichess.org/tournament/history/hourly)
    const html = '<td class="header"><a href="/tournament/Jb6WRKVU"><span class="name">Hourly Horde Arena</span><span>1+0 • Horde • Rated • 27m</span></a></td>'
      + '<td class="header"><a href="/tournament/qPL14323"><span class="name">≤1500 Rapid Arena</span><span>10+0 • Rapid • Rated • 57m</span></a></td>';
    const ar = S.arenasIn(html);
    assert(ar.length === 2 && !ar[0].rapid && ar[1].rapid && ar[1].id === 'qPL14323', 'arenas of a history page: ' + JSON.stringify(ar));

    const r = S.analyze(players);
    assert(r.players > 5000 && r.players < 6000, 'only the usable players: ' + r.players);
    assert(r.rapid.every((b, i) => !i || b[2] >= r.rapid[i - 1][2]) && r.rapid.every(b => b[1] <= b[2] && b[2] <= b[3]), 'medians go up, quartiles around them');
    for (const [c, , med] of r.rapid) assert(Math.abs(med - (0.8 * c + 100)) < 60, `the relation is found at ${c}: ${med} vs ${0.8 * c + 100}`);
    assert(Math.abs(r.fshrToRapid - 150) <= 20, 'the FIDE offset: ' + r.fshrToRapid);
    for (const [id, norm] of Object.entries(S.NORMS)) {
      const expect = (norm + r.fshrToRapid - 100) / 0.8;
      assert(Math.abs(r.at[id] - expect) < 60, `${id}: threshold ${r.at[id]} vs ${Math.round(expect)}`);
    }
    // the CSV keeps every number and no name
    const back = S.fromCsv(S.toCsv(players));
    assert(back.length === players.length && JSON.stringify(back[5]) === JSON.stringify(Object.assign({}, players[5], { rcf: null })), 'CSV round trip');
    // --write: the new block makes a working game/levels.js
    const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'game', 'levels.js'), 'utf8');
    const out = S.rewrite(src, r, '2027-01-01');
    assert(out !== src && out.includes("date: '2027-01-01'") && out.split('<rating-study>').length === 2, 'the block is replaced once');
    const ctx = {}; vm.createContext(ctx); vm.runInContext(out.replace(/^const (\w+) =/m, 'var $1 ='), ctx);
    assert(ctx.Levels.STUDY.at.n === r.at.n && ctx.Levels.of(r.at.q + 1).level.id === 'q', 'the new levels work');
  },
};
