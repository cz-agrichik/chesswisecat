package com.wisecatchess.app

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import com.wisecatchess.core.Chess
import com.wisecatchess.core.Config
import com.wisecatchess.core.Drill
import com.wisecatchess.core.DrillCard
import com.wisecatchess.core.DrillSession
import com.wisecatchess.core.Move
import com.wisecatchess.core.Lesson
import com.wisecatchess.core.Player
import com.wisecatchess.core.Position
import com.wisecatchess.core.Progress
import com.wisecatchess.core.Puzzle
import com.wisecatchess.core.PuzzleSession
import com.wisecatchess.core.Recorded
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch


private enum class Phase { INTRO, PLAYER, OPPONENT, PAUSED, DONE, REPLAY }

/**
 * One puzzle on the screen: the session (the rules) + what the screen shows, as state. The board's taps
 * come to [tap], which reads everything from here when it is called — no copies kept by the screen.
 * Timing as on the site: the opponent's first move after 900 ms, the reply 800 ms after a right move,
 * the think-pause k × pauseSec after the k-th mistake; after the last try the green arrows lead.
 */
private class PuzzleGame(val puzzle: Puzzle, val bookId: String, val player: Player, val w: Words, val onRecorded: () -> Unit) {
    val session = PuzzleSession(puzzle)
    val tap = TapMove()
    var tick by mutableStateOf(0)                 // the session changed: draw again
    var phase by mutableStateOf(Phase.INTRO)
    var say by mutableStateOf(w.t("opponent"))
    var pauseLeft by mutableStateOf(0)
    var recorded by mutableStateOf<Recorded?>(null)
    /** How it went: "clean" | "mistakes" | "shown" (the site's kind). */
    var kind by mutableStateOf("")
    /** The think-pause now (Board's hourglass), or null. */
    var pause by mutableStateOf<Pause?>(null)
    /** The solution shown again ("Again" after the arrows — the site's replaySolution): the board shows this, not the session. */
    var replay by mutableStateOf<Position?>(null)
    var replayLast by mutableStateOf<Move?>(null)
    var replayArrow by mutableStateOf<Move?>(null)
    var replaySlide by mutableStateOf(true)
    lateinit var scope: CoroutineScope

    suspend fun intro() {
        delay(900)
        session.playFirst(); tick++
        delay(300)
        yourTurn(true)
    }

    private val active: Boolean get() = phase == Phase.PLAYER && session.childToMove

    /** Where the chosen piece can go (read in the composition: tick and selected are state). */
    fun targets(): Set<Int> {
        @Suppress("UNUSED_VARIABLE") val t = tick
        return tap.targets(session.position, active)
    }

    /** Whose pieces the finger can take now (Board.mover). */
    fun mover(): Char? { @Suppress("UNUSED_VARIABLE") val t = tick; return if (active) session.player else null }

    private fun yourTurn(first: Boolean) {
        phase = Phase.PLAYER
        say = when {
            session.guided -> w.t("guideTurn")
            first -> w.t("side", session.player.toString()) + " " + w.t("findBest")
            else -> w.t("continueTurn")
        }
    }

    private fun finish() {
        phase = Phase.DONE
        val r = Progress.record(player, puzzle, bookId, session.result)
        recorded = r
        kind = if (session.result.guided) "shown" else if (r.points == 2) "clean" else "mistakes"
        onRecorded()
        say = when {
            r.lessonDone != null -> w.t("lessonDone")
            session.result.guided -> w.t("doneShown")
            r.points == 2 -> w.t("doneClean")
            else -> w.t("doneMistakes")
        }
        // the site's fireworks a moment after the last move: not for a solution shown
        val k = kind
        if (k != "shown") scope.launch { delay(350); Fx.win(); Fx.confetti(if (k == "clean") 110 else 50); Fx.vibrate(40) }
    }

    fun onTap(sq: Int) {
        if (!active) return
        val m = tap.tap(session.position, session.player, sq) ?: return
        play(m)
    }

