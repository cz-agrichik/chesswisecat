package com.wisecatchess.app

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.res.painterResource
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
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
import androidx.compose.foundation.layout.offset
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
import androidx.compose.ui.draw.alpha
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
import com.wisecatchess.core.Mistakes
import com.wisecatchess.core.Player
import com.wisecatchess.core.Progress
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlin.math.roundToInt

/**
 * The home screen, as the site's (app/home.js, v110): the player, the sound and ❓ on top; the Cat with a word; the
 * progress card (rating, points, lessons and the level they mean); the big "Solve" button; the tiles that open the
 * rest — the openings, the games with Maia, the shelf (a screen of its own, BooksScreen), «Ошибки», the history,
 * «Анализ партии» (ImportsScreen.kt). The app's name is not shown: the Cat says who we are. Lying (a phone on its side,
 * a tablet): the Cat and the progress on the left, "Solve" and the tiles on the right.
 */
@Composable
fun HomeScreen(
    content: Content, note: String?, player: Player, saved: Int,
    players: () -> Unit, history: () -> Unit, shelf: () -> Unit, openings: (String) -> Unit, solve: () -> Unit,
    help: () -> Unit, games: () -> Unit, mistakes: () -> Unit, analysis: () -> Unit,
) {
    val w = LocalWords.current
    val books = content.index.books
    // all the books' "solved / all" for the shelf's tile (reading every book's file takes a moment — off the main thread)
    val shelfPct by produceState<Int?>(initialValue = null, player.id, saved) {
        value = withContext(Dispatchers.Default) {
            var solved = 0; var n = 0
            for (b in books) { val st = Progress.bookStats(player, content.puzzles(b.id)); solved += st.solved; n += st.n }
            if (n > 0) (solved * 100.0 / n).roundToInt() else 0
        }
    }
    val greeting = remember(player.id, w.lang) { if (player.played > 0) w.t("welcomeBack", player.name) else w.t("hello", player.name, Config.LESSON_GOAL) }
    // today's stars, as the history counts them (puzzles and openings; a game or a hand-set rating — none)
    val todayStars = remember(player.history.size, player.history.firstOrNull()?.t) {
        val today = LocalDate.now(); val zone = ZoneId.systemDefault()
        player.history.filter { Instant.ofEpochMilli(it.t).atZone(zone).toLocalDate() == today && it.k != "r" && it.k != "g" }.sumOf { it.s }
    }
    val sc = screenShape()

    // the top bar as on the site: the player (a tap — the players), the sound on / off; ❓ — how it works (the app's)
    val bar: @Composable () -> Unit = {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Box(Modifier.weight(1f)) { PlayerChip(player, onClick = players) }
            IconBtn(if (Fx.muted) "🔇" else "🔊", onClick = Fx::toggleMuted, description = w.t("sound"))
            IconBtn("❓", onClick = help, description = tutorialTitle(w.lang))
        }
    }
    // the Cat and the progress (the site's .hcol-a)
    val colA: @Composable ColumnScope.() -> Unit = {
        bar()
        CatSays(greeting, catSize = if (sc.low) 72.dp else 112.dp)
        ProgressCard(player, w)
        if (note != null) Text(w.app(note), fontSize = 14.sp, color = Color(0xFFB3261E), fontWeight = FontWeight.Bold)
    }
    // "Solve" and the tiles (the site's .hcol-b)
    val colB: @Composable ColumnScope.() -> Unit = {
        SolveButton(player, w, solve)
        val tiles = listOf(
            TileSpec(if (Edition.adult) R.drawable.tile_adult else R.drawable.tile_openings, if (Edition.adult) TileAdult else TileOpenings,
                w.t(if (Edition.adult) "adultOpenings" else "openings"), w.t("tileOpeningsSub")) { openings(Edition.openingsKind) },
            // games with Maia (GamesScreen.kt; Maia comes the first time a game starts)
            TileSpec(R.drawable.tile_games, TileGames, w.t("gamesBtn"), w.t("tileGamesSub"), games),
            TileSpec(R.drawable.tile_shelf, TileShelf, w.t("shelf"), shelfPct?.let { w.t("shelfSub", books.size, it) } ?: "…", shelf),
            // «Ошибки»: the child's mistakes from the games (MistakesScreen.kt; the book comes from the account)
            Mistakes.items(player).size.let { n ->
                TileSpec(R.drawable.tile_mistakes, TileMistakes, w.t("mkSection"), if (n > 0) mkCount(w, "mkTileSub", n) else w.t("mkTileIdle"), mistakes)
            },
            TileSpec(R.drawable.tile_history, TileHistory, w.t("history"), if (todayStars > 0) "${w.t("today")}: ⭐ $todayStars" else w.t("tileHistoryIdle"), history),
            // «Анализ партии»: games from elsewhere, a PGN (ImportsScreen.kt)
            TileSpec(R.drawable.tile_level, TileLevel, w.t("levelTile"), w.t("levelTileSub"), analysis),
        )
        Tiles(tiles)
        Spacer(Modifier.height(12.dp))
    }
    BoxWithConstraints(Modifier.fillMaxSize()) {
        if (sc.lying) {
            // lying: two panes, each scrolling by itself, together at most 1000 dp (the site's .home at ≥ 900 px)
            val pad = if (sc.low) 10.dp else 16.dp
            Row(Modifier.fillMaxSize().padding(horizontal = pageSide(maxWidth, 1000.dp)), horizontalArrangement = Arrangement.spacedBy(28.dp)) {
                Column(Modifier.weight(1f).fillMaxHeight().verticalScroll(rememberScrollState()).padding(vertical = pad),
                    verticalArrangement = Arrangement.spacedBy(if (sc.low) 10.dp else 16.dp), content = colA)
                Column(Modifier.weight(1.05f).fillMaxHeight().verticalScroll(rememberScrollState()).padding(vertical = pad),
                    verticalArrangement = Arrangement.spacedBy(16.dp), content = colB)
            }
        } else Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = pageSide(maxWidth), vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) { colA(); colB() }
    }
}

