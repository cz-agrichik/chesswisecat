package com.wisecatchess.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import java.io.ByteArrayOutputStream
import java.net.URLEncoder

/**
 * «Партии с Lichess» / «Партии с Chess.com» — the site's app/game.js SITES (v142…v144): a player's public games by the
 * login (no sign-in), a page at a time, the newest first; each told the same way (SiteGame). Only the asking goes
 * through fetch (the app's: the network), so the rules here are the site's own, checked on its code (SitesTest,
 * fixtures/sites.json from tools/export-fixtures.js).
 */

/** A player found: the id (as the site compares it), the name to show, how many games in all and by speed (n), and —
 *  Chess.com — the monthly archives, the newest first. */
class SiteUser(val id: String, val name: String, val total: Int, private val counts: Map<String, Int>, val months: List<String> = emptyList()) {
    fun n(perf: String): Int = counts[perf] ?: 0
}

/** A game in the picker: whom (opp, oppR — the rating, "" none), when (t), which speed and clock, how it went for the
 *  player (res: 'win' | 'loss' | 'draw'), how long (n moves), the opening; the PGN and the tags «Анализ партии» keeps. */
@Serializable
data class SiteGame(
    val id: String, val src: String, val t: Long, val me: String, val opp: String, val oppR: String, val speed: String,
    val clock: String, val res: String, val n: Int, val opening: String, val pgn: String,
    val W: String, val B: String, val WE: String, val BE: String, val R: String,
)

/** An answer: its status and text. */
class SiteHttp(val status: Int, val body: String) { val ok: Boolean get() = status in 200..299 }
/** The network: a GET with an Accept header (null — none). */
fun interface SiteFetch { suspend fun get(url: String, accept: String?): SiteHttp }
/** A site that didn't answer as it should (the picker says «… не ответил»). */
class SiteError(message: String) : Exception(message)

/** Where a picker is: the speed shown ("" — all), Lichess's «before» time, Chess.com's month and games read ahead; the end. */
class SitePick(val perf: String) {
    var end = false
    internal var until: Long? = null
    internal var mi = 0
    internal val buf = mutableListOf<JsonObject>()
}

abstract class Site(val code: String, val name: String, val storeKey: String, val perfs: List<String>) {
    abstract suspend fun user(f: SiteFetch, login: String): SiteUser?
    abstract suspend fun page(f: SiteFetch, user: SiteUser, st: SitePick): List<SiteGame>
    companion object {
        const val PAGE = 20
        val ALL: List<Site> get() = listOf(Lichess, ChessCom)
        fun of(code: String): Site = if (code == "cc") ChessCom else Lichess
        /** A login as the site takes it: letters, digits, _ and -, 2…30. */
        fun goodLogin(u: String): Boolean = Regex("^[\\w-]{2,30}$").matches(u)
    }
}

