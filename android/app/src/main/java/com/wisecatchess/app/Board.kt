package com.wisecatchess.app

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.keyframes
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.height
import androidx.compose.ui.graphics.graphicsLayer
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.res.painterResource
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.zIndex
import com.wisecatchess.core.Chess
import com.wisecatchess.core.EMPTY
import com.wisecatchess.core.Move
import com.wisecatchess.core.Position
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin

// the site's board (styles.css: --sq-l, --sq-d, .sq.last, .sq.sel, --dot); the grown-up build — a classic wooden one
private val GROWN_BOARD = Edition.adult
private val LightSq = if (GROWN_BOARD) Color(0xFFF0D9B5) else Color(0xFFFFF3C8)
private val DarkSq = if (GROWN_BOARD) Color(0xFFB58863) else Color(0xFF79C9A0)
private val LastMove = if (GROWN_BOARD) Color(0x699BC700) else Color(0x80FFC83D)
private val Selected = if (GROWN_BOARD) Color(0x8014551E) else Color(0xD9FFC83D)
private val Dot = if (GROWN_BOARD) Color(0x8014551E) else Color(0x4D23264A)
private val CoordOnLight = if (GROWN_BOARD) Color(0xFFB58863) else Color(0xFF3E9468)
private val CoordOnDark = if (GROWN_BOARD) Color(0xFFF0D9B5) else Color(0xFFFFF3C8)
val ArrowGreen = if (GROWN_BOARD) Color(0xCC15781B) else Color(0xF25CC181)   // the site's #5CC181, opacity .95

/** An arrow's kind (the site's ui/board.js ARROW_KINDS): HINT — where to go (the guide), GOOD — a good move (another
 *  good answer), BAD — the move of the game that was a mistake. Its colours — the skin's (styles.css --arrow-…): the
 *  child's — green, green, red, an ink edge; the grown-up's — flat orange, green, red, a thin dark edge (none on a hint). */
enum class ArrowKind(val fill: Color, val edge: Color?, val edgeW: Float) {
    HINT(if (GROWN_BOARD) Color(0xD1FFAA00) else Color(0xF25CC181), if (GROWN_BOARD) null else Color(0xF223264A), 5f),
    GOOD(if (GROWN_BOARD) Color(0xE02EA043) else Color(0xF25CC181), if (GROWN_BOARD) Color(0x59000000) else Color(0xF223264A), if (GROWN_BOARD) 3f else 5f),
    BAD(if (GROWN_BOARD) Color(0xDBD63031) else Color(0xF2DF5353), if (GROWN_BOARD) Color(0x59000000) else Color(0xF223264A), if (GROWN_BOARD) 3f else 5f),
}
data class BoardArrow(val from: Int, val to: Int, val kind: ArrowKind)

/** A move's mark as a round badge in the corner of its square (the site's showGlyph): text («?», «??», «!»), its colour
 *  (the mistake's class: markOfClass; a good move: MarkGood), left — in the left corner (two marks on one square). */
data class BoardMark(val sq: Int, val text: String, val color: Color, val left: Boolean = false)
/** The badges' colours (styles.css --mark-sev0…6): a mistake by how bad it was, 0…6. */
private val MARK_SEV = listOf(0xFF16723A, 0xFF7CC46A, 0xFFB5C934, 0xFFF2C230, 0xFFF08A24, 0xFFD9343B, 0xFF7A1428).map { Color(it) }
fun markOfClass(cls: Int): Color = MARK_SEV[cls.coerceIn(0, 6)]
/** A good move's «!» (--mark-nag-good). */
val MarkGood = Color(0xFF22AC38)

/** The pieces: the site's cartoon ones (res/drawable/pc_*.xml — tools/export-art.js); the grown-up build — the classic
 *  Staunton set by Colin M.L. Burnett (res/drawable/pcc_*.xml; assets/licenses/PIECES.txt). */
