package com.wisecatchess.core

import kotlin.random.Random

/**
 * Going through a whole opening — the site's OpeningController (game/opening-controller.js) without the timing.
 * Every line of the study, branch by branch (Lines.lines with rnd: the opponent's replies at a fork in a random
 * order, weighted). At the child's move: the main move → right; another good move → no life lost, the arrow shows
 * the main one; any other → a life (a think-pause; the second mistake on the same move — the arrow). No lives left
 * → the arrows lead ("tour"). Points: each line finished with lives left — main 3 / other 1; at the end 2 per life
 * left, or 2 for the tour.
 */
class OpeningRun(val game: Game, rnd: Random = Random.Default, lives: Int = Config.OP_LIVES) {
    val player = game.player
    val lines: List<Line> = Lines.lines(game.start, game.player, rnd)
    val total = lines.sumOf { it.moves.size }
    var lives = lives; private set
    var done = 0; private set
    var tour = false; private set
    var mainBonus = 0; private set
    var linesBonus = 0; private set
    /** The line now (index in lines) and the position in its path. */
    var li = 0; private set
    var pos = 0; private set
    private var cur: Node? = null
    /** The arrow shows the move now. */
    var guide = false; private set
    private var nodeMistakes = 0

    val line: Line get() = lines[li]
    val node: Node? get() = line.path.getOrNull(pos)
    val last: Boolean get() = li + 1 >= lines.size

    /** Where a line starts on the board: the moves before its first new move (the first line: the start position). */
    fun startLine(k: Int) { li = k; pos = line.from }
    /** The nodes to show before line k begins: from the opening's root to where it parts (instantly or one by one). */
    fun lineStartNode(k: Int): Node = if (lines[k].from == 0) game.start else lines[k].path[lines[k].from - 1]

    sealed class Step {
        /** The opponent's move was played. */
        data class Opponent(val node: Node) : Step()
        /** The child is to move (guide — along the arrow). */
        data class YourTurn(val guide: Boolean) : Step()
        /** The line is over: bonus points; last — it was the last one. */
        data class LineDone(val main: Boolean, val bonus: Int, val last: Boolean) : Step()
    }

    /** One step forward (the screen waits between the steps). */
    fun advance(): Step {
        val n = node ?: return lineDone()
        if (n.parent!!.state.turn != player) { pos++; return Step.Opponent(n) }
        if (cur !== n) { cur = n; guide = false; nodeMistakes = 0 }
        return Step.YourTurn(guide)
    }

    sealed class Result {
        /** The main move (guided — along the arrow). */
        data class Right(val node: Node, val guided: Boolean) : Result()
        /** Another good move: a green blink, then the arrow. */
        data class Alt(val node: Node) : Result()
        /** A mistake: lives left; arrow — the move is shown now; tour — the lives are over now. */
        data class Wrong(val lives: Int, val arrow: Boolean, val tour: Boolean) : Result()
        /** Another move while the arrow is shown: no penalty. */
        object GuideWrong : Result()
    }

    fun attempt(m: Move): Result {
        val n = node!!
        if (m.uci == n.uci) { val g = guide; pos++; done++; return Result.Right(n, g) }
        if (guide) return Result.GuideWrong
        Lines.alternatives(n).firstOrNull { it.uci == m.uci }?.let { guide = true; return Result.Alt(it) }
        if (tour) { guide = true; return Result.Wrong(0, arrow = true, tour = false) }
        lives--; nodeMistakes++
        if (lives <= 0) { lives = 0; tour = true; guide = true; return Result.Wrong(0, arrow = true, tour = true) }
        if (nodeMistakes >= 2) { guide = true; return Result.Wrong(lives, arrow = true, tour = false) }
        return Result.Wrong(lives, arrow = false, tour = false)
    }

    private fun lineDone(): Step {
        val main = line.main
        val bonus = if (tour) 0 else if (main) Config.OP_MAIN_LINE else Config.OP_SIDE_LINE
        if (main) mainBonus = bonus else linesBonus += bonus
        return Step.LineDone(main, bonus, last)
    }

    /** The end: points for the main line + the other lines + the lives (or the tour). */
    data class Total(val main: Int, val lines: Int, val end: Int, val total: Int, val lives: Int, val tour: Boolean)
    fun total(): Total {
        val end = if (tour) Config.OP_TOUR_BONUS else Config.OP_PER_LIFE * lives
        return Total(mainBonus, linesBonus, end, mainBonus + linesBonus + end, lives, tour)
    }
}
