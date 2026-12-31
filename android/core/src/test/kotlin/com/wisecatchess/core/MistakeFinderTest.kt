package com.wisecatchess.core

import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.int
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import kotlin.math.abs
import kotlin.math.max

/** The analysis of a game as the site's (level/mistakes.js — fixtures/analysis.json, made by the site's own code with
 *  the same made-up engines as below, tools/export-fixtures.js): the mistakes with their themes, good answers and
 *  «up», the good moves, the tricky ones, a position looked into. */
class MistakeFinderTest {
    private val fx by lazy { Json.parseToJsonElement(javaClass.getResource("/fixtures/analysis.json")!!.readText()).jsonObject }
    private val out = Json { encodeDefaults = false; explicitNulls = false }

    private fun hash(s: String): Int { var h = 0L; for (ch in s) h = (h * 31 + ch.code) % 1000003; return h.toInt() }
    private val VAL = mapOf('p' to 100, 'n' to 300, 'b' to 300, 'r' to 500, 'q' to 900, 'k' to 0)
    private fun byUci(st: Position) = Chess.legal(st).map { it.uci to it }.sortedBy { it.first }
    private fun matW(st: Position) = st.board.sumOf { pc -> if (pc == EMPTY) 0 else VAL.getValue(pc.lowercaseChar()) * (if (pc.isUpperCase()) 1 else -1) }
    private fun takes(st: Position, m: Move): Int = (if (m.flag == 'e') 'p' else st.board[m.to]).let { if (it == EMPTY) 0 else VAL.getValue(it.lowercaseChar()) }

    /** The made-up engines of tools/export-fixtures.js (analysis.json). */
    private inner class Fake : MistakeFinder.Engines {
        var asks = 0
        override suspend fun sf(fen: String): SfResult {
            asks++
            val st = Chess.parseFEN(fen)
            Sf.terminal(st)?.let { return it }
            val legal = byUci(st); val h = hash(fen)
            var best: String? = null; var bestV = 0
            for ((u, m) in legal) {
                if (Chess.status(Chess.make(st, m)) == Status.MATE) return SfResult(SfScore(mate = 1, win = st.turn), u)
                val v = takes(st, m)
                if (v > bestV) { bestV = v; best = u }
            }
            if (best == null) best = legal[h % legal.size].first
            return SfResult(SfScore(cp = matW(st) + (if (st.turn == 'w') 1 else -1) * bestV + h % 41 - 20), best)
        }
        override suspend fun maia(batch: List<MistakeFinder.Ask>): List<List<Pair<String, Double>>> = batch.map { q ->
            val st = Chess.parseFEN(q.fen)
            val w = byUci(st).map { (u, m) ->
                val d = (q.selfElo - (700 + hash(q.fen + u) % 1600)) / 350.0
                val v = takes(st, m)
                u to (0.02 + StrictMath.exp(-(d * d)) + 0.001 * (q.prior.size + q.oppoElo % 7) + (if (v > 0) 1 + v / 100.0 else 0.0))
            }
            var t = 0.0; for ((_, v) in w) t += v
            w.map { (u, v) -> u to v / t }.sortedByDescending { it.second }
        }
        /** The made-up deeper Stockfish (v156): the made-up judgement after each move, a centipawn one moved by the hash ±40. */
        override suspend fun deep(fen: String, ucis: List<String>): Map<String, SfScore> {
            val st = Chess.parseFEN(fen)
            return ucis.associateWith { u ->
                val sc = sf(Chess.toFEN(Chess.make(st, Chess.findMove(st, u)!!))).score
                if (sc.mate != null) sc else SfScore(cp = sc.cp!! + hash("$fen|$u") % 81 - 40)
            }
        }
        /** The made-up two best (v161): the made-up Stockfish's move, then the first other legal one, 0…199 worse by the hash. */
        override suspend fun top(fen: String): List<Pair<String, SfScore>> {
            val st = Chess.parseFEN(fen); val legal = byUci(st)
            if (legal.size < 2) return emptyList()
            val r = sf(fen); val s = if (st.turn == 'w') 1 else -1; val best = r.best ?: legal[0].first
            val second = legal.first { it.first != best }.first
            return listOf(best to r.score, second to SfScore(cp = (if (r.score.mate != null) matW(st) else r.score.cp!!) - s * (hash("$fen|top") % 200)))
        }
    }

