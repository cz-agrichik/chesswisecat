package com.wisecatchess.app

import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.wisecatchess.core.BookMeta
import com.wisecatchess.core.Config
import com.wisecatchess.core.Player
import com.wisecatchess.core.Progress
import com.wisecatchess.core.Puzzle
import com.wisecatchess.core.PuzzlePicker


/** The site's result marks (styles.css .vc.c2 / .c1 / .c0): clean ★★, with mistakes ★, along the arrows 🌱. */
data class Mark(val text: String, val bg: Color, val key: String)
fun markOf(points: Int): Mark = when {
    points >= Config.POINTS_CLEAN -> Mark("★★", Color(0xFF5CC181), "resClean")
    points >= Config.POINTS_WITH_MISTAKES -> Mark("★", Color(0xFFFFC83D), "resMistakes")
    else -> Mark("🌱", Color(0xFFFF9AAE), "resGuided")
}

fun bookColor(b: BookMeta?): Color = b?.color?.let { hexColor(it) } ?: Grey

@OptIn(ExperimentalLayoutApi::class)
/** One book's page, as on the site (app/volume.js): the cover, "solved s of n, clean c", the solve button, how the book
 *  goes into «Решать» (as usual / ⭐ more often / 🚫 off — BookModes; moreCount — how many books the player marked ⭐ now)
 *  and every puzzle as a square. */
@Composable
fun BookScreen(book: BookMeta, index: Int, puzzles: List<Puzzle>, player: Player, moreCount: () -> Int, onChanged: () -> Unit,
               onSolve: () -> Unit, onBack: () -> Unit, onHome: () -> Unit, onPlayers: () -> Unit) {
    BackHandler(onBack = onBack)
    val w = LocalWords.current
    val st = Progress.bookStats(player, puzzles)
    val lying = screenShape().lying
    BoxWithConstraints(Modifier.fillMaxSize()) {
        if (lying) {
            // lying: the cover, the numbers and the button on the left; every puzzle as a square on the right
            Row(Modifier.fillMaxSize().padding(horizontal = pageSide(maxWidth, 1060.dp)), horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                Column(Modifier.weight(1f).fillMaxHeight().verticalScroll(rememberScrollState()).padding(vertical = 8.dp)) {
                    BookHead(book, index, st, w, onBack, onSolve) { PageBar(player, onPlayers, onHome) }
                    BookModes(book, player, moreCount, onChanged, w)
                    BookLegend(w)
                }
                LazyVerticalGrid(
                    columns = GridCells.Fixed(10),
                    modifier = Modifier.weight(1.2f).fillMaxHeight(),
                    contentPadding = PaddingValues(vertical = 16.dp),
                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                    verticalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    itemsIndexed(puzzles, key = { _, z -> z.id }) { _, z ->
                        val b = player.best[z.id]
                        val m = b?.let { markOf(it) }
                        Box(
                            Modifier.aspectRatio(1f).clip(RoundedCornerShape(6.dp)).background(m?.bg ?: Color.White)
                                .border(2.dp, if (m != null) Ink else Color(0x2223264A), RoundedCornerShape(6.dp)),
                            contentAlignment = Alignment.Center,
                        ) { if (m != null) Text(m.text, fontSize = 9.sp, color = Ink, fontWeight = FontWeight.Bold) }
                    }
                }
            }
        } else LazyVerticalGrid(
            // upright: a page in the middle of a tablet, as the site's .page (560 dp)
            columns = GridCells.Fixed(10),
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = pageSide(maxWidth)),
            horizontalArrangement = Arrangement.spacedBy(3.dp),
            verticalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            item(span = { GridItemSpan(maxLineSpan) }) {
                Column {
                    BookHead(book, index, st, w, onBack, onSolve) { PageBar(player, onPlayers, onHome) }
                    BookModes(book, player, moreCount, onChanged, w)
                }
            }
            itemsIndexed(puzzles, key = { _, z -> z.id }) { _, z ->
                val b = player.best[z.id]
                val m = b?.let { markOf(it) }
                Box(
                    Modifier.aspectRatio(1f).clip(RoundedCornerShape(6.dp)).background(m?.bg ?: Color.White)
                        .border(2.dp, if (m != null) Ink else Color(0x2223264A), RoundedCornerShape(6.dp)),
                    contentAlignment = Alignment.Center,
                ) { if (m != null) Text(m.text, fontSize = 9.sp, color = Ink, fontWeight = FontWeight.Bold) }
            }
            item(span = { GridItemSpan(maxLineSpan) }) { BookLegend(w) }
        }
    }
}

