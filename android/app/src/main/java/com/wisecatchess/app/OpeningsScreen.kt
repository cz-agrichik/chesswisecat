package com.wisecatchess.app

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.layout.width
import java.util.Locale
import java.text.NumberFormat
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import com.wisecatchess.core.OpeningMeta
import androidx.compose.ui.text.style.TextAlign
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
fun OpeningsScreen(lib: Lib, player: Player, kind: String, saved: Int, onChanged: () -> Unit, onRun: (String) -> Unit, onBack: () -> Unit, onPlayers: () -> Unit) {
    BackHandler(onBack = onBack)
    val w = LocalWords.current
    val adult = kind == "adult"
    // the grown-up openings by folder (the catalog's groups: a study each — «Королевский рапид 2000», …); the children's — a list
    val list = remember(kind) { lib.book.folders(kind) }
    var viewing by remember { mutableStateOf<Game?>(null) }
    var queue by remember { mutableStateOf(false) }   // «🎲 Ходы в обучении»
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
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                PageBar(player, onPlayers, onHome = onBack)
                Text(w.t(if (adult) "adultOpenings" else "openings"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 26.sp)
                Text(w.t(if (adult) "adultOpeningsSub" else "openingsSub"), color = Muted, fontSize = 15.sp, modifier = Modifier.padding(top = 4.dp))
                // every move that can be an opening card now, the most likely first (the site's .opqbtn)
                ChunkyButton(onClick = { queue = true }, bg = Paper, small = true, modifier = Modifier.padding(top = 6.dp)) {
                    Text("🎲 ${w.t("opQueue")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp)
                }
            }
        }
        // an opening's card; inside an open folder — a step in, as the site's .opfolder > .oplist
        fun cards(games: List<Game>, inFolder: Boolean) = items(games, key = { it.id }) { g ->
            @Suppress("UNUSED_EXPRESSION") tick
            OpeningCard(
                g, player, lib.drill, w,
                onToggle = { on -> Progress.setDrillOn(player, g.id, on); onChanged(); tick++ },
                onFam = { on -> Progress.setDrillFam(player, g.id, on); onChanged(); tick++ },
                onView = { viewing = g },
                onRun = { onRun(g.id) },
                modifier = if (inFolder) Modifier.padding(start = 14.dp) else Modifier,
            )
        }
        // a folder: a big button (📁, the name, how many openings and moves); open — its openings under it
        for ((gr, games) in list.folders) {
            val open = openFolders[gr.id] == true
            item(key = "f:" + gr.id, span = { GridItemSpan(maxLineSpan) }) {
                FolderHead(gr.name(w.lang), w.t("opCount", games.size) + " · " + w.t("opMoves", games.sumOf { Lines.movesToLearn(it) }), open) {
                    openFolders[gr.id] = !open
                }
            }
            if (open) cards(games, inFolder = true)
        }
        cards(list.loose, inFolder = false)
        item(span = { GridItemSpan(maxLineSpan) }) { Box(Modifier.height(24.dp)) }
    }
    }
    viewing?.let { g -> MovesDialog(g, player, lib.drill, w) { viewing = null } }
    if (queue) QueueDialog(player, lib.drill, w) { queue = false }
}

/** The folders open now — kept while the app runs (back from a run: as they were). */
private val openFolders = mutableStateMapOf<String, Boolean>()

/** A folder of openings (the site's .opfolder): a big button — a round ▸ on the left that turns when open, 📁, the
 *  name and how many; lit up when open. */
