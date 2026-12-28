package com.wisecatchess.app

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.Dp
import com.wisecatchess.core.HistoryStats
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.wisecatchess.core.Config
import com.wisecatchess.core.Content
import com.wisecatchess.core.Games
import com.wisecatchess.core.HistoryEntry
import com.wisecatchess.core.Player
import java.net.URLEncoder
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

// the site's history colours (.hrow em.up / .down, .r-good / .r-mid / .r-bad)
private val Up = Color(0xFF1F8A4C)
private val Down = Color(0xFFD23B55)
private val Good = Color(0xFF1F8A4C)
private val Mid = Color(0xFFB7791F)
private val Bad = Color(0xFFD23B55)

private val FIG = mapOf('K' to '♔', 'Q' to '♕', 'R' to '♖', 'B' to '♗', 'N' to '♘')
/** The games with Maia — a history row's "address" (the row opens the games' screen, not a page). */
private const val GAMES = "app:games"
/** A finished game kept: its view («app:view:<id>»; ✕ there comes back here). */
private const val VIEW = "app:view:"

private fun figurine(m: String) = m.replace(Regex("(^|[.…])([KQRBN])")) { it.groupValues[1] + FIG[it.groupValues[2][0]] }
    .replace(Regex("=([QRBN])")) { "=" + FIG[it.groupValues[1][0]] }

/** The colour of a puzzle's result (★★ / ★ / 🌱): the site's .res.c2 / .c1 / .c0. */
private fun resColour(points: Int) = when {
    points >= Config.POINTS_CLEAN -> Good
    points >= Config.POINTS_WITH_MISTAKES -> Mid
    else -> Bad
}

/**
 * The site's history (app/history.js, v110): the totals (solved, the best rating), the charts — the rating, the puzzles
 * by level, by book — each for a week / a month / all time (HistoryStats in core), then the days, each folded: its head
 * (a big button) says the day's stars (⭐ — puzzles and openings together), puzzles by result (★★ / ★ / 🌱), openings by
 * result (✓ right / ✗ missed / 🌱 met / ▶ gone through whole) and the rating; a tap opens what was done. Every row is the
 * same: time, icon, what (+ how it went below), the stars it gave, the rating change (a column of its own: puzzles and
 * a hand-set rating). A puzzle opens on Lichess, an opening card opens its position on the Lichess analysis board; a
 * game with Maia (k 'g') — by its name if it has one (Maia's level after it), a tap opens the games (onGames).
 */
