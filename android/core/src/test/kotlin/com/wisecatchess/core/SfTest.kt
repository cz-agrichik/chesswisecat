package com.wisecatchess.core

import kotlinx.serialization.Serializable
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** How a move is judged by Stockfish, as on the site (level/mistakes.js — fixtures/chess.json sfRules, made by the
 *  site's own code: every pair of judgements for either colour), and what a UCI search says (game/engines.js search). */
class SfTest {
    @Serializable private data class Case(val ref: SfScore, val after: SfScore, val c: Char, val loss: Double, val cls: Int, val goodTo: Double?, val text: String)
    @Serializable private data class Rules(val maxes: List<Double>, val cases: List<Case>, val cpOfDrop: List<List<Double>>)
    @Serializable private data class Fx(val sfRules: Rules)
    private val fx by lazy { ContentJson.decodeFromString(Fx.serializer(), javaClass.getResource("/fixtures/chess.json")!!.readText()).sfRules }

    @Test fun rulesAsTheSite() {
        assertEquals(fx.maxes.size, Sf.MAXES.size)
        fx.maxes.zip(Sf.MAXES).forEach { (a, b) -> assertEquals(a, b, 1e-9) }
        for (x in fx.cases) {
            val what = "${x.ref} → ${x.after} (${x.c})"
            val loss = Sf.lossOf(x.ref, x.after, x.c)
            assertEquals(what, x.loss, loss, 1e-9)
            assertEquals(what, x.cls, Sf.classOf(loss))
            val g = Sf.goodTo(x.cls)
            if (x.goodTo == null) assertNull(what, g) else assertEquals(what, x.goodTo, g!!, 1e-9)
            assertEquals(what, x.text, Sf.lossText(loss))
        }
        for ((d, cp) in fx.cpOfDrop) assertEquals("$d", cp, Sf.cpOfDrop(d), 1e-6)
    }

    @Test fun whatASearchSays() {
        val w = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3"
        val b = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 2 3"
        // the last exact score counts (bounds don't); from the mover's side → White's
        val lines = listOf("info depth 10 score cp 31 nodes 1", "info depth 11 score cp 45 lowerbound", "info depth 12 score cp 28 pv f1c4", "bestmove f1c4 ponder g8f6")
        assertEquals(SfResult(SfScore(cp = 28), "f1c4"), Sf.parse(w, lines))
        assertEquals(SfResult(SfScore(cp = -28), "f1c4"), Sf.parse(b, lines))
        // a mate: for the mover (positive) or against him
        assertEquals(SfResult(SfScore(mate = 3, win = 'b'), "d8h4"), Sf.parse(b, listOf("info depth 20 score mate 3 pv d8h4", "bestmove d8h4")))
        assertEquals(SfResult(SfScore(mate = 2, win = 'b'), "e1e2"), Sf.parse(w, listOf("info depth 20 score mate -2", "bestmove e1e2")))
        // no score — 0; no move — null
        assertEquals(SfResult(SfScore(cp = 0), null), Sf.parse(w, listOf("bestmove (none)")))
    }

    @Test fun whatADeeperSearchSays() {
        // engines.js searchMoves: each move's last exact line (bounds don't count), as the judgement after it, White's side
        val w = "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1"
        val lines = listOf(
            "info depth 1 seldepth 2 multipv 1 score mate 1 nodes 20 pv a1a8",
            "info depth 1 seldepth 2 multipv 2 score cp 700 nodes 20 pv g1f1 g8f8",
            "info depth 9 seldepth 12 multipv 2 score cp 760 upperbound nodes 900 pv g1f1",
            "info depth 9 seldepth 12 multipv 2 score cp 741 nodes 990 pv g1f1 g8f8 f1e2",
            "info depth 9 multipv 3 score cp 5 pv h2h3",
            "bestmove a1a8",
        )
        assertEquals(mapOf("a1a8" to SfScore(mate = 0, win = 'w'), "g1f1" to SfScore(cp = 741)), Sf.parseDeep(w, lines, listOf("a1a8", "g1f1")))
        // Black to move: centipawns turned to White's side; a mate against the mover — counted from the position after
        val b = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 2 3"
        assertEquals(mapOf("g8f6" to SfScore(cp = -30), "f8a3" to SfScore(mate = 4, win = 'w'), "d8h4" to SfScore(mate = 2, win = 'b')),
            Sf.parseDeep(b, listOf("info depth 12 multipv 1 score cp 30 pv g8f6", "info depth 12 multipv 2 score mate -4 pv f8a3", "info depth 12 multipv 3 score mate 3 pv d8h4"), listOf("g8f6", "f8a3", "d8h4")))
    }

    @Test fun theTwoBestAsTheSite() {
        // the site's searchTop: each line's last exact one by its number, the best first; White's side; a mate counted
        // from here (mate n, its winner); a bound — not taken
        val b = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 2 3"
        val lines = listOf(
            "info depth 10 multipv 2 score cp 10 pv f8c5 b1c3", "info depth 10 multipv 1 score cp 40 pv g8f6 b1c3",
            "info depth 11 multipv 1 score cp 55 lowerbound pv d7d6", "info depth 11 multipv 2 score mate -3 pv d8h4", "bestmove g8f6 ponder b1c3")
        assertEquals(listOf("g8f6" to SfScore(cp = -40), "d8h4" to SfScore(mate = 3, win = 'w')), Sf.parseTop(b, lines))
        val w = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
        assertEquals(listOf("e2e4" to SfScore(mate = 2, win = 'w')), Sf.parseTop(w, listOf("info depth 5 multipv 1 score mate 2 pv e2e4", "bestmove e2e4")))
        assertEquals(emptyList<Pair<String, SfScore>>(), Sf.parseTop(w, listOf("bestmove (none)")))
    }

    @Test fun positionsTheEngineNeedNotSee() {
        assertEquals(SfResult(SfScore(mate = 0, win = 'w'), null), Sf.terminal(Chess.parseFEN("6rk/5Npp/8/8/8/8/8/6K1 b - - 0 1")))
        assertEquals(SfResult(SfScore(cp = 0), null), Sf.terminal(Chess.parseFEN("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")))
        assertNull(Sf.terminal(Chess.parseFEN("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1")))
    }

    @Test fun judgementsKeptAsTheSite() {
        // the site's localStorage chesswisecat.sfcache.v1 as it is: key — the FEN's first four fields → [score, best]
        val site = """{"rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -":[{"cp":23},"e2e4"],""" +
            """"6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - -":[{"mate":1,"win":"w"},"d1d8"],"6rk/5Npp/8/8/8/8/8/6K1 b - -":[{"mate":0,"win":"w"},null],"bad":[{}],"worse":7}"""
        val c = SfCache.parse(site)
        assertEquals(3, c.size)
        assertEquals(SfResult(SfScore(cp = 23), "e2e4"), c["rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"])
        assertEquals(SfResult(SfScore(mate = 1, win = 'w'), "d1d8"), c["6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 3 40"])
        assertEquals(SfResult(SfScore(mate = 0, win = 'w'), null), c["6rk/5Npp/8/8/8/8/8/6K1 b - - 0 1"])
        // written back the same way
        assertEquals(site.substringBefore(""","bad""") + "}", c.encode())
        assertEquals(0, SfCache.parse("not json").size)
        assertEquals(0, SfCache.parse(null).size)
        // the last MAX: the oldest go first; one asked again — the newest
        val big = SfCache()
        for (i in 0 until SfCache.MAX) big.put("p$i w - - 0 1", SfResult(SfScore(cp = i), null))
        big.put("p0 w - - 5 9", SfResult(SfScore(cp = 0), null))      // asked again: now the newest
        big.put("new w - - 0 1", SfResult(SfScore(cp = -1), null))    // one more: the oldest (p1) goes
        assertEquals(SfCache.MAX, big.size)
        assertNull(big["p1 w - - 0 1"])
        assertEquals(SfScore(cp = 0), big["p0 w - - 0 1"]!!.score)
    }

    @Test fun aGoodAnswerToAMistake() {
        val ref = SfResult(SfScore(cp = 120), "d2d4")
        // the best move — always; else within goodTo of the mistake's class (a «?» — class 4: up to class 2)
        assertTrue(Sf.goodAnswer("d2d4", ref, SfScore(cp = -500), 'w', 4))
        assertTrue(Sf.goodAnswer("b1c3", ref, SfScore(cp = 90), 'w', 4))
        assertFalse(Sf.goodAnswer("a2a3", ref, SfScore(cp = -100), 'w', 4))
        // not a mistake (class 0, 1): nothing may be lost
        assertFalse(Sf.goodAnswer("b1c3", ref, SfScore(cp = 119), 'w', 1))
        assertTrue(Sf.goodAnswer("b1c3", ref, SfScore(cp = 130), 'w', 1))
    }
}
