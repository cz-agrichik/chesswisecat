package com.wisecatchess.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs
import kotlin.math.exp

/** The level by a game as the site's level/search.js counts it (fixtures/levelsearch.json: tools/export-fixtures.js —
 *  the same made-up Maia here and there). */
class LevelSearchTest {
    @Serializable private data class FxPly(val ply: Int, val color: String, val fen: String, val prior: Int, val uci: String)
    @Serializable private data class FxGame(
        val moves: String, val c: String, val e: Int, val me: Int, val oppo: Map<String, Int>, val plies: List<FxPly>,
        val res: Map<String, LevelSearch.Side>, val asked: Int, val tried: Map<String, List<Int>>,
    )
    @Serializable private data class Fx(val grid: List<Int>, val games: List<FxGame>, val short: Map<String, LevelSearch.Side>, val total: JsonObject, val totalOf: Int)

    private val fx by lazy { ContentJson.decodeFromString(Fx.serializer(), javaClass.getResource("/fixtures/levelsearch.json")!!.readText()) }

    private fun hash(s: String): Int { var h = 0L; for (ch in s) h = (h * 31 + ch.code) % 1000003; return h.toInt() }
    /** The made-up Maia of the fixture: each legal move's share — a bump around a level of its own. */
    private fun share(fen: String, u: String, self: Int, oppo: Int): Double {
        val d = (self - (700 + hash(fen + u) % 1600)) / 350.0
        return (0.02 + 0.9 * exp(-(d * d))) * (0.9 + (oppo % 200) / 2000.0)
    }
    private var asked = 0
    private val predict = LevelSearch.Predict { batch ->
        asked += batch.size
        batch.map { q -> val s = q.positions.last(); val fen = Chess.toFEN(s); Chess.legal(s).associate { m -> m.uci to share(fen, m.uci, q.selfElo, q.oppoElo) } }
    }

    private fun near(w: String, a: List<Double>?, b: List<Double>?) {
        assertEquals("$w size", a?.size, b?.size)
        a?.indices?.forEach { assertTrue("$w [$it] ${a[it]} vs ${b!![it]}", abs(a[it] - b[it]) <= 0.0011) }
    }
    private fun same(w: String, want: LevelSearch.Side, got: LevelSearch.Side) {
        assertEquals("$w n", want.n, got.n); assertEquals("$w best", want.best, got.best)
        assertEquals("$w lo", want.lo, got.lo); assertEquals("$w hi", want.hi, got.hi)
        near("$w grid", want.grid, got.grid)
    }

    @Test fun theGrid() = assertEquals(fx.grid, LevelSearch.GRID.toList())

    @Test fun thePliesAsTheSite() {
        for (g in fx.games) {
            val plies = LevelSearch.pliesOf(GameRecord("gx", 0, 0, g.c, g.e, g.me, g.moves))
            assertEquals(g.plies.size, plies.size)
            g.plies.zip(plies).forEach { (w, p) ->
                assertEquals(w.ply, p.ply); assertEquals(w.color[0], p.color); assertEquals(w.uci, p.uci)
                assertEquals("ply ${w.ply}", w.fen, Chess.toFEN(p.positions.last()))
                assertEquals("ply ${w.ply}", w.prior, p.positions.size - 1)
            }
        }
    }

    @Test fun theLevelOfAGameAsTheSite() {
        for ((gi, g) in fx.games.withIndex()) {
            val plies = LevelSearch.pliesOf(GameRecord("gx", 0, 0, g.c, g.e, g.me, g.moves))
            val oppo = g.oppo.mapKeys { it.key[0] }
            asked = 0
            var chunks = 0
            val res = LevelSearch.levelOfGame(predict, plies, oppo, onChunk = { chunks += it })
            assertEquals("game $gi: positions asked", g.asked, asked)
            assertEquals("game $gi: chunks counted", g.asked, chunks)
            for (c in listOf('w', 'b')) same("game $gi $c", g.res.getValue(c.toString()), res.getValue(c))
            // the levels tried, side by side
            val f = LevelSearch.search(predict, plies.filter { it.ply >= LevelSearch.SKIP }, { LevelSearch.COARSE }, { c, _ -> oppo.getValue(c) })
            for (c in listOf('w', 'b')) assertEquals("game $gi $c tried", g.tried.getValue(c.toString()), f.s.getValue(c).keys.sorted())
        }
        // a short game: one side has no plies counted
        val short = LevelSearch.levelOfGame(predict, LevelSearch.pliesOf(GameRecord("gx", 0, 0, m = "e2e4 e7e5 g1f3 b8c6 f1c4")), mapOf('w' to 900, 'b' to 900))
        same("short w", fx.short.getValue("w"), short.getValue('w'))
        assertEquals(LevelSearch.Side(0), short.getValue('b'))
    }

    @Test fun allTheGamesAddedUp() {
        val grids = fx.games.flatMap { g -> listOf("w", "b").mapNotNull { c -> g.res.getValue(c).takeIf { it.n > 0 }?.grid } }
        assertEquals(fx.totalOf, grids.size)
        val v = LevelSearch.total(grids)
        assertEquals(fx.total["best"]!!.jsonPrimitive.int, v.best)
        assertEquals(fx.total["lo"]!!.jsonPrimitive.int, v.lo)
        assertEquals(fx.total["hi"]!!.jsonPrimitive.int, v.hi)
    }

    @Test fun keptOnTheDevice() {
        // the site's localStorage shape: { playerId: { gameId: { w, b, c, t } } }, a side with no plies — { n: 0 }
        val g = fx.games[0]
        val rec = GameLevel(g.res.getValue("w"), LevelSearch.Side(0), "w", 1234L)
        val text = GameLevels.encode(mapOf("p1" to mapOf("gaaa1" to rec)))
        assertTrue(text, text.contains("\"b\":{\"n\":0}"))
        val back = GameLevels.parse(text)
        assertEquals(rec, back["p1"]!!["gaaa1"])
        assertTrue(GameLevels.parse("not json").isEmpty())
        assertTrue(GameLevels.parse(null).isEmpty())
        // the child's level by the games still in the list
        val p = Player(id = "p1", name = "Тёма").apply { games = mutableListOf(GameRecord("gaaa1", 1, 2, "w", 800, 1050, g.moves, "win", "mate")) }
        val all = GameLevels.all(p, back["p1"])!!
        assertEquals(g.res.getValue("w").best, all.v.best); assertEquals(1, all.games); assertEquals(g.res.getValue("w").n, all.plies)
        p.games = null
        assertNull(GameLevels.all(p, back["p1"]))
    }
}
