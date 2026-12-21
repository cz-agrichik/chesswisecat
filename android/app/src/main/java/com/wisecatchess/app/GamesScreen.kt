package com.wisecatchess.app

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.wisecatchess.core.Chess
import com.wisecatchess.core.GameLevels
import com.wisecatchess.core.GameRecord
import com.wisecatchess.core.GameRules
import com.wisecatchess.core.Games
import com.wisecatchess.core.Levels
import com.wisecatchess.core.Move
import com.wisecatchess.core.Player
import com.wisecatchess.core.Position
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/*
 * «Игры с Майей» — the site's app/game.js, three screens:
 *  - GamesScreen: a new game (Maia's level — by default the child's own: the rapid its puzzle rating means; the
 *    colour), the games being played (continue) and the finished ones (look through); each — its name and
 *    description (✏️), delete (🗑);
 *  - GameScreen: the game on the board against Maia (MaiaEngine: the model comes the first time). Every move is kept at
 *    once (core Games.move), so a game can be left and continued; the start and the end go to the history. A live game
 *    is not judged (the site's judge: false): only the moves;
 *  - GameViewScreen: a game looked through (the moves, ⏮ ◀ ▶ ⏭), its name and description, the PGN saved to a file.
 * Not here yet (the site has it): the level by the games played (level/search.js — «Анализировать»).
 */

private const val LV_MIN = 600
private const val LV_MAX = 2600
private const val LV_STEP = 50
private const val MAIA_MS = 700L        // Maia "thinks" at least this long (the site's CONFIG.game.maiaMs)

/** The level chosen on the list (kept while the app is open, as on the site). */
private var pickedLevel: Int? = null

private val FIG = mapOf('K' to "♔", 'Q' to "♕", 'R' to "♖", 'B' to "♗", 'N' to "♘")
/** A move in short notation with a figure for its piece (the site's fig). */
private fun fig(san: String): String {
    val a = if (san.isNotEmpty() && san[0] in FIG) FIG.getValue(san[0]) + san.substring(1) else san
    return Regex("=([QRBN])").replace(a) { "=" + FIG.getValue(it.groupValues[1][0]) }
}
private fun fullMoves(g: GameRecord) = (g.moves.size + 1) / 2
private fun resText(w: Words, g: GameRecord) = "${g.res?.let { w.map("gameResult")[it] } ?: ""} · ${g.why?.let { w.map("gameEnd")[it] } ?: ""}"
private fun resIcon(res: String?) = when (res) { "win" -> "🏆"; "loss" -> "🙀"; else -> "🤝" }

/* ================= the list ================= */

