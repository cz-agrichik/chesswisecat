package com.wisecatchess.core

/* Chess rules only: FEN, legal moves, make a move, check / mate. A port of the site's src/core/chess.js —
   the same answers move for move (tests: fixtures/chess.json from tools/export-fixtures.js).
   Squares 0…63: a8 = 0, h8 = 7, a1 = 56, h1 = 63. Pieces as in FEN: "PNBRQK" white, "pnbrqk" black, EMPTY none. */

const val EMPTY = '.'

/** A move. flag: 'd' a pawn's double step, 'e' en passant, 'k' / 'q' castling king / queen side; promo: 'q','r','b','n'. */
data class Move(
    val from: Int,
    val to: Int,
    val piece: Char,
    val captured: Char? = null,
    val promo: Char? = null,
    val flag: Char? = null,
) {
    val uci: String get() = Chess.sqName(from) + Chess.sqName(to) + (promo ?: "")
}

/** A position. ep — the en passant square (−1 none); half / full — the move counters. */
class Position(
    val board: CharArray,
    val turn: Char,
    val castling: String,
    val ep: Int,
    val half: Int,
    val full: Int,
) {
    operator fun get(sq: Int): Char = board[sq]
    val fen: String get() = Chess.toFEN(this)
    /** The position without the move counters: the key of the openings' progress (docs/DATA.md). */
    val key: String get() = fen.split(' ').take(4).joinToString(" ")
    override fun toString() = fen
}

enum class Status { OK, CHECK, MATE, STALEMATE }

object Chess {
    private const val FILES = "abcdefgh"
    private val KN = arrayOf(intArrayOf(-2, -1), intArrayOf(-2, 1), intArrayOf(-1, -2), intArrayOf(-1, 2), intArrayOf(1, -2), intArrayOf(1, 2), intArrayOf(2, -1), intArrayOf(2, 1))
    private val KG = arrayOf(intArrayOf(-1, -1), intArrayOf(-1, 0), intArrayOf(-1, 1), intArrayOf(0, -1), intArrayOf(0, 1), intArrayOf(1, -1), intArrayOf(1, 0), intArrayOf(1, 1))
    private val DIAG = arrayOf(intArrayOf(-1, -1), intArrayOf(-1, 1), intArrayOf(1, -1), intArrayOf(1, 1))
    private val ORTH = arrayOf(intArrayOf(-1, 0), intArrayOf(1, 0), intArrayOf(0, -1), intArrayOf(0, 1))
    const val START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"

    fun sqName(i: Int): String = "${FILES[i and 7]}${8 - (i shr 3)}"
    fun sqIdx(s: String): Int = (8 - (s[1] - '0')) * 8 + (s[0] - 'a')
    fun colorOf(p: Char): Char? = if (p == EMPTY) null else if (p.isUpperCase()) 'w' else 'b'
    fun typeOf(p: Char): Char = p.lowercaseChar()
    fun other(c: Char): Char = if (c == 'w') 'b' else 'w'

    fun parseFEN(fen: String): Position {
        val parts = fen.trim().split(Regex("\\s+"))
        require(parts.size >= 2) { "FEN: not enough fields" }
        val rows = parts[0].split('/')
        require(rows.size == 8) { "FEN: need 8 ranks" }
        val board = CharArray(64) { EMPTY }
        for (r in 0 until 8) {
            var f = 0
            for (ch in rows[r]) {
                if (ch in '1'..'8') f += ch - '0'
                else if (ch in "pnbrqkPNBRQK") {
                    require(f <= 7) { "FEN: rank too wide" }
                    board[r * 8 + f] = ch; f++
                } else throw IllegalArgumentException("FEN: bad char $ch")
            }
            require(f == 8) { "FEN: rank width" }
        }
        require(board.count { it == 'K' } == 1 && board.count { it == 'k' } == 1) { "FEN: kings" }
        val turn = if (parts[1] == "b") 'b' else 'w'
        var castling = if (parts.size > 2 && parts[2] != "-") parts[2].filter { it in "KQkq" } else ""
        // drop castling rights that the board contradicts
        if (board[60] != 'K') castling = castling.filter { it != 'K' && it != 'Q' }
        if (board[4] != 'k') castling = castling.filter { it != 'k' && it != 'q' }
        if (board[63] != 'R') castling = castling.replaceFirst("K", "")
        if (board[56] != 'R') castling = castling.replaceFirst("Q", "")
        if (board[7] != 'r') castling = castling.replaceFirst("k", "")
        if (board[0] != 'r') castling = castling.replaceFirst("q", "")
        val ep = if (parts.size > 3 && Regex("^[a-h][36]$").matches(parts[3])) sqIdx(parts[3]) else -1
        val half = parts.getOrNull(4)?.toIntOrNull() ?: 0
        val full = parts.getOrNull(5)?.toIntOrNull()?.takeIf { it != 0 } ?: 1
        return Position(board, turn, castling, ep, half, full)
    }

