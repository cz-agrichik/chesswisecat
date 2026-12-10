package com.wisecatchess.core

import kotlinx.serialization.Serializable
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.random.Random

/** Rating, points and puzzle picking answer as the site's (fixtures/chess.json: rating, weights). */
class ProgressTest {
    @Serializable private data class Res(val mistakes: Int, val guided: Boolean)
    @Serializable private data class RatingCase(val rating: Int, val puzzle: Int, val result: Res, val after: Int, val points: Int, val win: Boolean)
    @Serializable private data class WeightCase(val player: Int, val puzzle: Int, val w: Double)
    @Serializable private data class Fx(val rating: List<RatingCase>, val weights: List<WeightCase>)

    private val fx by lazy { ContentJson.decodeFromString(Fx.serializer(), javaClass.getResource("/fixtures/chess.json")!!.readText()) }

    @Test fun ratingAsTheSite() {
        for (c in fx.rating) {
            val p = Player(id = "p", name = "T", rating = c.rating, bestRating = c.rating)
            val r = Progress.record(p, Puzzle("z", "8/8/8/8/8/8/8/K6k w - - 0 1", listOf("a1a2", "h1h2"), c.puzzle), "fork",
                PuzzleResult(c.result.mistakes, c.result.guided))
            assertEquals("rating ${c.rating} vs ${c.puzzle} ${c.result}", c.after, p.rating)
            assertEquals(c.points, r.points)
            assertEquals(c.win, r.win)
        }
    }

    @Test fun weightsAsTheSite() {
        for (c in fx.weights) assertEquals("weight ${c.puzzle} for ${c.player}", c.w, PuzzlePicker.ratingWeight(c.puzzle, c.player), 1e-12)
    }

    @Test fun lessonsAndHistory() {
        val p = Player(id = "p", name = "T")
        val z = Puzzle("a", "8/8/8/8/8/8/8/K6k w - - 0 1", listOf("a1a2", "h1h2"), 100)
        var done: Lesson? = null
        repeat(20) { done = Progress.record(p, z, "fork", PuzzleResult(0, false)).lessonDone ?: done }
        assertNotNull("20 clean solves = 40 points = a lesson", done)
        assertEquals(1, p.lessonsDone)
        assertEquals(20, p.history.size)
        assertEquals(listOf("a"), p.recent)
        assertEquals(2, p.best["a"])
    }

    @Test fun picksNewPuzzlesNearTheRating() {
        val p = Player(id = "p", name = "T", rating = 500)
        val list = (0 until 40).map { Puzzle("z$it", "8/8/8/8/8/8/8/K6k w - - 0 1", listOf("a1a2", "h1h2"), 100 + it * 50) }
        val rnd = Random(1)
        repeat(200) {
            val z = PuzzlePicker.pickNext(list, p, rnd)!!
            assertTrue("rating ${z.rating} is within 2 steps of 300…600", z.rating in 0..900)
        }
        p.best["z8"] = 2   // 500 — solved cleanly: new ones come first
        repeat(100) { assertTrue(PuzzlePicker.pickNext(list, p, rnd)!!.id != "z8") }
    }
}
