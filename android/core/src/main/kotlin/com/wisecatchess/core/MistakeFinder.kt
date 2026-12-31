package com.wisecatchess.core

import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.descriptors.listSerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonEncoder
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.double
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive
import kotlin.math.max
import kotlin.math.min

/* The child's mistakes in a game, its good moves and its tricky ones — the site's src/level/mistakes.js (the rules of
   tools/maia_mistakes.py, docs/MAIA_LEVEL.md), move for move: what a move loses by Stockfish (Sf.lossOf / classOf),
   what the players of the level play there (Maia), which of those are good answers, what kind of mistake it was. The
   engines come from outside (MistakeFinder.Engines): the app's Stockfish and Maia; the tests' — made-up ones, the same
   as tools/export-fixtures.js gives the site's code (MistakeFinderTest: fixtures analysis). The results are kept in the
   site's shape (its localStorage chesswisecat.mistakes.v1 — GameMistakes). */

/** A good answer to a mistake: how many of the level play it (p), its class and loss; its kinds — a developing move
 *  (dev), winning material (grab), a simple tactic (its line), a mate (in so many), saving the piece blundered. */
@Serializable
data class MkAlt(
    val uci: String, val p: Double, val cls: Int, val loss: Double,
    val dev: Boolean = false, val grab: Boolean = false, val tactic: List<String>? = null, val mate: Int? = null, val save: Boolean = false,
)

/** «Не ошибка на нашем уровне», tried higher: from which level it is one (null — not even at UP_TOP), the share of the
 *  good answers there and they. */
@Serializable
data class MkUp(val lv: Int?, val share: Double, val alts: List<MkAlt>)

/** A mistake: the ply and the move, its class and loss, its theme, the share of its good answers (share — of the theme's
 *  ones, avoid — of all), how many of the level play the move itself, what it teaches (col: 'r' 'y' 'n' 'g' 'i'),
 *  the good answers (alts), and for a «не ошибка на нашем уровне» — up. */
@Serializable
data class MkFound(
    val ply: Int, val uci: String, val cls: Int, val loss: Double, val theme: Int, val share: Double, val avoid: Double,
    val pPlayed: Double?, val col: String, val alts: List<MkAlt>, var up: MkUp? = null,
)

/** A good move (! or !!): its class (0 dark green, 1 light green), how few of the level play as good (share; very —
 *  less than VERY), the move's own share, the level's average move here (mean) and the move played (playedCp). */
@Serializable
data class GoodMove(
    val ply: Int, val uci: String, val cls: Int, val loss: Double, val share: Double, val very: Boolean, val pPlayed: Double?,
    val mean: Double, val playedCp: Double,
)

/** One of the opponent's common replies after a tricky move: [uci, share, centipawns for us] (an array, as the site's). */
@Serializable(with = ReplySerializer::class)
data class Reply(val uci: String, val p: Double, val cp: Double)

object ReplySerializer : KSerializer<Reply> {
    @OptIn(kotlinx.serialization.ExperimentalSerializationApi::class)
    override val descriptor: SerialDescriptor = listSerialDescriptor(JsonElement.serializer().descriptor)
    override fun serialize(encoder: Encoder, value: Reply) =
        (encoder as JsonEncoder).encodeJsonElement(JsonArray(listOf(JsonPrimitive(value.uci), JsonPrimitive(value.p), JsonPrimitive(value.cp))))
    override fun deserialize(decoder: Decoder): Reply {
        val a = (decoder as JsonDecoder).decodeJsonElement().jsonArray
        return Reply(a[0].jsonPrimitive.content, a[1].jsonPrimitive.double, a[2].jsonPrimitive.double)
    }
}

/** A tricky move (!?): not Stockfish's best (best), yet after the opponent's common replies it gives more — the judgements
 *  (for us, ±1000) of best (A) and of the move (B) by themselves (obj) and on average after the replies (avg). */
@Serializable
data class TrickyMove(
    val ply: Int, val uci: String, val best: String, val objA: Double, val objB: Double, val avgA: Double, val avgB: Double,
    val gain: Double, val mean: Double, val replies: List<Reply>,
)

object MistakeFinder {
    const val AVOID = 0.3
    const val RED = 0.6
    const val COVER = 0.9
    const val OPENING_MOVES = 10
    // the themes — numbers kept (the book «Ошибки», the history): their words — the site's mkThemes by number
    const val DEV_OPENING = 0
    const val DEV = 1
    const val BAD_DEV = 2
    const val HANGING = 3
    const val TACTIC = 4
    const val MATE = 5
    const val UNCLASSIFIED = 6
    const val NOT_OURS = 7
    const val BLUNDER = 8
    const val IDLE = 9
    /** «Недооценили ответ соперника» (site v161); 10 — «Обжалованные», the book's own folder (Mistakes), never given here. */
    const val MISSED_REPLY = 11
    /** «Недооценили ответ соперника»: the best reply beats the second best by more than this (centipawns). */
    const val REPLY_CP = 100
    /** «Праздная ошибка»: still +6 pawns or more after it. */
    const val IDLE_CP = 600
    const val RARE = 0.3
    const val VERY = 0.1
    const val TRICK_CP = 60
    const val BEAT_CP = 10
    const val UP_STEP = 200
    const val UP_TOP = 2600

