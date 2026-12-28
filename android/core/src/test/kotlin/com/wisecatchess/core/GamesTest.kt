package com.wisecatchess.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneOffset

/** Stored games as the site keeps them (cleaned on load), their PGN and file name (fixtures/chess.json → gamesStore:
 *  the site's progress.js and app/game.js, the times in UTC) — games with Maia and (site v141) played elsewhere: the
 *  opponent, both Elo, where from, «time» / «agreed» kept; a game's fields the app doesn't know stay in the account. */
class GamesTest {
    @Serializable private data class PgnCase(val player: String, val game: GameRecord, val event: String, val pgn: String, val file: String)
    @Serializable private data class RatingCase(val before: Int, val e: Int, val res: String, val after: Int, val changes: Int, val left: List<String>)
    @Serializable private data class Change(val id: String, val before: Int, val after: Int)
    @Serializable private data class Several(val games: List<GameRecord>, val rated: List<String>, val start: Int, val changes: List<Change>, val after: Int, val left: List<String>)
    @Serializable private data class Rating(val cases: List<RatingCase>, val several: Several, val levels: List<List<Int>>)
    @Serializable private data class Extras(val messy: JsonObject, val books: Map<String, String>, val bookFlow: Int, val gameRating: Int, val ratedGames: List<String>)
    @Serializable private data class Store(val pgn: List<PgnCase>, val messy: List<GameRecord>, val cleaned: List<GameRecord>, val rating: Rating, val extras: List<Extras>)
    @Serializable private data class Fx(val gamesStore: Store)

    private val fx by lazy { ContentJson.decodeFromString(Fx.serializer(), javaClass.getResource("/fixtures/chess.json")!!.readText()).gamesStore }
    private fun player() = Player(id = "p1", name = "Тёма", rating = 900)

    @Test fun cleanedAsTheSite() {
        val p = player().apply { games = fx.messy.toMutableList() }
        Games.cleanAll(p)
        assertEquals(fx.cleaned, p.games)
        val none = player().apply { games = mutableListOf(GameRecord("bad")) }
        Games.cleanAll(none); assertNull(none.games)
    }

    @Test fun pgnAndFileAsTheSite() {
        for (c in fx.pgn) {
            val p = player().apply { name = c.player }
            assertEquals(c.game.id, c.pgn, Games.pgn(p, c.game, c.event, "Ты:", ZoneOffset.UTC))
            assertEquals(c.game.id, c.file, Games.fileName(p, c.game, ZoneOffset.UTC))
        }
    }

    @Test fun startMoveEndDeleteInfo() {
        val p = player()
        val g = Games.start(p, "b", 1100, 900, now = 1000L, rnd = { 0.5 })
        assertTrue(g.id.startsWith("g") && g.id.length in 5..24)
        assertEquals(listOf(g), p.games)
        assertEquals("g:start::1100:b", p.history[0].let { "${it.k}:${it.v}:${it.x ?: ""}:${it.r}:${it.m}" })
        Games.move(p, g.id, "e2e4", now = 2000L); Games.move(p, g.id, "e7e5", now = 3000L)
        assertEquals("e2e4 e7e5", g.m); assertEquals(3000L, g.t); assertEquals(3000L, p.updatedAt)
        Games.end(p, g.id, "loss", "resign", now = 4000L)
        assertEquals("g:loss:resign:1100:b", p.history[0].let { "${it.k}:${it.v}:${it.x}:${it.r}:${it.m}" })
        Games.move(p, g.id, "g1f3"); Games.end(p, g.id, "win", "mate")   // a finished game: nothing more
        assertEquals("e2e4 e7e5", g.m); assertEquals("loss", g.res)
        Games.setInfo(p, g.id, "  Первая   партия ", "a\r\n\r\n\r\nb  ")
        assertEquals("Первая партия", g.nm); assertEquals("a\n\nb", g.ds)
        Games.setInfo(p, g.id, " ", ""); assertNull(g.nm); assertNull(g.ds)
        // at most 20 being played and 100 finished
        repeat(25) { Games.start(p, "w", 800, 900, now = 5000L + it) }
        assertEquals(20, Games.list(p).count { !it.finished }); assertEquals(1, Games.list(p).count { it.finished })
        for (x in Games.list(p)) Games.delete(p, x.id)
        assertNull(p.games)
    }

    @Test fun myLevel() {
        assertEquals(600, Games.myLevel(100))                       // under 600 — the lowest
        assertEquals(Levels.rapidOf(1500)!!.let { Math.round(it / 50.0) * 50 }.toInt(), Games.myLevel(1500))
    }

