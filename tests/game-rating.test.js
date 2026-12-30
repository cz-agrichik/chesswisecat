/* The game rating (app/game.js «Играть», Progress.gameLevel / settleRated):
   - a new player: 600; «Играть» — Maia at that level, the colour by chance, the game rated;
   - its end changes the rating by Elo against Maia's level (K 40): a loss at 600 against 600 — 580; shown at the end;
   - «Свой режим» — not rated;
   - a rated game ended elsewhere (the app) — counted when the games' page opens; one deleted before its end — not;
   - the fields go through sanitize (the account's copy too). */
const { openApp, onePlayer, assert, shot } = require('./helpers');

module.exports = {
  name: 'the game rating: «Играть», Elo against Maia, the custom mode not rated',
  browser: true,
  async run(browser) {
    const p = await openApp(browser, { width: 420, height: 900, storage: onePlayer({ lang: 'ru', rating: 900 }) });
    await p.evaluate(() => App.loadGame());
    await p.evaluate(() => App.go('games')); await p.waitForSelector('.games');
    const card = await p.evaluate(() => [document.querySelector('.grating-n').textContent, document.querySelector('.gplay-hint').textContent,
      document.querySelector('.gcustom summary').textContent, document.querySelector('.gcustom-hint').textContent]);
    assert(card[0] === '600' && /^Майя ходит как человек твоего уровня \(600\)\. Цвет — случайно/.test(card[1]) && card[2] === 'Свой режим' && /На рейтинг не влияет/.test(card[3]),
      'the card: the game rating 600, «Играть», the custom mode: ' + card);
    // the game rating as the puzzle one: the level it stands for (Levels.ofGame), how far the next one is — in game points;
    // no paragraph about Maia (no words about her mistakes)
    const lv = await p.evaluate(() => [document.querySelector('.grcard .lvtxt b').textContent, document.querySelector('.grcard .lvtxt small').textContent,
      document.querySelector('.grcard .lvrapid small').textContent, !!document.querySelector('.grcard .lvbadge.book'), document.querySelector('.gnew').textContent]);
    assert(lv[0] === 'Красный уровень' && lv[1] === 'до оранжевого уровня ещё\u00A049' && lv[2] === 'игровой рейтинг' && lv[3] && !/ошиба|компьютер/.test(lv[4]),
      'the rating\'s card: ' + JSON.stringify(lv.slice(0, 4)));
    await shot(p, 'games-rating');

    // «Играть» — rated, at the rating; resigned at once (the engines need not be there): 600 → 580
    await p.click('[data-play]'); await p.waitForSelector('.play.game');
    const g = await p.evaluate(() => { const pl = Progress.current(), g = pl.games[0]; return { e: g.e, me: g.me, c: g.c, rated: pl.ratedGames.slice(), id: g.id, bar: document.querySelector('.ptxt b').textContent }; });
    assert(g.e === 600 && g.me === 600 && ['w', 'b'].includes(g.c) && g.rated.join() === g.id && g.bar === 'Майя 600 · на рейтинг', 'a rated game: ' + JSON.stringify(g));
    await p.click('[data-resign]'); await p.waitForTimeout(150);
    await p.click('[data-yes]'); await p.waitForTimeout(200);
    const end = await p.evaluate(() => [document.querySelector('.grate').hidden, document.querySelector('.grate').textContent, Progress.current().gameRating, Progress.current().ratedGames.length]);
    assert(!end[0] && end[1] === 'Игровой рейтинг: 600 → 580 (−20)' && end[2] === 580 && end[3] === 0, 'a loss: −20, shown: ' + end);
    await shot(p, 'game-rated-over');

    // «Свой режим» — not rated
    await p.click('.gend [data-list]'); await p.waitForSelector('.games');
    assert(await p.$eval('.grating-n', b => b.textContent) === '580', 'the page shows the new rating');
    await p.click('.gcustom summary');
    await p.click('[data-color="b"]'); await p.waitForSelector('.play.game');
    assert(await p.evaluate(() => Progress.current().ratedGames.length === 0 && !/рейтинг/.test(document.querySelector('.ptxt b').textContent)), 'the custom game is not rated');
    await p.click('[data-resign]'); await p.waitForTimeout(150);
    await p.click('[data-yes]'); await p.waitForTimeout(200);
    assert(await p.evaluate(() => document.querySelector('.grate').hidden && Progress.current().gameRating === 580), 'its end does not change the rating');
    await p.click('.gend [data-list]'); await p.waitForSelector('.games');

    // ended elsewhere (the app): a win against 800 at 580 — counted when the page opens; a deleted one — dropped
    const later = await p.evaluate(() => {
      const pl = Progress.current(), now = Date.now();
      pl.games.unshift({ id: 'gapp1', t0: now - 9e5, t: now - 6e5, c: 'w', e: 800, me: 600, m: 'e2e4', res: 'win', why: 'resign' });
      pl.ratedGames = ['gapp1', 'ggone1'];
      const back = Progress._sync.sanitize(pl.id, JSON.parse(JSON.stringify(pl)));
      App.go('games');
      return { kept: [back.gameRating, back.ratedGames.join()], after: [pl.gameRating, pl.ratedGames.length, document.querySelector('.grating-n').textContent] };
    });
    // 580 + 40 × (1 − 1 / (1 + 10^((800 − 580) / 400))) = 580 + 40 × 0.78 = 611
    assert(later.kept.join() === '580,gapp1,ggone1' && later.after.join() === '611,0,611', 'counted later, the fields kept by sanitize: ' + JSON.stringify(later));
    const old = await p.evaluate(() => { const b = Progress._sync.sanitize('x1', { id: 'x1', v: 2, name: 'A', avatar: '🐱' }); return [b.gameRating, b.ratedGames.length]; });
    assert(old.join() === '600,0', 'a player without the fields: 600, none: ' + old);
    await p.close();
  },
};
