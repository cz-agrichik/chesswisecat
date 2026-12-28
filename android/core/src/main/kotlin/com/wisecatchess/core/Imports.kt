package com.wisecatchess.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import java.time.Instant
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.time.ZoneId
import kotlin.random.Random

/**
 * A game opened in «Анализ партии» (the site's app/game.js — localStorage chesswisecat.imports.v1, here
 * files/imports.json, the same JSON; on this device only, not synced): id 'i…', t0 when it was played (its Date, else
 * when opened), t when opened, c the child's side ('w' | 'b'; null — both looked at), m the moves (UCI), R its result
 * ('1-0' | '0-1' | '1/2-1/2' | '*'), W, B the names, WE, BE their Elo as written, nm its name, ds its description, pgn
 * the text as it came (for ⬇), src where from ('lichess:…' | 'chesscom:…': opened there before — marked), mine (1 —
 * moved «В мои игры» by the site's v140: those become the child's games on the next look).
 */
@Serializable
data class ImpRec(
    val id: String, val imp: Int = 1, val t0: Long = 0, val t: Long = 0, val c: String? = null, val m: String = "",
    val R: String = "*", val W: String = "?", val B: String = "?", val WE: String = "", val BE: String = "",
    var nm: String = "", var ds: String = "", val pgn: String = "", val src: String? = null, val mine: Int? = null,
) {
    val moves: List<String> get() = if (m.isEmpty()) emptyList() else m.split(' ')
    val finished: Boolean get() = R in RESULTS
    /** The sides its analysis looks at (the site's sidesOf): the child's; not known — both. */
    val sides: List<Char> get() = c?.let { listOf(it[0]) } ?: listOf('w', 'b')
    /** A player's name by side. */
    fun name(side: Char) = if (side == 'w') W else B
    companion object { val RESULTS = listOf("1-0", "0-1", "1/2-1/2") }
}

/** A game read from a PGN: its tags, its moves (UCI) and its text. */
data class PgnGame(val tags: Map<String, String>, val ucis: List<String>, val pgn: String)

object Imports {
    const val FILE = "imports.json"
    /** The games kept per player (the oldest go). */
    const val MAX = 300
    private val J = Json { ignoreUnknownKeys = true; explicitNulls = false; encodeDefaults = true }
    private val SER = MapSerializer(String.serializer(), ListSerializer(ImpRec.serializer()))

    /** playerId → the games, newest first (anything unreadable — none; a game unreadable — left out). */
    fun parse(text: String?): MutableMap<String, MutableList<ImpRec>> {
        val o = runCatching { J.parseToJsonElement(text ?: return mutableMapOf()) as JsonObject }.getOrNull() ?: return mutableMapOf()
        val out = mutableMapOf<String, MutableList<ImpRec>>()
        for ((pid, v) in o) {
            val list = (v as? kotlinx.serialization.json.JsonArray)?.mapNotNull { runCatching { J.decodeFromJsonElement(ImpRec.serializer(), it) }.getOrNull() }
            if (!list.isNullOrEmpty()) out[pid] = list.toMutableList()
        }
        return out
    }
    fun encode(all: Map<String, List<ImpRec>>): String = J.encodeToString(SER, all.filterValues { it.isNotEmpty() }.mapValues { it.value.take(MAX) })

    /* ---------- reading a PGN (the site's readPgn) ---------- */
    // JavaScript's \s: the spaces of Unicode too (a PGN from a phone's notes may have them)
    private const val S = "[\\t\\n\\u000B\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]"
    private val EVENT = Regex("^\\[Event$S", RegexOption.MULTILINE)
    private val TAG = Regex("^$S*\\[(\\w+)$S+\"((?:[^\"\\\\]|\\\\.)*)\"$S*\\]$S*$", RegexOption.MULTILINE)
    private val UNESC = Regex("\\\\(.)")
    private val COMMENT = Regex("\\{[^}]*\\}")
    private val LINE = Regex(";[^\\n]*")
    private val VAR = Regex("\\([^()]*\\)")
    private val NAG = Regex("\\$\\d+")
    private val SPACE = Regex("$S+")
    private val NUM = Regex("^\\d+\\.(\\.\\.)?")
    private val EXCL = Regex("[!?]+$")
    private val RESULT = Regex("^(1-0|0-1|1/2-1/2|\\*)$")
    private val DOTS = Regex("^\\d+\\.+$")
    private fun jsTrim(s: String) = s.replace(Regex("^$S+|$S+$"), "")

