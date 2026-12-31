package com.wisecatchess.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.random.Random

/** «Ошибки» (the site's app/mistakes.js, progress.js cleanMbook — fixtures/chess.json gamesStore.mbook, made by the
 *  site's own code): the book read as the site reads it, how it went written back with the item's other fields kept,
 *  the picking by weight, the share in lessons, the points and the history of a mistake played again. */
class MistakesTest {
    @Serializable private data class Mb(val messy: JsonArray, val cleaned: List<MbookItem>, val bigFirst: List<String>, val shares: List<List<Int>>)
    @Serializable private data class Store(val mbook: Mb)
    @Serializable private data class Fx(val gamesStore: Store)
    private val fx by lazy { ContentJson.decodeFromString(Fx.serializer(), javaClass.getResource("/fixtures/chess.json")!!.readText()).gamesStore.mbook }

    @Test fun cleanedAsTheSite() {
        assertEquals(fx.cleaned, Mistakes.clean(fx.messy))
        val big = JsonArray((0 until 405).map { i ->
            JsonObject(mapOf("id" to JsonPrimitive("gbig$i:1"), "gid" to JsonPrimitive("gbig$i"), "ply" to JsonPrimitive(1),
                "fen" to JsonPrimitive(fx.cleaned[0].fen), "uci" to JsonPrimitive("e2e4"), "theme" to JsonPrimitive(8), "t" to JsonPrimitive(i), "v" to JsonPrimitive(10)))
        })
        assertEquals(fx.bigFirst, Mistakes.clean(big).map { it.id })
        assertEquals(emptyList<MbookItem>(), Mistakes.clean(null))
        assertEquals(emptyList<MbookItem>(), Mistakes.clean(JsonPrimitive("junk")))
        assertEquals(emptyList<MbookItem>(), Mistakes.clean(JsonObject(emptyMap())))
    }

    @Test fun sharesAsTheSite() {
        for ((x, want) in fx.shares) {
            val p = Player(id = "p1", name = "m").apply { mistakeShare = x }
            Progress.cleanLoaded(p)
            assertEquals("$x", want, p.mistakeShare)
        }
    }

    @Test fun theBookComesAndGoesThroughTheAccount() {
        // the site's book, an item's field this app doesn't know, a player without a book — all as they came
        val acc = """{"players":[{"id":"p1","name":"m","mistakeShare":36,"mbook":${fx.messy}},{"id":"p2","name":"n"}]}"""
        val f = familyFromAccount(acc)
        assertEquals(36, f.players[0].mistakeShare)
        assertEquals(fx.cleaned, Mistakes.clean(f.players[0].mbook))
        assertEquals(emptyList<MbookItem>(), Mistakes.items(f.players[1]))
        val back = AccountJson.parseToJsonElement(familyToAccount(f, acc)).jsonObject["players"]!!.jsonArray
        val b0 = back[0].jsonObject["mbook"]!!.jsonArray
        assertEquals("a newer field", b0[0].jsonObject["extra"]!!.jsonPrimitive.content)
        assertEquals(fx.cleaned, Mistakes.clean(b0))
        assertEquals(36, back[0].jsonObject["mistakeShare"]!!.jsonPrimitive.content.toInt())
    }

    @Test fun recordAsTheSite() {
        val p = Player(id = "p1", name = "m").apply { mbook = fx.messy }
        val id = "gaaa1:4"
        // solved at once: played +1, solved +1, learned one step more (its weight a third), its other fields stay
        Mistakes.record(p, id, "clean", now = 1000)
        var it = Mistakes.items(p).first { it.id == id }
        assertEquals(listOf(3, 2, 2, "clean", 1000L), listOf(it.n, it.ok, it.lrn, it.s, it.last))
        assertEquals(1.0 / 9, Mistakes.weight(it), 1e-12)
        val raw = (p.mbook as JsonArray).first { (it as? JsonObject)?.get("id")?.jsonPrimitive?.content == id }.jsonObject
        assertEquals("a newer field", raw["extra"]!!.jsonPrimitive.content)
        assertEquals("ok", Mistakes.state(it))
        // not at once: back to not learned
        Mistakes.record(p, id, "mistakes", now = 2000)
        it = Mistakes.items(p).first { it.id == id }
        assertEquals(listOf(4, 2, 0, "mistakes", 2000L), listOf(it.n, it.ok, it.lrn, it.s, it.last))
        assertEquals(1.0, Mistakes.weight(it), 1e-12)
        assertEquals("bad", Mistakes.state(it))
        assertEquals("new", Mistakes.state(Mistakes.items(p).first { it.id == "gaaa2:0" }))
        // one not in the book — nothing
        val before = p.mbook
        Mistakes.record(p, "gzzz:1", "clean")
        assertEquals(before, p.mbook)
    }

