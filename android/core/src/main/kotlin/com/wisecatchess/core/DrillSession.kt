package com.wisecatchess.core

import kotlin.math.pow
import kotlin.random.Random

/**
 * One opening card, the rules only — the site's DrillController (game/drill.js) without the timing: the screen
 * calls [next] step by step (and waits between), [toTarget] once the target position is reached, [attempt] for
 * the child's moves. The card starts at the opening's start position; the way to the target is played: the
 * opponent's moves and our green ones by themselves (a green one is asked now and then), our yellow ones by the
 * child. A mistake on the way: the arrow, then the card ends. The target: level 0 — the arrow; otherwise by heart.
 */
class DrillSession(val card: DrillCard, private val pl: Player, private val drill: Drill, private val adult: Boolean, private val rnd: Random = Random.Default) {
    val player: Char = card.g.player
    private val path = card.path
    var position: Position = card.g.start.state; private set
    var lastMove: Move? = card.g.start.move; private set
    private var i = 0
    val okKeys = ArrayList<String>()
    private var played = 0
    var onTarget = false; private set
    /** The arrow is shown now (the target at level 0, after a good-too move, after a mistake). */
    var arrow = false; private set
    private var alt = false
    private var wrong = false
    private var failed = false

    /** The move expected now. */
    val node: Node get() = if (onTarget) card.move else path[i]
    /** The way has moves of ours (then it says "let's walk the known way"). */
    val hasWay: Boolean get() = path.any { it.parent!!.state.turn == player }

    sealed class Step {
        /** A move was played by itself (ours: a green one); fast — a dark green one (fastSpeed times quicker). */
        data class Auto(val ours: Boolean, val fast: Boolean) : Step()
        /** The child is to play a learned move on the way. */
        object RouteTurn : Step()
        /** The target position is on the board; point — the way was played (+points). */
        data class Reached(val point: Boolean) : Step()
    }

    fun next(): Step {
        if (i >= path.size) { onTarget = true; arrow = card.level == 0; return Step.Reached(played > 0) }
        val n = path[i]
        val ours = n.parent!!.state.turn == player
        val lv = if (ours) drill.levelOf(pl, card.g.id, n.parent.state.key) else 0
        // the opponent's move, or our green one — unless this time it is asked (1/3 at 5, 1/9 at 6, …)
        val ask = ours && (lv < Config.DRILL_GREEN_LEVEL || rnd.nextDouble() < Config.DRILL_ASK_BASE.pow(-(lv - Config.DRILL_GREEN_LEVEL + 1).toDouble()))
        if (!ask) { play(n); i++; return Step.Auto(ours, ours && lv >= Config.DRILL_DARK_LEVEL) }
        arrow = false; alt = false
        return Step.RouteTurn
    }

    sealed class Result {
        /** Right on the way: go on with [next]. */
        object RouteOk : Result()
        /** Another good move: a green blink, then the arrow shows the one we learn. */
        object Alt : Result()
        /** A mistake (route — on the way): a think-pause, then the arrow. */
        data class Wrong(val route: Boolean) : Result()
        /** The card is over. */
        data class Done(val result: Progress.DrillResult) : Result()
    }

    fun attempt(m: Move): Result {
        val n = node
        if (m.uci == n.uci) {
            play(n)
            if (onTarget) return Result.Done(Progress.DrillResult(
                if (card.level == 0) "shown" else if (wrong) "wrong" else if (alt) "alt" else "clean", okKeys.toList(), null, played > 0))
            if (failed) return Result.Done(Progress.DrillResult("route-fail", okKeys.toList(), n, false))   // the arrow move after a mistake on the way
            if (!alt) okKeys += n.parent!!.state.key
            played++; i++
            return Result.RouteOk
        }
        val good = drill.accepted(pl, adult, n.parent!!.state)
        if (!arrow && m.uci in good) { alt = true; arrow = true; return Result.Alt }
        if (!arrow) { arrow = true; if (onTarget) wrong = true else failed = true }
        return Result.Wrong(!onTarget)
    }

    private fun play(n: Node) { position = n.state; lastMove = n.move }
}
