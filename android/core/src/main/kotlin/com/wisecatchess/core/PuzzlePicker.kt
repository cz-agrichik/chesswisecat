package com.wisecatchess.core

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.pow
import kotlin.random.Random

/** Which puzzle comes next — the site's core/puzzle-source.js (pickNext, ratingWeight). */
object PuzzlePicker {
    /** How likely a puzzle is by its rating vs the player's: in the window → 1, every step further out halves it, beyond → 0. */
    fun ratingWeight(puzzleRating: Int, playerRating: Int): Double {
        val x = playerRating; val r = puzzleRating
        val out = if (r < x + Config.WINDOW_LOW) (x + Config.WINDOW_LOW) - r else if (r > x + Config.WINDOW_HIGH) r - (x + Config.WINDOW_HIGH) else 0
        if (out == 0) return 1.0
        val k = ceil(out.toDouble() / Config.WINDOW_STEP).toInt()
        return if (k > Config.WINDOW_MAX_STEPS) 0.0 else 0.5.pow(k)
    }

    private fun <T> weightedPick(list: List<T>, weightOf: (T) -> Double, rnd: Random): T? {
        val ws = list.map(weightOf); val total = ws.sum()
        if (total <= 0) return null
        var u = rnd.nextDouble() * total
        for (i in list.indices) { u -= ws[i]; if (u < 0) return list[i] }
        return list.last()
    }

    /** Never-seen first, then not solved cleanly, then any; inside — random by ratingWeight; the last AVOID_RECENT
     *  skipped while possible; nothing in the window → the nearest-rated ones. */
    fun pickNext(all: List<Puzzle>, p: Player, rnd: Random = Random.Default): Puzzle? {
        if (all.isEmpty()) return null
        val x = p.pickLevel
        val recent = p.recent.take(min(Config.AVOID_RECENT, all.size - 1)).toSet()
        val pool = all.filter { it.id !in recent }
        val weight = { z: Puzzle -> ratingWeight(z.rating, x) }
        val groups = listOf(
            pool.filter { it.id !in p.best },
            pool.filter { p.best[it.id]?.let { b -> b < Config.POINTS_CLEAN } == true },
            pool,
        )
        for (g in groups) weightedPick(g, weight, rnd)?.let { return it }
        val src = groups.firstOrNull { it.isNotEmpty() } ?: all
        val mid = x + (Config.WINDOW_LOW + Config.WINDOW_HIGH) / 2.0
        val dist = { z: Puzzle -> abs(z.rating - mid) }
        val dmin = src.minOf(dist)
        val near = src.filter { dist(it) - dmin < Config.WINDOW_STEP }
        return near[rnd.nextInt(near.size)]
    }

    private fun min(a: Int, b: Int) = if (a < b) a else b
}
