package com.wisecatchess.core

import kotlinx.serialization.Serializable
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.random.Random

/** The openings answer as the site's (fixtures/chess.json: lines, drill; the data — fixtures/data). */
class OpeningsTest {
    @Serializable private data class LineFx(val path: List<String>, val from: Int, val moves: List<Int>, val main: Boolean)
    @Serializable private data class ItemFx(val key: String, val uci: String, val leaf: Boolean, val before: List<String>, val colour: String, val level: Int)
    @Serializable private data class MasteryFx(val learned: Int, val green: Int, val studying: Int, val red: Int, val yellow: Int, val light: Int, val green6: Int, val dark: Int, val total: Int)
    @Serializable private data class PerFx(val items: List<ItemFx>, val mastery: MasteryFx)
    @Serializable private data class CardFx(val id: String, val key: String, val level: Int, val weight: Double, val path: List<String>,
        val chance: Double, val with: List<String>)
    @Serializable private data class EntryFx(val v: String, val m: String? = null, val x: String? = null, val r: Int, val s: Int)
    @Serializable private data class RecordFx(val id: String, val key: String, val kind: String, val okKeys: List<String>, val failKey: String?,
        val points: Int, val level: Int, val learned: Boolean, val mv: Map<String, Int>, val entry: EntryFx)
    @Serializable private data class CaseFx(val setup: String, val drill: DrillState, val per: Map<String, PerFx>, val cards: List<CardFx>,
        val accepted: Map<String, List<String>>, val records: List<RecordFx>)
    @Serializable private data class Fx(val lines: Map<String, List<LineFx>>, val drill: List<CaseFx>)

    private val fx by lazy { ContentJson.decodeFromString(Fx.serializer(), javaClass.getResource("/fixtures/chess.json")!!.readText()) }

    private object Res : Storage {
        override fun read(name: String) = javaClass.getResource("/fixtures/data/$name")?.readBytes()
        override fun write(name: String, bytes: ByteArray) {}
        override fun delete(name: String) {}
    }
    private val book by lazy {
        OpeningBook(Content(ContentJson.decodeFromString(ContentIndex.serializer(), Res.read("index.json")!!.decodeToString()), Res))
    }
    private fun player(d: DrillState) = Player(id = "p", name = "T", rating = 300, bestRating = 300, openingShare = 100,
        drill = ContentJson.decodeFromString(DrillState.serializer(), ContentJson.encodeToString(DrillState.serializer(), d)))

    @Test fun linesAsTheSite() {
        assertEquals(fx.lines.keys, book.visible(true).map { it.id }.toSet())
        for ((id, want) in fx.lines) {
            val g = book.get(id)!!
            val got = Lines.lines(g.start, g.player)
            assertEquals("$id: lines", want.size, got.size)
            for ((a, b) in want.zip(got)) {
                assertEquals(id, a.path, b.path.map { it.uci })
                assertEquals(id, a.from, b.from); assertEquals(id, a.moves, b.moves); assertEquals(id, a.main, b.main)
            }
        }
    }

    @Test fun shuffledLinesAreTheSameLines() {
        val g = book.get("italian")!!
        val plain = Lines.lines(g.start, g.player).map { l -> l.path.map { it.uci } }.toSet()
        repeat(20) { s ->
            val ls = Lines.lines(g.start, g.player, Random(s))
            assertEquals(plain, ls.map { l -> l.path.map { it.uci } }.toSet())
            assertEquals(1, ls.count { it.main })
        }
    }

