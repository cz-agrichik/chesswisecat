package com.wisecatchess.core

/** The numbers of the game — the same as the site's src/config.js (change both together). */
object Config {
    /** Tries per puzzle: mistakes 1…(tries−1) are forgiven (1 point); the last one turns on the arrows (0 points). */
    const val TRIES = 3
    const val POINTS_CLEAN = 2
    const val POINTS_WITH_MISTAKES = 1
    const val POINTS_SHOWN = 0
    /** One lesson = this many points. */
    const val LESSON_GOAL = 40
    /** Elo: a clean solve is a win against the puzzle's Lichess rating, anything else a loss. */
    const val RATING_START = 100
    const val RATING_K = 20
    const val RATING_FLOOR = 0
    /** Don't repeat any of the last N puzzles while there is a choice. */
    const val AVOID_RECENT = 15
    /** The books in a lesson (the main Solve; the site's CONFIG.bookPick, v114/v115): the normal flow — puzzles by the
     *  level from every book not switched off — weighs FLOW (each player may set their own 0…FLOW_MAX: Player.bookFlow),
     *  each book marked «more often» — PRIORITY (a puzzle from it at random). 4 books marked: the flow ½, each ⅛. */
    const val BOOK_FLOW = 4
    const val BOOK_PRIORITY = 1
    const val BOOK_FLOW_MAX = 10
    /** Picking by rating: [x + LOW, x + HIGH] most often, each STEP further out halves the chance, beyond MAX_STEPS — never. */
    const val WINDOW_LOW = -200
    const val WINDOW_HIGH = 100
    const val WINDOW_STEP = 150
    const val WINDOW_MAX_STEPS = 2
    /** The think-pause after the k-th mistake: k × pauseSec seconds (the player's setting). */
    const val MISTAKE_PAUSE_SEC = 3
    /** History entries kept per player — the site's Progress.HISTORY_MAX (1500 since v96: puzzles, openings, games). */
    const val HISTORY_MAX = 1500
    const val RECENT_MAX = 40

    /** Going through a whole opening: lives; points for the main line / each other line (while lives are left);
     *  at the end per life left, or the tour bonus when the arrows led; replaying within WINDOW_HOURS gives only
     *  the points not earned yet in that window. */
    const val OP_LIVES = 5
    const val OP_MAIN_LINE = 3
    const val OP_SIDE_LINE = 1
    const val OP_PER_LIFE = 2
    const val OP_TOUR_BONUS = 2
    const val OP_WINDOW_HOURS = 12

    /** The game rating (the site's CONFIG.game.rating, v124): Elo by the games with Maia started with «Играть» —
     *  against Maia's level, K as FIDE's for children, never below FLOOR. Maia's levels: MIN…MAX on STEP. */
    const val GAME_RATING_START = 600
    const val GAME_RATING_K = 40
    const val GAME_RATING_FLOOR = 100
    const val GAME_MIN = 600
    const val GAME_MAX = 2600
    const val GAME_STEP = 50

    /** Opening cards in lessons (game/drill.js): how often (%) a lesson gives one instead of a puzzle — the
     *  player's choice; the levels of a move: learned from MAX_LEVEL, green from GREEN_LEVEL, dark from DARK_LEVEL. */
    val DRILL_SHARES = listOf(0, 20, 28, 36, 50, 100)
    const val DRILL_DEFAULT_SHARE = 0
    const val DRILL_MAX_LEVEL = 3
    const val DRILL_GREEN_LEVEL = 5
    const val DRILL_DARK_LEVEL = 7
    const val DRILL_TOP_LEVEL = 20
    const val DRILL_ASK_BASE = 3.0
    const val DRILL_FAST_SPEED = 3
    const val DRILL_POINTS = 1
}
