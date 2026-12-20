/* The Easter egg for «Папакот»: the grown-up openings button and the grown-up board
   (classic pieces, <html class="adult">). A chapter that continues another one starts
   with its first moves played by themselves; the whole chapter can be gone through.
   Another name — none of it. */
const { assert, openApp, onePlayer, shot } = require('./helpers');

const st = p => p.evaluate(() => { const r = App.openings.run(), c = r && r.ctrl; return c && { phase: c.phase, done: c.done, total: c.total }; });
async function waitPlayer(p) { for (let i = 0; i < 60; i++) { const s = await st(p); if (!s || s.phase === 'player' || s.phase === 'done') return s; await p.waitForTimeout(40); } return st(p); }

module.exports = {
  name: 'grown-up openings and board for «Папакот»',
  browser: true,
  async run(browser) {
    const p = await openApp(browser, { width: 400, height: 860, storage: onePlayer({ name: 'Папа Кот', lang: 'ru' }) });
    await p.evaluate(() => { const orig = OpeningController.prototype.later; OpeningController.prototype.later = function (ms, fn) { return orig.call(this, ms / 10, fn); }; });
    assert(await p.evaluate(() => document.documentElement.classList.contains('adult')), '«Папа Кот» → the grown-up board');
    assert(await p.isVisible('[data-adult]'), 'the grown-up openings button');
    await p.click('[data-adult]'); await p.waitForTimeout(200);
    // three folders, closed: «Королевский рапид 2000» (14), «Ферзевый блиц 2200» (16), «Королевский блиц 2200 за чёрных» (8)
    const folders = await p.$$eval('details.opfolder', a => a.map(d => [d.querySelector('b').textContent, d.querySelector('small').textContent, d.open]));
    assert(folders.length === 3 && /^Королевский рапид 2000,14 дебютов · \d+ ход/.test(folders[0].join()) && /^Ферзевый блиц 2200,16 дебютов · \d+ ход/.test(folders[1].join())
      && /^Королевский блиц 2200 за чёрных,8 дебютов · \d+ ход/.test(folders[2].join())
      && folders.every(f => !f[2]) && !(await p.$('.opsec')), 'the folders, closed: ' + JSON.stringify(folders));
    await shot(p, 'adult-folders');
    await p.click('details.opfolder >> nth=0 >> summary'); await p.waitForTimeout(150);
    const n = (await p.$$('.opsec')).length;
    assert(n === 14, 'fourteen grown-up openings in the first folder, got ' + n);
    assert((await p.innerText('.opsec >> nth=1')).includes('Центральный дебют'), 'named by its content');
    await shot(p, 'adult-list');

    // chapter 5 continues another: 1.e4 c5 are played by themselves, then it's our 2.Nc3
    await p.click('.opsec >> nth=4 >> [data-run]');
    let s = await waitPlayer(p);
    const pos = await p.evaluate(() => { const c = App.openings.run().ctrl; return { fen: ChessCore.toFEN(c.board.state), start: ChessCore.toFEN(c.startNode.state), imgs: document.querySelectorAll('#board img.piece-img').length }; });
    assert(s.phase === 'player' && pos.fen === pos.start, 'the board starts where the chapter starts: ' + JSON.stringify(pos));
    const onBoard = pos.fen.split(' ')[0].replace(/[^a-zA-Z]/g, '').length;
    assert(pos.imgs === onBoard && onBoard === 32, `classic pieces on the board: ${pos.imgs} of ${onBoard}`);
    await shot(p, 'adult-board');
    // the whole chapter, every move the main one
    for (let i = 0; i < 120 && s.phase !== 'done'; i++) {
      await p.evaluate(() => { const c = App.openings.run().ctrl; c._attempt(c.node.move); });
      await p.waitForTimeout(60); s = await waitPlayer(p);
    }
    assert(s.phase === 'done' && s.done === s.total, 'the chapter is gone through: ' + JSON.stringify(s));
    await p.waitForTimeout(300);
    await p.click('[data-next]'); await p.waitForTimeout(200);
    assert((await p.$$('.opsec')).length === 14, 'back to the grown-up list, the folder still open');
    await p.click('details.opfolder >> nth=1 >> summary'); await p.waitForTimeout(150);
    assert((await p.$$('.opsec')).length === 30 && (await p.innerText('details.opfolder >> nth=1')).includes('Лондонская система'), 'the second folder: the London System and the rest');

    // another name: no button, the children's board
    await p.evaluate(() => { Progress.updatePlayer(Progress.current().id, { name: 'Тёма' }); App.go('home'); });
    await p.waitForTimeout(150);
    assert(!(await p.evaluate(() => document.documentElement.classList.contains('adult'))) && !(await p.$('[data-adult]')), 'not «Папакот» → nothing grown-up');
    assert(!p.errors.length, p.errors.join('\n'));
    await p.close();
  },
};
