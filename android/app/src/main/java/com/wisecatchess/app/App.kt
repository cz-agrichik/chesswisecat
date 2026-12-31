package com.wisecatchess.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.wisecatchess.core.BookMeta
import com.wisecatchess.core.Content
import com.wisecatchess.core.ContentStore
import com.wisecatchess.core.Drill
import com.wisecatchess.core.Family
import com.wisecatchess.core.FamilyStore
import com.wisecatchess.core.Lesson
import com.wisecatchess.core.Mistakes
import com.wisecatchess.core.OpeningBook
import com.wisecatchess.core.Player
import com.wisecatchess.core.PuzzlePicker
import com.wisecatchess.core.SyncResult
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

/** The content and what is built from it once: the openings as trees, the opening cards. */
class Lib(val content: Content) {
    val book = OpeningBook(content)
    /** The opening cards in lessons: only this build's openings (the children's or the grown-up ones). */
    val drill = Drill(book).also { it.only = Edition.openingsKind }
}

/** note — an app-only word key (Words.app): offline, the app is too old. */
private sealed interface Screen {
    data class Loading(val progress: Float) : Screen
    data class Error(val message: String) : Screen
    sealed interface Ready : Screen { val lib: Lib; val note: String? }
    /** The home screen (HomeScreen; the name is older than the site's tiles). */
    data class Shelf(override val lib: Lib, override val note: String?) : Ready
    /** The bookcase (BooksScreen — the site's 'shelf' screen, a tile on the home screen). */
    data class Books(override val lib: Lib, override val note: String?) : Ready
    /** book — null: all the books together (the "Solve" button). */
    data class Solve(override val lib: Lib, override val note: String?, val book: BookMeta?) : Ready
    data class Players(override val lib: Lib, override val note: String?) : Ready
    data class Book(override val lib: Lib, override val note: String?, val book: BookMeta) : Ready
    data class History(override val lib: Lib, override val note: String?) : Ready
    /** kind — "kids" | "adult": the build's (Edition.openingsKind). */
    data class Openings(override val lib: Lib, override val note: String?, val kind: String) : Ready
    data class OpeningRun(override val lib: Lib, override val note: String?, val id: String, val kind: String) : Ready
    /** «How it works» (Tutorial.kt), from ❓ on the shelf. */
    data class Tutorial(override val lib: Lib, override val note: String?) : Ready
    /** «Игры с Майей» (GamesScreen.kt): the list, a game against Maia, a game looked through. */
    data class Games(override val lib: Lib, override val note: String?) : Ready
    data class Game(override val lib: Lib, override val note: String?, val id: String) : Ready
    /** from — where ✕ goes: "games" — the games' list, "history" — the history it was opened from, "analysis" —
     *  «Анализ партии» (a game opened there). */
    data class GameView(override val lib: Lib, override val note: String?, val id: String, val from: String = "games") : Ready
    /** «Анализ партии» (ImportsScreen.kt): games from elsewhere (a PGN), looked through in GameView. */
    data class Analysis(override val lib: Lib, override val note: String?) : Ready
    /** «Ошибки» (MistakesScreen.kt): the page, a theme's volume; playing them (theme null — all). */
    data class MistakeBook(override val lib: Lib, override val note: String?) : Ready
    data class MistakeTheme(override val lib: Lib, override val note: String?, val theme: Int) : Ready
    data class MistakesPlay(override val lib: Lib, override val note: String?, val theme: Int?) : Ready
    /** The end of a lesson (the site's results screen); book — where "Next lesson" goes (null — all the books). */
    data class Results(override val lib: Lib, override val note: String?, val lesson: Lesson, val book: BookMeta?) : Ready
}

/** The shelf, or the players' form when there is nobody yet. */
private fun homeFor(family: Family, lib: Lib, note: String?): Screen =
    if (family.players.isEmpty()) Screen.Players(lib, note) else Screen.Shelf(lib, note)

/** The content from the site (data/) — the Cat and a bar while it comes; then the players' form (first start)
 *  or the shelf; "Solve" and a book open a lesson (PuzzleScreen), the openings — OpeningsScreen. */
