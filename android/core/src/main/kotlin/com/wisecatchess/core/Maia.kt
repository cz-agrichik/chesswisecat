package com.wisecatchess.core

import kotlin.math.exp

/**
 * Maia-3 (CSSLab, University of Toronto) without the model: how a position becomes the model's input and how its
 * output becomes moves — the npm package maia3-js 0.2.0 (the site's games use it), ported. The model itself (an ONNX
 * file, ~22 MB) runs in the app (ONNX Runtime): inputs tokens [1, 64, 96] float32, self_elo [1] int64, oppo_elo [1]
 * int64; outputs logits_move [1, 4352], logits_value [1, 3]. MaiaTest checks this against maia3-js's own answers
 * (fixtures/maia.json, tools/export-fixtures.js).
 * - The board is seen from the side to move: Black to move — the board mirrored (ranks flipped, colours swapped).
 * - A position is 64 squares (a1 = 0 … h8 = 63) × 12 pieces (P N B R Q K of the side to move, then the other's);
 *   the model looks at the last 8 positions (fewer — the earliest repeated in front): 64 × 96.
 * - The moves: 4096 from × to (a1 = 0 … h8 = 63) and 256 promotions from the 7th rank (file × file × q r b n).
 * - A move: the softmax over the legal moves' outputs (temperature 1 — as often as players of that level make it),
 *   one picked at random by those shares (top-p 1).
 */
object Maia {
    const val HISTORY = 8
    const val TOKENS = 64 * HISTORY * 12   // 6144
    const val MOVES = 4352
    private const val PROMO = "qrbn"
    private val CHANNEL = mapOf('p' to 0, 'n' to 1, 'b' to 2, 'r' to 3, 'q' to 4, 'k' to 5)

    /** The vocabulary index of a UCI move as the model sees it (White to move), or null. */
    fun index(uci: String): Int? {
        if (uci.length !in 4..5) return null
        val ff = uci[0] - 'a'; val fr = uci[1] - '1'; val tf = uci[2] - 'a'; val tr = uci[3] - '1'
        if (ff !in 0..7 || fr !in 0..7 || tf !in 0..7 || tr !in 0..7) return null
        if (uci.length == 5) {
            val pi = PROMO.indexOf(uci[4])
            return if (fr == 6 && tr == 7 && pi >= 0) 4096 + 32 * ff + 4 * tf + pi else null
        }
        return (fr * 8 + ff) * 64 + tr * 8 + tf
    }

    /** The move of a vocabulary index (the model's frame). */
    fun move(i: Int): String {
        val f = "abcdefgh"
        if (i < 4096) { val a = i / 64; val b = i % 64; return "${f[a % 8]}${a / 8 + 1}${f[b % 8]}${b / 8 + 1}" }
        val j = i - 4096
        return "${f[j / 32]}7${f[(j / 4) % 8]}8${PROMO[j % 4]}"
    }

    /** A UCI move with its ranks flipped (e7e5 → e2e4), the promotion kept. */
    fun mirror(uci: String): String = buildString {
        append(uci[0]); append('0' + (9 - (uci[1] - '0'))); append(uci[2]); append('0' + (9 - (uci[3] - '0'))); append(uci.drop(4))
    }

    /** One position → 64 × 12 (square-major), seen from the side to move. */
    fun tokenize(s: Position): FloatArray {
        val t = FloatArray(64 * 12)
        val black = s.turn == 'b'
        for (i in 0 until 64) {
            val p = s.board[i]
            if (p == EMPTY) continue
            var rank = 7 - (i shr 3)                 // 0 = the 1st rank
            var white = p.isUpperCase()
            if (black) { rank = 7 - rank; white = !white }
            t[(rank * 8 + (i and 7)) * 12 + CHANNEL.getValue(p.lowercaseChar()) + (if (white) 0 else 6)] = 1f
        }
        return t
    }

