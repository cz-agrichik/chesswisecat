/* «Ошибки» (app/mistakes.js): the mistakes of a game analysed go into the book (this device only), the home tile counts
   them, the page has a volume per theme (an ordinary «Играть мои ошибки»); a volume — its mistakes to look through
   (a red arrow — the move played, green — the good answers) and «Играть эту тему»; playing — inside the puzzles'
   lesson (2 / 1 / 0 stars), the opponent's last move first, then the child's; a move judged by Stockfish (not one
   right answer): wrong — a heart and the position back; both hearts gone — the arrows of the good answers, only those
   then; solved at once — one step learned (weight 1 → 1/3 → 1/9), else back to 1. Real engines (Stockfish, Maia). */
const { assert, openApp, onePlayer, shot } = require('./helpers');

module.exports = {
  browser: true,
  name: 'mistakes: the book from the analysis, the volumes, playing one (Stockfish judges, two hearts, the arrows)',
  async run(browser) {
    const p = await openApp(browser, { width: 420, height: 900, storage: onePlayer({ lang: 'ru', rating: 900 }) });
    // no games analysed: the tile says where they come from; the page — empty, how to fill it
    assert(await p.$eval('[data-mistakes] small', e => e.textContent === 'Из твоих игр'), 'the tile, nothing yet');
    await p.click('[data-mistakes]');
    await p.waitForSelector('.mkpage');
    assert(await p.evaluate(() => document.querySelector('[data-all]').disabled && /Просмотр.*Анализировать/.test(document.querySelector('.mkempty').textContent)), 'the page, empty');

    // a game: Maia leaves her queen (2…Qh4), the child doesn't take it (3.d3) — analysed in the viewer
    const gid = await p.evaluate(() => {
      const pl = Progress.current(), g = Progress.startGame(pl, { color: 'w', elo: 800, me: 800 });
      for (const u of 'e2e4 e7e5 g1f3 d8h4 d2d3 h4h5 f1e2 h5g6 e1g1 d7d6'.split(' ')) Progress.gameMove(pl, g.id, u);
      Progress.endGame(pl, g.id, 'loss', 'resign'); App.viewGame(g.id); return g.id;
    });
    await p.waitForSelector('.gview');
    await p.click('[data-analyse]');
    await p.waitForFunction(() => !document.querySelector('.gvmsum').hidden && !document.querySelector('[data-analyse]').disabled, null, { timeout: 300000 });
    const book = await p.evaluate(() => Progress.current().mbook || []);
    const it = book.find(x => x.ply === 4);
    assert(book.length && it && it.id === `${gid}:4` && it.opp === 'd8h4' && it.uci === 'd2d3' && it.theme === 3 && it.alts.includes('f3h4') && it.n === 0
      && it.fen0 === 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', 'the book: the position before Maia\'s move, her move, the mistake, the answers: ' + JSON.stringify(it));
    // the book — in the progress (synced with the account), as it is: the analysis itself — not (this device only)
    const syn = await p.evaluate(() => { const pl = Progress.current(); return [JSON.stringify(Progress._sync.sanitize(pl.id, JSON.parse(JSON.stringify(pl))).mbook) === JSON.stringify(pl.mbook), JSON.stringify(pl).includes('"x":[')]; });
    assert(syn[0] && !syn[1], 'the book in the progress, kept as is; the analysis not: ' + syn);
    assert(book.every(x => x.theme <= 8), 'our themes and the aside ones («без темы», «не ошибка на нашем уровне») — no idle ones: ' + book.map(x => x.theme));
    // the main volumes — our themes and «без темы» (v162); apart — «не ошибка на нашем уровне»
    const ours = book.filter(x => x.theme !== 7), aside = book.filter(x => x.theme === 7);

    // home: the tile counts; the page: all + a volume per theme
    await p.evaluate(() => App.go('home'));
    await p.waitForSelector('[data-mistakes]');
    const tileSub = await p.$eval('[data-mistakes] small', e => e.textContent);
    assert(new RegExp(`^${ours.length} ошиб\\S+ из твоих партий$`).test(tileSub), 'the tile counts the main volumes only: ' + tileSub);
    await p.click('[data-mistakes]');
    await p.waitForSelector('.mkvol');
    const vols = await p.$$eval('.mkpage > .mkvols .mkvol', bs => bs.map(b => [+b.dataset.theme, b.querySelector('b').textContent, b.querySelector('small').textContent]));
    assert(vols.some(([th, name, sub]) => th === 3 && name === 'Не воспользовались висячей фигурой' && /^исправлено 0 из \d+$/.test(sub))
      && vols.every(([th, name]) => th < 6 || th === 8 || th === 11 || (th === 6 && name === 'Ошибки без темы')), 'the volumes — our themes and «без темы»: ' + JSON.stringify(vols));
    // the aside folders: apart, under them (only when there are some); their names — a list kept whole (not one at random)
    assert(await p.evaluate(() => JSON.stringify(Texts.t('mkAsideNames')) === JSON.stringify(['Ошибки без темы', 'Ошибки не нашего уровня', 'Обжалованные ошибки'])), 'the folders\' names');
    const asideVols = await p.evaluate(() => ({ shown: !document.querySelector('.mkaside').hidden, h: document.querySelector('.mkaside-h').textContent,
      vols: [...document.querySelectorAll('.mkaside .mkvol.aside')].map(b => [+b.dataset.theme, b.querySelector('b').textContent]) }));
    assert(asideVols.shown === !!aside.length && asideVols.vols.every(([th, n]) => th === 7 && n === 'Ошибки не нашего уровня')
      && asideVols.vols.length === new Set(aside.map(x => x.theme)).size && (!aside.length || asideVols.h === 'Не в общей игре'), 'the aside folders: ' + JSON.stringify(asideVols));
    assert(await p.$eval('[data-all]', b => b.classList.contains('btn') && !b.classList.contains('cta') && b.textContent === '▶ Играть мои ошибки'), '«Играть мои ошибки» — an ordinary button');
    // the switches «В уроках» (v162): on every main volume, none on at first — «Играть мои ошибки» has nothing, says how;
    // the lessons take none whatever the share
    const off = await p.evaluate(() => ({ sw: [...document.querySelectorAll('.mkpage > .mkvols .mkvol')].map(b => { const s = b.querySelector('.mksw'); return s && s.getAttribute('aria-checked') === 'false' && s.textContent === 'В уроках'; }),
      aside: document.querySelectorAll('.mkaside .mksw').length, all: document.querySelector('[data-all]').disabled, sub: document.querySelector('.mkall small').textContent,
      line: document.querySelector('.mkonline').hidden, share: Progress.mkShareOf(Object.assign({}, Progress.current(), { mistakeShare: 50 })) }));
    assert(off.sw.length && off.sw.every(Boolean) && off.aside === 0 && off.all && off.sub === 'Включи папки ниже — их ошибки пойдут в уроки и сюда.' && off.line && off.share === 0, 'none on at first: ' + JSON.stringify(off));
    await p.click('.mkvol[data-theme="3"] .mksw');
    const on = await p.evaluate(() => { const pl = Progress.current();
      return { sw: document.querySelector('.mkvol[data-theme="3"] .mksw').getAttribute('aria-checked'), all: document.querySelector('[data-all]').disabled, sub: document.querySelector('.mkall small').textContent,
        line: document.querySelector('.mkonline').textContent, mkOn: pl.mkOn, share: pl.mistakeShare, kept: Progress._sync.sanitize(pl.id, JSON.parse(JSON.stringify(pl))).mkOn }; });
    assert(on.sw === 'true' && !on.all && /^\d+ ошиб\S+ · исправлено 0$/.test(on.sub) && /^В уроках 20% карточек — ошибки включённых папок/.test(on.line)
      && JSON.stringify(on.mkOn) === '[3]' && on.share === 20 && JSON.stringify(on.kept) === '[3]', 'one switched on (the share at 0 — «Потихоньку»): ' + JSON.stringify(on));
    await shot(p, 'mistakes-page');

    // a volume: its mistakes to look through — the move played (a red arrow), the good answers (green), how well learned
    await p.click('.mkvol[data-theme="3"] .mkvol-open');
    await p.waitForSelector('.mktheme .mkitem');
    const lookAt = await p.evaluate(() => ({ h1: document.querySelector('.mktheme h1').textContent, items: document.querySelectorAll('.mkitem').length,
      first: document.querySelector('.mkitem').innerText.replace(/\s+/g, ' '), bad: document.querySelectorAll('#board .arrow.bad').length, alt: document.querySelectorAll('#board .arrow.alt').length,
      play: document.querySelector('[data-play]').textContent, state: document.querySelector('.mkitem .mklv').className }));
    assert(lookAt.h1 === 'Не воспользовались висячей фигурой' && lookAt.items >= 1 && /^3\.d3\?+ Лучше было: ♘xh4.* Из партии с Майей 800, .* ○○○○○ ещё не пробовали$/.test(lookAt.first) && lookAt.state === 'mklv new'
      && lookAt.bad === 1 && lookAt.alt >= 1 && lookAt.play === '▶ Играть эту тему', 'the volume: ' + JSON.stringify(lookAt));
    await shot(p, 'mistakes-theme');
    // the position on Lichess's analysis board, and «Апеллировать»: Stockfish looks 5 s — 3.d3 stays a mistake
    const li = await p.evaluate(() => { const a = document.querySelector('.mkacts .mkli'), b = document.querySelector('[data-appeal]');
      return { href: a.href, text: a.textContent, target: a.target, btn: b.textContent, hidden: b.hidden }; });
    assert(/^https:\/\/lichess\.org\/analysis\/standard\/rnb1kbnr\/pppp1ppp\/.+_w_.+\?color=white$/.test(li.href) && li.text === '♞ Эта позиция на Lichess ↗'
      && li.target === '_blank' && li.btn === '⚖️ Апеллировать' && !li.hidden, 'the link and the appeal: ' + JSON.stringify(li));
    await p.click('[data-appeal]');
    assert(/^⏳ Stockfish смотрит 5 с…$/.test(await p.textContent('[data-appeal]')) && await p.$eval('[data-appeal]', b => b.disabled), 'the appeal — 5 s of Stockfish');
    await p.waitForSelector('.mkappres:not([hidden])', { timeout: 30000 });
    const lost = await p.evaluate(() => ({ cls: document.querySelector('.mkappres').className, text: document.querySelector('.mkappres').textContent,
      themes: (Progress.current().mbook || []).map(x => x.theme) }));
    assert(lost.cls === 'mkappres bad' && /^Stockfish подтверждает: это ошибка \(теряется \d+ % шансов\)\.$/.test(lost.text) && !lost.themes.includes(7), 'appeal lost: ' + JSON.stringify(lost));
    await shot(p, 'mistakes-appeal');
    // «Лучший ответ соперника»: the position after 3.d3, 3.d3 as the last move and still its red arrow, Stockfish's reply —
    // a neutral arrow (v163) and its name; again — back to the mistake
    await p.click('[data-reply]');
    await p.waitForFunction(() => /^После 3\.d3 лучший ответ соперника по Stockfish — 3…\S+ \(стрелка\)\.$/.test(document.querySelector('.mkcap').textContent), null, { timeout: 30000 });
    const rp = await p.evaluate(() => ({ btn: document.querySelector('[data-reply]').textContent, sol: document.querySelectorAll('.mktheme .arrow.solution, .mktheme .arrow.alt').length,
      reply: document.querySelectorAll('.mktheme .arrow.reply').length, bad: document.querySelectorAll('.mktheme .arrow.bad').length, last: document.querySelectorAll('.mktheme .last').length,
      bang: document.querySelectorAll('.mktheme .glyph.reply').length, cap: document.querySelector('.mkcap').textContent }));
    assert(rp.btn === '↩ Назад к ошибке' && rp.sol === 0 && rp.reply === 1 && rp.bad === 1 && rp.last === 2 && rp.bang === (/!\s\(стрелка\)\.$/.test(rp.cap) ? 1 : 0),
      'the best reply: ' + JSON.stringify(rp));
    await shot(p, 'mistakes-reply');
    await p.click('[data-reply]');
    const back = await p.evaluate(() => ({ btn: document.querySelector('[data-reply]').textContent, bad: document.querySelectorAll('.mktheme .arrow.bad').length,
      sol: document.querySelectorAll('.mktheme .arrow.solution').length }));
    assert(back.btn === '👀 Лучший ответ соперника' && back.bad === 1 && back.sol === 0, 'back to the mistake: ' + JSON.stringify(back));
    // the one reply (v163): Stockfish's best far above its second (level/mistakes.js onlyReply, > 100 for the opponent) —
    // «!» on the board and in the caption; the best close to the second — none
    const bang = await p.evaluate(async () => {
      const top0 = Engines.top, out = [];
      for (const gap of [300, 50]) {
        Engines.top = async fen => { const ms = ChessCore.legal(ChessCore.parseFEN(fen)).map(m => ChessCore.uci(m)), s = fen.split(' ')[1] === 'b' ? -1 : 1;
          return [{ uci: ms[0], score: { cp: s * gap } }, { uci: ms[1], score: { cp: 0 } }]; };
        App.go('mktheme', 3); await new Promise(r => setTimeout(r, 200));
        document.querySelector('[data-reply]').click();
        for (let i = 0; i < 50 && !document.querySelector('.mktheme .arrow.reply'); i++) await new Promise(r => setTimeout(r, 100));
        const g = document.querySelector('.mktheme .glyph.reply');
        out.push({ g: g ? g.textContent : null, cap: document.querySelector('.mkcap').textContent.replace(/^.* — /, '') });
      }
      Engines.top = top0; return out;
    });
    assert(bang[0].g === '!' && /!\s\(стрелка\)\.$/.test(bang[0].cap) && bang[1].g === null && !/!\s\(стрелка\)/.test(bang[1].cap), 'the one reply — «!»: ' + JSON.stringify(bang));
    // a game with its own name (✏️) — the mistake says it by the name (v163), not by the opponent
    const named = await p.evaluate(async () => { const pl = Progress.current(), it = App.mistakes.itemsOf(pl).find(x => x.theme === 3);
      Progress.setGameInfo(pl, it.gid, { nm: 'Турнир в школе', ds: '' }); App.go('mktheme', 3); await new Promise(r => setTimeout(r, 200));
      const t = document.querySelector('.mkitem small').textContent; Progress.setGameInfo(Progress.current(), it.gid, { nm: '', ds: '' }); return t; });
    assert(/Из партии «Турнир в школе», /.test(named) && !/с Майей/.test(named), 'by the game\'s name: ' + named);
    // Stockfish's two best moves (engines.js top — for «недооценили ответ соперника»): two, the best first, each with a score
    const t2 = await p.evaluate(() => Engines.top('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 2));
    assert(t2.length === 2 && t2.every(x => /^[a-h][1-8][a-h][1-8]$/.test(x.uci) && x.score && (x.score.cp != null || x.score.mate != null)) && t2[0].uci !== t2[1].uci, 'top 2: ' + JSON.stringify(t2));

    // play the volume: Maia's 2…Qh4 is shown, then the child's turn; the header — the lesson (the same 40 stars)
    const pts0 = await p.evaluate(() => Progress.lessonOf(Progress.current()).pts);
    await p.click('[data-play]');
    await p.waitForFunction(() => App.mistakes.session() && App.mistakes.session().phase === 'player', null, { timeout: 60000 });
    const s0 = await p.evaluate(() => { const s = App.mistakes.session(); return { id: s.it.id, fen: ChessCore.toFEN(s.board.state), say: document.querySelector('#say').textContent, hearts: document.querySelectorAll('.hearts svg').length }; });
    assert(s0.id === it.id && s0.fen === it.fen && s0.hearts === 2 && /Найди хороший ход/.test(s0.say), 'the opponent\'s move played, the child to move: ' + JSON.stringify(s0));
    const tryMove = u => p.evaluate(u => { const s = App.mistakes.session(); s.board.onAttempt(ChessCore.findMove(s.board.state, u)); }, u);
    // a wrong move (Stockfish): a heart, the position back
    await tryMove('a2a3');
    await p.waitForFunction(() => App.mistakes.session().left === 1 && App.mistakes.session().phase !== 'checking', null, { timeout: 30000 });
    assert(await p.evaluate(f => ChessCore.toFEN(App.mistakes.session().board.state) === f && document.querySelectorAll('.hearts .lose').length === 1, it.fen), 'wrong: a heart, back to the position');
    await p.waitForFunction(() => App.mistakes.session().phase === 'player', null, { timeout: 30000 });
    // the second: the arrows of the good answers; only they are taken then
    await tryMove('h2h3');
    await p.waitForFunction(() => App.mistakes.session().guided && App.mistakes.session().phase === 'player', null, { timeout: 30000 });
    const arrows = await p.evaluate(() => document.querySelectorAll('#board .arrow.solution').length);
    assert(arrows === it.alts.length && /Стрелки/.test(await p.textContent('#say')), 'the arrows of all the good answers: ' + arrows);
    await shot(p, 'mistakes-guided');
    await tryMove('a2a4');
    assert(await p.evaluate(() => App.mistakes.session().phase === 'player'), 'another move — not taken');
    await tryMove('f3h4');
    await p.waitForSelector('#sheet:not([hidden]) [data-next]');
    const done = await p.evaluate(id => ({ sheet: document.querySelector('#sheet').innerText.replace(/\s+/g, ' '), it: (Progress.current().mbook || []).find(x => x.id === id) }), it.id);
    assert(done.it.n === 1 && done.it.s === 'shown' && done.it.ok === 0 && done.it.lrn === 0 && /В партии было d3/.test(done.sheet), 'shown — kept: ' + JSON.stringify(done));
    assert(await p.evaluate(p0 => Progress.lessonOf(Progress.current()).pts === p0 && /^Урок \d+$/.test(document.querySelector('.ptxt b').textContent), pts0), 'shown — no stars; the lesson in the header');
    // on the board: the move found — «!»; the move of the game (3.d3?? — it loses the knight) — a red arrow and «??»
    const marks = await p.evaluate(() => ({ glyphs: [...document.querySelectorAll('#board .glyph text')].map(t => t.textContent), bad: document.querySelectorAll('#board .arrow.bad').length }));
    assert(marks.glyphs.join() === '!,??' && marks.bad === 1, 'the found move and the game\'s move, marked: ' + JSON.stringify(marks));
    await shot(p, 'mistakes-done-marks');

    // again, right away: a good move of its own (Stockfish says so) — solved without a slip
    await p.evaluate(() => App.go('mktheme', 3));
    await p.waitForSelector('.mktheme [data-play]');
    // tried, not solved at once — red: work to do (the item, the count on the page and on the volume)
    const red = await p.evaluate(id => ({ cls: document.querySelector(`.mkitem[data-id="${id}"] .mklv`).className,
      words: document.querySelector(`.mkitem[data-id="${id}"] .mklv em`).textContent, sum: document.querySelector('.mkall small').textContent }), it.id);
    assert(red.cls === 'mklv bad' && red.words === 'пока не получилось — тут есть над чем поработать' && /не получилось 1$/.test(red.sum), 'tried, not solved: ' + JSON.stringify(red));
    await shot(p, 'mistakes-theme-red');
    await p.click('[data-play]');
    await p.waitForFunction(() => App.mistakes.session() && App.mistakes.session().phase === 'player', null, { timeout: 60000 });
    const id2 = await p.evaluate(() => App.mistakes.session().it.id);
    if (id2 === it.id) {
      await tryMove('f3h4');
      await p.waitForSelector('#sheet:not([hidden]) [data-next]');
      const again = await p.evaluate(id => (Progress.current().mbook || []).find(x => x.id === id), it.id);
      assert(again.n === 2 && again.ok === 1 && again.lrn === 1 && again.lv === 800 && again.s === 'clean', 'solved at once — one step learned: ' + JSON.stringify(again));
      const st = await p.evaluate(p0 => ({ pts: Progress.lessonOf(Progress.current()).pts - p0, stars: document.querySelectorAll('#sheet .starrow .on').length }), pts0);
      assert(st.pts === 2 && st.stars === 2, 'two stars, into the lesson: ' + JSON.stringify(st));
      await shot(p, 'mistakes-solved');
    }
    // a good answer shown with the mistake — always right, even where Stockfish (now) would not say so: here a2a3 put
    // among the answers kept
    await p.evaluate(id => { const pl = Progress.current(), b = JSON.parse(JSON.stringify(pl.mbook)), x = b.find(y => y.id === id);
      x.alts = x.alts.concat('a2a3'); Progress.setMistakeBook(pl, b); }, it.id);
    await p.evaluate(() => App.go('mktheme', 3)); await p.waitForSelector('.mktheme [data-play]');
    await p.click('[data-play]');
    await p.waitForFunction(() => App.mistakes.session() && App.mistakes.session().phase === 'player', null, { timeout: 60000 });
    if (await p.evaluate(id => App.mistakes.session().it.id === id, it.id)) {
      await tryMove('a2a3');
      await p.waitForSelector('#sheet:not([hidden]) [data-next]');
      const alt = await p.evaluate(id => [App.mistakes.session().left, (Progress.current().mbook || []).find(x => x.id === id).s], it.id);
      assert(alt[0] === 2 && alt[1] === 'clean', 'an answer shown — taken: ' + JSON.stringify(alt));
    }
    // the history: each one played — k 'm' (its theme, the move of the game, how it went, the stars); kept on reload;
    // the history page — its rows and the day's «Ошибки» line
    const hist = await p.evaluate(() => Progress.current().history.filter(e => e.k === 'm').map(e => [e.id, e.r, e.m, e.x, e.s]));
    assert(hist.length >= 1 && hist.every(([id, r, m]) => id === `${'GID'}`.replace('GID', id) && r === 3 && m === '3.d3') && hist[hist.length - 1][3] === 'shown' && hist[hist.length - 1][4] === 0
      && (hist.length < 2 || (hist[0][3] === 'clean' && hist[0][4] === 2)), 'into the history: ' + JSON.stringify(hist));
    const clean = await p.evaluate(() => { const pl = Progress.current(), v = Progress._sync.sanitize(pl.id, JSON.parse(JSON.stringify(pl)));
      return v.history.filter(e => e.k === 'm').map(e => [e.k, e.v.split(' ').length, e.r, e.m, e.x, e.s].join()); });
    assert(clean.length === hist.length && clean.every(c => /^m,6,3,3\.d3,(clean|mistakes|shown),[012]$/.test(c)), 'kept as it is when loaded (cleaned as k «m»): ' + clean);
    await p.evaluate(() => App.go('history'));
    await p.waitForSelector('.hday');
    await p.evaluate(() => document.querySelector('.hday').open = true);
    const hrow = await p.evaluate(() => ({ row: (document.querySelector('.hrow.mk') || {}).innerText, day: document.querySelector('.hday-s').innerText.replace(/\s+/g, ' ') }));
    assert(/Не воспользовались висячей фигурой/.test(hrow.row) && /в партии было 3\.d3/.test(hrow.row) && /Ошибки \d+:/.test(hrow.day), 'the history page: ' + JSON.stringify(hrow));
    await p.evaluate(() => App.loadGame());
    // which one next: by weight — 1, learned once 1/3, twice 1/9; not the one just played
    const w = await p.evaluate(() => {
      const W = App.mistakes.weight, items = [{ id: 'a', lrn: 0 }, { id: 'b', lrn: 2 }], n = { a: 0, b: 0 };
      for (let i = 0; i < 3000; i++) n[App.mistakes.pick(items, null).id]++;
      return { w: [W({ lrn: 0 }), W({ lrn: 1 }), W({ lrn: 2 })], share: n.b / 3000, notLast: App.mistakes.pick(items, 'a').id };
    });
    assert(w.w.join() === [1, 1 / 3, 1 / 9].join() && w.share > 0.06 && w.share < 0.16 && w.notLast === 'b', 'the weights: ' + JSON.stringify(w));
    // in the main lesson too, with the player's share (like the openings'): «Только ошибки» — the first card is a mistake
    // of the book on the lesson's board (where it came from under the cat); solved — its sheet, «Дальше» — the next card
    await p.evaluate(() => { Progress.updatePlayer(Progress.current().id, { mistakeShare: 100, openingShare: 0 }); App.play.start(PuzzleSource.getMixed()); });   // theme 3 on (above)
    await p.waitForSelector('.play .mkfrom:not([hidden])', { timeout: 60000 });
    await p.waitForFunction(() => App.mistakes.session() && App.mistakes.session().phase === 'player', null, { timeout: 60000 });
    const inl = await p.evaluate(() => ({ from: document.querySelector('.play .mkfrom b').textContent, lesson: /^Урок \d+$/.test(document.querySelector('.ptxt b').textContent), hearts: document.querySelectorAll('.hearts svg').length }));
    assert(inl.from === 'Не воспользовались висячей фигурой' && inl.lesson && inl.hearts === 2, 'a mistake card in the lesson: ' + JSON.stringify(inl));
    await shot(p, 'lesson-mistake');
    await p.evaluate(() => { const b = App.play.session().board, m = ChessCore.findMove(b.state, 'f3h4'); b.onAttempt(m); });
    await p.waitForSelector('#sheet:not([hidden]) [data-next]', { timeout: 60000 });
    await p.click('#sheet [data-next]');
    await p.waitForFunction(() => App.mistakes.session() && App.mistakes.session().lesson && document.querySelector('#sheet').hidden, null, { timeout: 60000 });
    // the shares: both 100 — no puzzles, half and half; 20 and 0 — a fifth mistakes, the rest puzzles
    const kinds = await p.evaluate(() => {
      const r = Math.random, out = [];
      for (const [o, m, x] of [[100, 100, 0.4], [100, 100, 0.6], [0, 20, 0.1], [0, 20, 0.3]]) { Math.random = () => x; out.push(App.play.pickKind({ openingShare: o, mistakeShare: m, mkOn: [3] })); }
      Math.random = () => 0.1; out.push(App.play.pickKind({ openingShare: 0, mistakeShare: 100 }));   // no volume on — no mistakes
      Math.random = r; App.play.end(); return out;
    });
    assert(kinds.join() === 'mistake,opening,mistake,puzzle,puzzle', 'the kinds by the shares: ' + kinds);
    // the setting: a slider beside the openings'; together above 100 — the hint
    await p.evaluate(() => App.go('home'));
    const kept = await p.evaluate(() => { const pl = Progress.current(); return [pl.mistakeShare, Progress._sync.sanitize(pl.id, JSON.parse(JSON.stringify(pl))).mistakeShare]; });
    assert(kept.join() === '100,100', 'the share kept and synced: ' + kept);
    // an appeal won (Stockfish's best is the move of the game): the mistake goes to the third grey folder «Обжалованные
    // ошибки» (theme 10) — only to look at; a new analysis of the game keeps it there
    await p.evaluate(() => App.go('mktheme', 3)); await p.waitForSelector('.mktheme [data-appeal]');
    await p.evaluate(() => { window.__an = Engines.analyse; const u = App.mistakes.itemsOf(Progress.current()).find(x => x.theme === 3).uci;
      Engines.analyse = async () => ({ score: { cp: 0 }, best: u }); });
    await p.click('[data-appeal]');
    await p.waitForSelector('.mkappres:not([hidden])', { timeout: 30000 });
    const won = await p.evaluate(() => { Engines.analyse = window.__an; const pl = Progress.current();
      return { cls: document.querySelector('.mkappres').className, text: document.querySelector('.mkappres').textContent, gone: !!document.querySelector('.mkitem.on.gone'),
        hidden: document.querySelector('[data-appeal]').hidden, b10: (pl.mbook || []).filter(x => x.theme === 10).map(x => x.ulv), ours: App.mistakes.itemsOf(pl).filter(x => x.theme === 3).length }; });
    assert(won.cls === 'mkappres ok' && /^Stockfish: это не ошибка \(теряется 0 % шансов\)\. Ход убран из ошибок — в папку «Обжалованные ошибки»\.$/.test(won.text)
      && won.gone && won.hidden && won.b10.length >= 1 && won.b10.every(x => x === undefined) && won.ours === 0, 'appeal won: ' + JSON.stringify(won));
    await p.evaluate(() => App.go('mistakes')); await p.waitForSelector('.mkaside:not([hidden]) .mkvol[data-theme="10"]');
    const f10 = await p.evaluate(() => { const b = document.querySelector('.mkaside .mkvol[data-theme="10"]'); return { name: b.querySelector('b').textContent, sub: b.querySelector('small').textContent, bar: !!b.querySelector('.bar') }; });
    await shot(p, 'mistakes-aside', true);
    assert(f10.name === 'Обжалованные ошибки' && /^\d+ · Stockfish: не ошибки$/.test(f10.sub) && !f10.bar, 'the third grey folder: ' + JSON.stringify(f10));
    await p.click('.mkvol[data-theme="10"] .mkvol-open'); await p.waitForSelector('.mktheme .mkitem');
    const in10 = await p.evaluate(() => ({ play: document.querySelector('[data-play]').hidden, appeal: document.querySelector('[data-appeal]').hidden,
      row: document.querySelector('.mkitem').innerText.replace(/\s+/g, ' '), li: !!document.querySelector('.mkli').href }));
    assert(in10.play && in10.appeal && /обжалована: Stockfish — не ошибка/.test(in10.row) && !/ещё не пробовали/.test(in10.row) && in10.li, 'inside it: ' + JSON.stringify(in10));
    const kept10 = await p.evaluate(() => { const pl = Progress.current(), it = pl.mbook.find(x => x.theme === 10), g = pl.games.find(x => x.id === it.gid);
      App.mistakes.addGame(pl, g, [{ ply: it.ply, uci: it.uci, cls: it.cls, theme: 3, col: it.col, alts: it.alts.map(u => ({ uci: u })) }], it.lv);
      return Progress.current().mbook.find(x => x.id === it.id).theme; });
    assert(kept10 === 10, 'a new analysis keeps the appeal: ' + kept10);
    // «не нашего уровня» can be appealed too (v160): the button is there, and only «Обжалованные» lacks it
    const in7 = await p.evaluate(async () => { const pl = Progress.current(), it = pl.mbook.find(x => x.theme === 10);
      it.theme = 7; it.ulv = 1800; Progress.save(); App.go('mktheme', 7); await new Promise(r => setTimeout(r, 300));
      const b = document.querySelector('[data-appeal]'); const out = { hidden: b.hidden, text: b.textContent };
      it.theme = 10; delete it.ulv; Progress.save(); return out; });
    assert(!in7.hidden && in7.text === '⚖️ Апеллировать', 'appeal in «не нашего уровня»: ' + JSON.stringify(in7));
    // «не нашего уровня» by the level (v162): the lowest first, a heading where it changes, none (not even at 2600) last
    const by = await p.evaluate(async () => { const pl = Progress.current(), b = JSON.parse(JSON.stringify(pl.mbook)), base = b.find(x => x.theme === 10);
      const mk = (ply, ulv) => Object.assign({}, base, { id: `${base.gid}:${ply}`, ply, theme: 7, ulv });
      Progress.setMistakeBook(pl, b.filter(x => x.theme !== 7).concat([mk(91, 2000), mk(93), mk(95, 1200), mk(97, 2000)]).map(x => { if (x.ulv === undefined) delete x.ulv; return x; }));
      App.go('mktheme', 7); await new Promise(r => setTimeout(r, 300));
      const out = [...document.querySelectorAll('.mklist > *')].map(e => (e.matches('.mkgroup') ? '#' + e.textContent : e.dataset.id.split(':')[1]));
      Progress.setMistakeBook(Progress.current(), b); return { out, sw: !!document.querySelector('.mktheme .mksw') }; });
    const order = by.out.join();
    assert(order === '#Ошибки с уровня 1200,95,#Ошибки с уровня 2000,91,97,#Выше 2600 — непонятные,93' && !by.sw, '«не нашего уровня» by the level: ' + JSON.stringify(by));
    // the game deleted — its mistakes go too
    await p.evaluate(id => { App.mistakes.removeGame(Progress.current(), id); }, gid);
    assert(await p.evaluate(() => !Progress.current().mbook), 'gone with the game');
    // a book kept on this device before v143 (localStorage): moved into the progress when first read, gone from there
    await p.evaluate(it => { const pl = Progress.current(); localStorage.setItem(App.mistakes.KEY, JSON.stringify({ [pl.id]: { [it.id]: Object.assign({}, it, { n: 3, ok: 2, lrn: 1 }) } })); }, it);
    const mv = await p.evaluate(() => [App.mistakes.itemsOf(Progress.current()).map(x => [x.id, x.n, x.lrn]), (Progress.current().mbook || []).length, JSON.parse(localStorage.getItem(App.mistakes.KEY))[Progress.current().id]]);
    assert(JSON.stringify(mv[0]) === JSON.stringify([[it.id, 3, 1]]) && mv[1] === 1 && mv[2] === undefined, 'the old book moved in: ' + JSON.stringify(mv));
    await p.close();
  },
};
