/* Players: the first player is created in Greek as a boy; the language changes the
   whole interface; a returning player keeps it; another player is added; deleting
   needs the name typed in; deleting the last player opens "new player". The form has three tabs (basics,
   learning, nicknames): one pane shows at a time, and the chosen tab stays when the language changes. */
const { assert, openApp, shot } = require('./helpers');

module.exports = {
  name: 'players: languages, gender, edit, delete',
  browser: true,
  async run(browser) {
    const p = await openApp(browser);
    assert(await p.isVisible('.modal'), 'first run should open "new player"');
    await p.click('.lang .segb[data-l="el"]'); await p.waitForTimeout(150);
    assert((await p.innerText('.modal h2')).includes('Νέος'), 'the form should switch to Greek');
    await p.click('.gen .segb[data-g="m"]');
    await p.fill('input[name=nm]', 'Νίκος'); await p.click('.avb[data-i="3"]');
    // the tabs: basics first; the learning settings and the nicknames are in their own tabs
    const panes = () => p.evaluate(() => ({ tabs: [...document.querySelectorAll('.pf-tab')].map(b => [b.dataset.t, b.getAttribute('aria-selected'), b.textContent.trim()]),
      shown: [...document.querySelectorAll('.pf-pane')].filter(x => !x.hidden).map(x => x.dataset.t) }));
    let tb = await panes();
    assert(tb.tabs.map(t => t[0]).join() === 'who,learn,nicks' && tb.tabs[0][1] === 'true' && tb.shown.join() === 'who' && tb.tabs[1][2].includes('Μάθηση'),
      'three tabs, «basics» open: ' + JSON.stringify(tb));
    assert(!(await p.isVisible('input[name=lv]')) && !(await p.isVisible('input[name=nk]')) && await p.isVisible('.lang'), 'only the basics are shown');
    await p.click('.pf-tab[data-t="learn"]');
    tb = await panes();
    assert(tb.shown.join() === 'learn' && await p.isVisible('input[name=lv]') && !(await p.isVisible('input[name=nm]')), 'the learning tab: ' + JSON.stringify(tb));
    await p.fill('input[name=lv]', '700');
    await p.click('.pf-tab[data-t="nicks"]'); assert(await p.isVisible('input[name=nk]'), 'the nicknames tab');
    await p.keyboard.press('ArrowLeft'); tb = await panes();
    assert(tb.shown.join() === 'learn', '← goes to the tab before: ' + JSON.stringify(tb));
    await p.click('.pf-tab[data-t="who"]');
    await shot(p, 'player-new-el');
    await p.click('button[type=submit]'); await p.waitForTimeout(300);
    assert((await p.innerText('.cta')).includes('Λύσε'), 'home should be in Greek');
    const me = await p.evaluate(() => Progress.current());
    assert(me.lang === 'el' && me.gender === 'm' && me.avatar === '🦄', 'settings not saved: ' + JSON.stringify([me.lang, me.gender, me.avatar]));
    assert(me.level === 700 && me.rating === 100 && !me.history.length, 'a new player: the puzzle level is set, the rating starts as usual: ' + JSON.stringify([me.level, me.rating]));
    // puzzles are picked by the level, not the rating
    const avg = await p.evaluate(() => { const v = PuzzleSource.getMixed(), pl = Progress.current(); let s = 0; for (let i = 0; i < 300; i++) s += PuzzleSource.pickNext(v, pl).rating; return s / 300; });
    assert(avg > 450 && avg < 800, 'puzzles around the level 700, got an average ' + avg);

    // edit: the level changes, the rating can't be edited (no rating field, no history row)
    await p.click('.chip'); await p.click('.pcard-wrap:nth-child(1) .pedit'); await p.waitForTimeout(150);
    await p.click('.pf-tab[data-t="learn"]');
    assert(!(await p.$('input[name=rt]')) && await p.inputValue('input[name=lv]') === '700', 'the form has the level, not the rating');
    // the mistakes' share: no volume of «Ошибки» on (v162) — still at 0, the hint says where to switch them on
    const mk = await p.evaluate(() => ({ dis: document.querySelector('.pf-range.mk').disabled, v: document.querySelector('.pf-range.mk').value,
      hint: document.querySelector('.mk-hint').textContent }));
    assert(mk.dis && mk.v === '0' && /«Λαθών»/.test(mk.hint), 'the mistakes\' share with no volume on: ' + JSON.stringify(mk));
    await p.fill('input[name=lv]', '950'); await p.click('button[type=submit]'); await p.waitForTimeout(250);
    let r = await p.evaluate(() => Progress.current());
    assert(r.level === 950 && r.rating === 100 && !r.history.length, 'level 950: ' + JSON.stringify([r.level, r.rating, r.history.length]));
    assert((await p.innerText('.pcard-wrap:nth-child(1)')).includes('950'), 'the player card shows the level');
    await shot(p, 'players-level');
    await p.click('.pcard-wrap:nth-child(1) .pedit'); await p.waitForTimeout(150);
    await p.click('.pf-tab[data-t="learn"]');
    await p.fill('input[name=lv]', ''); await p.click('button[type=submit]'); await p.waitForTimeout(250);
    r = await p.evaluate(() => Progress.current());
    assert(r.level === null && r.rating === 100, 'empty level → by the rating again: ' + JSON.stringify([r.level, r.rating]));
    // editing saves by itself: a change and Escape — no «Done» — is kept; the header says «saved»
    await p.click('.pcard-wrap:nth-child(1) .pedit'); await p.waitForTimeout(150);
    await p.click('.pf-tab[data-t="learn"]');
    await p.click('.ps .segb[data-s="5"]'); await p.waitForTimeout(80);
    assert(await p.isVisible('.pf-saved.on'), 'the sheet says the change is saved');
    await shot(p, 'player-tab-learn');
    await p.click('.pf-tab[data-t="who"]');
    await p.fill('input[name=nm]', 'Νίκος Κ'); await p.waitForTimeout(600); await p.fill('input[name=nm]', 'Νίκος'); await p.keyboard.press('Escape'); await p.waitForTimeout(250);
    r = await p.evaluate(() => Progress.current());
    assert(r.pauseSec === 5 && r.name === 'Νίκος' && !(await p.$('.modal')), 'saved without «Done»: ' + JSON.stringify([r.pauseSec, r.name]));
    await p.evaluate(() => App.go('home')); await p.waitForTimeout(150);

    // second player in Russian
    await p.click('.chip'); await p.click('.pcard.add'); await p.waitForTimeout(150);
    await p.click('.pf-tab[data-t="nicks"]'); await p.click('.pf-tab[data-t="who"]');
    await p.click('.lang .segb[data-l="ru"]'); await p.waitForTimeout(150);
    assert((await p.innerText('.pf-tabs')).includes('Обучение') && (await panes()).shown.join() === 'who', 'the form redrawn in Russian, still on its tab');
    await p.fill('input[name=nm]', 'Маша'); await p.click('.gen .segb[data-g="f"]');
    await p.click('button[type=submit]'); await p.waitForTimeout(300);
    assert((await p.innerText('.cta')).includes('Решать'), 'home should be in Russian');

    // switching players switches the language
    await p.click('.chip'); await p.waitForTimeout(150);
    await p.click('.pcard-wrap:nth-child(1) .pcard'); await p.waitForTimeout(200);
    assert((await p.innerText('.cta')).includes('Λύσε'), 'back to the Greek player → Greek');

    // delete Маша: the button stays off until the name is typed
    await p.click('.chip'); await p.click('.pcard-wrap:nth-child(2) .pedit'); await p.click('[data-del]'); await p.waitForTimeout(150);
    assert(await p.isDisabled('.modal [type=submit]'), 'delete must be disabled before typing the name');
    await p.fill('.modal input[name=nm]', 'маш');
    assert(await p.isDisabled('.modal [type=submit]'), 'a wrong name must not enable delete');
    await p.fill('.modal input[name=nm]', ' маша ');
    assert(!(await p.isDisabled('.modal [type=submit]')), 'the right name (any case) enables delete');
    await shot(p, 'player-delete');
    await p.click('.modal [type=submit]'); await p.waitForTimeout(300);
    const left = await p.evaluate(() => Progress.state.players.map(x => x.name));
    assert(left.join() === 'Νίκος', 'after delete: ' + left);

    // delete the last one → "new player" opens
    await p.click('.pedit'); await p.click('[data-del]'); await p.fill('.modal input[name=nm]', 'Νίκος');
    await p.click('.modal [type=submit]'); await p.waitForTimeout(400);
    assert(await p.isVisible('.modal input[name=nm]'), 'no players left → the new-player form');
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('chesswisecat.v1')));
    assert(saved.players.length === 0 && Object.keys(saved.deleted).length === 2, 'deletions not saved');
    assert(!p.errors.length, p.errors.join('\n'));
    await p.close();
  },
};