    fun toFEN(s: Position): String {
        val out = StringBuilder()
        for (r in 0 until 8) {
            var empty = 0
            for (f in 0 until 8) {
                val p = s.board[r * 8 + f]
                if (p == EMPTY) empty++
                else { if (empty > 0) { out.append(empty); empty = 0 }; out.append(p) }
            }
            if (empty > 0) out.append(empty)
            if (r < 7) out.append('/')
        }
        return "$out ${s.turn} ${s.castling.ifEmpty { "-" }} ${if (s.ep >= 0) sqName(s.ep) else "-"} ${s.half} ${s.full}"
    }

    private fun on(rr: Int, ff: Int) = rr in 0..7 && ff in 0..7

    fun attacked(board: CharArray, sq: Int, by: Char): Boolean {
        val r = sq shr 3; val f = sq and 7; val w = by == 'w'
        val pr = if (w) r + 1 else r - 1
        if (pr in 0..7) {
            val pawn = if (w) 'P' else 'p'
            if (f > 0 && board[pr * 8 + f - 1] == pawn) return true
            if (f < 7 && board[pr * 8 + f + 1] == pawn) return true
        }
        val n = if (w) 'N' else 'n'; val k = if (w) 'K' else 'k'; val b = if (w) 'B' else 'b'; val rk = if (w) 'R' else 'r'; val q = if (w) 'Q' else 'q'
        for (d in KN) { val rr = r + d[0]; val ff = f + d[1]; if (on(rr, ff) && board[rr * 8 + ff] == n) return true }
        for (d in KG) { val rr = r + d[0]; val ff = f + d[1]; if (on(rr, ff) && board[rr * 8 + ff] == k) return true }
        for (d in DIAG) {
            var rr = r + d[0]; var ff = f + d[1]
            while (on(rr, ff)) {
                val p = board[rr * 8 + ff]
                if (p != EMPTY) { if (p == b || p == q) return true; break }
                rr += d[0]; ff += d[1]
            }
        }
        for (d in ORTH) {
            var rr = r + d[0]; var ff = f + d[1]
            while (on(rr, ff)) {
                val p = board[rr * 8 + ff]
                if (p != EMPTY) { if (p == rk || p == q) return true; break }
                rr += d[0]; ff += d[1]
            }
        }
        return false
    }

    fun kingSq(board: CharArray, c: Char): Int = board.indexOf(if (c == 'w') 'K' else 'k')

