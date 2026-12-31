package com.wisecatchess.core

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

/* A player and their progress — the site's format (docs/DATA.md → "Игрок"): it goes to the account as it is
   (Family.kt → familyToAccount: every field; the fields this app doesn't know are kept from what was read). */

/** A whole opening gone through: runs, the best result, the points window (t0 — when it opened, got — earned in it). */
@Serializable
data class OpeningStat(var n: Int = 0, var best: Int = 0, var t0: Long = 0, var got: Int = 0)

/** Opening cards: on — the openings studied in lessons, fam — "all familiar", mv — the level of each learned move
 *  ("<position> <uci>"), lv — the old per-opening levels (converted to mv when the openings are there). */
@Serializable
data class DrillState(
    val on: MutableMap<String, Boolean> = mutableMapOf(),
    var fam: MutableMap<String, Boolean>? = null,
    val mv: MutableMap<String, Int> = mutableMapOf(),
    var lv: MutableMap<String, MutableMap<String, Int>>? = null,
)

@Serializable
data class Lesson(var num: Int, var pts: Int = 0, var n: Int = 0, var clean: Int = 0, var r0: Int = 0, var r1: Int? = null)

/** A history entry, newest first: a puzzle { t, id, v: book id, r: puzzle rating, s: points, d: rating change, R: rating after };
 *  k: 'o' an opening run (id the opening, s its points), 'd' an opening card (v the position's FEN, m the move "1…c5",
 *  x 'shown' | 'ok' | 'fail'), 'r' the rating set by hand (old histories: r before, R after). */
@Serializable
data class HistoryEntry(
    val t: Long,
    val id: String,
    val v: String = "",
    val r: Int = 0,
    val s: Int = 0,
    val d: Int = 0,
    @SerialName("R") val ratingAfter: Int = 0,
    val k: String? = null,
    val m: String? = null,
    val x: String? = null,
)

@Serializable
data class Player(
    val id: String,
    var v: Int = 2,
    var name: String,
    var avatar: String = "🐱",
    var rating: Int = Config.RATING_START,
    var bestRating: Int = Config.RATING_START,
    var points: Int = 0,
    var played: Int = 0,
    var clean: Int = 0,
    var best: MutableMap<String, Int> = mutableMapOf(),
    var recent: MutableList<String> = mutableListOf(),
    var lesson: Lesson? = null,
    var lessonsDone: Int = 0,
    var pauseSec: Int = Config.MISTAKE_PAUSE_SEC,
    var lang: String = "ru",
    var gender: String = "n",
    var history: MutableList<HistoryEntry> = mutableListOf(),
    /** The puzzle level set by a grown-up (null — by the rating). */
    var level: Int? = null,
    var openings: MutableMap<String, OpeningStat> = mutableMapOf(),
    /** % of a lesson's cards that are opening cards. */
    var openingShare: Int = Config.DRILL_DEFAULT_SHARE,
    var drill: DrillState = DrillState(),
    /** Games with Maia, newest first (Games.kt; none — no field, as on the site). */
    var games: MutableList<GameRecord>? = null,
    /** A book in lessons (the main Solve; site v114): 'p' — more often, 'off' — never; not there — as usual. */
    var books: MutableMap<String, String> = mutableMapOf(),
    /** The weight of the normal flow beside the books marked «more often» (0…Config.BOOK_FLOW_MAX; site v115). */
    var bookFlow: Int = Config.BOOK_FLOW,
    /** The game rating (site v124): Elo by the rated games with Maia (Games.settleRated). */
    var gameRating: Int = Config.GAME_RATING_START,
    /** The rated games still being played (ids, newest first, at most 20): rated once they end. */
    var ratedGames: MutableList<String> = mutableListOf(),
    /** % of a lesson's cards that are the child's own mistakes («Ошибки»; site v132; the shares of openingShare; 0 — none). */
    var mistakeShare: Int = 0,
    /** «Ошибки» (site v143): the book of the child's mistakes as the account keeps it — kept as it came (a newer site's
     *  fields in it stay), read through Mistakes.items (cleaned as the site's cleanMbook); none — empty. */
    var mbook: JsonElement? = null,
    /** The nicknames on chess sites (the site's v140: Lichess, Chess.com…): by them a game from elsewhere knows the
     *  child's side («В мои игры»). Up to 10, each up to 40 letters, no repeats (letter case aside); none — no field. */
    var nicks: MutableList<String>? = null,
    /** The level the child's games are analysed at (site v157, «Ошибки ищем на уровне …»): 600…2600 by 100; none — 800
     *  (Progress.mkLevel). */
    var mklv: Int? = null,
    var createdAt: Long = 0,
    var updatedAt: Long = 0,
) {
    /** What the puzzles are picked by: the level set by hand, else the rating. */
    val pickLevel: Int get() = level ?: rating
}