    @Test fun drillAsTheSite() {
        for (c in fx.drill) {
            val drill = Drill(book)
            val p = player(c.drill)
            for ((id, per) in c.per) {
                val g = book.get(id)!!
                val items = drill.items(g)
                assertEquals("${c.setup} $id items", per.items.size, items.size)
                for ((a, b) in per.items.zip(items)) {
                    val w = "${c.setup} $id ${a.key}"
                    assertEquals(w, a.key, b.key); assertEquals(w, a.uci, b.move.uci); assertEquals(w, a.leaf, b.leaf)
                    assertEquals(w, a.before, b.before)
                    assertEquals(w, a.colour, drill.colour(p, g, b.key)); assertEquals(w, a.level, drill.levelOf(p, id, b.key))
                }
                val m = drill.mastery(p, g); val x = per.mastery
                assertEquals("${c.setup} $id mastery", listOf(x.learned, x.green, x.studying, x.red, x.yellow, x.light, x.green6, x.dark, x.total),
                    listOf(m.learned, m.green, m.studying, m.red, m.yellow, m.light, m.green6, m.dark, m.total))
            }
            val cards = drill.cards(p, true)
            assertEquals("${c.setup} cards", c.cards.size, cards.size)
            val chances = Drill.chances(cards)
            for ((i, ab) in c.cards.zip(cards).withIndex()) {
                val (a, b) = ab
                val w = "${c.setup} card ${a.id} ${a.key}"
                assertEquals(w, a.id, b.g.id); assertEquals(w, a.key, b.key); assertEquals(w, a.level, b.level)
                assertEquals(w, a.weight, b.weight, 1e-12); assertEquals(w, a.path, b.path.map { it.uci })
                assertEquals("$w chance", a.chance, chances[i], 1e-12)
                assertEquals("$w openings with it", a.with, drill.openingsWith(p, true, Drill.moveKey(b.key, b.move.uci!!)).map { it.id })
            }
            for ((key, want) in c.accepted) {
                val card = cards.first { it.key == key }
                assertEquals("${c.setup} accepted $key", want, drill.accepted(p, true, card.item.node.state).sorted())
            }
        }
    }

    @Test fun folders() {
        // the grown-up openings: every one in a folder, the folders in the catalog's order; the children's: none
        val a = book.folders("adult")
        assertTrue(a.folders.isNotEmpty())
        assertEquals(book.list("adult").map { it.id }.toSet(), a.folders.flatMap { it.second }.map { it.id }.toSet() + a.loose.map { it.id })
        val order = ContentJson.decodeFromString(ContentIndex.serializer(), Res.read("index.json")!!.decodeToString()).groups.map { it.id }
        assertEquals(order.filter { id -> a.folders.any { it.first.id == id } }, a.folders.map { it.first.id })
        for ((gr, games) in a.folders) assertTrue(games.all { it.meta.group == gr.id })
        assertTrue(a.folders.first().first.name("ru").isNotEmpty())
        val k = book.folders("kids")
        assertTrue(k.folders.isEmpty()); assertEquals(book.list("kids").size, k.loose.size)
    }

    @Test fun queueLine() {
        val g = book.get("sicilian")!!
        val it = Drill(book).items(g).last()
        val line = MovesView.line(it.move, "lv1")
        assertEquals("from the first move", g.root, line.first().node.parent)
        assertEquals("1.", line.first().num)                    // 1.e4 — White's
        assertTrue(line.dropLast(1).all { m -> m.cls == "pre" } && line.last().cls == "lv1" && line.last().node === it.move)
        assertTrue("Black's moves have no number", line.filter { m -> m.node.parent!!.state.turn == 'b' }.all { m -> m.num.isEmpty() })
        // a line whose first move is Black's (a study from a position after 1.e4): "1…"
        val afterE4 = Node(null, "", null, null, g.root.children[0].state, null)
        assertEquals("1…", MovesView.line(Node("c5", "", "c7c5", null, g.root.children[0].children[0].state, afterE4), "lv1").first().num)
    }

    @Test fun recordDrillAsTheSite() {
        for (c in fx.drill) for (r in c.records) {
            val drill = Drill(book)
            val p = player(c.drill)
            val card = drill.cards(p, true).first { it.g.id == r.id && it.key == r.key }
            val failNode = r.failKey?.let { k -> (card.path + card.move).first { it.parent!!.state.key == k } }
            val got = Progress.recordDrill(p, drill, card, Progress.DrillResult(r.kind, r.okKeys, failNode, r.kind != "route-fail" && card.path.any { it.parent!!.state.turn == card.g.player }))
            val w = "${c.setup} ${r.id} ${r.kind} ${r.key}"
            assertEquals(w, r.points, got.points); assertEquals(w, r.level, got.level); assertEquals(w, r.learned, got.learned)
            assertEquals(w, r.mv, p.drill.mv.toMap())
            val e = p.history[0]
            assertEquals(w, listOf(r.entry.v, r.entry.m, r.entry.x, r.entry.r, r.entry.s), listOf(e.v, e.m, e.x, e.r, e.s))
        }
    }

