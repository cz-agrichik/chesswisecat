/* game/levels.js — what the puzzle rating (ours ≈ Lichess puzzles) says about the game, from a study of real
   Lichess players (tools/rating-study.js; it rewrites the block between the rating-study marks):
   - Levels.rapidOf(rating) — the Lichess rapid rating of players who solve puzzles at that level (the median;
     half of them are within about ±100, most within ±200);
   - Levels.of(rating) — a playful level. Novices go by the colours of the rainbow, as the books on the shelf
     (a colour level = the rating of the books of that colour: red … violet), then Пешка IV (bronze, the last
     novice level, ~120 points) → Конь III, Слон II, Ладья I (the junior ranks of ЕВСК, silver numerals) →
     Ферзь III, Король II (the adult 3rd and 2nd, gold) → I (the adult 1st, a gold numeral alone). A piece
     level is a zone of the puzzle rating from its threshold A to the next one's B: its first quarter is
     "beginner", the middle half plain, the last quarter "experienced"; how many rating points to the next
     level is said in the middle and the end. A colour level always says how far the next one is;
   - Levels.ofGame(gameRating) — the level a game rating stands for (the «Мои игры» card): the game rating is Elo
     against Maia, whose levels are Lichess ones, so it is taken as a rapid → the puzzle rating with that median
     rapid → its level; how far the next one is — in game rating points;
   - Levels.forStudy(rapid, round) — the level of the pupils an opening study is for: the study's Lichess
     rapid → the puzzle rating with that median rapid → its level ('down') or the next one ('up').
   How a threshold is found: the rank's ЕВСК norm (the average opponents' ФШР rating for 50 % of the points)
   + the ФШР → Lichess rapid offset (from the players who wrote their FIDE/ФШР rating in their profile) → the
   puzzle rating at which the median rapid reaches it. Below FIDE 1400 there are no OTB ratings (FIDE doesn't
   publish them), so the junior thresholds stretch the same offset down: an estimate. No DOM, no storage. */
