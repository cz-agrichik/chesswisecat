/* The level by the puzzle rating (game/levels.js, app/level-card.js): the study's table and thresholds agree
   (a threshold is where the median rapid reaches the rank's norm + the ФШР offset); the rapid goes up with the
   rating; every level's zone splits into beginner (first quarter) / plain (middle half, with the distance to
   the next) / experienced (last quarter, with the distance); below the junior ranks — the Pawn and how far to
   the Knight III; the card on the home screen and in the history, in every language without a missing word. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const { assert, openApp, onePlayer, shot } = require('./helpers');

module.exports = {
  name: 'levels: rapid and ranks by the puzzle rating',
  browser: true,
  async run(browser) {
    const ctx = {}; vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'game', 'levels.js'), 'utf8').replace(/^const (\w+) =/m, 'var $1 ='), ctx);
    const L = ctx.Levels, S = L.STUDY;
    // the thresholds are where the median rapid reaches norm + offset (to 10 points, as the tool rounds)
    const inv = t => { let lo = 0, hi = 4000; for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (L.rapidRaw(m) < t) lo = m; else hi = m; } return lo; };
    for (const l of L.LEVELS.slice(1)) assert(Math.abs(inv(l.fshr + S.fshrToRapid) - l.at) <= 6, `${l.id}: threshold ${l.at} vs ${inv(l.fshr + S.fshrToRapid)}`);
    assert(L.LEVELS.every((l, i) => !i || l.at > L.LEVELS[i - 1].at), 'thresholds go up');
    let prev = -1;
    for (let r = 600; r <= 3000; r += 25) { const x = L.rapidRaw(r); assert(x > prev, 'rapid goes up with the rating at ' + r); prev = x; }
    assert(L.rapidOf(1350) === 1200 && L.rapidOf(1000) === 950 && L.rapidOf(300) === null, 'rapid labels: ' + [L.rapidOf(1350), L.rapidOf(1000), L.rapidOf(300)]);
    // zones: the Knight III from 1390 to the Bishop II at 1500 (110 wide: 27.5 / 55 / 27.5)
    const ph = r => { const o = L.of(r); return `${o.level.id}:${o.phase}:${o.toNext}`; };
    assert(ph(100) === 'p:novice:1290' && ph(1389) === 'p:novice:1', 'below the junior ranks: ' + ph(100) + ' ' + ph(1389));
    assert(ph(1390) === 'n:begin:110' && ph(1417) === 'n:begin:83' && ph(1418) === 'n:mid:82' && ph(1472) === 'n:mid:28' && ph(1473) === 'n:exp:27' && ph(1499) === 'n:exp:1',
      'the Knight III zone: ' + [1390, 1417, 1418, 1472, 1473, 1499].map(ph));
    assert(ph(1500) === 'b:begin:120' && ph(2570) === 'c:begin:null' && ph(3000) === 'c:exp:null', 'next levels and the top: ' + [ph(1500), ph(2570), ph(3000)]);

    // the card: home and history, words in every language
    const langs = ['ru', 'en', 'el', 'kk', 'uz'];
    for (const lang of langs) {
      const p = await openApp(browser, { storage: onePlayer({ lang, rating: 1480 }) });
      const card = await p.$eval('.home .lvcard', c => ({ t: c.querySelector('.lvtxt b').textContent, s: c.querySelector('.lvtxt small').textContent, r: c.querySelector('.lvrapid b').textContent, n: c.querySelector('.lvrapid i').textContent, num: c.querySelector('.lvnum').textContent, metal: c.querySelector('.lvbadge').className }));
      assert(card.num === 'III' && /silver/.test(card.metal) && /III/.test(card.t) && /II/.test(card.s) && /20/.test(card.s) && card.r === '≈ 1350' && card.n.length > 5, `${lang}: ${JSON.stringify(card)}`);
      assert(!/lv[A-Z]|undefined/.test(card.t + card.s + card.n), `${lang}: a missing word ${JSON.stringify(card)}`);
      if (lang === 'ru') {
        assert(card.t === 'Опытный Конь III' && card.s === 'до Слона II ещё 🏅 20', 'ru words: ' + JSON.stringify(card));
        await p.click('.topbar .icon-btn[title]'); await p.waitForTimeout(250);
        assert(await p.isVisible('.history .lvcard'), 'the card in the history');
        await shot(p, 'levels-history');
      }
      assert(!p.errors.length, p.errors.join('\n'));
      await p.close();
    }
    // a novice and the top: the pawn alone, the gold numeral alone
    const p = await openApp(browser, { storage: onePlayer({ lang: 'ru', rating: 2700 }) });
    const top = await p.$eval('.home .lvcard', c => [c.querySelector('.lvtxt b').textContent, c.querySelector('.lvbadge').className, !!c.querySelector('.lvpiece')]);
    assert(top[0] === 'Чемпион I' && /gold/.test(top[1]) && /solo/.test(top[1]) && !top[2], 'the top: ' + top);
    assert(!p.errors.length, p.errors.join('\n'));
    await p.close();
  },
};
