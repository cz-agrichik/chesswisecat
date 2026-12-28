package com.wisecatchess.core

import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.random.Random

/** «Партии с Lichess / Chess.com» as the site's SITES (app/game.js — fixtures/sites.json, made by the site's own code on
 *  canned answers): the addresses asked and in what order, the player read, each page of games, the end, and the games
 *  picked as «Анализ партии» keeps them. */
class SitesTest {
    private val fx by lazy { Json.parseToJsonElement(javaClass.getResource("/fixtures/sites.json")!!.readText()).jsonObject }
    private val J = Json { ignoreUnknownKeys = true }

    @Test fun asTheSite() = runBlocking {
        val responses = fx.getValue("responses").jsonObject
        val asked = mutableListOf<Pair<String, String?>>()
        val fetch = SiteFetch { url, accept ->
            asked += url to accept
            val r = responses[url]?.jsonObject
            if (r == null) SiteHttp(404, "") else SiteHttp(r.getValue("status").jsonPrimitive.int, r.getValue("body").jsonPrimitive.content)
        }
        val now = fx.getValue("now").jsonPrimitive.long
        var user: SiteUser? = null
        var st: SitePick? = null
        var pages = 0
        for (step in fx.getValue("steps").jsonArray.map { it.jsonObject }) {
            val site = Site.of(step.getValue("site").jsonPrimitive.content)
            asked.clear()
            val want = step.getValue("calls").jsonArray.map { c -> c.jsonObject.getValue("url").jsonPrimitive.content to c.jsonObject["accept"]?.jsonPrimitive?.contentOrNull }
            if (step.getValue("op").jsonPrimitive.content == "user") {
                val login = step.getValue("login").jsonPrimitive.content
                val err = step["err"]?.takeIf { it !is JsonNull }?.jsonPrimitive?.content
                user = null; st = null
                try { user = site.user(fetch, login); assertNull("$login: an error expected", err) }
                catch (e: SiteError) { assertEquals(login, err, e.message) }
                assertEquals("asked for $login", want, asked)
                val u = step["user"]?.takeIf { it !is JsonNull }?.jsonObject
                if (u == null) { assertNull(login, user); continue }
                val got = user!!
                assertEquals(u.getValue("id").jsonPrimitive.content, got.id)
                assertEquals(u.getValue("name").jsonPrimitive.content, got.name)
                assertEquals(u.getValue("total").jsonPrimitive.int, got.total)
                for ((k, v) in u.getValue("n").jsonObject) assertEquals("$login $k", v.jsonPrimitive.int, got.n(k))
                assertEquals(u.getValue("months").jsonArray.map { it.jsonPrimitive.content }, got.months)
            } else {
                val perf = step.getValue("perf").jsonPrimitive.content
                if (st == null || st!!.perf != perf) st = SitePick(perf)
                val games = site.page(fetch, user!!, st!!)
                pages++
                assertEquals("asked on page $pages", want, asked)
                val wantGames = step.getValue("games").jsonArray.map { J.decodeFromJsonElement(SiteGame.serializer(), it) }
                assertEquals("page $pages", wantGames, games)
                assertEquals("end of page $pages", step.getValue("end").jsonPrimitive.content.toBoolean(), st!!.end)
                // «Открыть выбранные»: the newest first, each as «Анализ партии» keeps it
                val opened = step.getValue("opened").jsonArray
                games.sortedByDescending { it.t }.forEachIndexed { i, g ->
                    val r = Imports.readPgn(g.pgn).first.firstOrNull()
                    val w = opened[i]
                    if (w is JsonNull) { assertNull(r); return@forEachIndexed }
                    assertNotNull(g.id, r)
                    val rec = Imports.picked(g, r!!, now, i, rnd = Random(1))
                    val want1 = J.decodeFromJsonElement(ImpRec.serializer(), JsonObject(w.jsonObject + ("id" to kotlinx.serialization.json.JsonPrimitive("X"))))
                    assertEquals(g.id, want1, rec.copy(id = "X"))
                }
            }
        }
        assertTrue(pages >= 6)
    }

    @Test fun loginsAndText() {
        assertTrue(Site.goodLogin("Tema_Kid-2"))
        assertFalse(Site.goodLogin("t"))
        assertFalse(Site.goodLogin("тема"))
        assertFalse(Site.goodLogin("a b"))
        assertEquals("Queen's Gambit", decodeUriComponent("Queen%27s Gambit"))
        assertEquals("a%2Fb%20c!'()~*", encodeUriComponent("a/b c!'()~*"))
        assertEquals(listOf("3", "0.3", "1.5", "10"), listOf(3.0, 0.3, 1.5, 10.0).map(::numStr))
    }
}