    /** A ply of a game (the site's pliesOf): the position before it, up to 7 before that (oldest first), the move. */
    data class Ply(val ply: Int, val color: Char, val fen: String, val prior: List<String>, val uci: String)
    /** A question to Maia: a player of selfElo against oppoElo in the position fen, the positions before it (up to 7). */
    data class Ask(val fen: String, val prior: List<String>, val selfElo: Int, val oppoElo: Int)
    /** The engines: Stockfish on a position (White's side, its best move), Maia on a batch (each question — the legal
     *  moves with their shares, the most common first); deep — a deeper Stockfish on some moves of a position, side by
     *  side (the site's deep: each the judgement of the position after it; null — no deeper check, as before v156);
     *  top — Stockfish's two best moves of a position, the best first, each with the position's judgement if it is played
     *  (the site's top, MultiPV 2, v161; null — none, no «недооценили ответ соперника»). */
    interface Engines {
        suspend fun sf(fen: String): SfResult
        suspend fun maia(batch: List<Ask>): List<List<Pair<String, Double>>>
        suspend fun deep(fen: String, ucis: List<String>): Map<String, SfScore>? = null
        suspend fun top(fen: String): List<Pair<String, SfScore>>? = null
    }

    /** A game's moves → its plies (the site's app/game.js pliesOf): an illegal move ends them. */
    fun pliesOf(moves: List<String>): List<Ply> {
        var st = Chess.parseFEN(Chess.START)
        val fens = mutableListOf(Chess.toFEN(st)); val out = mutableListOf<Ply>()
        for ((i, u) in moves.withIndex()) {
            val m = Chess.findMove(st, u) ?: break
            out += Ply(i, if (i % 2 == 1) 'b' else 'w', fens[i], fens.subList(max(0, i - 7), i).toList(), u)
            st = Chess.make(st, m); fens += Chess.toFEN(st)
        }
        return out
    }

    /** A mistake's mark (MARKS): ?! ? ??; a good move's (GOOD_MARKS): ! !!. */
    fun markOf(cls: Int): String = listOf("", "", "?!", "?!", "?", "?", "??").getOrElse(cls) { "" }.ifEmpty { "?" }
    fun goodMark(g: GoodMove): String = if (g.very) "!!" else "!"
    /** A good move's kind (gvGoodKinds): very exact, exact, very good, good. */
    fun goodKind(g: GoodMove): Int = 2 * g.cls + (if (g.very) 0 else 1)

    /* ---------- the judgements for a colour ---------- */
    private fun sign(c: Char) = if (c == 'w') 1 else -1
    /** For colour c in centipawns (a mate for him +∞, against him −∞). */
    private fun cpFor(sc: SfScore, c: Char): Double =
        sign(c) * (if (sc.mate != null) (if (sc.win == 'w') Double.POSITIVE_INFINITY else Double.NEGATIVE_INFINITY) else (sc.cp ?: 0).toDouble())
    /** For colour c within ±1000 (a mate ±1000): what averages are taken of. */
    fun cpOf(sc: SfScore, c: Char): Double =
        sign(c) * (if (sc.mate != null) (if (sc.win == 'w') 1000.0 else -1000.0) else max(-1000, min(1000, sc.cp ?: 0)).toDouble())
    /** After our move: in how many of our moves we mate by force — or null. */
    private fun mateIn(sc: SfScore, c: Char): Int? = if (sc.mate != null && sc.win == c) sc.mate + 1 else null

    /** The most common moves up to COVER. */
    fun cut(moves: List<Pair<String, Double>>): MutableList<Pair<String, Double>> {
        val exp = mutableListOf<Pair<String, Double>>(); var cum = 0.0
        for ((u, q) in moves) { if (cum >= COVER) break; exp += u to q; cum += q }
        return exp
    }
    /** The moves looked at: the most common up to COVER, and Stockfish's best (and for a good move — the move played)
     *  with its own share, if the level plays it more rarely. */
    private fun withBest(moves: List<Pair<String, Double>>, vararg extra: String?): List<Pair<String, Double>> {
        val exp = cut(moves); val all = moves.toMap()
        for (e in extra) if (e != null && exp.none { it.first == e } && all[e] != null) exp += e to all.getValue(e)
        return exp
    }
    private fun after(st: Position, u: String): Position = Chess.make(st, Chess.findMove(st, u)!!)
    private fun fenAfter(st: Position, u: String): String = Chess.toFEN(after(st, u))

    /** The average of the judgements (cpOf) after the moves exp, weighted by their shares. */
    private suspend fun meanOf(e: Engines, st: Position, exp: List<Pair<String, Double>>, c: Char): Double = coroutineScope {
        val vals = exp.map { (u, q) -> async { q to cpOf(e.sf(fenAfter(st, u)).score, c) } }.awaitAll()
        val total = vals.sumOf { it.first }
        if (total != 0.0) vals.sumOf { it.first * it.second } / total else 0.0
    }

