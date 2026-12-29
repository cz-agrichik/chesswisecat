/* Uzbek and Kazakh: a new player in Uzbek gets the Uzbek interface, switching to Kazakh in the form redraws
   everything in Kazakh; the language buttons (five of them) fit their names on a narrow phone. */
const { assert, openApp, shot } = require('./helpers');

module.exports = {
  name: 'languages: Oʻzbekcha and Қазақша',
  browser: true,
  async run(browser) {
    const p = await openApp(browser, { width: 320, height: 700 });
    assert(await p.isVisible('.modal'), 'first run should open "new player"');
    await p.click('.lang .segb[data-l="uz"]'); await p.waitForTimeout(150);
    assert((await p.innerText('.modal h2')).includes('Yangi oʻyinchi'), 'the form should switch to Uzbek');
    // every language button holds its flag and name (nothing sticks out of it)
    await shot(p, 'player-new-uz');
    // … and so do the form's tabs, in every language
    const over = await p.evaluate(async () => {
      const bad = [], wide = () => [...document.querySelectorAll('.seg.lang .segb, .seg.gen .segb, .pf-tab')].filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent.trim());
      for (const l of Texts.LANGS.map(x => x.code)) { document.querySelector(`.lang .segb[data-l="${l}"]`).click(); await new Promise(r => setTimeout(r, 120)); bad.push(...wide().map(x => l + ': ' + x)); }
      document.querySelector('.lang .segb[data-l="uz"]').click(); await new Promise(r => setTimeout(r, 120));
      return bad;
    });
    assert(!over.length, 'buttons too narrow for: ' + over.join(', '));
    await p.fill('input[name=nm]', 'Aziz');
    await p.click('button[type=submit]'); await p.waitForTimeout(300);
    assert((await p.innerText('.cta')).includes('Yechish'), 'home should be in Uzbek');
    assert((await p.innerText('.title')).includes('Olim Mushuk'), 'the title in Uzbek');
    const me = await p.evaluate(() => Progress.current());
    assert(me.lang === 'uz' && me.gender === 'n', 'saved: ' + JSON.stringify([me.lang, me.gender]));
    // the books are named in Uzbek (data/index.json); the home tile says how many there are
    assert((await p.innerText('[data-shelf]')).includes('ta kitob'), 'the shelf tile in Uzbek');
    await p.click('[data-shelf]'); await p.waitForTimeout(200);
    assert((await p.innerText('.bookcase')).includes('Vilka'), 'the shelf should show the Uzbek titles');

    // edit → Kazakh
    await p.click('.chip'); await p.click('.pcard-wrap:nth-child(1) .pedit'); await p.waitForTimeout(150);
    await p.click('.lang .segb[data-l="kk"]'); await p.waitForTimeout(150);
    assert((await p.innerText('.modal h2')).includes('Ойыншыны өзгерту'), 'the form should switch to Kazakh');
    await p.click('button[type=submit]'); await p.waitForTimeout(300);
    await p.evaluate(() => App.go('home')); await p.waitForTimeout(200);
    assert((await p.innerText('.cta')).includes('Шешу'), 'home should be in Kazakh');
    await shot(p, 'home-kk-320', true);
    await p.click('[data-shelf]'); await p.waitForTimeout(200);
    assert((await p.innerText('.bookcase')).includes('Шанышқы'), 'the shelf should show the Kazakh titles');
    assert(!p.errors.length, p.errors.join('\n'));
    await p.close();
  },
};