    @Test fun gameRatingAsTheSite() {
        // one rated game ended: Elo against Maia's level (the site's settleRated, K 40, floor 100)
        for (c in fx.rating.cases) {
            val p = player().apply {
                gameRating = c.before; ratedGames = mutableListOf("gaaa1")
                games = mutableListOf(GameRecord("gaaa1", 1, 2, "w", c.e, 600, "", c.res, if (c.res == "draw") "repetition" else "mate"))
            }
            val ch = Games.settleRated(p)
            assertEquals("${c.before} vs ${c.e}: ${c.res}", c.after, p.gameRating)
            assertEquals(c.changes, ch.size); assertEquals(c.left, p.ratedGames)
        }
        // several: in the list's order; a game still going stays, one no longer there goes
        val s = fx.rating.several
        val p = player().apply { gameRating = s.start; ratedGames = s.rated.toMutableList(); games = s.games.toMutableList() }
        assertEquals(s.changes.map { Games.RatingChange(it.id, it.before, it.after) }, Games.settleRated(p))
        assertEquals(s.after, p.gameRating); assertEquals(s.left, p.ratedGames)
        // Maia's level for a rated game
        for ((r, lv) in fx.rating.levels) assertEquals("rating $r", lv, Games.gameLevel(player().apply { gameRating = r }))
        // a rated game started and ended here: its change once, then nothing more; a game not rated — none
        val q = player()
        val g = Games.start(q, "w", Games.gameLevel(q), Games.gameLevel(q), rated = true, now = 10L)
        assertTrue(Games.isRated(q, g.id))
        val ch = Games.end(q, g.id, "win", "mate", now = 20L)!!
        assertEquals(600, ch.before); assertTrue(ch.after > 600); assertTrue(q.ratedGames.isEmpty())
        assertTrue(Games.settleRated(q).isEmpty())
        val g2 = Games.start(q, "b", 900, 600, now = 30L)
        assertNull(Games.end(q, g2.id, "loss", "resign", now = 40L))
    }

    @Test fun extrasCleanedAsTheSite() {
        // the book marks, the flow's weight, the game rating, the rated games — as the site's sanitize leaves them
        for (x in fx.extras) {
            val p = ContentJson.decodeFromJsonElement(Player.serializer(), x.messy)
            Progress.cleanLoaded(p)
            assertEquals(x.books, p.books); assertEquals(x.bookFlow, p.bookFlow)
            assertEquals(x.gameRating, p.gameRating); assertEquals(x.ratedGames, p.ratedGames)
        }
    }

    @Test fun allPgnOldestFirst() {
        // «⬇ Скачать все PGN»: the finished games, the oldest first, a blank line between; the file by the name and count
        val p = player().apply { games = fx.cleaned.toMutableList() }
        val ev = { g: GameRecord -> "E ${g.id}" }
        val want = fx.cleaned.filter { it.finished }.sortedBy { it.t0 }.joinToString("\n") { Games.pgn(p, it, ev(it), "Ты:", ZoneOffset.UTC) }
        assertEquals(want, Games.allPgn(p, ev, "Ты:", ZoneOffset.UTC))
        assertEquals("Тёма vs Maia - ${fx.cleaned.count { it.finished }} games 2026-12-28.pgn", Games.allFileName(p, LocalDate.of(2026, 12, 28)))
    }

    @Test fun playedElsewhere() {
        // the site's «В мои игры»: an id 'g_…' — not a game with Maia
        assertTrue(Games.isOuter(GameRecord("g_mjx1abc"))); assertTrue(!Games.isOuter(GameRecord("gmjx1abc")))
        // the fixture has them (the site's cleanGame): kept as the site keeps them, «time» / «agreed» too
        val outer = fx.cleaned.filter(Games::isOuter)
        assertTrue(outer.size >= 3 && outer.any { it.why == "time" } && outer.any { it.why == "agreed" } && outer.any { it.src != null })
    }

    @Test fun theAccountKeepsAGamesUnknownFields() {
        // the account has a game with a field this app doesn't know (a newer site): written back — still there
        val raw = """{"players":[{"id":"p1","name":"Тёма","v":2,"zz":1,"games":[{"id":"gaaa1","t0":1,"t":2,"c":"w","e":800,"me":900,"m":"e2e4","res":"win","why":"mate","future":{"a":1}}]}],"top":5}"""
        val f = familyFromAccount(raw).also { it.currentId = "p1" }
        f.players[0].games!![0].nm = "Имя"
        val out = familyToAccount(f, raw)
        assertTrue(out, out.contains("\"future\":{\"a\":1}") && out.contains("\"nm\":\"Имя\"") && out.contains("\"zz\":1") && out.contains("\"top\":5"))
        // a game the account doesn't have yet — as the app writes it
        f.players[0].games!!.add(0, GameRecord("gnew1", 3, 4, "b", 700, 800, "d2d4"))
        assertTrue(familyToAccount(f, raw).contains("\"id\":\"gnew1\""))
    }

    @Test fun theAccountKeepsTheGames() {
        // written for the account and read back: the same games (none — no field for the site)
        val f = Family(mutableListOf(player().apply { games = fx.cleaned.toMutableList() }), "p1")
        val back = familyFromAccount(familyToAccount(f, null))
        assertEquals(fx.cleaned, back.players[0].games)
    }
}