    private val VALUES = mapOf('p' to 1, 'n' to 3, 'b' to 3, 'r' to 5, 'q' to 9, 'k' to 0)
    /** The material for colour c: his pieces minus the opponent's (1, 3, 3, 5, 9). */
    fun material(st: Position, c: Char): Int {
        var s = 0
        for (p in st.board) if (p != EMPTY) s += VALUES.getValue(p.lowercaseChar()) * (if ((if (p.isUpperCase()) 'w' else 'b') == c) 1 else -1)
        return s
    }

    /* ---------- the initial squares: a piece that has stood there since the start ---------- */
    private val START_BOARD = Chess.parseFEN(Chess.START).board
    private fun homeSquares(st: Position): Set<Int> = (0 until 64).filter { START_BOARD[it] != EMPTY && st.board[it] == START_BOARD[it] }.toSet()
    private fun afterMove(home: Set<Int>, m: Move): Set<Int> {
        val out = home.toMutableSet()
        out -= m.from; out -= m.to
        if (m.flag == 'k') out -= m.to + 1
        if (m.flag == 'q') out -= m.to - 2
        return out
    }
    private fun fromHome(st: Position, m: Move, home: Set<Int>) = st.board[m.from] != EMPTY && m.from in home
    /** A developing move (v156): a piece — not a pawn — from the square it has stood on since the start. */
    private fun developing(st: Position, m: Move, home: Set<Int>) = fromHome(st, m, home) && st.board[m.from].lowercaseChar() != 'p'
    private fun takenSq(m: Move) = if (m.flag == 'e') (m.from and 7.inv()) or (m.to and 7) else m.to

    /* ---------- the kinds of answers ---------- */
    /** A blunder of a piece: the opponent's best reply takes something of ours and is ahead in material, and our best
     *  reply does not win it back — the square that piece stood on before m (m's own piece — where it came from). */
    private suspend fun blunderPiece(e: Engines, st: Position, c: Char, m: Move): Int? {
        val before = material(st, c); val s1 = Chess.make(st, m)
        val r1 = e.sf(Chess.toFEN(s1)).best ?: return null
        val m1 = Chess.findMove(s1, r1) ?: return null
        val taken = takenSq(m1)
        if (s1.board[taken] == EMPTY) return null
        val s2 = Chess.make(s1, m1)
        if (material(s2, c) >= before) return null
        val r2 = e.sf(Chess.toFEN(s2)).best ?: return null
        val m2 = Chess.findMove(s2, r2) ?: return null
        if (material(Chess.make(s2, m2), c) >= before) return null
        return if (taken == m.to) m.from else taken
    }
    /** The moves that win material which stays after the opponent's best reply. */
    private suspend fun grabs(e: Engines, st: Position, c: Char, ucis: List<String>): Set<String> = coroutineScope {
        val before = material(st, c)
        ucis.map { u -> async {
            val s1 = after(st, u)
            if (material(s1, c) <= before) return@async null
            val r = e.sf(Chess.toFEN(s1)).best ?: return@async if (Chess.status(s1) == Status.MATE) u else null
            val m = Chess.findMove(s1, r) ?: return@async null
            if (material(Chess.make(s1, m), c) > before) u else null
        } }.awaitAll().filterNotNull().toSet()
    }
    /** A simple material tactic by Stockfish's best moves: the move takes nothing, the reply takes nothing, our next move
     *  wins material (not taking the piece the reply has just moved), the reply does not win it back → the line. */
    private suspend fun tactics(e: Engines, st: Position, c: Char, ucis: List<String>): Map<String, List<String>> = coroutineScope {
        val before = material(st, c)
        ucis.map { u -> async {
            var s = after(st, u)
            if (material(s, c) != before) return@async null
            val line = mutableListOf(u)
            var reply: Move? = null
            for (step in 0 until 3) {
                val r = e.sf(Chess.toFEN(s)).best ?: return@async null
                val m = Chess.findMove(s, r) ?: return@async null
                if (step == 0) reply = m
                if (step == 1 && takenSq(m) == reply!!.to) return@async null
                s = Chess.make(s, m)
                val mat = material(s, c)
                if (if (step == 0) mat != before else mat <= before) return@async null
                line += r
            }
            u to line.take(3)
        } }.awaitAll().filterNotNull().toMap()
    }

    /* ---------- the game ---------- */
    private class Mine(val p: Ply, val state: Position, val m: Move, val home: Set<Int>, val after: String) {
        lateinit var ref: SfScore; lateinit var aft: SfScore; var best: String? = null
        var loss = 0.0; var cls = 0
        var exp: List<Pair<String, Double>> = emptyList()
        var ev: Map<String, SfScore> = emptyMap()   // each move looked at — its judgement (the deep one, if 2c gave it)
        var deep = false; var gone = false
    }
    private class Good(val uci: String, val p: Double, val cls: Int, val loss: Double, val sc: SfScore) {
        var dev = false; var grab = false; var tactic: List<String>? = null; var mate: Int? = null; var save = false
        fun alt() = MkAlt(uci, p, cls, loss, dev, grab, tactic, mate, save)
    }

