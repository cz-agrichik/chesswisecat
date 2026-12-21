package com.wisecatchess.core

import kotlinx.serialization.Serializable
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

/**
 * A stored game with Maia — the site's (game/progress.js, docs/DATA.md → games): id 'g…', t0 begun, t the last move
 * (ms), c the child's colour, e Maia's level, me the child's level (Maia tells how often players of it make the child's
 * moves), m the moves (UCI, space-separated, from the start), res how it ended for the child ('win' | 'loss' | 'draw';
 * none — still being played), why (mate, stalemate, repetition, fifty, material, resign), nm its name, ds its
 * description (v111; typed on the games' list).
 */
@Serializable
data class GameRecord(
    val id: String,
    var t0: Long = 0,
    var t: Long = 0,
    var c: String = "w",
    var e: Int = 600,
    var me: Int = 600,
    var m: String = "",
    var res: String? = null,
    var why: String? = null,
    var nm: String? = null,
    var ds: String? = null,
) {
    val moves: List<String> get() = if (m.isEmpty()) emptyList() else m.split(' ')
    val finished: Boolean get() = res != null
}

/** The games of a player — the site's Progress.startGame / gameMove / endGame / deleteGame / setGameInfo and its
 *  cleaning on load (cleanGame), the history rows (k 'g'), the PGN (app/game.js pgnOf). GamesTest. */
object Games {
    const val MAX_DONE = 100          // finished games kept (the oldest go)
    const val MAX_PLAYING = 20        // games being played
    const val NAME_MAX = 80
    const val DESC_MAX = 1000
    val ENDS = listOf("mate", "stalemate", "repetition", "fifty", "material", "resign")
    private val ID = Regex("""^g\w{1,23}$""")
    private val MOVES = Regex("""^([a-h][1-8][a-h][1-8][qrbn]?( |$))*$""")

    /** A game as the site keeps it, or null (no id): levels 600…2600, the moves only if they look like UCI, the end only
     *  if known, the name one line, the description its lines (no more than one empty line in a row). */
    fun clean(g: GameRecord): GameRecord? {
        if (!ID.matches(g.id)) return null
        val lv = { x: Int -> x.coerceIn(600, 2600) }
        val m = g.m.trim().replace(Regex("""\s+"""), " ")
        val out = GameRecord(g.id, maxOf(0, g.t0), maxOf(0, g.t), if (g.c == "b") "b" else "w", lv(g.e), lv(g.me),
            if (MOVES.matches(m)) m.take(5000) else "")
        if (g.res in listOf("win", "loss", "draw")) { out.res = g.res; out.why = if (g.why in ENDS) g.why else "resign" }
        out.nm = g.nm?.replace(Regex("""\s+"""), " ")?.trim()?.take(NAME_MAX)?.trim()?.ifEmpty { null }
        out.ds = g.ds?.replace(Regex("\r\n?"), "\n")?.replace(Regex("""[ \t]+$""", RegexOption.MULTILINE), "")
            ?.replace(Regex("\n{3,}"), "\n\n")?.trim()?.take(DESC_MAX)?.trim()?.ifEmpty { null }
        return out
    }

    /** On load (the phone's file, the account): every game cleaned, none — no field (as the site). */
    fun cleanAll(p: Player) {
        val gs = p.games?.mapNotNull(::clean)?.take(MAX_DONE + MAX_PLAYING)
        p.games = if (gs.isNullOrEmpty()) null else gs.toMutableList()
    }

    fun list(p: Player): List<GameRecord> = p.games ?: emptyList()
    fun of(p: Player, id: String): GameRecord? = p.games?.firstOrNull { it.id == id }

    private fun entry(p: Player, g: GameRecord, v: String, now: Long) {
        p.history.add(0, HistoryEntry(now, g.id, v, g.e, 0, 0, p.rating, k = "g", m = g.c, x = if (v == "start") null else g.why))
        while (p.history.size > Config.HISTORY_MAX) p.history.removeAt(p.history.size - 1)
    }

    /** A new game: the child's colour, Maia's level, the child's level. Goes to the history as begun. */
    fun start(p: Player, color: String, elo: Int, me: Int, now: Long = System.currentTimeMillis(), rnd: () -> Double = Math::random): GameRecord {
        val tail = buildString { repeat(3) { append("0123456789abcdefghijklmnopqrstuvwxyz"[(rnd() * 36).toInt().coerceIn(0, 35)]) } }
        val g = clean(GameRecord("g" + now.toString(36) + tail, now, now, color, elo, me))!!
        val all = listOf(g) + list(p)   // newest first
        p.games = (all.filter { !it.finished }.take(MAX_PLAYING) + all.filter { it.finished }.take(MAX_DONE)).toMutableList()
        entry(p, g, "start", now)
        p.updatedAt = now
        return g
    }

    /** A move of the game (the child's or Maia's), kept at once: a game can be left and continued. */
    fun move(p: Player, id: String, uci: String, now: Long = System.currentTimeMillis()) {
        val g = of(p, id) ?: return
        if (g.finished) return
        g.m = if (g.m.isEmpty()) uci else g.m + " " + uci
        g.t = now; p.updatedAt = now
    }

    /** The end: how it went for the child and why. Goes to the history. */
    fun end(p: Player, id: String, res: String, why: String, now: Long = System.currentTimeMillis()) {
        val g = of(p, id) ?: return
        if (g.finished) return
        g.res = res; g.why = why; g.t = now
        entry(p, g, res, now)
        p.updatedAt = now
    }

