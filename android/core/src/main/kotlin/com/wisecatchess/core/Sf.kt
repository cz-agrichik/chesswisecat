package com.wisecatchess.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToLong
import kotlin.math.tanh

/** Stockfish's judgement of a position from White's side (the site's { cp } | { mate, win }): cp — centipawns; or
 *  mate — moves to mate (0 — already mated) and win — who mates ('w' | 'b'). */
@Serializable
data class SfScore(val cp: Int? = null, val mate: Int? = null, val win: Char? = null)

/** A position judged: the judgement and Stockfish's best move (uci; null — none: mate, stalemate). */
data class SfResult(val score: SfScore, val best: String?)

/**
 * Stockfish's answers and the rules a move is judged by — as the site's (game/engines.js: the UCI answer; app/game.js
 * sfFor: a position the engine need not see; level/mistakes.js: how much a move loses and its class). The engine
 * itself — the app's (app/Stockfish.kt: the site's own build in a WebView); here only what it says and what it means.
 */
object Sf {
    /** The search (the site's CONFIG.game.sfDepth / sfMs: whichever comes first). */
    const val DEPTH = 14
    const val MOVE_MS = 1500
    /** The deeper check of a mistake (the site's sfDeepDepth / sfDeepMs: level/mistakes.js 2c, engines.js deep). */
    const val DEEP_DEPTH = 30
    const val DEEP_MS = 2000
    private val LINE = Regex(""" multipv \d+ score (cp|mate) (-?\d+)( (lower|upper)bound)?.* pv (\S+)""")

    /** What a deeper search of some moves said (engines.js searchMoves): each move's last exact line (MultiPV, one line
     *  a move) → the judgement of the position after it, from White's side, as a search of that position would say it
     *  (a mate of ours in n — n − 1 after our move; of theirs in n — n). Only the moves asked; a move with no exact line —
     *  not there. */
    fun parseDeep(fen: String, lines: List<String>, ucis: List<String>): Map<String, SfScore> {
        val turn = if (fen.split(' ').getOrNull(1) == "b") 'b' else 'w'; val other = Chess.other(turn)
        val got = LinkedHashMap<String, Pair<String, Int>>()
        for (l in lines) LINE.find(l)?.let { m -> if (m.groupValues[3].isEmpty()) got[m.groupValues[5]] = m.groupValues[1] to m.groupValues[2].toInt() }
        return got.filterKeys { it in ucis }.mapValues { (_, s) ->
            val (kind, v) = s
            if (kind == "cp") SfScore(cp = if (turn == 'w') v else -v)
            else if (v > 0) SfScore(mate = v - 1, win = turn) else SfScore(mate = -v, win = other)
        }
    }

    /** What a search of the n best said (engines.js searchTop, MultiPV, v161): its lines in their order → [uci, the
     *  position's judgement if it is played, White's side; a mate counted from here (as the site: mate n, its winner)]. */
    fun parseTop(fen: String, lines: List<String>): List<Pair<String, SfScore>> {
        val turn = if (fen.split(' ').getOrNull(1) == "b") 'b' else 'w'; val other = Chess.other(turn)
        val got = sortedMapOf<Int, Pair<String, SfScore>>()
        for (l in lines) TOP.find(l)?.let { m ->
            if (m.groupValues[4].isNotEmpty()) return@let
            val v = m.groupValues[3].toInt()
            got[m.groupValues[1].toInt()] = m.groupValues[6] to
                (if (m.groupValues[2] == "cp") SfScore(cp = if (turn == 'w') v else -v) else SfScore(mate = kotlin.math.abs(v), win = if (v > 0) turn else other))
        }
        return got.values.filter { UCI.matches(it.first) }
    }
    private val TOP = Regex(""" multipv (\d+) score (cp|mate) (-?\d+)( (lower|upper)bound)?.* pv (\S+)""")

    private val SCORE = Regex(""" score (cp|mate) (-?\d+)( (lower|upper)bound)?""")
    private val BEST = Regex("""^bestmove (\S+)""")
    private val UCI = Regex("""^[a-h][1-8][a-h][1-8][qrbn]?$""")

    /** What a search said (engines.js search): its lines — the last exact score (not a bound), from the mover's side
     *  → White's; the best move from «bestmove». No score — 0. */
    fun parse(fen: String, lines: List<String>): SfResult {
        val turn = if (fen.split(' ').getOrNull(1) == "b") 'b' else 'w'; val other = Chess.other(turn)
        var kind: String? = null; var v = 0; var best: String? = null
        for (l in lines) {
            SCORE.find(l)?.let { m -> if (m.groupValues[3].isEmpty()) { kind = m.groupValues[1]; v = m.groupValues[2].toInt() } }
            BEST.find(l)?.let { m -> best = m.groupValues[1].takeIf { UCI.matches(it) } }
        }
        val score = when (kind) {
            null -> SfScore(cp = 0)
            "cp" -> SfScore(cp = if (turn == 'w') v else -v)
            else -> SfScore(mate = abs(v), win = if (v > 0) turn else other)
        }
        return SfResult(score, best)
    }

