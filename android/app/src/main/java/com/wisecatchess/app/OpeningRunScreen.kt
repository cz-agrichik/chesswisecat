package com.wisecatchess.app

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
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
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.wisecatchess.core.Config
import com.wisecatchess.core.Game
import com.wisecatchess.core.Lesson
import com.wisecatchess.core.Move
import com.wisecatchess.core.Node
import com.wisecatchess.core.OpeningRun
import com.wisecatchess.core.Player
import com.wisecatchess.core.Progress
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private enum class RunPhase { INTRO, PLAYER, OPPONENT, PAUSED, BETWEEN, DONE }

/**
 * Going through a whole opening on the screen: OpeningRun (the rules) + what is shown, as state. Timing as on the
 * site's OpeningController: before a new line the moves are taken back one by one to the fork and played forward
 * to where it starts; the opponent answers after 380 ms, a right move is followed after 700 ms; another good move
 * blinks green for a second, then the arrow; a mistake costs a life and a think-pause.
 */
private class RunGame(val game: Game, val player: Player, val w: Words, val onRecorded: () -> Unit) {
    val run = OpeningRun(game)
    val tap = TapMove()
    var node by mutableStateOf<Node>(game.root)          // what the board shows
    var last by mutableStateOf<Move?>(null)
    var slide by mutableStateOf(true)
    var phase by mutableStateOf(RunPhase.INTRO)
    var say by mutableStateOf("")
    var lives by mutableStateOf(run.lives)
    var done by mutableStateOf(0)
    var blink by mutableStateOf(false)
    var pauseLeft by mutableStateOf(0)
    var pause by mutableStateOf<Pause?>(null)
    var result by mutableStateOf<Pair<OpeningRun.Total, Progress.OpeningRecorded>?>(null)
    lateinit var scope: CoroutineScope
    private val name = game.meta.name(w.lang)

    private fun show(n: Node, animate: Boolean = true) { node = n; last = n.move; slide = animate }

    /** The arrow: the move the run wants, once it is the child's turn and the arrow leads. */
    val arrow: Move? get() = if (phase == RunPhase.PLAYER && run.guide) run.node?.move else null

    suspend fun start() = startLine(0)

    private suspend fun startLine(k: Int) {
        phase = RunPhase.INTRO
        val prev = if (k > 0) run.lines[k - 1] else null
        val line = run.lines[k]
        run.startLine(k)
        say = if (k == 0) w.tv("opStart", game.player.toString(), name) else w.t("opNextLine")
        if (prev == null) {
            show(game.root, false); last = null
            // a chapter that continues another one: its first moves are played by themselves
            val intro = ArrayList<Node>(); var n: Node? = game.start
            while (n?.parent != null) { intro.add(0, n); n = n.parent }
            if (intro.isNotEmpty()) delay(600)
            for (x in intro) { show(x); delay(420) }
            delay(if (intro.isNotEmpty()) 700 else 800)
        } else {
            // take the moves back to where the two lines part, then forward to where the new line starts
            var common = 0
            while (common < prev.path.size && common < line.path.size && prev.path[common] === line.path[common]) common++
            delay(900)
            var at = prev.path.size
            while (at > common) { at--; val p = prev.path[at].parent!!; node = p; last = null; Fx.move(); delay(380) }
            if (at < line.from) delay(500)
            while (at < line.from) { show(line.path[at++]); delay(380) }
            slide = false; last = if (line.from > 0) line.path[line.from - 1].move else null
            delay(900)
        }
        advance(true)
    }

    private suspend fun advance(first: Boolean) {
        while (true) {
            when (val st = run.advance()) {
                is OpeningRun.Step.Opponent -> { phase = RunPhase.OPPONENT; show(st.node); delay(380) }
                is OpeningRun.Step.YourTurn -> {
                    phase = RunPhase.PLAYER
                    if (st.guide) say = w.t("guideTurn") else if (!first) say = w.t("opYourTurn")
                    return
                }
                is OpeningRun.Step.LineDone -> {
                    phase = RunPhase.BETWEEN
                    if (!st.last) {
                        say = w.t(if (st.main) "opMainDone" else "opLineDone", st.bonus)
                        Fx.win(); Fx.confetti(if (st.main) 60 else 40)
                        delay(2600)
                        startLine(run.li + 1)
                    } else { delay(300); finish() }
                    return
                }
            }
        }
    }

    /** Whose pieces the finger can take now (Board.mover). */
    fun mover(): Char? = if (phase == RunPhase.PLAYER) game.player else null

    fun onTap(sq: Int) {
        if (phase != RunPhase.PLAYER) return
        val m = tap.tap(node.state, game.player, sq) ?: return
        play(m)
    }

    fun onPromo(m: Move?) {
        val mv = tap.picked(m) ?: return
        if (phase == RunPhase.PLAYER) play(mv)
    }

