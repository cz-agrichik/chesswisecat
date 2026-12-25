/* A game's name and description (app/game.js ✏️, Progress.setGameInfo):
   - stored with the game and cleaned as on every load (the account's copy too): the name on one line, at most
     Progress.GAME_NAME_MAX; the description keeps its lines (no more than one empty one in a row), at most GAME_DESC_MAX;
   - the list: the name on top, what was there — under it, the description under that; ✏️ on every game;
   - the form: the name and the description, Save / Cancel; an empty name — none (the list as before);
   - the PGN: Event — the name, the description a comment before the moves; the file's name starts with it;
   - the view: the name on top, the description and ✏️ by the moves;
   - the history: a game row by its name (Maia's level after it). */
const { openApp, onePlayer, assert, shot } = require('./helpers');

module.exports = {
  name: 'a game\'s name and description: stored, the list, the PGN, the history',
  browser: true,
  async run(browser) {
    const now = Date.now();
    // stored by hand (as an account could hold them): too long, spaces, lines — cleaned on load
    const games = [
      { id: 'gaaa1', t0: now - 9e5, t: now - 6e5, c: 'w', e: 900, me: 850, m: 'e2e4 e7e5', res: 'draw', why: 'repetition',
        nm: '  Очень   длинное ' + 'имя'.repeat(40), ds: 'x'.repeat(1500) },
      { id: 'gaaa2', t0: now - 5e5, t: now - 4e5, c: 'b', e: 1000, me: 850, m: 'e2e4', nm: '   ', ds: ' \n ' },
    ];
    const p = await openApp(browser, { width: 420, height: 900, storage: onePlayer({ lang: 'ru', rating: 900, games }) });
    const loaded = await p.evaluate(() => Progress.current().games.map(g => [g.nm || null, g.ds ? g.ds.length : null]));
    assert(loaded[0][0].length === 80 && /^Очень длинное имяимя/.test(loaded[0][0]) && loaded[0][1] === 1000 && loaded[1][0] === null && loaded[1][1] === null,
      'cleaned on load (80 / 1000, spaces, empty — none): ' + JSON.stringify(loaded));

    await p.evaluate(() => App.loadGame());
    await p.evaluate(() => App.go('games')); await p.waitForSelector('.games');
    // ✏️ on every game; the finished one: a name and a description through the form
    assert(await p.$$eval('.grow [data-info]', a => a.length) === 2, '✏️ on every game');
    await p.click('[data-list="done"] [data-info]'); await p.waitForSelector('.ginfo'); await p.waitForTimeout(120);   // the form focuses its first field a moment after it opens
    const form = await p.evaluate(() => [document.querySelector('.ginfo h2').textContent, document.querySelector('.ginfo [name="nm"]').placeholder,
      document.querySelector('.ginfo [data-yes]').textContent, document.querySelector('.ginfo [data-no]').textContent]);
    assert(form.join('|') === 'Название и описание|Тёма — Майя 900|Сохранить|Отмена', 'the form (the name\'s hint — who played whom): ' + form);
    await p.fill('.ginfo [name="nm"]', '  Мой   первый {мат}  ');
    await p.fill('.ginfo [name="ds"]', 'Строка 1   \n\n\n\nСтрока 2\n%процент');
    await shot(p, 'game-info-form');
    await p.click('.ginfo [data-yes]'); await p.waitForTimeout(150);
    const row = await p.evaluate(() => {
      const r = document.querySelector('[data-list="done"] .grow');
      const g = Progress.current().games.find(x => x.id === 'gaaa1');
      return { b: r.querySelector('b').textContent, small: r.querySelector('.gbody > small').textContent, res: r.querySelector('.gic').title, time: r.querySelector('.gtime').textContent,
        desc: r.querySelector('.gdesc').textContent, nm: g.nm, ds: g.ds,
        modal: !!document.querySelector('.ginfo'), synced: Progress.current().synced };
    });
    assert(row.nm === 'Мой первый {мат}' && row.ds === 'Строка 1\n\nСтрока 2\n%процент' && !row.modal && row.synced === false, 'stored (cleaned), to be sent: ' + JSON.stringify(row));
    // the name, ✏️ by it; how it ended — the icon (the words only in its hint), the time under it; who, the side, the moves
    assert(row.b === 'Мой первый {мат}' && row.small === 'Майя 900 · белыми · 1 ход' && row.res === 'Ничья · повторение' && /^\d\d:\d\d$/.test(row.time) && row.desc === row.ds, 'the list: ' + JSON.stringify(row));
    await shot(p, 'game-info-list');

    // the PGN: Event — the name; the description — one comment before the moves; the file's name
    const pgn = await p.evaluate(() => { const pl = Progress.current(), g = pl.games.find(x => x.id === 'gaaa1'); return [App.game.pgn(pl, g), App.game.fileName(pl, g)]; });
    assert(/^\[Event "Мой первый \{мат\}"\]\n/.test(pgn[0]) && /\n\n\{Строка 1 Строка 2 %процент\} 1\. e4 e5 1\/2-1\/2\n$/.test(pgn[0]), 'the PGN: ' + pgn[0]);
    assert(/^Мой первый \{мат\} - Тёма vs Maia 900 \d{4}-\d\d-\d\d \d\d-\d\d\.pgn$/.test(pgn[1]), 'the file: ' + pgn[1]);
    // a description with braces stays one comment; a line of the moves starting with «%» gets a space
    const odd = await p.evaluate(() => {
      const pl = Progress.current(); Progress.setGameInfo(pl, 'gaaa1', { nm: 'X', ds: 'a {b} ' + 'слово '.repeat(12) + '%конец' });
      return App.game.pgn(pl, pl.games.find(x => x.id === 'gaaa1')).split('\n\n')[1];
    });
    assert(/^\{a \(b\) (слово ){11}слово\n %конец\} 1\. e4 e5 1\/2-1\/2\n$/.test(odd), 'braces, «%» at a line start: ' + JSON.stringify(odd));

    // cancel changes nothing; an empty name — none: the list as before
    await p.click('[data-list="done"] [data-info]'); await p.waitForSelector('.ginfo'); await p.waitForTimeout(120);   // the form focuses its first field a moment after it opens
    await p.fill('.ginfo [name="nm"]', 'не то'); await p.click('.ginfo [data-no]'); await p.waitForTimeout(100);
    assert(await p.evaluate(() => Progress.current().games.find(x => x.id === 'gaaa1').nm === 'X'), 'cancel: unchanged');
    await p.click('[data-list="done"] [data-info]'); await p.waitForSelector('.ginfo'); await p.waitForTimeout(120);   // the form focuses its first field a moment after it opens
    await p.fill('.ginfo [name="nm"]', '   '); await p.fill('.ginfo [name="ds"]', ''); await p.click('.ginfo [data-yes]'); await p.waitForTimeout(150);
    const plain = await p.evaluate(() => { const g = Progress.current().games.find(x => x.id === 'gaaa1'), r = document.querySelector('[data-list="done"] .grow');
      return ['nm' in g, 'ds' in g, r.querySelector('b').textContent, !!r.querySelector('.gdesc')]; });
    assert(plain.join() === 'false,false,Майя 900,false', 'emptied — none (the name: who it was against): ' + plain);

    // a game without a name: the form shows who played whom (White first) — saved as it is, still no name of its own
    await p.click('[data-list="now"] [data-info]'); await p.waitForSelector('.ginfo'); await p.waitForTimeout(120);
    assert(await p.$eval('.ginfo [name="nm"]', i => i.value) === 'Майя 1000 — Тёма', 'the name field: who played whom');
    await p.click('.ginfo [data-yes]'); await p.waitForTimeout(150);
    assert(await p.evaluate(() => !('nm' in Progress.current().games.find(x => x.id === 'gaaa2'))), 'left as it was — no name of its own');

    // a name again → after a reload (sanitize) it stays; the view shows it; the history shows it
    await p.evaluate(() => Progress.setGameInfo(Progress.current(), 'gaaa1', { nm: 'Ничья с Майей', ds: 'Повторили ходы.' }));
    await p.reload(); await p.waitForFunction(() => typeof App !== 'undefined' && document.querySelector('#app > :not(.boot)'));
    await p.evaluate(() => App.loadGame()); await p.evaluate(() => App.go('gameview', 'gaaa1')); await p.waitForSelector('.gview');
    const view = await p.evaluate(() => [document.querySelector('.ptxt b').textContent, document.querySelector('.ptxt span').textContent,
      document.querySelector('.gvdesc').textContent, document.querySelector('.gvdesc').classList.contains('none'), document.querySelector('.gvinfo [data-info]').textContent,
      document.querySelector('.gvi-vs').hidden ? '' : document.querySelector('.gvi-vs').textContent]);
    assert(view[0] === 'Ничья с Майей' && view[1] === 'Ничья · повторение' && view[2] === 'Повторили ходы.' && !view[3] && view[4] === '✏️ Изменить' && view[5] === 'Тёма — Майя 900',
      'the view: ' + view);
    await shot(p, 'game-info-view');
    // the view's ✏️: saved — the top changes at once
    await p.click('.gvinfo [data-info]'); await p.waitForSelector('.ginfo'); await p.waitForTimeout(120);   // the form focuses its first field a moment after it opens
    const pre = await p.evaluate(() => [document.querySelector('.ginfo [name="nm"]').value, document.querySelector('.ginfo [name="ds"]').value]);
    assert(pre.join('|') === 'Ничья с Майей|Повторили ходы.', 'the form holds the name and the description as they are: ' + pre);
    await p.fill('.ginfo [name="nm"]', 'Новое имя'); await p.fill('.ginfo [name="ds"]', ''); await p.click('.ginfo [data-yes]'); await p.waitForTimeout(100);
    const after = await p.evaluate(() => [document.querySelector('.ptxt b').textContent, document.querySelector('.gvdesc').textContent, document.querySelector('.gvdesc').classList.contains('none')]);
    assert(after.join('|') === 'Новое имя|Описания пока нет|true', 'the view: renamed at once, no description — said so: ' + after);
    await shot(p, 'game-info-view-nodesc');
    // the history: the game's rows by its name — here a game stored by hand has no rows; one begun here has
    await p.evaluate(() => { const pl = Progress.current(), g = Progress.startGame(pl, { color: 'w', elo: 800, me: 850 }); Progress.setGameInfo(pl, g.id, { nm: 'Утренняя', ds: '' }); App.go('home'); });
    await p.click('[data-history]'); await p.waitForTimeout(200); await p.$$eval('details.hday', a => a.forEach(d => { d.open = true; }));
    const hist = await p.$$eval('.hrow.gm', rs => rs.map(r => r.querySelector('.hbook').textContent.replace(/\s+/g, ' ').trim()));
    assert(hist.length === 1 && hist[0] === 'Утренняя (Майя 800)', 'the history: by its name: ' + hist);
    assert(!p.errors.length, p.errors.join('\n'));
    await p.close();
  },
};