/** The top of a book's page: back, the cover (the site's .cover), its title and numbers, the solve button. */
@Composable
private fun BookHead(book: BookMeta, index: Int, st: Progress.BookStats, w: Words, onBack: () -> Unit, onSolve: () -> Unit, bar: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.padding(bottom = 10.dp)) {
        // the site's top bar, then «← Полка» back to the bookcase (app/volume.js .backlink)
        bar()
        BackButton(w.app("back"), onBack)
        Row(verticalAlignment = Alignment.CenterVertically) {
            // the cover (the site's .cover): the book's colour, its number in bubble letters, the spine's shade
            val cover = RoundedCornerShape(10.dp, 10.dp, 6.dp, 6.dp)
            Box(
                Modifier.size(74.dp, 101.dp).chunky(bookColor(book), radius = 10.dp, shadow = 5.dp, border = 4.dp)
                    .drawBehind { drawRect(Color(0x21000000), topLeft = Offset(size.width - 10.dp.toPx(), 0f)) }
                    .clip(cover),
                contentAlignment = Alignment.Center,
            ) { BubbleText("${index + 1}", 38.sp, fill = Color.White, outline = 3.dp, shadow = 0.dp) }
            Column(Modifier.padding(start = 16.dp)) {
                Text(book.title(w.lang), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 24.sp)
                Text(w.t("volStats", st.solved, st.n, st.clean), color = Ink, fontWeight = FontWeight.Bold, fontSize = 14.sp)
            }
        }
        ChunkyButton(onClick = onSolve, modifier = Modifier.fillMaxWidth()) {
            Text(w.t("solveBook"), color = Ink, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold)
        }
    }
}

/** How the book goes into «Решать» (the site's .bmode, v114): as usual / ⭐ more often / 🚫 off, and what that means now —
 *  about N% of a lesson from it (PuzzlePicker.moreShare: the player's flow weight and their ⭐ books). */
@Composable
private fun BookModes(book: BookMeta, player: Player, moreCount: () -> Int, onChanged: () -> Unit, w: Words) {
    var mode by remember(book.id) { mutableStateOf(Progress.bookMode(player, book.id) ?: "") }
    val names = w.map("bookModes")
    Column(
        Modifier.fillMaxWidth().padding(bottom = 12.dp).chunky(Paper, radius = 20.dp).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(w.t("bookModeQ"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
        Segments(listOf("" to (names["0"] ?: ""), "p" to (names["1"] ?: "⭐"), "off" to (names["2"] ?: "🚫")), mode) { m ->
            Progress.setBookMode(player, book.id, m.ifEmpty { null })
            mode = Progress.bookMode(player, book.id) ?: ""
            onChanged()
        }
        val pct = Math.round(PuzzlePicker.moreShare(player, moreCount()) * 100).toInt()
        Text(w.tv("bookModeHint", mode, mode, pct), color = Muted, fontSize = 14.sp, lineHeight = 19.sp)
    }
}

/** The marks of the squares explained (the site's legend). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun BookLegend(w: Words) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(vertical = 14.dp)) {
        for ((p, key) in listOf(2 to "legClean", 1 to "legMistakes", 0 to "legGuided")) {
            val m = markOf(p)
            Text("${m.text} ${w.t(key)}", fontSize = 12.sp, color = Ink,
                modifier = Modifier.clip(RoundedCornerShape(6.dp)).background(m.bg).padding(horizontal = 6.dp, vertical = 2.dp))
        }
        Text(w.t("legNone"), fontSize = 12.sp, color = Ink,
            modifier = Modifier.clip(RoundedCornerShape(6.dp)).background(Color.White).padding(horizontal = 6.dp, vertical = 2.dp))
    }
}