@Composable
fun App(store: ContentStore, players: FamilyStore) {
    var screen by remember { mutableStateOf<Screen>(Screen.Loading(0f)) }
    val ctx = LocalContext.current
    val family = remember { players.load().also { Sync.attach(it) } }
    var saved by remember { mutableStateOf(0) }   // progress saved / players changed: the screens show the new numbers
    val save: () -> Unit = { players.save(family); Sync.changed(); saved++ }
    // the account (Sync.kt): a change goes there a moment after the last one — while this phone is the main device
    LaunchedEffect(saved) {
        if (saved > 0 && Sync.pending) { delay(2500); Sync.push(ctx, family) }
    }
    var attempt by remember { mutableStateOf(0) }
    LaunchedEffect(attempt) {
        screen = Screen.Loading(0f)
        val r = withContext(Dispatchers.IO) { store.sync { p -> screen = Screen.Loading(p) } }
        val content = when (r) {
            is SyncResult.Updated -> r.content
            is SyncResult.Offline -> r.content
            is SyncResult.AppTooOld -> r.content
            is SyncResult.Failed -> null
        }
        if (content == null) { screen = Screen.Error((r as? SyncResult.Failed)?.error ?: ""); return@LaunchedEffect }
        val lib = Lib(content)
        // old opening progress (levels per opening) → per move, now that the openings are here (the site does the same)
        val old = family.players.any { it.drill.lv != null }
        withContext(Dispatchers.Default) { family.players.forEach { lib.drill.migrate(it) } }
        if (old) save()
        screen = homeFor(family, lib, when (r) { is SyncResult.Offline -> "offline"; is SyncResult.AppTooOld -> "appTooOld"; else -> null })
        // still the main device of the account? (not — stale: the question over the screens); what waits — written
        Sync.check(ctx, family)
    }
    @Suppress("UNUSED_EXPRESSION") saved
    val words = Words.of(family.current)     // the chosen player's language and gender
    WiseCatTheme { CompositionLocalProvider(LocalWords provides words) { Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize().background(Sky).systemBarsPadding()) {
        // the analysis going in the background: seen from every screen but its own (its list, its game's view)
        (screen as? Screen.Ready)?.let { sr -> family.current?.let { pl -> AnalysisBar(sr, pl) { screen = it } } }
        Box(Modifier.fillMaxWidth().weight(1f)) {
            val s = screen
            if (s is Screen.Loading) { Loading(s.progress); return@Box }
            if (s is Screen.Error) { Failed(s.message) { attempt++ }; return@Box }
            s as Screen.Ready
            val lib = s.lib; val note = s.note
            // another device became the main one of the account (Sync.kt; the site's sticky dialog): nothing is
            // written from here, the fresh progress is there — over every screen: load it, then home (the screens
            // hold the old players)
            if (Sync.stale != null) StaleDialog(family) { save(); screen = homeFor(family, lib, note) }
            if (Sync.goneNotice) GoneDialog()   // the account was deleted on another device: signed out here
            if (s is Screen.Players) {
                PlayersScreen(family, saved, lib.content.index.books.map { it.id }, onChanged = save, onDone = { screen = homeFor(family, lib, note) })
                return@Box
            }
            val player = family.current
            if (player == null) { LaunchedEffect(Unit) { screen = Screen.Players(lib, note) }; return@Box }
            val shelf = { screen = Screen.Shelf(lib, note) }
            val toPlayers = { screen = Screen.Players(lib, note) }   // the player on a page's top bar (PageBar)
            // the language chosen on the walkthrough's first page — the player's, as in the form
            val setLang: (String) -> Unit = { l -> player.lang = l; player.updatedAt = System.currentTimeMillis(); save() }
            when (s) {
                // a player's first shelf on this phone: «How it works» first (once; then from ❓)
                is Screen.Shelf -> if (!Tutorial.seen(player.id)) TutorialScreen(player, onLang = setLang, onDone = { Tutorial.markSeen(player.id) })
                else HomeScreen(
                    lib.content, note, player, saved,
                    players = { screen = Screen.Players(lib, note) },
                    history = { screen = Screen.History(lib, note) },
                    shelf = { screen = Screen.Books(lib, note) },
                    openings = { kind -> screen = Screen.Openings(lib, note, kind) },
                    solve = { screen = Screen.Solve(lib, note, null) },
                    help = { screen = Screen.Tutorial(lib, note) },
                    games = { screen = Screen.Games(lib, note) },
                    mistakes = { screen = Screen.MistakeBook(lib, note) },
                    analysis = { screen = Screen.Analysis(lib, note) },
                )
                is Screen.Books -> BooksScreen(lib.content, player, saved, book = { b -> screen = Screen.Book(lib, note, b) }, onBack = shelf, onPlayers = toPlayers)
                is Screen.Tutorial -> TutorialScreen(player, onLang = setLang, onDone = { Tutorial.markSeen(player.id); shelf() })
                is Screen.Book -> BookScreen(
                    s.book, lib.content.index.books.indexOf(s.book), lib.content.puzzles(s.book.id), player,
                    moreCount = { PuzzlePicker.moreCount(lib.content.index.books.map { it.id }, player) },
                    onChanged = save,
                    onSolve = { screen = Screen.Solve(lib, note, s.book) },
                    onBack = { screen = Screen.Books(lib, note) },
                    onHome = shelf, onPlayers = toPlayers,
                )
                is Screen.History -> HistoryScreen(player, lib.content, onBack = shelf, onPlayers = toPlayers, onGames = { screen = Screen.Games(lib, note) },
                    onView = { id -> screen = Screen.GameView(lib, note, id, from = "history") })
                is Screen.Games -> GamesScreen(player, saved, onChanged = save,
                    onPlay = { id -> screen = Screen.Game(lib, note, id) },
                    onView = { id -> screen = Screen.GameView(lib, note, id) },
                    onBack = shelf, onPlayers = toPlayers)
                is Screen.Game -> GameScreen(player, s.id, onChanged = save,
                    onList = { screen = Screen.Games(lib, note) },
                    onAgain = { id -> screen = Screen.Game(lib, note, id) })
                is Screen.GameView -> GameViewScreen(player, s.id, onChanged = save,
                    onBack = { screen = when (s.from) { "history" -> Screen.History(lib, note); "analysis" -> Screen.Analysis(lib, note); else -> Screen.Games(lib, note) } },
                    onMine = { id -> screen = Screen.GameView(lib, note, id) })   // «В мои игры»: now one of «Мои игры»
                is Screen.Analysis -> AnalysisPageScreen(player, onChanged = save,
                    onView = { id -> screen = Screen.GameView(lib, note, id, from = "analysis") },
                    onBack = shelf, onPlayers = toPlayers)
                is Screen.MistakeBook -> MistakesScreen(player, saved, onChanged = save,
                    onTheme = { th -> screen = Screen.MistakeTheme(lib, note, th) },
                    onPlayAll = { screen = Screen.MistakesPlay(lib, note, null) },
                    onBack = shelf, onPlayers = toPlayers)
                is Screen.MistakeTheme -> MistakeThemeScreen(player, s.theme, onChanged = save,
                    onPlay = { screen = Screen.MistakesPlay(lib, note, s.theme) },
                    onBack = { screen = Screen.MistakeBook(lib, note) }, onHome = shelf, onPlayers = toPlayers)
                is Screen.MistakesPlay -> {
                    // one after another at random by weight, never the one just played (the site's pick)
                    val last = remember(s) { arrayOfNulls<String>(1) }
                    PuzzleScreen(
                        title = s.theme?.let { words.map("mkThemes")[it.toString()] } ?: words.t("mkSection"),
                        player = player,
                        drill = lib.drill,
                        next = { Mistakes.pick(Mistakes.items(player, s.theme), last[0])?.let { last[0] = it.id; LessonItem.Mistake(it) } },
                        onRecorded = save,
                        onLessonDone = { l -> screen = Screen.Results(lib, note, l, null) },
                        onBack = { screen = s.theme?.let { Screen.MistakeTheme(lib, note, it) } ?: Screen.MistakeBook(lib, note) },
                    )
                }
                is Screen.Openings -> OpeningsScreen(
                    lib, player, Edition.openingsKind, saved,
                    onChanged = save,
                    onRun = { id -> screen = Screen.OpeningRun(lib, note, id, s.kind) },
                    onBack = shelf, onPlayers = toPlayers,
                )
                is Screen.OpeningRun -> {
                    val g = remember(s.id) { lib.book.get(s.id) }
                    if (g == null) { LaunchedEffect(Unit) { screen = Screen.Openings(lib, note, s.kind) }; return@Box }
                    OpeningRunScreen(g, player, onRecorded = save,
                        onLessonDone = { l -> screen = Screen.Results(lib, note, l, null) },
                        onBack = { screen = Screen.Openings(lib, note, s.kind) })
                }
                is Screen.Solve -> {
                    val content = lib.content
                    // the pool: the book's puzzles, or all the books' (a puzzle in two books — once)
                    val pool = remember(s.book) {
                        val books = if (s.book != null) listOf(s.book) else content.index.books
                        val seen = HashSet<String>()
                        books.flatMap { b -> content.puzzles(b.id).filter { seen.add(it.id) }.map { it to b.id } }
                    }
                    val bookOf = remember(pool) { pool.associate { (z, b) -> z.id to b } }
                    val puzzles = remember(pool) { pool.map { it.first } }
                    // «Решать»: each book with its puzzles — the lesson picks by the player's ⭐ / 🚫 (PuzzlePicker.pickLesson)
                    val books = remember(s.book) { if (s.book != null) emptyList() else content.index.books.map { it.id to content.puzzles(it.id) } }
                    PuzzleScreen(
                        title = s.book?.title(words.lang) ?: (words.map("books")["all"] ?: ""),
                        player = player,
                        drill = lib.drill,
                        next = {
                            // an opening card or a mistake of the child's own with the player's shares — only in «Решать»
                            // (all the books): a book picked on the shelf gives its own puzzles only (the site's v114)
                            if (s.book == null) lessonCard(lib, player) ?: PuzzlePicker.pickLesson(books, player)?.let { (z, b) -> LessonItem.Z(z, b) }
                            else PuzzlePicker.pickNext(puzzles, player)?.let { LessonItem.Z(it, bookOf.getValue(it.id)) }
                        },
                        onRecorded = save,
                        onLessonDone = { l -> screen = Screen.Results(lib, note, l, s.book) },
                        onBack = { screen = s.book?.let { Screen.Book(lib, note, it) } ?: Screen.Shelf(lib, note) },
                    )
                }
                is Screen.Results -> ResultsScreen(s.lesson, onShelf = shelf, onNext = { screen = Screen.Solve(lib, note, s.book) })
                is Screen.Players -> {}
            }
        }
        }
        // the site's confetti, over every screen
        ConfettiLayer()
    } } }
}

