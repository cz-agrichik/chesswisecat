package com.wisecatchess.app

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.foundation.clickable
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.wisecatchess.core.Chess
import com.wisecatchess.core.GameMistakesRec
import com.wisecatchess.core.GameRules
import com.wisecatchess.core.GoodMove
import com.wisecatchess.core.MistakeFinder
import com.wisecatchess.core.MkFound
import com.wisecatchess.core.Move
import com.wisecatchess.core.Position
import com.wisecatchess.core.SfScore
import com.wisecatchess.core.TrickyMove
import java.math.RoundingMode
import java.text.NumberFormat
import java.util.Locale
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

/* The analysis of a game in the viewer — the site's app/game.js viewScreen: the marks of the moves (a mistake — ?! ? ??
   coloured by how bad, a tricky move — !?, a good one — ! !!), the move's box (what kind, the good answers and how many
   of the level find them, why), the thermometer and the graph (Stockfish along the game, from the side at the bottom),
   the summary under the levels. The analysis itself — GameAnalysis (kept on this device). */

/** The marks' colours (styles.css): a tricky move, a good one. */
val TrickCol = Color(0xFF9B59D0)
val GoodCol = Color(0xFF1B8A2E)

/** «12%», «3,5%», «<0,1%» (the site's pcText: not «0%» for a move some do find). */
fun pcText(w: Words, q: Double): String {
    val f = NumberFormat.getNumberInstance(Locale.forLanguageTag(w.lang)).apply { roundingMode = RoundingMode.HALF_UP; minimumFractionDigits = 0 }
    if (q > 0 && q < 0.0005) return "<" + f.apply { maximumFractionDigits = 1 }.format(0.1) + "%"
    return f.apply { maximumFractionDigits = if (q < 0.1) 1 else 0 }.format(100 * q) + "%"
}
/** Centipawns as pawns: +1.2, −0.4, 0.0. */
fun pawns(cp: Double): String {
    val v = floor(cp / 10 + 0.5) / 10
    return if (v != 0.0) (if (v > 0) "+" else "−") + String.format(Locale.ROOT, "%.1f", abs(v)) else "0.0"
}
/** The chances (Win%) of a position for side. */
private fun chancesOf(sc: SfScore, side: Char): Double {
    val w = 50 + 50 * (if (sc.mate != null) (if (sc.win == 'w') 1.0 else -1.0) else 2 / (1 + exp(-0.00368208 * max(-1000, min(1000, sc.cp ?: 0)))) - 1)
    return if (side == 'w') w else 100 - w
}
/** A judgement in words from side: +1.2, −0.4, #3 (it mates), #−2 (it is mated). */
fun evText(sc: SfScore, side: Char): String =
    if (sc.mate != null) "#${if (sc.win == side) "" else "−"}${if (sc.mate != 0) sc.mate else ""}" else pawns(((if (side == 'w') 1 else -1) * (sc.cp ?: 0)).toDouble())

/** The marks of an analysis, one a move — a mistake first, then !?, then ! / !! (the site's shown). */
class MoveMarks(val an: GameMistakesRec?) {
    val mk: Map<Int, MkFound> = an?.x.orEmpty().associateBy { it.ply }
    val tr: Map<Int, TrickyMove> = an?.tr.orEmpty().filter { it.ply !in mk }.associateBy { it.ply }
    val ok: Map<Int, GoodMove> = an?.ok.orEmpty().filter { it.ply !in mk && it.ply !in tr }.associateBy { it.ply }
    /** Ply's sign, its colour, and whether there is something to learn (💡). */
    fun of(ply: Int): Triple<String, Color, Boolean>? {
        mk[ply]?.let { return Triple(MistakeFinder.markOf(it.cls), markOfClass(it.cls), it.col == "r" || it.col == "y") }
        tr[ply]?.let { return Triple("!?", TrickCol, false) }
        ok[ply]?.let { return Triple(MistakeFinder.goodMark(it), GoodCol, false) }
        return null
    }
    /** The level a ply's side was looked at. */
    fun lvAt(ply: Int): Int = an?.lvs?.get(if (ply % 2 == 1) "b" else "w") ?: an?.lv ?: com.wisecatchess.core.GameMistakes.LEVEL