    /** The mistakes of colour in a game, at the level (findMistakes): in the order of the game; skip — the plies not judged
     *  (the tricky moves: findTricky, v156); tick(0…1) — how far. */
    suspend fun findMistakes(e: Engines, plies: List<Ply>, colour: Char, level: Int, oppo: Int? = null, skip: Set<Int> = emptySet(), tick: (Double) -> Unit = {}): List<MkFound> = coroutineScope {
        if (plies.isEmpty()) return@coroutineScope emptyList()
        val mine = mutableListOf<Mine>()
        var home = homeSquares(Chess.parseFEN(plies[0].fen))
        for (p in plies) {
            val st = Chess.parseFEN(p.fen); val m = Chess.findMove(st, p.uci) ?: break
            if (p.color == colour) mine += Mine(p, st, m, home, Chess.toFEN(Chess.make(st, m)))
            home = afterMove(home, m)
        }
        // 1. the moves played
        var done = 0; val all = mine.size * 2
        val evs = mine.flatMap { listOf(it.p.fen, it.after) }.map { f -> async { e.sf(f).also { tick(0.5 * ++done / all) } } }.awaitAll()
        mine.forEachIndexed { i, x -> x.ref = evs[2 * i].score; x.aft = evs[2 * i + 1].score; x.best = evs[2 * i].best }
        // the position is worth no more than its best move shows
        val cand = mine.filter { x ->
            Sf.goodTo(Sf.classOf(Sf.lossOf(x.ref, x.aft, colour))) != null && x.best != null && x.p.uci != x.best && Chess.findMove(x.state, x.best!!) != null
        }
        cand.map { x -> async {
            val b = e.sf(fenAfter(x.state, x.best!!)).score
            if (Sf.lossOf(x.ref, b, colour) > 0) x.ref = b
        } }.awaitAll()
        val bad = mutableListOf<Mine>(); val idle = mutableListOf<Mine>()
        for (x in mine) {
            x.loss = Sf.lossOf(x.ref, x.aft, colour); x.cls = Sf.classOf(x.loss)
            // a tricky move — no mistake at all (2b)
            if (Sf.goodTo(x.cls) != null && x.p.uci != x.best && x.p.ply !in skip) (if (cpFor(x.aft, colour) >= IDLE_CP) idle else bad) += x
        }
        fun idleOf(x: Mine) = MkFound(x.p.ply, x.p.uci, x.cls, x.loss, IDLE, 0.0, 0.0, null, "i", emptyList())
        if (bad.isEmpty()) { tick(1.0); return@coroutineScope idle.map(::idleOf) }
        // 2. Maia at the level; 3. Stockfish on the moves expected
        val res = e.maia(bad.map { x -> Ask(x.p.fen, x.p.prior, level, oppo ?: level) })
        bad.forEachIndexed { i, x -> x.exp = withBest(res[i], x.best) }
        val kids = bad.flatMap { x -> x.exp.filter { it.first != x.p.uci }.map { (u) -> fenAfter(x.state, u) } }.distinct()
        done = 0
        val kidEv = kids.map { f -> async { f to e.sf(f).score.also { tick(0.5 + 0.2 * ++done / max(1, kids.size)) } } }.awaitAll().toMap()
        for (x in bad) x.ev = x.exp.filter { it.first != x.p.uci }.associate { (u) -> u to kidEv.getValue(fenAfter(x.state, u)) }
        // 2c. the deeper check (v156): the move played, the moves that pass as good answers, the best — side by side
        done = 0
        bad.map { x -> async {
            val lim = Sf.goodTo(x.cls)!!
            val ucis = (listOfNotNull(x.p.uci, x.best) + x.exp.filter { (u) -> u != x.p.uci && (u == x.best || Sf.lossOf(x.ref, x.ev.getValue(u), colour) <= lim) }.map { it.first }).distinct()
            val d = e.deep(x.p.fen, ucis)
            if (d != null) tick(0.7 + 0.2 * ++done / bad.size)
            val aft = d?.get(x.p.uci) ?: return@async   // no deep answer for the move played: as it was
            var ref: SfScore? = null; var best: String? = null   // the best of them (the first of equals)
            for (u in ucis) { val sc = d[u] ?: continue; if (ref == null || Sf.lossOf(sc, ref, colour) > 0) { ref = sc; best = u } }
            x.ref = ref!!; x.aft = aft; x.best = best
            x.loss = Sf.lossOf(x.ref, x.aft, colour); x.cls = Sf.classOf(x.loss)
            x.ev = ucis.filter { it != x.p.uci }.mapNotNull { u -> (d[u] ?: x.ev[u])?.let { u to it } }.toMap()   // the rest — not good answers (4)
            x.deep = true
            x.gone = Sf.goodTo(x.cls) == null || x.p.uci == x.best
            if (!x.gone && cpFor(x.aft, colour) >= IDLE_CP) { x.gone = true; synchronized(idle) { idle += x } }
        } }.awaitAll()
        bad.removeAll { it.gone }
        val idles = idle.sortedBy { it.p.ply }.map(::idleOf)
        // 4. the good answers, the themes
        val out = mutableListOf<MkFound>()
        for (x in bad) {
            val lim = Sf.goodTo(x.cls)!!
            val good = mutableListOf<Good>()
            for ((u, q) in x.exp) {
                if (u == x.p.uci) continue
                val sc = x.ev[u] ?: continue; val l = Sf.lossOf(x.ref, sc, colour)
                if (l <= lim || u == x.best) good += Good(u, q, if (u == x.best) 0 else Sf.classOf(l), l, sc)
            }
            val avoid = good.sumOf { it.p }
            val pPlayed = x.exp.firstOrNull { it.first == x.p.uci }?.second
            for (g in good) g.dev = developing(x.state, Chess.findMove(x.state, g.uci)!!, x.home)   // v156: not a pawn
            var theme = NOT_OURS; var alts: List<Good> = good
            if (avoid > AVOID) {
                val grab = if (grabs(e, x.state, colour, listOf(x.p.uci)).isNotEmpty()) emptySet() else grabs(e, x.state, colour, good.map { it.uci })
                val tac = if (tactics(e, x.state, colour, listOf(x.p.uci)).isNotEmpty()) emptyMap()
                    else tactics(e, x.state, colour, good.filter { it.uci !in grab }.map { it.uci })
                val mates = if (mateIn(x.aft, colour) != null) emptyMap()
                    else good.mapNotNull { g -> mateIn(g.sc, colour)?.let { g.uci to it } }.toMap()
                val sq = blunderPiece(e, x.state, colour, x.m)
                for (g in good) {
                    g.grab = g.uci in grab; g.tactic = tac[g.uci]; g.mate = mates[g.uci]
                    g.save = sq != null && Chess.findMove(x.state, g.uci)!!.from == sq
                }
                theme = UNCLASSIFIED
                for ((th, has) in listOf<Pair<Int, (Good) -> Boolean>>(BLUNDER to { it.save }, MATE to { it.mate != null }, HANGING to { it.grab }, TACTIC to { it.tactic != null })) {
                    val lst = good.filter(has)
                    if (lst.sumOf { it.p } > AVOID) { theme = th; alts = lst; break }
                }
                if (theme == UNCLASSIFIED) {
                    val dev = good.filter { it.dev }
                    if (dev.sumOf { it.p } > AVOID) {
                        // a pawn played (even from its square) or not from the start — too little developed (v156)
                        theme = if (!developing(x.state, x.m, x.home)) (if (x.p.ply / 2 + 1 <= OPENING_MOVES) DEV_OPENING else DEV) else BAD_DEV
                        alts = dev
                    }
                }
                if (theme == UNCLASSIFIED) {
                    // «недооценили ответ соперника» (v161): one reply far above the rest — the move did not see it
                    val r = e.top(x.after); val opp = if (colour == 'w') 'b' else 'w'
                    if (r != null && r.size >= 2 && cpOf(r[0].second, opp) - cpOf(r[1].second, opp) > REPLY_CP) theme = MISSED_REPLY
                }
            }
            val share = alts.sumOf { it.p }
            val col = if (theme == NOT_OURS) "g" else if (theme == UNCLASSIFIED) "n" else if (share > RED) "r" else "y"
            out += MkFound(x.p.ply, x.p.uci, x.cls, x.loss, theme, share, avoid, pPlayed, col, alts.map { it.alt() })
        }
        // 5. not a mistake at our level: from which level it is one — +UP_STEP at a time, up to UP_TOP (both sides there)
        var left = out.indices.filter { out[it].theme == NOT_OURS }.map { out[it] to bad[it] }
        var L = level + UP_STEP
        while (left.isNotEmpty()) {
            val lv = min(L, UP_TOP)
            val r = e.maia(left.map { (_, x) -> Ask(x.p.fen, x.p.prior, lv, lv) })
            val next = left.mapIndexed { i, (o, x) -> async {
                val lim = Sf.goodTo(x.cls)!!
                val good = withBest(r[i], x.best).filter { it.first != x.p.uci }.map { (u, q) -> async {
                    val l = Sf.lossOf(x.ref, (if (x.deep) x.ev[u] else null) ?: e.sf(fenAfter(x.state, u)).score, colour)
                    if (l <= lim || u == x.best) MkAlt(u, q, if (u == x.best) 0 else Sf.classOf(l), l) else null
                } }.awaitAll().filterNotNull()
                val share = good.sumOf { it.p }
                if (share > AVOID || lv >= UP_TOP) { o.up = MkUp(if (share > AVOID) lv else null, share, good); null } else o to x
            } }.awaitAll().filterNotNull()
            tick(0.9 + 0.1 * min(1.0, (lv - level).toDouble() / max(1, UP_TOP - level)))
            left = next
            if (lv >= UP_TOP) break
            L += UP_STEP
        }
        tick(1.0)
        (out + idles).sortedBy { it.ply }
    }