    private fun play(m: Move) {
        when (val r = run.attempt(m)) {
            is OpeningRun.Result.Right -> {
                show(r.node); done = run.done
                phase = RunPhase.OPPONENT
                say = if (r.guided) w.t("opGuided") else w.map("nag")[r.node.nag] ?: w.t("opCorrect")
                if (!r.guided) Fx.good()
                scope.launch { delay(700); advance(false) }
            }
            OpeningRun.Result.GuideWrong -> { tap.reject(m); say = w.t("guideWrong"); Fx.vibrate(40) }
            is OpeningRun.Result.Alt -> {
                tap.reject(m); say = w.t("opAlt"); Fx.good()
                phase = RunPhase.PAUSED; blink = true
                scope.launch { delay(1000); blink = false; phase = RunPhase.PLAYER; say = w.t("guideTurn") }
            }
            is OpeningRun.Result.Wrong -> {
                lives = run.lives
                say = when { r.tour -> w.t("opTour"); r.arrow -> w.t("opWrongArrow"); else -> w.t("opWrong", r.lives) }
                tap.reject(m); Fx.bad(); Fx.vibrate(90)
                val sec = player.pauseSec
                if (!r.arrow && sec > 0) {
                    phase = RunPhase.PAUSED
                    pause = Pause(sec * 1000L)
                    scope.launch {
                        for (s in sec downTo 1) { pauseLeft = s; delay(1000) }
                        pauseLeft = 0; pause = null
                        if (phase == RunPhase.PAUSED) phase = RunPhase.PLAYER
                    }
                }
            }
        }
    }

    private fun finish() {
        val t = run.total()
        val rec = Progress.recordOpening(player, game.id, t.total)
        onRecorded()
        result = t to rec
        phase = RunPhase.DONE
        say = if (rec.lessonDone != null) w.t("lessonDone") else w.t("opDone", rec.award)
        Fx.big(); Fx.confetti(if (rec.award > 0) 140 else 40)
    }
}

/** Going through a whole opening (the site's 'opening' screen): hearts, moves done, the Cat, the board, the result. */
@Composable
fun OpeningRunScreen(game: Game, player: Player, onRecorded: () -> Unit, onLessonDone: (Lesson) -> Unit, onBack: () -> Unit) {
    val w = LocalWords.current
    var round by remember { mutableStateOf(0) }
    var quitting by remember { mutableStateOf(false) }
    val g = remember(round) { RunGame(game, player, w, onRecorded) }
    LaunchedEffect(g) { coroutineScope { g.scope = this; g.start(); awaitCancellation() } }
    BackHandler { if (g.phase == RunPhase.DONE) onBack() else quitting = true }

    PlayLayout(
        header = {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                IconBtn("✕", onClick = { if (g.phase == RunPhase.DONE) onBack() else quitting = true })
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        OpeningIcon(game.meta, 24.dp, 16.sp)
                        Text(game.meta.name(w.lang), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
                    }
                    val total = g.run.total
                    Text(w.t("opMoveOf", minOf(g.done + 1, total), total), color = Muted, fontSize = 13.sp)
                    ChunkyBar(if (g.phase == RunPhase.DONE) 1f else g.done.toFloat() / maxOf(1, total), Modifier.fillMaxWidth(), color = Meadow, height = 12.dp)
                }
                Text((0 until Config.OP_LIVES).joinToString("") { if (it < g.lives) "❤️" else "🤍" }, fontSize = 15.sp)
            }
        },
        cat = { CatSays(g.say, minHeight = 64.dp) },
        board = {
            Board(
                position = g.node.state,
                flip = game.player == 'b',
                selected = g.tap.selected,
                targets = g.tap.targets(g.node.state, g.phase == RunPhase.PLAYER),
                lastMove = g.last,
                arrow = g.arrow,
                arrowColor = ArrowGreen,
                dimmed = g.phase == RunPhase.PAUSED && !g.blink,
                onTap = g::onTap,
                tint = if (g.blink) GoodTint else null,
                slideLast = g.slide,
                mover = g.mover(),
                promo = g.tap.promo,
                onPromo = g::onPromo,
                rejected = g.tap.rejected,
                pause = g.pause,
            )
        },
        below = {
            val res = g.result
            if (res != null) {
                val (t, rec) = res
                SiteCard(modifier = Modifier.fillMaxWidth()) {
                    SheetRow(w.t("opSheetMain"), "+${t.main}")
                    if (g.run.lines.size > 1) SheetRow(w.t("opSheetLines"), "+${t.lines}")
                    SheetRow(if (t.tour) w.t("opSheetTour") else w.t("opSheetLives", t.lives), "+${t.end}")
                    if (rec.before > 0) {
                        SheetRow(w.t("opSheetRun"), "${t.total}", sub = true)
                        SheetRow(w.t("opSheetBefore"), "−${minOf(rec.before, t.total)}", sub = true)
                        SheetRow(w.t("opSheetNew"), "⭐ +${rec.award}", bold = true)
                    } else SheetRow(w.t("opSheetTotal"), "⭐ ${t.total}", bold = true)
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        ChunkyButton(onClick = { round++ }, bg = Paper, modifier = Modifier.weight(1f)) { Text(w.t("again"), color = Ink, fontWeight = FontWeight.ExtraBold) }
                        val done = rec.lessonDone
                        ChunkyButton(onClick = { if (done != null) onLessonDone(done) else onBack() }, modifier = Modifier.weight(1f)) {
                            Text(w.t(if (done != null) "lessonSummary" else "toOpenings"), color = Ink, fontWeight = FontWeight.ExtraBold)
                        }
                    }
                }
            }
        },
    )
    if (quitting) ConfirmDialog(w.t("quitConfirm"), yes = w.t("quit"), no = w.t("stay"),
        onYes = { quitting = false; onBack() }, onNo = { quitting = false })
}

@Composable
private fun SheetRow(label: String, value: String, sub: Boolean = false, bold: Boolean = false) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, color = if (sub) Muted else Ink, fontSize = if (bold) 17.sp else 15.sp, fontWeight = if (bold) FontWeight.ExtraBold else FontWeight.Normal, modifier = Modifier.weight(1f))
        Text(value, color = Ink, fontSize = if (bold) 18.sp else 15.sp, fontWeight = FontWeight.ExtraBold)
    }
}
