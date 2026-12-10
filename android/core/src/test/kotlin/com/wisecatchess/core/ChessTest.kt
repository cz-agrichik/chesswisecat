package com.wisecatchess.core

import kotlinx.serialization.Serializable
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.security.MessageDigest

/** The rules answer exactly as the site's (fixtures/chess.json — tools/export-fixtures.js on the site's chess.js). */
class ChessTest {
    @Serializable private data class Fixture(val fen: String, val toFen: String, val moves: List<String>, val status: String, val after: String)
    @Serializable private data class Perft(val fen: String, val depth: Int, val nodes: Long)
    @Serializable private data class Fixtures(val positions: List<Fixture>, val perft: List<Perft>)

    private val fx: Fixtures by lazy {
        val text = javaClass.getResource("/fixtures/chess.json")!!.readText()
        ContentJson.decodeFromString(Fixtures.serializer(), text)
    }
    private fun hash(s: String) = MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }.take(16)

    @Test fun sameAnswersAsTheSite() {
        assertTrue("fixtures are there", fx.positions.size > 1000)
        for (f in fx.positions) {
            val s = Chess.parseFEN(f.fen)
            assertEquals("FEN of ${f.fen}", f.toFen, s.fen)
            val moves = Chess.legal(s).sortedBy { it.uci }
            assertEquals("moves in ${f.fen}", f.moves, moves.map { it.uci })
            assertEquals("status of ${f.fen}", f.status, Chess.status(s).name.lowercase())
            assertEquals("positions after the moves in ${f.fen}", f.after, hash(moves.joinToString("\n") { Chess.make(s, it).fen }))
        }
    }

    @Test fun perft() {
        fun perft(s: Position, d: Int): Long = if (d == 0) 1 else Chess.legal(s).sumOf { if (d == 1) 1L else perft(Chess.make(s, it), d - 1) }
        for (p in fx.perft) assertEquals("perft ${p.depth} of ${p.fen}", p.nodes, perft(Chess.parseFEN(p.fen), p.depth))
    }

    @Test fun findMoveAndKey() {
        val s = Chess.parseFEN(Chess.START)
        val e4 = Chess.findMove(s, "e2e4")!!
        val after = Chess.make(s, e4)
        assertEquals('d', e4.flag)
        assertEquals("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3", after.key)
        assertEquals(null, Chess.findMove(s, "e2e5"))
        // a promotion without the letter is the queen
        val p = Chess.parseFEN("8/P6k/8/8/8/8/8/K7 w - - 0 1")
        assertEquals('q', Chess.findMove(p, "a7a8")!!.promo)
        assertEquals('n', Chess.findMove(p, "a7a8n")!!.promo)
    }
}