    /** The good moves of colour (findGood): a dark or light green move whose as good moves (it counted) the level plays
     *  less than RARE (very — less than VERY), not where the level's average move is too good anyway. */
    suspend fun findGood(e: Engines, plies: List<Ply>, colour: Char, level: Int, oppo: Int? = null, tick: (Double) -> Unit = {}): List<GoodMove> = coroutineScope {
        class X(val p: Ply, val state: Position, val after: String) { var ref = SfScore(cp = 0); var loss = 0.0; var cls = 0 }
        val mine = mutableListOf<X>()
        for (p in plies) {
            val st = Chess.parseFEN(p.fen); val m = Chess.findMove(st, p.uci) ?: break
            if (p.color == colour) mine += X(p, st, Chess.toFEN(Chess.make(st, m)))
        }
        if (mine.isEmpty()) { tick(1.0); return@coroutineScope emptyList() }
        var done = 0; val all = mine.size * 2
        val evs = mine.flatMap { listOf(it.p.fen, it.after) }.map { f -> async { e.sf(f).score.also { tick(0.3 * ++done / all) } } }.awaitAll()
        val cand = mutableListOf<X>()
        mine.forEachIndexed { i, x ->
            x.ref = evs[2 * i]; x.loss = Sf.lossOf(x.ref, evs[2 * i + 1], colour); x.cls = Sf.classOf(x.loss)
            if (x.cls <= 1) cand += x
        }
        if (cand.isEmpty()) { tick(1.0); return@coroutineScope emptyList() }
        val res = e.maia(cand.map { x -> Ask(x.p.fen, x.p.prior, level, oppo ?: level) })
        done = 0
        val out = cand.mapIndexed { i, x -> async {
            val exp = withBest(res[i], e.sf(x.p.fen).best, x.p.uci)
            val pPlayed = exp.firstOrNull { it.first == x.p.uci }?.second
            var good = pPlayed ?: 0.0
            var rest = exp.sumOf { (u, q) -> if (u == x.p.uci) 0.0 else q }
            for ((u, q) in exp) {
                if (good >= RARE || good + rest < VERY || (good >= VERY && good + rest < RARE)) break   // clear already
                if (u == x.p.uci) continue
                val sc = e.sf(fenAfter(x.state, u)).score
                if (Sf.classOf(Sf.lossOf(x.ref, sc, colour)) <= x.cls) good += q
                rest -= q
            }
            var found: GoodMove? = null
            if (good < RARE) {
                val mean = meanOf(e, x.state, exp, colour)
                if (mean < IDLE_CP) found = GoodMove(x.p.ply, x.p.uci, x.cls, x.loss, good, good < VERY, pPlayed, mean, cpOf(evs[2 * mine.indexOf(x) + 1], colour))
            }
            tick(0.3 + 0.7 * ++done / cand.size)
            found
        } }.awaitAll()
        tick(1.0)
        out.filterNotNull()
    }

