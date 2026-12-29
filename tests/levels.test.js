/* The level by the puzzle rating (game/levels.js, app/level-card.js): the study's table and thresholds agree
   (a threshold is where the median rapid reaches the rank's norm + the ФШР offset); the rapid goes up with the
   rating; novices go by colours (each says how far the next is), then Pawn IV (120 points below the Knight
   III); a piece level's zone splits into beginner (first quarter) / plain (middle half, with the distance to
   the next) / experienced (last quarter, with the distance); a study's level: its rapid's, or the next one;
   the card on the home screen (not in the history), in every language without a missing word. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const { assert, openApp, onePlayer, shot } = require('./helpers');

module.exports = {
  name: 'levels: rapid and ranks by the puzzle rating',
  browser: true,
  async run(browser) {
    const ctx = {}; vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'game', 'levels.js'), 'utf8').replace(/^const (\w+) =/m, 'var $1 ='), ctx);
    const L = ctx.Levels, S = L.STUDY;
    // a rank's threshold is where the median rapid reaches norm + offset (to 10 points, as the tool rounds)
    const inv = t => { let lo = 0, hi = 4000; for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (L.rapidRaw(m) < t) lo = m; else hi = m; } return lo; };
    for (const l of L.LEVELS.filter(l => l.fshr)) assert(Math.abs(inv(l.fshr + S.fshrToRapid) - l.at) <= 6, `${l.id}: threshold ${l.at} vs ${inv(l.fshr + S.fshrToRapid)}`);
    assert(L.LEVELS.every((l, i) => !i || l.at > L.LEVELS[i - 1].at), 'thresholds go up');
    let prev = -1;
    for (let r = 600; r <= 3000; r += 25) { const x = L.rapidRaw(r); assert(x > prev, 'rapid goes up with the rating at ' + r); prev = x; }
    assert(L.rapidOf(1350) === 1200 && L.rapidOf(1000) === 950 && L.rapidOf(300) === null, 'rapid labels: ' + [L.rapidOf(1350), L.rapidOf(1000), L.rapidOf(300)]);
    // zones: the Knight III from 1390 to the Bishop II at 1500 (110 wide: 27.5 / 55 / 27.5)
    const ph = r => { const o = L.of(r); return `${o.level.id}:${o.phase}:${o.toNext}`; };
    assert(ph(100) === 'red:colour:540' && ph(1100) === 'blue:colour:60' && ph(1269) === 'violet:colour:1', 'the colours: ' + [ph(100), ph(1100), ph(1269)]);
    assert(ph(1270) === 'p:begin:120' && ph(1299) === 'p:begin:91' && ph(1300) === 'p:mid:90' && ph(1359) === 'p:mid:31' && ph(1360) === 'p:exp:30' && ph(1389) === 'p:exp:1',
      'the Pawn IV zone: ' + [1270, 1299, 1300, 1359, 1360, 1389].map(ph));
    assert(L.COLOURS.every((c, i) => !i || c.at > L.COLOURS[i - 1].at) && L.COLOURS.length === 7, 'seven colours going up');
    assert(L.forStudy(1000).id === 'blue' && L.forStudy(1000, 'up').id === 'violet' && L.forStudy(2000).id === 'k', 'study levels: ' + [L.forStudy(1000).id, L.forStudy(1000, 'up').id, L.forStudy(2000).id]);
    assert(ph(1390) === 'n:begin:110' && ph(1417) === 'n:begin:83' && ph(1418) === 'n:mid:82' && ph(1472) === 'n:mid:28' && ph(1473) === 'n:exp:27' && ph(1499) === 'n:exp:1',
      'the Knight III zone: ' + [1390, 1417, 1418, 1472, 1473, 1499].map(ph));
    assert(ph(1500) === 'b:begin:120' && ph(2570) === 'c:begin:null' && ph(3000) === 'c:exp:null', 'next levels and the top: ' + [ph(1500), ph(2570), ph(3000)]);

    // the card: on the home screen (the history has none), words in every language
    const langs = ['ru', 'en', 'el', 'kk', 'uz', 'es', 'id'];
    for (const lang of langs) {
      const p = await openApp(browser, { storage: onePlayer({ lang, rating: 1480 }) });
      const card = await p.$eval('.home .lvcard', c => ({ t: c.querySelector('.lvtxt b').textContent, s: c.querySelector('.lvtxt small').textContent, r: c.querySelector('.lvrapid b').textContent, n: c.querySelector('.lvrapid i').textContent, num: c.querySelector('.lvnum').textContent, metal: c.querySelector('.lvbadge').className }));
      assert(card.num === 'III' && /silver/.test(card.metal) && /III/.test(card.t) && /II/.test(card.s) && /20/.test(card.s) && card.r === '≈ 1350' && card.n.length > 5, `${lang}: ${JSON.stringify(card)}`);
      assert(!/lv[A-Z]|undefined/.test(card.t + card.s + card.n), `${lang}: a missing word ${JSON.stringify(card)}`);
      if (lang === 'ru') {
        assert(card.t === 'Опытный Конь III' && card.s === 'до Слона II ещё 🏅 20', 'ru words: ' + JSON.stringify(card));
        await p.evaluate(() => App.go('home')); await p.click('[data-history]'); await p.waitForTimeout(250);
        assert(!(await p.$('.history .lvcard')), 'the level is on the home page only, not in the history');
      }
      assert(!p.errors.length, p.errors.join('\n'));
      await p.close();
    }
    // a colour level (a book spine), the pawn (bronze IV) and the top (the gold numeral alone)
    for (const [rating, check] of [
      [1100, c => c[0] === 'Синий уровень' && c[1] === 'до фиолетового уровня ещё\u00A0🏅\u00A060' && /book/.test(c[2]) && !c[3]],
      [1330, c => c[0] === 'Пешка IV' && c[1] === 'до Коня III ещё\u00A0🏅\u00A060' && /bronze/.test(c[2]) && c[3]],
      [2700, c => c[0] === 'Чемпион I' && /gold/.test(c[2]) && /solo/.test(c[2]) && !c[3]]]) {
      const p = await openApp(browser, { storage: onePlayer({ lang: 'ru', rating }) });
      const c = await p.$eval('.home .lvcard', e => [e.querySelector('.lvtxt b').textContent, e.querySelector('.lvtxt small').textContent, e.querySelector('.lvbadge').className, !!e.querySelector('.lvpiece')]);
      assert(check(c), `rating ${rating}: ${JSON.stringify(c)}`);
      assert(!p.errors.length, p.errors.join('\n'));
      await p.close();
    }
  },
};