/** The Easter egg: a player named «Папакот» (any case, spaces or dashes) gets the grown-up openings (the site's App.isPapakot). */
val Player?.isPapakot: Boolean
    get() = this != null && name.lowercase().replace('ё', 'е').replace(Regex("""[\s\-_.]"""), "") in listOf("папакот", "papakot")

/** How a puzzle went. */
data class PuzzleResult(val mistakes: Int, val guided: Boolean)

/** What a finished puzzle changed — for the screens. lessonDone: the lesson that this puzzle completed. */
data class Recorded(val points: Int, val win: Boolean, val rating: Int, val delta: Int, val lesson: Lesson, val lessonDone: Lesson?)

object Progress {
    // ---------- the books in lessons (site v114/v115) ----------
    val BOOK_MODES = listOf("p", "off")

    /** How a book goes into the main Solve: "p" — more often, "off" — never, null — as usual. */
    fun bookMode(p: Player, id: String): String? = p.books[id]?.takeIf { it in BOOK_MODES }
    /** Set it (null or anything else — as usual). */
    fun setBookMode(p: Player, id: String, mode: String?, now: Long = System.currentTimeMillis()) {
        if (mode in BOOK_MODES) p.books[id] = mode!! else p.books.remove(id)
        p.updatedAt = now
    }
    fun setBookFlow(p: Player, w: Int, now: Long = System.currentTimeMillis()) {
        if (w in 0..Config.BOOK_FLOW_MAX && w != p.bookFlow) { p.bookFlow = w; p.updatedAt = now }
    }

    /** On load (the phone's file, the account) — as the site's sanitize: the book marks with a known mode only (at most
     *  200, an id of at most 40), the flow's weight 0…max (else the default), the game rating not below the floor, the
     *  rated games — ids of games (at most 20). */
    fun cleanLoaded(p: Player) {
        val books = LinkedHashMap<String, String>()
        for ((k, m) in p.books.entries.take(200)) if (m in BOOK_MODES) books[k.take(40)] = m
        p.books = books
        if (p.bookFlow !in 0..Config.BOOK_FLOW_MAX) p.bookFlow = Config.BOOK_FLOW
        if (p.mistakeShare !in Config.DRILL_SHARES) p.mistakeShare = 0
        p.nicks = cleanNicks(p.nicks.orEmpty()).toMutableList().ifEmpty { null }
        p.mklv = cleanMkLevel(p.mklv).takeIf { it != MK_LEVEL }
        p.gameRating = maxOf(Config.GAME_RATING_FLOOR, p.gameRating)
        p.ratedGames = p.ratedGames.filter { RATED_ID.matches(it) }.take(20).toMutableList()
    }
    private val RATED_ID = Regex("""^g\w{1,23}$""")

    // ---------- openings ----------
    private const val HOUR = 3_600_000L