    /** The tricky moves of colour (findTricky): not Stockfish's best A, yet after the opponent's common replies the move B
     *  gives on average TRICK_CP more than its own judgement and BEAT_CP more than A; not where too good anyway. */
    suspend fun findTricky(e: Engines, plies: List<Ply>, colour: Char, level: Int, oppo: Int? = null, tick: (Double) -> Unit = {}): List<TrickyMove> = coroutineScope {
        class X(val p: Ply, val state: Position) { var best: String? = null }
        class Slot(val x: X, val s: Position, val fen: String, val over: Boolean) {
            var exp: List<Pair<String, Double>> = emptyList(); var obj = 0.0; var avg = 0.0; var replies: List<Reply> = emptyList()
        }
        val mine = mutableListOf<X>()
        for (p in plies) {
            val st = Chess.parseFEN(p.fen); Chess.findMove(st, p.uci) ?: break
            if (p.color == colour) mine += X(p, st)
        }
        val refs = mine.map { x -> async { e.sf(x.p.fen) } }.awaitAll()
        val cand = mine.filterIndexed { i, x -> x.best = refs[i].best; x.best != null && x.best != x.p.uci && Chess.findMove(x.state, x.best!!) != null }
        if (cand.isEmpty()) { tick(1.0); return@coroutineScope emptyList() }
        val slots = cand.flatMap { x -> listOf(x.best!!, x.p.uci).map { u ->
            val s = after(x.state, u); val st = Chess.status(s)
            Slot(x, s, Chess.toFEN(s), st == Status.MATE || st == Status.STALEMATE)
        } }
        var done = 0
        suspend fun judge(list: List<Slot>, from: Double, to: Double) = coroutineScope {
            val ask = list.filter { !it.over }
            val res = if (ask.isNotEmpty()) e.maia(ask.map { sl -> Ask(sl.fen, (sl.x.p.prior + sl.x.p.fen).takeLast(7), oppo ?: level, level) }) else emptyList()
            ask.forEachIndexed { i, sl -> sl.exp = cut(res[i]) }
            done = 0
            list.map { sl -> async {
                sl.obj = cpOf(e.sf(sl.fen).score, colour)
                if (sl.over) { sl.avg = sl.obj; sl.replies = emptyList() }
                else {
                    sl.replies = sl.exp.map { (u, q) -> async { Reply(u, q, cpOf(e.sf(fenAfter(sl.s, u)).score, colour)) } }.awaitAll()
                    val total = sl.replies.sumOf { it.p }
                    sl.avg = if (total != 0.0) sl.replies.sumOf { it.p * it.cp } / total else sl.obj
                }
                tick(from + (to - from) * ++done / list.size)
            } }.awaitAll()
        }
        // B first; A only where B gains TRICK_CP on its own judgement
        val bs = cand.indices.map { slots[2 * it + 1] }
        judge(bs, 0.0, 0.4)
        val keep = bs.map { it.avg - it.obj >= TRICK_CP }
        judge(cand.indices.filter { keep[it] }.map { slots[2 * it] }, 0.4, 0.8)
        val found = cand.indices.filter { i ->
            val a = slots[2 * i]; val b = slots[2 * i + 1]
            keep[i] && b.avg - b.obj >= TRICK_CP && b.avg - a.avg >= BEAT_CP
        }
        if (found.isEmpty()) { tick(1.0); return@coroutineScope emptyList() }
        val ours = e.maia(found.map { i -> cand[i].let { x -> Ask(x.p.fen, x.p.prior, level, oppo ?: level) } })
        val out = mutableListOf<TrickyMove>()
        for ((k, i) in found.withIndex()) {
            val x = cand[i]; val a = slots[2 * i]; val b = slots[2 * i + 1]
            val mean = meanOf(e, x.state, withBest(ours[k], x.best, x.p.uci), colour)
            if (mean >= IDLE_CP) continue
            out += TrickyMove(x.p.ply, x.p.uci, x.best!!, a.obj, b.obj, a.avg, b.avg, b.avg - b.obj, mean,
                b.replies.sortedByDescending { it.p }.take(4))
        }
        tick(1.0)
        out
    }

