package com.wisecatchess.core

import kotlinx.serialization.Serializable
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.ZoneOffset

/** Stored games as the site keeps them (cleaned on load), their PGN and file name (fixtures/chess.json → gamesStore:
 *  the site's progress.js and app/game.js, the times in UTC). */
class GamesTest {
    @Serializable private data class PgnCase(val player: String, val game: GameRecord, val pgn: String, val file: String)
    @Serializable private data class Store(val pgn: List<PgnCase>, val messy: List<GameRecord>, val cleaned: List<GameRecord>)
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
            assertEquals(c.game.id, c.pgn, Games.pgn(p, c.game, "Учёный Кот-Шахматист: Майя ${c.game.e}", "Ты:", ZoneOffset.UTC))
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

    @Test fun theAccountKeepsTheGames() {
        // written for the account and read back: the same games (none — no field for the site)
        val f = Family(mutableListOf(player().apply { games = fx.cleaned.toMutableList() }), "p1")
        val back = familyFromAccount(familyToAccount(f, null))
        assertEquals(fx.cleaned, back.players[0].games)
    }
}