    @Test fun mistakesGoodAndTrickyAsTheSite() = runBlocking {
        for (r in fx.getValue("runs").jsonArray) {
            val o = r.jsonObject
            val moves = o.getValue("moves").jsonArray.map { it.jsonPrimitive.content }
            val colour = o.getValue("colour").jsonPrimitive.content[0]; val level = o.getValue("level").jsonPrimitive.int
            val oppo = o.getValue("oppo").jsonPrimitive.intOrNull
            val plies = MistakeFinder.pliesOf(moves)
            val e = Fake(); val what = "$colour $level (${moves.size} plies)"
            var last = -1.0
            // the tricky moves first: no mistakes, those (v156)
            val tr = MistakeFinder.findTricky(e, plies, colour, level, oppo)
            same("$what: tricky", o.getValue("tr"), out.encodeToJsonElement(tr))
            val x = MistakeFinder.findMistakes(e, plies, colour, level, oppo, tr.map { it.ply }.toSet()) { f -> assertTrue("$what: progress $f", f in 0.0..1.0); last = f }
            assertEquals("$what: done", 1.0, last, 0.0)
            assertTrue("$what: no tricky move a mistake", x.none { m -> tr.any { it.ply == m.ply } })
            same("$what: mistakes", o.getValue("x"), out.encodeToJsonElement(x))
            same("$what: good", o.getValue("ok"), out.encodeToJsonElement(MistakeFinder.findGood(e, plies, colour, level, oppo)))
        }
    }

    @Test fun aPositionLookedIntoAsTheSite() = runBlocking {
        for (l in fx.getValue("looks").jsonArray) {
            val o = l.jsonObject
            val got = MistakeFinder.investigate(Fake(), o.getValue("fen").jsonPrimitive.content, o.getValue("prior").jsonArray.map { it.jsonPrimitive.content },
                o.getValue("level").jsonPrimitive.int, o.getValue("played").jsonPrimitive.content)
            same("look ${o.getValue("fen")}", o.getValue("out"), out.encodeToJsonElement(got))
        }
    }

    @Test fun aGamesMistakesIntoTheBookAsTheSite() {
        val b = fx.getValue("book").jsonObject
        val dec = Json { ignoreUnknownKeys = true }
        val p = Player(id = "p1", name = "m").apply { mbook = b.getValue("before") }
        val g = GameRecord(b.getValue("gid").jsonPrimitive.content, m = b.getValue("moves").jsonArray.joinToString(" ") { it.jsonPrimitive.content })
        val x = dec.decodeFromJsonElement(kotlinx.serialization.builtins.ListSerializer(MkFound.serializer()), b.getValue("x"))
        Mistakes.addGame(p, g, x, b.getValue("lv").jsonPrimitive.int, now = b.getValue("now").jsonPrimitive.content.toLong())
        assertEquals(Mistakes.clean(b.getValue("after")), Mistakes.clean(p.mbook))   // the whole book (the aside folders too, v156)
        // the analysis kept as the site keeps it: read back the same
        val rec = GameMistakesRec(GameMistakes.V, 800, mapOf("w" to 800), 5, x, emptyList(), emptyList(), listOf(SfScore(cp = 12), SfScore(mate = 2, win = 'b')))
        val text = GameMistakes.encode(mapOf("p1" to mapOf("g1" to rec)))
        assertEquals(rec, GameMistakes.parse(text)["p1"]!!["g1"])
        assertTrue(GameMistakes.fresh(rec))
        assertEquals(0, GameMistakes.parse("[1,2]").size)
    }

    @Test fun pliesAsTheSite() {
        val p = MistakeFinder.pliesOf(listOf("e2e4", "e7e5", "g1f3", "zz", "b8c6"))
        assertEquals(3, p.size)
        assertEquals(listOf('w', 'b', 'w'), p.map { it.color })
        assertEquals(Chess.START, p[0].fen)
        assertEquals(listOf(Chess.START, p[1].fen), p[2].prior)
        assertEquals(listOf("?", "?", "?!", "?!", "?", "?", "??"), (0..6).map(MistakeFinder::markOf))
    }

    /** The same JSON, numbers within 1e-9 (relative); a missing key, null and false are the same (the site writes them,
     *  the app leaves them out). */
    private fun same(what: String, a: JsonElement, b: JsonElement) {
        fun blank(e: JsonElement?) = e == null || e is JsonNull || (e is JsonPrimitive && !e.isString && e.booleanOrNull == false)
        when {
            a is JsonObject && b is JsonObject -> for (k in a.keys + b.keys) {
                val x = a[k]; val y = b[k]
                if (blank(x) && blank(y)) continue
                if (x == null || y == null) fail("$what.$k: $x ≠ $y")
                same("$what.$k", x!!, y!!)
            }
            a is JsonArray && b is JsonArray -> {
                assertEquals("$what: the size", a.size, b.size)
                a.indices.forEach { same("$what[$it]", a[it], b[it]) }
            }
            a is JsonPrimitive && b is JsonPrimitive && !a.isString && !b.isString && a.doubleOrNull != null && b.doubleOrNull != null -> {
                val x = a.doubleOrNull!!; val y = b.doubleOrNull!!
                if (abs(x - y) > 1e-9 * max(1.0, abs(x))) fail("$what: $x ≠ $y")
            }
            else -> assertEquals(what, a.toString(), b.toString())
        }
    }
}