@Composable
fun GamesScreen(player: Player, saved: Int, onChanged: () -> Unit, onPlay: (String) -> Unit, onView: (String) -> Unit, onBack: () -> Unit, onPlayers: () -> Unit) {
    BackHandler(onBack = onBack)
    val w = LocalWords.current
    @Suppress("UNUSED_EXPRESSION") saved
    val mine = Games.myLevel(player.rating, LV_MIN, LV_MAX, LV_STEP)
    var level by remember { mutableIntStateOf(pickedLevel ?: mine) }
    var changes by remember { mutableIntStateOf(0) }   // a game deleted / renamed: the lists again
    var editing by remember { mutableStateOf<GameRecord?>(null) }
    var deleting by remember { mutableStateOf<GameRecord?>(null) }
    val ctx = LocalContext.current
    PageColumn(max = 640.dp) {
        @Suppress("UNUSED_EXPRESSION") changes   // read here: the page is drawn again when a game is renamed or deleted
        val games = Games.list(player)
        PageBar(player, onPlayers, onHome = onBack)
        Text(w.t("gamesTitle"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 26.sp)
        // a new game: Maia's level, then the colour
        SiteCard {
            Text(w.t("gamesNew"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 19.sp)
            Text(w.t("gameAbout"), color = Muted, fontSize = 14.sp, lineHeight = 19.sp)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(w.t("gamesLevel"), color = Ink, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                Spacer(Modifier.width(6.dp))
                Text("$level", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
            }
            Slider(
                value = level.toFloat(),
                onValueChange = { v -> level = (Math.round(v / LV_STEP) * LV_STEP).coerceIn(LV_MIN, LV_MAX); pickedLevel = level },
                valueRange = LV_MIN.toFloat()..LV_MAX.toFloat(), steps = (LV_MAX - LV_MIN) / LV_STEP - 1,
                colors = SliderDefaults.colors(thumbColor = Sun, activeTrackColor = Meadow, inactiveTrackColor = Grey,
                    activeTickColor = Color.Transparent, inactiveTickColor = Color.Transparent),
            )
            Text(if (Levels.rapidOf(player.rating) != null) w.t("gamesMine", mine) else w.t("gamesMineLow", LV_MIN), color = Muted, fontSize = 13.sp)
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                for ((c, key) in listOf("w" to "gameWhite", "b" to "gameBlack")) {
                    ChunkyButton(onClick = {
                        val g = Games.start(player, c, level, mine)
                        onChanged()
                        onPlay(g.id)
                    }, modifier = Modifier.weight(1f)) {
                        Text((if (c == "w") "♔ " else "♚ ") + w.t(key), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp)
                    }
                }
            }
        }
        // the child's level by all the games counted here (the site's .glvall)
        @Suppress("UNUSED_EXPRESSION") GameAnalysis.version
        val levels = GameAnalysis.of(ctx, player.id)
        GameLevels.all(player, levels)?.let { a ->
            SiteCard {
                Text(w.t("gLvAll", a.v.best), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp)
                Text(w.t("gLvAllSub", a.v.lo, a.v.hi, a.games, a.plies), color = Muted, fontSize = 13.sp, lineHeight = 17.sp)
            }
        }
        val locale = Locale.forLanguageTag(w.lang)
        val fmt = remember(locale) { DateTimeFormatter.ofPattern("d MMM, HH:mm", locale) }
        val zone = ZoneId.systemDefault()
        for ((key, list) in listOf("now" to games.filter { !it.finished }, "done" to games.filter { it.finished })) {
            Text(w.t(if (key == "now") "gamesNow" else "gamesDone"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp,
                modifier = Modifier.padding(top = 6.dp))
            SiteCard {
                if (list.isEmpty()) Text(w.t(if (key == "now") "gamesNoneNow" else "gamesNoneDone"), color = Muted, fontSize = 15.sp)
                list.forEachIndexed { i, g ->
                    if (i > 0) Box(Modifier.fillMaxWidth().padding(vertical = 2.dp).heightIn(min = 2.dp).background(Grey.copy(alpha = 0.6f)))
                    // a game given a name: the name on top, what it would say there — the first thing under it
                    val side = w.t(if (g.c == "w") "gamesAsW" else "gamesAsB")
                    val n = w.t("gamesMoves", fullMoves(g))
                    val time = fmt.format(Instant.ofEpochMilli(g.t).atZone(zone))
                    val head = if (g.finished) resText(w, g) else w.t("gamesVs", g.e)
                    val rest = if (g.finished) "${w.t("gamesVs", g.e)} · $side · $n · $time" else "$side · $n · $time"
                    // a finished game counted: «Уровень: белые ≈ 1100 (ты) · чёрные ≈ 1300»
                    val level = levels[g.id]?.takeIf { g.finished }?.let { r ->
                        fun side(c: Char) = r.side(c).let { d -> if (d.n > 0) "≈ ${d.best}" else "—" }
                        w.tv("gLvGame", g.c, side('w'), side('b'))
                    }
                    GameRow(
                        icon = if (!g.finished) (if (g.c == "w") "♔" else "♚") else resIcon(g.res),
                        title = g.nm ?: head, sub = if (g.nm != null) "$head · $rest" else rest, desc = g.ds, level = level,
                        openText = if (g.finished) "👁 ${w.t("gvView")}" else w.t("gamesContinue"), finished = g.finished, w = w,
                        open = { if (g.finished) onView(g.id) else onPlay(g.id) },
                        edit = { editing = g }, delete = { deleting = g },
                    )
                }
            }
        }
        Credits(w, Modifier.padding(bottom = 16.dp))
    }
    editing?.let { g ->
        GameInfoDialog(g, w, onCancel = { editing = null }) { nm, ds ->
            Games.setInfo(player, g.id, nm, ds); onChanged(); editing = null; changes++
        }
    }
    deleting?.let { g ->
        ConfirmDialog(w.t("gamesDeleteAsk"), yes = w.t("gamesDelete"), no = w.t("stay"),
            onYes = { Games.delete(player, g.id); GameAnalysis.forget(ctx, player.id, g.id); onChanged(); deleting = null; changes++ },   // its level goes too
            onNo = { deleting = null })
    }
}

/** A game in the list: its icon (♔ / ♚ — being played, 🏆 🙀 🤝 — how it ended), its name (or Maia's level / the
 *  result) and what it was, its description; Continue / 👁 View, ✏️, 🗑 — beside it, or under it on a narrow phone. */
@Composable
private fun GameRow(icon: String, title: String, sub: String, desc: String?, level: String?, openText: String, finished: Boolean, w: Words,
                    open: () -> Unit, edit: () -> Unit, delete: () -> Unit) {
    val buttons: @Composable () -> Unit = {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            ChunkyButton(onClick = open, small = true, bg = if (finished) Paper else Sun) {
                Text(openText, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp)
            }
            SmallIcon("✏️", w.t("gInfo"), edit)
            SmallIcon("🗑", w.t("gamesDelete"), delete)
        }
    }
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val narrow = maxWidth < 480.dp
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(icon, fontSize = 24.sp, color = Ink, modifier = Modifier.width(30.dp), textAlign = TextAlign.Center)
                Column(Modifier.weight(1f).clickable(onClick = open), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(title, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Text(sub, color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.sp, lineHeight = 17.sp)
                    level?.let { Text(it, color = Ink, fontWeight = FontWeight.Bold, fontSize = 13.sp, lineHeight = 17.sp) }
                    desc?.let { Text(it, color = Ink.copy(alpha = 0.8f), fontSize = 13.sp, lineHeight = 17.sp, maxLines = 2, overflow = TextOverflow.Ellipsis) }
                }
                if (!narrow) buttons()
            }
            if (narrow) Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.CenterEnd) { buttons() }
        }
    }
}

