package com.wisecatchess.app

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.wisecatchess.core.BookMeta
import com.wisecatchess.core.Config
import com.wisecatchess.core.Content
import com.wisecatchess.core.Player
import com.wisecatchess.core.Progress
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlin.math.roundToInt

/**
 * The home screen, as the site's (app/home.js): the player and the history, the Cat, the big "Solve" button,
 * the openings (and the grown-up ones for «Папакот»), the counters, the level card and the bookcase — every book a spine
 * with its title and how much of it is solved; the last slot hints at more to come.
 */
@Composable
fun HomeScreen(
    content: Content, note: String?, player: Player, saved: Int,
    players: () -> Unit, history: () -> Unit, book: (BookMeta) -> Unit, openings: (String) -> Unit, solve: () -> Unit,
    help: () -> Unit,
) {
    val w = LocalWords.current
    val books = content.index.books
    // each book's "solved / all" (reading every book's file takes a moment — off the main thread)
    val stats by produceState(initialValue = emptyMap<String, Progress.BookStats>(), player.id, saved) {
        value = withContext(Dispatchers.Default) { books.associate { it.id to Progress.bookStats(player, content.puzzles(it.id)) } }
    }
    val greeting = remember(player.id, w.lang) { if (player.played > 0) w.t("welcomeBack", player.name) else w.t("hello", player.name, Config.LESSON_GOAL) }
    // the top: the bar, the title, the Cat, the buttons, the counters; low — a phone on its side: the title and the Cat
    // smaller, so that «Solve» is on the screen
    val top: @Composable ColumnScope.(Boolean) -> Unit = { low ->
        // the top bar as on the site: the player (a tap — the players), the history, the sound on / off; ❓ — how it works
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            PlayerChip(player, onClick = players, modifier = Modifier.weight(1f, fill = false))
            IconBtn("📈", onClick = history, description = w.t("history"))
            IconBtn(if (Fx.muted) "🔇" else "🔊", onClick = Fx::toggleMuted, description = w.t("sound"))
            IconBtn("❓", onClick = help, description = tutorialTitle(w.lang))
        }
        BubbleText(w.t("appName"), if (low) 26.sp else 36.sp, Modifier.fillMaxWidth(), outline = if (low) 3.dp else 4.dp, shadow = if (low) 4.dp else 5.dp, textAlign = TextAlign.Center)
        CatSays(greeting, catSize = if (low) 72.dp else 112.dp)
        if (note != null) Text(w.app(note), fontSize = 14.sp, color = Color(0xFFB3261E), fontWeight = FontWeight.Bold)

        // the big green button: a lesson from all the books
        val l = Progress.lessonOf(player)
        Row(
            Modifier.fillMaxWidth().chunky(Meadow, radius = 26.dp, shadow = 7.dp, border = 4.dp).clickable(onClick = solve).padding(horizontal = 18.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.size(62.dp).clip(CircleShape).background(Paper).border(OutlineWidth, if (Edition.adult) Hairline else Ink, CircleShape), contentAlignment = Alignment.Center) {
                Text("▶", fontSize = 30.sp, color = Ink, modifier = Modifier.padding(start = 4.dp))
            }
            Column(Modifier.padding(start = 16.dp)) {
                BubbleText(w.t("solve"), 34.sp, fill = Paper, outline = 3.dp, shadow = 3.dp)
                Text(w.t("lessonProgress", l.num, l.pts, Config.LESSON_GOAL), fontSize = 15.sp, fontWeight = FontWeight.Bold, color = if (Edition.adult) Paper else Color(0xFF12301D))
            }
        }
        // the openings of this build: the children's, or (the grown-up build) the grown-up ones — not «Папакот» as on the site
        ChunkyButton(onClick = { openings(Edition.openingsKind) }, modifier = Modifier.fillMaxWidth()) {
            Text(if (Edition.adult) "♚" else "♞", fontSize = 24.sp, color = Ink)
            Text(w.t(if (Edition.adult) "adultOpenings" else "openings"), fontSize = 19.sp, fontWeight = FontWeight.ExtraBold, color = Ink)
        }
        // the counters (the site's .meters): the number and what it counts, dashed lines between them
        Row(Modifier.fillMaxWidth().chunky(Paper, radius = 24.dp).padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            val meters = listOf(
                "🏅 ${player.rating}" to w.t("rating"),
                "⭐ ${player.points}" to w.word("pointsW", player.points),
                "🎓 ${player.lessonsDone}" to w.word("lessonsW", player.lessonsDone),
            )
            meters.forEachIndexed { i, (big, small) ->
                if (i > 0) Box(
                    Modifier.width(2.dp).height(38.dp).drawBehind {
                        drawLine(Grey, Offset(size.width / 2, 0f), Offset(size.width / 2, size.height), strokeWidth = size.width,
                            pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f, 6f)))
                    },
                )
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(big, fontSize = 21.sp, fontWeight = FontWeight.ExtraBold, color = Ink, maxLines = 1)
                    Text(small, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
        // the level by the puzzle rating, and the Lichess rapid it means (the site's LevelCard)
        LevelCard(player.rating)
    }
    val shelf: @Composable ColumnScope.() -> Unit = {
        if (Edition.adult) BookList(books, stats, w, book) else Bookcase(books, stats, w, book)
        Spacer(Modifier.height(12.dp))
    }
    val sc = screenShape()
    BoxWithConstraints(Modifier.fillMaxSize()) {
        if (sc.lying) {
            // lying (a phone on its side, a tablet): the shelf beside the Cat, not under him (the site's .home at
            // ≥ 900 px, landscape) — two panes, each scrolling by itself, together at most 1060 dp
            val pad = if (sc.low) 10.dp else 16.dp
            Row(Modifier.fillMaxSize().padding(horizontal = pageSide(maxWidth, 1060.dp)), horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                Column(Modifier.weight(1f).fillMaxHeight().verticalScroll(rememberScrollState()).padding(vertical = pad),
                    verticalArrangement = Arrangement.spacedBy(if (sc.low) 10.dp else 14.dp)) { top(sc.low) }
                Column(Modifier.weight(1.1f).fillMaxHeight().verticalScroll(rememberScrollState()).padding(vertical = pad),
                    verticalArrangement = Arrangement.spacedBy(14.dp), content = shelf)
            }
        } else Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = pageSide(maxWidth), vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) { top(false); shelf() }
    }
}

