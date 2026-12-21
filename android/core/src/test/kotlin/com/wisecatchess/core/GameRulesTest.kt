package com.wisecatchess.core

import kotlinx.serialization.Serializable
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** A game's rules as the site's GameController answers them (fixtures/chess.json → gameRules). */
class GameRulesTest {
    @Serializable private data class Ply(val uci: String, val san: String, val key: String, val over: String? = null, val all: List<List<String>>? = null)
    @Serializable private data class Spec(val fen: String, val key: String, val over: String? = null, val all: List<List<String>>)
    @Serializable private data class Rules(val games: List<List<Ply>>, val special: List<Spec>)
    @Serializable private data class Fx(val gameRules: Rules)

    private val fx by lazy { ContentJson.decodeFromString(Fx.serializer(), javaClass.getResource("/fixtures/chess.json")!!.readText()).gameRules }
    private fun over(o: GameRules.Outcome?) = o?.let { (it.winner ?: '-') + ":" + it.reason }

    @Test fun randomGamesAsTheSite() {
        var n = 0
        for ((gi, plies) in fx.games.withIndex()) {
            var s = Chess.parseFEN(Chess.START)
            val states = arrayListOf(s); val keys = arrayListOf(GameRules.key(s))
            for ((i, p) in plies.withIndex()) {
                val w = "game $gi ply $i"
                p.all?.let { all ->
                    val mine = Chess.legal(s).associate { it.uci to GameRules.san(s, it) }
                    assertEquals("$w: every legal move's SAN", all.associate { it[0] to it[1] }, mine)
                    n += all.size
                }
                val m = Chess.findMove(s, p.uci)
                assertNotNull("$w: ${p.uci}", m)
                assertEquals(w, p.san, GameRules.san(s, m!!))
                s = Chess.make(s, m); states += s; keys += GameRules.key(s)
                assertEquals("$w key", p.key, keys.last())
                assertEquals("$w over", p.over, over(GameRules.outcome(states, keys)))
            }
        }
        assertTrue("many moves checked: $n", n > 3000)
        // the repetition and the quick mate are there
        assertEquals("-:repetition", fx.games[fx.games.size - 2].last().over)
        assertEquals("b:mate", fx.games.last().last().over)
    }

    @Test fun specialPositionsAsTheSite() {
        for (sp in fx.special) {
            val s = Chess.parseFEN(sp.fen)
            assertEquals("${sp.fen} key", sp.key, GameRules.key(s))
            assertEquals("${sp.fen} over", sp.over, over(GameRules.outcome(listOf(s), listOf(GameRules.key(s)))))
            assertEquals("${sp.fen} SAN", sp.all.associate { it[0] to it[1] }, Chess.legal(s).associate { it.uci to GameRules.san(s, it) })
        }
    }

    @Test fun aLineFromMoves() {
        val l = GameRules.line("e2e4 e7e5 g1f3 zz b8c6".split(' '))
        assertEquals(3, l.moves.size)   // an illegal move ends it
        assertEquals(4, l.states.size)
        assertEquals("rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -", l.keys.last())
    }
}