    /** A file's text → its games; a game whose moves can't be read, or from a position of its own — dropped (bad — how
     *  many). */
    fun readPgn(text: String): Pair<List<PgnGame>, Int> {
        val t = text.replace(Regex("\r\n?"), "\n").removePrefix("\uFEFF")
        val starts = EVENT.findAll(t).map { it.range.first }.toList()
        val parts = if (starts.isEmpty()) listOf(t) else starts.mapIndexed { i, x -> t.substring(x, starts.getOrElse(i + 1) { t.length }) }
        val games = mutableListOf<PgnGame>(); var bad = 0
        for (pgn in parts.filter { jsTrim(it).isNotEmpty() }) {
            val tags = LinkedHashMap<String, String>()
            var body = TAG.replace(pgn) { m -> tags[m.groupValues[1]] = UNESC.replace(m.groupValues[2], "$1"); "" }
            if (tags["FEN"] != null && tags["SetUp"] == "1") { bad++; continue }   // from a position of its own: not for now
            // the comments, the variations, the NAGs, the move numbers, the result — out; the moves (SAN) left
            body = LINE.replace(COMMENT.replace(body, " "), " ")
            var k = 0
            while (k < 20 && VAR.containsMatchIn(body)) { body = VAR.replace(body, " "); k++ }
            val toks = NAG.replace(body, " ").split(SPACE).map { EXCL.replace(NUM.replace(it, ""), "") }
                .filter { it.isNotEmpty() && !RESULT.matches(it) && !DOTS.matches(it) }
            var st = Chess.parseFEN(Chess.START); val ucis = mutableListOf<String>(); var ok = true
            for (san in toks) {
                val want = san.replace(Regex("[+#]"), "").let { if (it == "0-0-0") "O-O-O" else if (it == "0-0") "O-O" else it }
                val m = Chess.legal(st).firstOrNull { GameRules.san(st, it).replace(Regex("[+#]"), "") == want }
                if (m == null) { ok = false; break }
                ucis += m.uci; st = Chess.make(st, m)
            }
            if (!ok || ucis.isEmpty()) { bad++; continue }
            games += PgnGame(tags, ucis, jsTrim(pgn))
        }
        return games to bad
    }

    /** A game read → a record of the store (the site's impRec): c — the child's side (null — both); its date (noon,
     *  this phone's time), else now. */
    fun recOf(g: PgnGame, c: String?, now: Long, i: Int, zone: ZoneId = ZoneId.systemDefault(), rnd: Random = Random.Default): ImpRec {
        val w = g.tags["White"].orEmpty().trim().ifEmpty { "?" }; val b = g.tags["Black"].orEmpty().trim().ifEmpty { "?" }
        val d = Regex("""^(\d{4})\.(\d{2})\.(\d{2})$""").find(g.tags["Date"].orEmpty())
        // as JavaScript's new Date(y, m − 1, d, 12): a month or a day past its end — on into the next
        val t0 = d?.let { runCatching {
            LocalDateTime.of(it.groupValues[1].toInt(), 1, 1, 12, 0).plusMonths(it.groupValues[2].toLong() - 1).plusDays(it.groupValues[3].toLong() - 1)
                .atZone(zone).toInstant().toEpochMilli()
        }.getOrNull() } ?: now
        val ev = g.tags["Event"].orEmpty().trim()
        val id = "i" + (now + i).toString(36) + (1..3).map { "0123456789abcdefghijklmnopqrstuvwxyz"[rnd.nextInt(36)] }.joinToString("")
        return ImpRec(id, 1, t0, now - i, c, g.ucis.joinToString(" "), g.tags["Result"].takeIf { it in ImpRec.RESULTS } ?: "*", w, b,
            g.tags["WhiteElo"].orEmpty(), g.tags["BlackElo"].orEmpty(), if (ev.isNotEmpty() && ev != "?") ev.take(Games.NAME_MAX) else "", "", g.pgn.take(20000))
    }

    /** A game picked on Lichess or Chess.com (r — its PGN read) → a record (the site's sitePick «Открыть выбранные»):
     *  the player's side, when it was played and where from; the names, the ratings and the result as the site gave
     *  them; no name of its own. */
    fun picked(g: SiteGame, r: PgnGame, now: Long, i: Int, zone: ZoneId = ZoneId.systemDefault(), rnd: Random = Random.Default): ImpRec =
        recOf(r, g.me, now, i, zone, rnd).copy(t0 = g.t, src = g.src, nm = "", W = g.W, B = g.B, WE = g.WE, BE = g.BE, R = g.R)

    /** The names met in the games, the most frequent first (up to 6): «Чьи ходы разбирать?». */
    fun names(games: List<PgnGame>): List<String> {
        val count = LinkedHashMap<String, Int>()
        for (g in games) for (k in listOf("White", "Black")) { val n = g.tags[k].orEmpty().trim(); if (n.isNotEmpty() && n != "?") count[n] = (count[n] ?: 0) + 1 }
        return count.entries.sortedByDescending { it.value }.take(6).map { it.key }
    }
    /** The side of who in a game (null — not in it). */
    fun sideOf(g: PgnGame, who: String?): String? = when {
        who == null -> null
        g.tags["White"].orEmpty().trim() == who -> "w"
        g.tags["Black"].orEmpty().trim() == who -> "b"
        else -> null
    }

