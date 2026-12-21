package com.wisecatchess.app

import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.wisecatchess.core.Drill
import com.wisecatchess.core.Game
import com.wisecatchess.core.Levels
import com.wisecatchess.core.Lines
import com.wisecatchess.core.MovesView
import com.wisecatchess.core.Player
import com.wisecatchess.core.Progress
import kotlin.math.ceil

/** Our moves' colours by level (the site's .mv.lv0 … .mv.lv7 and the mastery bar .m3 … .m7). */
data class LvStyle(val bg: Color, val fg: Color)
val LV = mapOf(
    "lv0" to LvStyle(Color(0xFFD5D8E4), Ink),
    "lv1" to LvStyle(Color(0xFFF7A99B), Color(0xFF5B1408)),
    "lv3" to LvStyle(Color(0xFFFFE066), Color(0xFF4A3A00)),
    "lv5" to LvStyle(Color(0xFFC6F0CF), Color(0xFF0F4A22)),
    "lv6" to LvStyle(Color(0xFF6CCB86), Color(0xFF0B3A1A)),
    "lv7" to LvStyle(Color(0xFF1F7A3E), Color.White),
)
private val BarDark = Color(0xFF1F7A3E)
private val BarGreen = Color(0xFF6CCB86)
private val BarLight = Color(0xFFC6F0CF)
private val BarYellow = Color(0xFFF5C518)
private val BarRed = Color(0xFFE2563F)
private val CheckGreen = Color(0xFF23874A)

/**
 * The openings (the site's app/openings.js): a card per opening — "learn in lessons" (the opening cards),
 * "all familiar", how much is learned (the bar), the moves viewer, "go through" (OpeningRunScreen). The card's header
 * is coloured by the side, under the name — the pupils' level the study is for (LevelPill; the site's phone layout).
 * kind — "kids" or "adult" (the build's: Edition.openingsKind).
 */
@Composable
fun OpeningsScreen(lib: Lib, player: Player, kind: String, saved: Int, onChanged: () -> Unit, onRun: (String) -> Unit, onBack: () -> Unit) {
    BackHandler(onBack = onBack)
    val w = LocalWords.current
    val adult = kind == "adult"
    val games = remember(kind) { lib.book.list(kind) }
    var viewing by remember { mutableStateOf<Game?>(null) }
    var tick by remember { mutableStateOf(0) }       // a checkbox changed: draw again
    @Suppress("UNUSED_EXPRESSION") saved
    // upright: a page in the middle of a tablet, as the site's .page (560 dp), one card under another; lying: the
    // cards side by side, as many as fit (at least 320 dp each), at most 1100 dp together
    val lying = screenShape().lying
    BoxWithConstraints(Modifier.fillMaxSize()) {
    LazyVerticalGrid(
        columns = if (lying) GridCells.Adaptive(320.dp) else GridCells.Fixed(1),
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = pageSide(maxWidth, if (lying) 1100.dp else 560.dp)),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        item(span = { GridItemSpan(maxLineSpan) }) {
            Column(Modifier.padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                BackButton(w.app("back"), onBack)
                Text(w.t(if (adult) "adultOpenings" else "openings"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 26.sp)
                Text(w.t(if (adult) "adultOpeningsSub" else "openingsSub"), color = Muted, fontSize = 15.sp, modifier = Modifier.padding(top = 4.dp))
            }
        }
        items(games, key = { it.id }) { g ->
            @Suppress("UNUSED_EXPRESSION") tick
            OpeningCard(
                g, player, lib.drill, w,
                onToggle = { on -> Progress.setDrillOn(player, g.id, on); onChanged(); tick++ },
                onFam = { on -> Progress.setDrillFam(player, g.id, on); onChanged(); tick++ },
                onView = { viewing = g },
                onRun = { onRun(g.id) },
            )
        }
        item(span = { GridItemSpan(maxLineSpan) }) { Box(Modifier.height(24.dp)) }
    }
    }
    viewing?.let { g -> MovesDialog(g, player, lib.drill, w) { viewing = null } }
}