@Composable
fun HistoryScreen(player: Player, content: Content, onBack: () -> Unit, onPlayers: () -> Unit, onGames: () -> Unit = {}, onView: (String) -> Unit = {}) {
    BackHandler(onBack = onBack)
    val w = LocalWords.current
    val uri = LocalUriHandler.current
    val h = player.history
    val zone = ZoneId.systemDefault()
    val locale = Locale.forLanguageTag(w.lang)
    val days = remember(h.size, h.firstOrNull()?.t) { h.groupBy { Instant.ofEpochMilli(it.t).atZone(zone).toLocalDate() }.toList() }
    val time = DateTimeFormatter.ofPattern("HH:mm", locale)
    val dayFmt = DateTimeFormatter.ofPattern("EEE, d MMMM", locale)
    val today = LocalDate.now(zone)
    val openDays = remember { mutableStateMapOf<LocalDate, Boolean>() }   // a day is folded until tapped

    // the days, newest first: the day's head (a big button), and when it is open — its rows in one card
    fun LazyListScope.daysList() {
        for ((day, items) in days) {
            val open = openDays[day] == true
            item(key = "d$day") {
                DayHead(
                    when (day) { today -> w.t("today"); today.minusDays(1) -> w.t("yesterday"); else -> day.format(dayFmt) },
                    items, w, open,
                ) { openDays[day] = !open }
            }
            if (open) item(key = "l$day") {
                Column(Modifier.fillMaxWidth().chunky(Paper, radius = 24.dp).padding(horizontal = 10.dp, vertical = 4.dp)) {
                    // a game begun and finished this day: only its end (how it went, «Просмотр») — the site's v114
                    val ended = items.filter { it.k == "g" && it.v != "start" }.map { it.id }.toSet()
                    items.filter { it.k in KNOWN && !(it.k == "g" && it.v == "start" && it.id in ended) }.forEachIndexed { i, e ->
                        if (i > 0) Box(Modifier.fillMaxWidth().height(2.dp).drawBehind {
                            drawLine(Grey, Offset(0f, size.height / 2), Offset(size.width, size.height / 2), strokeWidth = size.height,
                                pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f, 6f)))
                        })
                        EntryRow(e, content, w, time.format(Instant.ofEpochMilli(e.t).atZone(zone)), gameName = { id -> Games.of(player, id)?.nm },
                            gameDone = { id -> Games.of(player, id)?.finished == true }) { url ->
                            when {
                                url == GAMES -> onGames()
                                url.startsWith(VIEW) -> onView(url.removePrefix(VIEW))
                                else -> uri.openUri(url)
                            }
                        }
                    }
                }
            }
        }
        item { Box(Modifier.height(24.dp)) }
    }

    val lying = screenShape().lying
    BoxWithConstraints(Modifier.fillMaxSize()) {
        if (lying) {
            // lying: the totals and the charts on the left, the days on the right
            Row(Modifier.fillMaxSize().padding(horizontal = pageSide(maxWidth, 1060.dp)), horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                Column(Modifier.weight(1f).fillMaxHeight().verticalScroll(rememberScrollState()).padding(bottom = 16.dp)) { HistoryHead(player, content, w, onBack, onPlayers) }
                LazyColumn(Modifier.weight(1f).fillMaxHeight(), contentPadding = PaddingValues(vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    daysList()
                }
            }
        } else LazyColumn(
            // upright: a page in the middle of a tablet, as the site's .page (560 dp)
            Modifier.fillMaxSize(), contentPadding = PaddingValues(horizontal = pageSide(maxWidth)), verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            item { HistoryHead(player, content, w, onBack, onPlayers) }
            daysList()
        }
    }
}

/** The top of the history (the site's v110): back, the title, the totals (solved, the best rating), "only the last N
 *  are kept" when the history is shorter than «solved», and the charts — the rating, by level, by book — each for a
 *  week / a month / all time (or "nothing yet"). */
@Composable
private fun HistoryHead(player: Player, content: Content, w: Words, onBack: () -> Unit, onPlayers: () -> Unit) {
    val h = player.history
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        PageBar(player, onPlayers, onHome = onBack)
        Text(w.t("histTitle", player.name), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 24.sp)
        Row(Modifier.fillMaxWidth().chunky(Paper, radius = 24.dp).padding(vertical = 10.dp)) {
            for ((big, small) in listOf("✅ ${player.played}" to w.t("histSolved"), "🏆 ${player.bestRating}" to w.t("histBest"))) {
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(big, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp)
                    Text(small, color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                }
            }
        }
        if (h.isEmpty()) { Text(w.t("histEmpty"), color = Ink, fontWeight = FontWeight.Bold, modifier = Modifier.fillMaxWidth().chunky(Paper, radius = 24.dp).padding(16.dp)); return@Column }
        // «solved» counts every puzzle ever; the history keeps only the last Config.HISTORY_MAX entries — say so when it is short
        val kept = h.count { it.k == null }
        if (kept < player.played) Text(w.t("histKept", kept, player.played), color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.sp)
        val now = remember(h.size, h.firstOrNull()?.t) { System.currentTimeMillis() }
        PeriodCard("rating", w) { q -> RatingBody(h, q, now, w) }
        PeriodCard("levels", w) { q -> LevelsBody(h, q, now, w) }
        PeriodCard("books", w) { q -> BooksBody(h, q, now, content, w) }
    }
}

/** Each chart's period, kept while the app runs (the site keeps it while the page is open). */
private val chosenPeriod = mutableStateMapOf<String, HistoryStats.Period>()

