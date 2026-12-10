package com.wisecatchess.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PuzzleSessionTest {
    // a real puzzle (the "fork" book): Black's rook takes on e6, the knight takes back with a fork
    private val fork = Puzzle("GmUzF", "8/1pr2pkp/p3R1p1/2N5/P7/7P/1P3PP1/6K1 b - - 0 30", listOf("f7e6", "c5e6", "g7f7", "e6c7"), 564)
    private fun mv(s: PuzzleSession, u: String) = Chess.findMove(s.position, u)!!

    @Test fun playsTheLine() {
        val s = PuzzleSession(fork)
        assertEquals('w', s.player)
        assertFalse(s.childToMove)              // the opponent's first move first
        assertEquals("f7e6", s.playFirst().uci)
        assertTrue(s.childToMove)
        assertEquals(PuzzleSession.Result.WRONG, s.attempt(mv(s, "g1f1")))
        assertEquals(2, s.left)
        assertEquals(PuzzleSession.Result.CORRECT, s.attempt(mv(s, "c5e6")))
        assertFalse(s.childToMove)
        assertEquals("g7f7", s.opponentReply()!!.uci)
        assertEquals(PuzzleSession.Result.SOLVED, s.attempt(s.expected!!))
        assertTrue(s.solved)
        assertEquals(PuzzleResult(1, false), s.result)
        assertEquals(Config.POINTS_WITH_MISTAKES, Progress.pointsFor(s.result))
    }

    @Test fun thirdMistakeTurnsOnTheArrows() {
        val s = PuzzleSession(fork); s.playFirst()
        assertEquals(PuzzleSession.Result.WRONG, s.attempt(mv(s, "g1f1")))
        assertEquals(PuzzleSession.Result.WRONG, s.attempt(mv(s, "g1h1")))
        assertNull(s.arrow)
        assertEquals(PuzzleSession.Result.GUIDED, s.attempt(mv(s, "g1h2")))
        assertEquals("c5e6", s.arrow!!.uci)
        assertEquals(PuzzleSession.Result.GUIDE_WRONG, s.attempt(mv(s, "g1f1")))   // not counted
        assertEquals(3, s.mistakes)
        assertEquals(PuzzleSession.Result.CORRECT, s.attempt(mv(s, "c5e6")))
        s.opponentReply()
        assertEquals(PuzzleSession.Result.SOLVED, s.attempt(s.arrow!!))
        assertEquals(Config.POINTS_SHOWN, Progress.pointsFor(s.result))
    }

    @Test fun anyMateIsRight() {
        // the stored line mates with Qd8; Re8 mates too — also right
        val p = Puzzle("m", "6k1/5ppp/8/8/8/8/5PPP/3QR1K1 b - - 0 1", listOf("g8h8", "d1d8"), 400)
        val s = PuzzleSession(p); s.playFirst()
        assertEquals(PuzzleSession.Result.SOLVED, s.attempt(mv(s, "e1e8")))
    }
}
