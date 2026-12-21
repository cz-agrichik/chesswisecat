package com.wisecatchess.app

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
private fun figurine(m: String) = m.replace(Regex("(^|[.…])([KQRBN])")) { it.groupValues[1] + FIG[it.groupValues[2][0]] }
    .replace(Regex("=([QRBN])")) { "=" + FIG[it.groupValues[1][0]] }

/** The colour of a puzzle's result (★★ / ★ / 🌱): the site's .res.c2 / .c1 / .c0. */
private fun resColour(points: Int) = when {
    points >= Config.POINTS_CLEAN -> Good
    points >= Config.POINTS_WITH_MISTAKES -> Mid
    else -> Bad
}

/**
 * The site's history (app/history.js): totals, the level card, the rating line, then day by day. A day: its stars
 * (⭐ — every point of the day, puzzles and openings together), then puzzles by result (★★ / ★ / 🌱), openings by
 * result (✓ right / ✗ missed / 🌱 met / ▶ gone through whole) and the rating. Every row is the same: time, icon,
 * what (+ how it went below), the stars it gave, the rating change (a column of its own: puzzles and a hand-set
 * rating; openings and games do not move the rating). A puzzle opens on Lichess, an opening card opens its position
 * on the Lichess analysis board; a game with Maia (k 'g', made on the site) is only shown — the app has no games yet.
 */
@Composable
fun HistoryScreen(player: Player, content: Content, onBack: () -> Unit) {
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

    // the days, newest first: the day's head, then its rows in one card
    fun LazyListScope.daysList() {
        for ((day, items) in days) {
            item(key = "d$day") {
                DayHead(
                    when (day) { today -> w.t("today"); today.minusDays(1) -> w.t("yesterday"); else -> day.format(dayFmt) },
                    items, w,
                )
            }
            item(key = "l$day") {
                Column(Modifier.fillMaxWidth().chunky(Paper, radius = 24.dp).padding(horizontal = 10.dp, vertical = 4.dp)) {
                    items.forEachIndexed { i, e ->
                        if (i > 0) Box(Modifier.fillMaxWidth().height(2.dp).drawBehind {
                            drawLine(Grey, Offset(0f, size.height / 2), Offset(size.width, size.height / 2), strokeWidth = size.height,
                                pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f, 6f)))
                        })
                        EntryRow(e, content, w, time.format(Instant.ofEpochMilli(e.t).atZone(zone))) { url -> uri.openUri(url) }
                    }
                }
            }
        }
        item { Box(Modifier.height(24.dp)) }
    }

    val lying = screenShape().lying
    BoxWithConstraints(Modifier.fillMaxSize()) {
        if (lying) {
            // lying: the totals, the level and the rating line on the left, the days on the right
            Row(Modifier.fillMaxSize().padding(horizontal = pageSide(maxWidth, 1060.dp)), horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                Column(Modifier.weight(1f).fillMaxHeight().verticalScroll(rememberScrollState()).padding(bottom = 16.dp)) { HistoryHead(player, w, onBack) }
                LazyColumn(Modifier.weight(1f).fillMaxHeight(), contentPadding = PaddingValues(vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    daysList()
                }
            }
        } else LazyColumn(
            // upright: a page in the middle of a tablet, as the site's .page (560 dp)
            Modifier.fillMaxSize(), contentPadding = PaddingValues(horizontal = pageSide(maxWidth)), verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            item { HistoryHead(player, w, onBack) }
            daysList()
        }
    }
}

/** The top of the history: back, the title, the totals, the level, the rating line (or "nothing yet"). */
@Composable
private fun HistoryHead(player: Player, w: Words, onBack: () -> Unit) {
    val h = player.history
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Box(Modifier.padding(top = 8.dp)) { BackButton(w.app("back"), onBack) }
        Text(w.t("histTitle", player.name), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 24.sp)
        val pct = if (player.played > 0) Math.round(player.clean * 100.0 / player.played).toInt() else 0
        Row(Modifier.fillMaxWidth().chunky(Paper, radius = 24.dp).padding(vertical = 10.dp)) {
            for ((big, small) in listOf("✅ ${player.played}" to w.t("histSolved"), "★★ $pct%" to w.t("histCleanPct"), "🏆 ${player.bestRating}" to w.t("histBest"))) {
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(big, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp)
                    Text(small, color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                }
            }
        }
        LevelCard(player.rating)   // the level by the puzzle rating and the Lichess rapid it means
        if (h.isEmpty()) Text(w.t("histEmpty"), color = Ink, fontWeight = FontWeight.Bold, modifier = Modifier.fillMaxWidth().chunky(Paper, radius = 24.dp).padding(16.dp))
        else {
            RatingChart(h)
            val n = h.count { it.k == null }
            if (n > 0) Text(w.t("histLast", n), color = Ink.copy(alpha = 0.7f), fontSize = 13.sp)
        }
    }
}

/** A day's totals: all its stars; puzzles by result (c2 ★★ / c1 ★ / c0 🌱) and their stars; openings (cards: ok /
 *  fail / met; runs) and their stars. A hand-set rating and a game give no stars. */
