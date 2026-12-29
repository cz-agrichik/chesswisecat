/* The openings screen on a phone: no card is wider than the screen, the name never runs into the king, the
   level sits inside the header (on a phone — under the name). Every language, narrow widths, kids and grown-ups,
   with a long player's name in the top bar (it stretched with the page and made the overflow plain to see). */
const { openApp, onePlayer, assert } = require('./helpers');

module.exports = {
  name: 'openings on a phone: nothing sticks out',
  browser: true,
  async run(browser) {
    for (const lang of ['ru', 'en', 'el', 'kk', 'uz', 'es', 'id']) for (const w of [320, 390]) for (const who of ['kid', 'adult']) {
      const p = await openApp(browser, { width: w, height: 900, storage: onePlayer({ lang, rating: 1100, name: who === 'adult' ? 'Папакот' : 'Константин Константинович' }) });
      if (who === 'adult') { await p.evaluate(() => App.go('openings', 'adult')); await p.$$eval('details.opfolder', a => a.forEach(d => { d.open = true; })); } else await p.click('[data-op]');
      await p.waitForSelector('.opsec');
      const r = await p.evaluate(() => ({
        doc: document.documentElement.scrollWidth,
        bad: [...document.querySelectorAll('.ophead')].filter(hd => {
          const box = hd.getBoundingClientRect(), t = hd.querySelector('.optxt b').getBoundingClientRect(), k = hd.querySelector('.opking').getBoundingClientRect(), l = hd.querySelector('.lvpill');
          return t.right > k.left + 0.5 || (l && l.getBoundingClientRect().right > box.right - 8);
        }).map(hd => hd.querySelector('.optxt b').textContent),
        under: [...document.querySelectorAll('.ophead')].every(hd => { const l = hd.querySelector('.lvpill'); return !l || l.getBoundingClientRect().top >= hd.querySelector('.optxt').getBoundingClientRect().bottom - 1; }),
      }));
      assert(r.doc <= w && !r.bad.length && r.under, `${lang} ${w}px ${who}: ${JSON.stringify(r)}`);
      assert(!p.errors.length, p.errors.join('\n'));
      await p.close();
    }
  },
};