    @Test fun pickByWeightNeverTheLastOne() {
        val items = fx.cleaned.filter { it.theme in Mistakes.THEMES } // lrn: gaaa9 0, gaaa2 0, g_out1 3, gaaa3 0, gaaa1 1
        val rnd = Random(11); val n = 20000; val c = HashMap<String, Int>()
        repeat(n) { val x = Mistakes.pick(items, "gaaa9:2", rnd)!!; c[x.id] = (c[x.id] ?: 0) + 1 }
        assertNull(c["gaaa9:2"])
        val sum = 1.0 + 1.0 / 27 + 1.0 + 1.0 / 3
        for ((id, w) in listOf("gaaa2:0" to 1.0, "g_out1:5" to 1.0 / 27, "gaaa3:7" to 1.0, "gaaa1:4" to 1.0 / 3))
            assertEquals(id, w / sum, (c[id] ?: 0) / n.toDouble(), 0.015)
        // one alone — even the last one
        assertEquals("gaaa9:2", Mistakes.pick(items.take(1), "gaaa9:2")!!.id)
        assertNull(Mistakes.pick(emptyList(), null))
    }

    @Test fun pointsAndHistoryOfAMistake() {
        val p = Player(id = "p1", name = "m", rating = 640)
        val fen = fx.cleaned[0].fen
        val a = Progress.recordMistake(p, "gaaa1:4", fen, 8, "3.Bc4", PuzzleResult(0, false), now = 10)
        val b = Progress.recordMistake(p, "gaaa3:7", fen, 3, "4…e5", PuzzleResult(1, false), now = 20)
        val c = Progress.recordMistake(p, "g_out1:5", fen, 5, "3…d4", PuzzleResult(2, true), now = 30)
        assertEquals(listOf(Config.POINTS_CLEAN, Config.POINTS_WITH_MISTAKES, Config.POINTS_SHOWN), listOf(a.points, b.points, c.points))
        assertEquals(640, p.rating)
        assertEquals(a.points + b.points + c.points, p.points)
        assertEquals(listOf("shown", "mistakes", "clean"), p.history.map { it.x })
        val h = p.history.last()
        assertEquals(HistoryEntry(10, "gaaa1:4", fen, 8, Config.POINTS_CLEAN, 0, 640, k = "m", m = "3.Bc4", x = "clean"), h)
        val l = p.lesson!!
        assertEquals(listOf(3, 1, a.points + b.points + c.points), listOf(l.n, l.clean, l.pts))
        assertNull(c.lessonDone)
    }

    @Test fun aGameDeletedTakesItsMistakes() {
        val p = Player(id = "p1", name = "m").apply {
            mbook = fx.messy
            games = mutableListOf(GameRecord("gaaa1", t0 = 1, t = 2, m = "e2e4"), GameRecord("gaaa3", t0 = 1, t = 2, m = "e2e4"))
        }
        Games.delete(p, "gaaa1")
        assertTrue(Mistakes.clean(p.mbook).none { it.gid == "gaaa1" })
        assertEquals(fx.cleaned.size - 1, Mistakes.clean(p.mbook).size)
        // the last ones gone — no book at all (the site: no mbook)
        p.mbook = JsonArray(fx.messy.filter { (it as? JsonObject)?.get("gid")?.jsonPrimitive?.content == "gaaa3" })
        Games.delete(p, "gaaa3")
        assertNull(p.mbook)
    }

    @Test fun lessonKindByTheShares() {
        fun counts(o: Int, m: Int): Map<String, Double> {
            val p = Player(id = "p1", name = "m").apply { openingShare = o; mistakeShare = m }
            val rnd = Random(5); val c = HashMap<String, Int>(); val n = 20000
            repeat(n) { val k = Mistakes.lessonKind(p, rnd); c[k] = (c[k] ?: 0) + 1 }
            return c.mapValues { it.value / n.toDouble() }
        }
        val a = counts(20, 36)
        assertEquals(0.36, a["mistake"]!!, 0.015); assertEquals(0.20, a["opening"]!!, 0.015); assertEquals(0.44, a["puzzle"]!!, 0.015)
        // above 100 together: no puzzles, in proportion
        val b = counts(50, 100)
        assertEquals(2.0 / 3, b["mistake"]!!, 0.015); assertEquals(1.0 / 3, b["opening"]!!, 0.015); assertNull(b["puzzle"])
        assertEquals(setOf("puzzle", "opening"), counts(20, 0).keys)
    }

