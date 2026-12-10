package com.wisecatchess.core

import kotlin.math.max

/**
 * One puzzle, the rules only — the site's game/puzzle-controller.js without the timing (the screen waits).
 * Lichess convention: moves[0] is the opponent's move (playFirst), then the child and the opponent in turn.
 * Any mating move is accepted even if it differs from the stored line.
 * TRIES tries: a wrong move costs one; when the last is spent the arrows lead the way (guided):
 * the child plays the right moves along them, other moves are just rejected.
 */
class PuzzleSession(val puzzle: Puzzle, val tries: Int = Config.TRIES) {
    val start: Position = Chess.parseFEN(puzzle.fen)
    /** The side the child plays. */
    val player: Char = Chess.other(start.turn)
    var position: Position = start; private set
    /** The index in puzzle.moves of the move expected next. */
    var ply: Int = 0; private set
    var lastMove: Move? = null; private set
    var mistakes: Int = 0; private set
    var guided: Boolean = false; private set
    var solved: Boolean = false; private set

    val used: Int get() = mistakes
    val left: Int get() = max(0, tries - used)
    val result: PuzzleResult get() = PuzzleResult(mistakes, guided)

    /** The opponent's first move (moves[0]). */
    fun playFirst(): Move {
        check(ply == 0)
        val m = Chess.findMove(position, puzzle.moves[0]) ?: error("puzzle ${puzzle.id}: bad first move")
        play(m)
        return m
    }

    /** The child's turn now. */
    val childToMove: Boolean get() = ply > 0 && !solved && position.turn == player
    /** The move the puzzle expects now (null — none). */
    val expected: Move? get() = puzzle.moves.getOrNull(ply)?.let { Chess.findMove(position, it) }

    enum class Result {
        /** Right; the opponent replies next ([opponentReply]). */ CORRECT,
        /** Right and the last move (or a mate). */ SOLVED,
        /** Wrong, tries left. */ WRONG,
        /** Wrong and that was the last try: the arrows lead from now on. */ GUIDED,
        /** Not the arrow's move (guided): nothing changes. */ GUIDE_WRONG,
    }

    fun attempt(m: Move): Result {
        check(childToMove) { "not the child's turn" }
        val exp = expected
        val mates = Chess.status(Chess.make(position, m)) == Status.MATE
        if (exp != null && (m.uci == exp.uci || mates)) {
            play(m)
            if (mates || ply >= puzzle.moves.size) { solved = true; return Result.SOLVED }
            return Result.CORRECT
        }
        if (guided) return Result.GUIDE_WRONG
        mistakes++
        if (left <= 0) { guided = true; return Result.GUIDED }
        return Result.WRONG
    }

    /** The opponent's reply after a right move; null — none left (the puzzle is solved). */
    fun opponentReply(): Move? {
        if (solved || ply == 0 || position.turn == player) return null
        val m = expected ?: run { solved = true; return null }
        play(m)
        if (ply >= puzzle.moves.size) solved = true
        return m
    }

    /** The arrow now (guided — the tries are over): the right move. */
    val arrow: Move? get() = if (childToMove && guided) expected else null

    private fun play(m: Move) { position = Chess.make(position, m); lastMove = m; ply++ }
}
