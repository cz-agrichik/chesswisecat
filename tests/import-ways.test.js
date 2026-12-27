/* «Анализ партии» — the ways in and the way out (app/game.js):
   - a PGN pasted as text (whose moves — asked, as a file);
   - Lichess by a login (public games, no sign-in; the requests here answered by the test): the count by speed, a page
     at a time, each game with whom / when / which speed / how it went; ticked by hand; an aborted or Chess960 one —
     not shown; opened ones — «уже открыта», not again; the login's side — the child's;
   - the player's nicknames (players.js, kept in the progress: Progress.cleanNicks);
   - «В мои игры» in the viewer: the side by a nickname (else the side it was opened as, else asked); the game leaves
     «Анализ партии» for «Мои игры» (the child's result there); an analysis already there — the child's side of it into
     «Ошибки» («Из партии с <the other side>, …»).
   - the section's name: «Мои игры». */
const fs = require('fs'), path = require('path');
const { openApp, onePlayer, assert, shot } = require('./helpers');

const PGN = fs.readFileSync(path.join(__dirname, 'pgn', 'fried-liver.pgn'), 'utf8');
// a game of the child's: the opponent leaves the queen (2…Qh4), the child doesn't take it (3.d3) — a mistake of a theme
const PGN2 = '[Event "Club"]\n[Date "2026.12.01"]\n[White "Тёма2"]\n[Black "Opp"]\n[Result "0-1"]\n\n1. e4 e5 2. Nf3 Qh4 3. d3 Qh5 4. Be2 Qg6 5. O-O d6 0-1\n';
const SAN = 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke8 Bxd5 Nd4 Qf7#';
const liPgn = (w, b, r) => `[Event "Rated blitz game"]\n[Site "https://lichess.org/x"]\n[White "${w}"]\n[Black "${b}"]\n[Result "${r}"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 Kxf7 7. Qf3+ Ke8 8. Bxd5 Nd4 9. Qf7# ${r}\n`;
const me = { name: 'Tema_chess', id: 'tema_chess' };
const GAMES = [
  { id: 'abcd1234', variant: 'standard', speed: 'blitz', createdAt: Date.UTC(2026, 11, 20, 10), status: 'mate', winner: 'white', clock: { initial: 300, increment: 0 },
    players: { white: { user: me, rating: 1500 }, black: { user: { name: 'Opp1', id: 'opp1' }, rating: 1480 } }, moves: SAN, opening: { name: 'Fried Liver Attack' }, pgn: liPgn('Tema_chess', 'Opp1', '1-0') },
  { id: 'efgh5678', variant: 'standard', speed: 'rapid', createdAt: Date.UTC(2026, 11, 19, 10), status: 'mate', winner: 'white', clock: { initial: 600, increment: 5 },
    players: { white: { user: { name: 'Opp2', id: 'opp2' }, rating: 1550 }, black: { user: me, rating: 1490 } }, moves: SAN, pgn: liPgn('Opp2', 'Tema_chess', '1-0') },
  { id: 'abort000', variant: 'standard', speed: 'blitz', createdAt: Date.UTC(2026, 11, 18, 10), status: 'aborted', players: { white: { user: me }, black: { user: { name: 'X', id: 'x' } } }, moves: '', pgn: '' },
  { id: 'c960c960', variant: 'chess960', speed: 'blitz', createdAt: Date.UTC(2026, 11, 17, 10), status: 'mate', winner: 'white', players: { white: { user: me }, black: { user: { name: 'Y', id: 'y' } } }, moves: 'e4', pgn: '[Variant "Chess960"]\n\n1. e4 *' },
];

