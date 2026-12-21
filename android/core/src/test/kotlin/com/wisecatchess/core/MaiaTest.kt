package com.wisecatchess.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.sin

/** Maia's encoding and decoding as maia3-js answers them (fixtures/maia.json: tools/export-fixtures.js). */
class MaiaTest {
    @Serializable private data class Case(
        val fen: String, val priorMoves: List<String>, val nonzero: List<Int>, val legal: List<JsonArray>, val k: Int,
        val probs: List<Double>, val value: List<Double>, val wdl: List<Double>,
    )
    @Serializable private data class Sampling(val probs: List<Double>, val r: Double, val i: Int)
    @Serializable private data class Fx(val cases: List<Case>, val sampling: List<Sampling>, val vocab: List<JsonArray>)

    private val fx by lazy { ContentJson.decodeFromString(Fx.serializer(), javaClass.getResource("/fixtures/maia.json")!!.readText()) }

    @Test fun theVocabulary() {
        for (v in fx.vocab) { val i = v[0].jsonPrimitive.content.toInt(); val u = v[1].jsonPrimitive.content; assertEquals(u, Maia.move(i)); assertEquals(i, Maia.index(u)) }
        for (i in 0 until Maia.MOVES) assertEquals("index $i", i, Maia.index(Maia.move(i)))
        assertEquals("e2e4", Maia.mirror("e7e5")); assertEquals("b8a8q", Maia.mirror("b1a1q"))
    }

    @Test fun inputsAndSharesAsMaia3js() {
        assertTrue(fx.cases.size > 100)
        for (c in fx.cases) {
            val positions = if (c.priorMoves.isEmpty()) listOf(Chess.parseFEN(c.fen)) else GameRules.line(c.priorMoves).states
            val w = "${c.fen} after ${c.priorMoves.size}"
            // the same position (the board and the side to move; chess.js writes en passant its own way)
            assertEquals(w, c.fen.split(' ').take(2), positions.last().fen.split(' ').take(2))
            val input = Maia.prepare(positions, 1500, 1500)
            val t = input.tokens
            assertEquals(w, c.nonzero, t.indices.filter { t[it] != 0f })
            assertEquals(w, c.legal.associate { it[0].jsonPrimitive.content to it[1].jsonPrimitive.content.toInt() }, input.legal.associate { it.uci to it.index })
            // the shares over made-up outputs, in maia3-js's order of the legal moves
            val byUci = c.legal.map { it[0].jsonPrimitive.content }.zip(c.probs).toMap()
            val mine = Maia.shares(input.legal, { sin(it * 0.7 + c.k) * 4 })
            for ((i, l) in input.legal.withIndex()) assertEquals("$w ${l.uci}", byUci.getValue(l.uci), mine[i], 1e-12)
            val wdl = Maia.wdl(c.value.toDoubleArray())
            for (i in 0..2) assertEquals(c.wdl[i], wdl[i], 1e-12)
        }
    }

    @Test fun samplingAsMaia3js() {
        for (s in fx.sampling) assertEquals("${s.probs} r=${s.r}", s.i, Maia.sample(s.probs.toDoubleArray(), s.r))
    }

    @Test fun decode() {
        val input = Maia.prepare(listOf(Chess.parseFEN(Chess.START)), 1100)
        val logits = FloatArray(Maia.MOVES) { -5f }
        logits[Maia.index("e2e4")!!] = 3f; logits[Maia.index("d2d4")!!] = 2f
        val v = Maia.decode(input, logits, floatArrayOf(0f, 0f, 0f), r = 0.0)
        assertEquals("e2e4", v.move)                       // r 0 — the most likely
        assertEquals("e2e4", v.moves.keys.first()); assertEquals(1.0, v.moves.values.sum(), 1e-9)
        assertEquals(0.5, v.win, 1e-12)                     // equal logits: win 1/3 + draw 1/3 / 2
        assertEquals(1100L, input.selfElo); assertEquals(5000L, Maia.prepare(listOf(Chess.parseFEN(Chess.START)), 9999).selfElo)
    }
}