    private fun pseudo(s: Position): List<Move> {
        val moves = ArrayList<Move>(48)
        val b = s.board; val us = s.turn; val them = other(us)
        for (i in 0 until 64) {
            val p = b[i]
            if (p == EMPTY || colorOf(p) != us) continue
            val t = typeOf(p); val r = i shr 3; val f = i and 7
            when (t) {
                'p' -> {
                    val dir = if (us == 'w') -1 else 1; val start = if (us == 'w') 6 else 1; val last = if (us == 'w') 0 else 7
                    val r1 = r + dir
                    if (r1 < 0 || r1 > 7) continue
                    fun add(to: Int, cap: Char?) {
                        if ((to shr 3) == last) for (pr in "qrbn") moves += Move(i, to, p, cap, promo = pr)
                        else moves += Move(i, to, p, cap)
                    }
                    val one = r1 * 8 + f
                    if (b[one] == EMPTY) {
                        add(one, null)
                        val two = (r + 2 * dir) * 8 + f
                        if (r == start && b[two] == EMPTY) moves += Move(i, two, p, null, flag = 'd')
                    }
                    for (df in intArrayOf(-1, 1)) {
                        val ff = f + df
                        if (ff < 0 || ff > 7) continue
                        val to = r1 * 8 + ff; val q = b[to]
                        if (q != EMPTY && colorOf(q) == them) add(to, q)
                        else if (to == s.ep && q == EMPTY) moves += Move(i, to, p, if (us == 'w') 'p' else 'P', flag = 'e')
                    }
                }
                'n', 'k' -> {
                    for (d in if (t == 'n') KN else KG) {
                        val rr = r + d[0]; val ff = f + d[1]
                        if (!on(rr, ff)) continue
                        val to = rr * 8 + ff; val q = b[to]
                        if (q == EMPTY || colorOf(q) == them) moves += Move(i, to, p, if (q == EMPTY) null else q)
                    }
                    if (t == 'k') {
                        val home = if (us == 'w') 60 else 4
                        if (i == home && !attacked(b, home, them)) {
                            val rook = if (us == 'w') 'R' else 'r'
                            val kSide = if (us == 'w') 'K' else 'k'; val qSide = if (us == 'w') 'Q' else 'q'
                            if (kSide in s.castling && b[home + 1] == EMPTY && b[home + 2] == EMPTY && b[home + 3] == rook &&
                                !attacked(b, home + 1, them) && !attacked(b, home + 2, them))
                                moves += Move(i, home + 2, p, null, flag = 'k')
                            if (qSide in s.castling && b[home - 1] == EMPTY && b[home - 2] == EMPTY && b[home - 3] == EMPTY && b[home - 4] == rook &&
                                !attacked(b, home - 1, them) && !attacked(b, home - 2, them))
                                moves += Move(i, home - 2, p, null, flag = 'q')
                        }
                    }
                }
                else -> {
                    val dirs = if (t == 'b') DIAG else if (t == 'r') ORTH else DIAG + ORTH
                    for (d in dirs) {
                        var rr = r + d[0]; var ff = f + d[1]
                        while (on(rr, ff)) {
                            val to = rr * 8 + ff; val q = b[to]
                            if (q == EMPTY) moves += Move(i, to, p, null)
                            else { if (colorOf(q) == them) moves += Move(i, to, p, q); break }
                            rr += d[0]; ff += d[1]
                        }
                    }
                }
            }
        }
        return moves
    }

    fun make(s: Position, m: Move): Position {
        val b = s.board.copyOf(); val us = s.turn; val p = b[m.from]
        b[m.from] = EMPTY
        if (m.flag == 'e') b[(m.from and 7.inv()) or (m.to and 7)] = EMPTY
        b[m.to] = if (m.promo != null) (if (us == 'w') m.promo.uppercaseChar() else m.promo) else p
        if (m.flag == 'k') { b[m.to - 1] = b[m.to + 1]; b[m.to + 1] = EMPTY }
        if (m.flag == 'q') { b[m.to + 1] = b[m.to - 2]; b[m.to - 2] = EMPTY }
        var c = s.castling
        if (p == 'K') c = c.filter { it != 'K' && it != 'Q' }
        if (p == 'k') c = c.filter { it != 'k' && it != 'q' }
        for (sq in intArrayOf(m.from, m.to)) {
            if (sq == 63) c = c.replaceFirst("K", "")
            if (sq == 56) c = c.replaceFirst("Q", "")
            if (sq == 7) c = c.replaceFirst("k", "")
            if (sq == 0) c = c.replaceFirst("q", "")
        }
        return Position(
            board = b, turn = other(us), castling = c,
            ep = if (m.flag == 'd') (m.from + m.to) / 2 else -1,
            half = if (typeOf(p) == 'p' || m.captured != null) 0 else s.half + 1,
            full = s.full + if (us == 'b') 1 else 0,
        )
    }

    fun legal(s: Position): List<Move> {
        val us = s.turn; val them = other(us)
        return pseudo(s).filter { m -> val n = make(s, m); !attacked(n.board, kingSq(n.board, us), them) }
    }

    fun inCheck(s: Position): Boolean = attacked(s.board, kingSq(s.board, s.turn), other(s.turn))

    /** The legal move written as UCI ("e2e4", "e7e8q"); a promotion without a letter — the queen. */
    fun findMove(s: Position, str: String): Move? {
        val u = str.trim().lowercase()
        if (!Regex("^[a-h][1-8][a-h][1-8][qrbn]?$").matches(u)) return null
        val from = sqIdx(u.substring(0, 2)); val to = sqIdx(u.substring(2, 4)); val promo = u.getOrNull(4)
        val cands = legal(s).filter { it.from == from && it.to == to }
        if (cands.isEmpty()) return null
        return cands.firstOrNull { it.promo == promo } ?: cands.firstOrNull { it.promo == 'q' } ?: cands[0]
    }

    fun status(s: Position): Status {
        val any = legal(s).isNotEmpty()
        return if (any) (if (inCheck(s)) Status.CHECK else Status.OK) else (if (inCheck(s)) Status.MATE else Status.STALEMATE)
    }
}