/** The big green button: a lesson from all the books. */
@Composable
private fun SolveButton(player: Player, w: Words, solve: () -> Unit) {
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
}

/** The progress card (the site's .progress): the counters — the number and what it counts, dashed lines between
 *  them — and under a dashed line the level they mean (LevelCard without a card of its own). */
@Composable
private fun ProgressCard(player: Player, w: Words) {
    Column(Modifier.fillMaxWidth().chunky(Paper, radius = 24.dp)) {
        Row(Modifier.fillMaxWidth().padding(start = 6.dp, end = 6.dp, top = 12.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            val meters = listOf(
                "🏅 ${player.rating}" to w.t("rating"),
                "⭐ ${player.points}" to w.word("pointsW", player.points),
                "🎓 ${player.lessonsDone}" to w.word("lessonsW", player.lessonsDone),
            )
            meters.forEachIndexed { i, (big, small) ->
                if (i > 0) DashedLine(vertical = true, modifier = Modifier.width(2.dp).height(38.dp))
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(big, fontSize = 21.sp, fontWeight = FontWeight.ExtraBold, color = Ink, maxLines = 1)
                    Text(small, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
        DashedLine(vertical = false, modifier = Modifier.fillMaxWidth().height(2.dp))
        LevelCard(player.rating, bare = true)   // the level by the puzzle rating, and the Lichess rapid it means
    }
}

/** A dashed grey line (the site's 2px dashed var(--grey)). */
@Composable
private fun DashedLine(vertical: Boolean, modifier: Modifier) {
    Box(modifier.drawBehind {
        val effect = PathEffect.dashPathEffect(floatArrayOf(6f, 6f))
        if (vertical) drawLine(Grey, Offset(size.width / 2, 0f), Offset(size.width / 2, size.height), strokeWidth = size.width, pathEffect = effect)
        else drawLine(Grey, Offset(0f, size.height / 2), Offset(size.width, size.height / 2), strokeWidth = size.height, pathEffect = effect)
    })
}

// the tiles' colours (the site's .t-openings … .t-adult)
private val TileOpenings = Color(0xFFFFD95C)
private val TileShelf = Color(0xFFF2C99B)
private val TileLevel = Color(0xFF9FE3D6)
private val TileHistory = Color(0xFFFFC2CB)
private val TileAdult = Color(0xFFE9D7B9)
private val TileGames = Color(0xFFC9BCFF)
private val TileMistakes = Color(0xFFFFD2B8)

/** A tile: its picture (res/drawable/tile_*.xml — tools/export-art.js from the site's home.js), the picture's colour,
 *  the name and one line under it. */
private class TileSpec(val pic: Int, val colour: Color, val title: String, val sub: String, val onClick: () -> Unit)

/** The tiles two in a row (the site's .tiles); an odd last one — the whole width, the picture on the left. */
@Composable
private fun Tiles(tiles: List<TileSpec>) {
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        for (row in tiles.chunked(2)) {
            if (row.size == 1) WideTile(row[0])
            else Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                for (t in row) Tile(t, Modifier.weight(1f).fillMaxHeight())
            }
        }
    }
}

@Composable
private fun TileText(t: TileSpec, modifier: Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(1.dp)) {
        Text(t.title, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, lineHeight = 20.sp)
        Text(t.sub, color = Muted, fontWeight = FontWeight.SemiBold, fontSize = 13.5.sp, lineHeight = 17.sp)
    }
}

@Composable
private fun Tile(t: TileSpec, modifier: Modifier) {
    val line = if (Edition.adult) Hairline else Ink
    val lw = if (Edition.adult) 1.dp else 3.dp
    Column(modifier.chunky(Paper, radius = 22.dp).clickable(onClick = t.onClick)) {
        Box(
            Modifier.fillMaxWidth().height(92.dp).background(t.colour).drawBehind {
                drawRect(line, topLeft = Offset(0f, size.height - lw.toPx()), size = Size(size.width, lw.toPx()))
            },
            contentAlignment = Alignment.Center,
        ) { Image(painterResource(t.pic), contentDescription = null, modifier = Modifier.height(80.dp).aspectRatio(96f / 72f)) }
        TileText(t, Modifier.fillMaxWidth().padding(start = 12.dp, top = 9.dp, end = 12.dp, bottom = 11.dp))
    }
}

@Composable
private fun WideTile(t: TileSpec) {
    val line = if (Edition.adult) Hairline else Ink
    val lw = if (Edition.adult) 1.dp else 3.dp
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val picW = minOf(maxWidth * 0.42f, 170.dp)
        Row(Modifier.fillMaxWidth().chunky(Paper, radius = 22.dp).clickable(onClick = t.onClick).height(IntrinsicSize.Min)) {
            Box(
                Modifier.width(picW).fillMaxHeight().heightIn(min = 84.dp).background(t.colour).drawBehind {
                    drawRect(line, topLeft = Offset(size.width - lw.toPx(), 0f), size = Size(lw.toPx(), size.height))
                },
                contentAlignment = Alignment.Center,
            ) { Image(painterResource(t.pic), contentDescription = null, modifier = Modifier.height(70.dp).aspectRatio(96f / 72f)) }
            TileText(t, Modifier.weight(1f).align(Alignment.CenterVertically).padding(start = 12.dp, top = 9.dp, end = 12.dp, bottom = 11.dp))
        }
    }
}

