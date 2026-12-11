package com.wisecatchess.app

import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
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

private val Up = Color(0xFF23874A)
private val Down = Color(0xFFC8324F)

private val FIG = mapOf('K' to '♔', 'Q' to '♕', 'R' to '♖', 'B' to '♗', 'N' to '♘')
private fun figurine(m: String) = m.replace(Regex("(^|[.…])([KQRBN])")) { it.groupValues[1] + FIG[it.groupValues[2][0]] }
    .replace(Regex("=([QRBN])")) { "=" + FIG[it.groupValues[1][0]] }

/** The site's history (app/history.js): totals, the rating line, the puzzles (and opening cards) day by day.
 *  A puzzle opens on Lichess, an opening card opens its position on the Lichess analysis board. */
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

    // the days, newest first: the day, its puzzles and the rating from its start to its end, then every puzzle
    fun LazyListScope.daysList() {
        for ((day, items) in days) {
            item(key = "d$day") {
                val first = items.last(); val last = items.first()
                val puzzles = items.filter { it.k == null }
                val clean = puzzles.count { it.s >= Config.POINTS_CLEAN }
                val r0 = first.ratingAfter - first.d; val r1 = last.ratingAfter
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 10.dp)) {
                    Text(
                        when (day) { today -> w.t("today"); today.minusDays(1) -> w.t("yesterday"); else -> day.format(dayFmt) },
                        color = Ink, fontWeight = FontWeight.Bold, fontSize = 17.sp,
                    )
                    Text(if (puzzles.isNotEmpty()) "  " + w.t("histDay", puzzles.size, clean) else "", color = Ink.copy(alpha = 0.7f), fontSize = 13.sp, modifier = Modifier.weight(1f))
                    Text("🏅 $r0 → $r1", color = if (r1 > r0) Up else if (r1 < r0) Down else Ink, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                }
            }
            items(items) { e -> EntryRow(e, content, w, time.format(Instant.ofEpochMilli(e.t).atZone(zone))) { url -> uri.openUri(url) } }
        }
        item { Box(Modifier.height(24.dp)) }
    }

    val lying = screenShape().lying
    BoxWithConstraints(Modifier.fillMaxSize()) {
        if (lying) {
            // lying: the totals and the rating line on the left, the days on the right
            Row(Modifier.fillMaxSize().padding(horizontal = pageSide(maxWidth, 1060.dp)), horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                Column(Modifier.weight(1f).fillMaxHeight().verticalScroll(rememberScrollState()).padding(bottom = 16.dp)) { HistoryHead(player, w, onBack) }
                LazyColumn(Modifier.weight(1f).fillMaxHeight(), contentPadding = PaddingValues(vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    daysList()
                }
            }
        } else LazyColumn(
            // upright: a page in the middle of a tablet, as the site's .page (560 dp)
            Modifier.fillMaxSize(), contentPadding = PaddingValues(horizontal = pageSide(maxWidth)), verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            item { HistoryHead(player, w, onBack) }
            daysList()
        }
    }
}

/** The top of the history: back, the title, the totals, the rating line (or "nothing yet"). */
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
        if (h.isEmpty()) Text(w.t("histEmpty"), color = Ink, fontWeight = FontWeight.Bold, modifier = Modifier.fillMaxWidth().chunky(Paper, radius = 24.dp).padding(16.dp))
        else {
            RatingChart(h)
            val n = h.count { it.k == null }
            if (n > 0) Text(w.t("histLast", n), color = Ink.copy(alpha = 0.7f), fontSize = 13.sp)
        }
    }
}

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
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color.White)
            .let { if (url != null) it.clickable { open(url) } else it }.padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(time, color = Ink.copy(alpha = 0.6f), fontSize = 12.sp, modifier = Modifier.width(40.dp))
        when (e.k) {
            null -> {
                Box(Modifier.size(12.dp).clip(CircleShape).background(bookColor(book)))
                Text(book?.title(w.lang) ?: e.v, color = Ink, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                Text("${e.r}", color = Ink.copy(alpha = 0.7f), fontSize = 13.sp)
                val m = markOf(e.s)
                Text(m.text, fontSize = 11.sp, color = Ink, modifier = Modifier.clip(RoundedCornerShape(6.dp)).background(m.bg).padding(horizontal = 5.dp, vertical = 2.dp))
                Text(signed(e.d), color = if (e.d > 0) Up else if (e.d < 0) Down else Ink, fontWeight = FontWeight.Bold, fontSize = 13.sp, modifier = Modifier.width(40.dp))
            }
            "d" -> {
                Text(opening?.icon ?: "♞", fontSize = 18.sp)
                Column(Modifier.weight(1f)) {
                    // an opening no longer in the catalog (regrouped, removed): "Openings", not its id
                    Text(opening?.name(w.lang) ?: w.t("openings"), color = Ink, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    val mv = figurine(e.m ?: "")
                    Text(
                        if (mv.isEmpty()) w.t("histDrill", "") else w.t(when (e.x) { "shown" -> "histDrillShown"; "fail" -> "histDrillFail"; else -> "histDrillOk" }, mv),
                        color = when (e.x) { "ok" -> Up; "fail" -> Down; else -> Ink.copy(alpha = 0.7f) }, fontSize = 13.sp,
                    )
                }
                if (e.s > 0) Text("+${e.s} ⭐", color = Ink, fontWeight = FontWeight.Bold, fontSize = 13.sp)
            }
            "o" -> {
                Text(opening?.icon ?: "♞", fontSize = 18.sp)
                Text(w.t("openings") + (opening?.name(w.lang)?.let { ": $it" } ?: ""), color = Ink, fontSize = 14.sp, modifier = Modifier.weight(1f))
                Text("+${e.s} ⭐", color = Ink, fontWeight = FontWeight.Bold, fontSize = 13.sp)
            }
            else -> {   // 'r': the rating set by hand (old histories)
                Text("✏️", fontSize = 16.sp)
                Text(w.t("histRatingSet"), color = Ink, fontSize = 14.sp, modifier = Modifier.weight(1f))
                Text("${e.r} → ${e.ratingAfter}", color = Ink.copy(alpha = 0.7f), fontSize = 13.sp)
                Text(signed(e.d), color = if (e.d > 0) Up else if (e.d < 0) Down else Ink, fontWeight = FontWeight.Bold, fontSize = 13.sp)
            }
        }
    }
}

/** The rating line over the stored history (oldest → newest), as on the site. */
@Composable
private fun RatingChart(h: List<HistoryEntry>) {
    val pts = remember(h.size, h.firstOrNull()?.t) { listOf(h.last().ratingAfter - h.last().d) + h.reversed().map { it.ratingAfter } }
    val lo = pts.min(); val hi = pts.max(); val span = maxOf(20, hi - lo)
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Color.White).padding(12.dp)) {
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