module.exports = {
  name: '«Анализ партии»: a PGN pasted, Lichess games by a login, nicknames, «В мои игры»',
  browser: true,
  async run(browser) {
    const p = await openApp(browser, { width: 900, height: 1300, storage: onePlayer({ lang: 'ru', rating: 900 }) });
    const asked = [];
    await p.route('https://lichess.org/api/user/**', r => {
      const u = decodeURIComponent(r.request().url().split('/api/user/')[1]).toLowerCase();
      return u === 'tema_chess' ? r.fulfill({ contentType: 'application/json', body: JSON.stringify({ id: 'tema_chess', username: 'Tema_chess', count: { all: 4 }, perfs: { blitz: { games: 3 }, rapid: { games: 1 } } }) })
        : r.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"Not found"}' });
    });
    await p.route('https://lichess.org/api/games/user/**', r => {
      const url = new URL(r.request().url()); asked.push(url.searchParams.get('perfType'));
      const perf = url.searchParams.get('perfType').split(',');
      return r.fulfill({ contentType: 'application/x-ndjson', body: GAMES.filter(g => perf.includes(g.speed)).map(g => JSON.stringify(g)).join('\n') + '\n' });
    });

    // the section's name
    await p.evaluate(() => App.go('home'));
    assert(await p.evaluate(() => Texts.t('gamesTitle') === 'Мои игры'), 'the section: «Мои игры»');

    await p.evaluate(() => App.loadGame().then(() => App.go('analysis'))); await p.waitForSelector('.imports [data-paste-pgn]');
    await shot(p, 'import-ways');
    // a PGN pasted: asked whose, as a file
    await p.click('[data-paste-pgn]'); await p.waitForSelector('.imppaste textarea');
    await p.fill('.imppaste textarea', PGN);
    await p.click('.imppaste [type=submit]');
    await p.waitForSelector('.impopts button');
    assert(await p.evaluate(() => document.querySelector('.impask h2').textContent === 'Партий в тексте: 1.'), 'the text read');
    await p.click('.impopts button');   // both sides
    await p.waitForSelector('.grow[data-gid^="i"]');
    const pasted = await p.evaluate(() => App.game.importsOf(Progress.current())[0]);
    assert(pasted.c == null && pasted.W === 'Тёма' && pasted.m.split(' ').length === 17, 'pasted: ' + JSON.stringify(pasted).slice(0, 200));

    // Lichess: a login not there; then one that is
    await p.fill('.imli input', 'nobody_here'); await p.click('.imli [type=submit]');
    await p.waitForFunction(() => /нет игрока «nobody_here»/.test((document.querySelector('.lisum') || {}).textContent || ''));
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.querySelector('.lipick'));
    await p.fill('.imli input', 'tema_chess'); await p.click('.imli [type=submit]');
    await p.waitForSelector('.lipick .liitem');
    const li = await p.evaluate(() => ({ h: document.querySelector('.lipick h2').textContent, sum: document.querySelector('.lisum').textContent,
      perfs: [...document.querySelectorAll('.liperf .segb')].map(b => b.textContent), items: [...document.querySelectorAll('.liitem')].map(i => i.innerText.replace(/\s+/g, ' ')),
      more: document.querySelector('[data-more]').hidden, open: document.querySelector('[data-open]').disabled }));
    assert(li.h === 'Партии Tema_chess на Lichess' && /^Всего партий: 4\. Показано: 2\./.test(li.sum) && li.perfs.join('|') === 'Все · 4|Блиц · 3|Рапид · 1'
      && li.items.length === 2 && /♔🏆 против Opp1 \(1480\) .*Блиц 5\+0 · победа · 9 ходов · Fried Liver Attack/.test(li.items[0]) && /♚🙀 против Opp2 \(1550\) .*Рапид 10\+5 · поражение/.test(li.items[1])
      && li.more && li.open, 'the Lichess games: ' + JSON.stringify(li));
    await shot(p, 'import-lichess');
    // a speed: only its games
    await p.click('.liperf .segb[data-perf="rapid"]');
    await p.waitForFunction(() => document.querySelectorAll('.liitem').length === 1 && /Opp2/.test(document.querySelector('.liitem').textContent));
    assert(asked[asked.length - 1] === 'rapid', 'asked by speed: ' + asked);
    await p.click('.liperf .segb[data-perf=""]');
    await p.waitForFunction(() => document.querySelectorAll('.liitem').length === 2);
    await p.click('.liitem:first-child input');
    assert(await p.evaluate(() => document.querySelector('[data-open]').textContent === 'Открыть выбранные (1)'), 'one ticked');
    await p.click('[data-open]');
    await p.waitForFunction(() => App.game.importsOf(Progress.current()).length === 2);
    const lg = await p.evaluate(() => App.game.importsOf(Progress.current()).find(g => g.src));
    assert(lg.src === 'lichess:abcd1234' && lg.c === 'w' && lg.W === 'Tema_chess' && lg.B === 'Opp1' && lg.WE === '1500' && lg.R === '1-0' && lg.t0 === Date.UTC(2026, 11, 20, 10) && lg.m.split(' ').length === 17,
      'from Lichess: ' + JSON.stringify(lg).slice(0, 300));
    assert(await p.evaluate(() => localStorage.getItem('chesswisecat.lichess.v1').includes('Tema_chess')), 'the login kept');
    // again: the one opened — marked, not picked
    await p.click('.imli [type=submit]'); await p.waitForSelector('.lipick .liitem');
    const had = await p.evaluate(() => [...document.querySelectorAll('.liitem')].map(i => [i.classList.contains('had'), i.querySelector('input').disabled, i.querySelector('.lihad').textContent]));
    assert(had[0][0] && had[0][1] && had[0][2] === '✓ уже открыта' && !had[1][0], 'opened before — marked: ' + JSON.stringify(had));
    await p.keyboard.press('Escape');

    // the nicknames: in the player's form, kept in the progress
    await p.evaluate(() => App.go('players')); await p.click('.pedit'); await p.waitForSelector('.pform [name=nk]');
    await p.fill('.pform [name=nk]', ' maia-3 600 , Тёма2, maia-3 600 ');
    await p.waitForTimeout(700);
    await p.click('.pf-done');
    const nk = await p.evaluate(() => [Progress.current().nicks, Progress._sync.sanitize(Progress.current().id, JSON.parse(JSON.stringify(Progress.current()))).nicks]);
    assert(JSON.stringify(nk[0]) === '["maia-3 600","Тёма2"]' && JSON.stringify(nk[1]) === JSON.stringify(nk[0]), 'the nicknames kept: ' + JSON.stringify(nk));

    // another game pasted (both sides): analysed, then «В мои игры» — the side by the nickname (white: «Тёма2»)
    await p.evaluate(() => App.go('analysis')); await p.waitForSelector('.imports [data-paste-pgn]');
    await p.click('[data-paste-pgn]'); await p.waitForSelector('.imppaste textarea');
    await p.fill('.imppaste textarea', PGN2); await p.click('.imppaste [type=submit]');
    await p.waitForSelector('.impopts button'); await p.click('.impopts button');
    await p.waitForFunction(() => App.game.importsOf(Progress.current()).length === 3);
    const mineId = await p.evaluate(() => App.game.importsOf(Progress.current()).find(g => g.W === 'Тёма2').id);
    await p.evaluate(id => App.viewGame(id), mineId); await p.waitForSelector('.gview');
    assert(await p.evaluate(() => !document.querySelector('[data-mine]').hidden && document.querySelector('[data-mine]').textContent === '➕ В мои игры'), '«В мои игры» on a game from elsewhere');
    await p.click('[data-analyse]');
    await p.waitForSelector('.gvstory:not([hidden])', { timeout: 600000 });
    assert(await p.evaluate(id => !App.mistakes.itemsOf(Progress.current()).some(it => it.gid === id), mineId), 'not in «Ошибки» while in «Анализ партии»');
    await p.click('[data-mine]');
    await p.waitForFunction(() => document.querySelector('[data-mine]').hidden);
    const moved = await p.evaluate(id => {
      const pl = Progress.current(), g = App.game.importsOf(pl).find(x => x.id === id), book = App.mistakes.itemsOf(pl).filter(it => it.gid === id);
      return { mine: g.mine, c: g.c, t: g.t === g.t0, book: book.map(it => it.ply % 2), n: book.length };
    }, mineId);
    assert(moved.mine === 1 && moved.c === 'w' && moved.t && moved.n > 0 && moved.book.every(x => x === 0), 'moved, white by the nickname, its white mistakes in «Ошибки»: ' + JSON.stringify(moved));
    // ✕ — «Мои игры»: there, with the child's result; not in «Анализ партии» any more
    await p.click('[data-quit]'); await p.waitForSelector('.games:not(.imports)');
    const mg = await p.evaluate(id => { const r = document.querySelector(`.grow[data-gid="${id}"]`); return r && r.querySelector('.gres').textContent; }, mineId);
    assert(mg === '🙀', 'in «Мои игры», lost as white: ' + mg);
    await p.evaluate(() => App.go('analysis')); await p.waitForSelector('.imports');
    assert(await p.evaluate(id => !document.querySelector(`.grow[data-gid="${id}"]`) && !!document.querySelector('.grow[data-gid^="i"]'), mineId), 'gone from «Анализ партии»');
    // «Ошибки»: where it came from
    await p.evaluate(() => App.openMistakes()); await p.waitForSelector('.mkvol');
    await p.click('.mkvol'); await p.waitForSelector('.mkitem');
    const from = await p.evaluate(() => [...document.querySelectorAll('.mkitem small')].map(s => s.textContent));
    assert(from.some(t => /^Из партии с Opp, /.test(t)), 'where it came from: ' + JSON.stringify(from));
    await shot(p, 'import-mine-mistakes');

    // the Lichess one (opened as the login's side, no nickname for it): «В мои игры» — that side, not asked
    await p.evaluate(id => App.viewGame(id), lg.id); await p.waitForSelector('.gview');
    await p.click('[data-mine]');
    await p.waitForFunction(() => document.querySelector('[data-mine]').hidden);
    assert(await p.evaluate(id => { const g = App.game.importsOf(Progress.current()).find(x => x.id === id); return g.mine === 1 && g.c === 'w' && !document.querySelector('.impask'); }, lg.id), 'the Lichess game: white, not asked');
    await p.close();
  },
};