fun pieceRes(p: Char): Int = if (GROWN_BOARD) when (p) {
    'P' -> R.drawable.pcc_wp; 'N' -> R.drawable.pcc_wn; 'B' -> R.drawable.pcc_wb; 'R' -> R.drawable.pcc_wr; 'Q' -> R.drawable.pcc_wq; 'K' -> R.drawable.pcc_wk
    'p' -> R.drawable.pcc_bp; 'n' -> R.drawable.pcc_bn; 'b' -> R.drawable.pcc_bb; 'r' -> R.drawable.pcc_br; 'q' -> R.drawable.pcc_bq; else -> R.drawable.pcc_bk
} else when (p) {
    'P' -> R.drawable.pc_wp; 'N' -> R.drawable.pc_wn; 'B' -> R.drawable.pc_wb; 'R' -> R.drawable.pc_wr; 'Q' -> R.drawable.pc_wq; 'K' -> R.drawable.pc_wk
    'p' -> R.drawable.pc_bp; 'n' -> R.drawable.pc_bn; 'b' -> R.drawable.pc_bb; 'r' -> R.drawable.pc_br; 'q' -> R.drawable.pc_bq; else -> R.drawable.pc_bk
}

/**
 * The board. flip — Black at the bottom. Taps: onTap(square). The last move slides (its piece) and is
 * marked, with the site's move sound; selected — the chosen piece, targets — dots where it can go; arrow — the right
 * move (the guide after the last try); dimmed — the think-pause.
 * mover — whose pieces can be taken by the finger (null — none, the board isn't the child's now): as on the site
 * (ui/board.js), a piece is chosen as soon as it is touched and either dragged to a square or left for a second tap;
 * a drop on one of its targets is a tap there. A touch elsewhere is a tap only when the finger lets go without moving
 * (so the page still scrolls from the board). promo — the choice of a promoted piece (TapMove.promo): the site's card
 * over the board, onPromo(the move) or onPromo(null) — a tap beside it, nothing chosen.
 * rejected — the site's answer to a move not taken (the piece shakes, the square flashes red); pause — its hourglass.
 */