    /** On the board after move k: its mark on the square it went to, the arrows of the good answers (or of Stockfish's
     *  best beside a tricky move). */
    fun board(k: Int, states: List<Position>, moves: List<Move>): Pair<List<BoardArrow>, List<BoardMark>> {
        if (k < 1 || an == null) return emptyList<BoardArrow>() to emptyList()
        val m = moves[k - 1]; val st = states[k - 1]
        fun arrow(u: String) = Chess.findMove(st, u)?.let { BoardArrow(it.from, it.to, ArrowKind.GOOD) }
        mk[k - 1]?.let { x ->
            val alts = if (x.col == "g" && x.up != null) x.up!!.alts else x.alts
            return alts.mapNotNull { arrow(it.uci) } to listOf(BoardMark(m.to, MistakeFinder.markOf(x.cls), markOfClass(x.cls)))
        }
        tr[k - 1]?.let { t -> return listOfNotNull(arrow(t.best)) to listOf(BoardMark(m.to, "!?", TrickCol)) }
        ok[k - 1]?.let { g -> return emptyList<BoardArrow>() to listOf(BoardMark(m.to, MistakeFinder.goodMark(g), GoodCol)) }
        return emptyList<BoardArrow>() to emptyList()
    }
}

private fun moveNo(ply: Int) = "${ply / 2 + 1}${if (ply % 2 == 1) "…" else "."}"

@Composable
private fun MkDot(c: Color, size: Int = 10) { Box(Modifier.size(size.dp).clip(CircleShape).background(c)) }

/** Move k's box (the site's .gvmk): what matters first — the move with its mark and how the judgement moved, what it
 *  was (a mistake's kind, a tricky move, a good one) and the better move; the why (how many of the level play it, what
 *  it teaches, the replies, Stockfish's proof) — folded under «Почему так» (open — stays open from move to move);
 *  «🔎 Разобрать подробнее». ucis — the game's moves; side — the side at the bottom (the judgements told from it, as
 *  the thermometer). */