private class DayStats(items: List<HistoryEntry>) {
    var stars = 0; var pz = 0; var pzStars = 0; var c2 = 0; var c1 = 0; var c0 = 0
    var op = 0; var opStars = 0; var ok = 0; var fail = 0; var met = 0; var run = 0
    init {
        for (e in items) {
            if (e.k == "r" || e.k == "g") continue
            stars += e.s
            if (e.k == null) {
                pz++; pzStars += e.s
                if (e.s >= Config.POINTS_CLEAN) c2++ else if (e.s >= Config.POINTS_WITH_MISTAKES) c1++ else c0++
            } else {
                op++; opStars += e.s
                when { e.k == "o" -> run++; e.x == "fail" -> fail++; e.x == "shown" -> met++; else -> ok++ }
            }
        }
    }
}

/** The day: its name and ⭐; under it "Задачи 5: ★★ 3 · ★ 1 — ⭐ 7", "Дебюты 2: ✓ 1 · 🌱 1 — ⭐ 1" (the stars of each
 *  kind only when the day has both) and the rating from the day's start to its end. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DayHead(name: String, items: List<HistoryEntry>, w: Words) {
    val s = remember(items) { DayStats(items) }
    val first = items.last(); val last = items.first()
    val r0 = first.ratingAfter - first.d; val r1 = last.ratingAfter
    val both = s.pz > 0 && s.op > 0
    Column(Modifier.fillMaxWidth().padding(start = 2.dp, end = 2.dp, top = 10.dp)) {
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

/** One row, the same for every kind: time, icon, what (and how it went below), the stars, the rating change. */
@Composable
private fun EntryRow(e: HistoryEntry, content: Content, w: Words, time: String, open: (String) -> Unit) {
    val book = content.index.books.firstOrNull { it.id == e.v }
    val opening = content.index.openings.firstOrNull { it.id == e.id }
    val url: String? = when (e.k) {
        null -> "https://lichess.org/training/" + URLEncoder.encode(e.id, "UTF-8")
        "d" -> e.v.takeIf { it.split(' ').size >= 4 }?.let { fen ->
            "https://lichess.org/analysis/standard/" + fen.replace(' ', '_') + "?color=" + (if (fen.split(' ')[1] == "b") "black" else "white")
        }
        else -> null
    }
    val openingIcon: @Composable () -> Unit = { Text(opening?.icon ?: "♞", fontSize = 16.sp, textAlign = TextAlign.Center) }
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
            HRow(time, url, open, icon = { Text(icon, fontSize = 16.sp, color = Ink, textAlign = TextAlign.Center) },
                title = buildAnnotatedString { append(w.t("histGame", e.r)) }, sub = text, subColour = res, stars = null)
        }
        else -> HRow(   // 'r': the rating set by hand (old histories)
            time, url, open, icon = { Text("✏️", fontSize = 15.sp, textAlign = TextAlign.Center) },
            title = buildAnnotatedString { withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { append(w.t("histRatingSet")) } },
            sub = "🏅 ${e.r} → ${e.ratingAfter}", subColour = plain, stars = null, delta = e.d,
        )
    }
}

/** The row's columns (the site's .hrow grid: time · icon 18 · what · ⭐ 3.4em · 🏅 3.9em). stars null — no stars
 *  column (a hand-set rating, a game); delta null — no rating change (openings, games). A wide change with no stars
 *  goes left, into the empty stars column, as on the site. */
@Composable
private fun HRow(
    time: String, url: String?, open: (String) -> Unit, icon: @Composable () -> Unit,
    title: AnnotatedString, sub: String, subColour: Color, stars: Int?, delta: Int? = null,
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

/** The rating line over the stored history (oldest → newest), as on the site. */
@Composable
private fun RatingChart(h: List<HistoryEntry>) {
    val pts = remember(h.size, h.firstOrNull()?.t) { listOf(h.last().ratingAfter - h.last().d) + h.reversed().map { it.ratingAfter } }
    val lo = pts.min(); val hi = pts.max(); val span = maxOf(20, hi - lo)
    Column(Modifier.fillMaxWidth().chunky(Paper, radius = 24.dp).padding(12.dp)) {
        Row(verticalAlignment = Alignment.Bottom) {
            Text("🏅 ${pts.last()}", color = Ink, fontWeight = FontWeight.Bold, fontSize = 20.sp, modifier = Modifier.weight(1f))
            Text("↑ $hi · ↓ $lo", color = Ink.copy(alpha = 0.7f), fontSize = 13.sp)
        }
        Canvas(Modifier.fillMaxWidth().height(90.dp).padding(top = 6.dp)) {
            val pad = 6f
            fun x(i: Int) = pad + i * (size.width - 2 * pad) / maxOf(1, pts.size - 1)
            fun y(v: Int) = size.height - pad - (v - lo) * (size.height - 2 * pad) / span
            val line = Path().apply { pts.forEachIndexed { i, v -> if (i == 0) moveTo(x(i), y(v)) else lineTo(x(i), y(v)) } }
            val fill = Path().apply { addPath(line); lineTo(x(pts.size - 1), size.height); lineTo(x(0), size.height); close() }
            drawPath(fill, Meadow.copy(alpha = 0.18f))
            drawPath(line, Meadow, style = Stroke(width = 2.5.dp.toPx()))
            drawCircle(Meadow, 4.dp.toPx(), Offset(x(pts.size - 1), y(pts.last())))
        }
    }
}
