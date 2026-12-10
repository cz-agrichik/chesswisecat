package com.wisecatchess.app

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.res.painterResource
import androidx.compose.foundation.clickable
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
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
 * marked; selected — the chosen piece, targets — dots where it can go; arrow — the right move (the guide
 * after the last try); dimmed — the think-pause.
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
    /** The last move's piece slides in (false — the moves taken back / set without a slide). */
    slideLast: Boolean = true,
) {
    BoxWithConstraints(Modifier.fillMaxWidth().aspectRatio(1f).clip(RoundedCornerShape(if (GROWN_BOARD) 4.dp else 14.dp))) {
        val cell = maxWidth / 8
        val density = LocalDensity.current
        val cellPx = with(density) { cell.toPx() }
        val coordFont = with(density) { (cell * 0.22f).toSp() }
        fun col(sq: Int) = if (flip) 7 - (sq and 7) else sq and 7
        fun row(sq: Int) = if (flip) 7 - (sq shr 3) else sq shr 3

        // the squares (taps) and their marks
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
                    Box(Modifier.size(cell).background(if (light) LightSq else DarkSq).clickable { onTap(sq) }) {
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

        // the pieces, above the squares; the last move's piece slides from where it came
        val slide = remember(lastMove) { Animatable(if (lastMove != null && slideLast) 1f else 0f) }
        LaunchedEffect(lastMove) { slide.animateTo(0f, tween(260)) }
        for (sq in 0 until 64) {
            val p = position[sq]
            if (p == EMPTY) continue
            val moving = lastMove != null && sq == lastMove.to
            Box(
                Modifier
                    .size(cell)
                    .zIndex(if (moving) 1f else 0f)
                    .offset {
                        var x = col(sq) * cellPx; var y = row(sq) * cellPx
                        if (moving) { x += (col(lastMove!!.from) - col(sq)) * cellPx * slide.value; y += (row(lastMove.from) - row(sq)) * cellPx * slide.value }
                        IntOffset(x.roundToInt(), y.roundToInt())
                    },
                contentAlignment = Alignment.Center,
            ) {
                Image(painterResource(pieceRes(p)), contentDescription = null, modifier = Modifier.fillMaxSize(if (GROWN_BOARD) 0.96f else 0.88f))
            }
        }

        // where the chosen piece can go
        for (sq in targets) {
            Box(
                Modifier.size(cell).offset { IntOffset((col(sq) * cellPx).roundToInt(), (row(sq) * cellPx).roundToInt()) }.zIndex(2f),
                contentAlignment = Alignment.Center,
            ) {
                if (position[sq] != EMPTY) Box(Modifier.fillMaxSize().border(cell / 12, Dot, CircleShape))   // a capture: a ring
                else Box(Modifier.size(cell / 3).clip(CircleShape).background(Dot))
            }
        }

        // the arrow — the site's (ui/board.js showArrow): a green polygon with an ink outline, in 1/100 of a square
        if (arrow != null) Canvas(Modifier.fillMaxSize().zIndex(3f)) {
            val u = cellPx / 100f
            val ax = (col(arrow.from) + 0.5f) * cellPx; val ay = (row(arrow.from) + 0.5f) * cellPx
            val bx = (col(arrow.to) + 0.5f) * cellPx; val by = (row(arrow.to) + 0.5f) * cellPx
            val ang = atan2(by - ay, bx - ax); val cs = cos(ang); val sn = sin(ang)
            val len = kotlin.math.hypot(bx - ax, by - ay) - 14 * u
            val hw = 9 * u; val hl = 38 * u; val hh = 28 * u
            fun p(x: Float, y: Float) = Offset(ax + x * cs - y * sn, ay + x * sn + y * cs)
            val pts = listOf(p(0f, -hw), p(len - hl, -hw), p(len - hl, -hh), p(len, 0f), p(len - hl, hh), p(len - hl, hw), p(0f, hw))
            val path = Path().apply { moveTo(pts[0].x, pts[0].y); pts.drop(1).forEach { lineTo(it.x, it.y) }; close() }
            drawPath(path, arrowColor)
            if (!GROWN_BOARD) drawPath(path, Color(0xFF23264A), style = Stroke(width = 5 * u, join = StrokeJoin.Round))
        }

        if (dimmed) Box(Modifier.fillMaxSize().zIndex(4f).background(Color(0x88808080)))
        if (tint != null) Box(Modifier.fillMaxSize().zIndex(4f).background(tint))
    }
}

/** The site's green blink of the board: a good move, just not the one we learn. */
val GoodTint = Color(0x665CC181)

/** Choosing a move by two taps: one of our pieces, then where it goes (a promotion — the queen). */
class TapMove {
    var selected by mutableStateOf<Int?>(null)

    /** Where the chosen piece can go (none while the board is not ours). */
    fun targets(pos: Position, active: Boolean): Set<Int> {
        val s = selected ?: return emptySet()
        if (!active) return emptySet()
        return Chess.legal(pos).filter { it.from == s }.map { it.to }.toSet()
    }

    /** A tap: a move when it is complete, else null (a piece chosen or the choice dropped). */
    fun tap(pos: Position, side: Char, sq: Int): Move? {
        val from = selected
        val mine = pos[sq] != EMPTY && Chess.colorOf(pos[sq]) == side
        if (from == null || mine) { selected = if (mine) sq else null; return null }
        selected = null
        val moves = Chess.legal(pos).filter { it.from == from && it.to == sq }
        return moves.firstOrNull { it.promo == 'q' } ?: moves.firstOrNull()
    }
}
