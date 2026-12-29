/* Books in lessons (v114): on a book's page — as usual / ⭐ more often / 🚫 off (Progress.setBookMode); the shelf marks
   them and says what the marks mean; the main Solve (PuzzleSource.pickLesson) never gives a book that is off and gives
   each book «more often» about priority / (main + n·priority) of the time on top of the normal flow; a book started
   from the shelf gives its own puzzles only — no opening cards, whatever the player's share. The weight of the normal
   flow is the player's own (v115: ✏️ → «Вес обычных задач», 0…10, by default 4): the hint in the form counts the
   player's ⭐ books; 0 — only the ⭐ books (none — the normal flow all the same). */
const { assert, openApp, onePlayer, shot } = require('./helpers');

module.exports = {
  name: 'books: more often / off in lessons, a book from the shelf — its puzzles only',
  browser: true,
  async run(browser) {
    const p = await openApp(browser, { width: 400, height: 860, storage: onePlayer({ lang: 'ru', openingShare: 100, drill: { on: { sicilian: true }, mv: {} } }) });
    const ids = await p.evaluate(() => PuzzleSource.getVolumes().map(v => v.id));
    assert(ids.length >= 6, 'books: ' + ids.length);

    // the first book: «Чаще» — the hint says how often; the second: «Выключить»
    await p.evaluate(id => App.go('volume', id), ids[0]); await p.waitForSelector('.seg.bm');
    assert(await p.$eval('.seg.bm .segb.on', b => b.dataset.m === '') && /наравне/.test(await p.innerText('.bm-hint')), 'as usual by default');
    await p.click('.seg.bm [data-m="p"]');
    assert(/Примерно 20% задач урока/.test(await p.innerText('.bm-hint')), 'one book more often → 1/(4+1) = 20%: ' + await p.innerText('.bm-hint'));
    await shot(p, 'book-mode');
    await p.evaluate(id => App.go('volume', id), ids[1]); await p.waitForSelector('.seg.bm');
    await p.click('.seg.bm [data-m="off"]');
    assert(/не будет/.test(await p.innerText('.bm-hint')), 'off: ' + await p.innerText('.bm-hint'));
    let me = await p.evaluate(() => Progress.current());
    assert(me.books[ids[0]] === 'p' && me.books[ids[1]] === 'off' && Object.keys(me.books).length === 2, 'saved: ' + JSON.stringify(me.books));
    // kept through a reload (sanitize keeps the field)
    me = await p.evaluate(() => { Progress.load(); return Progress.current(); });
    assert(me.books[ids[0]] === 'p' && me.books[ids[1]] === 'off', 'kept: ' + JSON.stringify(me.books));

    // the shelf: the marks and what they mean
    await p.evaluate(() => App.go('shelf')); await p.waitForSelector('.bookcase');
    const marks = await p.$$eval('.book.tome', bs => bs.map(b => [b.className.match(/bm-\w+/)?.[0] || '', (b.querySelector('.book-mark') || {}).textContent || '']));
    assert(marks[0][0] === 'bm-p' && marks[0][1] === '⭐' && marks[1][0] === 'bm-off' && marks[1][1] === '🚫' && marks.slice(2).every(m => !m[0] && !m[1]), 'the marks on the shelf: ' + JSON.stringify(marks.slice(0, 3)));
    assert((await p.innerText('.shelfmarks')) === '⭐ чаще в уроках · 🚫 выключена в уроках', 'the legend: ' + await p.innerText('.shelfmarks'));
    assert((await p.$eval('.book.tome.bm-off', b => b.getAttribute('aria-label'))).endsWith('выключена в уроках'), 'said to screen readers');
    await shot(p, 'shelf-marks');

    // the main Solve: never a book that is off; each book «more often» — its share on top of the normal flow
    const st = await p.evaluate(ids => {
      const pl = { rating: 600, best: {}, recent: [], books: { [ids[0]]: 'p', [ids[2]]: 'p', [ids[3]]: 'p', [ids[4]]: 'p', [ids[1]]: 'off' } };
      const n = 8000, by = {};
      for (let i = 0; i < n; i++) { const z = PuzzleSource.pickLesson(pl); by[z.vol] = (by[z.vol] || 0) + 1; }
      // the share of the normal flow alone for each book (pickNext over the books not off)
      const flow = PuzzleSource.lessonBooks(pl).flow, mix = { puzzles: [].concat(...flow.map(v => v.puzzles)) }, fl = {};
      for (let i = 0; i < n; i++) { const z = PuzzleSource.pickNext(mix, pl); fl[z.vol] = (fl[z.vol] || 0) + 1; }
      // the weight 0: only the ⭐ books; 0 and no ⭐ book — the normal flow all the same
      const pl0 = { rating: 600, best: {}, recent: [], bookFlow: 0, books: { [ids[0]]: 'p', [ids[2]]: 'p' } }, only = {};
      for (let i = 0; i < 600; i++) { const z = PuzzleSource.pickLesson(pl0); only[z.vol] = (only[z.vol] || 0) + 1; }
      const S = Progress._sync.sanitize, bad = [11, -1, 2.5, '7', null].map(x => S('pX', { name: 'X', v: 2, bookFlow: x }).bookFlow);
      return { n, by, fl, only, zero: PuzzleSource.pickLesson({ rating: 600, best: {}, recent: [], bookFlow: 0, books: {} }),
        w10: PuzzleSource.moreShare({ bookFlow: 10, books: { [ids[0]]: 'p' } }), f10: PuzzleSource.flowShare({ bookFlow: 10, books: { [ids[0]]: 'p' } }),
        bad, good: S('pX', { name: 'X', v: 2, bookFlow: 0 }).bookFlow,
        more: PuzzleSource.moreShare(pl), all: PuzzleSource.pickLesson({ rating: 600, best: {}, recent: [], books: Object.fromEntries(PuzzleSource.getVolumes().map(v => [v.id, 'off'])) }) };
    }, ids);
    assert(!st.by[ids[1]], 'a book that is off never comes: ' + st.by[ids[1]]);
    assert(Math.abs(st.more - 1 / 8) < 1e-9, '4 books more often → each 1/8: ' + st.more);
    for (const id of [ids[0], ids[2], ids[3], ids[4]]) {
      const got = (st.by[id] || 0) / st.n, want = 1 / 8 + 0.5 * (st.fl[id] || 0) / st.n;
      assert(Math.abs(got - want) < 0.03, `${id}: ${got.toFixed(3)} ≈ ${want.toFixed(3)} (⅛ + ½ of the normal flow's share)`);
    }
    assert(st.all && st.all.id, 'every book off → the lesson still has puzzles (all the books)');
    assert(Object.keys(st.only).sort().join() === [ids[0], ids[2]].sort().join() && Object.values(st.only).every(c => c > 200), 'the weight 0 → only the ⭐ books, half each: ' + JSON.stringify(st.only));
    assert(st.zero && st.zero.id, 'the weight 0 and no ⭐ book → the normal flow all the same');
    assert(Math.abs(st.w10 - 1 / 11) < 1e-9 && Math.abs(st.f10 - 10 / 11) < 1e-9, 'the weight 10 and one ⭐ book → 10/11 and 1/11: ' + [st.f10, st.w10]);
    assert(st.bad.every(x => x === 4) && st.good === 0, 'a stored weight: an integer 0…10, else 4: ' + st.bad + ' / ' + st.good);

    // the weight in the player's form: 4 by default, the hint counts this player's ⭐ books (one here; the second is off)
    await p.evaluate(() => App.go('home')); await p.waitForSelector('.chip');
    await p.click('.chip'); await p.click('.pcard-wrap:nth-child(1) .pedit'); await p.click('.pf-tab[data-t="learn"]'); await p.waitForSelector('input[name=bf]');
    const form = () => p.evaluate(() => [document.querySelector('input[name=bf]').value, document.querySelector('.bf-val').textContent, document.querySelector('.bf-hint').textContent]);
    const slide = x => p.$eval('input[name=bf]', (i, x) => { i.value = String(x); i.dispatchEvent(new Event('input', { bubbles: true })); }, x);
    let f = await form();
    assert(f.join('|') === '4|4|Обычные задачи (по уровню) — 80% урока, каждая книга ⭐ — 20% (у неё вес 1).', 'the form, by default: ' + f);
    await slide(0); await p.waitForTimeout(500);
    f = await form();
    assert(f.join('|') === '0|0|0 — только книги ⭐: каждая даёт 100% задач урока.', 'the weight 0: ' + f);
    assert(await p.evaluate(() => Progress.current().bookFlow) === 0, 'saved at once');
    await slide(10); await p.waitForTimeout(500);
    f = await form();
    assert(f[2] === 'Обычные задачи (по уровню) — 91% урока, каждая книга ⭐ — 9% (у неё вес 1).', 'the weight 10: ' + f);
    await p.$eval('.bf-hint', x => x.scrollIntoView({ block: 'center' }));
    await shot(p, 'book-flow');
    await p.keyboard.press('Escape'); await p.waitForTimeout(250);
    assert(await p.evaluate(() => { Progress.load(); return Progress.current().bookFlow; }) === 10, 'kept through a reload');
    // the book's page follows the weight: 1/(10+1) ≈ 9%
    await p.evaluate(id => App.go('volume', id), ids[0]); await p.waitForSelector('.bm-hint');
    assert(/Примерно 9% задач урока/.test(await p.innerText('.bm-hint')) && /Вес обычных задач/.test(await p.innerText('.bm-hint')), 'the book page: ' + await p.innerText('.bm-hint'));

    // a book from the shelf: its puzzles only, no opening cards (the player's share is 100%, the Sicilian checked)
    await p.evaluate(id => App.go('volume', id), ids[2]); await p.waitForSelector('[data-start]');
    await p.click('[data-start]'); await p.waitForSelector('.play #board');
    for (let i = 0; i < 4; i++) {
      const s = await p.evaluate(() => { const s = App.debug().session; return { card: !!s.card, vol: s.z && s.z.vol, hearts: !document.querySelector('.hearts').hidden }; });
      assert(!s.card && s.vol === ids[2] && s.hearts, `a book from the shelf — its puzzle, no opening card (#${i}): ` + JSON.stringify(s));
      await p.evaluate(() => App.debug().loadPuzzle ? App.debug().loadPuzzle() : App.play.start(App.debug().session.vol)); await p.waitForTimeout(80);
    }
    // the main Solve with the same player: an opening card comes (the share is 100%)
    await p.evaluate(() => App.go('home')); await p.waitForSelector('[data-go]');
    await p.click('[data-go]'); await p.waitForSelector('.play #board'); await p.waitForTimeout(100);
    assert(await p.evaluate(() => !!App.debug().session.card), 'the main Solve still gives opening cards');
    assert(!p.errors.length, p.errors.join('\n'));
    await p.close();
  },
};