/** The shelf (the site's 'shelf' screen): the bookcase with all the books — the grown-up build: a quiet list. */
@Composable
fun BooksScreen(content: Content, player: Player, saved: Int, book: (BookMeta) -> Unit, onBack: () -> Unit, onPlayers: () -> Unit) {
    BackHandler(onBack = onBack)
    val w = LocalWords.current
    val books = content.index.books
    // each book's "solved / all" (reading every book's file takes a moment — off the main thread)
    val stats by produceState(initialValue = emptyMap<String, Progress.BookStats>(), player.id, saved) {
        value = withContext(Dispatchers.Default) { books.associate { it.id to Progress.bookStats(player, content.puzzles(it.id)) } }
    }
    BoxWithConstraints(Modifier.fillMaxSize()) {
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = pageSide(maxWidth, 760.dp), vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            PageBar(player, onPlayers, onHome = onBack)
            // a book in lessons (the site's v114): ⭐ more often, 🚫 off — on its spine, and what the marks mean under the shelf
            val marks = remember(player.id, saved) { books.associate { it.id to Progress.bookMode(player, it.id) } }
            if (Edition.adult) BookList(books, stats, marks, w, book) else Bookcase(books, stats, marks, w, book)
            val used = listOf("p", "off").filter { m -> m in marks.values }
            if (used.isNotEmpty()) {
                val names = w.map("bookMarks")
                Text(used.joinToString(" · ") { m -> "${BOOK_MARK.getValue(m)} ${names[m] ?: ""}" },
                    color = Muted, fontWeight = FontWeight.Bold, fontSize = 14.sp, modifier = Modifier.padding(horizontal = 6.dp))
            }
            Spacer(Modifier.height(12.dp))
        }
    }
}

/** A book's mark on the shelf: in lessons more often / switched off (Progress.bookMode). */
private val BOOK_MARK = mapOf("p" to "⭐", "off" to "🚫")
/** The words a reader hears for a book: its title, how much is solved, and its mark. */
private fun bookAria(w: Words, b: BookMeta, st: Progress.BookStats?, mark: String?) =
    w.t("bookAria", b.title(w.lang), st?.solved ?: 0, st?.n ?: b.count) + (mark?.let { " · " + (w.map("bookMarks")[it] ?: "") } ?: "")