    /** The promoted piece chosen (null — the choice closed: nothing happens, as on the site). */
    fun onPromo(m: Move?) {
        val mv = tap.picked(m) ?: return
        if (active) play(mv)
    }

    private fun play(m: Move) {
        when (session.attempt(m)) {
            PuzzleSession.Result.CORRECT -> {
                if (!session.guided) { say = w.t("correct"); Fx.good() }
                phase = Phase.OPPONENT
                scope.launch {
                    delay(800)
                    session.opponentReply(); tick++
                    if (session.solved) { finish(); return@launch }
                    delay(250)
                    yourTurn(false)
                }
            }
            PuzzleSession.Result.SOLVED -> finish()
            PuzzleSession.Result.GUIDE_WRONG -> { tap.reject(m); say = w.t("guideWrong"); Fx.vibrate(40) }
            PuzzleSession.Result.GUIDED -> {
                tap.reject(m); say = w.t("guided"); Fx.bad(); Fx.vibrate(90)
                phase = Phase.OPPONENT
                scope.launch { delay(900); yourTurn(true) }
            }
            PuzzleSession.Result.WRONG -> {
                tap.reject(m); say = w.t("wrong", session.left); Fx.bad(); Fx.vibrate(90)
                val sec = session.mistakes * player.pauseSec
                if (sec > 0) {
                    phase = Phase.PAUSED
                    pause = Pause(sec * 1000L)
                    scope.launch {
                        for (s in sec downTo 1) { pauseLeft = s; delay(1000) }
                        pauseLeft = 0; pause = null
                        if (phase == Phase.PAUSED) phase = Phase.PLAYER
                    }
                }
            }
        }
        tick++
    }

    /** The site's replaySolution: from the position after the opponent's first move, the whole stored line again by
     *  itself — the child's moves first shown by the arrow (1.1 s), the opponent's after 0.9 s; then the sheet again. */
    fun replaySolution() {
        if (phase != Phase.DONE) return
        val start = Chess.findMove(session.start, puzzle.moves[0])?.let { it to Chess.make(session.start, it) } ?: return
        phase = Phase.REPLAY
        say = w.t("replay")
        scope.launch {
            var pos = start.second
            replaySlide = false; replayArrow = null; replayLast = start.first; replay = pos
            delay(600)
            for (i in 1 until puzzle.moves.size) {
                val m = Chess.findMove(pos, puzzle.moves[i]) ?: break
                if (i % 2 == 1) { replayArrow = m; delay(1100); replayArrow = null }
                pos = Chess.make(pos, m)
                replaySlide = true; replayLast = m; replay = pos
                delay(if (i % 2 == 1) 750 else 900)
            }
            delay(400)
            phase = Phase.DONE
            say = w.t("replayDone")
        }
    }
}

/** What a lesson gives next: a puzzle (and its book) or an opening card. */
sealed interface LessonItem {
    data class Z(val puzzle: Puzzle, val bookId: String) : LessonItem
    data class Card(val card: DrillCard) : LessonItem
}

/**
 * One opening card on the screen (the site's DrillController in app/play.js): the way from the opening's start —
 * the opponent's moves and our well-known ones by themselves, the learned ones asked; then the target move (by the
 * arrow the first time, by heart after). A mistake: the think-pause, then the arrow.
 */
private class DrillGame(val card: DrillCard, val player: Player, val drill: Drill, val w: Words, val onRecorded: () -> Unit) {
    val session = DrillSession(card, player, drill, Edition.adult)
    val tap = TapMove()
    var tick by mutableStateOf(0)
    var phase by mutableStateOf(Phase.INTRO)
    var say by mutableStateOf("")
    var pauseLeft by mutableStateOf(0)
    var blink by mutableStateOf(false)
    var pause by mutableStateOf<Pause?>(null)
    var recorded by mutableStateOf<Progress.DrillRecorded?>(null)
    var kind by mutableStateOf("")
    lateinit var scope: CoroutineScope
    private val name = card.g.meta.name(w.lang)

    val arrow: Move? get() { @Suppress("UNUSED_VARIABLE") val t = tick; return if (phase == Phase.PLAYER && session.arrow) session.node.move else null }