/** The grown-up build's books: a quiet list — the book's colour, its title, how much is solved. */
@Composable
private fun BookList(books: List<BookMeta>, stats: Map<String, Progress.BookStats>, w: Words, open: (BookMeta) -> Unit) {
    Column(Modifier.fillMaxWidth().chunky(Paper, radius = 24.dp)) {
        Text(w.t("shelf"), color = Ink, fontWeight = FontWeight.Bold, fontSize = 17.sp, modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp))
        for (b in books) {
            val st = stats[b.id]
            val pct = if (st != null && st.n > 0) (st.solved * 100.0 / st.n).roundToInt() else null
            Box(Modifier.fillMaxWidth().height(1.dp).background(Grey))
            Row(
                Modifier.fillMaxWidth().clickable { open(b) }.padding(horizontal = 16.dp, vertical = 10.dp)
                    .semantics { contentDescription = w.t("bookAria", b.title(w.lang), st?.solved ?: 0, st?.n ?: b.count) },
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(Modifier.size(10.dp, 30.dp).clip(RoundedCornerShape(2.dp)).background(bookColor(b)))
                Text(b.title(w.lang), color = Ink, fontSize = 15.sp, maxLines = 2, overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f).padding(horizontal = 12.dp))
                Text(if (pct != null) "$pct%" else "…", color = Muted, fontSize = 14.sp, fontWeight = FontWeight.Bold)
            }
        }
    }
}

/** The bookcase (the site's .bookcase): shelves of spines, as many per shelf as fit; a "soon" slot and a plant where there is room. */
@Composable
private fun Bookcase(books: List<BookMeta>, stats: Map<String, Progress.BookStats>, w: Words, open: (BookMeta) -> Unit) {
    Column(Modifier.fillMaxWidth().chunky(WoodBack, radius = 22.dp, shadow = 6.dp, border = 4.dp)) {
        Text(
            w.t("shelf"), color = Cream, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp,
            modifier = Modifier.fillMaxWidth().background(WoodDark).padding(horizontal = 16.dp, vertical = 10.dp),
        )
        Box(Modifier.fillMaxWidth().height(4.dp).background(Ink))
        BoxWithConstraints(Modifier.fillMaxWidth().padding(horizontal = 14.dp)) {
            val perShelf = ((maxWidth.value - 12f + 6f) / 56f).toInt().coerceIn(3, 8)
            val slots: List<BookMeta?> = books + if (books.size % perShelf != 0) listOf(null) else emptyList()   // null — the "soon" slot
            val shelves = slots.chunked(perShelf)
            Column {
                shelves.forEachIndexed { i, row ->
                    Shelf(row, plant = i == shelves.lastIndex && row.size < perShelf, last = i == shelves.lastIndex) { b ->
                        if (b == null) SoonBook(w) else Tome(b, stats[b.id], w) { open(b) }
                    }
                }
            }
        }
    }
}