/** A chart's card: the switch «Неделя · Месяц · Всё время» on top, the chart for the chosen period under it. */
@Composable
private fun PeriodCard(key: String, w: Words, body: @Composable ColumnScope.(HistoryStats.Period) -> Unit) {
    val q = chosenPeriod[key] ?: HistoryStats.Period.WEEK
    val names = w.map("histPeriods")
    Column(Modifier.fillMaxWidth().chunky(Paper, radius = 24.dp).padding(horizontal = 12.dp, vertical = 10.dp)) {
        Row(
            Modifier.fillMaxWidth().clip(CircleShape).background(Paper2).border(2.dp, Grey, CircleShape).padding(3.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            HistoryStats.Period.values().forEachIndexed { i, p ->
                val sel = p == q
                Box(
                    Modifier.weight(1f).clip(CircleShape).background(if (sel) Sun else Color.Transparent).clickable { chosenPeriod[key] = p }
                        .padding(horizontal = 6.dp, vertical = 6.dp),
                    contentAlignment = Alignment.Center,
                ) { Text(names[i.toString()] ?: p.name, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis) }
            }
        }
        Box(Modifier.height(10.dp))
        body(q)
    }
}

/** A chart's caption (bold) and, on the right, its value. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Caption(text: String, value: String? = null) {
    FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(text, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp)
        if (value != null) Text(value, color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.sp)
    }
}

@Composable
private fun NoneYet(w: Words) = Text(w.t("histNone"), color = Muted, fontWeight = FontWeight.Bold, fontSize = 14.sp, modifier = Modifier.padding(top = 10.dp, bottom = 4.dp))

/** The rating over the period, a point per puzzle evenly spaced, each the average of the last q.avg; under it the days of
 *  the first and the last point; "kept since …" when the stored history begins inside the period. A finger on the
 *  line — that point's value and day. */
@Composable
private fun RatingBody(h: List<HistoryEntry>, q: HistoryStats.Period, now: Long, w: Words) {
    val line = remember(h.size, h.firstOrNull()?.t, q) { HistoryStats.rating(h, q, now) }
    val pts = line.points
    val zone = ZoneId.systemDefault()
    val fmt = DateTimeFormatter.ofPattern("d MMM", Locale.forLanguageTag(w.lang))
    val dayOf = { t: Long -> Instant.ofEpochMilli(t).atZone(zone).toLocalDate() }
    var sel by remember(q, pts.size) { mutableStateOf<Int?>(null) }
    if (pts.isEmpty()) { Caption(w.t("histRatingAvg", q.avg)); NoneYet(w); return }
    val lo = pts.minOf { it.v }; val hi = pts.maxOf { it.v }; val span = maxOf(20, hi - lo)
    Caption(w.t("histRatingAvg", q.avg), sel?.let { "🏅 ${pts[it].v} · ${dayOf(pts[it].t).format(fmt)}" } ?: "🏅 ${pts.last().v} · ↑ $hi · ↓ $lo")
    Canvas(
        Modifier.fillMaxWidth().height(110.dp).padding(top = 6.dp).pointerInput(pts) {
            val pad = 8.dp.toPx()
            fun pick(x: Float) { sel = Math.round((x - pad) / ((size.width - 2 * pad) / maxOf(1, pts.size - 1))).coerceIn(0, pts.size - 1) }
            awaitEachGesture {
                pick(awaitFirstDown(requireUnconsumed = false).position.x)
                while (true) {
                    val ev = awaitPointerEvent()
                    val c = ev.changes.firstOrNull() ?: break
                    if (!c.pressed) break
                    pick(c.position.x)
                }
                sel = null
            }
        },
    ) {
        val pad = 8.dp.toPx()
        fun x(i: Int) = pad + i * (size.width - 2 * pad) / maxOf(1, pts.size - 1)
        fun y(v: Int) = size.height - pad - (v - lo) * (size.height - 2 * pad) / span
        val path = Path().apply { pts.forEachIndexed { i, p -> if (i == 0) moveTo(x(i), y(p.v)) else lineTo(x(i), y(p.v)) } }
        val fill = Path().apply { addPath(path); lineTo(x(pts.size - 1), size.height); lineTo(x(0), size.height); close() }
        drawPath(fill, Meadow.copy(alpha = 0.18f))
        drawPath(path, Meadow, style = Stroke(width = 2.5.dp.toPx(), join = StrokeJoin.Round))
        sel?.let { i -> drawLine(Muted, Offset(x(i), 0f), Offset(x(i), size.height), strokeWidth = 1.5.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(8f, 8f))) }
    }
    val today = LocalDate.now(zone)
    val dayText = { t: Long -> dayOf(t).let { if (it == today) w.t("today") else it.format(fmt) } }
    Row(Modifier.fillMaxWidth().padding(top = 2.dp)) {
        Text(dayText(pts.first().t), color = Muted, fontWeight = FontWeight.Bold, fontSize = 12.sp, modifier = Modifier.weight(1f))
        Text(dayText(pts.last().t), color = Muted, fontWeight = FontWeight.Bold, fontSize = 12.sp)
    }
    if (line.short) Text(w.t("histFrom", dayOf(line.first).format(fmt)), color = Muted, fontWeight = FontWeight.Bold, fontSize = 12.5.sp, modifier = Modifier.padding(top = 4.dp))
}

