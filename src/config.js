/* config.js — all hardcoded settings live here. */
const CONFIG = {

  // Tries per puzzle. Mistakes 1..(tries-1) are forgiven (1 point); the last one
  // turns on arrows: the child plays the correct line along them and gets 0 points.
  triesBeforeAnswer: 3,

  // Points for one puzzle: clean solve / solved with mistakes / played along the arrows.
  points: { clean: 2, withMistakes: 1, shown: 0 },

  // One lesson = collect this many points, then the next lesson starts. Endless.
  lessonGoal: 40,

  // Elo rating. A clean solve is a win against the puzzle's Lichess rating,
  // anything else is a loss. k = 20 gives ±10 against a puzzle of equal rating.
  rating: { start: 100, k: 20, floor: 0 },

  // Puzzle picking inside a volume (core/puzzle-source.js):
  // don't repeat any of the last N puzzles while there is a choice.
  avoidRecent: 15,
  // Rating window for picking: puzzles rated within [x + low, x + high] (x = player's
  // rating) are picked most often; each `step` further out halves the chance;
  // more than maxSteps steps out → not picked at all.
  // Now: target x-200..x; x-400..x-200 and x..x+200 → ½; x-600..x-400 and x+200..x+400 → ¼.
  ratingWindow: { low: -200, high: 100, step: 150, maxSteps: 2 },
  // The main Solve (all books, core/puzzle-source.js → pickLesson): the normal flow — puzzles by the level from
  // every book that is not switched off — has the weight `main` (each player may set their own, 0…max: ✏️ →
  // player.bookFlow); each book marked «more often» on its page — the weight `priority` (a puzzle from it at random).
  // 4 books marked: the normal flow ½, each book ⅛. The weight 0 — only the marked books (none marked — the normal
  // flow all the same). A book switched off is never in a lesson (it is still solved from its page).
  bookPick: { main: 4, priority: 1, max: 10 },

  // Pause after a wrong move: the board greys out and an hourglass counts down,
  // so the child thinks instead of clicking again. k-th mistake → k × pauseSec seconds.
  // No pause after the last mistake (arrows come instead). Default per player;
  // each player can change it in their profile (pauseOptions are the choices).
  mistakePauseSec: 3,
  pauseOptions: [0, 3, 5, 7, 10],

  // Openings (the "Openings" button, data/openings.js): lives per run; points for the
  // main line (only while lives are left) and, at the end, perLife for each life left —
  // or tourBonus when the lives were all spent and the arrows led the way.
  // Best case 3 + 5 × 2 = 13. A mistake gives one think-pause of the player's pauseSec.
  // Replaying an opening within windowHours gives only the points not earned yet in
  // that window (best 7 so far, now 11 → +4); after windowHours the full points again.
  openings: { lives: 5, mainLine: 3, sideLine: 1, perLife: 2, tourBonus: 2, windowHours: 12 },

  // Games against Maia (app/game.js, game/game-controller.js, game/engines.js). Maia-3 plays as a human of the
  // level chosen for the game (min…max by step, Lichess rating; by default the child's own — the rapid that the
  // puzzle rating means, game/levels.js), picking her move at random by how often such players make it; she waits
  // at least maiaMs. After each move of the child: how often players of the child's level make it, and
  // Stockfish's balance (sfDepth plies or sfMs, whichever first). A move is marked ?! / ? / ?? when the child's
  // winning chances (−1…1, as on Lichess) fell by `marks` or more. Each mistake the analysis finds — checked deeper:
  // its moves side by side, sfDeepDepth plies or sfDeepMs (level/mistakes.js 2c, engines.js deep).
  // rating: the child's game rating (Elo against Maia's level): from start, K as FIDE's for children, never below floor
  game: { min: 600, max: 2600, step: 50, rating: { start: 600, k: 40, floor: 100 }, maiaMs: 700, sfDepth: 14, sfMs: 1500, sfDeepDepth: 30, sfDeepMs: 2000, appealMs: 5000, marks: { '?!': 0.1, '?': 0.2, '??': 0.3 } },

  // Opening cards inside a lesson (game/drill.js). Each player chooses how often a lesson gives an
  // opening card instead of a puzzle (%): shares[i] with the names in i18n → drillShares.
  // Every move of ours in a checked opening has a level. A card is one move to learn (the target):
  // the card starts at the start position, the moves on the way are played — ours that are learned
  // (maxLevel…greenLevel−1) by the child (+1 level each), ours at greenLevel by themselves; reaching the
  // target gives +points. The target: level 0 — shown with an arrow (→ 1); level 1–2 — right or another
  // good move +points and +1 level, a mistake −1 level. A mistake on the way: the arrow, then the card
  // ends (that move −1 level). A move can be learned once all our moves before it are learned.
  // Which red move a card asks: by weight 1 + the moves of ours behind it (game/drill.js) — the trunk first.
  // Green moves (greenLevel and up) are still asked now and then, like yellow ones: level L with the
  // chance 1 / askBase^(L − greenLevel + 1) (5 — 1/3, 6 — 1/9, 7 — 1/27 …); right → +1 level (up to
  // topLevel), a mistake → back to greenLevel − 1 (yellow). From darkLevel they are played on the way
  // fastSpeed times faster.
  drill: { shares: [0, 20, 28, 36, 50, 100], defaultShare: 0, maxLevel: 3, greenLevel: 5, darkLevel: 7, topLevel: 20,
    askBase: 3, fastSpeed: 3, points: 1 },

  soundOnByDefault: true,
  storageKey: 'chesswisecat.v1',
  legacyStorageKeys: ['shakhmatyata.v2'],   // names and avatars are carried over from these
};
