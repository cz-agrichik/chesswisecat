/* The board and its skins (ui/board.js, styles.css «the board's skin»): the board draws the meaning — a class of each
   kind, never a colour (board.js has none); each skin — the children's, the children's dark, the grown-up — gives
   every kind its colour: every variable set, and the kinds told apart where they meet on one board:
   - the arrows: the move of a game that was a mistake (bad) — not as a good move (alt), not as a hint (solution);
     the opponent's reply (reply, v163) — not as any of them;
   - the badges: the seven classes of a mistake, each its own; a good move, a tricky one — not as any class's;
   - the squares: the last move, the one picked, check, a refused move — each shown. */
const fs = require('fs'), path = require('path');
const { openApp, onePlayer, assert, shot } = require('./helpers');

const TOKENS = ['--sq-last', '--sq-sel', '--sq-bad', '--sq-hover', '--sq-check', '--dot-size', '--cap-inset', '--cap-w',
  '--arrow-hint', '--arrow-good', '--arrow-bad', '--arrow-reply', '--mark-reply', '--arrow-stroke', '--arrow-hint-stroke-w', '--arrow-stroke-w', '--arrow-op',
  '--mark-sev0', '--mark-sev1', '--mark-sev2', '--mark-sev3', '--mark-sev4', '--mark-sev5', '--mark-sev6', '--mark-good', '--mark-trick',
  '--mk-r', '--mk-y', '--mk-n', '--mk-g', '--mk-i',
  '--mark-nag-good', '--mark-nag-best', '--mark-nag-interesting', '--mark-nag-dubious', '--mark-nag-mistake', '--mark-nag-blunder', '--mark-ring', '--mark-sign'];

module.exports = {
  name: 'the board draws the meaning, each skin gives every kind its colour, told apart',
  browser: true,
  async run(browser) {
    // no colour in the board's code: only kinds
    const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'board.js'), 'utf8');
    const colours = src.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(/g);
    assert(!colours, 'board.js names no colour: ' + colours);

    for (const [skin, name, theme] of [['children', 'Тёма', 'light'], ['children, dark', 'Тёма', 'dark'], ['grown-up', 'Папа Кот', 'light']]) {
      const p = await openApp(browser, { width: 500, height: 600, storage: onePlayer({ name, lang: 'ru' }) });
      const r = await p.evaluate(([TOKENS, theme]) => {
        document.documentElement.dataset.theme = theme;
        const d = document.createElement('div'); d.style.cssText = 'width:400px;height:400px;position:fixed;left:20px;top:20px;z-index:99'; document.body.append(d);
        const b = new BoardController(d);
        b.setPosition(ChessCore.parseFEN('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'), 'w');
        const cs = getComputedStyle(d), missing = TOKENS.filter(t => !cs.getPropertyValue(t).trim());
        const mv = u => ChessCore.findMove(b.state, u);
        for (const [u, k] of [['d2d4', 'bad'], ['d2d3', 'alt'], ['g1f3', 'solution'], ['b1c3', 'reply']]) { const m = mv(u); b.showArrow(m.from, m.to, k); }
        const arrows = Object.fromEntries([...d.querySelectorAll('polygon.arrow')].map(x => [x.classList[1], getComputedStyle(x).fill]));
        const kinds = ['sev0', 'sev1', 'sev2', 'sev3', 'sev4', 'sev5', 'sev6', 'good', 'trick', 'reply'];
        kinds.forEach((k, i) => b.showGlyph(i, '!', k));
        b.showGlyph(20, '??');   // a study's mark: by its sign
        const marks = Object.fromEntries([...d.querySelectorAll('.glyph')].map(g => [g.classList[1], getComputedStyle(g.querySelector('circle')).fill]));
        b.setLastMove(mv('g1f3'));
        const sq = i => getComputedStyle(b.squares[i], '::after').backgroundColor;
        const last = sq(mv('g1f3').to);
        b.squares[30].classList.add('sel'); const sel = sq(30);
        b.squares[31].classList.add('bad'); const bad = getComputedStyle(b.squares[31], '::after').backgroundColor;
        const check = getComputedStyle(b.squares[32]).backgroundImage; b.squares[32].classList.add('check'); const check2 = getComputedStyle(b.squares[32]).backgroundImage;
        return { missing, arrows, marks, last, sel, bad, checkOn: check === 'none' && /gradient/.test(check2), adult: document.documentElement.classList.contains('adult') };
      }, [TOKENS, theme]);
      await shot(p, `board-skin-${skin.replace(/\W+/g, '-')}`);
      await p.close();
      const where = `${skin}: `;
      assert(r.adult === (skin === 'grown-up'), where + 'the skin on');
      assert(!r.missing.length, where + 'every variable set, missing: ' + r.missing);
      assert(r.arrows.bad !== r.arrows.alt && r.arrows.bad !== r.arrows.solution, where + 'the game\'s mistake told from a good move and a hint: ' + JSON.stringify(r.arrows));
      assert(r.arrows.reply && ![r.arrows.bad, r.arrows.alt, r.arrows.solution].includes(r.arrows.reply) && r.marks.reply && r.marks.reply !== r.marks.good,
        where + 'the opponent\'s reply — neutral, told from ours: ' + JSON.stringify([r.arrows, r.marks.reply]));
      const sev = ['sev0', 'sev1', 'sev2', 'sev3', 'sev4', 'sev5', 'sev6'].map(k => r.marks[k]);
      assert(new Set(sev).size === 7 && !sev.includes(r.marks.good) && !sev.includes(r.marks.trick) && r.marks.good !== r.marks.trick && r.marks['nag-blunder'],
        where + 'the badges told apart: ' + JSON.stringify(r.marks));
      assert(![r.last, r.sel, r.bad].some(c => !c || c === 'rgba(0, 0, 0, 0)') && r.last !== r.sel && r.checkOn, where + 'the squares shown: ' + JSON.stringify([r.last, r.sel, r.bad, r.checkOn]));
    }
  },
};