    /** A position the engine need not see (game.js sfFor): mated — mate 0 for the other side; stalemate — 0. */
    fun terminal(pos: Position): SfResult? = when (Chess.status(pos)) {
        Status.MATE -> SfResult(SfScore(mate = 0, win = Chess.other(pos.turn)), null)
        Status.STALEMATE -> SfResult(SfScore(cp = 0), null)
        else -> null
    }

    /* ---- level/mistakes.js: how much a move loses (Win%, as Lichess) and its class ---- */
    const val K = 0.00368208
    private val BOUNDS = doubleArrayOf(15.0, 30.0, 60.0, 100.0, 150.0, 300.0, Double.POSITIVE_INFINITY)
    private fun dropOfCp(cp: Double) = if (cp < Double.POSITIVE_INFINITY) 100 * tanh(K * cp / 4) else 100.0
    private fun atanh(x: Double) = 0.5 * ln((1 + x) / (1 - x))
    /** A loss of Win% points told in centipawns (around equality). */
    fun cpOfDrop(d: Double): Double = if (d >= 100) Double.POSITIVE_INFINITY else 4 / K * atanh(d / 100)
    /** The most each class loses (Win% points): 0 — dark green … 6 — the worst. */
    val MAXES: List<Double> = BOUNDS.map(::dropOfCp)

    private fun chances(sc: SfScore): Double =
        if (sc.mate != null) (if (sc.win == 'w') 1.0 else -1.0)
        else 2 / (1 + exp(-K * max(-1000, min(1000, sc.cp ?: 0)))) - 1
    private fun winPct(sc: SfScore) = 50 + 50 * chances(sc)

    /** The Win% points a move of colour c loses: the position before it (ref) against the position after it. */
    fun lossOf(ref: SfScore, after: SfScore, c: Char): Double = max(0.0, (if (c == 'w') 1 else -1) * (winPct(ref) - winPct(after)))
    /** Its class: the first whose most it is within. */
    fun classOf(loss: Double): Int = MAXES.indexOfFirst { loss <= it }
    /** For a move of class k: null — not a mistake; else the most a good answer may lose — two classes better. */
    fun goodTo(k: Int): Double? = if (k < 2) null else MAXES[min(k - 2, 2)]
    /** What a move loses, told in centipawns: «0», «−96», «−1000+». */
    fun lossText(loss: Double): String {
        val cp = cpOfDrop(loss)
        return if (cp < 0.5) "0" else if (cp >= 1000) "−1000+" else "−${jsRound(cp)}"
    }
    private fun jsRound(x: Double): Long = kotlin.math.floor(x + 0.5).roundToLong()

    /** A move in «Ошибки» found good (app/mistakes.js attempt): Stockfish's best there, or losing no more than a good
     *  answer to that mistake may (goodTo of its class; not a mistake — nothing lost). */
    fun goodAnswer(uci: String, ref: SfResult, after: SfScore, c: Char, cls: Int): Boolean =
        uci == ref.best || lossOf(ref.score, after, c) <= (goodTo(cls) ?: 0.0)
}

/**
 * Stockfish's judgements kept on this device (the site's app/game.js sfKeep — localStorage chesswisecat.sfcache.v1;
 * here files/sfcache.json, the same JSON): the same position judged alike another day too — Stockfish with a time limit
 * answers a little differently each time, and a few centipawns change a move's class. Key — the position, the side,
 * castling, en passant (no clocks) → [score, best]; the last MAX, the oldest go first.
 */
class SfCache {
    private val map = LinkedHashMap<String, SfResult>()
    val size: Int get() = map.size
    operator fun get(fen: String): SfResult? = map[key(fen)]
    /** Kept as the newest (asked again — moved to the end, as the site's delete + set). */
    fun put(fen: String, r: SfResult) {
        val k = key(fen); map.remove(k); map[k] = r
        while (map.size > MAX) map.remove(map.keys.first())
    }
    fun encode(): String = JsonObject(map.mapValues { (_, r) ->
        JsonArray(listOf(JSON.encodeToJsonElement(SfScore.serializer(), r.score), r.best?.let(::JsonPrimitive) ?: JsonNull))
    }).toString()

    companion object {
        const val FILE = "sfcache.json"
        const val MAX = 6000
        private val JSON = Json { ignoreUnknownKeys = true; explicitNulls = false }
        fun key(fen: String): String = fen.split(' ').take(4).joinToString(" ")
        /** The kept judgements (anything unreadable — none). */
        fun parse(text: String?): SfCache {
            val c = SfCache()
            val o = runCatching { Json.parseToJsonElement(text ?: return c).jsonObject }.getOrNull() ?: return c
            for ((k, v) in o) {
                val a = v as? JsonArray ?: continue
                val sc = runCatching { JSON.decodeFromJsonElement(SfScore.serializer(), a[0]) }.getOrNull() ?: continue
                if (sc.cp == null && (sc.mate == null || sc.win == null)) continue
                c.map[k] = SfResult(sc, (a.getOrNull(1) as? JsonPrimitive)?.contentOrNull)
            }
            while (c.map.size > MAX) c.map.remove(c.map.keys.first())
            return c
        }
    }
}