    suspend fun start() {
        say = w.t(if (session.hasWay) "drillWay" else "drillIntro", name)
        delay(500)
        next()
    }

    private suspend fun next() {
        while (true) {
            when (val st = session.next()) {
                is DrillSession.Step.Auto -> {
                    phase = Phase.OPPONENT; tick++
                    delay(if (!st.ours) 450 else if (st.fast) (380 / Config.DRILL_FAST_SPEED).toLong() else 380)
                }
                DrillSession.Step.RouteTurn -> { phase = Phase.PLAYER; say = w.t("drillRoute"); tick++; return }
                is DrillSession.Step.Reached -> {
                    tick++
                    if (st.point) { say = w.t("drillReached"); Fx.win(); Fx.confetti(70); delay(900) }
                    phase = Phase.PLAYER
                    say = if (session.arrow) w.t("drillArrow", name) else w.t("drillPlay", name)
                    return
                }
            }
        }
    }

    /** Whose pieces the finger can take now (Board.mover). */
    fun mover(): Char? = if (phase == Phase.PLAYER) session.player else null

    fun onTap(sq: Int) {
        if (phase != Phase.PLAYER) return
        val m = tap.tap(session.position, session.player, sq) ?: return
        play(m)
    }

    fun onPromo(m: Move?) {
        val mv = tap.picked(m) ?: return
        if (phase == Phase.PLAYER) play(mv)
    }

    private fun play(m: Move) {
        when (val r = session.attempt(m)) {
            DrillSession.Result.RouteOk -> {
                say = w.t("correct"); phase = Phase.OPPONENT; Fx.good()
                scope.launch { delay(450); next() }
            }
            DrillSession.Result.Alt -> {
                tap.reject(m); say = w.t("opAlt"); phase = Phase.PAUSED; blink = true; Fx.good()
                scope.launch { delay(1000); blink = false; phase = Phase.PLAYER; say = w.t("guideTurn") }
            }
            is DrillSession.Result.Wrong -> {
                tap.reject(m); say = w.t(if (r.route) "drillWrongRoute" else "drillWrong"); Fx.bad(); Fx.vibrate(90)
                val sec = player.pauseSec
                if (sec > 0) {
                    phase = Phase.PAUSED
                    pause = Pause(sec * 1000L)
                    scope.launch {
                        for (s in sec downTo 1) { pauseLeft = s; delay(1000) }
                        pauseLeft = 0; pause = null
                        if (phase == Phase.PAUSED) { phase = Phase.PLAYER; say = w.t("guideTurn") }
                    }
                } else say = w.t("guideTurn")
            }
            is DrillSession.Result.Done -> {
                phase = Phase.OPPONENT
                scope.launch { delay(450); finish(r.result) }
            }
        }
        tick++
    }

    private fun finish(d: Progress.DrillResult) {
        val rec = Progress.recordDrill(player, drill, card, d)
        onRecorded()
        kind = d.kind; recorded = rec; phase = Phase.DONE
        // fireworks only for points; meeting a new move (no points) — just the Cat's kind words
        if (rec.points > 0) { Fx.win(); Fx.confetti(if (rec.learned) 110 else 60); Fx.vibrate(40) }
        else if (d.kind == "shown") Fx.good()
        say = when {
            rec.lessonDone != null -> w.t("lessonDone")
            rec.routeFail -> w.t("drillRouteFail")
            rec.learned -> w.t("drillLearned")
            d.kind == "shown" -> w.t("drillShown")
            d.kind == "wrong" -> w.t("drillAfterWrong")
            else -> w.t("drillGood")
        }
    }
}

/**
 * A lesson as on the site: puzzles — the opponent's first move, 3 tries (❤️), a think-pause after a mistake,
 * the green arrows after the last try, points 2 / 1 / 0, the rating; and, with the player's share, opening cards.
 * next() — what comes next (a puzzle picked by the rating, or an opening card). ✕ (and the phone's Back) asks first,
 * as on the site («Выйти? Очки урока сохранятся»). The card that completes the lesson offers "Lesson summary" →
 * onLessonDone(the lesson) — the site's results screen.
 */
