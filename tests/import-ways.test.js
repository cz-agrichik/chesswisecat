/* «Анализ партии» — the ways in and the way out (app/game.js):
   - a PGN pasted as text (whose moves — asked, as a file);
   - Lichess and Chess.com by a login (public games, no sign-in; the requests here answered by the test): the count by speed, a page
     at a time, each game with whom / when / which speed / how it went; ticked by hand; an aborted or Chess960 one —
     not shown; opened ones — «уже открыта», not again; the login's side — the child's;
   - the player's nicknames (players.js, kept in the progress: Progress.cleanNicks);
   - «В мои игры» in the viewer: the side by a nickname (else the side it was opened as, else asked); the game becomes a
     game of «Мои игры» (Progress.addOuterGame: in the progress, synced; its id 'g_…', whom with, the Elo, where from,
     how it ended), by when it was played; it leaves «Анализ партии»; an analysis already there goes with it, the
     child's side of it into «Ошибки» («Из партии с <the opponent>, …»); its PGN — the people as they were;
   - a game moved by v140 (kept among the opened ones) — carried over.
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
    // Chess.com (Published-Data API): the profile, the stats, the monthly archives, a month's games
    const CCM = 'https://api.chess.com/pub/player/tema_chess/games/';
    const ccPgn = (w, b, r, term) => `[Event "Live Chess"]\n[Site "Chess.com"]\n[White "${w}"]\n[Black "${b}"]\n[Result "${r}"]\n[ECO "C57"]\n[ECOUrl "https://www.chess.com/openings/Italian-Game-Two-Knights-Defense-Fried-Liver-Attack"]\n[Termination "${term}"]\n\n`
      + '1. e4 {[%clk 0:04:59.9]} 1... e5 {[%clk 0:04:58]} 2. Nf3 {[%clk 0:04:57]} 2... Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 Kxf7 7. Qf3+ Ke8 8. Bxd5 Nd4 9. Qf7# ' + r + '\n';
    const ccG = (url, tc, cls, end, w, b, wr, br, rules) => ({ url, time_control: tc, time_class: cls, end_time: end, rules: rules || 'chess', rated: true,
      white: { username: w, rating: 1500, result: wr }, black: { username: b, rating: 1450, result: br }, pgn: ccPgn(w, b, wr === 'win' ? '1-0' : br === 'win' ? '0-1' : '1/2-1/2', wr === 'win' ? `${w} won by checkmate` : 'Game drawn by agreement') });
    const CC_MONTHS = {
      '2026/12': [ccG('https://www.chess.com/game/live/111', '300', 'blitz', 1797800000, 'Tema_Chess', 'OppC', 'win', 'checkmated'),
                  ccG('https://www.chess.com/game/live/999', '300', 'blitz', 1797810000, 'Tema_Chess', 'X960', 'win', 'resigned', 'chess960')],
      '2026/11': [ccG('https://www.chess.com/game/live/222', '600+5', 'rapid', 1795200000, 'OppD', 'Tema_Chess', 'agreed', 'agreed'),
                  ccG('https://www.chess.com/game/live/333', '180+2', 'blitz', 1795300000, 'OppE', 'tema_chess', 'win', 'resigned')],
    };
    await p.route('https://api.chess.com/pub/player/**', r => {
      const u = r.request().url(), m = /\/pub\/player\/([^/]+)(\/.*)?$/.exec(u), who = m[1], rest = m[2] || '';
      if (who !== 'tema_chess') return r.fulfill({ status: 404, contentType: 'application/json', body: '{"code":0,"message":"User not found."}' });
      const json = o => r.fulfill({ contentType: 'application/json', body: JSON.stringify(o) });
      if (!rest) return json({ username: 'tema_chess', url: 'https://www.chess.com/member/Tema_Chess', status: 'basic' });
      if (rest === '/stats') return json({ chess_blitz: { record: { win: 2, loss: 1, draw: 0 } }, chess_rapid: { record: { win: 0, loss: 0, draw: 1 } } });
      if (rest === '/games/archives') return json({ archives: [CCM + '2026/11', CCM + '2026/12'] });
      const mm = /\/games\/(\d{4}\/\d{2})$/.exec(rest);
      return json({ games: (mm && CC_MONTHS[mm[1]]) || [] });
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
    await p.fill('.imli[data-site="li"] input', 'nobody_here'); await p.click('.imli[data-site="li"] [type=submit]');
    await p.waitForFunction(() => /нет игрока «nobody_here»/.test((document.querySelector('.lisum') || {}).textContent || ''));
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.querySelector('.lipick'));
    await p.fill('.imli[data-site="li"] input', 'tema_chess'); await p.click('.imli[data-site="li"] [type=submit]');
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
    await p.click('.imli[data-site="li"] [type=submit]'); await p.waitForSelector('.lipick .liitem');
    const had = await p.evaluate(() => [...document.querySelectorAll('.liitem')].map(i => [i.classList.contains('had'), i.querySelector('input').disabled, (i.querySelector('.lihad') || {}).textContent,
      i.querySelector('small').textContent.startsWith('уже открыта · ')]));
    assert(had[0][0] && had[0][1] && had[0][2] === 'уже открыта' && had[0][3] && !had[1][0] && had[1][2] === undefined, 'opened before — marked: ' + JSON.stringify(had));
    await p.keyboard.press('Escape');

    // the nicknames: in the player's form, kept in the progress
    await p.evaluate(() => App.go('players')); await p.click('.pedit'); await p.click('.pf-tab[data-t="nicks"]'); await p.waitForSelector('.pform [name=nk]');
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
    // the viewer shows it again — now a game of «Мои игры» (its id 'g_…', no «В мои игры» any more)
    await p.waitForFunction(() => document.querySelector('.gview') && document.querySelector('[data-mine]').hidden && (Progress.current().games || []).length === 1);
    const moved = await p.evaluate(old => {
      const pl = Progress.current(), g = pl.games[0], book = App.mistakes.itemsOf(pl).filter(it => it.gid === g.id);
      return { g, outer: Progress.isOuterGame(g), left: App.game.importsOf(pl).some(x => x.id === old), an: !!App.game.mistakesOf(pl, g.id) && !App.game.mistakesOf(pl, old),
        book: book.map(it => it.ply % 2), n: book.length, synced: Progress._sync.sanitize(pl.id, JSON.parse(JSON.stringify(pl))).games[0] };
    }, mineId);
    const g1 = moved.g;
    assert(moved.outer && /^g_/.test(g1.id) && g1.c === 'w' && g1.res === 'loss' && g1.why === 'resign' && g1.op === 'Opp' && g1.src === 'pgn' && !g1.oe && g1.e === 1500
      && g1.t0 === g1.t && g1.m.split(' ').length === 10 && !moved.left && moved.an, 'moved into the games: ' + JSON.stringify(moved).slice(0, 400));
    assert(moved.n > 0 && moved.book.every(x => x === 0), 'its white mistakes in «Ошибки»: ' + JSON.stringify(moved.book));
    assert(JSON.stringify(moved.synced) === JSON.stringify(g1), 'kept as is by the progress (synced): ' + JSON.stringify(moved.synced));
    // ✕ — «Мои игры»: there, with the child's result and whom with; not in «Анализ партии» any more
    await p.click('[data-quit]'); await p.waitForSelector('.games:not(.imports)');
    const mg = await p.evaluate(id => { const r = document.querySelector(`.grow[data-gid="${id}"]`); return r && [r.querySelector('.gres').textContent, r.querySelector('b').textContent, r.querySelector('small:not(.gtime)').textContent]; }, g1.id);
    assert(mg && mg[0] === '🙀🏳' && mg[1] === 'Club' && /^📄 · с Opp · белыми/.test(mg[2]), 'in «Мои игры»: ' + JSON.stringify(mg));
    await shot(p, 'import-mine-list');
    await p.evaluate(() => App.go('analysis')); await p.waitForSelector('.imports');
    assert(await p.evaluate(id => !document.querySelector(`.grow[data-gid="${id}"]`) && !!document.querySelector('.grow[data-gid^="i"]'), mineId), 'gone from «Анализ партии»');
    // «Ошибки»: where it came from
    await p.evaluate(() => App.openMistakes()); await p.waitForSelector('.mkvol');
    await p.click('.mkvol .mkvol-open'); await p.waitForSelector('.mkitem');
    const from = await p.evaluate(() => [...document.querySelectorAll('.mkitem small')].map(s => s.textContent));
    assert(from.some(t => /^Из партии «Club», /.test(t)), 'where it came from — the game\'s name, as «Мои игры» (v163): ' + JSON.stringify(from));
    await shot(p, 'import-mine-mistakes');

    // the Lichess one (opened as the login's side, no nickname for it): «В мои игры» — that side, not asked; its PGN
    await p.evaluate(id => App.viewGame(id), lg.id); await p.waitForSelector('.gview');
    await p.click('[data-mine]');
    await p.waitForFunction(() => (Progress.current().games || []).length === 2);
    const g2 = await p.evaluate(() => Progress.current().games.find(g => g.src));
    assert(g2.c === 'w' && g2.res === 'win' && g2.why === 'mate' && g2.op === 'Opp1' && g2.oe === 1480 && g2.ye === 1500 && g2.e === 1480 && g2.me === 1500
      && g2.src === 'lichess:abcd1234' && g2.t0 === Date.UTC(2026, 11, 20, 10) && !(await p.evaluate(() => !!document.querySelector('.impask'))), 'the Lichess game: ' + JSON.stringify(g2));
    // newest first by when played: the Lichess game (20 Dec) before the club one (1 Dec)
    assert(await p.evaluate(() => Progress.current().games.map(g => g.src).join() === 'lichess:abcd1234,pgn'), 'by when played');
    const pgn = await p.evaluate(() => App.game.pgn(Progress.current(), Progress.current().games[0]));
    assert(/\[Site "https:\/\/lichess\.org\/abcd1234"\]/.test(pgn) && /\[White "Тёма"\]/.test(pgn) && /\[Black "Opp1"\]/.test(pgn) && /\[WhiteElo "1500"\]/.test(pgn)
      && /\[BlackElo "1480"\]/.test(pgn) && /\[BlackType "human"\]/.test(pgn) && /\[EndReason "Checkmate"\]/.test(pgn) && !/Maia/.test(pgn), 'its PGN: ' + pgn);
    // v140 kept a moved game among the opened ones (mine: 1): now — a game of «Мои игры»
    await p.evaluate(() => { const pl = Progress.current(), all = JSON.parse(localStorage.getItem(App.game.IMPORTS_KEY));
      all[pl.id].push({ id: 'iold1', imp: 1, mine: 1, t0: Date.UTC(2026, 10, 1), t: Date.UTC(2026, 10, 1), c: 'b', m: 'e2e4 e7e5', R: '0-1', W: 'X', B: 'Тёма2', WE: '', BE: '', nm: '', ds: '', pgn: '' });
      localStorage.setItem(App.game.IMPORTS_KEY, JSON.stringify(all)); });
    await p.evaluate(() => App.go('games')); await p.waitForSelector('.games:not(.imports)');
    const mig = await p.evaluate(() => [Progress.current().games.length, App.game.importsOf(Progress.current()).some(x => x.mine), Progress.current().games[2] && [Progress.current().games[2].op, Progress.current().games[2].res, Progress.current().games[2].c]]);
    assert(mig[0] === 3 && !mig[1] && JSON.stringify(mig[2]) === '["X","win","b"]', 'the v140 one carried over: ' + JSON.stringify(mig));

    // Chess.com: a login not there; then one that is — the count by speed (the records), the months read newest first,
    // Chess960 not shown; a game opened — the login's side; «В мои игры» — its link there
    await p.evaluate(() => App.go('analysis')); await p.waitForSelector('.imli[data-site="cc"]');
    assert(await p.evaluate(() => document.querySelector('.imli[data-site="cc"] .imli-l').textContent === '♟ Партии с Chess.com'), 'the Chess.com form');
    await p.fill('.imli[data-site="cc"] input', 'nobody_here'); await p.click('.imli[data-site="cc"] [type=submit]');
    await p.waitForFunction(() => /На Chess\.com нет игрока «nobody_here»/.test((document.querySelector('.lisum') || {}).textContent || ''));
    await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('.lipick'));
    await p.fill('.imli[data-site="cc"] input', 'Tema_Chess'); await p.click('.imli[data-site="cc"] [type=submit]');
    await p.waitForSelector('.lipick .liitem');
    const cc = await p.evaluate(() => ({ h: document.querySelector('.lipick h2').textContent, sum: document.querySelector('.lisum').textContent,
      perfs: [...document.querySelectorAll('.liperf .segb')].map(b => b.textContent), items: [...document.querySelectorAll('.liitem')].map(i => i.innerText.replace(/\s+/g, ' ')),
      more: document.querySelector('[data-more]').hidden }));
    assert(cc.h === 'Партии Tema_Chess на Chess.com' && /^Всего партий: 4\. Показано: 3\./.test(cc.sum) && cc.perfs.join('|') === 'Все · 4|Блиц · 3|Рапид · 1' && cc.items.length === 3
      && /♔🏆 против OppC \(1450\) .*Блиц 5\+0 · победа · 9 ходов · Italian Game Two Knights Defense Fried Liver Attack/.test(cc.items[0])
      && /♚🙀 против OppE \(1500\) .*Блиц 3\+2 · поражение/.test(cc.items[1]) && /♚🤝 против OppD \(1500\) .*Рапид 10\+5 · ничья/.test(cc.items[2]) && cc.more,
      'the Chess.com games: ' + JSON.stringify(cc));
    await shot(p, 'import-chesscom');
    await p.click('.liperf .segb[data-perf="rapid"]');
    await p.waitForFunction(() => document.querySelectorAll('.liitem').length === 1 && /OppD/.test(document.querySelector('.liitem').textContent));
    await p.click('.liperf .segb[data-perf=""]');
    await p.waitForFunction(() => document.querySelectorAll('.liitem').length === 3);
    await p.click('.liitem:first-child input'); await p.click('[data-open]');
    await p.waitForFunction(() => App.game.importsOf(Progress.current()).some(g => /^chesscom:/.test(g.src || '')));
    const cg = await p.evaluate(() => App.game.importsOf(Progress.current()).find(g => /^chesscom:/.test(g.src || '')));
    assert(cg.src === 'chesscom:live:111' && cg.c === 'w' && cg.W === 'Tema_Chess' && cg.B === 'OppC' && cg.R === '1-0' && cg.t0 === 1797800000000 && cg.m.split(' ').length === 17,
      'from Chess.com: ' + JSON.stringify(cg).slice(0, 300));
    assert(await p.evaluate(() => localStorage.getItem('chesswisecat.chesscom.v1').includes('Tema_Chess')), 'the Chess.com login kept');
    await p.evaluate(id => App.viewGame(id), cg.id); await p.waitForSelector('.gview');
    await p.click('[data-mine]');
    await p.waitForFunction(() => Progress.current().games.some(g => /^chesscom:/.test(g.src || '')));
    const g3 = await p.evaluate(() => { const pl = Progress.current(), g = pl.games.find(x => /^chesscom:/.test(x.src || ''));
      return { g, synced: Progress._sync.sanitize(pl.id, JSON.parse(JSON.stringify(pl))).games.find(x => x.id === g.id), pgn: App.game.pgn(pl, g) }; });
    assert(g3.g.src === 'chesscom:live:111' && g3.g.why === 'mate' && g3.g.res === 'win' && g3.g.op === 'OppC' && JSON.stringify(g3.synced) === JSON.stringify(g3.g)
      && /\[Site "https:\/\/www\.chess\.com\/game\/live\/111"\]/.test(g3.pgn), 'the Chess.com game in «Мои игры»: ' + JSON.stringify(g3).slice(0, 500));
    await p.click('[data-quit]'); await p.waitForSelector('.games:not(.imports)');
    assert(await p.evaluate(id => /^♟ Chess\.com · /.test(document.querySelector(`.grow[data-gid="${id}"] small:not(.gtime)`).textContent), g3.g.id), 'marked as from Chess.com');
    await p.close();
  },
};