    /** A move of a position looked into («Разобрать подробнее»): its share, judgement, loss and class; best — Stockfish's. */
    @Serializable
    data class Looked(val uci: String, val p: Double, val sc: SfScore, val loss: Double, val cls: Int, val best: Boolean)
    @Serializable
    data class Investigation(val ref: SfScore, val moves: List<Looked>)

    /** What players of level play in a position (both sides at it, up to COVER; the move played and Stockfish's best too),
     *  each by Stockfish, the most common first; loss — for the side to move. */
    suspend fun investigate(e: Engines, fen: String, prior: List<String>, level: Int, played: String?): Investigation = coroutineScope {
        val state = Chess.parseFEN(fen); val mover = state.turn
        val r = e.maia(listOf(Ask(fen, prior, level, level)))[0]
        val all = r.toMap(); val exp = cut(r)
        if (played != null && exp.none { it.first == played } && Chess.findMove(state, played) != null) exp += played to (all[played] ?: 0.0)
        val top = e.sf(fen)
        val best = top.best
        if (best != null && exp.none { it.first == best } && Chess.findMove(state, best) != null) exp += best to (all[best] ?: 0.0)
        val scs = exp.map { (u) -> async { e.sf(fenAfter(state, u)).score } }.awaitAll()
        val bi = exp.indexOfFirst { it.first == best }
        val ref = if (bi >= 0 && Sf.lossOf(top.score, scs[bi], mover) > 0) scs[bi] else top.score
        val moves = exp.mapIndexed { i, (u, q) ->
            val sc = scs[i]; val loss = Sf.lossOf(ref, sc, mover)
            Looked(u, q, sc, loss, if (u == best) 0 else Sf.classOf(loss), u == best)
        }
        Investigation(ref, moves.sortedByDescending { it.p })
    }
}

/** A game analysed (the site's app/game.js countMistakes — localStorage chesswisecat.mistakes.v1, here files/mistakes.json,
 *  the same JSON; on this device only, not in the account): the analysis's version, the level (the child's side) and
 *  the level of each side looked at, when, the mistakes, the good moves, the tricky ones, and Stockfish on every
 *  position of the game (ev — the thermometer and the graph); what Stockfish said, kept for the next time (v157: another
 *  level — not asked again): each position's best move (bm, as ev), the moves judged deeply (dp: "position|uci"). */
@Serializable
data class GameMistakesRec(
    val v: Int, val lv: Int? = null, val lvs: Map<String, Int>? = null, val t: Long,
    val x: List<MkFound> = emptyList(), val ok: List<GoodMove> = emptyList(), val tr: List<TrickyMove> = emptyList(), val ev: List<SfScore>? = null,
    val bm: List<String?>? = null, val dp: Map<String, SfScore>? = null,
)

object GameMistakes {
    const val FILE = "mistakes.json"
    /** The analysis's version (the site's MK_V): one kept from an earlier version counts as not analysed (10 —
     *  development by pieces only, a tricky move no mistake, each mistake checked deeper: v156). */
    const val V = 10
    /** The level of a side nobody set (an opened game not counted; the site's MK_LEVEL); the child's — Progress.mkLevel. */
    const val LEVEL = 800
    private val J = kotlinx.serialization.json.Json { ignoreUnknownKeys = true; explicitNulls = false; encodeDefaults = true }
    private val SER = MapSerializer(String.serializer(), MapSerializer(String.serializer(), GameMistakesRec.serializer()))