@Composable
fun ColumnScope.MoveBox(w: Words, marks: MoveMarks, k: Int, states: List<Position>, sans: List<String>, ucis: List<String>, side: Char) {
    val an = marks.an ?: return
    if (k < 1) return
    var why by remember { mutableStateOf(false) }
    val ply = k - 1; val lv = marks.lvAt(ply)
    fun sanAt(at: Int, u: String): String = Chess.findMove(states[at], u)?.let { mkFig(GameRules.san(states[at], it)) } ?: u
    fun lineSan(at: Int, ucis: List<String>): String {
        var s = states[at]
        return ucis.joinToString(" ") { u -> val m = Chess.findMove(s, u) ?: return@joinToString u; val t = mkFig(GameRules.san(s, m)); s = Chess.make(s, m); t }
    }
    fun wp(cp: Double) = pawns(if (ply % 2 == 1) -cp else cp)   // from White's side, as the thermometer
    val ev = an.ev
    val small = 13.sp; val lh = 17.sp
    val x = marks.mk[ply]; val t = marks.tr[ply]; val g = marks.ok[ply]
    // the move, with its mark (as in the list), and how the judgement moved
    val mk = marks.of(ply)
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(buildAnnotatedString {
            append(moveNo(ply) + sans[ply])
            if (mk != null && mk.first.isNotEmpty()) withStyle(SpanStyle(color = mk.second, fontWeight = FontWeight.Black)) { append(mk.first) }
        }, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp)
        if (ev != null && k < ev.size) Text("${evText(ev[k - 1], side)} → ${evText(ev[k], side)}", color = Muted, fontSize = 13.sp)
    }
    fun alts(list: List<com.wisecatchess.core.MkAlt>, extra: Boolean, shares: Boolean) = buildAnnotatedString {
        list.forEachIndexed { i, a ->
            if (i > 0) append(", ")
            withStyle(SpanStyle(fontWeight = FontWeight.ExtraBold)) { append(sanAt(ply, a.uci)) }
            if (extra) when { a.mate != null -> append(" (${w.t("mkMate", a.mate!!)})"); a.tactic != null -> append(" (${lineSan(ply, a.tactic!!)})") }
            if (shares) withStyle(SpanStyle(color = Muted, fontSize = small)) { append(" " + pcText(w, a.p)) }
        }
    }
    // the gist: what it was, and what was better
    x?.let { x ->
        MkHead(mkColor(x.col), w.map("mkThemes")[x.theme.toString()] ?: "")
        val better = if (x.col == "g" && x.up != null) x.up!!.alts else x.alts
        if (x.theme != MistakeFinder.IDLE && better.isNotEmpty()) Text(buildAnnotatedString {
            append(w.t(if (x.col == "g") "mkBetter" else "mkNeed") + ": "); append(alts(better, extra = x.col != "g", shares = false))
        }, color = Ink, fontSize = 15.sp, lineHeight = 20.sp)
    }
    t?.let { MkHead(TrickCol, w.t("gvTrick")) }
    g?.let { MkHead(GoodCol, w.map("gvGoodKinds")[MistakeFinder.goodKind(it).toString()] ?: "") }
    // the why — folded
    if (x != null || t != null || g != null) {
        Text("${if (why) "▾" else "▸"} ${w.t("gvWhy")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp,
            modifier = Modifier.clickable { why = !why }.padding(vertical = 4.dp))
        if (why) Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            x?.let { x ->
                when (x.col) { "r", "y" -> "💡 ${w.t("mkLearnable")}"; "g" -> "🤷 ${w.t("mkExpected")}"; else -> null }?.let { Text(it, color = Ink, fontSize = 14.sp, lineHeight = 18.sp) }
                val up = x.up
                when {
                    x.theme == MistakeFinder.IDLE -> Text(w.t("mkIdle"), color = Muted, fontSize = small, lineHeight = lh)
                    x.col == "g" && up != null -> {
                        Text(w.t("mkUpOurs", marks.lvAt(x.ply), pcText(w, x.share)), color = Ink, fontSize = 14.sp, lineHeight = 18.sp)
                        Text(if (up.lv != null) w.t("mkUp", up.lv!!, pcText(w, up.share)) else w.t("mkUpNone", MistakeFinder.UP_TOP, pcText(w, up.share)),
                            color = Ink, fontSize = 14.sp, lineHeight = 18.sp)
                        if (up.alts.isNotEmpty()) Text(buildAnnotatedString {
                            append((if (up.lv != null) w.t("mkUpAlts", up.lv!!) else w.t("mkUpBest", MistakeFinder.UP_TOP)) + ": ")
                            append(alts(up.alts, extra = false, shares = true))
                        }, color = Ink, fontSize = 14.sp, lineHeight = 18.sp)
                    }
                    x.alts.isNotEmpty() -> {
                        Text(buildAnnotatedString { append(w.t(if (x.col == "g") "mkBetter" else "mkNeed") + ": "); append(alts(x.alts, extra = true, shares = true)) },
                            color = Ink, fontSize = 14.sp, lineHeight = 18.sp)
                        Text(w.t("mkShare", pcText(w, x.share), lv), color = Muted, fontSize = small, lineHeight = lh)
                    }
                    else -> Text(w.t("mkNone", lv), color = Muted, fontSize = small, lineHeight = lh)
                }
            }
            t?.let { t ->
                Text(w.t("gvTrickWhy", sanAt(ply, t.best), wp(t.objA), wp(t.objB), lv, wp(t.avgB), wp(t.avgA)), color = Ink, fontSize = 14.sp, lineHeight = 18.sp)
                val reps = t.replies.joinToString(", ") { "${sanAt(k, it.uci)} ${pcText(w, it.p)} (${wp(it.cp)})" }
                Text(w.t("gvTrickReplies", reps), color = Muted, fontSize = small, lineHeight = lh)
                Text(w.t("gvProof", wp(t.objB), wp(t.mean), lv), color = Muted, fontSize = small, lineHeight = lh)
            }
            g?.let { g ->
                Text(w.t("gvGoodShare", pcText(w, g.share), lv), color = Muted, fontSize = small, lineHeight = lh)
                Text(w.t("gvProof", wp(g.playedCp), wp(g.mean), lv), color = Muted, fontSize = small, lineHeight = lh)
            }
        }
    }
    MoreBox(w, marks, k, states, ucis, side)
}