    /** An opening's points window: (t0, got, ends) — when it started and the best result earned in it; null — none open now. */
    data class Window(val t0: Long, val got: Int, val ends: Long)
    fun openingWindow(p: Player, id: String, now: Long = System.currentTimeMillis()): Window? {
        val o = p.openings[id] ?: return null
        val w = Config.OP_WINDOW_HOURS * HOUR
        return if (o.t0 != 0L && now - o.t0 < w) Window(o.t0, o.got, o.t0 + w) else null
    }

    data class OpeningRecorded(val award: Int, val total: Int, val before: Int, val lesson: Lesson, val lessonDone: Lesson?)
    /** A finished run: only the points not earned yet in the current window (to the player and the lesson); the history. */
    fun recordOpening(p: Player, id: String, total: Int, now: Long = System.currentTimeMillis()): OpeningRecorded {
        val l = lessonOf(p)
        val o = (p.openings[id] ?: OpeningStat()).copy()
        if (openingWindow(p, id, now) == null) { o.t0 = now; o.got = 0 }
        val before = o.got; val award = maxOf(0, total - before)
        o.got = maxOf(before, total); o.n++; o.best = maxOf(o.best, total)
        p.openings[id] = o
        p.points += award; l.pts += award
        p.history.add(0, HistoryEntry(now, id, "", total, award, 0, p.rating, k = "o"))
        while (p.history.size > Config.HISTORY_MAX) p.history.removeAt(p.history.size - 1)
        val done = closeLesson(p, l)
        p.updatedAt = now
        return OpeningRecorded(award, total, before, done ?: l.copy(), done)
    }

    fun setDrillOn(p: Player, id: String, on: Boolean) { if (on) p.drill.on[id] = true else p.drill.on.remove(id); p.updatedAt = System.currentTimeMillis() }
    fun setDrillFam(p: Player, id: String, on: Boolean) {
        val f = p.drill.fam ?: mutableMapOf()
        if (on) f[id] = true else f.remove(id)
        p.drill.fam = f.ifEmpty { null }
        p.updatedAt = System.currentTimeMillis()
    }

    /** How an opening card went: kind — the target: "shown" | "clean" | "alt" | "wrong", or "route-fail" (a mistake
     *  on the way, failNode — that move); okKeys — our moves on the way played right; point — the way was played. */
    data class DrillResult(val kind: String, val okKeys: List<String>, val failNode: Node?, val point: Boolean)
    data class DrillRecorded(val points: Int, val before: Int, val level: Int, val learned: Boolean, val routeFail: Boolean, val lesson: Lesson, val lessonDone: Lesson?)

