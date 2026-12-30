package com.wisecatchess.core

import kotlinx.serialization.Serializable
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The levels answer as the site's game/levels.js (fixtures/chess.json → levels: tools/export-fixtures.js). */
class LevelsTest {
    @Serializable private data class L(val id: String, val at: Double? = null, val colour: String? = null, val piece: String? = null, val num: String? = null, val metal: String? = null)
    @Serializable private data class O(val r: Int, val id: String, val next: String? = null, val phase: String, val toNext: Int? = null, val rapid: Int? = null)
    @Serializable private data class S(val rapid: Int, val round: String, val id: String)
    @Serializable private data class Lv(val list: List<L>, val of: List<O>, val study: List<S>, val game: List<O>)
    @Serializable private data class Fx(val levels: Lv)

    private val fx by lazy { ContentJson.decodeFromString(Fx.serializer(), javaClass.getResource("/fixtures/chess.json")!!.readText()).levels }

    @Test fun theSameLevels() {
        assertEquals(fx.list.map { it.id }, Levels.LEVELS.map { it.id })
        for ((a, b) in fx.list.zip(Levels.LEVELS)) {
            if (a.at != null) assertEquals("at of ${a.id}", a.at, b.at, 1e-9) else assertTrue(b.at.isInfinite())
            assertEquals("colour of ${a.id}", a.colour?.uppercase(), b.colour?.let { "#%06X".format(it and 0xFFFFFF) })
            assertEquals("piece of ${a.id}", a.piece, b.piece?.toString())
            assertEquals("numeral of ${a.id}", a.num, b.num)
            assertEquals("metal of ${a.id}", a.metal, b.metal)
        }
    }

    @Test fun ofAndRapidAsTheSite() {
        assertTrue(fx.of.size > 500)
        for (o in fx.of) {
            val x = Levels.of(o.r)
            assertEquals("level at ${o.r}", o.id, x.level.id)
            assertEquals("next at ${o.r}", o.next, x.next?.id)
            assertEquals("phase at ${o.r}", o.phase, x.phase)
            assertEquals("to next at ${o.r}", o.toNext, x.toNext)
            assertEquals("rapid at ${o.r}", o.rapid, Levels.rapidOf(o.r))
        }
    }

    @Test fun ofGameAsTheSite() {
        assertTrue(fx.game.size > 500)
        for (o in fx.game) {
            val x = Levels.ofGame(o.r)
            assertEquals("game level at ${o.r}", o.id, x.level.id)
            assertEquals("game next at ${o.r}", o.next, x.next?.id)
            assertEquals("game phase at ${o.r}", o.phase, x.phase)
            assertEquals("game to next at ${o.r}", o.toNext, x.toNext)
        }
        // 600 (where everybody starts) — red, 49 to orange; 2600 (Maia's top) — the champion, no next
        assertEquals("red", Levels.ofGame(600).level.id); assertEquals(49, Levels.ofGame(600).toNext)
        assertEquals("c", Levels.ofGame(2600).level.id); assertEquals(null, Levels.ofGame(2600).toNext)
    }

    @Test fun forStudyAsTheSite() {
        for (s in fx.study) assertEquals("study ${s.rapid} ${s.round}", s.id, Levels.forStudy(s.rapid, s.round).id)
        // the catalog's: 1000 down — blue, 1000 up — violet, 1200 down — the pawn, 2000 — king II
        assertEquals("blue", Levels.forStudy(1000, "down").id)
        assertEquals("violet", Levels.forStudy(1000, "up").id)
        assertEquals("p", Levels.forStudy(1200, "down").id)
        assertEquals("k", Levels.forStudy(2000, null).id)
    }
}