/** The strip of the analysis going (AnalysisStrip) — not on its own places: the run's list, the view of the game going;
 *  tapped — there. */
@Composable
private fun AnalysisBar(s: Screen.Ready, player: Player, go: (Screen) -> Unit) {
    val r = GameAnalysis.run ?: return
    val here = when (s) {
        is Screen.Games -> !r.imp
        is Screen.Analysis -> r.imp
        is Screen.GameView -> s.id == GameAnalysis.counting
        is Screen.Players -> true
        else -> false
    }
    if (here) return
    AnalysisStrip(player) { run, id ->
        go(if (run.one && id != null) Screen.GameView(s.lib, s.note, id, from = if (run.imp) "analysis" else "games")
            else if (run.imp) Screen.Analysis(s.lib, s.note) else Screen.Games(s.lib, s.note))
    }
}

/** «Решать»: the next card that is not a puzzle (the site's play.js loadPuzzle), or null — a puzzle. No mistakes'
 *  share — as before: an opening card by its share (Drill.maybe). With it — the kind by both shares (Mistakes.lessonKind);
 *  a mistake with none to play — an opening card when the two shares leave no puzzles (100 % or more together). */
private fun lessonCard(lib: Lib, p: com.wisecatchess.core.Player): LessonItem? {
    if (p.mistakeShare <= 0) return lib.drill.maybe(p, Edition.adult)?.let { LessonItem.Card(it) }
    return when (Mistakes.lessonKind(p)) {
        "mistake" -> Mistakes.pick(Mistakes.items(p), Mistakes.lastInLesson)?.let { Mistakes.lastInLesson = it.id; LessonItem.Mistake(it) }
            ?: if (p.openingShare + p.mistakeShare >= 100) lib.drill.pick(p, Edition.adult)?.let { LessonItem.Card(it) } else null
        "opening" -> lib.drill.pick(p, Edition.adult)?.let { LessonItem.Card(it) }
        else -> null
    }
}

@Composable
private fun Loading(progress: Float) {
    Column(Modifier.fillMaxSize().padding(32.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
        CatImage(140.dp)
        Spacer(Modifier.height(24.dp))
        ChunkyBar(progress, Modifier.width(260.dp), height = 16.dp)
    }
}

@Composable
private fun Failed(message: String, retry: () -> Unit) {
    val w = LocalWords.current
    Column(Modifier.fillMaxSize().padding(32.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
        CatImage(140.dp)
        Text(if (message.isEmpty()) w.app("updateApp") else w.t("loadFailed"), color = Ink, fontSize = 18.sp,
            fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 16.dp))
        if (message.isNotEmpty()) Text(message, color = Ink.copy(alpha = 0.6f), fontSize = 12.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 8.dp))
        ChunkyButton(onClick = retry, modifier = Modifier.padding(top = 20.dp)) { Text(w.t("tryAgain"), color = Ink, fontWeight = FontWeight.Bold) }
    }
}