    /** A finished opening card (the site's Progress.recordDrill): levels, points, the history entry. */
    fun recordDrill(p: Player, drill: Drill, card: DrillCard, r: DrillResult, now: Long = System.currentTimeMillis()): DrillRecorded {
        val l = lessonOf(p)
        val gid = card.g.id
        fun set(k: String, x: Int) = drill.setLevel(p, gid, k, x)
        for (k in r.okKeys) set(k, minOf(Config.DRILL_TOP_LEVEL, maxOf(Config.DRILL_MAX_LEVEL, drill.stored(p, gid, k) + 1)))
        fun label(n: Node) = "${n.parent!!.state.full}${if (n.parent.state.turn == 'w') "." else "…"}${n.san}"
        fun entry(n: Node, x: String, after: Int, s: Int) = HistoryEntry(now, gid, Chess.toFEN(n.parent!!.state), after, s, 0, p.rating, k = "d", m = label(n), x = x)
        // a missed move: a green one back to yellow (greenLevel − 1), others one level down
        fun down(x: Int) = if (x >= Config.DRILL_GREEN_LEVEL) Config.DRILL_GREEN_LEVEL - 1 else maxOf(0, x - 1)
        var pts = if (r.point) Config.DRILL_POINTS else 0
        val before = drill.levelOf(p, gid, card.key)
        var after = before
        val e: HistoryEntry
        if (r.kind == "route-fail") {
            val fn = r.failNode!!
            val k = fn.parent!!.state.key
            val a1 = down(drill.levelOf(p, gid, k))
            set(k, a1)
            e = entry(fn, "fail", a1, 0)
        } else {
            // the target: a red move up to maxLevel; a yellow or green leaf further (up to topLevel)
            after = when (r.kind) {
                "shown" -> maxOf(before, 1)
                "wrong" -> down(before)
                else -> minOf(if (before < Config.DRILL_MAX_LEVEL) Config.DRILL_MAX_LEVEL else Config.DRILL_TOP_LEVEL, before + 1)
            }
            if (r.kind == "clean" || r.kind == "alt") pts += Config.DRILL_POINTS
            set(card.key, after)
            e = entry(card.move, when (r.kind) { "shown" -> "shown"; "wrong" -> "fail"; else -> "ok" }, after, 0)
        }
        p.points += pts; l.pts += pts
        p.history.add(0, e.copy(s = pts))
        while (p.history.size > Config.HISTORY_MAX) p.history.removeAt(p.history.size - 1)
        val done = closeLesson(p, l)
        p.updatedAt = now
        return DrillRecorded(pts, before, after, r.kind != "route-fail" && before < Config.DRILL_MAX_LEVEL && after >= Config.DRILL_MAX_LEVEL,
            r.kind == "route-fail", done ?: l.copy(), done)
    }

    /** A book's ticks: how many puzzles were met / solved / solved cleanly (the site's volumeStats). */
    data class BookStats(val n: Int, val seen: Int, val solved: Int, val clean: Int)
    fun bookStats(p: Player, puzzles: List<Puzzle>): BookStats {
        var seen = 0; var solved = 0; var clean = 0
        for (z in puzzles) {
            val b = p.best[z.id] ?: continue
            seen++; if (b >= Config.POINTS_WITH_MISTAKES) solved++; if (b >= Config.POINTS_CLEAN) clean++
        }
        return BookStats(puzzles.size, seen, solved, clean)
    }

    /** Expected score of the player against a puzzle (Elo). */
    fun expected(r: Int, puzzleRating: Int): Double = 1.0 / (1.0 + 10.0.pow((puzzleRating - r) / 400.0))

    fun pointsFor(r: PuzzleResult): Int = when {
        r.guided -> Config.POINTS_SHOWN
        r.mistakes > 0 -> Config.POINTS_WITH_MISTAKES
        else -> Config.POINTS_CLEAN
    }

    fun lessonOf(p: Player): Lesson = p.lesson ?: Lesson(num = p.lessonsDone + 1, r0 = p.rating).also { p.lesson = it }

    /** JS Math.round: halves up. */
    private fun jsRound(x: Double): Int = floor(x + 0.5).toInt()

    /** A finished puzzle (the site's Progress.record). */
    fun record(p: Player, puzzle: Puzzle, bookId: String, result: PuzzleResult, now: Long = System.currentTimeMillis()): Recorded {
        val lesson = lessonOf(p)   // opened before the rating changes: r0 is the rating at the lesson start
        val pts = pointsFor(result)
        val win = pts == Config.POINTS_CLEAN && !result.guided && result.mistakes == 0
        val before = p.rating
        val pr = if (puzzle.rating != 0) puzzle.rating else p.rating
        p.rating = max(Config.RATING_FLOOR, jsRound(p.rating + Config.RATING_K * ((if (win) 1.0 else 0.0) - expected(p.rating, pr))))
        p.bestRating = max(p.bestRating, p.rating)
        p.points += pts; p.played++; if (win) p.clean++
        p.best[puzzle.id] = max(p.best[puzzle.id] ?: pts, pts)
        p.recent = (listOf(puzzle.id) + p.recent.filter { it != puzzle.id }).take(Config.RECENT_MAX).toMutableList()
        p.history.add(0, HistoryEntry(now, puzzle.id, bookId, puzzle.rating, pts, p.rating - before, p.rating))
        while (p.history.size > Config.HISTORY_MAX) p.history.removeAt(p.history.size - 1)
        lesson.pts += pts; lesson.n++; if (win) lesson.clean++
        val done = closeLesson(p, lesson)
        p.updatedAt = now
        return Recorded(pts, win, p.rating, p.rating - before, done ?: lesson.copy(), done)
    }