// the shares of a set of puzzles: ★★ green, ★ yellow, 🌱 red — the whole bar is 100% (the site's --meadow, --sun, --berry)
private val ShareColours get() = listOf(Meadow, Sun, Berry)
private val Marks = listOf("★★", "★", "🌱")

/** A row: its label, the shares of n = [★★, ★, 🌱] across (the percent on a share of 15% and more), the count on the right. */
@Composable
private fun ShareRow(n: IntArray, labelWidth: Dp, modifier: Modifier = Modifier, barHeight: Dp = 20.dp, labelEnd: Boolean = true, label: @Composable () -> Unit) {
    val tot = n.sum()
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Box(Modifier.width(labelWidth), contentAlignment = if (labelEnd) Alignment.CenterEnd else Alignment.CenterStart) { label() }
        Row(Modifier.weight(1f).height(barHeight), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
            for (k in 0..2) if (n[k] > 0) {
                val pc = Math.round(100.0 * n[k] / tot).toInt()
                Box(Modifier.weight(n[k].toFloat()).fillMaxHeight().clip(RoundedCornerShape(4.dp)).background(ShareColours[k]), contentAlignment = Alignment.Center) {
                    if (pc >= 15) Text("$pc%", color = Color(0xFF23264A), fontWeight = FontWeight.ExtraBold, fontSize = 11.sp, maxLines = 1, softWrap = false)
                }
            }
        }
        Text("$tot", color = Muted, fontWeight = FontWeight.ExtraBold, fontSize = 12.5.sp, textAlign = TextAlign.End, modifier = Modifier.width(34.dp))
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Legend(w: Words) {
    FlowRow(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        listOf("resClean", "resMistakes", "resGuided").forEachIndexed { k, key ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(10.dp).clip(RoundedCornerShape(3.dp)).background(ShareColours[k]))
                Text(" ${Marks[k]} ${w.t(key)}", color = Muted, fontWeight = FontWeight.Bold, fontSize = 12.5.sp)
            }
        }
    }
}

/** The period's puzzles by their level (by 100, the easy ones on top): what share went ★★ / ★ / 🌱. */
@Composable
private fun LevelsBody(h: List<HistoryEntry>, q: HistoryStats.Period, now: Long, w: Words) {
    val rows = remember(h.size, h.firstOrNull()?.t, q) { HistoryStats.byLevel(h, q, now) }
    Caption(w.t("histByLevel"))
    if (rows.isEmpty()) { NoneYet(w); return }
    Column(Modifier.padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
        for ((b, n) in rows) ShareRow(n, 40.dp) { Text("$b", color = Muted, fontWeight = FontWeight.ExtraBold, fontSize = 12.5.sp) }
    }
    Legend(w)
}

