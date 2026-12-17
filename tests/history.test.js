/* The history by day: the day's stars (⭐ — puzzles and openings together) on the right of the day, then
   puzzles by result, openings by result and the rating; every row — puzzle, opening card, opening run —
   has its stars in the same column ("0 ⭐" faded), a hand-set rating has none; the rating change is the
   next column (puzzles and a hand-set rating; empty for openings); a puzzle is "Book (its rating)" with
   only how it went below. */
const { assert, openApp, onePlayer, shot } = require('./helpers');

module.exports = {
  name: 'history: the day\'s stars, puzzles and openings alike',
  browser: true,
  async run(browser) {
    const p = await openApp(browser, { storage: onePlayer({ lang: 'ru' }) });
    await p.evaluate(() => {
      const pl = Progress.current(), v = PuzzleSource.getVolumes()[0], z = v.puzzles, now = Date.now(), y = now - 864e5;
      const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
      const pz = (t, i, s, d, R) => ({ t, id: z[i].id, v: v.id, r: z[i].rating, s, d, R });
      const card = (t, x, s) => ({ t, id: 'italian', v: fen, m: '2.Nf3', x, r: 1, s, d: 0, R: 129, k: 'd' });
      // today: puzzles 2 + 1 + 0 = 3 ⭐ (★★ 1, ★ 1, 🌱 1), cards 2 + 0 + 1 = 3 ⭐ (✓ 1, ✗ 1, 🌱 1), a run +5 ⭐ → 11 ⭐
      pl.history = [
        { t: now - 1e5, id: 'italian', v: '', r: 16, s: 5, d: 0, R: 129, k: 'o' },
        card(now - 2e5, 'shown', 1), card(now - 3e5, 'fail', 0), card(now - 4e5, 'ok', 2),
        pz(now - 5e5, 2, 0, -5, 129), pz(now - 6e5, 1, 1, -5, 134), pz(now - 7e5, 0, 2, 9, 139),
        // yesterday: a hand-set rating only
        { t: y, id: 'x', v: '', r: 90, s: 0, d: 40, R: 130, k: 'r' },
      ];
      pl.rating = 129; Progress.save();
    });
    await p.reload(); await p.waitForTimeout(300);
    await p.evaluate(() => App.go('home')); await p.click('[data-history]'); await p.waitForTimeout(300);
    const days = await p.$$eval('.hday-h', a => a.map(d => ({ stars: d.querySelector('.hday-st').textContent, stats: d.querySelector('.hday-s').innerText.replace(/\s+/g, ' ') })));
    const rows = await p.$$eval('.hlist', a => a.map(l => [...l.querySelectorAll('.hrow')].map(r => ({ cls: r.className, pts: r.querySelector('.hpts').textContent.replace(/\s+/g, ' ').trim(), zero: r.querySelector('.hpts').classList.contains('zero'),
      dl: r.querySelector('.hdelta').textContent.replace(/\s+/g, ' ').trim(), book: r.querySelector('.hbook').textContent, sit: r.querySelector('.hsit').textContent, text: r.innerText.replace(/\s+/g, ' '),
      cols: [...r.children].map((c, i, a) => Math.round(c.getBoundingClientRect()[i === a.length - 1 ? 'right' : 'left'])) }))));   // the change: right-aligned
    await shot(p, 'history-days');
    assert(days.length === 2 && days[0].stars === '⭐ 11', 'today: 11 stars ' + JSON.stringify(days));
    assert(/Задачи 3: ★★ 1 · ★ 1 · 🌱 1 — ⭐ 3/.test(days[0].stats) && /Дебюты 4: ✓ 1 · ✗ 1 · 🌱 1 · ▶ 1 — ⭐ 8/.test(days[0].stats) && /🏅 130 → 129/.test(days[0].stats),
      'today: puzzles and openings by result, each with its stars, and the rating: ' + days[0].stats);
    assert(days[1].stars === '⭐ 0' && !/Задачи|Дебюты/.test(days[1].stats) && /🏅 90 → 130/.test(days[1].stats), 'yesterday: only the rating ' + JSON.stringify(days[1]));
    const t = rows[0];
    assert(t.length === 7 && t.map(r => r.pts).join() === '+5 ⭐,+1 ⭐,0 ⭐,+2 ⭐,0 ⭐,+1 ⭐,+2 ⭐', 'every row has its stars in one column: ' + t.map(r => r.pts).join());
    assert(t.filter(r => r.zero).length === 2, 'zero stars faded');
    assert(/Пройден целиком, результат 16/.test(t[0].text) && /Знакомство с 2\.♘f3/.test(t[1].text), 'what and how it went: ' + t.map(r => r.text).join(' | '));
    const pzr = await p.evaluate(() => PuzzleSource.getVolumes()[0].puzzles.slice(0, 3).map(z => z.rating));
    assert(/ \(\d+\)$/.test(t[6].book) && t[6].book.endsWith(`(${pzr[0]})`) && t[6].sit === 'без ошибок', 'a puzzle: "Book (rating)", below only how it went: ' + JSON.stringify(t[6]));
    assert(t.map(r => r.dl).join() === ',,,,−5 🏅,−5 🏅,+9 🏅', 'the rating change: puzzles only, in its column: ' + t.map(r => r.dl).join());
    assert(t.every(r => r.cols.join() === t[0].cols.join()), 'the columns line up: ' + t.map(r => r.cols.join('/')).join(' '));
    assert(rows[1].length === 1 && rows[1][0].pts === '' && rows[1][0].dl === '+40 🏅' && rows[1][0].sit === '🏅 90 → 130', 'a hand-set rating: no stars, the change in its column ' + JSON.stringify(rows[1]));
    assert(!p.errors.length, p.errors.join('\n'));
    await p.close();
  },
};