    /** How a game from elsewhere ended (the site's whyOf): by its last position — else by its PGN: lost on time
     *  (Termination says so), else a win or a loss — resigned, a draw — agreed. */
    fun whyOf(r: ImpRec): String {
        var st = Chess.parseFEN(Chess.START); val states = mutableListOf(st)
        for (u in r.moves) { val m = Chess.findMove(st, u) ?: break; st = Chess.make(st, m); states += st }
        GameRules.outcome(states, states.map(GameRules::key))?.let { return it.reason }
        val term = Regex("""\[Termination "([^"]*)"\]""").find(r.pgn)?.groupValues?.get(1).orEmpty()
        if (r.R != "1/2-1/2" && Regex("time|forfeit", RegexOption.IGNORE_CASE).containsMatchIn(term)) return "time"
        return if (r.R == "1/2-1/2") "agreed" else "resign"
    }

    /** An Elo for Maia (the site's countLevel elo): on the step of 50, 600…2600; none or unreadable — 1500. */
    fun maiaElo(x: String?): Int {
        val v = x?.trim()?.let { if (it.isEmpty()) 0.0 else it.toDoubleOrNull() }?.takeIf { it != 0.0 && !it.isNaN() } ?: 1500.0
        return (Math.round(v / 50) * 50).toInt().coerceIn(600, 2600)
    }
    /** Each side's opponent for the level by the moves: the other side's Elo of the PGN (none — 1500). */
    fun oppoOf(r: ImpRec): Map<Char, Int> = mapOf('w' to maiaElo(r.BE), 'b' to maiaElo(r.WE))

    /** ⬇ — the text as it came (the site's pgnOf for an opened game). */
    fun pgnOf(r: ImpRec): String = r.pgn + "\n"
    /** Its file: «<name> - White vs Black 2026-12-20.pgn» (the names as written, minus what a file name can't hold). */
    fun fileName(r: ImpRec, zone: ZoneId = ZoneId.systemDefault()): String {
        val d = Instant.ofEpochMilli(r.t0).atZone(zone).format(DateTimeFormatter.ofPattern("yyyy-MM-dd"))
        val nm = Games.safe(r.nm)
        return (if (nm.isNotEmpty()) "$nm - " else "") + "${Games.safe(r.W).ifEmpty { "White" }} vs ${Games.safe(r.B).ifEmpty { "Black" }} $d.pgn"
    }

    /** «В мои игры»: the child's side by the player's nicknames (one side — it); else as opened; else ask (null). */
    fun mineSide(r: ImpRec, nicks: List<String>): String? {
        val nk = nicks.map { it.lowercase() }
        val hit = listOf("w", "b").filter { c -> r.name(c[0]).trim().lowercase() in nk }
        if (r.c != null && hit.isEmpty()) return r.c
        return hit.singleOrNull()
    }

    /** An opened game → the child's own of side c (the site's outerFrom → Progress.addOuterGame): finished only, into
     *  the games by when it was played (no history entry, no rating), the newest Games.MAX_DONE kept — an older one may
     *  not stay (then null). */
    fun toOuter(p: Player, r: ImpRec, c: String, now: Long = System.currentTimeMillis(), rnd: Random = Random.Default): GameRecord? {
        if (!r.finished) return null
        fun elo(x: String) = x.trim().takeIf { Regex("""^\d{3,4}$""").matches(it) }?.toInt() ?: 0
        val res = if (r.R == "1/2-1/2") "draw" else if ((r.R == "1-0") == (c == "w")) "win" else "loss"
        val oe = elo(if (c == "w") r.BE else r.WE); val ye = elo(if (c == "w") r.WE else r.BE)
        val id = "g_" + now.toString(36) + (1..3).map { "0123456789abcdefghijklmnopqrstuvwxyz"[rnd.nextInt(36)] }.joinToString("")
        val g = Games.clean(GameRecord(id, r.t0, r.t0, c, if (oe > 0) oe else 1500, if (ye > 0) ye else Games.gameLevel(p), r.m, res, whyOf(r),
            r.nm.ifEmpty { null }, r.ds.ifEmpty { null }, if (c == "w") r.B else r.W, oe.takeIf { it > 0 }, ye.takeIf { it > 0 }, r.src ?: "pgn")) ?: return null
        if (g.res == null) return null
        val all = (p.games ?: mutableListOf()).toMutableList()
        val at = all.indexOfFirst { it.res != null && it.t < g.t }
        all.add(if (at < 0) all.size else at, g)
        val kept = all.filter { it.res == null }.take(Games.MAX_PLAYING) + all.filter { it.res != null }.take(Games.MAX_DONE)
        p.games = kept.toMutableList()
        p.updatedAt = now
        return Games.of(p, id)
    }
}