@Composable
fun Board(
    position: Position,
    flip: Boolean,
    selected: Int?,
    targets: Set<Int>,
    lastMove: Move?,
    arrow: Move?,
    arrowColor: Color,
    dimmed: Boolean,
    onTap: (Int) -> Unit,
    /** A short colour over the board (the green blink "a good move too"). */
    tint: Color? = null,
    /** The last move's piece slides in (false — the moves taken back / set without a slide; no sound then either). */
    slideLast: Boolean = true,
    mover: Char? = null,
    promo: List<Move>? = null,
    onPromo: (Move?) -> Unit = {},
    /** A move not accepted (TapMove.reject): its piece shakes, the square it went to flashes red (the site's reject). */
    rejected: Rejected? = null,
    /** The think-pause: the hourglass with its countdown above the board's top edge (the site's showPause). */
    pause: Pause? = null,
    /** The sounds of the moves (false — a silent board: the walkthrough's film). */
    sounds: Boolean = true,
    /** More arrows, each of its kind (the mistakes: the game's move red, the good answers green), drawn under `arrow`. */
    arrows: List<BoardArrow> = emptyList(),
    /** The moves' marks: round badges in the corners of their squares, over the arrows. */
    marks: List<BoardMark> = emptyList(),
) {
    val curPosition by rememberUpdatedState(position)
    val curMover by rememberUpdatedState(mover)
    val curTargets by rememberUpdatedState(targets)
    val curTap by rememberUpdatedState(onTap)
    val curPromo by rememberUpdatedState(promo)
    var drag by remember { mutableStateOf<Pair<Int, Offset>?>(null) }      // the piece under the finger: its square, where
    var dropped by remember { mutableStateOf<Pair<Int, Int>?>(null) }      // the last drop: its move doesn't slide back in
    // a move not taken: the shake (0 → 1 over 400 ms) and the red flash on its square
    val shake = remember { Animatable(1f) }
    val flash = remember { Animatable(0f) }
    LaunchedEffect(rejected) {
        if (rejected == null) return@LaunchedEffect
        launch { shake.snapTo(0f); shake.animateTo(1f, tween(400, easing = LinearEasing)) }
        flash.snapTo(1f); delay(280); flash.animateTo(0f, tween(420))
    }
    Box(Modifier.fillMaxWidth()) {
        BoxWithConstraints(
            Modifier.fillMaxWidth().aspectRatio(1f).clip(RoundedCornerShape(if (GROWN_BOARD) 4.dp else 14.dp))
                .pointerInput(flip) {
                    fun squareAt(o: Offset): Int {
                        val c = kotlin.math.floor(o.x / (size.width / 8f)).toInt(); val r = kotlin.math.floor(o.y / (size.height / 8f)).toInt()
                        if (r !in 0..7 || c !in 0..7) return -1
                        return if (flip) (7 - r) * 8 + (7 - c) else r * 8 + c
                    }
                    awaitEachGesture {
                        val down = awaitFirstDown()
                        val from = squareAt(down.position)
                        if (from < 0 || curPromo != null) return@awaitEachGesture
                        dropped = null
                        val p = curPosition[from]
                        val side = curMover
                        if (side != null && p != EMPTY && Chess.colorOf(p) == side) {
                            // our piece: chosen at once; then dragged — or left for a second tap
                            down.consume()
                            curTap(from)
                            var moved = false
                            while (true) {
                                val ev = awaitPointerEvent()
                                val ch = ev.changes.firstOrNull { it.id == down.id } ?: break
                                if (!ch.pressed) {
                                    if (moved) {
                                        val to = squareAt(ch.position)
                                        if (to >= 0 && to != from && to in curTargets) { dropped = from to to; curTap(to) }
                                    }
                                    ch.consume(); break
                                }
                                if (!moved && (ch.position - down.position).getDistance() > viewConfiguration.touchSlop) moved = true
                                if (moved) drag = from to ch.position
                                ch.consume()
                            }
                            drag = null
                        } else {
                            // anywhere else: a tap, if the finger lets go where it touched (a scroll takes the gesture away)
                            val up = waitForUpOrCancellation()
                            if (up != null && squareAt(up.position) == from) { up.consume(); curTap(from) }
                        }
                    }
                },
        ) {
            val cell = maxWidth / 8
            val density = LocalDensity.current
            val cellPx = with(density) { cell.toPx() }
            val coordFont = with(density) { (cell * 0.22f).toSp() }
            fun col(sq: Int) = if (flip) 7 - (sq and 7) else sq and 7
            fun row(sq: Int) = if (flip) 7 - (sq shr 3) else sq shr 3

            // the squares and their marks
            Column {
                for (r in 0 until 8) Row {
                    for (c in 0 until 8) {
                        val sq = if (flip) (7 - r) * 8 + (7 - c) else r * 8 + c
                        val mark = when {
                            sq == selected -> Selected
                            lastMove != null && (sq == lastMove.from || sq == lastMove.to) -> LastMove
                            else -> null
                        }
                        val light = (r + c) % 2 == 0
                        Box(Modifier.size(cell).background(if (light) LightSq else DarkSq)) {
                            if (mark != null) Box(Modifier.fillMaxSize().background(mark))
                            // the coordinates, as on the site: files along the bottom, ranks down the left side
                            val coordColor = if (light) CoordOnLight else CoordOnDark
                            if (r == 7) Text(Chess.sqName(sq).substring(0, 1), color = coordColor, fontSize = coordFont, fontWeight = FontWeight.ExtraBold,
                                modifier = Modifier.align(Alignment.BottomEnd).padding(end = cell * 0.06f, bottom = cell * 0.02f))
                            if (c == 0) Text(Chess.sqName(sq).substring(1), color = coordColor, fontSize = coordFont, fontWeight = FontWeight.ExtraBold,
                                modifier = Modifier.align(Alignment.TopStart).padding(start = cell * 0.06f, top = cell * 0.02f))
                        }
                    }
                }
            }

            // the square of a move not taken flashes red (the site's .sq.bad)
            if (rejected != null && flash.value > 0f) Box(
                Modifier.size(cell).offset { IntOffset((col(rejected.move.to) * cellPx).roundToInt(), (row(rejected.move.to) * cellPx).roundToInt()) }
                    .background(Color(0xFFFF5C7A).copy(alpha = 0.75f * flash.value)),
            )

            // the pieces, above the squares; the last move's piece slides from where it came (not after a drop: it is there),
            // with the site's sound of a move, a capture or a check
            val slide = remember(lastMove) {
                val d = dropped
                val wasDropped = lastMove != null && d != null && d.first == lastMove.from && d.second == lastMove.to
                Animatable(if (lastMove != null && slideLast && !wasDropped) 1f else 0f)
            }
            LaunchedEffect(lastMove) {
                if (lastMove != null && slideLast && sounds) Fx.moveSound(position, lastMove)
                slide.animateTo(0f, tween(260))
            }
            val held = drag
            for (sq in 0 until 64) {
                val p = position[sq]
                if (p == EMPTY || (held != null && held.first == sq)) continue
                val moving = lastMove != null && sq == lastMove.to
                Box(
                    Modifier
                        .size(cell)
                        .zIndex(if (moving) 1f else 0f)
                        .offset {
                            var x = col(sq) * cellPx; var y = row(sq) * cellPx
                            if (rejected != null && sq == rejected.move.from) x += shakeAt(shake.value) * cellPx
                            if (moving) { x += (col(lastMove!!.from) - col(sq)) * cellPx * slide.value; y += (row(lastMove.from) - row(sq)) * cellPx * slide.value }
                            IntOffset(x.roundToInt(), y.roundToInt())
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Image(painterResource(pieceRes(p)), contentDescription = null, modifier = Modifier.fillMaxSize(if (GROWN_BOARD) 0.96f else 0.88f))
                }
            }

            // where the chosen piece can go; the one under a dragged piece — a white ring (the site's .sq.hover)
            val hoverSq = held?.let { (_, at) ->
                val c = (at.x / cellPx).toInt(); val r = (at.y / cellPx).toInt()
                if (at.x < 0 || at.y < 0 || r > 7 || c > 7) -1 else if (flip) (7 - r) * 8 + (7 - c) else r * 8 + c
            } ?: -1
            for (sq in targets) {
                Box(
                    Modifier.size(cell).offset { IntOffset((col(sq) * cellPx).roundToInt(), (row(sq) * cellPx).roundToInt()) }.zIndex(2f),
                    contentAlignment = Alignment.Center,
                ) {
                    if (sq == hoverSq) Box(Modifier.fillMaxSize().border(cell * 0.07f, Color(0xF2FFFFFF)))
                    else if (position[sq] != EMPTY) Box(Modifier.fillMaxSize().border(cell / 12, Dot, CircleShape))   // a capture: a ring
                    else Box(Modifier.size(cell / 3).clip(CircleShape).background(Dot))
                }
            }

            // the arrows — the site's (ui/board.js showArrow): a polygon with an outline, in 1/100 of a square; then the
            // marks (showGlyph): a circle r 24 with a white ring 4 in the corner (18, 18) of the square, the sign white
            if (arrow != null || arrows.isNotEmpty() || marks.isNotEmpty()) Canvas(Modifier.fillMaxSize().zIndex(3f)) {
                val u = cellPx / 100f
                fun shaft(from: Int, to: Int): Path {
                    val ax = (col(from) + 0.5f) * cellPx; val ay = (row(from) + 0.5f) * cellPx
                    val bx = (col(to) + 0.5f) * cellPx; val by = (row(to) + 0.5f) * cellPx
                    val ang = atan2(by - ay, bx - ax); val cs = cos(ang); val sn = sin(ang)
                    val len = kotlin.math.hypot(bx - ax, by - ay) - 14 * u
                    val hw = 9 * u; val hl = 38 * u; val hh = 28 * u
                    fun p(x: Float, y: Float) = Offset(ax + x * cs - y * sn, ay + x * sn + y * cs)
                    val pts = listOf(p(0f, -hw), p(len - hl, -hw), p(len - hl, -hh), p(len, 0f), p(len - hl, hh), p(len - hl, hw), p(0f, hw))
                    return Path().apply { moveTo(pts[0].x, pts[0].y); pts.drop(1).forEach { lineTo(it.x, it.y) }; close() }
                }
                for (a in arrows) {
                    val path = shaft(a.from, a.to)
                    drawPath(path, a.kind.fill)
                    a.kind.edge?.let { drawPath(path, it, style = Stroke(width = a.kind.edgeW * u, join = StrokeJoin.Round)) }
                }
                if (arrow != null) {
                    val path = shaft(arrow.from, arrow.to)
                    drawPath(path, arrowColor)
                    if (!GROWN_BOARD) drawPath(path, Color(0xFF23264A), style = Stroke(width = 5 * u, join = StrokeJoin.Round))
                }
                for (m in marks) {
                    val c = Offset((col(m.sq) * 100 + if (m.left) 18 else 82) * u, (row(m.sq) * 100 + 18) * u)
                    drawCircle(m.color, 24 * u, c)
                    drawCircle(Color.White, 24 * u, c, style = Stroke(width = 4 * u))
                    val fs = (if (m.text.length > 1) 30 else 38) * u
                    drawIntoCanvas { cv ->
                        val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply {
                            color = android.graphics.Color.WHITE; textSize = fs; textAlign = android.graphics.Paint.Align.CENTER
                            typeface = android.graphics.Typeface.create(android.graphics.Typeface.DEFAULT, android.graphics.Typeface.BOLD)
                        }
                        cv.nativeCanvas.drawText(m.text, c.x, c.y + fs * 0.36f, paint)
                    }
                }
            }

            if (dimmed) Box(Modifier.fillMaxSize().zIndex(4f).background(Color(0x88808080)))
            if (tint != null) Box(Modifier.fillMaxSize().zIndex(4f).background(tint))

            // the dragged piece follows the finger, bigger and a little above it (the site's .pc.drag)
            if (held != null && position[held.first] != EMPTY) {
                val (sq, at) = held
                Box(
                    Modifier.size(cell).zIndex(5f)
                        .offset { IntOffset((at.x - cellPx / 2).roundToInt(), (at.y - cellPx / 2 - cellPx * 0.14f * 1.3f).roundToInt()) }
                        .scale(1.3f),
                    contentAlignment = Alignment.Center,
                ) {
                    Image(painterResource(pieceRes(position[sq])), contentDescription = null, modifier = Modifier.fillMaxSize(if (GROWN_BOARD) 0.96f else 0.88f))
                }
            }

            // a pawn on the last rank: what does it become (the site's .promo card)
            if (promo != null && promo.isNotEmpty()) PromoChooser(promo, onPromo)
        }
        // the hourglass sits on the board's top edge, half above it (outside the board's rounded clip)
        if (pause != null) PauseBadge(pause, Modifier.align(Alignment.TopCenter).offset(y = (-18).dp).zIndex(10f))
    }
}

/** A move not accepted — a new one each time (the board shakes the piece again even for the same move). */
class Rejected(val move: Move)

/** A think-pause of `ms` — a new one each time. */
class Pause(val ms: Long)

/** The site's shake (@keyframes shake): −10 %, +10 %, −7 %, +5 % of a square at 20 / 40 / 60 / 80 % of the time. */
private fun shakeAt(t: Float): Float {
    val xs = floatArrayOf(0f, 0.2f, 0.4f, 0.6f, 0.8f, 1f)
    val ys = floatArrayOf(0f, -0.10f, 0.10f, -0.07f, 0.05f, 0f)
    if (t <= 0f || t >= 1f) return 0f
    var i = 0
    while (i < xs.size - 2 && t > xs[i + 1]) i++
    val k = (t - xs[i]) / (xs[i + 1] - xs[i])
    return ys[i] + (ys[i + 1] - ys[i]) * k
}

/** The site's .pause-badge: a paper pill with the hourglass turning over every 1.2 s, the seconds left, and a sun bar
 *  along its bottom running out over the pause. */
@Composable
private fun PauseBadge(p: Pause, modifier: Modifier) {
    val w = LocalWords.current
    val bar = remember(p) { Animatable(1f) }
    var left by remember(p) { mutableStateOf(((p.ms + 999) / 1000).toInt()) }
    LaunchedEffect(p) {
        launch { bar.animateTo(0f, tween(p.ms.toInt(), easing = LinearEasing)) }
        val end = System.currentTimeMillis() + p.ms
        while (true) {
            left = maxOf(0, ((end - System.currentTimeMillis() + 999) / 1000).toInt())
            if (left == 0) break
            delay(200)
        }
    }
    val turn = rememberInfiniteTransition(label = "hourglass")
    val rot by turn.animateFloat(
        initialValue = 0f, targetValue = 180f,
        animationSpec = infiniteRepeatable(keyframes { durationMillis = 1200; 0f at 720; 180f at 960 }, RepeatMode.Restart),
        label = "hourglassTurn",
    )
    Box(modifier.chunky(Paper, radius = 30.dp, shadow = 3.dp).semantics { contentDescription = w.t("think") }) {
        Row(Modifier.padding(start = 10.dp, end = 14.dp, top = 4.dp, bottom = 7.dp), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("⏳", fontSize = 19.sp, modifier = Modifier.graphicsLayer { rotationZ = rot })
            Text("$left", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
        }
        Box(Modifier.align(Alignment.BottomStart).fillMaxWidth(bar.value).height(4.dp).background(Sun))
    }
}

/** The site's question on a promotion (ui/board.js _askPromotion): a card over the darkened board — "What should the pawn
 *  become?" and the queen, rook, bishop, knight of the moving side; a tap beside the card — nothing chosen. */
@Composable
private fun PromoChooser(moves: List<Move>, onPick: (Move?) -> Unit) {
    val w = LocalWords.current
    val names = w.map("pieceName")
    val white = moves[0].piece.isUpperCase()
    Box(
        Modifier.fillMaxSize().zIndex(7f).background(Color(0x730A0C24))
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { onPick(null) },
        contentAlignment = Alignment.Center,
    ) {
        Column(
            Modifier.padding(12.dp).chunky(Paper, radius = 22.dp)
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {}
                .padding(14.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(w.t("promoAsk"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp, textAlign = TextAlign.Center)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (t in "qrbn") {
                    val m = moves.firstOrNull { it.promo == t } ?: continue
                    val pc = if (white) t.uppercaseChar() else t
                    Box(
                        Modifier.size(64.dp).chunky(LightSq, radius = 16.dp, shadow = 3.dp)
                            .clickable { onPick(m) }
                            .semantics { contentDescription = names[t.toString()] ?: t.toString() }
                            .padding(4.dp),
                        contentAlignment = Alignment.Center,
                    ) { Image(painterResource(pieceRes(pc)), contentDescription = null, modifier = Modifier.fillMaxSize()) }
                }
            }
        }
    }
}

/** The site's green blink of the board: a good move, just not the one we learn. */
val GoodTint = Color(0x665CC181)

/** Choosing a move by two taps (or a drag — Board): one of our pieces, then where it goes. A pawn on the last rank: the
 *  move waits in [promo] for the piece to be chosen (Board shows the choice; the game takes it with its onPromo). */
class TapMove {
    var selected by mutableStateOf<Int?>(null)
    /** The promotions to choose from (one move per piece), or null. */
    var promo by mutableStateOf<List<Move>?>(null)

    /** Where the chosen piece can go (none while the board is not ours). */
    fun targets(pos: Position, active: Boolean): Set<Int> {
        val s = selected ?: return emptySet()
        if (!active) return emptySet()
        return Chess.legal(pos).filter { it.from == s }.map { it.to }.toSet()
    }

    /** A tap: a move when it is complete, else null (a piece chosen, the choice dropped, or a promotion to choose). */
    fun tap(pos: Position, side: Char, sq: Int): Move? {
        val from = selected
        val mine = pos[sq] != EMPTY && Chess.colorOf(pos[sq]) == side
        if (from == null || mine) { selected = if (mine) sq else null; return null }
        selected = null
        val moves = Chess.legal(pos).filter { it.from == from && it.to == sq }
        if (moves.size > 1 && moves.all { it.promo != null }) { promo = moves; return null }
        return moves.firstOrNull()
    }

    /** The promotion chosen (or not): the move to play, or null. Clears the question. */
    fun picked(m: Move?): Move? { promo = null; return m }

    /** The last move not accepted (Board shakes it). */
    var rejected by mutableStateOf<Rejected?>(null)
    fun reject(m: Move) { rejected = Rejected(m) }
}