/** A part of the move's box: its dot (the colour of what it is) and its name. */
@Composable
private fun MkHead(dot: Color, title: String) = Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
    MkDot(dot, 12); Text(title, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp)
}

/** «🔎 Разобрать подробнее» (the site's .gvmore): what players of a level (both sides at it) play in the position
 *  before move k — each move by Stockfish, its class and judgement, the move played marked; the level to choose;
 *  the position on Lichess. Open — stays open from move to move. */
@Composable
private fun MoreBox(w: Words, marks: MoveMarks, k: Int, states: List<Position>, ucis: List<String>, side: Char) {
    var open by remember { mutableStateOf(false) }
    var mlv by remember { mutableStateOf<Int?>(null) }
    val ctx = LocalContext.current
    val uri = LocalUriHandler.current
    Text("🔎 ${w.t("gvMore")}", color = Ink, fontWeight = FontWeight.Bold, fontSize = 14.sp, textDecoration = TextDecoration.Underline,
        modifier = Modifier.clickable { open = !open }.padding(vertical = 4.dp))
    if (!open || k < 1) return
    val ply = k - 1; val lv = mlv ?: marks.lvAt(ply); val st = states[ply]
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(w.t("gvMoreLevel"), color = Ink, fontWeight = FontWeight.Bold, fontSize = 14.sp, modifier = Modifier.weight(1f))
        ChunkyButton(onClick = { mlv = (lv - 100).coerceAtLeast(600) }, small = true, bg = Paper, enabled = lv > 600) {
            Text("−", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
        }
        Text("$lv", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
        ChunkyButton(onClick = { mlv = (lv + 100).coerceAtMost(2600) }, small = true, bg = Paper, enabled = lv < 2600) {
            Text("+", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
        }
    }
    // the same position on Lichess's analysis board, from the side that moved
    val li = "https://lichess.org/analysis/standard/${Chess.toFEN(st).replace(' ', '_')}?color=${if (st.turn == 'w') "white" else "black"}"
    Text("♞ ${w.t("gvLichess")} ↗", color = Ink, fontSize = 14.sp, textDecoration = TextDecoration.Underline,
        modifier = Modifier.clickable { runCatching { uri.openUri(li) } }.padding(vertical = 2.dp))
    val key = "$k:$lv"
    var got by remember { mutableStateOf<Pair<String, MistakeFinder.Investigation?>?>(null) }
    LaunchedEffect(key) {
        if (got?.first == key) return@LaunchedEffect
        got = null
        val fen = Chess.toFEN(st)
        val prior = states.subList(maxOf(0, ply - 7), ply).map(Chess::toFEN)
        val r = try {
            GameAnalysis.maiaReady(ctx)
            MistakeFinder.investigate(GameAnalysis.engines, fen, prior, lv, ucis.getOrNull(ply))
        } catch (e: Exception) {
            if (e is kotlinx.coroutines.CancellationException) throw e
            android.util.Log.w("WiseCat", "investigate: $e"); null
        }
        got = key to r
    }
    val res = got?.takeIf { it.first == key }
    when {
        res == null -> Text(GameAnalysis.loading?.let { w.t("gLvLoading", Math.round(it * 100)) } ?: w.t("gvMoreCounting"), color = Muted, fontSize = 13.sp)
        res.second == null -> Text(w.t("gLvFail"), color = Muted, fontSize = 13.sp)
        else -> {
            val inv = res.second!!
            val names = w.map("gvClasses")
            Text(w.t("gvMoreHead", moveNo(ply) + mkSan(st, ucis[ply]), lv), color = Muted, fontSize = 13.sp, lineHeight = 17.sp)
            for (mv in inv.moves) Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(6.dp)).background(if (mv.uci == ucis.getOrNull(ply)) SunSoft else Color.Transparent)
                    .padding(horizontal = 4.dp, vertical = 2.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                MkDot(markOfClass(mv.cls))
                Text(buildAnnotatedString {
                    withStyle(SpanStyle(fontWeight = FontWeight.ExtraBold)) { append(mkSan(st, mv.uci)) }
                    append(" " + pcText(w, mv.p) + " ")
                    withStyle(SpanStyle(color = Muted, fontSize = 12.sp)) { append("${names[mv.cls.toString()] ?: ""} (${evText(mv.sc, side)})") }
                    if (mv.uci == ucis.getOrNull(ply)) withStyle(SpanStyle(color = Muted, fontSize = 12.sp)) { append("  ← ${w.t("gvMorePlayed")}") }
                }, color = Ink, fontSize = 14.sp, lineHeight = 18.sp)
            }
        }
    }
}

/** The thermometer and the graph (the site's .gvtherm, .gvgraph): Stockfish's chances along the game from the side at
 *  the bottom, 50 % dashed, the marks of the moves as dots, the position looked at — a line; a tap — to that position. */
@Composable
fun EvalGraph(w: Words, marks: MoveMarks, k: Int, side: Char, onPick: (Int) -> Unit) {
    val ev = marks.an?.ev ?: return
    if (ev.size < 2) return
    val ours = if (side == 'w') Color(0xFFF7F4EC) else Color(0xFF3A3A44)
    val them = if (side == 'w') Color(0xFF3A3A44) else Color(0xFFF7F4EC)
    if (k < ev.size) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        // the thermometer: the chances of the side at the bottom, now
        Box(Modifier.weight(1f).height(14.dp).clip(RoundedCornerShape(7.dp)).background(Color(0xFF3A3A44))) {
            Box(Modifier.fillMaxHeight().fillMaxWidth((chancesOf(ev[k], side) / 100).toFloat().coerceIn(0f, 1f)).background(Color(0xFFF7F4EC)))
        }
        Text(evText(ev[k], side), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp)
    }
    val n = ev.size - 1
    Canvas(Modifier.fillMaxWidth().height(90.dp).clip(RoundedCornerShape(8.dp)).semantics { contentDescription = w.t("gvGraph") }
        .pointerInput(n) { detectTapGestures { p -> onPick(Math.round(p.x / size.width * n)) } }) {
        val W = size.width; val H = size.height
        fun x(i: Int) = i.toFloat() / n * W
        fun y(sc: SfScore) = (H - chancesOf(sc, side) / 100 * H).toFloat()
        drawRect(them)
        val area = Path().apply { moveTo(0f, H); ev.forEachIndexed { i, sc -> lineTo(x(i), y(sc)) }; lineTo(W, H); close() }
        drawPath(area, ours)
        val line = Path().apply { ev.forEachIndexed { i, sc -> if (i == 0) moveTo(x(i), y(sc)) else lineTo(x(i), y(sc)) } }
        drawPath(line, Color(0xFFF08A24), style = Stroke(width = 2.dp.toPx()))
        drawLine(Color(0xFF9AA0A6), Offset(0f, H / 2), Offset(W, H / 2), strokeWidth = 1.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(8f, 8f)))
        drawLine(Color(0xFF3B82F6), Offset(x(k.coerceIn(0, n)), 0f), Offset(x(k.coerceIn(0, n)), H), strokeWidth = 2.dp.toPx())
        fun dot(ply: Int, c: Color, r: Float) {
            if (ply + 1 > n) return
            val at = Offset(x(ply + 1), y(ev[ply + 1]))
            drawCircle(c, r.dp.toPx(), at); drawCircle(Color.White, r.dp.toPx(), at, style = Stroke(width = 1.5.dp.toPx()))
        }
        for (xm in marks.mk.values) dot(xm.ply, markOfClass(xm.cls), 5f)
        for (t in marks.tr.values) dot(t.ply, TrickCol, 5f)
        for (g in marks.ok.values) dot(g.ply, GoodCol, 4.5f)
    }
}