/** The grown-up build's books: a quiet list — the book's colour, its title (its mark after it; switched off — faded),
 *  how much is solved. */
@Composable
private fun BookList(books: List<BookMeta>, stats: Map<String, Progress.BookStats>, marks: Map<String, String?>, w: Words, open: (BookMeta) -> Unit) {
    Column(Modifier.fillMaxWidth().chunky(Paper, radius = 24.dp)) {
        Text(w.t("shelf"), color = Ink, fontWeight = FontWeight.Bold, fontSize = 17.sp, modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp))
        for (b in books) {
            val st = stats[b.id]
            val pct = if (st != null && st.n > 0) (st.solved * 100.0 / st.n).roundToInt() else null
            Box(Modifier.fillMaxWidth().height(1.dp).background(Grey))
            val mark = marks[b.id]
            Row(
                Modifier.fillMaxWidth().clickable { open(b) }.padding(horizontal = 16.dp, vertical = 10.dp)
                    .semantics { contentDescription = bookAria(w, b, st, mark) },
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(Modifier.size(10.dp, 30.dp).clip(RoundedCornerShape(2.dp)).background(bookColor(b)).alpha(if (mark == "off") 0.55f else 1f))
                Text(b.title(w.lang) + (mark?.let { " " + BOOK_MARK.getValue(it) } ?: ""), color = if (mark == "off") Muted else Ink,
                    fontSize = 15.sp, maxLines = 2, overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f).padding(horizontal = 12.dp))
                Text(if (pct != null) "$pct%" else "…", color = Muted, fontSize = 14.sp, fontWeight = FontWeight.Bold)
            }
        }
    }
}

/** The bookcase (the site's .bookcase): shelves of spines, as many per shelf as fit; a "soon" slot and a plant where there is room. */
@Composable
private fun Bookcase(books: List<BookMeta>, stats: Map<String, Progress.BookStats>, marks: Map<String, String?>, w: Words, open: (BookMeta) -> Unit) {
    Column(Modifier.fillMaxWidth().chunky(WoodBack, radius = 22.dp, shadow = 6.dp, border = 4.dp)) {
        Text(
            w.t("shelf"), color = Cream, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp,
            modifier = Modifier.fillMaxWidth().background(WoodDark).padding(horizontal = 16.dp, vertical = 10.dp),
        )
        Box(Modifier.fillMaxWidth().height(4.dp).background(Ink))
        BoxWithConstraints(Modifier.fillMaxWidth().padding(horizontal = 14.dp)) {
            val perShelf = ((maxWidth.value - 12f + 6f) / 56f).toInt().coerceIn(3, 12)
            val slots: List<BookMeta?> = books + if (books.size % perShelf != 0) listOf(null) else emptyList()   // null — the "soon" slot
            val shelves = slots.chunked(perShelf)
            Column {
                shelves.forEachIndexed { i, row ->
                    Shelf(row, plant = i == shelves.lastIndex && row.size < perShelf, last = i == shelves.lastIndex) { b ->
                        if (b == null) SoonBook(w) else Tome(b, stats[b.id], marks[b.id], w) { open(b) }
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

/** A book's spine: its colour, two bands, the title (read from the bottom up) and how much is solved; its mark (⭐ / 🚫)
 *  at the top corner — switched off, the spine faded (the site's .book.bm-off). */
@Composable
private fun Tome(b: BookMeta, st: Progress.BookStats?, mark: String?, w: Words, onClick: () -> Unit) {
    val c = bookColor(b)
    val ink = inkOn(c)
    val shape = RoundedCornerShape(9.dp, 9.dp, 4.dp, 4.dp)
    val pct = if (st != null && st.n > 0) (st.solved * 100.0 / st.n).roundToInt() else null
    Box(Modifier.size(50.dp, 178.dp)) {
        Box(
            Modifier.fillMaxSize().alpha(if (mark == "off") 0.55f else 1f).clip(shape).background(c)
                .drawBehind { drawRect(Color(0x21000000), topLeft = Offset(size.width - 9.dp.toPx(), 0f)) }   // the spine's shade
                .border(3.dp, Ink, shape)
                .clickable(onClick = onClick)
                .semantics { contentDescription = bookAria(w, b, st, mark) },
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
        // the mark — not faded, on the top corner
        mark?.let { Text(BOOK_MARK.getValue(it), fontSize = 16.sp, modifier = Modifier.align(Alignment.TopEnd).offset(x = 6.dp, y = (-6).dp)) }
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