@Composable
private fun OpeningCard(
    g: Game, p: Player, drill: Drill, w: Words,
    onToggle: (Boolean) -> Unit, onFam: (Boolean) -> Unit, onView: () -> Unit, onRun: () -> Unit,
) {
    val on = drill.isOn(p, g.id)
    val moves = remember(g.id) { Lines.movesToLearn(g) }
    val max = remember(g.id) { Lines.maxPoints(g) }
    // the header's colour is the side (white / the black pieces' blue, the site's .opsec.side-w / side-b); the card's
    // yellow — "learn in lessons"; under the name — who the study is for (its rapid's level, rounded as the catalog says)
    val black = g.player == 'b'
    val headBg = if (black) (if (Edition.adult) AdultDark else Color(0xFF363A72)) else Color.White
    val headInk = if (black) Color.White else Color(0xFF23264A)
    val headSub = if (black) Color(0xFFC3C7F0) else Color(0xFF5A5F95)
    val kingBg = if (black) Color(0xFF4A4F8E) else if (Edition.adult) Color(0xFFEBECD0) else Color(0xFFEEF7FD)
    val level = remember(g.id) { g.meta.rating?.let { Levels.forStudy(it, g.meta.round) } }
    Column(Modifier.fillMaxWidth().chunky(if (on) SunSoft else Paper, radius = 24.dp)) {
        Row(
            Modifier.fillMaxWidth().background(headBg).drawBehind {
                val b = (if (Edition.adult) 1.dp else 3.dp).toPx()
                drawRect(if (Edition.adult) Hairline else Ink, topLeft = Offset(0f, size.height - b), size = Size(size.width, b))
            }.padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(g.icon, fontSize = 30.sp, modifier = Modifier.padding(end = 12.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(g.meta.name(w.lang), color = headInk, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
                Text("${w.t(if (g.player == 'w') "forWhite" else "forBlack")} · ${w.t("opMoves", moves)}", color = headSub, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                g.meta.main(w.lang)?.let { Text(it, color = headSub, fontSize = 13.sp, fontWeight = FontWeight.Bold) }
                level?.let { LevelPill(it, Modifier.padding(top = 6.dp)) }
            }
            Box(Modifier.padding(start = 12.dp).size(40.dp).clip(RoundedCornerShape(10.dp)).background(kingBg), contentAlignment = Alignment.Center) {
                Image(painterResource(pieceRes(if (g.player == 'w') 'K' else 'k')), contentDescription = null, modifier = Modifier.size(34.dp))
            }
        }
        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            CheckRow(on, w.t("opLearnInLessons"), onToggle)
            CheckRow(drill.isFam(p, g.id), w.t("opFamiliar"), onFam)
            val m = drill.mastery(p, g)
            MasteryBar(m)
            Text(masteryText(w, m), color = Ink, fontSize = 13.sp, fontWeight = FontWeight.Bold)
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                ChunkyButton(onClick = onView, bg = Paper, small = true, modifier = Modifier.weight(1f)) {
                    Text("📖 ${w.t("opView")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp)
                }
                ChunkyButton(onClick = onRun, small = true, modifier = Modifier.weight(1f)) {
                    Text("▶ ${w.t("opRun")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp)
                }
            }
            val win = Progress.openingWindow(p, g.id)
            val st = p.openings[g.id]
            Text(
                when {
                    win != null && win.got > 0 -> w.t("opWindow", minOf(win.got, max), max, maxOf(1, ceil((win.ends - System.currentTimeMillis()) / 3_600_000.0).toInt()))
                    st != null && st.n > 0 -> w.t("opBest", minOf(st.best, max), max)   // a record over today's maximum (the study got shorter): the maximum
                    else -> w.t("opNotYet")
                },
                color = Muted, fontSize = 13.sp,
            )
        }
    }
}

@Composable
private fun CheckRow(checked: Boolean, label: String, onChange: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).clickable { onChange(!checked) },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Checkbox(checked = checked, onCheckedChange = onChange, colors = CheckboxDefaults.colors(checkedColor = CheckGreen, uncheckedColor = Ink))
        Text(label, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp)
    }
}

/** "Moves learned: l of n · learning: s" — the variant by what there is to say. */
fun masteryText(w: Words, m: Drill.Mastery): String =
    w.tv("opMastery", (if (m.studying > 0) "s" else "") + (if (m.green > 0) "g" else ""), m.learned, m.total, m.studying, m.green)

/** The mastery bar: dark green, green, light green, yellow, red; grey — the rest. */
@Composable
fun MasteryBar(m: Drill.Mastery) {
    val shape = RoundedCornerShape(99.dp)
    Row(Modifier.fillMaxWidth().height(14.dp).clip(shape).background(Grey).border(2.5.dp, Ink, shape)) {
        val parts = listOf(BarDark to m.dark, BarGreen to m.green6, BarLight to m.light, BarYellow to m.yellow, BarRed to m.red)
        val rest = m.total - parts.sumOf { it.second }
        for ((c, n) in parts) if (n > 0) Box(Modifier.weight(n.toFloat()).fillMaxHeight().background(c))
        if (rest > 0 || m.total == 0) Box(Modifier.weight(maxOf(rest, 1).toFloat()).fillMaxHeight())
    }
}

/** The moves viewer: the study as moves, our moves coloured by how well they are known; figurines or letters. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun MovesDialog(g: Game, p: Player, drill: Drill, w: Words, onClose: () -> Unit) {
    var figurine by remember { mutableStateOf(true) }
    val paras = remember(g.id) { MovesView.paragraphs(g) { key -> drill.colour(p, g, key) } }
    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(
            Modifier.widthIn(max = 640.dp).fillMaxWidth().padding(12.dp).heightIn(max = 720.dp).chunky(Paper, radius = 24.dp).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(g.meta.name(w.lang), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                for ((f, label) in listOf(true to "♘ ♗ ♖", false to "N B R")) {
                    val sel = f == figurine
                    Text(
                        label, color = Ink, fontWeight = if (sel) FontWeight.ExtraBold else FontWeight.Normal, fontSize = 15.sp,
                        modifier = Modifier.clip(RoundedCornerShape(10.dp)).background(if (sel) SunSoft else Paper)
                            .border(2.dp, if (sel) Sun else Color(0x2223264A), RoundedCornerShape(10.dp))
                            .clickable { figurine = f }.padding(horizontal = 12.dp, vertical = 6.dp),
                    )
                }
            }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                for ((k, key) in listOf("lv0" to "opLv0", "lv1" to "opLv1", "lv3" to "opLv3", "lv5" to "opLv5", "lv7" to "opLv7")) LvChip(k, w.t(key))
            }
            Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                for (para in paras) Text(movesText(para, figurine), fontSize = 16.sp, lineHeight = 26.sp, color = Ink,
                    modifier = Modifier.padding(start = (14 * para.depth).dp))
            }
            Text(masteryText(w, drill.mastery(p, g)), color = Muted, fontSize = 13.sp)
            ChunkyButton(onClick = onClose, modifier = Modifier.fillMaxWidth()) { Text(w.t("done"), color = Ink, fontWeight = FontWeight.ExtraBold) }
        }
    }
}

/** A coloured move label (the legend, the level after an opening card). */
@Composable
fun LvChip(cls: String, text: String) {
    val st = LV[cls] ?: LV.getValue("lv0")
    Text(text, color = st.fg, fontWeight = FontWeight.Bold, fontSize = 13.sp,
        modifier = Modifier.clip(RoundedCornerShape(6.dp)).background(st.bg).padding(horizontal = 7.dp, vertical = 2.dp))
}

/** One paragraph of the viewer as styled text: numbers, coloured moves, side lines in brackets. */
private fun movesText(para: MovesView.Para, fig: Boolean): AnnotatedString = buildAnnotatedString {
    fun mv(m: MovesView.Mv) {
        if (m.num.isNotEmpty()) withStyle(SpanStyle(color = Muted, fontWeight = FontWeight.Bold)) { append(m.num) }
        val san = MovesView.san(m.node, fig)
        when (m.cls) {
            "opp" -> append(san)
            "pre" -> withStyle(SpanStyle(color = Ink.copy(alpha = 0.6f))) { append(san) }
            "alt" -> withStyle(SpanStyle(color = Muted, fontStyle = FontStyle.Italic, fontWeight = FontWeight.SemiBold)) { append(san) }
            else -> {
                val st = LV[m.cls] ?: LV.getValue("lv0")
                withStyle(SpanStyle(background = st.bg, color = st.fg, fontWeight = FontWeight.Bold)) { append(" $san ") }
            }
        }
    }
    para.t.forEachIndexed { i, t ->
        if (i > 0) append(" ")
        when (t) {
            is MovesView.Tok.M -> mv(t.mv)
            is MovesView.Tok.V -> withStyle(SpanStyle(color = Muted)) {
                append("(")
                t.mvs.forEachIndexed { j, m -> if (j > 0) append(" "); mv(m) }
                append(")")
            }
        }
    }
}