    @Test fun marksAndMoveNumbers() {
        assertEquals(listOf("?", "?", "?!", "?!", "?", "?", "??"), (0..6).map(Mistakes::mark))
        assertEquals(listOf("1.", "1…", "12.", "12…"), listOf(0, 1, 22, 23).map(Mistakes::moveNo))
        assertTrue(Mistakes.THEMES.none { it == 6 || it == 7 })
        assertEquals(listOf(6, 7, 10), Mistakes.ASIDE)
        // the aside folders (v156): kept in the book, apart — not among all (our themes), each its own folder; idle — not kept
        val p = Player(id = "p1", name = "m").apply { mbook = fx.messy }
        assertTrue(Mistakes.items(p).none { it.theme == 6 || it.theme == 7 })
        assertEquals(setOf("gaaa4:1", "gaab1:3"), Mistakes.aside(p).map { it.id }.toSet())
        assertEquals(listOf("gaab1:3"), Mistakes.items(p, 7).map { it.id })
        assertTrue(fx.cleaned.none { it.theme == 9 })
        // v157: only the analysis from version 10 on (one of 9, one with none — gone); a 7 — from which level it is one
        assertTrue(Mistakes.clean(fx.messy).none { it.gid == "gold1" || it.gid == "gold2" })
        assertTrue(fx.cleaned.all { it.v >= Mistakes.MB_V })
        assertEquals(1200, Mistakes.aside(p).first { it.id == "gaab1:3" }.ulv)
        // the level the games are analysed at: 600…2600 by 100, none — 800
        assertEquals(listOf(800, 600, 2600, 1000, 1200, 800), listOf(null, 100, 9000, 1049, 1150, 800).map(Progress::cleanMkLevel))
        val q = Player(id = "p9", name = "m")
        assertEquals(800, Progress.mkLevel(q)); assertEquals(1000, Progress.setMkLevel(q, 1000)); assertEquals(1000, q.mklv)
        Progress.setMkLevel(q, 800); assertEquals(null, q.mklv)
    }

    @Test fun anAppealWonGoesToItsFolder() {
        // the site's dismiss (v159): theme 10, its «from which level» gone, the rest of the item as it came
        val p = Player(id = "p1", name = "m").apply { mbook = fx.messy }
        val id = "gaab1:3"
        Mistakes.dismiss(p, id, now = 5)
        assertEquals(5L, p.updatedAt)
        val it = Mistakes.clean(p.mbook).first { it.id == id }
        assertEquals(10, it.theme); assertNull(it.ulv)
        assertEquals(listOf(id), Mistakes.items(p, 10).map { it.id })
        assertTrue(Mistakes.items(p).none { it.id == id })
        val raw = (p.mbook as JsonArray).first { (it as JsonObject)["id"]?.jsonPrimitive?.content == id }.jsonObject
        assertTrue("ulv" !in raw)
        assertEquals(fx.cleaned.size, Mistakes.clean(p.mbook).size)
        Mistakes.dismiss(p, "none:1", now = 9); assertEquals(5L, p.updatedAt)   // none such — nothing changed
    }

    @Test fun anAppealJudgedAsTheAnalysis() {
        val fen = Chess.START
        // the best move itself — no mistake
        assertEquals(0.0 to false, Mistakes.appealVerdict(fen, "e2e4", SfResult(SfScore(cp = 30), "e2e4"), emptyMap(), null))
        // the move and the best side by side: a little lost — not a mistake; much — one
        val top = SfResult(SfScore(cp = 30), "e2e4")
        val (l1, m1) = Mistakes.appealVerdict(fen, "d2d4", top, mapOf("e2e4" to SfScore(cp = 30), "d2d4" to SfScore(cp = 25)), null)
        assertTrue(l1 < 1.0); assertEquals(false, m1)
        val (l2, m2) = Mistakes.appealVerdict(fen, "g2g4", top, mapOf("e2e4" to SfScore(cp = 30), "g2g4" to SfScore(cp = -400)), null)
        assertTrue(l2 > 20.0); assertEquals(true, m2)
        // no line of the move: the position after it, alone; the best's line missing — the position's own score
        val (l3, m3) = Mistakes.appealVerdict(fen, "g2g4", top, emptyMap(), SfScore(mate = 3, win = 'b'))
        assertTrue(l3 > 40.0); assertEquals(true, m3)
        // Black to move: the side's own chances
        val bf = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"
        val (l4, m4) = Mistakes.appealVerdict(bf, "g7g5", SfResult(SfScore(cp = 30), "e7e5"), mapOf("e7e5" to SfScore(cp = 30), "g7g5" to SfScore(cp = 450)), null)
        assertTrue(l4 > 20.0); assertEquals(true, m4)
    }
}
