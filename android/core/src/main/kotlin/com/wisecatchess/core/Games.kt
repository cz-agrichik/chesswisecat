package com.wisecatchess.core

import kotlinx.serialization.Serializable
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

/**
 * A stored game of the child — the site's (game/progress.js, docs/DATA.md → games): id 'g…', t0 begun, t the last move
 * (ms), c the child's colour, e Maia's level, me the child's level (Maia tells how often players of it make the child's
 * moves), m the moves (UCI, space-separated, from the start), res how it ended for the child ('win' | 'loss' | 'draw';
 * none — still being played), why (mate, stalemate, repetition, fifty, material, resign; a game played elsewhere also
 * time, agreed), nm its name, ds its description (v111; typed on the games' list).
 * A game played ELSEWHERE (the site's «В мои игры», v141; id 'g_…' — Games.isOuter): always finished, e — the
 * opponent's Elo on Maia's scale, me — the child's; op the opponent's name, oe / ye their Elo and the child's as written
 * (1…4000), src where from: 'pgn' | 'lichess:<id>' | 'chesscom:live|daily:<id>'. The app keeps them (it writes the
 * games whole): till 28.12.2026 it dropped them and made «time» / «agreed» a «resign».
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
    var op: String? = null,
    var oe: Int? = null,
    var ye: Int? = null,
    var src: String? = null,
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
    val ENDS = listOf("mate", "stalemate", "repetition", "fifty", "material", "resign", "time", "agreed")
    /** Where a game played elsewhere came from (the site's cleanGame). */
    private val SRC = Regex("""^(pgn|lichess:[A-Za-z0-9]{8}|chesscom:(live|daily):\d{1,15})$""")
    const val OPP_MAX = 60

    /** A game played elsewhere (the site's Progress.isOuterGame: «В мои игры»), not with Maia: its id is 'g_…'. */
    fun isOuter(g: GameRecord): Boolean = g.id.startsWith("g_")
    private val ID = Regex("""^g\w{1,23}$""")
    private val MOVES = Regex("""^([a-h][1-8][a-h][1-8][qrbn]?( |$))*$""")

    /** A game as the site keeps it, or null (no id): levels 600…2600, the moves only if they look like UCI, the end only
     *  if known, the name one line, the description its lines (no more than one empty line in a row). */
    /** JavaScript's \s+ (the spaces of Unicode too: a name from a PGN may have a no-break space). */
    internal val JS_SPACES = Regex("[\\t\\n\\u000B\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]+")
    fun clean(g: GameRecord): GameRecord? {
        if (!ID.matches(g.id)) return null
        val lv = { x: Int -> x.coerceIn(600, 2600) }
        val m = g.m.trim().replace(JS_SPACES, " ")
        val out = GameRecord(g.id, maxOf(0, g.t0), maxOf(0, g.t), if (g.c == "b") "b" else "w", lv(g.e), lv(g.me),
            if (MOVES.matches(m)) m.take(5000) else "")
        if (g.res in listOf("win", "loss", "draw")) { out.res = g.res; out.why = if (g.why in ENDS) g.why else "resign" }
        out.nm = g.nm?.replace(JS_SPACES, " ")?.trim()?.take(NAME_MAX)?.trim()?.ifEmpty { null }
        out.ds = g.ds?.replace(Regex("\r\n?"), "\n")?.replace(Regex("""[ \t]+$""", RegexOption.MULTILINE), "")
            ?.replace(Regex("\n{3,}"), "\n\n")?.trim()?.take(DESC_MAX)?.trim()?.ifEmpty { null }
        // a game played elsewhere: whom with, their Elo and the child's as written, where from
        out.op = g.op?.replace(JS_SPACES, " ")?.trim()?.take(OPP_MAX)?.trim()?.ifEmpty { null }
        out.oe = g.oe?.takeIf { it in 1..4000 }
        out.ye = g.ye?.takeIf { it in 1..4000 }
        out.src = g.src?.takeIf { SRC.matches(it) }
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

    /** A new game: the child's colour, Maia's level, the child's level; rated — the game rating changes at its end
     *  (ratedGames: the newest first, at most 20). Goes to the history as begun. */
    fun start(p: Player, color: String, elo: Int, me: Int, rated: Boolean = false, now: Long = System.currentTimeMillis(), rnd: () -> Double = Math::random): GameRecord {
        val tail = buildString { repeat(3) { append("0123456789abcdefghijklmnopqrstuvwxyz"[(rnd() * 36).toInt().coerceIn(0, 35)]) } }
        val g = clean(GameRecord("g" + now.toString(36) + tail, now, now, color, elo, me))!!
        if (rated) p.ratedGames = (listOf(g.id) + p.ratedGames).take(MAX_PLAYING).toMutableList()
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

    /** The end: how it went for the child and why. Goes to the history. A rated game — the game rating changes: the
     *  change (else null). */
    fun end(p: Player, id: String, res: String, why: String, now: Long = System.currentTimeMillis()): RatingChange? {
        val g = of(p, id) ?: return null
        if (g.finished) return null
        g.res = res; g.why = why; g.t = now
        entry(p, g, res, now)
        p.updatedAt = now
        return settleRated(p, now).firstOrNull { it.id == id }
    }

    // ---------- the game rating (the site's v124: «▶ Играть») ----------
    data class RatingChange(val id: String, val before: Int, val after: Int)

    /** Maia's level for a rated game: the game rating on the level's step, within the levels Maia has. */
    fun gameLevel(p: Player): Int =
        (Math.round(p.gameRating.toDouble() / Config.GAME_STEP) * Config.GAME_STEP).toInt().coerceIn(Config.GAME_MIN, Config.GAME_MAX)
    fun isRated(p: Player, id: String): Boolean = id in p.ratedGames

    /** The rated games that have ended (here or on the site) change the game rating, once each, in the list's order: Elo
     *  against Maia's level — a win 1, a draw ½, a loss 0 (the site's settleRated); a game no longer there (deleted
     *  before its end) — not rated, dropped. The changes. */
    fun settleRated(p: Player, now: Long = System.currentTimeMillis()): List<RatingChange> {
        val out = ArrayList<RatingChange>(); val left = ArrayList<String>()
        for (id in p.ratedGames) {
            val g = of(p, id) ?: continue
            if (!g.finished) { left += id; continue }
            val s = when (g.res) { "win" -> 1.0; "draw" -> 0.5; else -> 0.0 }
            val before = p.gameRating
            val expected = 1 / (1 + Math.pow(10.0, (g.e - before) / 400.0))
            p.gameRating = maxOf(Config.GAME_RATING_FLOOR, Math.round(before + Config.GAME_RATING_K * (s - expected)).toInt())
            out += RatingChange(id, before, p.gameRating)
        }
        if (out.isNotEmpty() || left.size != p.ratedGames.size) { p.ratedGames = left; p.updatedAt = now }
        return out
    }

    fun delete(p: Player, id: String, now: Long = System.currentTimeMillis()) {
        if (of(p, id) == null) return
        p.games = p.games!!.filter { it.id != id }.toMutableList().ifEmpty { null }
        Mistakes.removeGame(p, id)   // its mistakes in «Ошибки» go too (the site's removeGame)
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
     * White, Black, Result), who played whom (the child by name — a human; Maia — a program, her level; a game played
     * elsewhere — the opponent by name, a human, the Elo as written, Site — the game on Lichess / Chess.com), when (local
     * and UTC), how it ended, how many plies; the description a comment before the moves; the moves in short notation,
     * lines of at most 80 characters. A game not finished — «*». you — the child's name when it has none.
     */
    fun pgn(p: Player, g: GameRecord, event: String, you: String, zone: ZoneId = ZoneId.systemDefault()): String {
        val line = GameRules.line(g.moves)
        val sans = line.moves.mapIndexed { i, m -> GameRules.san(line.states[i], m) }
        val d = Instant.ofEpochMilli(g.t0)
        val local = d.atZone(zone); val utc = d.atZone(ZoneOffset.UTC)
        val date = DateTimeFormatter.ofPattern("yyyy.MM.dd"); val time = DateTimeFormatter.ofPattern("HH:mm:ss")
        val far = isOuter(g)   // played elsewhere: whom with as written, both people; with Maia — a program, her level
        val me = p.name.ifEmpty { you }; val maia = if (far) g.op ?: "?" else "Maia ${g.e}"; val mine = g.c == "w"
        val result = when (g.res) { null -> "*"; "draw" -> "1/2-1/2"; else -> if ((g.res == "win") == mine) "1-0" else "0-1" }
        val term = mapOf("resign" to "Resignation", "mate" to "Checkmate", "stalemate" to "Stalemate", "repetition" to "Threefold repetition",
            "fifty" to "Fifty-move rule", "material" to "Insufficient material", "time" to "Time forfeit", "agreed" to "Draw agreed")
        // played on Lichess, on Chess.com: the game there
        val site = g.src?.takeIf { far }?.let { s ->
            when {
                s.startsWith("lichess:") -> "https://lichess.org/" + s.substring(8)
                s.startsWith("chesscom:") -> "https://www.chess.com/game/" + s.substring(9).replaceFirst(':', '/')
                else -> null
            }
        }
        fun tag(k: String, v: Any) = "[$k \"${v.toString().replace(Regex("""["\\]"""), "")}\"]"
        fun side(c: String, me: Any, maia: Any) = if (c == g.c) me else maia
        val head = listOfNotNull(
            tag("Event", g.nm ?: event), tag("Site", site ?: "https://wisecatchess.com"), tag("Date", local.format(date)), tag("Round", "-"),
            tag("White", if (mine) me else maia), tag("Black", if (mine) maia else me), tag("Result", result),
            // the Elo: with Maia — the child's level and hers; played elsewhere — both as written (none — left out)
            tag("WhiteElo", if (far) side("w", g.ye ?: "", g.oe ?: "") else side("w", g.me.takeIf { it != 0 } ?: "", g.e)),
            tag("BlackElo", if (far) side("b", g.ye ?: "", g.oe ?: "") else side("b", g.me.takeIf { it != 0 } ?: "", g.e)),
            tag("WhiteType", side("w", "human", if (far) "human" else "program")), tag("BlackType", side("b", "human", if (far) "human" else "program")),
            tag("UTCDate", utc.format(date)), tag("UTCTime", utc.format(time)), tag("StartTime", local.format(time)), tag("TimeControl", "-"),
            tag("Termination", when { g.res == null -> "Unterminated"; g.why == "resign" -> "Resignation"; g.why == "time" -> "Time forfeit"; else -> "Normal" }),
            g.res?.let { tag("EndReason", term[g.why] ?: g.why ?: "") }, tag("PlyCount", sans.size),
            tag("Annotator", if (far) "wisecatchess.com" else "Maia-3 (CSSLab) · wisecatchess.com"),
        ).filter { !it.endsWith(" \"\"]") }
        val note = g.ds?.let { "{" + it.replace('{', '(').replace('}', ')').replace(Regex("""\s+"""), " ").trim() + "} " } ?: ""
        val body = note + sans.mapIndexed { i, x -> (if (i % 2 == 1) "" else "${i / 2 + 1}. ") + x }.joinToString(" ") + " " + result
        val lines = ArrayList<String>(); var cur = ""
        for (w in body.split(' ')) { if (cur.isNotEmpty() && (cur + " " + w).length > 80) { lines += cur; cur = w } else cur = if (cur.isEmpty()) w else "$cur $w" }
        if (cur.isNotEmpty()) lines += cur
        // a line that starts with «%» is an escape in PGN: a word of the description there gets a space before it
        return head.joinToString("\n") + "\n\n" + lines.joinToString("\n") { if (it.startsWith("%")) " $it" else it } + "\n"
    }

    /** A name as a file name can hold it (the site's safe): no \\ / : * ? " < > | # & ' %, the spaces one. */
    internal fun safe(x: String?) = (x ?: "").replace(Regex("""[\\/:*?"<>|#&'%]+"""), "").replace(Regex("""\s+"""), " ").trim()

    /** «⬇ Скачать все PGN» (the site's allPgn): every finished game, the oldest first, a blank line between them; event —
     *  a game's Event when it has no name of its own. */
    fun allPgn(p: Player, event: (GameRecord) -> String, you: String, zone: ZoneId = ZoneId.systemDefault()): String =
        list(p).filter { it.finished }.sortedBy { it.t0 }.joinToString("\n") { pgn(p, it, event(it), you, zone) }
    /** Its file (the site's allFileOf): «<name> vs Maia - 12 games 2026-12-28.pgn». */
    fun allFileName(p: Player, today: LocalDate = LocalDate.now()): String =
        "${safe(p.name).ifEmpty { "player" }} vs Maia - ${list(p).count { it.finished }} games ${today.format(DateTimeFormatter.ofPattern("yyyy-MM-dd"))}.pgn"

    /** The file: «<name> vs Maia 1100 2026-12-20 18-05.pgn» (played elsewhere — the opponent's name, none — «opponent»);
     *  a game with a name — that first: «<game> - <name> vs …». */
    fun fileName(p: Player, g: GameRecord, zone: ZoneId = ZoneId.systemDefault()): String {
        val who = safe(p.name).ifEmpty { "player" }
        val opp = if (isOuter(g)) safe(g.op).ifEmpty { "opponent" } else "Maia ${g.e}"
        val (w, b) = if (g.c == "w") who to opp else opp to who
        val d = Instant.ofEpochMilli(g.t0).atZone(zone).format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH-mm"))
        return (if (safe(g.nm).isNotEmpty()) safe(g.nm) + " - " else "") + "$w vs $b $d.pgn"
    }
}