/* ---- JavaScript's ways with JSON: what is «truthy», a number as text ---- */
private val J = Json { ignoreUnknownKeys = true }
private fun JsonElement?.obj(): JsonObject? = this as? JsonObject
private operator fun JsonElement?.get(k: String): JsonElement? = (this as? JsonObject)?.get(k)
private fun truthy(e: JsonElement?): Boolean = when (e) {
    null, JsonNull -> false
    is JsonPrimitive -> if (e.isString) e.content.isNotEmpty() else e.booleanOrNull ?: (e.doubleOrNull?.let { it != 0.0 && !it.isNaN() } ?: true)
    else -> true
}
/** String(x) of a JSON value as JavaScript gives it (a whole number — without .0). */
private fun jsStr(e: JsonElement?): String = when (e) {
    null -> "undefined"
    JsonNull -> "null"
    is JsonPrimitive -> if (e.isString) e.content else e.doubleOrNull?.let(::numStr) ?: e.content
    else -> e.toString()
}
/** x || '' as text. */
private fun orEmpty(e: JsonElement?): String = if (truthy(e)) jsStr(e) else ""
private fun num(e: JsonElement?): Double = (e as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull ?: 0.0
fun numStr(x: Double): String = if (x == Math.floor(x) && !x.isInfinite() && Math.abs(x) < 1e15) x.toLong().toString() else x.toString()
/** Math.round(s / 60 * 10) / 10 — a clock's minutes: «3», «0.3», «1.5». */
private fun minutes(s: Double): String = numStr(Math.round(s / 60 * 10) / 10.0)

/** JavaScript's encodeURIComponent (a login is plain, but kept as the site's). */
fun encodeUriComponent(s: String): String =
    URLEncoder.encode(s, "UTF-8").replace("+", "%20").replace("%21", "!").replace("%27", "'").replace("%28", "(").replace("%29", ")").replace("%7E", "~")
/** JavaScript's decodeURIComponent: %XX as UTF-8 (a broken one — an error, as there). */
fun decodeUriComponent(s: String): String {
    val out = ByteArrayOutputStream(); var i = 0
    while (i < s.length) {
        val ch = s[i]
        if (ch == '%') {
            if (i + 2 >= s.length) throw IllegalArgumentException("URI malformed")
            out.write(s.substring(i + 1, i + 3).toInt(16)); i += 3
        } else { out.write(ch.toString().toByteArray(Charsets.UTF_8)); i++ }
    }
    return out.toString("UTF-8")
}
/** application/x-www-form-urlencoded, as URLSearchParams writes it. */
private fun query(vararg kv: Pair<String, String>): String = kv.joinToString("&") { (k, v) -> URLEncoder.encode(k, "UTF-8") + "=" + URLEncoder.encode(v, "UTF-8") }

/** Lichess: /api/user (the count by speed), /api/games/user — newest first, a page before `until`, one speed or all. */
object Lichess : Site("li", "Lichess", "chesswisecat.lichess.v1", listOf("bullet", "blitz", "rapid", "classical", "correspondence")) {
    private const val LI = "https://lichess.org"
    private fun liName(p: JsonElement?): String =
        p["user"]["name"]?.takeIf { truthy(it) }?.let(::jsStr) ?: if (truthy(p["aiLevel"])) "Stockfish ${jsStr(p["aiLevel"])}" else "?"

    override suspend fun user(f: SiteFetch, login: String): SiteUser? {
        val r = f.get("$LI/api/user/${encodeUriComponent(login)}", "application/json")
        if (r.status == 404) return null
        if (!r.ok) throw SiteError("lichess ${r.status}")
        val j = runCatching { J.parseToJsonElement(r.body) }.getOrNull() ?: throw SiteError("lichess json")
        if (!truthy(j["id"]) || truthy(j["disabled"])) return null
        val perfs = j["perfs"]
        return SiteUser(jsStr(j["id"]), jsStr(j["username"]), if (truthy(j["count"]["all"])) num(j["count"]["all"]).toInt() else 0,
            perfs.obj()?.keys?.associateWith { k -> if (truthy(perfs[k]["games"])) num(perfs[k]["games"]).toInt() else 0 }.orEmpty())
    }

    override suspend fun page(f: SiteFetch, user: SiteUser, st: SitePick): List<SiteGame> {
        val q = mutableListOf("max" to "$PAGE", "moves" to "true", "pgnInJson" to "true", "opening" to "true",
            "perfType" to st.perf.ifEmpty { (listOf("ultraBullet") + perfs).joinToString(",") })
        st.until?.let { q += "until" to it.toString() }
        val r = f.get("$LI/api/games/user/${encodeUriComponent(user.name)}?${query(*q.toTypedArray())}", "application/x-ndjson")
        if (!r.ok) throw SiteError("lichess ${r.status}")
        val gs = r.body.split('\n').filter { it.isNotBlank() }.mapNotNull { runCatching { J.parseToJsonElement(it) }.getOrNull()?.takeIf(::truthy) }
        st.end = gs.size < PAGE
        if (gs.isNotEmpty()) st.until = num(gs.last()["createdAt"]).toLong() - 1
        // a game of the standard start, with moves (an aborted one, Chess960 and the like — not here)
        return gs.filter { x -> jsStr(x["variant"]) == "standard" && truthy(x["moves"]) && truthy(x["pgn"]) && jsStr(x["status"]) !in listOf("aborted", "noStart", "created") }.map { g ->
            val white = g["players"]["white"]; val black = g["players"]["black"]
            val me = if (truthy(white["user"]) && jsStr(white["user"]["id"]) == user.id) "w" else "b"
            val opp = if (me == "w") black else white
            val winner = g["winner"]
            val clock = g["clock"]
            SiteGame(
                jsStr(g["id"]), "lichess:" + jsStr(g["id"]), num(g["createdAt"]).toLong(), me, liName(opp), orEmpty(opp["rating"]), orEmpty(g["speed"]),
                if (truthy(clock)) "${minutes(num(clock["initial"]))}+${jsStr(clock["increment"])}" else "",
                if (!truthy(winner)) "draw" else if ((jsStr(winner) == "white") == (me == "w")) "win" else "loss",
                (orEmpty(g["moves"]).split(' ').count { it.isNotEmpty() } + 1) / 2, if (truthy(g["opening"])) orEmpty(g["opening"]["name"]) else "", jsStr(g["pgn"]),
                liName(white), liName(black), orEmpty(white["rating"]), orEmpty(black["rating"]),
                when (jsStr(winner)) { "white" -> "1-0"; "black" -> "0-1"; else -> "1/2-1/2" },
            )
        }
    }
}

/** Chess.com (Published-Data API): the profile, the stats (the count by speed: the records), the monthly archives —
 *  read newest first, a month at a time, as far as a page needs (one request at a time: their rule). */
object ChessCom : Site("cc", "Chess.com", "chesswisecat.chesscom.v1", listOf("bullet", "blitz", "rapid", "daily")) {
    private const val CC = "https://api.chess.com/pub"
    private val DRAW = listOf("agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient")
    // JavaScript's \s, for the move numbers
    private const val S = "[\\t\\n\\u000B\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]"
    private val TAG_LINE = Regex("^\\[[^\\n]*\\]$S*$", RegexOption.MULTILINE)
    private val COMMENT = Regex("\\{[^}]*\\}")
    private val MOVE_NO = Regex("(?:^|$S)(\\d+)\\.(?!\\.)")

    override suspend fun user(f: SiteFetch, login: String): SiteUser? {
        suspend fun get(path: String): JsonElement? {
            val r = f.get("$CC/player/${encodeUriComponent(login.lowercase())}$path", null)
            if (r.status == 404 || r.status == 410) return null
            if (!r.ok) throw SiteError("chess.com ${r.status}")
            return runCatching { J.parseToJsonElement(r.body) }.getOrNull() ?: throw SiteError("chess.com json")
        }
        val prof = get("")
        val status = orEmpty(prof["status"])
        if (!truthy(prof) || !truthy(prof["username"]) || status == "closed" || status.startsWith("closed")) return null
        val stats = get("/stats")
        val arch = get("/games/archives")
        fun n(k: String): Int = stats["chess_$k"]["record"].takeIf(::truthy)?.let { rc ->
            listOf("win", "loss", "draw").sumOf { x -> if (truthy(rc[x])) num(rc[x]).toInt() else 0 } } ?: 0
        val name = Regex("/member/([^/?#]+)").find(orEmpty(prof["url"]))?.groupValues?.get(1)?.takeIf { it.isNotEmpty() } ?: jsStr(prof["username"])
        return SiteUser(jsStr(prof["username"]).lowercase(), decodeUriComponent(name), perfs.sumOf { n(it) }, perfs.associateWith { n(it) },
            ((arch["archives"] as? JsonArray)?.map(::jsStr) ?: emptyList()).reversed())
    }

    override suspend fun page(f: SiteFetch, user: SiteUser, st: SitePick): List<SiteGame> {
        while (st.buf.size < PAGE && st.mi < user.months.size) {
            val r = f.get(user.months[st.mi++], null)
            if (!r.ok) throw SiteError("chess.com ${r.status}")
            val j = runCatching { J.parseToJsonElement(r.body) }.getOrNull() ?: throw SiteError("chess.com json")
            val gs = (j["games"] as? JsonArray).orEmpty().mapNotNull { it.obj() }.filter { g ->
                jsStr(g["rules"]) == "chess" && truthy(g["pgn"]) && !jsStr(g["pgn"]).contains("[SetUp \"1\"]") && (st.perf.isEmpty() || jsStr(g["time_class"]) == st.perf)
            }
            st.buf += gs.sortedByDescending { if (truthy(it["end_time"])) num(it["end_time"]) else 0.0 }
        }
        val out = st.buf.take(PAGE); repeat(out.size) { st.buf.removeAt(0) }
        st.end = st.buf.isEmpty() && st.mi >= user.months.size
        return out.map { g ->
            val white = g["white"]; val black = g["black"]
            val me = if (jsStr(white["username"]).lowercase() == user.id) "w" else "b"
            val mine = if (me == "w") white else black; val opp = if (me == "w") black else white
            val u = Regex("/game/(live|daily)/(\\d+)").find(orEmpty(g["url"]))
            val kind = u?.groupValues?.get(1); val number = u?.groupValues?.get(2)
            val tc = Regex("^(\\d+)(?:\\+(\\d+))?$").find(orEmpty(g["time_control"]))
            val pgn = jsStr(g["pgn"])
            val eco = Regex("\\[ECOUrl \"[^\"]*/openings/([^\"]+)\"\\]").find(pgn)?.groupValues?.get(1)
            val nums = MOVE_NO.findAll(COMMENT.replace(TAG_LINE.replace(pgn, ""), " ")).map { it.groupValues[1].toInt() }.toList()
            val t = when { truthy(g["end_time"]) -> num(g["end_time"]); truthy(g["start_time"]) -> num(g["start_time"]); else -> 0.0 }
            SiteGame(
                "$kind:$number", if (kind != null) "chesscom:$kind:$number" else "", (t * 1000).toLong(), me, jsStr(opp["username"]), orEmpty(opp["rating"]),
                orEmpty(g["time_class"]), tc?.let { "${minutes(it.groupValues[1].toDouble())}+${it.groupValues[2].ifEmpty { "0" }}" } ?: "",
                when (val x = jsStr(mine["result"])) { "win" -> "win"; in DRAW -> "draw"; else -> "loss" },
                nums.maxOrNull() ?: 0,
                eco?.let { decodeUriComponent(it).replace('-', ' ').replace(Regex("$S*\\d*\\.\\.\\..*$"), "").trim() } ?: "",   // «Kings Pawn Opening 1...e5» → «Kings Pawn Opening»
                pgn, jsStr(white["username"]), jsStr(black["username"]), orEmpty(white["rating"]), orEmpty(black["rating"]),
                if (jsStr(white["result"]) == "win") "1-0" else if (jsStr(black["result"]) == "win") "0-1" else "1/2-1/2",
            )
        }.filter { it.src.isNotEmpty() }
    }
}