/** One shelf: the books stand on a wooden plank. */
@Composable
private fun Shelf(row: List<BookMeta?>, plant: Boolean, last: Boolean, item: @Composable (BookMeta?) -> Unit) {
    Box(Modifier.fillMaxWidth().height(196.dp)) {
        // the plank runs under the whole width (past the padding, as on the site)
        Box(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(horizontal = 0.dp).height(16.dp)
                .layout { m, c ->
                    val extra = 14.dp.roundToPx() * 2
                    val p = m.measure(Constraints.fixed(c.maxWidth + extra, c.minHeight.coerceAtLeast(16.dp.roundToPx())))
                    layout(c.maxWidth, p.height) { p.place(-extra / 2, 0) }
                }
                .background(Wood)
                .drawBehind {
                    val t = 3.dp.toPx()
                    drawRect(Ink, size = size.copy(height = t))
                    if (!last) drawRect(Ink, topLeft = Offset(0f, size.height - t), size = size.copy(height = t))
                },
        )
        Row(
            Modifier.align(Alignment.BottomStart).padding(start = 6.dp, bottom = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.Bottom,
        ) { for (b in row) item(b) }
        if (plant) Text("🪴", fontSize = 40.sp, modifier = Modifier.align(Alignment.BottomEnd).padding(end = 8.dp, bottom = 15.dp))
    }
}

/** A book's spine: its colour, two bands, the title (read from the bottom up) and how much is solved. */
@Composable
private fun Tome(b: BookMeta, st: Progress.BookStats?, w: Words, onClick: () -> Unit) {
    val c = bookColor(b)
    val ink = inkOn(c)
    val shape = RoundedCornerShape(9.dp, 9.dp, 4.dp, 4.dp)
    val pct = if (st != null && st.n > 0) (st.solved * 100.0 / st.n).roundToInt() else null
    Box(
        Modifier.size(50.dp, 178.dp).clip(shape).background(c)
            .drawBehind { drawRect(Color(0x21000000), topLeft = Offset(size.width - 9.dp.toPx(), 0f)) }   // the spine's shade
            .border(3.dp, Ink, shape)
            .clickable(onClick = onClick)
            .semantics { contentDescription = w.t("bookAria", b.title(w.lang), st?.solved ?: 0, st?.n ?: b.count) },
    ) {
        BookBand(Modifier.align(Alignment.TopCenter).padding(top = 14.dp))
        BookBand(Modifier.align(Alignment.BottomCenter).padding(bottom = 14.dp))
        Column(Modifier.fillMaxSize().padding(top = 28.dp, bottom = 28.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                b.spine(w.lang), color = ink, fontSize = 11.sp, lineHeight = 13.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center,
                maxLines = 2, overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f).vertical(),
            )
            Text(
                if (pct != null) "$pct%" else "…", fontSize = 11.sp, fontWeight = FontWeight.ExtraBold, color = Ink, maxLines = 1,
                modifier = Modifier.padding(top = 4.dp).clip(RoundedCornerShape(6.dp)).background(Color(0xD9FFFFFF)).padding(horizontal = 4.dp, vertical = 1.dp),
            )
        }
    }
}

/** A white band with ink edges across a spine. */
@Composable
private fun BookBand(modifier: Modifier) {
    Column(modifier.fillMaxWidth()) {
        Box(Modifier.fillMaxWidth().height(2.5.dp).background(Ink))
        Box(Modifier.fillMaxWidth().height(9.dp).background(Color(0x8CFFFFFF)))
        Box(Modifier.fillMaxWidth().height(2.5.dp).background(Ink))
    }
}

/** The "soon" slot: a dashed outline leaning on its neighbour. */
@Composable
private fun SoonBook(w: Words) {
    Box(
        Modifier.padding(start = 16.dp).size(60.dp, 116.dp)
            .graphicsLayer { rotationZ = -9f; transformOrigin = TransformOrigin(0f, 1f) }
            .drawBehind {
                val r = 9.dp.toPx()
                drawRoundRect(
                    Color(0xBFFFF3DD), cornerRadius = CornerRadius(r, r),
                    style = Stroke(width = 3.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(9f, 7f))),
                )
            }
            .semantics { contentDescription = w.t("soonBook") },
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text("…", fontSize = 30.sp, color = Cream, fontWeight = FontWeight.Bold)
            Text(w.t("soon"), fontSize = 11.sp, color = Cream, fontWeight = FontWeight.ExtraBold)
        }
    }
}

/** Text turned to read from the bottom up (the site's writing-mode: vertical-rl + rotate(180deg)). */
private fun Modifier.vertical(): Modifier = layout { m, c ->
    val p = m.measure(Constraints(minWidth = c.minHeight, maxWidth = c.maxHeight, minHeight = c.minWidth, maxHeight = c.maxWidth))
    layout(p.height, p.width) {
        p.placeWithLayer((p.height - p.width) / 2, (p.width - p.height) / 2) { rotationZ = -90f }
    }
}
