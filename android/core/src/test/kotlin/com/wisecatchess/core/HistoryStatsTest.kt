package com.wisecatchess.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The history's charts as the site's app/history.js (v110) counts them. */
class HistoryStatsTest {
    private val now = 1_800_000_000_000L
    private val day = 86_400_000L
    private fun pz(daysAgo: Double, R: Int = 300, s: Int = 2, r: Int = 500, book: String = "fork", k: String? = null) =
        HistoryEntry(t = now - (daysAgo * day).toLong(), id = "z", v = book, r = r, s = s, d = 0, ratingAfter = R, k = k)

    // 10 puzzles a day apart, 9.5 … 0.5 days ago, the rating after them 100, 110, … 190; stored newest first
    private val ten = (0 until 10).map { pz(9.5 - it, 100 + 10 * it) }.reversed()

    @Test fun ratingAWeek() {
        val w = HistoryStats.rating(ten, HistoryStats.Period.WEEK, now)
        // the last 7 days: the 4th puzzle on; each point the average of the last 5 (the earlier ones count too)
        assertEquals(listOf(115, 120, 130, 140, 150, 160, 170), w.points.map { it.v })
        assertFalse("the history began before the week", w.short)
    }

    @Test fun ratingAMonthAndAllTime() {
        val m = HistoryStats.rating(ten, HistoryStats.Period.MONTH, now)
        assertEquals((0 until 10).map { 100 + 5 * it }, m.points.map { it.v })   // the average of all so far (fewer than 25)
        assertTrue("the kept history begins inside the month: say from when", m.short)
        assertEquals(now - (9.5 * day).toLong(), m.first)
        assertFalse(HistoryStats.rating(ten, HistoryStats.Period.ALL, now).short)
        // a hand-set rating is a point too; openings and games are not
        val h = listOf(pz(0.1, 999, k = "d"), pz(0.2, 500, k = "r"), pz(0.3, 999, k = "g")) + ten
        assertEquals(listOf(170, 240), HistoryStats.rating(h, HistoryStats.Period.WEEK, now).points.takeLast(2).map { it.v })   // (150+…+190)/5, (160+…+190+500)/5
    }

    @Test fun byLevelAndByBook() {
        val h = listOf(pz(1.0, r = 450), pz(1.0, r = 480, s = 1), pz(1.0, r = 520, s = 0, book = "pin"), pz(1.0, r = 0), pz(1.0, k = "d"), pz(9.0, r = 900))
        val lv = HistoryStats.byLevel(h, HistoryStats.Period.WEEK, now)
        assertEquals(listOf(400, 500), lv.map { it.first })
        assertEquals(listOf(1, 1, 0), lv[0].second.toList()); assertEquals(listOf(0, 0, 1), lv[1].second.toList())
        val bk = HistoryStats.byBook(h, HistoryStats.Period.WEEK, now)
        assertEquals(listOf(2, 1, 0), bk.getValue("fork").toList()); assertEquals(listOf(0, 0, 1), bk.getValue("pin").toList())
        assertEquals(listOf(1, 0, 0), HistoryStats.byLevel(h, HistoryStats.Period.ALL, now).last().second.toList())   // 900, 9 days ago
    }

    @Test fun booksByTheirShelfColour() {
        for (c in Levels.colours) assertEquals(c.id, HistoryStats.colourLevelOf("#%06X".format(c.colour!! and 0xFFFFFF)).id)
        assertEquals("red", HistoryStats.colourLevelOf("#FF8A7A").id)
        assertEquals("lblue", HistoryStats.colourLevelOf("#72C8F2").id)
        fun book(id: String, color: String) = BookMeta(id, color, mapOf("en" to id), null, "", "", 0, 0)
        val books = listOf(book("a", "#7B3FA6"), book("b", "#E53935"), book("c", "#FF8A7A"), book("d", "#43A047"))
        val g = HistoryStats.bookGroups(books, mapOf("a" to IntArray(3), "b" to IntArray(3), "c" to IntArray(3)))
        assertEquals(listOf("red" to listOf("b", "c"), "violet" to listOf("a")), g.map { (c, bs) -> c.id to bs.map { it.id } })
    }
}
