package com.wisecatchess.core

import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min

/**
 * The playful level by the puzzle rating and the Lichess rapid it means — the site's game/levels.js, the same
 * numbers (LevelsTest checks every 5 points against the site's answers: fixtures/chess.json → levels).
 * - [rapidOf] — the median Lichess rapid of players who solve puzzles at that rating (rounded to 50; null below 600);
 * - [of] — the level: colour levels (the shelf's colours, red … violet), then Пешка IV (bronze), Конь III, Слон II,
 *   Ладья I (silver), Ферзь III, Король II (gold), I (the gold numeral alone); a piece level's first quarter is
 *   "beginner", the middle half plain, the last quarter "experienced";
 * - [forStudy] — the level of the pupils an opening study (its Lichess rapid) is for: that level ('down') or the next ('up').
 * The table comes from tools/rating-study.js, which rewrites src/game/levels.js; after it, copy STUDY here
 * (node tools/export-fixtures.js, then LevelsTest says whether the copy is right).
 */
object Levels {
    // <rating-study> as in src/game/levels.js (2026-12-14, 1415 players): puzzle rating (bin centre) → rapid p25, median, p75
    private val RAPID = listOf(
        intArrayOf(1000, 801, 949, 1017), intArrayOf(1150, 951, 1074, 1322), intArrayOf(1250, 993, 1116, 1232), intArrayOf(1350, 1127, 1210, 1330),
        intArrayOf(1450, 1157, 1310, 1456), intArrayOf(1550, 1249, 1385, 1519), intArrayOf(1650, 1379, 1485, 1578), intArrayOf(1750, 1463, 1575, 1669),
        intArrayOf(1850, 1515, 1649, 1783), intArrayOf(1950, 1632, 1732, 1862), intArrayOf(2050, 1700, 1791, 1871), intArrayOf(2150, 1693, 1810, 1955),
        intArrayOf(2300, 1772, 1892, 1998), intArrayOf(2550, 1928, 2041, 2184),
    )
    /** The first puzzle rating of each piece level from the knight on. */
    private val AT = mapOf("n" to 1390.0, "b" to 1500.0, "r" to 1620.0, "q" to 1850.0, "k" to 2220.0, "c" to 2570.0)
    // </rating-study>
    private const val PAWN = 120.0   // the pawn's zone: the last novice level, right below the 3rd junior rank
    private const val TOP = 340.0    // the last level has no next one: its zone is taken this wide

    /** A level. colour — ARGB (a colour level, the shelf's colour); piece — 'p', 'n', … (null — the numeral alone);
     *  num — the Roman numeral; metal — bronze / silver / gold; at — its first puzzle rating. */
    class Level(val id: String, val at: Double, val colour: Long? = null, val piece: Char? = null, val num: String? = null, val metal: String? = null) {
        val isColour get() = colour != null
        /** It stands for a rank of ЕВСК (the badge's hint): every piece level but the pawn. */
        val hasRank get() = !isColour && id != "p"
    }

    private val COLOURS = listOf(
        Level("red", Double.NEGATIVE_INFINITY, 0xFFE53935), Level("orange", 640.0, 0xFFF57C00), Level("yellow", 790.0, 0xFFFFD60A),
        Level("green", 890.0, 0xFF43A047), Level("lblue", 980.0, 0xFF29B6F6), Level("blue", 1060.0, 0xFF283593), Level("violet", 1160.0, 0xFF7B3FA6),
    )
    /** The colour levels, red … violet (the shelf's colours: the history groups the books by them). */
    val colours: List<Level> get() = COLOURS
    val LEVELS: List<Level> = COLOURS + listOf(
        Level("p", max(COLOURS.last().at + 60, AT.getValue("n") - PAWN), piece = 'p', num = "IV", metal = "bronze"),
        Level("n", AT.getValue("n"), piece = 'n', num = "III", metal = "silver"),
        Level("b", AT.getValue("b"), piece = 'b', num = "II", metal = "silver"),
        Level("r", AT.getValue("r"), piece = 'r', num = "I", metal = "silver"),
        Level("q", AT.getValue("q"), piece = 'q', num = "III", metal = "gold"),
        Level("k", AT.getValue("k"), piece = 'k', num = "II", metal = "gold"),
        Level("c", AT.getValue("c"), piece = null, num = "I", metal = "gold"),
    )

    /** Piecewise-linear through the points, straight on past the ends. */
    private fun interp(x: Double): Double {
        var i = 0
        while (i < RAPID.size - 2 && x > RAPID[i + 1][0]) i++
        val x0 = RAPID[i][0].toDouble(); val y0 = RAPID[i][2].toDouble(); val x1 = RAPID[i + 1][0].toDouble(); val y1 = RAPID[i + 1][2].toDouble()
        return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
    }

    /** The median Lichess rapid at this puzzle rating, unrounded. */
    fun rapidRaw(rating: Double): Double = interp(rating)

    /** For people: rounded to 50; null below 600 ("under 600"). */
    fun rapidOf(rating: Int): Int? {
        val r = rapidRaw(rating.toDouble())
        return if (r < 600) null else (Math.round(r / 50) * 50).toInt()
    }

    private fun indexOf(rating: Double): Int {
        var i = 0
        while (i + 1 < LEVELS.size && rating >= LEVELS[i + 1].at) i++
        return i
    }

    /** phase: "colour" | "begin" | "mid" | "exp"; toNext — rating points to the next level (null at the top). */
    class Of(val level: Level, val next: Level?, val phase: String, val toNext: Int?)

    fun of(rating: Int): Of = of(rating.toDouble())

    /** As of(Int), for a puzzle rating between whole numbers (ofGame's). */
    fun of(r: Double): Of {
        val i = indexOf(r); val level = LEVELS[i]; val next = LEVELS.getOrNull(i + 1)
        val toNext = next?.let { max(1, ceil(it.at - r).toInt()) }
        if (level.isColour) return Of(level, next, "colour", toNext)
        val x = (r - level.at) / ((next?.at ?: (level.at + TOP)) - level.at)
        return Of(level, next, if (x < 0.25) "begin" else if (x < 0.75) "mid" else "exp", toNext)
    }

    /** The puzzle rating whose players' median rapid is `rapid`. */
    fun puzzleFor(rapid: Int): Double {
        var lo = -2000.0; var hi = 6000.0
        repeat(80) { val m = (lo + hi) / 2; if (rapidRaw(m) < rapid) lo = m else hi = m }
        return lo
    }

    /** The level a game rating stands for (the «Мои игры» card; the site's Levels.ofGame): the game rating is Elo against
     *  Maia, whose levels are Lichess ones — taken as a rapid → the puzzle rating with that median rapid → its level, as
     *  [of]; toNext — game rating points to the next level. */
    fun ofGame(rating: Int): Of {
        val o = of(puzzleFor(rating))
        return Of(o.level, o.next, o.phase, o.next?.let { max(1, ceil(rapidRaw(it.at) - rating).toInt()) })
    }

    /** The level a study for this Lichess rapid is for: its level, or the next one with round "up". */
    fun forStudy(rapid: Int, round: String? = "down"): Level {
        val i = indexOf(puzzleFor(rapid))
        return LEVELS[min(LEVELS.size - 1, i + if (round == "up") 1 else 0)]
    }
}