/** The period's puzzles by book, the books by their shelf colour: a row per colour (all its books together); a tap
 *  opens its books, a row each. */
@Composable
private fun BooksBody(h: List<HistoryEntry>, q: HistoryStats.Period, now: Long, content: Content, w: Words) {
    val counts = remember(h.size, h.firstOrNull()?.t, q) { HistoryStats.byBook(h, q, now) }
    val groups = remember(counts) { HistoryStats.bookGroups(content.index.books, counts) }
    val open = remember { mutableStateMapOf<String, Boolean>() }
    Caption(w.t("histByBook"))
    if (groups.isEmpty()) { NoneYet(w); return }
    val names = w.map("lvShort")
    Column(Modifier.padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        for ((c, books) in groups) {
            val on = open[c.id] == true
            val sum = IntArray(3) { k -> books.sumOf { counts.getValue(it.id)[k] } }
            ShareRow(sum, 118.dp, Modifier.clip(RoundedCornerShape(10.dp)).clickable { open[c.id] = !on }.padding(vertical = 3.dp), labelEnd = false) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Box(Modifier.size(14.dp).clip(RoundedCornerShape(4.dp)).background(Color(c.colour!!)).border(2.dp, Ink, RoundedCornerShape(4.dp)))
                    Text(names[c.id] ?: c.id, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 13.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                    Text(if (on) "▾" else "▸", color = Muted, fontSize = 13.sp)
                }
            }
            if (on) Column(Modifier.padding(start = 18.dp, top = 2.dp, bottom = 4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                for (b in books) ShareRow(counts.getValue(b.id), 100.dp, barHeight = 16.dp, labelEnd = false) {
                    Text(b.spine(w.lang), color = Ink, fontWeight = FontWeight.Bold, fontSize = 12.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
    }
    Legend(w)
}

/** A day's totals: all its stars; puzzles by result (c2 ★★ / c1 ★ / c0 🌱) and their stars; the child's mistakes played
 *  again (the site's «Ошибки», k 'm': m2 at once / m1 with a slip / m0 by the arrows) and their stars; openings (cards:
 *  ok / fail / met; runs) and their stars. A hand-set rating and a game give no stars; a kind this app doesn't know —
 *  not counted. */
private class DayStats(items: List<HistoryEntry>) {
    var stars = 0; var pz = 0; var pzStars = 0; var c2 = 0; var c1 = 0; var c0 = 0
    var mk = 0; var mkStars = 0; var m2 = 0; var m1 = 0; var m0 = 0
    var op = 0; var opStars = 0; var ok = 0; var fail = 0; var met = 0; var run = 0
    init {
        for (e in items) {
            if (e.k !in KNOWN || e.k == "r" || e.k == "g") continue
            stars += e.s
            if (e.k == null) {
                pz++; pzStars += e.s
                if (e.s >= Config.POINTS_CLEAN) c2++ else if (e.s >= Config.POINTS_WITH_MISTAKES) c1++ else c0++
            } else if (e.k == "m") {
                mk++; mkStars += e.s
                when (e.x) { "clean" -> m2++; "mistakes" -> m1++; else -> m0++ }
            } else {
                op++; opStars += e.s
                when { e.k == "o" -> run++; e.x == "fail" -> fail++; e.x == "shown" -> met++; else -> ok++ }
            }
        }
    }
}

/** The history's kinds this app draws: a puzzle (none), an opening run ('o') and card ('d'), a hand-set rating ('r'), a
 *  game ('g'), a mistake played again ('m'); a newer site's kind — not shown (not as a hand-set rating). */
private val KNOWN = setOf(null, "o", "d", "r", "g", "m")

/** The day: its name and ⭐; under it "Задачи 5: ★★ 3 · ★ 1 — ⭐ 7", "Ошибки 2: ★★ 1 · 🌱 1 — ⭐ 2", "Дебюты 2: ✓ 1 ·
 *  🌱 1 — ⭐ 1" (the stars of each kind only when the day has more than one) and the rating from the day's start to its end. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DayHead(name: String, items: List<HistoryEntry>, w: Words, open: Boolean, onToggle: () -> Unit) {
    val s = remember(items) { DayStats(items) }
    val first = items.last(); val last = items.first()
    val r0 = first.ratingAfter - first.d; val r1 = last.ratingAfter
    val both = listOf(s.pz, s.mk, s.op).count { it > 0 } > 1
    // a day folds (the site's details.hday): its head is a big button — a round ▸ on the left that turns when open,
    // the head lit up then
    val turn by animateFloatAsState(if (open) 90f else 0f, label = "day")
    Row(
        Modifier.fillMaxWidth().padding(top = 6.dp).chunky(if (open) SunSoft else Paper, radius = 18.dp, shadow = 4.dp, border = 2.5.dp)
            .clickable(onClick = onToggle).padding(start = 12.dp, end = 14.dp, top = 10.dp, bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier.size(30.dp).graphicsLayer { rotationZ = turn }.clip(CircleShape).background(Sun).border(2.dp, if (Edition.adult) Hairline else Ink, CircleShape)
                .drawBehind {
                    val u = size.width / 30f   // the site's chevron: M7 4 l6 6 -6 6 in 20, drawn 18 wide in the middle
                    val k = 18f / 20f * u; val o = (size.width - 20f * k) / 2
                    drawPath(Path().apply { moveTo(o + 7 * k, o + 4 * k); lineTo(o + 13 * k, o + 10 * k); lineTo(o + 7 * k, o + 16 * k) },
                        Ink, style = Stroke(width = 3 * k, cap = StrokeCap.Round, join = StrokeJoin.Round))
                },
        )
        Column(Modifier.weight(1f).padding(start = 12.dp)) {
        Row(verticalAlignment = Alignment.Bottom) {
            Text(name, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, modifier = Modifier.weight(1f))
            Text("⭐ ${s.stars}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp, maxLines = 1, softWrap = false)
        }
        FlowRow(Modifier.fillMaxWidth().padding(top = 2.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            fun line(label: String, n: Int, parts: List<Triple<Int, String, Color>>, stars: Int) = buildAnnotatedString {
                withStyle(SpanStyle(color = Ink, fontWeight = FontWeight.ExtraBold)) { append("$label $n") }
                append(": ")
                parts.filter { it.first > 0 }.forEachIndexed { i, (k, sym, c) ->
                    if (i > 0) append(" · ")
                    withStyle(SpanStyle(color = c)) { append("$sym\u00A0$k") }
                }
                if (both) append("\u00A0— ⭐\u00A0$stars")
            }
            val small = Modifier.padding(vertical = 1.dp)
            if (s.pz > 0) Text(
                line(w.t("histDayPuzzles"), s.pz, listOf(Triple(s.c2, "★★", Good), Triple(s.c1, "★", Mid), Triple(s.c0, "🌱", Bad)), s.pzStars),
                color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.5.sp, modifier = small,
            )
            if (s.mk > 0) Text(
                line(w.t("mkSection"), s.mk, listOf(Triple(s.m2, "★★", Good), Triple(s.m1, "★", Mid), Triple(s.m0, "🌱", Bad)), s.mkStars),
                color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.5.sp, modifier = small,
            )
            if (s.op > 0) Text(
                line(w.t("histDayOpenings"), s.op, listOf(Triple(s.ok, "✓", Good), Triple(s.fail, "✗", Bad), Triple(s.met, "🌱", Muted), Triple(s.run, "▶", Muted)), s.opStars),
                color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.5.sp, modifier = small,
            )
            // the rating: on the right of the line, as the site's margin-left: auto
            Text(
                "🏅 " + (if (r1 == r0) "$r1" else "$r0 → $r1"),
                color = if (r1 > r0) Up else if (r1 < r0) Down else Muted, fontWeight = FontWeight.ExtraBold, fontSize = 13.5.sp,
                textAlign = TextAlign.End, maxLines = 1, softWrap = false, modifier = small.weight(1f),
            )
        }
        }
    }
}

/** One row, the same for every kind: time, icon, what (and how it went below), the stars, the rating change. */
@Composable
private fun EntryRow(e: HistoryEntry, content: Content, w: Words, time: String, gameName: (String) -> String?, gameDone: (String) -> Boolean,
                     open: (String) -> Unit) {
    val book = content.index.books.firstOrNull { it.id == e.v }
    val opening = content.index.openings.firstOrNull { it.id == e.id }
    val url: String? = when (e.k) {
        null -> "https://lichess.org/training/" + URLEncoder.encode(e.id, "UTF-8")
        "d", "m" -> e.v.takeIf { it.split(' ').size >= 4 }?.let { fen ->
            "https://lichess.org/analysis/standard/" + fen.replace(' ', '_') + "?color=" + (if (fen.split(' ')[1] == "b") "black" else "white")
        }
        "g" -> if (gameDone(e.id)) VIEW + e.id else GAMES   // a finished game — its view; one being played — the games (to go on)
        else -> null
    }
    val openingIcon: @Composable () -> Unit = { OpeningIcon(opening, 20.dp, 16.sp) }
    // an opening no longer in the catalog (regrouped, removed): "Openings", not its id
    val openingName = opening?.name(w.lang) ?: w.t("openings")
    val plain = Muted   // how it went, when it is neither good nor bad
    when (e.k) {
        null -> {
            val m = markOf(e.s)
            HRow(time, url, open,
                icon = { Box(Modifier.size(12.dp).clip(RoundedCornerShape(4.dp)).background(bookColor(book)).border(2.dp, Ink, RoundedCornerShape(4.dp))) },
                title = buildAnnotatedString {
                    append(book?.title(w.lang) ?: e.v)
                    if (e.r > 0) withStyle(SpanStyle(color = Muted, fontWeight = FontWeight.Bold)) { append("\u00A0(${e.r})") }
                },
                sub = w.t(m.key), subColour = resColour(e.s), stars = e.s, delta = e.d)
        }
        "o" -> HRow(time, url, open, icon = openingIcon, title = buildAnnotatedString { append(openingName) },
            sub = w.t("histRun", e.r), subColour = plain, stars = e.s)
        "d" -> {
            val mv = figurine(e.m ?: "")
            HRow(time, url, open, icon = openingIcon, title = buildAnnotatedString { append(openingName) },
                sub = if (mv.isEmpty()) w.t("histDrill", "") else w.t(when (e.x) { "shown" -> "histDrillShown"; "fail" -> "histDrillFail"; else -> "histDrillOk" }, mv),
                subColour = when (e.x) { "ok" -> Good; "fail" -> Bad; else -> plain }, stars = e.s)
        }
        "g" -> {   // a game with Maia: begun (and the colour), or how it ended and why
            val res = when (e.v) { "win" -> Good; "loss" -> Bad; "draw" -> Mid; else -> plain }
            val text = if (e.v == "start") w.t("histGameStart") + " · " + w.t(if (e.m == "b") "gamesAsB" else "gamesAsW")
            else (w.map("gameResult")[e.v] ?: e.v) + (e.x?.let { x -> w.map("gameEnd")[x]?.let { " · $it" } } ?: "")
            val icon = if (e.v == "start") (if (e.m == "b") "♚" else "♔") else when (e.v) { "win" -> "🏆"; "loss" -> "🙀"; else -> "🤝" }
            val nm = gameName(e.id)
            // the end of a finished game: «👁 Просмотр» in place of the stars and the rating change (a game moves neither)
            val view: (@Composable () -> Unit)? = if (e.v != "start" && gameDone(e.id)) { {
                Text("👁 ${w.t("gvView")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 13.sp, maxLines = 1,
                    modifier = Modifier.clip(RoundedCornerShape(12.dp)).background(Paper2).clickable { open(VIEW + e.id) }
                        .padding(horizontal = 10.dp, vertical = 6.dp))
            } } else null
            HRow(time, url, open, icon = { Text(icon, fontSize = 16.sp, color = Ink, textAlign = TextAlign.Center) },
                title = buildAnnotatedString {
                    if (nm == null) append(w.t("histGame", e.r))
                    else { append(nm); withStyle(SpanStyle(color = Muted, fontWeight = FontWeight.Bold)) { append("\u00A0(${w.t("gamesVs", e.r)})") } }
                }, sub = text, subColour = res, stars = null, trailing = view)
        }
        "m" -> {   // a mistake of the child's own played again (the site's «Ошибки»): its theme, the move of the game, how it went now
            val mv = figurine(e.m ?: "")
            HRow(time, url, open, icon = { Text("❓", fontSize = 15.sp, textAlign = TextAlign.Center) },
                title = buildAnnotatedString { append(w.map("mkThemes")[e.r.toString()] ?: w.t("mkSection")) },
                sub = w.t(when (e.x) { "clean" -> "histMkClean"; "mistakes" -> "histMkSlip"; else -> "histMkShown" }, mv),
                subColour = when (e.x) { "clean" -> Good; "shown" -> plain; else -> Bad }, stars = e.s)
        }
        "r" -> HRow(   // the rating set by hand (old histories)
            time, url, open, icon = { Text("✏️", fontSize = 15.sp, textAlign = TextAlign.Center) },
            title = buildAnnotatedString { withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { append(w.t("histRatingSet")) } },
            sub = "🏅 ${e.r} → ${e.ratingAfter}", subColour = plain, stars = null, delta = e.d,
        )
        else -> {}   // a kind of a newer site: not shown (the list skips it too)
    }
}

/** The row's columns (the site's .hrow grid: time · icon 18 · what · ⭐ 3.4em · 🏅 3.9em). stars null — no stars
 *  column (a hand-set rating, a game); delta null — no rating change (openings, games). A wide change with no stars
 *  goes left, into the empty stars column, as on the site. */
@Composable
private fun HRow(
    time: String, url: String?, open: (String) -> Unit, icon: @Composable () -> Unit,
    title: AnnotatedString, sub: String, subColour: Color, stars: Int?, delta: Int? = null, trailing: (@Composable () -> Unit)? = null,
) {
    Row(
        Modifier.fillMaxWidth().let { if (url != null) it.clickable { open(url) } else it }.padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(time, color = Muted, fontSize = 12.5.sp, fontWeight = FontWeight.Bold, maxLines = 1, softWrap = false)
        Box(Modifier.width(20.dp), contentAlignment = Alignment.Center) { icon() }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(title, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, lineHeight = 17.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(sub, color = subColour, fontWeight = FontWeight.Bold, fontSize = 13.sp, lineHeight = 16.sp)
        }
        if (trailing != null) { trailing(); return@Row }
        val d = delta
        val deltaText = d?.let { "${signed(it)}\u00A0🏅" }
        val deltaColour = when { d == null -> Ink; d > 0 -> Up; d < 0 -> Down; else -> Ink }
        val deltaMod = if (d == 0) Modifier.alpha(0.4f) else Modifier
        if (stars == null) {
            // no stars: the change (if any) may take both columns
            Box(Modifier.width(52.dp + 8.dp + 60.dp), contentAlignment = Alignment.CenterEnd) {
                if (deltaText != null) Text(deltaText, color = deltaColour, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, maxLines = 1, softWrap = false, modifier = deltaMod)
            }
        } else {
            Text(
                if (stars > 0) "+$stars\u00A0⭐" else "0\u00A0⭐", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp,
                textAlign = TextAlign.End, maxLines = 1, softWrap = false,
                modifier = Modifier.width(52.dp).let { if (stars == 0) it.alpha(0.4f) else it },
            )
            Box(Modifier.width(60.dp), contentAlignment = Alignment.CenterEnd) {
                if (deltaText != null) Text(deltaText, color = deltaColour, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, maxLines = 1, softWrap = false, modifier = deltaMod)
            }
        }
    }
}
