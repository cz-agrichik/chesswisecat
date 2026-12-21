package com.wisecatchess.core

/**
 * The rules a game needs beyond [Chess] — the site's GameController (game/game-controller.js), its static part:
 * a move in short notation, the key of a position for repetitions, too few pieces to mate, and whether the game is
 * over. GameRulesTest checks them against the site's answers (fixtures/chess.json → gameRules: random games and
 * special positions, tools/export-fixtures.js).
 */
object GameRules {
    /** How a game ended: winner 'w' / 'b' (null — a draw); reason: mate, stalemate, repetition, fifty, material, resign. */
    data class Outcome(val winner: Char?, val reason: String)

    /** The key of a position for repetitions: pieces, side to move, castling, en passant only if it can be taken. */
    fun key(s: Position): String {
        val ep = if (s.ep >= 0 && Chess.legal(s).any { it.flag == 'e' }) s.ep else -1
        return Chess.toFEN(Position(s.board, s.turn, s.castling, ep, 0, 1)).split(' ').take(4).joinToString(" ")
    }

    /** Neither side can mate: kings only, a king and one minor piece, or bishops all on squares of one colour. */
    fun insufficient(board: CharArray): Boolean {
        val rest = ArrayList<Pair<Char, Int>>()
        for (i in 0 until 64) { val p = board[i]; if (p != EMPTY && p.lowercaseChar() != 'k') rest += p.lowercaseChar() to i }
        if (rest.any { it.first == 'p' || it.first == 'r' || it.first == 'q' }) return false
        if (rest.size <= 1) return true
        if (rest.all { it.first == 'b' }) {
            fun c(i: Int) = ((i shr 3) + (i and 7)) % 2
            return rest.all { c(it.second) == c(rest[0].second) }
        }
        return false
    }

    /** Is the game over after its last position (keys — every position's key so far): the outcome, or null. */
    fun outcome(states: List<Position>, keys: List<String>): Outcome? {
        val s = states.last()
        when (Chess.status(s)) {
            Status.MATE -> return Outcome(Chess.other(s.turn), "mate")
            Status.STALEMATE -> return Outcome(null, "stalemate")
            else -> {}
        }
        if (insufficient(s.board)) return Outcome(null, "material")
        val k = keys.last()
        if (keys.count { it == k } >= 3) return Outcome(null, "repetition")
        if (s.half >= 100) return Outcome(null, "fifty")
        return null
    }

    /** A move in short notation: Nf3, exd5, Nbd2, O-O, e8=Q+, Qh5#. */
    fun san(s: Position, m: Move): String {
        val sq = Chess::sqName
        val type = Chess.typeOf(s.board[m.from])
        val t = when {
            m.flag == 'k' -> "O-O"
            m.flag == 'q' -> "O-O-O"
            type == 'p' -> (if (m.captured != null) sq(m.from)[0] + "x" else "") + sq(m.to) + (m.promo?.let { "=" + it.uppercaseChar() } ?: "")
            else -> {
                val twins = Chess.legal(s).filter { o -> o.to == m.to && o.from != m.from && s.board[o.from] == s.board[m.from] }
                val f = sq(m.from)
                val dis = when {
                    twins.isEmpty() -> ""
                    twins.none { sq(it.from)[0] == f[0] } -> f[0].toString()
                    twins.none { sq(it.from)[1] == f[1] } -> f[1].toString()
                    else -> f
                }
                type.uppercaseChar() + dis + (if (m.captured != null) "x" else "") + sq(m.to)
            }
        }
        return t + when (Chess.status(Chess.make(s, m))) { Status.MATE -> "#"; Status.CHECK -> "+"; else -> "" }
    }

    /** The positions of a game from the start (its moves UCI; an illegal one ends it there) and their keys. */
    class Line(val states: List<Position>, val keys: List<String>, val moves: List<Move>)
    fun line(uci: List<String>, start: String = Chess.START): Line {
        var s = Chess.parseFEN(start)
        val states = arrayListOf(s); val keys = arrayListOf(key(s)); val moves = ArrayList<Move>()
        for (u in uci) {
            val m = Chess.findMove(s, u) ?: break
            s = Chess.make(s, m); states += s; keys += key(s); moves += m
        }
        return Line(states, keys, moves)
    }
}