@Composable
fun PuzzleScreen(
    title: String,
    player: Player,
    drill: Drill,
    next: () -> LessonItem?,
    onRecorded: () -> Unit,
    onLessonDone: (Lesson) -> Unit,
    onBack: () -> Unit,
) {
    val w = LocalWords.current
    var current by remember { mutableStateOf(next()) }
    var round by remember { mutableStateOf(0) }     // a new game each time, even if the same puzzle comes again
    var quitting by remember { mutableStateOf(false) }
    val item = current
    val goNext: () -> Unit = { current = next(); round++ }
    val quit: () -> Unit = { if (item == null) onBack() else quitting = true }
    BackHandler(onBack = quit)
    Box(Modifier.fillMaxSize()) {
        when (item) {
            null -> Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                LessonHeader(player, w, title, quit)
                Text(w.t("noPuzzles"), color = Ink, modifier = Modifier.padding(24.dp))
            }
            is LessonItem.Z -> {
                val game = remember(round) { PuzzleGame(item.puzzle, item.bookId, player, w, onRecorded) }
                LaunchedEffect(game) { coroutineScope { game.scope = this; game.intro(); awaitCancellation() } }
                PuzzleBody(game, player, w, title, quit, goNext, onLessonDone)
            }
            is LessonItem.Card -> {
                val game = remember(round) { DrillGame(item.card, player, drill, w, onRecorded) }
                LaunchedEffect(game) { coroutineScope { game.scope = this; game.start(); awaitCancellation() } }
                DrillBody(game, player, w, title, quit, goNext, onLessonDone)
            }
        }
    }
    if (quitting) ConfirmDialog(w.t("quitConfirm"), yes = w.t("quit"), no = w.t("stay"),
        onYes = { quitting = false; onBack() }, onNo = { quitting = false })
}

/** The top of a lesson, as on the site's play screen: ✕, the player, "Lesson 3 ⭐ 12 / 40" with its bar, the tries left;
 *  under it — the book (or "All books"). Drawn inside the bodies: they redraw when the points change. */