/** The summary under the levels (the site's .gvmsum): how many mistakes at the level, by what they teach; the good and
 *  the tricky moves. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AnalysisSummary(w: Words, marks: MoveMarks, sides: List<Char>) {
    val an = marks.an ?: return
    val lvs = sides.joinToString(" / ") { c -> (an.lvs?.get(c.toString()) ?: an.lv ?: com.wisecatchess.core.GameMistakes.LEVEL).toString() }
    Text(if (an.x.isNotEmpty()) w.t("gvMistakes", an.x.size, lvs) else w.t("gvNoMistakes", lvs), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp)
    val cols = listOf("r", "y", "n", "g", "i"); val words = w.map("mkCols")
    val n = cols.associateWith { c -> an.x.count { it.col == c } }
    if (an.x.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        cols.forEachIndexed { i, c ->
            if (c == "i" && n.getValue(c) == 0) return@forEachIndexed
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                MkDot(mkColor(c)); Text("${n.getValue(c)} ${words[i.toString()] ?: ""}", color = Ink, fontSize = 13.sp)
            }
        }
    }
    if (marks.ok.isNotEmpty()) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        MkDot(GoodCol); Text(w.t("gvGoodSum", marks.ok.values.count { it.very }, marks.ok.values.count { !it.very }), color = Ink, fontSize = 13.sp)
    }
    if (marks.tr.isNotEmpty()) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        MkDot(TrickCol); Text(w.t("gvTrickSum", marks.tr.size), color = Ink, fontSize = 13.sp)
    }
}

/** Rich text through the words: a move or a bold piece goes into a text as a token (as an argument of Words.t), the
 *  finished text — into styled text, a move a link to it. */