/** «Майя — модель Maia-3 (…), оценка — Stockfish 19.»: the names are links, as on the site (game.js credits). */
@Composable
private fun Credits(w: Words, modifier: Modifier = Modifier) {
    val t = w.t("gameCredits")
    val links = listOf("Maia-3" to "https://github.com/CSSLab/maia3", "Stockfish" to "https://stockfishchess.org")
    val text = buildAnnotatedString {
        var i = 0
        for ((at, name, url) in links.mapNotNull { (k, u) -> t.indexOf(k).takeIf { it >= 0 }?.let { Triple(it, k, u) } }.sortedBy { it.first }) {
            if (at < i) continue
            append(t.substring(i, at))
            withLink(LinkAnnotation.Url(url, TextLinkStyles(SpanStyle(textDecoration = TextDecoration.Underline)))) { append(name) }
            i = at + name.length
        }
        append(t.substring(i))
    }
    Text(text, color = Muted, fontSize = 12.sp, lineHeight = 16.sp, modifier = modifier)
}

@Composable
private fun SmallIcon(icon: String, description: String, onClick: () -> Unit) {
    Box(
        Modifier.chunky(Paper, radius = 12.dp, shadow = 3.dp).size(44.dp).clickable(onClick = onClick).semantics { contentDescription = description },
        contentAlignment = Alignment.Center,
    ) { Text(icon, fontSize = 18.sp, color = Ink) }
}