    /** The nicknames as the site keeps them (its cleanNicks): the spaces in each one, up to 40 letters, no repeats
     *  (letter case aside), up to 10. */
    /** The level the child's games are analysed at (the site's Progress.mkLevel): MK_MIN…MK_MAX by MK_STEP; none — MK_LEVEL. */
    const val MK_LEVEL = 800; const val MK_MIN = 600; const val MK_MAX = 2600; const val MK_STEP = 100
    fun cleanMkLevel(v: Int?): Int = if (v == null) MK_LEVEL else ((Math.round(v / MK_STEP.toDouble()) * MK_STEP).toInt()).coerceIn(MK_MIN, MK_MAX)
    fun mkLevel(p: Player): Int = cleanMkLevel(p.mklv)
    /** Set (the site's setMkLevel): kept as the field (the default — none), the player changed. */
    fun setMkLevel(p: Player, v: Int, now: Long = System.currentTimeMillis()): Int {
        val lv = cleanMkLevel(v)
        p.mklv = lv.takeIf { it != MK_LEVEL }; p.updatedAt = now
        return lv
    }

    fun cleanNicks(v: List<String>): List<String> {
        val out = mutableListOf<String>(); val seen = HashSet<String>()
        for (x in v) {
            val n = x.replace(Regex("""\s+"""), " ").trim().take(40).trim()
            if (n.isNotEmpty() && seen.add(n.lowercase())) out += n
            if (out.size >= 10) break
        }
        return out
    }
    /** The nicknames typed (the player's form): by a comma, a semicolon or a line. */
    fun nicksOf(typed: String): List<String> = cleanNicks(typed.split(Regex("[,;\n]")))

    /** What a mistake played again changed (the site's recordMistake): its points, the lesson, the lesson it completed. */
    data class MistakeRecorded(val points: Int, val lesson: Lesson, val lessonDone: Lesson?)

    /** A mistake of the child's own played again («Ошибки», the site's Progress.recordMistake): the points into the player
     *  and the lesson as a puzzle's (2 / 1 / 0), no rating; the history: k 'm', id «gameId:ply», v the position before the
     *  mistake, r its theme, m the move of the game («12…Nxe5»), x how it went. */
    fun recordMistake(p: Player, id: String, fen: String, theme: Int, move: String, result: PuzzleResult, now: Long = System.currentTimeMillis()): MistakeRecorded {
        val l = lessonOf(p); val pts = pointsFor(result)
        p.points += pts; l.pts += pts; l.n++; if (pts == Config.POINTS_CLEAN) l.clean++
        p.history.add(0, HistoryEntry(now, id.take(40), fen, theme, pts, 0, p.rating, k = "m", m = move.take(24),
            x = if (result.guided) "shown" else if (result.mistakes > 0) "mistakes" else "clean"))
        while (p.history.size > Config.HISTORY_MAX) p.history.removeAt(p.history.size - 1)
        val done = closeLesson(p, l)
        p.updatedAt = now
        return MistakeRecorded(pts, done ?: l.copy(), done)
    }

    /** The lesson is complete when its points reach the goal: returns the finished lesson. */
    private fun closeLesson(p: Player, l: Lesson): Lesson? {
        if (l.pts < Config.LESSON_GOAL) return null
        val done = l.copy(pts = min(l.pts, Config.LESSON_GOAL), r1 = p.rating)
        p.lessonsDone++; p.lesson = null
        return done
    }
}