    /** The positions so far (oldest first, the current last) → the model's input, 64 × 96: square, then slot, then piece. */
    fun tokens(positions: List<Position>): FloatArray {
        require(positions.isNotEmpty())
        val per = positions.takeLast(HISTORY).map(::tokenize)
        val slots = List(HISTORY - per.size) { per[0] } + per
        val out = FloatArray(TOKENS)
        for (sq in 0 until 64) for (slot in 0 until HISTORY) System.arraycopy(slots[slot], sq * 12, out, sq * 96 + slot * 12, 12)
        return out
    }

    /** A legal move (as played) and its output in the model's frame. */
    data class Legal(val uci: String, val index: Int)

    /** What the model is asked: the input, the Elos (clamped 0…5000, whole), the legal moves of the current position. */
    class Input(val tokens: FloatArray, val selfElo: Long, val oppoElo: Long, val legal: List<Legal>)

    /** positions — the game so far from its start (its last 8 are used), the current last; selfElo — the level of the
     *  side to move, oppoElo — of the other. */
    fun prepare(positions: List<Position>, selfElo: Int, oppoElo: Int = selfElo): Input {
        val cur = positions.last()
        val mirrored = cur.turn == 'b'
        val legal = Chess.legal(cur).mapNotNull { m -> index(if (mirrored) mirror(m.uci) else m.uci)?.let { Legal(m.uci, it) } }
        require(legal.isNotEmpty()) { "no legal moves" }
        fun elo(x: Int) = Math.round(x.coerceIn(0, 5000).toDouble())
        return Input(tokens(positions), elo(selfElo), elo(oppoElo), legal)
    }

    /** The legal moves' shares (in the order of `legal`): the softmax over their outputs scaled by 1 / temperature. */
    fun shares(legal: List<Legal>, logit: (Int) -> Double, temperature: Double = 1.0): DoubleArray {
        val scale = if (temperature > 0) 1 / maxOf(temperature, 1e-9) else 1.0
        val v = DoubleArray(legal.size) { logit(legal[it].index) * scale }
        val max = v.maxOrNull() ?: return v
        if (!max.isFinite()) return DoubleArray(v.size)
        var sum = 0.0
        for (i in v.indices) { v[i] = exp(v[i] - max); sum += v[i] }
        if (sum > 0) for (i in v.indices) v[i] /= sum
        return v
    }

    /** The value head [loss, draw, win] (the side to move's) → win, draw, loss. */
    fun wdl(value: FloatArray): DoubleArray = wdl(DoubleArray(3) { value[it].toDouble() })
    fun wdl(value: DoubleArray): DoubleArray {
        val m = maxOf(value[0], value[1], value[2])
        val a = exp(value[0] - m); val b = exp(value[1] - m); val c = exp(value[2] - m); val s = a + b + c
        return doubleArrayOf(c / s, b / s, a / s)
    }

    /** An index picked by its probability (top-p: the most likely ones whose sum reaches topP; 1 — all); r — 0…1. */
    fun sample(probs: DoubleArray, r: Double, topP: Double = 1.0): Int {
        require(probs.isNotEmpty())
        val order = probs.indices.sortedByDescending { probs[it] }
        var kept = 1
        var cum = probs[order[0]]
        while (kept < probs.size && cum < topP) { cum += probs[order[kept]]; kept++ }
        val x = r * cum
        var acc = 0.0
        for (k in 0 until kept) { acc += probs[order[k]]; if (x <= acc) return order[k] }
        return order[kept - 1]
    }

    /** Maia's view: every legal move's share (the biggest first), the move picked by them, her win chance (win + draw / 2). */
    class View(val moves: Map<String, Double>, val move: String, val win: Double)

    fun decode(input: Input, logitsMove: FloatArray, logitsValue: FloatArray, r: Double, temperature: Double = 1.0): View {
        val p = shares(input.legal, { logitsMove[it].toDouble() }, temperature)
        val pick = if (temperature == 0.0) p.indices.maxByOrNull { p[it] }!! else sample(p, r)
        val moves = input.legal.indices.sortedByDescending { p[it] }.associate { input.legal[it].uci to p[it] }
        val w = wdl(logitsValue)
        return View(moves, input.legal[pick].uci, w[0] + 0.5 * w[1])
    }
}