/** ✏️ — a game's name (one line; empty — «Майя 1100») and its description (lines): kept with the game (Games.setInfo —
 *  in the account too) and in its PGN (Event, a comment before the moves). */
@Composable
private fun GameInfoDialog(g: GameRecord, w: Words, onCancel: () -> Unit, onSave: (String, String) -> Unit) {
    var nm by remember { mutableStateOf(g.nm ?: "") }
    var ds by remember { mutableStateOf(g.ds ?: "") }
    AlertDialog(
        onDismissRequest = onCancel,
        containerColor = Paper,
        shape = RoundedCornerShape(if (Edition.adult) 14.dp else 24.dp),
        title = { Text(w.t("gInfo"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(w.t("gName"), color = Ink, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                InfoField(nm, w.t("gamesVs", g.e), single = true) { nm = it.take(Games.NAME_MAX) }
                Spacer(Modifier.size(4.dp))
                Text(w.t("gDesc"), color = Ink, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                InfoField(ds, w.t("gDescPh"), single = false) { ds = it.take(Games.DESC_MAX) }
            }
        },
        confirmButton = {
            Row {
                ChunkyButton(onClick = onCancel, bg = Paper, small = true) { Text(w.t("cancel"), color = Ink, fontWeight = FontWeight.ExtraBold) }
                Spacer(Modifier.width(10.dp))
                ChunkyButton(onClick = { onSave(nm, ds) }, small = true) { Text(w.t("save"), color = Ink, fontWeight = FontWeight.ExtraBold) }
            }
        },
    )
}

@Composable
private fun InfoField(value: String, hint: String, single: Boolean, onChange: (String) -> Unit) {
    val shape = RoundedCornerShape(14.dp)
    BasicTextField(
        value = value, onValueChange = onChange, singleLine = single, minLines = if (single) 1 else 4, maxLines = if (single) 1 else 8,
        textStyle = LocalTextStyle.current.merge(TextStyle(color = Ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)),
        cursorBrush = SolidColor(Ink),
        modifier = Modifier.fillMaxWidth(),
        decorationBox = { inner ->
            Box(Modifier.fillMaxWidth().clip(shape).background(Paper2).border(OutlineWidth, if (Edition.adult) Hairline else Ink, shape)
                .padding(horizontal = 12.dp, vertical = 10.dp)) {
                if (value.isEmpty()) Text(hint, color = Muted, fontSize = 16.sp, fontWeight = FontWeight.Bold, maxLines = if (single) 1 else 3)
                inner()
            }
        },
    )
}

/* ================= a game ================= */

private enum class GPhase { LOADING, FAILED, PLAY, DONE }

/** One game against Maia on the board: the moves so far (the stored game's), whose turn, Maia's answer, the end. */
private class MaiaGame(val player: Player, val rec: GameRecord, val w: Words, val onChanged: () -> Unit) {
    val color: Char = rec.c[0]
    private val me = if (rec.me > 0) rec.me else rec.e
    private val line = GameRules.line(rec.moves)
    val states = ArrayList(line.states)
    private val keys = ArrayList(line.keys)
    val moves = ArrayList(line.moves)
    val tap = TapMove()
    lateinit var scope: CoroutineScope
    private var thinking: Job? = null

    var tick by mutableIntStateOf(0)
    var phase by mutableStateOf(GPhase.LOADING)
    var loading by mutableStateOf<Float?>(null)        // the bar — only while the model downloads (the first time)
    var say by mutableStateOf("")
    var status by mutableStateOf("")                   // «Твой ход» / «Майя думает…» under the title
    var mySan by mutableStateOf<String?>(null)
    var herSan by mutableStateOf<String?>(null)
    var result by mutableStateOf<String?>(null)
    var reason by mutableStateOf<String?>(null)

    val position: Position get() = states.last()
    val lastMove: Move? get() = moves.lastOrNull()
    val myTurn: Boolean get() = phase == GPhase.PLAY && thinking == null && position.turn == color
    fun mover(): Char? = if (myTurn) color else null
    fun targets(): Set<Int> = tap.targets(position, myTurn)

    /** The model (the first time ≈ 22 MB), then the game from its moves. */
    suspend fun begin(dir: java.io.File) {
        phase = GPhase.LOADING
        say = w.t(if (moves.isNotEmpty()) "gameResume" else if (color == 'w') "gameStartW" else "gameStartB")
        try {
            withContext(Dispatchers.IO) { MaiaEngine.load(dir) { p -> loading = p } }
        } catch (e: Exception) {
            android.util.Log.w("WiseCat", "maia: $e")
            phase = GPhase.FAILED; loading = null
            say = w.t("gameLoadFail")
            return
        }
        loading = null
        phase = GPhase.PLAY
        val o = GameRules.outcome(states, keys)
        if (o != null) over(o) else turn()
    }

    private fun turn() {
        if (position.turn == color) { status = w.t("gameYourTurn"); tick++; return }
        status = w.t("gameMaiaThinks")
        if (moves.isNotEmpty()) say = w.t("gameMaiaThinks")
        tick++
        thinking = scope.launch {
            val t0 = System.currentTimeMillis()
            val pos = position
            val v = try {
                withContext(Dispatchers.Default) { MaiaEngine.ask(states.toList(), rec.e, me) }
            } catch (e: Exception) {
                android.util.Log.w("WiseCat", "maia: $e")
                // Maia could not answer: «Попробовать ещё раз» starts the game again from its kept moves
                say = w.t("gameLoadFail"); thinking = null; phase = GPhase.FAILED; status = ""; tick++
                return@launch
            }
            val wait = MAIA_MS - (System.currentTimeMillis() - t0)
            if (wait > 0) delay(wait)
            if (phase != GPhase.PLAY) return@launch
            thinking = null
            play(Chess.findMove(pos, v.move) ?: Chess.legal(pos).first(), mine = false)
        }
    }

    fun onTap(sq: Int) {
        if (!myTurn) return
        tap.tap(position, color, sq)?.let { play(it, mine = true) }
        tick++
    }

    fun onPromo(m: Move?) { tap.picked(m)?.let { play(it, mine = true) }; tick++ }

    private fun play(m: Move, mine: Boolean) {
        val prev = position
        val san = GameRules.san(prev, m)
        val next = Chess.make(prev, m)
        states += next; keys += GameRules.key(next); moves += m
        Games.move(player, rec.id, m.uci)   // kept at once
        onChanged()
        if (mine) { mySan = fig(san); herSan = null }
        else { herSan = fig(san); say = w.t(if (san.endsWith("+") || san.endsWith("#")) "gameCheck" else "gameYourTurn") }
        tick++
        val o = GameRules.outcome(states, keys)
        if (o != null) over(o) else turn()
    }

    private fun over(o: GameRules.Outcome) = finish(if (o.winner == null) "draw" else if (o.winner == color) "win" else "loss", o.reason)

    fun resign() { if (phase == GPhase.DONE) return; finish("loss", "resign") }

    private fun finish(res: String, why: String) {
        thinking?.cancel(); thinking = null
        tap.selected = null; tap.promo = null
        Games.end(player, rec.id, res, why)
        onChanged()
        phase = GPhase.DONE; loading = null; status = ""
        result = res; reason = why
        when (res) {
            "win" -> { Fx.big(); Fx.confetti(140); say = w.t("gameSayWon") }
            "draw" -> { Fx.win(); say = w.t("gameSayDraw") }
            else -> say = w.t("gameSayLost")
        }
        tick++
    }
}

@Composable
fun GameScreen(player: Player, id: String, onChanged: () -> Unit, onList: () -> Unit, onAgain: (String) -> Unit) {
    val w = LocalWords.current
    val rec = remember(id) { Games.of(player, id)?.takeIf { !it.finished } }   // once: a game that ends here stays on screen
    if (rec == null) { LaunchedEffect(id) { onList() }; return }
    val ctx = LocalContext.current
    var attempt by remember { mutableIntStateOf(0) }
    val game = remember(id, attempt) { MaiaGame(player, rec, w, onChanged) }
    LaunchedEffect(game) { coroutineScope { game.scope = this; game.begin(ctx.filesDir); awaitCancellation() } }
    var resigning by remember { mutableStateOf(false) }
    BackHandler(onBack = onList)   // the game stays: it can be continued
    PlayLayout(
        header = {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                IconBtn("✕", onClick = onList, description = w.t("gameToList"))
                AvatarCircle(player.avatar, 44.dp)
                Column(Modifier.weight(1f)) {
                    Text(rec.nm ?: w.t("gamesVs", rec.e), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    if (game.status.isNotEmpty()) Text(game.status, color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 1)
                }
                if (game.phase != GPhase.DONE) ChunkyButton(onClick = { resigning = true }, bg = Paper, small = true) {
                    Text("🏳️ ${w.t("gameResign")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, maxLines = 1)
                }
            }
        },
        cat = { CatSays(game.say, minHeight = 64.dp) },
        board = {
            // the moves are kept in plain lists: tick (a state) says they changed
            val tick = game.tick
            val pos = remember(tick) { game.position }
            Board(
                position = pos,
                flip = game.color == 'b',
                selected = game.tap.selected,
                targets = remember(tick, game.tap.selected) { game.targets() },
                lastMove = remember(tick) { game.lastMove },
                arrow = null,
                arrowColor = ArrowGreen,
                dimmed = false,
                onTap = game::onTap,
                mover = remember(tick, game.phase) { game.mover() },
                promo = game.tap.promo,
                onPromo = game::onPromo,
                rejected = game.tap.rejected,
            )
        },
        below = {
            SiteCard {
                game.loading?.let { p ->
                    ChunkyBar(p, Modifier.fillMaxWidth(), height = 12.dp)
                    Text(w.t("gameLoading", Math.round(p * 100)), color = Muted, fontSize = 13.sp)
                }
                if (game.phase == GPhase.FAILED) {
                    Text(w.t("gameLoadFail"), color = Ink, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    ChunkyButton(onClick = { attempt++ }, small = true) { Text(w.t("tryAgain"), color = Ink, fontWeight = FontWeight.ExtraBold) }
                }
                if (game.mySan != null || game.herSan != null) Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    game.mySan?.let { SanLine(w.t("gameYou"), it) }
                    game.herSan?.let { SanLine(w.t("gameMaia"), it) }
                }
                if (game.phase == GPhase.DONE) EndCard(game, w, onList) {
                    val n = Games.start(player, rec.c, rec.e, rec.me)
                    onChanged()
                    onAgain(n.id)
                }
                Credits(w)
            }
        },
    )
    if (resigning) ConfirmDialog(w.t("gameResignAsk"), yes = w.t("gameResign"), no = w.t("stay"),
        onYes = { resigning = false; game.resign() }, onNo = { resigning = false })
}

@Composable
private fun SanLine(label: String, san: String) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, color = Muted, fontWeight = FontWeight.Bold, fontSize = 15.sp)
        Text(san, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
    }
}

/** The end: won / Maia won / a draw, why; «К играм», «Ещё партию» (the same level and colour). */
@Composable
private fun ColumnScope.EndCard(game: MaiaGame, w: Words, onList: () -> Unit, onAgain: () -> Unit) {
    val res = game.result ?: return
    Text(w.t(when (res) { "win" -> "gameWon"; "loss" -> "gameLost"; else -> "gameDrawn" }),
        color = if (res == "win") Meadow else Ink, fontWeight = FontWeight.ExtraBold, fontSize = 22.sp)
    game.reason?.let { Text(w.map("gameReasons")[it] ?: "", color = Ink, fontSize = 15.sp, lineHeight = 20.sp) }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
        ChunkyButton(onClick = onList, bg = Paper, modifier = Modifier.weight(1f)) { Text(w.t("gameToList"), color = Ink, fontWeight = FontWeight.ExtraBold) }
        ChunkyButton(onClick = onAgain, modifier = Modifier.weight(1f)) { Text(w.t("gameAgain"), color = Ink, fontWeight = FontWeight.ExtraBold) }
    }
}

/* ================= a game looked through ================= */

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun GameViewScreen(player: Player, id: String, onChanged: () -> Unit, onBack: () -> Unit) {
    BackHandler(onBack = onBack)
    val w = LocalWords.current
    val rec = remember(id) { Games.of(player, id) }
    if (rec == null) { LaunchedEffect(id) { onBack() }; return }
    val line = remember(id) { GameRules.line(rec.moves) }
    val sans = remember(id) { line.moves.mapIndexed { i, m -> fig(GameRules.san(line.states[i], m)) } }
    val last = line.states.size - 1
    var k by remember(id) { mutableIntStateOf(last) }
    var forward by remember { mutableStateOf(false) }   // one move on: its piece slides (and sounds)
    var editing by remember { mutableStateOf(false) }
    var info by remember { mutableIntStateOf(0) }   // renamed: the top and the description again
    val name = remember(info) { rec.nm }
    val desc = remember(info) { rec.ds }
    val show: (Int) -> Unit = { n -> val to = n.coerceIn(0, last); forward = to == k + 1; k = to }
    val ctx = LocalContext.current
    val save = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/x-chess-pgn")) { uri: Uri? ->
        if (uri != null) runCatching {
            ctx.contentResolver.openOutputStream(uri)?.use { it.write(Games.pgn(player, rec, w.t("appName") + ": " + w.t("gamesVs", rec.e), w.t("gameYou")).toByteArray()) }
        }.onFailure { android.util.Log.w("WiseCat", "pgn: $it") }
    }
    val vs = "${w.t("gamesVs", rec.e)} · ${w.t(if (rec.c == "w") "gamesAsW" else "gamesAsB")}"
    PlayLayout(
        header = {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                IconBtn("✕", onClick = onBack, description = w.t("gameToList"))
                AvatarCircle(player.avatar, 44.dp)
                Column(Modifier.weight(1f)) {
                    Text(name ?: vs, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    val sub = listOfNotNull(if (name != null) vs else null, if (rec.finished) resText(w, rec) else null).joinToString(" · ")
                    if (sub.isNotEmpty()) Text(sub, color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 2)
                }
            }
        },
        cat = {},
        board = {
            Board(
                position = line.states[k],
                flip = rec.c == "b",
                selected = null, targets = emptySet(),
                lastMove = if (k > 0) line.moves[k - 1] else null,
                arrow = null, arrowColor = ArrowGreen, dimmed = false,
                onTap = {},
                slideLast = forward,
            )
        },
        below = {
            SiteCard {
                val nav = w.map("gvNav")
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    for ((i, icon) in listOf("⏮", "◀", "▶", "⏭").withIndex()) {
                        val on = if (i < 2) k > 0 else k < last
                        ChunkyButton(onClick = { show(when (i) { 0 -> 0; 1 -> k - 1; 2 -> k + 1; else -> last }) }, bg = Paper, small = true,
                            enabled = on, modifier = Modifier.weight(1f).semantics { contentDescription = nav[i.toString()] ?: icon }) {
                            Text(icon, color = Ink, fontSize = 18.sp)
                        }
                    }
                }
                if (sans.isEmpty()) Text(w.t("gamesMoves", 0), color = Muted, fontSize = 14.sp)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    for (i in sans.indices step 2) Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("${i / 2 + 1}.", color = Muted, fontWeight = FontWeight.Bold, fontSize = 14.sp, modifier = Modifier.padding(end = 2.dp))
                        for (j in listOf(i, i + 1)) if (j < sans.size) MoveChip(sans[j], on = k == j + 1) { show(j + 1) }
                    }
                }
            }
            SiteCard {
                desc?.let { Text(it, color = Ink, fontSize = 15.sp, lineHeight = 20.sp) }
                Text("✏️ ${w.t("gInfo")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp,
                    modifier = Modifier.clickable { editing = true }.padding(vertical = 4.dp))
            }
            // the analysis (the site's .gvan): for now — the level of White and Black by the moves; the PGN from here
            SiteCard {
                AnalysisCard(player, rec, sans.size, w)
                Text("⬇ ${w.t("gamesPgn")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp,
                    modifier = Modifier.clickable { save.launch(Games.fileName(player, rec)) }.padding(vertical = 4.dp))
            }
        },
    )
    if (editing) GameInfoDialog(rec, w, onCancel = { editing = false }) { nm, ds ->
        Games.setInfo(player, rec.id, nm, ds); onChanged(); editing = false; info++
    }
}

