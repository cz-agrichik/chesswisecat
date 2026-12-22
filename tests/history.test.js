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
    await p.reload(); await p.waitForFunction(() => typeof App !== 'undefined' && document.querySelector('#app > :not(.boot)'));   // the start is over (else the click may land on the boot screen)
    await p.evaluate(() => App.go('home')); await p.click('[data-history]'); await p.waitForTimeout(300);
    // on top: solved and the best rating only (no «no mistakes %», no level card)
    const top = await p.evaluate(() => ({ meters: [...document.querySelectorAll('.history .meters .meter small')].map(m => m.textContent), lv: !!document.querySelector('.history .lvcard') }));
    assert(top.meters.join() === 'решено,лучший рейтинг' && !top.lv, 'the totals: ' + JSON.stringify(top));
    // the days are folded: a tap on a day opens what was done
    assert(await p.$$eval('details.hday', a => a.length === 2 && a.every(d => !d.open)), 'the days start folded');
    await p.click('details.hday >> nth=0 >> summary');
    assert(await p.$eval('details.hday', d => d.open && d.querySelector('.hrow').getBoundingClientRect().height > 0), 'a tap opens the day');
    await p.$$eval('details.hday', a => a.forEach(d => { d.open = true; }));
    // the charts: a week / a month / all time; the rating — the average of 5 / 25 / 100 puzzles; the puzzles by level
    const seg = await p.$$eval('[data-chart="rating"] .hseg button', a => a.map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')));
    assert(seg.join() === 'Неделя*,Месяц,Всё время', 'the period switch: ' + seg);
    const cap = () => p.$eval('[data-chart="rating"] .hc-lbl b', b => b.textContent);
    assert(/по 5 задачам/.test(await cap()), 'a week: the average of 5: ' + await cap());
    await p.click('[data-chart="rating"] [data-p="month"]'); assert(/по 25 задачам/.test(await cap()), 'a month: 25');
    await p.click('[data-chart="rating"] [data-p="all"]'); assert(/по 100 задачам/.test(await cap()), 'all time: 100');
    // the puzzles by level: a row per 100 (only the levels met), the shares across, the count on the right
    const lv = await p.$$eval('[data-chart="levels"] .hlv-r', a => a.map(c => [c.querySelector('.hlv-x').textContent, c.querySelector('small').textContent, c.querySelectorAll('.hlv-bar i').length]));
    const want = await p.evaluate(() => PuzzleSource.getVolumes()[0].puzzles.slice(0, 3).map(z => Math.floor(z.rating / 100) * 100));
    const tot = lv.reduce((n, c) => n + (+c[1] || 0), 0);
    assert(tot === 3 && lv[0][0] === String(Math.min(...want)) && lv[lv.length - 1][0] === String(Math.max(...want)), 'the puzzles by level, by 100: ' + JSON.stringify(lv) + ' ' + want);
    const widths = await p.$$eval('[data-chart="levels"] .hlv-bar', a => a.map(b => Math.round(b.getBoundingClientRect().width)));
    assert(widths.every(w => w === widths[0]), 'every row is the whole width (shares, not counts): ' + widths);
    // by book: a row per shelf colour (its books together), a tap opens its books (the test's puzzles: one book, red)
    const bk = await p.evaluate(() => {
      const g = document.querySelector('[data-chart="books"] details.hbk-g'), c = g.querySelector('.hbk-c');
      g.open = true;
      return { groups: document.querySelectorAll('[data-chart="books"] details.hbk-g').length, colour: c.querySelector('.hlv-x').textContent.trim(), n: c.querySelector('small').textContent,
        books: [...g.querySelectorAll('.hbk-b')].map(b => [b.querySelector('.hlv-x').textContent, b.querySelector('small').textContent]), title: Texts.bookShort(PuzzleSource.getVolumes()[0]) };
    });
    assert(bk.groups === 1 && bk.colour === 'Красный' && bk.n === '3' && bk.books.length === 1 && bk.books[0][0] === bk.title && bk.books[0][1] === '3', 'by book, by colour: ' + JSON.stringify(bk));
    // a long book name wraps (never «…»): on a narrow phone the longest one takes two lines and nothing is cut
    await p.setViewportSize({ width: 340, height: 760 });
    await p.evaluate(() => {
      const pl = Progress.current(), v = PuzzleSource.getVolumes().reduce((a, b) => (Texts.bookShort(b).length > Texts.bookShort(a).length ? b : a)), z = v.puzzles[0];
      pl.history.unshift({ t: Date.now() - 5e4, id: z.id, v: v.id, r: z.rating, s: 2, d: 3, R: 132 }); Progress.save(); App.go('history');
      document.querySelectorAll('[data-chart="books"] details.hbk-g').forEach(d => { d.open = true; });
    });
    const names = await p.$$eval('[data-chart="books"] .hbk-b .hlv-x', a => a.map(x => ({ t: x.textContent, ws: getComputedStyle(x).whiteSpace, cut: x.scrollWidth > x.clientWidth + 1, lines: Math.round(x.getBoundingClientRect().height / parseFloat(getComputedStyle(x).lineHeight)) })));
    assert(names.every(n => n.ws === 'normal' && !n.cut) && names.some(n => n.lines >= 2), 'book names wrap, not cut: ' + JSON.stringify(names));
    await p.$eval('[data-chart="books"]', c => c.scrollIntoView());
    await shot(p, 'history-books-wrap');
    await p.setViewportSize({ width: 360, height: 740 });
    await p.evaluate(() => { const pl = Progress.current(); pl.history.shift(); Progress.save(); });
    // «solved» counts more than the history keeps: said under the totals
    await p.evaluate(() => { Progress.current().played = 611; Progress.save(); App.go('history'); }); await p.waitForTimeout(200);
    const kept = await p.$eval('.hkept', e => e.textContent);
    assert(/3 из 611/.test(kept), 'the history is shorter than «solved»: ' + kept);
    await p.$$eval('details.hday', a => a.forEach(d => { d.open = true; }));   // drawn anew: the days folded again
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
