package com.wisecatchess.core

/**
 * The history's charts — the site's app/history.js (v110): a week / a month / all time.
 * - [rating] — the rating over the period, a point per puzzle (and per hand-set rating): each the average of the rating
 *   after the last q.avg of them (the ones before the period count too, so the line starts right);
 * - [byLevel] — the period's puzzles by their level (by 100, the easy ones first): ★★ / ★ / 🌱 counts;
 * - [byBook], [bookGroups] — the same by book, the books grouped by their shelf colour (the nearest colour level's hue).
 * Only what the stored history has (Config.HISTORY_MAX entries — «all time» is those). No Android.
 */
object HistoryStats {
    /** How far back, and the moving average of the rating over so many puzzles. */
    enum class Period(val days: Int?, val avg: Int) { WEEK(7, 5), MONTH(30, 25), ALL(null, 100) }

    private const val DAY = 86_400_000L
    fun since(q: Period, now: Long): Long = q.days?.let { now - it * DAY } ?: Long.MIN_VALUE

    data class Pt(val t: Long, val v: Int)
    /** points — oldest first; first — the oldest kept entry's time; short — the kept history begins inside the period
     *  (a month asked, a week stored: say from when). */
    class RatingLine(val points: List<Pt>, val first: Long, val short: Boolean)

    fun rating(h: List<HistoryEntry>, q: Period, now: Long): RatingLine {
        val all = h.filter { it.k == null || it.k == "r" }.asReversed()   // oldest → newest
        val from = since(q, now)
        val pts = ArrayList<Pt>()
        var sum = 0L
        for (i in all.indices) {
            sum += all[i].ratingAfter
            if (i >= q.avg) sum -= all[i - q.avg].ratingAfter
            if (all[i].t >= from) pts += Pt(all[i].t, Math.round(sum.toDouble() / minOf(i + 1, q.avg)).toInt())
        }
        val first = all.firstOrNull()?.t ?: now
        return RatingLine(pts, first, q.days != null && first > from + DAY)
    }

    /** A puzzle's result: 0 — ★★, 1 — ★, 2 — 🌱. */
    fun resultOf(e: HistoryEntry): Int = if (e.s >= Config.POINTS_CLEAN) 0 else if (e.s >= Config.POINTS_WITH_MISTAKES) 1 else 2

    /** The period's puzzles (not openings, games, a hand-set rating). */
    private fun puzzlesIn(h: List<HistoryEntry>, q: Period, now: Long): List<HistoryEntry> { val from = since(q, now); return h.filter { it.k == null && it.t >= from } }

    /** By level: (100, 200, …, the easy ones first) → [★★, ★, 🌱]; a puzzle with no rating is left out. */
    fun byLevel(h: List<HistoryEntry>, q: Period, now: Long): List<Pair<Int, IntArray>> {
        val b = sortedMapOf<Int, IntArray>()
        for (e in puzzlesIn(h, q, now)) { if (e.r == 0) continue; b.getOrPut(Math.floorDiv(e.r, 100) * 100) { IntArray(3) }[resultOf(e)]++ }
        return b.map { it.key to it.value }
    }

    /** By book: the book's id → [★★, ★, 🌱]. */
    fun byBook(h: List<HistoryEntry>, q: Period, now: Long): Map<String, IntArray> {
        val b = LinkedHashMap<String, IntArray>()
        for (e in puzzlesIn(h, q, now)) b.getOrPut(e.v) { IntArray(3) }[resultOf(e)]++
        return b
    }

    /** The books that have counts, by colour level (red … violet), each with its books in the shelf's order. */
    fun bookGroups(books: List<BookMeta>, counts: Map<String, IntArray>): List<Pair<Levels.Level, List<BookMeta>>> {
        val g = Levels.colours.associateWith { ArrayList<BookMeta>() }
        for (b in books) if (b.id in counts) g.getValue(colourLevelOf(b.color)) += b
        return Levels.colours.mapNotNull { c -> g.getValue(c).takeIf { it.isNotEmpty() }?.let { c to it } }
    }

    /** The colour level whose hue is the nearest to this "#RRGGBB" (the first one on a tie). */
    fun colourLevelOf(hex: String): Levels.Level {
        val hv = hue(hex.removePrefix("#").toInt(16))
        return Levels.colours.reduce { a, c -> if (gap(hv, hue(c.colour!!.toInt() and 0xFFFFFF)) < gap(hv, hue(a.colour!!.toInt() and 0xFFFFFF))) c else a }
    }
    private fun gap(a: Double, b: Double): Double { val d = Math.abs(a - b) % 360; return minOf(d, 360 - d) }
    /** The hue of 0xRRGGBB, 0…360 (grey — 0). */
    fun hue(rgb: Int): Double {
        val r = (rgb shr 16 and 255) / 255.0; val g = (rgb shr 8 and 255) / 255.0; val b = (rgb and 255) / 255.0
        val mx = maxOf(r, g, b); val d = mx - minOf(r, g, b)
        if (d == 0.0) return 0.0
        val x = 60 * (if (mx == r) ((g - b) / d) % 6 else if (mx == g) (b - r) / d + 2 else (r - g) / d + 4)
        return if (x < 0) x + 360 else x
    }
}