    @Test fun pickNeverRepeatsAndFollowsWeights() {
        val c = fx.drill.first { it.setup == "most" }
        val drill = Drill(book); val p = player(c.drill); val rnd = Random(3)
        var last: String? = null
        repeat(200) {
            val k = drill.pick(p, true, rnd)!!.let { Drill.moveKey(it.key, it.move.uci!!) }
            assertTrue(k != last); last = k
        }
    }

    /** A card played right all the way: the way's yellow moves are asked, the target too; the result as recordDrill wants. */
    @Test fun drillSessionCleanRun() {
        val c = fx.drill.first { it.setup == "most" }
        val drill = Drill(book)
        for (card0 in drill.cards(player(c.drill), true)) {
            val p = player(c.drill)
            val card = drill.cards(p, true).first { it.key == card0.key && it.g.id == card0.g.id }
            val s = DrillSession(card, p, drill, true, Random(1))
            var res: DrillSession.Result? = null
            var steps = 0
            while (res !is DrillSession.Result.Done && steps++ < 200) {
                when (val st = s.next()) {
                    is DrillSession.Step.Auto -> {}
                    DrillSession.Step.RouteTurn -> assertEquals(DrillSession.Result.RouteOk, s.attempt(s.node.move!!))
                    is DrillSession.Step.Reached -> res = s.attempt(card.move.move!!)
                }
            }
            val d = (res as DrillSession.Result.Done).result
            assertEquals(if (card.level == 0) "shown" else "clean", d.kind)
            assertTrue(s.position === card.move.state)
        }
    }

    @Test fun openingRunClean() {
        val g = book.get("italian")!!
        val run = OpeningRun(g, Random(5))
        for (k in run.lines.indices) {
            run.startLine(k)
            var guard = 0
            loop@ while (guard++ < 500) when (val st = run.advance()) {
                is OpeningRun.Step.Opponent -> {}
                is OpeningRun.Step.YourTurn -> assertTrue(run.attempt(run.node!!.move!!) is OpeningRun.Result.Right)
                is OpeningRun.Step.LineDone -> break@loop
            }
        }
        val t = run.total()
        assertEquals(Lines.maxPoints(g), t.total)
        assertEquals(run.total, run.done)
    }

    @Test fun movesViewShowsEveryLine() {
        for (g in book.visible(true)) {
            val ps = MovesView.paragraphs(g) { "red" }
            val shown = HashSet<Node>()
            for (p in ps) for (t in p.t) when (t) { is MovesView.Tok.M -> shown += t.mv.node; is MovesView.Tok.V -> shown += t.mvs.map { it.node } }
            // every move of every line is shown once
            for (l in Lines.lines(g.root, g.player)) for (n in l.path) assertTrue("${g.id} ${n.san}", n in shown)
            assertTrue(ps.first().depth == 0)
        }
        val it = book.get("italian")!!
        val first = (MovesView.paragraphs(it) { "red" }.first().t.first() as MovesView.Tok.M).mv
        assertEquals("1.", first.num); assertEquals("lv1", first.cls)
        assertEquals("♘f3", MovesView.san(it.root.children[0].children[0].children[0], true))
    }

    @Test fun papakot() {
        for (n in listOf("Папакот", "папа-кот", "PapaKot", "Папакот ")) assertTrue(n, Player(id = "x", name = n).isPapakot)
        assertTrue(!Player(id = "x", name = "Маша").isPapakot)
        assertEquals(Lines.lines(book.get("italian")!!.start, 'w').sumOf { it.moves.size }, Lines.movesToLearn(book.get("italian")!!))
    }
}
