package com.wisecatchess.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json
import kotlin.math.ln

/**
 * A player's level by Maia — the site's level/search.js (the games with Maia: «Анализировать» and the level by all the
 * games; maia-level.html uses the same search): how likely the moves played are for players of each level, searched
 * coarse to fine. No engine of its own: Maia's answers come through [Predict] — a batch of questions → for each, the
 * share of each legal move. The site asks a round's batches side by side; here one after another (one Maia), which
 * gives the same numbers. LevelSearchTest checks it against the site's code (fixtures/levelsearch.json).
 */
object LevelSearch {
    const val MIN = 600
    const val MAX = 2600
    /** Every 500 first; then each gap next to a likely level (within KEEP of the best log-likelihood) is halved, until
     *  the steps there are 100. Far from the likely levels the steps stay coarse. */
    val COARSE = listOf(600, 1100, 1600, 2100, 2600)
    const val FINE = 100
    const val KEEP = 3
    const val CHUNK = 24
    /** The opening is usually learnt, not thought up at the board: so many plies are not counted. */
    const val SKIP = 4

    /** A ply of a game: the position before it and up to 7 before that (oldest first, the position last), the move. */
    class Ply(val ply: Int, val color: Char, val positions: List<Position>, val uci: String)
    /** A question to Maia: a player of [selfElo] against [oppoElo] in the last of [positions]. */
    class Query(val positions: List<Position>, val selfElo: Int, val oppoElo: Int)
    /** Maia on a batch: for each question, the share of each legal move (UCI → 0…1). */
    fun interface Predict { fun shares(batch: List<Query>): List<Map<String, Double>> }

    /** A stored game → its plies (the site's pliesOf in app/game.js); an illegal move ends them. */
    fun pliesOf(g: GameRecord): List<Ply> = pliesOf(g.moves)
    /** The moves of a game (UCI) → its plies (a game opened in «Анализ партии» too). */
    fun pliesOf(moves: List<String>): List<Ply> {
        val line = GameRules.line(moves)
        return line.moves.indices.map { i ->
            Ply(i, if (i % 2 == 1) 'b' else 'w', line.states.subList(maxOf(0, i - 7), i + 1), moves[i])
        }
    }

    /** A side's levels so far, sorted, and the sum of log P over its plies at each. */
    class Curve(val levels: IntArray, val ll: DoubleArray)
    fun curveOf(m: Map<Int, DoubleArray>): Curve {
        val levels = m.keys.sorted().toIntArray()
        return Curve(levels, DoubleArray(levels.size) { k -> var s = 0.0; for (x in m.getValue(levels[k])) s += x; s })
    }

    /** The next levels to try for a side: the middles of the gaps next to the likely levels. */
    fun refine(m: Map<Int, DoubleArray>): List<Int> {
        if (m.isEmpty()) return emptyList()
        val c = curveOf(m)
        val top = c.ll.max()
        val add = LinkedHashSet<Int>()
        for (k in 0 until c.levels.size - 1) {
            val x = c.levels[k]; val y = c.levels[k + 1]
            if (y - x > FINE && maxOf(c.ll[k], c.ll[k + 1]) >= top - KEEP) {
                val mid = (Math.round((x + y) / 2.0 / FINE) * FINE).toInt()
                if (mid > x && mid < y) add += mid
            }
        }
        return add.toList()
    }

    /** One search for both sides: s[c] — level → log P of each of that side's plies (p[c]). */
    class Found(val s: Map<Char, Map<Int, DoubleArray>>, val p: Map<Char, List<Ply>>)

    /** start(c) — the first levels; oppoOf(c, level) — the opponent's level; onChunk(n) — n positions done. Stops
     *  (throws) when [cancelled] says so between batches. */
    fun search(
        predict: Predict, plies: List<Ply>, start: (Char) -> List<Int>, oppoOf: (Char, Int) -> Int,
        onChunk: (Int) -> Unit = {}, cancelled: () -> Boolean = { false },
    ): Found {
        val p = mapOf('w' to plies.filter { it.color == 'w' }, 'b' to plies.filter { it.color == 'b' })
        val s = mapOf('w' to LinkedHashMap<Int, DoubleArray>(), 'b' to LinkedHashMap<Int, DoubleArray>())
        var want = mapOf('w' to if (p.getValue('w').isNotEmpty()) start('w') else emptyList(), 'b' to if (p.getValue('b').isNotEmpty()) start('b') else emptyList())
        class Job(val c: Char, val level: Int, val ply: Ply, val i: Int, val lp: DoubleArray)
        while (want.getValue('w').isNotEmpty() || want.getValue('b').isNotEmpty()) {
            val jobs = ArrayList<Job>()
            for (c in listOf('w', 'b')) for (level in want.getValue(c)) {
                val lp = DoubleArray(p.getValue(c).size)
                s.getValue(c)[level] = lp
                p.getValue(c).forEachIndexed { i, ply -> jobs += Job(c, level, ply, i, lp) }
            }
            for (part in jobs.chunked(CHUNK)) {
                if (cancelled()) throw InterruptedException("cancelled")
                val res = predict.shares(part.map { j -> Query(j.ply.positions, j.level, oppoOf(j.c, j.level)) })
                part.forEachIndexed { k, j -> j.lp[j.i] = ln(maxOf(res[k][j.ply.uci] ?: 0.0, 1e-9)) }
                onChunk(part.size)
            }
            want = mapOf('w' to refine(s.getValue('w')), 'b' to refine(s.getValue('b')))
        }
        return Found(s, p)
    }

