package com.wisecatchess.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.random.Random

/** The books in a lesson of all the books (the site's PuzzleSource.pickLesson, v114/v115): a book switched off — never;
 *  each book marked «more often» — its weight 1 beside the normal flow's (4, or the player's own 0…10), a puzzle from it
 *  at random; the flow — the books not off (all, when every one is off). The same numbers as the site's
 *  tests/book-modes.test.js. */
class BooksTest {
    private fun book(id: String, n: Int) = id to (0 until n).map { Puzzle("$id-$it", "8/8/8/8/8/8/8/K6k w - - 0 1", listOf("a1a2", "h1h2"), 600) }
    private val books = listOf(book("b1", 30), book("b2", 30), book("b3", 30), book("b4", 30), book("b5", 30))
    private fun player(marks: Map<String, String>, flow: Int = Config.BOOK_FLOW) =
        Player(id = "p1", name = "Тёма", rating = 600).apply { books = marks.toMutableMap(); bookFlow = flow }

    /** How often each book gives a lesson's puzzle, in n picks. */
    private fun counts(p: Player, n: Int = 8000, rnd: Random = Random(7)): Map<String, Int> {
        val out = HashMap<String, Int>()
        repeat(n) { val (_, b) = PuzzlePicker.pickLesson(books, p, rnd)!!; out[b] = (out[b] ?: 0) + 1 }
        return out
    }

    @Test fun offNeverMoreOften() {
        // b1 off, b2 and b3 more often: each ⭐ book — 1 / (4 + 2) of its own, and a fifth of the flow's 4/6 (b2…b5)
        val p = player(mapOf("b1" to "off", "b2" to "p", "b3" to "p"))
        val c = counts(p, 12000)
        assertEquals(null, c["b1"])
        val share = PuzzlePicker.moreShare(p, 2)
        assertEquals(1.0 / 6, share, 1e-12)
        val flowEach = (1 - 2 * share) / 4
        for ((b, want) in listOf("b2" to share + flowEach, "b3" to share + flowEach, "b4" to flowEach, "b5" to flowEach))
            assertEquals(b, want, (c[b] ?: 0) / 12000.0, 0.02)
        assertEquals(4.0 / 6, PuzzlePicker.flowShare(p, 2), 1e-12)
    }

    @Test fun fourMarkedHalfTheFlow() {
        val p = player(mapOf("b1" to "p", "b2" to "p", "b3" to "p", "b4" to "p"))
        assertEquals(0.125, PuzzlePicker.moreShare(p, 4), 1e-12)
        assertEquals(0.5, PuzzlePicker.flowShare(p, 4), 1e-12)
        val c = counts(p)
        assertEquals(0.5 / 5, (c["b5"] ?: 0) / 8000.0, 0.02)   // b5 only by the flow: a fifth of a half
    }

    @Test fun theFlowsWeight() {
        // 0 — only the ⭐ books (none — the flow all the same); 10 and one ⭐ book — 10/11 and 1/11
        val zero = player(mapOf("b1" to "p", "b3" to "p"), flow = 0)
        val c = counts(zero, 3000)
        assertEquals(setOf("b1", "b3"), c.keys)
        assertNotNull(PuzzlePicker.pickLesson(books, player(emptyMap(), flow = 0), Random(1)))
        val ten = player(mapOf("b1" to "p"), flow = 10)
        assertEquals(1.0 / 11, PuzzlePicker.moreShare(ten, 1), 1e-12)
        assertEquals(10.0 / 11, PuzzlePicker.flowShare(ten, 1), 1e-12)
        // a weight out of range — the default
        assertEquals(Config.BOOK_FLOW, PuzzlePicker.flowWeight(player(emptyMap(), flow = 11)))
    }

    @Test fun allOffAllBooks() {
        val p = player(books.associate { it.first to "off" })
        assertEquals(5, counts(p, 3000).size)
    }

    @Test fun modesKept() {
        val p = player(emptyMap())
        Progress.setBookMode(p, "b1", "p", now = 5L); Progress.setBookMode(p, "b2", "off", now = 6L); Progress.setBookMode(p, "b3", "maybe", now = 7L)
        assertEquals(mapOf("b1" to "p", "b2" to "off"), p.books)
        assertEquals("p", Progress.bookMode(p, "b1")); assertEquals(null, Progress.bookMode(p, "b3"))
        Progress.setBookMode(p, "b1", null); assertEquals(mapOf("b2" to "off"), p.books)
        // written for the account and read back: the same
        val f = Family(mutableListOf(p.apply { bookFlow = 7 }), "p1")
        val back = familyFromAccount(familyToAccount(f, null)).players[0]
        assertEquals(p.books, back.books); assertEquals(7, back.bookFlow)
        assertTrue(PuzzlePicker.moreCount(books.map { it.first }, back) == 0)
    }
}