const Levels = (function () {
  // <rating-study> — written by tools/rating-study.js; edit by hand only to try numbers
  const STUDY = {
    date: '2026-12-14', players: 1415, note: 'Lichess rapid-arena players, 200+ puzzles, settled puzzle and rapid ratings',
    // puzzle rating (bin centre) → rapid: [p25, median, p75]
    rapid: [[1000, 801, 949, 1017], [1150, 951, 1074, 1322], [1250, 993, 1116, 1232], [1350, 1127, 1210, 1330], [1450, 1157, 1310, 1456],
      [1550, 1249, 1385, 1519], [1650, 1379, 1485, 1578], [1750, 1463, 1575, 1669], [1850, 1515, 1649, 1783], [1950, 1632, 1732, 1862],
      [2050, 1700, 1791, 1871], [2150, 1693, 1810, 1955], [2300, 1772, 1892, 1998], [2550, 1928, 2041, 2184]],
    fshrToRapid: 150,   // Lichess rapid ≈ FIDE/ФШР + this (FIDE 1400–2000, self-reported)
    // the first puzzle rating of each level (its rank's norm + fshrToRapid → the puzzle rating by `rapid`)
    at: { n: 1390, b: 1500, r: 1620, q: 1850, k: 2220, c: 2570 },
  };
  // </rating-study>

  /** The colour levels: from the books of each colour (their median puzzle rating, December 2026: red 550,
      orange 730, yellow 850, green 940, light blue 1010, blue 1110, violet 1200) — a level starts halfway
      between its books and the ones before. The colours are the shelf's. */
  const COLOURS = [
    { id: 'red', colour: '#E53935', at: -Infinity }, { id: 'orange', colour: '#F57C00', at: 640 }, { id: 'yellow', colour: '#FFD60A', at: 790 },
    { id: 'green', colour: '#43A047', at: 890 }, { id: 'lblue', colour: '#29B6F6', at: 980 }, { id: 'blue', colour: '#283593', at: 1060 },
    { id: 'violet', colour: '#7B3FA6', at: 1160 },
  ];
  const PAWN = 120;   // the pawn's zone: the last novice level, right below the 3rd junior rank

  /** The levels, lowest first: colour levels, then piece levels: piece (its drawing; none — the numeral alone),
      numeral, metal, the ЕВСК rank and its norm (ФШР of the opponents for 50 %). */
  const LEVELS = COLOURS.concat([
    { id: 'p', piece: 'p', num: 'IV', metal: 'bronze' },
    { id: 'n', piece: 'n', num: 'III', metal: 'silver', rank: 'III юн.', fshr: 1100 },
    { id: 'b', piece: 'b', num: 'II', metal: 'silver', rank: 'II юн.', fshr: 1200 },
    { id: 'r', piece: 'r', num: 'I', metal: 'silver', rank: 'I юн.', fshr: 1300 },
    { id: 'q', piece: 'q', num: 'III', metal: 'gold', rank: 'III', fshr: 1500 },
    { id: 'k', piece: 'k', num: 'II', metal: 'gold', rank: 'II', fshr: 1700 },
    { id: 'c', piece: null, num: 'I', metal: 'gold', rank: 'I', fshr: 1900 },
  ]).map(l => (l.colour ? l : Object.assign(l, { at: l.id === 'p' ? Math.max(COLOURS[COLOURS.length - 1].at + 60, STUDY.at.n - PAWN) : STUDY.at[l.id] })));
  const TOP = 340;   // the last level has no next one: its zone is taken this wide

  /** Piecewise-linear through points [[x, y]…], straight on past the ends. */
  function interp(pts, x) {
    let i = 0;
    while (i < pts.length - 2 && x > pts[i + 1][0]) i++;
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  }
  const MED = STUDY.rapid.map(r => [r[0], r[2]]);

  /** The median Lichess rapid of players who solve puzzles at `rating` (unrounded). */
  const rapidRaw = rating => interp(MED, rating);
  /** For people: rounded to 50; null below 600 (nobody plays rapid that low with a settled puzzle rating — "under 600"). */
  function rapidOf(rating) {
    const r = rapidRaw(rating);
    return r < 600 ? null : Math.round(r / 50) * 50;
  }

  /** The index of the level of a puzzle rating in LEVELS. */
  function indexOf(rating) {
    let i = 0;
    while (i + 1 < LEVELS.length && rating >= LEVELS[i + 1].at) i++;
    return i;
  }

  /** The level of a puzzle rating: { level, next, phase: 'colour' | 'begin' | 'mid' | 'exp', toNext }. */
  function of(rating) {
    const i = indexOf(rating), level = LEVELS[i], next = LEVELS[i + 1] || null;
    const toNext = next ? Math.max(1, Math.ceil(next.at - rating)) : null;
    if (level.colour) return { level, next, phase: 'colour', toNext };
    const x = (rating - level.at) / ((next ? next.at : level.at + TOP) - level.at);
    return { level, next, phase: x < 0.25 ? 'begin' : x < 0.75 ? 'mid' : 'exp', toNext };
  }

  /** The puzzle rating whose players' median rapid is `rapid`. */
  function puzzleFor(rapid) { let lo = -2000, hi = 6000; for (let k = 0; k < 80; k++) { const m = (lo + hi) / 2; if (rapidRaw(m) < rapid) lo = m; else hi = m; } return lo; }

  /** The level a game rating stands for: as `of`, through the puzzle rating whose median rapid it is; toNext — game
      rating points to the next level. */
  function ofGame(rating) {
    const o = of(puzzleFor(rating));
    o.toNext = o.next ? Math.max(1, Math.ceil(rapidRaw(o.next.at) - rating)) : null;
    return o;
  }

  /** The level a study for this Lichess rapid is for: its level, or the next one with round 'up'. */
  function forStudy(rapid, round = 'down') {
    const i = indexOf(puzzleFor(rapid));
    return LEVELS[Math.min(LEVELS.length - 1, i + (round === 'up' ? 1 : 0))];
  }

  return { of, ofGame, forStudy, puzzleFor, rapidOf, rapidRaw, LEVELS, COLOURS, STUDY };
})();