    /** The best level and the plausible range (within 2 of the best log-likelihood ≈ 95%); k — the best's index. */
    data class Verdict(val best: Int, val lo: Int, val hi: Int, val k: Int)
    fun verdict(levels: IntArray, ll: DoubleArray): Verdict {
        var b = 0
        for (k in 1 until ll.size) if (ll[k] > ll[b]) b = k
        val ok = levels.filterIndexed { k, _ -> ll[k] >= ll[b] - 2 }
        return Verdict(levels[b], ok.first(), ok.last(), b)
    }

    /** The full grid 600…2600 by 100 — to add up several games. */
    val GRID: IntArray = IntArray((MAX - MIN) / FINE + 1) { MIN + it * FINE }
    /** A curve on the grid (linear between the levels searched). */
    fun onGrid(levels: IntArray, ll: DoubleArray): DoubleArray = DoubleArray(GRID.size) { g ->
        val v = GRID[g]
        val k = levels.indexOfFirst { it >= v }
        when {
            k < 0 -> ll[ll.size - 1]
            levels[k] == v || k == 0 -> ll[k]
            else -> { val x0 = levels[k - 1]; val x1 = levels[k]; ll[k - 1] + (ll[k] - ll[k - 1]) * (v - x0) / (x1 - x0) }
        }
    }

    /** Several games of one player added up: curves on the grid → the verdict on the grid. */
    fun total(curves: List<List<Double>>): Verdict {
        val t = DoubleArray(GRID.size)
        for (c in curves) for (k in GRID.indices) t[k] += c[k]
        return verdict(GRID, t)
    }

    /** One side of a game: n — plies counted; best, lo, hi, grid (the curve on the grid, to 0.001) — when n > 0. */
    @Serializable
    data class Side(val n: Int, val best: Int? = null, val lo: Int? = null, val hi: Int? = null, val grid: List<Double>? = null)

    /** One game with Maia, one search: each side's level against the other's (oppo[c] — the opponent's level as played).
     *  The first SKIP plies are not counted. → w and b. onChunk(n) — n positions done. */
    fun levelOfGame(predict: Predict, plies: List<Ply>, oppo: Map<Char, Int>, onChunk: (Int) -> Unit = {}, cancelled: () -> Boolean = { false }): Map<Char, Side> {
        val f = search(predict, plies.filter { it.ply >= SKIP }, { COARSE }, { c, _ -> oppo.getValue(c) }, onChunk, cancelled)
        return listOf('w', 'b').associateWith { c ->
            val n = f.p.getValue(c).size
            if (n == 0) Side(0) else {
                val cv = curveOf(f.s.getValue(c)); val v = verdict(cv.levels, cv.ll)
                Side(n, v.best, v.lo, v.hi, onGrid(cv.levels, cv.ll).map { Math.round(it * 1000) / 1000.0 })
            }
        }
    }

    /** About how many positions a game's search asks (the site's estimate: 5 coarse levels and some finer), for a bar. */
    fun estimate(plies: List<Ply>): Int = maxOf(1, plies.count { it.ply >= SKIP } * 9)
}

/**
 * The level by a game, kept on this device only (the site: localStorage chesswisecat.levels.v1 — not in the account,
 * so not synced): { playerId: { gameId: { w, b, c, t } } } — w, b — LevelSearch.Side; c — the child's colour; t — when.
 */
@Serializable
data class GameLevel(val w: LevelSearch.Side, val b: LevelSearch.Side, val c: String? = null, val t: Long = 0) {
    fun side(c: Char) = if (c == 'b') b else w
    /** The child's side (null — a game opened in «Анализ партии» of nobody's: both looked at). */
    val mine: LevelSearch.Side? get() = c?.takeIf { it.isNotEmpty() }?.let { side(it[0]) }
}

object GameLevels {
    private val J = Json { ignoreUnknownKeys = true; explicitNulls = false; encodeDefaults = false }
    const val FILE = "levels.json"
    private val SER = MapSerializer(String.serializer(), MapSerializer(String.serializer(), GameLevel.serializer()))

    fun parse(text: String?): MutableMap<String, MutableMap<String, GameLevel>> =
        text?.let { runCatching { J.decodeFromString(SER, it) }.getOrNull() }
            ?.mapValues { it.value.toMutableMap() }?.toMutableMap() ?: mutableMapOf()

    fun encode(all: Map<String, Map<String, GameLevel>>): String = J.encodeToString(SER, all)

    /** The child's level by all the games counted (only those still in the list): the verdict, how many games, plies. */
    class All(val v: LevelSearch.Verdict, val games: Int, val plies: Int)
    fun all(p: Player, mine: Map<String, GameLevel>?): All? {
        val ids = Games.list(p).map { it.id }.toSet()
        val sides = mine.orEmpty().filter { (id, _) -> id in ids }.values.mapNotNull { it.mine }.filter { it.n > 0 && it.grid != null }
        if (sides.isEmpty()) return null
        return All(LevelSearch.total(sides.map { it.grid!! }), sides.size, sides.sumOf { it.n })
    }
}