private class Rich {
    private val spans = mutableListOf<Pair<String, Int?>>()   // the text, the position it leads to (null — bold only)
    private fun token(t: String, k: Int?): String { spans += t to k; return "\u0001${spans.size - 1}\u0002" }
    fun ref(k: Int, text: String) = token(text, k)
    fun bold(text: String) = token(text, null)
    fun build(s: String, onMove: (Int) -> Unit): AnnotatedString = buildAnnotatedString {
        var at = 0
        for (m in TOKEN.findAll(s)) {
            append(s.substring(at, m.range.first))
            val (t, k) = spans[m.groupValues[1].toInt()]
            if (k == null) withStyle(SpanStyle(fontWeight = FontWeight.ExtraBold)) { append(t) }
            else withLink(LinkAnnotation.Clickable("k$k", TextLinkStyles(SpanStyle(fontWeight = FontWeight.ExtraBold, textDecoration = TextDecoration.Underline))) { onMove(k) }) { append(t) }
            at = m.range.last + 1
        }
        append(s.substring(at))
    }
    companion object { val TOKEN = Regex("\u0001(\\d+)\u0002") }
}

/**
 * «📖 История партии» (the site's story): the game told from the analysis kept (so the same each time) — who played
 * whom and how it ended, the levels; the moments in the order of the game: the mistakes (how bad, what they teach,
 * the way out, how the judgement changed, a mate missed or let in, the reply), the tricky moves, the good ones, the
 * endgame; a turning point (?? and the red ? — not an idle one) or a mistake begins a paragraph; then the child's side
 * in numbers. A move in the text — a link to it (onMove: the position after it).
 */