@Composable
private fun ColumnScope.LessonHeader(player: Player, w: Words, title: String, onBack: () -> Unit, tries: Int = 0, left: Int = 0) {
    val lesson = Progress.lessonOf(player)
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        IconBtn("✕", onClick = onBack, description = w.t("quit"))
        AvatarCircle(player.avatar, 44.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("${w.t("lessonN", lesson.num)}  ${w.t("ofGoal", lesson.pts, Config.LESSON_GOAL)}", color = Ink,
                fontWeight = FontWeight.ExtraBold, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            ChunkyBar(lesson.pts.toFloat() / Config.LESSON_GOAL, Modifier.fillMaxWidth(), height = 12.dp)
        }
        if (tries > 0) Text((0 until tries).joinToString("") { if (it < left) "❤️" else "🤍" }, fontSize = 18.sp)
    }
    if (title.isNotEmpty()) Text(title, color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
}

@Composable
private fun PuzzleBody(game: PuzzleGame, player: Player, w: Words, title: String, onBack: () -> Unit, onNext: () -> Unit, onLessonDone: (Lesson) -> Unit) {
    val tick = game.tick                     // read: redraw when the session changes
    val s = game.session
    PlayLayout(
        header = { LessonHeader(player, w, title, onBack, tries = s.tries, left = s.left) },
        cat = { CatSays(game.say, minHeight = 64.dp) },
        board = {
            val replay = game.replay
            Board(
                position = replay ?: s.position,
                flip = s.player == 'b',
                selected = game.tap.selected,
                targets = game.targets(),
                lastMove = if (replay != null) game.replayLast else s.lastMove,
                arrow = if (replay != null) game.replayArrow else if (tick >= 0) s.arrow else null,
                arrowColor = ArrowGreen,
                dimmed = game.phase == Phase.PAUSED,
                onTap = game::onTap,
                slideLast = replay == null || game.replaySlide,
                mover = game.mover(),
                promo = game.tap.promo,
                onPromo = game::onPromo,
                rejected = game.tap.rejected,
                pause = game.pause,
            )
        },
        below = {
            val rec = game.recorded
            if (game.phase == Phase.DONE && rec != null) {
                // the site's sheet: stars (or a sprout), the rating and its change; "Lesson summary" when the lesson is done
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    Text(if (game.kind != "shown") "⭐".repeat(rec.points) else "🌱", fontSize = 28.sp)
                    Text(w.t("rating"), color = Muted, fontSize = 13.sp)
                    Text("${rec.rating}", color = Ink, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold)
                    Text(signed(rec.delta), color = deltaColor(rec.delta), fontSize = 16.sp, fontWeight = FontWeight.ExtraBold)
                }
                val done = rec.lessonDone
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    // the solution was shown: "Again" plays it once more by itself (the site's replay)
                    if (game.kind == "shown") ChunkyButton(onClick = game::replaySolution, bg = Paper, modifier = Modifier.weight(1f)) {
                        Text(w.t("again"), color = Ink, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                    }
                    ChunkyButton(onClick = { if (done != null) onLessonDone(done) else onNext() }, modifier = Modifier.weight(1f)) {
                        Text(w.t(if (done != null) "lessonSummary" else if (game.kind == "shown") "next" else "nextPuzzle"), color = Ink, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                    }
                }
            }
        },
    )
}

@Composable
private fun DrillBody(game: DrillGame, player: Player, w: Words, title: String, onBack: () -> Unit, onNext: () -> Unit, onLessonDone: (Lesson) -> Unit) {
    @Suppress("UNUSED_VARIABLE") val tick = game.tick
    val s = game.session
    PlayLayout(
        header = { LessonHeader(player, w, title, onBack) },
        cat = { CatSays(game.say, minHeight = 64.dp) },
        board = {
            Board(
                position = s.position,
                flip = s.player == 'b',
                selected = game.tap.selected,
                targets = game.tap.targets(s.position, game.phase == Phase.PLAYER),
                lastMove = s.lastMove,
                arrow = game.arrow,
                arrowColor = ArrowGreen,
                dimmed = game.phase == Phase.PAUSED && !game.blink,
                onTap = game::onTap,
                tint = if (game.blink) GoodTint else null,
                mover = game.mover(),
                promo = game.tap.promo,
                onPromo = game::onPromo,
                rejected = game.tap.rejected,
                pause = game.pause,
            )
        },
        below = {
            val rec = game.recorded
            if (game.phase == Phase.DONE && rec != null) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    Text(if (rec.points > 0) "⭐".repeat(rec.points) else if (game.kind == "shown") "🤝" else "🌱", fontSize = 28.sp)
                    if (!rec.routeFail) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(w.t("drillLevel"), color = Muted, fontSize = 13.sp)
                        LevelMark(rec.level, w)
                    }
                }
                val done = rec.lessonDone
                ChunkyButton(onClick = { if (done != null) onLessonDone(done) else onNext() }, modifier = Modifier.fillMaxWidth()) {
                    Text(w.t(if (done != null) "lessonSummary" else "next"), color = Ink, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                }
            }
        },
    )
}

/** A move's level after a card: dots while it is being learned, then its colour (learned / for sure / perfectly). */
@Composable
private fun LevelMark(lv: Int, w: Words) {
    if (lv < Config.DRILL_MAX_LEVEL) {
        Text("●".repeat(lv) + "○".repeat(Config.DRILL_MAX_LEVEL - lv), color = Ink, fontSize = 18.sp, fontWeight = FontWeight.Bold)
        return
    }
    val (cls, key) = when {
        lv >= Config.DRILL_DARK_LEVEL -> "lv7" to "opLv7"
        lv > Config.DRILL_GREEN_LEVEL -> "lv6" to "opLv5"
        lv >= Config.DRILL_GREEN_LEVEL -> "lv5" to "opLv5"
        else -> "lv3" to "opLv3"
    }
    LvChip(cls, w.t(key))
}
