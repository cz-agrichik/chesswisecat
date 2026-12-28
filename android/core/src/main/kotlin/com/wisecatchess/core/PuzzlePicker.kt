package com.wisecatchess.core

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.pow
import kotlin.random.Random

/** Which puzzle comes next — the site's core/puzzle-source.js (pickNext, ratingWeight; a lesson of all the books —
 *  pickLesson, with the books marked «more often» / switched off: lessonBooks, flowWeight, moreShare, flowShare). */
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

    /** A puzzle at random (the last AVOID_RECENT skipped while there is a choice) — a book marked «more often». */
    fun pickRandom(all: List<Puzzle>, p: Player, rnd: Random = Random.Default): Puzzle? {
        if (all.isEmpty()) return null
        val recent = p.recent.take(min(Config.AVOID_RECENT, all.size - 1)).toSet()
        val src = all.filter { it.id !in recent }.ifEmpty { all }
        return src[rnd.nextInt(src.size)]
    }

    /** The books of a lesson (the site's lessonBooks): the normal flow — the books not switched off (all of them when
     *  every one is off) — and the books marked «more often» among them. A book: its id and puzzles. */
    fun lessonBooks(books: List<Pair<String, List<Puzzle>>>, p: Player): Pair<List<Pair<String, List<Puzzle>>>, List<Pair<String, List<Puzzle>>>> {
        val on = books.filter { p.books[it.first] != "off" }
        return on.ifEmpty { books } to on.filter { p.books[it.first] == "p" }
    }
    /** The weight of the normal flow: the player's own (0…max), else the default. */
    fun flowWeight(p: Player): Int = p.bookFlow.takeIf { it in 0..Config.BOOK_FLOW_MAX } ?: Config.BOOK_FLOW
    /** The chance of a lesson's puzzle coming from each book marked «more often» (n of them), 0…1. */
    fun moreShare(p: Player, n: Int): Double =
        if (n > 0) Config.BOOK_PRIORITY.toDouble() / (flowWeight(p) + n * Config.BOOK_PRIORITY) else 0.0
    /** The chance of it coming from the normal flow (no book marked — 1). */
    fun flowShare(p: Player, n: Int): Double = if (n > 0) 1 - n * moreShare(p, n) else 1.0
    /** How many books of these the player marked «more often» (and not off — the same thing: a book has one mode). */
    fun moreCount(books: List<String>, p: Player): Int = books.count { p.books[it] == "p" }

    /** The next puzzle of a lesson of all the books (the site's pickLesson) and the book it came from: the normal flow
     *  (pickNext over the books not switched off, a puzzle in two books — once, with the first) with the player's
     *  weight, or one of the books marked «more often» (each Config.BOOK_PRIORITY) — a puzzle from it at random. The
     *  weight 0 and no book marked — the normal flow all the same. */
    fun pickLesson(books: List<Pair<String, List<Puzzle>>>, p: Player, rnd: Random = Random.Default): Pair<Puzzle, String>? {
        val (flowBooks, more) = lessonBooks(books, p)
        val bookOf = LinkedHashMap<String, String>()
        val flow = ArrayList<Puzzle>()
        for ((id, zs) in flowBooks) for (z in zs) if (bookOf.putIfAbsent(z.id, id) == null) flow += z
        val ways: List<Pair<Double, Pair<String, List<Puzzle>>?>> =
            listOf(flowWeight(p).toDouble() to null) + more.map { Config.BOOK_PRIORITY.toDouble() to it }
        val way = weightedPick(ways, { it.first }, rnd) ?: ways[0]
        val book = way.second
        val got = if (book == null) pickNext(flow, p, rnd)?.let { it to bookOf.getValue(it.id) }
            else pickRandom(book.second, p, rnd)?.let { it to book.first }
        return got ?: pickNext(flow, p, rnd)?.let { it to bookOf.getValue(it.id) }
    }

    private fun min(a: Int, b: Int) = if (a < b) a else b
}