@Composable
private fun FolderHead(name: String, sub: String, open: Boolean, onToggle: () -> Unit) {
    val turn by animateFloatAsState(if (open) 90f else 0f, label = "folder")
    Row(
        Modifier.fillMaxWidth().chunky(if (open) SunSoft else Paper, radius = 20.dp, shadow = 4.dp, border = 2.5.dp)
            .clickable(onClick = onToggle).padding(start = 12.dp, end = 16.dp, top = 14.dp, bottom = 14.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(
            Modifier.size(30.dp).graphicsLayer { rotationZ = turn }.clip(CircleShape).background(Sun).border(2.dp, if (Edition.adult) Hairline else Ink, CircleShape)
                .drawBehind {
                    val k = size.width / 30f * 18f / 20f; val o = (size.width - 20f * k) / 2   // the site's chevron M7 4 l6 6 -6 6, 18 wide
                    drawPath(Path().apply { moveTo(o + 7 * k, o + 4 * k); lineTo(o + 13 * k, o + 10 * k); lineTo(o + 7 * k, o + 16 * k) },
                        Ink, style = Stroke(width = 3 * k, cap = StrokeCap.Round, join = StrokeJoin.Round))
                },
        )
        Text("📁", fontSize = 27.sp)
        Column(Modifier.weight(1f)) {
            Text(name, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
            Text(sub, color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
        }
    }
}

@Composable
private fun OpeningCard(
    g: Game, p: Player, drill: Drill, w: Words,
    onToggle: (Boolean) -> Unit, onFam: (Boolean) -> Unit, onView: () -> Unit, onRun: () -> Unit,
    modifier: Modifier = Modifier,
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
    Column(modifier.fillMaxWidth().chunky(if (on) SunSoft else Paper, radius = 24.dp)) {
        Row(
            Modifier.fillMaxWidth().background(headBg).drawBehind {
                val b = (if (Edition.adult) 1.dp else 3.dp).toPx()
                drawRect(if (Edition.adult) Hairline else Ink, topLeft = Offset(0f, size.height - b), size = Size(size.width, b))
            }.padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.padding(end = 12.dp)) { OpeningIcon(g.meta, 48.dp, 30.sp) }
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

/** An opening's picture (the site's OpeningArt — the catalog's `art`, res/drawable/op_*.xml from tools/export-art.js),
 *  or its emoji `icon` when this build has no such picture (a new one on the site: run export-art.js). */
@Composable
fun OpeningIcon(meta: OpeningMeta?, size: Dp, emoji: TextUnit) {
    val res = openingArtRes(meta?.art)
    if (res != null) Image(painterResource(res), contentDescription = null, modifier = Modifier.size(size))
    else Box(Modifier.size(size), contentAlignment = Alignment.Center) { Text(meta?.icon ?: "♞", fontSize = emoji, textAlign = TextAlign.Center) }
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

/** A chance for people: 37%, 4,2%, <0,1% (the site's pctOf). */
private fun pctOf(x: Double, lang: String): String {
    val v = x * 100
    val f = NumberFormat.getNumberInstance(Locale.forLanguageTag(lang)).apply { maximumFractionDigits = 1 }
    return (if (v >= 10) Math.round(v).toString() else if (v >= 0.1) f.format(v) else "<" + f.format(0.1)) + "%"
}
/** A weight: 246, 1.5, 1/3, 1/9 (the site's weightOf). */
private fun weightOf(x: Double): String =
    if (x >= 1) (Math.round(x * 100) / 100.0).let { if (it == Math.floor(it)) it.toLong().toString() else it.toString() }
    else "1/" + Math.round(1 / x)

/**
 * «🎲 Ходы в обучении» (the site's queue): every move that can be an opening card now (Drill.cards — red moves and the
 * leaves), the most likely first: its chance among the opening cards (Drill.chances: a card never comes twice in a row)
 * and its weight; the line to it (the move coloured by its level); the opening, and how many other checked openings
 * have the same move.
 */
@Composable
private fun QueueDialog(p: Player, drill: Drill, w: Words, onClose: () -> Unit) {
    val cards = remember { drill.cards(p, Edition.adult).sortedByDescending { it.weight } }
    val chances = remember(cards) { Drill.chances(cards) }
    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(
            Modifier.widthIn(max = 640.dp).fillMaxWidth().padding(12.dp).heightIn(max = 720.dp).chunky(Paper, radius = 24.dp).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(w.t("opQueue"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp)
            Text(w.t(if (cards.isNotEmpty()) "opQueueSub" else "opQueueEmpty"), color = Muted, fontSize = 13.sp)
            if (cards.isNotEmpty() && p.openingShare <= 0) Text(w.t("opQueueOff"), color = Color(0xFFB3261E), fontWeight = FontWeight.Bold, fontSize = 13.sp)
            LazyColumn(Modifier.weight(1f, fill = false)) {
                itemsIndexed(cards) { i, c ->
                    val more = remember(c) { drill.openingsWith(p, Edition.adult, Drill.moveKey(c.key, c.move.uci!!)).count { it !== c.g } }
                    if (i > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(Grey))
                    Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Column(Modifier.width(64.dp), horizontalAlignment = Alignment.End) {
                            Text(pctOf(chances[i], w.lang), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp, maxLines = 1, softWrap = false)
                            Text(w.t("opQueueWeight", weightOf(c.weight)), color = Muted, fontSize = 12.sp, maxLines = 1, softWrap = false)
                        }
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(lineText(MovesView.line(c.move, MovesView.lvOf(drill.colour(p, c.g, c.key))), true), fontSize = 15.sp, lineHeight = 22.sp, color = Ink)
                            Text(c.g.meta.name(w.lang) + (if (more > 0) " " + w.t("opQueueMore", more) else ""), color = Muted, fontSize = 12.sp)
                        }
                    }
                }
            }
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

/** One move as styled text: its number, the move coloured by its class (pre / opp / alt / our level). */
private fun AnnotatedString.Builder.appendMv(m: MovesView.Mv, fig: Boolean) {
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

/** A line of moves (the queue's) as styled text. */
private fun lineText(mvs: List<MovesView.Mv>, fig: Boolean): AnnotatedString = buildAnnotatedString {
    mvs.forEachIndexed { i, m -> if (i > 0) append(" "); appendMv(m, fig) }
}

/** One paragraph of the viewer as styled text: numbers, coloured moves, side lines in brackets. */
private fun movesText(para: MovesView.Para, fig: Boolean): AnnotatedString = buildAnnotatedString {
    fun mv(m: MovesView.Mv) = appendMv(m, fig)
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