@Composable
fun GameStory(w: Words, marks: MoveMarks, states: List<Position>, sans: List<String>, me: Char, names: (Char) -> String, ending: String,
              levels: com.wisecatchess.core.GameLevel?, onMove: (Int) -> Unit) {
    val an = marks.an ?: return
    val ev = an.ev ?: return
    val paras = remember(an, w.lang) { story(w, marks, an, ev, states, sans, me, names, ending, levels) }
    Text("📖 ${w.t("stTitle")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
    for ((rich, text, head) in paras) {
        if (head) Text(text, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp, modifier = Modifier.padding(top = 4.dp))
        else Text(rich.build(text, onMove), color = Ink, fontSize = 15.sp, lineHeight = 21.sp)
    }
}

private fun story(w: Words, marks: MoveMarks, an: GameMistakesRec, ev: List<SfScore>, states: List<Position>, sans: List<String>, me: Char,
                  names: (Char) -> String, ending: String, levels: com.wisecatchess.core.GameLevel?): List<Triple<Rich, String, Boolean>> {
    val rich = Rich()
    val out = mutableListOf<Triple<Rich, String, Boolean>>()
    val n = min(sans.size, ev.size - 1)
    fun evW(sc: SfScore) = evText(sc, me)   // from the child's side
    fun mref(i: Int, mark: String = "") = rich.ref(i + 1, moveNo(i) + sans[i] + mark)
    fun side(i: Int) = if (i % 2 == 1) 'b' else 'w'
    fun loss(i: Int) = com.wisecatchess.core.Sf.lossOf(ev[i], ev[i + 1], side(i))
    fun sanAt(i: Int, u: String) = mkSan(states[i], u)
    fun altList(i: Int, alts: List<com.wisecatchess.core.MkAlt>) =
        alts.sortedByDescending { it.p }.take(3).joinToString(", ") { a -> rich.bold(sanAt(i, a.uci)) + " (${pcText(w, a.p)})" }
    fun round(x: Double) = floor(x + 0.5).toLong()
    fun mate(sc: SfScore) = sc.mate != null && sc.mate != 0   // the site's sc.mate (truthy)
    // who played whom, how it ended; the levels by the moves
    var intro = w.t("stIntro", names('w'), names('b'), ending, (n + 1) / 2)
    if (levels != null) intro += " " + w.t("stLevels", *listOf('w', 'b').map { c -> levels.side(c).let { d -> if (d.n > 0) "≈ ${d.best} (${d.lo ?: 0}–${d.hi ?: 0})" else "—" } }.toTypedArray())
    out += Triple(rich, intro, false)
    // the endgame: little material left (26 and less, both sides: a pawn 1 … a queen 9)
    val vals = mapOf('p' to 1, 'n' to 3, 'b' to 3, 'r' to 5, 'q' to 9, 'k' to 0)
    val endFrom = states.indexOfFirst { st -> st.board.sumOf { pc -> if (pc == com.wisecatchess.core.EMPTY) 0 else vals[pc.lowercaseChar()] ?: 0 } <= 26 }
    val para = mutableListOf<String>()
    fun flush() { if (para.isNotEmpty()) out += Triple(rich, para.joinToString(" "), false); para.clear() }
    val themes = w.map("mkThemes"); val values = w.map("stValue"); val kinds = w.map("gvGoodKinds")
    for (i in 0 until n) {
        val x = marks.mk[i]; val t = marks.tr[i]; val g = marks.ok[i]
        if (x != null) {
            val turn = x.cls >= 5 && x.col != "i"
            flush()
            val th = themes[x.theme.toString()] ?: ""
            val v = if (x.col == "g") w.t("stExpected", marks.lvAt(i)) else values[x.col] ?: ""
            val up = x.up
            var s = (if (turn) rich.bold(w.t("stTurn")) + " " else "") + mref(i, MistakeFinder.markOf(x.cls)) + " — " +
                (if (x.theme == MistakeFinder.NOT_OURS) v else th.replaceFirstChar { it.lowercase() } + ": " + v)
            if (x.col == "g" && up != null) s += " " + (up.lv?.let { w.t("stUp", it) } ?: w.t("stUpNone"))
            s += "."
            val alts = if (x.col == "g" && up != null) up.alts else x.alts
            if (x.theme != MistakeFinder.IDLE && alts.isNotEmpty())
                s += " " + w.t("stNeed", altList(i, alts), if (x.col == "g" && up != null) (up.lv ?: MistakeFinder.UP_TOP) else marks.lvAt(i))
            s += " " + w.t("stWas", evW(ev[i]), evW(ev[i + 1]))
            val a = ev[i]; val b = ev[i + 1]; val c = side(i)
            if (mate(a) && a.win == c && !(mate(b) && b.win == c)) s += " " + w.t("stMissedMate", a.mate!!)
            else if (mate(b) && b.win != c && !(mate(a) && a.win != c)) s += " " + w.t("stNowMate", b.mate!!)
            if (i + 1 < n) {
                val rc = com.wisecatchess.core.Sf.classOf(loss(i + 1))
                s += when {
                    rc >= 4 -> " " + w.t("stReplyBad", mref(i + 1))
                    rc == 3 -> " " + w.t("stReplyInacc", mref(i + 1))
                    rc <= 1 && x.cls >= 4 -> " " + w.t("stReplyGood", mref(i + 1))
                    else -> ""
                }
            }
            para += s
            if (turn || x.cls >= 4) flush()
        } else if (t != null) {
            fun wp(v: Double) = pawns(if (i % 2 == 1) -v else v)
            para += mref(i, "!?") + " — " + w.t("stTrick", rich.bold(sanAt(i, t.best)), wp(t.objA), wp(t.objB), marks.lvAt(i), wp(t.avgB), wp(t.avgA))
        } else if (g != null) {
            para += mref(i, MistakeFinder.goodMark(g)) + " — " +
                w.t("stGood", (kinds[MistakeFinder.goodKind(g).toString()] ?: "").lowercase(), pcText(w, g.share), marks.lvAt(i))
        }
        if (endFrom > 0 && i + 1 == endFrom && endFrom < n) para += w.t("stEndgame", mref(i))
    }
    flush()
    if (an.x.isEmpty() && an.ok.isEmpty() && an.tr.isEmpty()) out += Triple(rich, w.t("stNothing"), false)
    // the child's side in numbers: the average loss (centipawns, as on Lichess), the exact moves, the marks
    out += Triple(rich, w.t("stSumH"), true)
    val mine = (if (me == 'w') 0 until n step 2 else 1 until n step 2).toList()
    if (mine.isNotEmpty()) {
        val avg = round(min(1000.0, com.wisecatchess.core.Sf.cpOfDrop(mine.sumOf { loss(it) } / mine.size)))
        val exact = round(100.0 * mine.count { com.wisecatchess.core.Sf.classOf(loss(it)) == 0 } / mine.size)
        val xs = an.x.filter { side(it.ply) == me }
        fun cnt(mark: String) = xs.count { MistakeFinder.markOf(it.cls) == mark }
        val ms = if (xs.isNotEmpty()) w.t("stMarks", "?? ${cnt("??")} · ? ${cnt("?")} · ?! ${cnt("?!")}", xs.count { it.col == "r" || it.col == "y" }) else w.t("stNoMarks")
        out += Triple(rich, w.t("stSum", names(me), avg, exact, ms, marks.ok.values.count { side(it.ply) == me }, marks.tr.values.count { side(it.ply) == me }), false)
    }
    return out
}