/** «Анализ»: «🔍 Анализировать» → Maia on the game's moves (GameAnalysis, in the background) → each side's level
 *  «≈ 1300» and «правдоподобно 1200–1400 · по 30 ходам»; kept on this device. A game of 6 plies or fewer — too short. */
@Composable
private fun ColumnScope.AnalysisCard(player: Player, rec: GameRecord, plies: Int, w: Words) {
    val ctx = LocalContext.current
    val A = GameAnalysis
    @Suppress("UNUSED_EXPRESSION") A.version
    val r = A.of(ctx, player.id)[rec.id]
    val here = A.counting == rec.id
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(w.t("gvAnalysis"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, modifier = Modifier.weight(1f))
        if (r == null && plies > 6 && !here) ChunkyButton(onClick = { A.start(ctx, player, rec) }, small = true, enabled = A.counting == null) {
            Text("🔍 ${w.t("gvAnalyse")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp)
        }
    }
    when {
        r != null -> for (c in listOf('w', 'b')) {
            val d = r.side(c)
            val who = if (c.toString() == rec.c) player.name else "Maia ${rec.e}"
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("${if (c == 'w') "♔" else "♚"} $who", color = Ink, fontWeight = FontWeight.Bold, fontSize = 15.sp, modifier = Modifier.weight(1f),
                    maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(if (d.n > 0) "≈ ${d.best}" else "—", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp)
            }
            if (d.n > 0) Text(w.t("gvRange", d.lo ?: 0, d.hi ?: 0, d.n), color = Muted, fontSize = 13.sp)
        }
        plies <= 6 -> Text(w.t("gLvFew"), color = Muted, fontSize = 14.sp)
        here -> {
            val dl = A.loading
            Text(if (dl != null) w.t("gLvLoading", Math.round(dl * 100)) else w.t("gLvCounting", Math.round(A.progress * 100)), color = Ink, fontSize = 14.sp)
            ChunkyBar(dl ?: A.progress, Modifier.fillMaxWidth(), height = 10.dp)
        }
        A.failed == rec.id -> Text(w.t("gLvFail"), color = Muted, fontSize = 14.sp)
    }
}

@Composable
private fun MoveChip(san: String, on: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(8.dp)
    Text(san, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp, maxLines = 1,
        modifier = Modifier.clip(shape).background(if (on) Sun else Color.Transparent).clickable(onClick = onClick)
            .padding(horizontal = 6.dp, vertical = 3.dp).widthIn(min = 28.dp))
}