    fun delete(p: Player, id: String, now: Long = System.currentTimeMillis()) {
        if (of(p, id) == null) return
        p.games = p.games!!.filter { it.id != id }.toMutableList().ifEmpty { null }
        p.updatedAt = now
    }

    /** A game's name and description (empty — none), cleaned as on load. */
    fun setInfo(p: Player, id: String, nm: String?, ds: String?, now: Long = System.currentTimeMillis()): GameRecord? {
        val g = of(p, id) ?: return null
        val c = clean(g.copy(nm = nm, ds = ds))!!
        g.nm = c.nm; g.ds = c.ds
        p.updatedAt = now
        return g
    }

    /** The child's level for games: the Lichess rapid its puzzle rating means, on the step (the site's myLevel). */
    fun myLevel(rating: Int, min: Int = 600, max: Int = 2600, step: Int = 50): Int =
        (Math.round((Levels.rapidOf(rating) ?: min).toDouble() / step) * step).toInt().coerceIn(min, max)

    /**
     * A game as PGN — the site's pgnOf: the seven tags (Event — its name if it has one, else `event`; Site, Date, Round,
     * White, Black, Result), who played whom (the child by name — a human; Maia — a program, her level), when (local
     * and UTC), how it ended, how many plies; the description a comment before the moves; the moves in short notation,
     * lines of at most 80 characters. A game not finished — «*». you — the child's name when it has none.
     */
    fun pgn(p: Player, g: GameRecord, event: String, you: String, zone: ZoneId = ZoneId.systemDefault()): String {
        val line = GameRules.line(g.moves)
        val sans = line.moves.mapIndexed { i, m -> GameRules.san(line.states[i], m) }
        val d = Instant.ofEpochMilli(g.t0)
        val local = d.atZone(zone); val utc = d.atZone(ZoneOffset.UTC)
        val date = DateTimeFormatter.ofPattern("yyyy.MM.dd"); val time = DateTimeFormatter.ofPattern("HH:mm:ss")
        val me = p.name.ifEmpty { you }; val maia = "Maia ${g.e}"; val mine = g.c == "w"
        val result = when (g.res) { null -> "*"; "draw" -> "1/2-1/2"; else -> if ((g.res == "win") == mine) "1-0" else "0-1" }
        val term = mapOf("resign" to "Resignation", "mate" to "Checkmate", "stalemate" to "Stalemate", "repetition" to "Threefold repetition",
            "fifty" to "Fifty-move rule", "material" to "Insufficient material")
        fun tag(k: String, v: Any) = "[$k \"${v.toString().replace(Regex("""["\\]"""), "")}\"]"
        fun side(c: String, me: Any, maia: Any) = if (c == g.c) me else maia
        val head = listOfNotNull(
            tag("Event", g.nm ?: event), tag("Site", "https://wisecatchess.com"), tag("Date", local.format(date)), tag("Round", "-"),
            tag("White", if (mine) me else maia), tag("Black", if (mine) maia else me), tag("Result", result),
            tag("WhiteElo", side("w", g.me.takeIf { it != 0 } ?: "", g.e)), tag("BlackElo", side("b", g.me.takeIf { it != 0 } ?: "", g.e)),   // none — left out
            tag("WhiteType", side("w", "human", "program")), tag("BlackType", side("b", "human", "program")),
            tag("UTCDate", utc.format(date)), tag("UTCTime", utc.format(time)), tag("StartTime", local.format(time)), tag("TimeControl", "-"),
            tag("Termination", if (g.res == null) "Unterminated" else if (g.why == "resign") "Resignation" else "Normal"),
            g.res?.let { tag("EndReason", term[g.why] ?: g.why ?: "") }, tag("PlyCount", sans.size),
            tag("Annotator", "Maia-3 (CSSLab) · wisecatchess.com"),
        ).filter { !it.endsWith(" \"\"]") }
        val note = g.ds?.let { "{" + it.replace('{', '(').replace('}', ')').replace(Regex("""\s+"""), " ").trim() + "} " } ?: ""
        val body = note + sans.mapIndexed { i, x -> (if (i % 2 == 1) "" else "${i / 2 + 1}. ") + x }.joinToString(" ") + " " + result
        val lines = ArrayList<String>(); var cur = ""
        for (w in body.split(' ')) { if (cur.isNotEmpty() && (cur + " " + w).length > 80) { lines += cur; cur = w } else cur = if (cur.isEmpty()) w else "$cur $w" }
        if (cur.isNotEmpty()) lines += cur
        // a line that starts with «%» is an escape in PGN: a word of the description there gets a space before it
        return head.joinToString("\n") + "\n\n" + lines.joinToString("\n") { if (it.startsWith("%")) " $it" else it } + "\n"
    }

    /** The file: «<name> vs Maia 1100 2026-12-20 18-05.pgn»; a game with a name — that first: «<game> - <name> vs …». */
    fun fileName(p: Player, g: GameRecord, zone: ZoneId = ZoneId.systemDefault()): String {
        fun safe(x: String?) = (x ?: "").replace(Regex("""[\\/:*?"<>|#&'%]+"""), "").replace(Regex("""\s+"""), " ").trim()
        val who = safe(p.name).ifEmpty { "player" }
        val (w, b) = if (g.c == "w") who to "Maia ${g.e}" else "Maia ${g.e}" to who
        val d = Instant.ofEpochMilli(g.t0).atZone(zone).format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH-mm"))
        return (if (safe(g.nm).isNotEmpty()) safe(g.nm) + " - " else "") + "$w vs $b $d.pgn"
    }
}
