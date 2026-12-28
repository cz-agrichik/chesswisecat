package com.wisecatchess.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.ZoneOffset

/** «Анализ партии» as the site's (app/game.js — fixtures/imports.json, made by the site's own code): reading a PGN,
 *  the record kept, how a game from elsewhere ended, the nicknames, «В мои игры». */
class ImportsTest {
    private val fx by lazy { Json.parseToJsonElement(javaClass.getResource("/fixtures/imports.json")!!.readText()).jsonObject }
    private val J = Json { ignoreUnknownKeys = true }
    private fun game(o: JsonObject) = PgnGame(o.getValue("tags").jsonObject.mapValues { it.value.jsonPrimitive.content },
        o.getValue("ucis").jsonArray.map { it.jsonPrimitive.content }, o.getValue("pgn").jsonPrimitive.content)

    @Test fun pgnReadAsTheSite() {
        for (r in fx.getValue("reads").jsonArray) {
            val o = r.jsonObject
            val (games, bad) = Imports.readPgn(o.getValue("text").jsonPrimitive.content)
            val want = o.getValue("games").jsonArray.map { game(it.jsonObject) }
            assertEquals(want, games)
            assertEquals(o.getValue("bad").jsonPrimitive.int, bad)
        }
    }

    @Test fun recordsAsTheSite() {
        val now = fx.getValue("now").jsonPrimitive.long
        for (r in fx.getValue("recs").jsonArray) {
            val o = r.jsonObject
            val c = o.getValue("c").jsonPrimitive.contentOrNull
            val got = Imports.recOf(game(o.getValue("g").jsonObject), c, now, o.getValue("i").jsonPrimitive.int, ZoneOffset.UTC)
            val want = J.decodeFromJsonElement(ImpRec.serializer(), JsonObject(o.getValue("rec").jsonObject + ("id" to JsonPrimitive(got.id))))
            assertEquals(want, got)
            assertTrue(got.id, Regex("""^i[0-9a-z]+$""").matches(got.id))
        }
    }

    @Test fun endsAsTheSite() {
        for (w in fx.getValue("whys").jsonArray) {
            val o = w.jsonObject
            val r = ImpRec("i1", m = o.getValue("m").jsonPrimitive.content, R = o.getValue("R").jsonPrimitive.content, pgn = o.getValue("pgn").jsonPrimitive.content)
            assertEquals(o.getValue("why").jsonPrimitive.content, Imports.whyOf(r))
        }
    }

    @Test fun nicksAsTheSite() {
        for (n in fx.getValue("nicks").jsonArray) {
            val (inp, want) = n.jsonArray.map { a -> a.jsonArray.map { it.jsonPrimitive.content } }
            val got = if (inp.size == 1) Progress.nicksOf(inp[0]) else Progress.cleanNicks(inp)
            assertEquals(want, got)
        }
        val p = Player(id = "p1", name = "m").apply { nicks = mutableListOf("  a ", "A", "") }
        Progress.cleanLoaded(p)
        assertEquals(listOf("a"), p.nicks)
        p.nicks = mutableListOf(" "); Progress.cleanLoaded(p)
        assertNull(p.nicks)
    }

    @Test fun intoMyGamesAsTheSite() {
        val now = fx.getValue("now").jsonPrimitive.long
        for (x in fx.getValue("outers").jsonArray) {
            val o = x.jsonObject
            val rec = J.decodeFromJsonElement(ImpRec.serializer(), o.getValue("rec"))
            val c = o.getValue("c").jsonPrimitive.content
            val p = Player(id = "p1", name = "Tema", gameRating = 820).apply {
                games = mutableListOf(GameRecord("gold1", 1, now - 10_000_000_000, "w", 900, 800, "e2e4", "win", "resign"),
                    GameRecord("gnow1", now, now, "b", 700, 800, "e2e4"))
            }
            val g = Imports.toOuter(p, rec, c, now)
            assertEquals(o.getValue("got").jsonPrimitive.content.toBoolean(), g != null)
            val want = o.getValue("games").jsonArray.map { J.decodeFromJsonElement(GameRecord.serializer(), it) }
            assertEquals(want, p.games!!.map { if (it.id.startsWith("g_")) it.copy(id = "NEW") else it })
            if (g != null) { assertTrue(Games.isOuter(g)); assertNotNull(Games.of(p, g.id)) }
        }
        // the child's side: by a nickname (letter case aside) — else as opened — else asked
        val r = ImpRec("i1", c = "b", m = "e2e4", R = "1-0", W = "Tema2015", B = "Kid")
        assertEquals("w", Imports.mineSide(r, listOf("tema2015")))
        assertEquals("b", Imports.mineSide(r, listOf("nobody")))
        assertNull(Imports.mineSide(r.copy(c = null), listOf("nobody")))
        assertNull(Imports.mineSide(r.copy(W = "Kid"), listOf("kid")))
    }

    @Test fun keptAsTheSite() {
        val r = ImpRec("iabc", 1, 5, 6, null, "e2e4 e7e5", "1-0", "W", "B", "1500", "", "nm", "", "[Event \"?\"]", "lichess:AbCdEfGh")
        val text = Imports.encode(mapOf("p1" to listOf(r), "p2" to emptyList()))
        assertEquals(mapOf("p1" to listOf(r)), Imports.parse(text))
        assertEquals(listOf('w', 'b'), r.sides)
        assertEquals(listOf('b'), r.copy(c = "b").sides)
        assertEquals(0, Imports.parse("{\"p1\": 7}").size)
        assertEquals(listOf("Tema", "Opp One", "Opp Two"), Imports.names(Imports.readPgn(fx.getValue("reads").jsonArray[0].jsonObject.getValue("text").jsonPrimitive.content).first).take(3))
    }

    /** The level's opponents as the site's countLevel (Math.round(+x || 1500) / 50) * 50, 600…2600), the file as fileOf. */
    @Test fun levelAndFileAsTheSite() {
        assertEquals(listOf(1500, 1500, 1500, 1500, 1500, 1450, 600, 2600, 1500), listOf(null, "", " ", "?", "0", "1474", "120", "3100", "1475").map(Imports::maiaElo))
        assertEquals(mapOf('w' to 1500, 'b' to 1850), Imports.oppoOf(ImpRec("i1", WE = "1830", BE = "")))
        val utc = java.time.ZoneId.of("UTC")
        assertEquals("Final Game 3 - Tema vs Black 2024-03-05.pgn",
            Imports.fileName(ImpRec("i1", t0 = 1_709_640_000_000, W = "Te/ma", B = "", nm = "Final: Game 3"), utc))
        assertEquals("[Event \"x\"]\n", Imports.pgnOf(ImpRec("i1", pgn = "[Event \"x\"]")))
    }
}