    fun fresh(r: GameMistakesRec?): Boolean = r != null && r.v == V
    /** Up to date (the site's freshFor): of this version, and a game of the child's — at the level set now. */
    fun fresh(r: GameMistakesRec?, imp: Boolean, level: Int): Boolean = fresh(r) && (imp || r!!.lv == null || r.lv == level)
    /** playerId → gameId → the analysis (anything unreadable — none; a game unreadable — left out). */
    fun parse(text: String?): MutableMap<String, MutableMap<String, GameMistakesRec>> {
        val o = runCatching { J.parseToJsonElement(text ?: return mutableMapOf()) as kotlinx.serialization.json.JsonObject }.getOrNull() ?: return mutableMapOf()
        val out = mutableMapOf<String, MutableMap<String, GameMistakesRec>>()
        for ((pid, games) in o) {
            val g = games as? kotlinx.serialization.json.JsonObject ?: continue
            out[pid] = g.mapNotNull { (gid, r) -> runCatching { gid to J.decodeFromJsonElement(GameMistakesRec.serializer(), r) }.getOrNull() }.toMap().toMutableMap()
        }
        return out
    }
    fun encode(all: Map<String, Map<String, GameMistakesRec>>): String = J.encodeToString(SER, all)

    /** A finished game analysed (countMistakes): for each side looked at (sides — the child's), at its level, the
     *  tricky moves (first: no mistakes, those — v156), the mistakes, the good moves; then Stockfish on every position.
     *  tick(0…1) — how far. */
    suspend fun count(e0: MistakeFinder.Engines, moves: List<String>, sides: List<Char>, lvs: Map<Char, Int>, mine: Char?, before: GameMistakesRec? = null, now: () -> Long = System::currentTimeMillis, tick: (Double) -> Unit = {}): GameMistakesRec {
        val plies = MistakeFinder.pliesOf(moves)
        // what Stockfish said about this game before (v157, any version, any level): not asked again — each position's
        // judgement and best move (ev, bm), the moves judged deeply (dp); only the level's part is counted again
        val fens = plies.map { it.fen } + Chess.toFEN(plies.fold(Chess.parseFEN(Chess.START)) { s, p -> Chess.make(s, Chess.findMove(s, p.uci)!!) })
        val seed = HashMap<String, SfResult>()
        if (before?.ev != null && before.bm != null && before.ev.size == fens.size && before.bm.size == fens.size)
            fens.forEachIndexed { i, f -> seed[SfCache.key(f)] = SfResult(before.ev[i], before.bm[i]) }
        val dp = java.util.concurrent.ConcurrentHashMap<String, SfScore>(before?.dp.orEmpty())
        val e = object : MistakeFinder.Engines {
            override suspend fun sf(fen: String): SfResult = seed[SfCache.key(fen)] ?: e0.sf(fen)
            override suspend fun maia(batch: List<MistakeFinder.Ask>) = e0.maia(batch)
            override suspend fun top(fen: String) = e0.top(fen)
            override suspend fun deep(fen: String, ucis: List<String>): Map<String, SfScore>? {
                val k = { u: String -> SfCache.key(fen) + "|" + u }
                val out = LinkedHashMap<String, SfScore>(); val missing = mutableListOf<String>()
                for (u in ucis) { val sc = dp[k(u)]; if (sc != null) out[u] = sc else missing += u }
                if (missing.isNotEmpty()) {
                    val r = e0.deep(fen, missing) ?: return if (out.isEmpty()) null else out
                    for ((u, sc) in r) { out[u] = sc; dp[k(u)] = sc }
                }
                return out
            }
        }
        val x = mutableListOf<MkFound>(); val ok = mutableListOf<GoodMove>(); val tr = mutableListOf<TrickyMove>()
        for ((i, c) in sides.withIndex()) {
            val lv = lvs[c] ?: LEVEL
            fun tk(a: Double, b: Double): (Double) -> Unit = { g -> tick((i + a + (b - a) * g) / sides.size) }
            val t = MistakeFinder.findTricky(e, plies, c, lv, tick = tk(0.0, 0.3))
            tr += t
            x += MistakeFinder.findMistakes(e, plies, c, lv, skip = t.map { it.ply }.toSet(), tick = tk(0.3, 0.8))
            ok += MistakeFinder.findGood(e, plies, c, lv, tick = tk(0.8, 1.0))
        }
        // the thermometer: every position of the game (most already judged above) — and each one's best move, kept (bm)
        // with the moves judged deeply (dp): the objective part, for the next time (another level)
        val sfs = kotlinx.coroutines.coroutineScope { fens.map { f -> async { e.sf(f) } }.awaitAll() }
        return GameMistakesRec(V, mine?.let { lvs[it] }, lvs.mapKeys { it.key.toString() }, now(),
            x.sortedBy { it.ply }, ok.sortedBy { it.ply }, tr.sortedBy { it.ply }, sfs.map { it.score }, sfs.map { it.best }, dp.toSortedMap())
    }
}
