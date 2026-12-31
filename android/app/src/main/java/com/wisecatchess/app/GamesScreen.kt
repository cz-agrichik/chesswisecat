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
import androidx.compose.foundation.layout.offset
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
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.ui.layout.SubcomposeLayout
import androidx.compose.ui.unit.Constraints
import androidx.compose.foundation.layout.RowScope
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.wisecatchess.core.Chess
import com.wisecatchess.core.GameLevels
import com.wisecatchess.core.GameMistakes
import com.wisecatchess.core.GameRecord
import com.wisecatchess.core.GameRules
import com.wisecatchess.core.Games
import com.wisecatchess.core.ImpRec
import com.wisecatchess.core.Imports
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
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/*
 * «Мои игры» — the site's app/game.js, three screens:
 *  - GamesScreen: a new game — «▶ Играть» (rated: the game rating, Games.settleRated) or «Свой режим» (Maia's level, the
 *    colour); the games left in the middle («Отложенные», only when there are some: continue) and the finished ones
 *    (look through) by days; each — its name and
 *    description (✏️), the level by it (🔍), PGN (⬇; all of them — over the list), delete (🗑);
 *  - GameScreen: the game on the board against Maia (MaiaEngine: the model comes the first time). Every move is kept at
 *    once (core Games.move), so a game can be left and continued; the start and the end go to the history; a rated one —
 *    the game rating's change at the end. A live game is not judged (the site's judge: false): only the moves;
 *  - GameViewScreen: a game looked through (the moves, ◀ ▶, ⇅), its name, who played whom and its description, the
 *    analysis (GameAnalysis: the level by the moves, the mistakes, good and tricky moves, «История партии»), the PGN
 *    saved to a file; a game opened in «Анализ партии» (ImportsScreen.kt) is looked through here too.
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
/** The child's opponent: «Майя 900» — or, a game played elsewhere (the site's «В мои игры»: Games.isOuter), the name
 *  as written (none — «соперник»): the site's oppName. */
private fun oppName(w: Words, g: GameRecord) = if (Games.isOuter(g)) g.op ?: w.t("outerOpp") else w.t("gamesVs", g.e)
/** Who played whom, White first: «Тёма — Майя 900» — a game's name until it is given its own (the site's vsTitle). */
private fun vsTitle(w: Words, p: Player, g: GameRecord) = if (g.c == "b") "${oppName(w, g)} — ${p.name}" else "${p.name} — ${oppName(w, g)}"
/** «Майя 900» — or, played elsewhere, «с Opp1 (1480)» (the Elo as written; none — just the name): the site's vsLabel. */
private fun vsLabel(w: Words, g: GameRecord) =
    if (Games.isOuter(g)) w.tv("outerVs", if (g.oe != null) "r" else "n", g.op ?: w.t("outerOpp"), g.oe ?: "") else w.t("gamesVs", g.e)
/** Where a game played elsewhere came from, before its line: «♞ Lichess · », «♟ Chess.com · », a PGN — «📄 · ». */
private fun fromLabel(g: GameRecord) = when {
    !Games.isOuter(g) -> ""
    g.src?.startsWith("lichess:") == true -> "♞ Lichess · "
    g.src?.startsWith("chesscom:") == true -> "♟ Chess.com · "
    else -> "📄 · "
}

/* ================= the list ================= */

/** How a game ended, as a small mark on its result's icon (the site's WHY_MARK; the words — only for the reader). */
private val WHY_MARK = mapOf("mate" to "#", "stalemate" to "=", "repetition" to "↻", "fifty" to "50", "material" to "½",
    "resign" to "🏳", "time" to "⏱", "agreed" to "½")

/**
 * «Мои игры» (the site's gamesScreen, v124…v155): a new game — the game rating as the puzzle one's card (GameRatingCard:
 * the level it stands for), «▶ Играть» (rated: Maia at the child's game rating, the colour by chance) or «Свой режим»
 * (folded: Maia's level and the colour; not rated); no words about Maia but the hint (she moves as a human of that
 * level); the child's level by all the games; «Отложенные» (only when there are some) and the finished ones by days
 * (the newest first): the result's icon
 * with how it ended and the time under it, the name (or whom with) and ✏️ by it, where from, the colour, the moves, the
 * description, the level by the game; «Продолжить» / 👁, 🔍 «Анализировать» (the level, while not counted), ⬇ PGN, 🗑.
 * Over the finished ones — «⬇ Скачать все PGN». Rated games ended elsewhere (the site) are counted on the way in.
 */
@Composable
fun GamesScreen(player: Player, saved: Int, onChanged: () -> Unit, onPlay: (String) -> Unit, onView: (String) -> Unit, onBack: () -> Unit, onPlayers: () -> Unit) {
    BackHandler(onBack = onBack)
    val w = LocalWords.current
    @Suppress("UNUSED_EXPRESSION") saved
    LaunchedEffect(player.id) { if (Games.settleRated(player).isNotEmpty()) onChanged() }
    val mine = Games.gameLevel(player)
    var level by remember { mutableIntStateOf(pickedLevel ?: mine) }
    var custom by remember { mutableStateOf(pickedLevel != null) }   // «Свой режим» open (as the site's details)
    var changes by remember { mutableIntStateOf(0) }   // a game deleted / renamed: the lists again
    var editing by remember { mutableStateOf<GameRecord?>(null) }
    var deleting by remember { mutableStateOf<GameRecord?>(null) }
    var pgnOf by remember { mutableStateOf<GameRecord?>(null) }   // ⬇ of a row: the file picker is open for it
    val ctx = LocalContext.current
    val event = { g: GameRecord -> w.t("appName") + ": " + vsLabel(w, g) }
    val saveOne = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/x-chess-pgn")) { uri: Uri? ->
        val g = pgnOf; pgnOf = null
        if (uri != null && g != null) runCatching {
            ctx.contentResolver.openOutputStream(uri)?.use { it.write(Games.pgn(player, g, event(g), w.t("gameYou")).toByteArray()) }
        }.onFailure { android.util.Log.w("WiseCat", "pgn: $it") }
    }
    val saveAll = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/x-chess-pgn")) { uri: Uri? ->
        if (uri != null) runCatching {
            ctx.contentResolver.openOutputStream(uri)?.use { it.write(Games.allPgn(player, event, w.t("gameYou")).toByteArray()) }
        }.onFailure { android.util.Log.w("WiseCat", "pgn: $it") }
    }
    PageColumn(max = 640.dp) {
        @Suppress("UNUSED_EXPRESSION") changes   // read here: the page is drawn again when a game is renamed or deleted
        val games = Games.list(player)
        PageBar(player, onPlayers, onHome = onBack)
        Text(w.t("gamesTitle"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 26.sp)
        // a new game: «▶ Играть» (rated), or «Свой режим» — Maia's level, then the colour
        SiteCard {
            Text(w.t("gamesNew"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 19.sp)
            GameRatingCard(player.gameRating)   // the game rating as the puzzle one: the level, the badge (LevelCard.kt)
            ChunkyButton(onClick = {
                val g = Games.start(player, if (Math.random() < 0.5) "w" else "b", mine, mine, rated = true)
                onChanged(); onPlay(g.id)
            }, modifier = Modifier.fillMaxWidth()) {
                Text("▶ ${w.t("gamesPlay")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp)
            }
            Text(w.t("gamesPlayHint", mine), color = Muted, fontSize = 13.sp, lineHeight = 17.sp)
            Text((if (custom) "▾ " else "▸ ") + w.t("gamesCustom"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp,
                modifier = Modifier.fillMaxWidth().clickable { custom = !custom }.padding(top = 6.dp, bottom = 2.dp))
            if (custom) {
                Text(w.t("gamesCustomHint"), color = Muted, fontSize = 13.sp, lineHeight = 17.sp)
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
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    for ((c, key) in listOf("w" to "gameWhite", "b" to "gameBlack")) {
                        ChunkyButton(onClick = {
                            val g = Games.start(player, c, level, mine)
                            onChanged()
                            onPlay(g.id)
                        }, bg = Paper, modifier = Modifier.weight(1f)) {
                            Text((if (c == "w") "♔ " else "♚ ") + w.t(key), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp)
                        }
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
        MkLevelLine(player, onChanged)   // «Ошибки ищем на уровне …» (MistakesScreen.kt; site v157)
        val locale = Locale.forLanguageTag(w.lang)
        val timeFmt = remember(locale) { DateTimeFormatter.ofPattern("HH:mm", locale) }
        val dayFmt = remember(locale) { DateTimeFormatter.ofPattern("EEE, d MMMM", locale) }
        val zone = ZoneId.systemDefault()
        val today = LocalDate.now(zone)
        // «Отложенные» (games left in the middle) — a way back, not a section: only when there are some
        val sections = listOf("now" to games.filter { !it.finished }, "done" to games.filter { it.finished }).filter { (key, list) -> key == "done" || list.isNotEmpty() }
        for ((key, list) in sections) {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(top = 6.dp)) {
                Text(w.t(if (key == "now") "gamesNow" else "gamesDone"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp,
                    modifier = Modifier.weight(1f))
                if (key == "done" && list.isNotEmpty()) ChunkyButton(onClick = { saveAll.launch(Games.allFileName(player)) }, bg = Paper, small = true) {
                    Text("⬇ ${w.t("gamesPgnAll")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp)
                }
            }
            // «🔍 Анализировать все (n)» — the games not analysed yet, one after another; going — ⏹ and how far
            if (key == "done") {
                val run = GameAnalysis.run?.takeIf { !it.imp }   // «Анализ партии»'s run — not this page's
                val left = GameAnalysis.toAnalyse(ctx, player)
                if (run != null || left.isNotEmpty()) ChunkyButton(
                    onClick = { if (run != null) GameAnalysis.stop(ctx, w) else GameAnalysis.startAll(ctx, player, onChanged) },
                    bg = Paper, small = true, enabled = run != null || !GameAnalysis.busy,
                ) {
                    Text(if (run != null) "⏹ ${w.t("gStop")}" else "🔍 ${w.t("gAnalyseAll", left.size)}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp)
                }
                if (run != null && !run.one) SiteCard {   // a game alone — its row says how far
                    Text(GameAnalysis.runText(w) ?: "", color = Ink, fontSize = 14.sp)
                    ChunkyBar(GameAnalysis.runFrac(), Modifier.fillMaxWidth(), height = 10.dp)
                }
            }
            SiteCard {
                if (list.isEmpty()) Text(w.t("gamesNoneDone"), color = Muted, fontSize = 15.sp)
                var day: LocalDate? = null
                for (g in list.sortedByDescending { it.t }) {
                    val at = Instant.ofEpochMilli(g.t).atZone(zone)
                    if (at.toLocalDate() != day) {
                        day = at.toLocalDate()
                        Text(when (day) { today -> w.t("today"); today.minusDays(1) -> w.t("yesterday"); else -> at.format(dayFmt) },
                            color = Muted, fontWeight = FontWeight.ExtraBold, fontSize = 13.sp, modifier = Modifier.padding(top = 4.dp))
                    } else Box(Modifier.fillMaxWidth().padding(vertical = 2.dp).heightIn(min = 2.dp).background(Grey.copy(alpha = 0.6f)))
                    val side = w.t(if (g.c == "w") "gamesAsW" else "gamesAsB")
                    val n = w.t("gamesMoves", fullMoves(g))
                    // a finished game counted: «Уровень: белые ≈ 1100 (ты) · чёрные ≈ 1300»
                    val lvText = levels[g.id]?.takeIf { g.finished }?.let { r ->
                        fun side(c: Char) = r.side(c).let { d -> if (d.n > 0) "≈ ${d.best}" else "—" }
                        w.tv("gLvGame", g.c, side('w'), side('b'))
                    }
                    val counting = GameAnalysis.counting == g.id
                    // not analysed yet (or by an earlier version — the site's toAnalyse): 🔍 — the level, then the mistakes
                    val analyse: (() -> Unit)? =
                        if (g.finished && !GameAnalysis.analysed(ctx, player, g.id, false) && g.moves.size > 6 && !counting) ({ GameAnalysis.start(ctx, player, GameAnalysis.jobOf(g), onChanged) }) else null
                    val pgn: (() -> Unit)? = if (g.finished) ({ pgnOf = g; saveOne.launch(Games.fileName(player, g)) }) else null
                    GameRow(
                        g, w, time = at.format(timeFmt),
                        title = g.nm ?: vsLabel(w, g),
                        sub = fromLabel(g) + (if (g.nm != null || Games.isOuter(g)) "${vsLabel(w, g)} · " else "") + "$side · $n",
                        level = when {
                            counting -> analysingText(w)
                            else -> lvText
                        },
                        open = { if (g.finished) onView(g.id) else onPlay(g.id) },
                        analyse = analyse, analyseOn = !GameAnalysis.busy, pgn = pgn,
                        edit = { editing = g }, delete = { deleting = g },
                    )
                }
            }
        }
        Credits(w, Modifier.padding(bottom = 16.dp))
    }
    editing?.let { g ->
        GameInfoDialog(g.nm, g.ds, vsTitle(w, player, g), w, onCancel = { editing = null }) { nm, ds ->
            Games.setInfo(player, g.id, nm, ds); onChanged(); editing = null; changes++
        }
    }
    deleting?.let { g ->
        ConfirmDialog(w.t("gamesDeleteAsk"), yes = w.t("gamesDelete"), no = w.t("stay"),
            onYes = { Games.delete(player, g.id); GameAnalysis.forget(ctx, player.id, g.id); onChanged(); deleting = null; changes++ },   // its level goes too
            onNo = { deleting = null })
    }
}

/** A game in the list (the site's .grow): the result's icon (♔ / ♚ — being played) with how it ended, the time under it;
 *  the name with ✏️ by it, what it was, the description, the level; the buttons beside it, or under it on a narrow phone:
 *  being played — «Продолжить», 🗑; finished — 👁, 🔍 (while the level is not counted), ⬇, 🗑. */
@Composable
private fun GameRow(g: GameRecord, w: Words, time: String, title: String, sub: String, level: String?, open: () -> Unit,
                    analyse: (() -> Unit)?, analyseOn: Boolean, pgn: (() -> Unit)?, edit: () -> Unit, delete: () -> Unit) {
    val buttons: @Composable () -> Unit = {
        RowActions { short ->
            if (g.finished) SmallIcon("👁", w.t("gvView"), open, bg = Sun)
            else ChunkyButton(onClick = open, small = true) { Text(w.t("gamesContinue"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp) }
            analyse?.let { AnalyseButton(w, short, analyseOn, it) }
            pgn?.let { SmallIcon("⬇", w.t("gamesPgn"), it) }
            SmallIcon("🗑", w.t("gamesDelete"), delete)
        }
    }
    val resWords = if (g.finished) resText(w, g) else null
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val narrow = maxWidth < 520.dp
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Column(Modifier.width(40.dp).semantics { resWords?.let { contentDescription = it } }, horizontalAlignment = Alignment.CenterHorizontally) {
                    Box(contentAlignment = Alignment.Center) {
                        Text(if (!g.finished) (if (g.c == "w") "♔" else "♚") else resIcon(g.res), fontSize = 24.sp, color = Ink, textAlign = TextAlign.Center)
                        WHY_MARK[g.why]?.takeIf { g.finished }?.let { m ->
                            Text(m, fontSize = 10.sp, fontWeight = FontWeight.ExtraBold, color = Ink, maxLines = 1,
                                modifier = Modifier.align(Alignment.BottomEnd).offset(x = 8.dp, y = 4.dp).clip(RoundedCornerShape(6.dp))
                                    .background(Paper).border(1.5.dp, Ink, RoundedCornerShape(6.dp)).padding(horizontal = 3.dp))
                        }
                    }
                    Text(time, color = Muted, fontSize = 11.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                }
                Column(Modifier.weight(1f).clickable(onClick = open), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(title, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp, maxLines = 2, overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false))
                        Text("✏️", fontSize = 15.sp, modifier = Modifier.clip(RoundedCornerShape(8.dp)).clickable(onClick = edit)
                            .padding(horizontal = 6.dp, vertical = 2.dp).semantics { contentDescription = w.t("gInfo") })
                    }
                    Text(sub, color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.sp, lineHeight = 17.sp)
                    g.ds?.let { Text(it, color = Ink.copy(alpha = 0.8f), fontSize = 13.sp, lineHeight = 17.sp, maxLines = 2, overflow = TextOverflow.Ellipsis) }
                    level?.let { Text(it, color = Ink, fontWeight = FontWeight.Bold, fontSize = 13.sp, lineHeight = 17.sp) }
                }
                if (!narrow) buttons()
            }
            if (narrow) Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.CenterEnd) { buttons() }
        }
    }
}

/** «Майя — модель Maia-3 (…), оценка — Stockfish 19.»: the names are links, as on the site (game.js credits). */
@Composable
internal fun Credits(w: Words, modifier: Modifier = Modifier) {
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

/** A list row's buttons on one line (beside its text, or under it at the right on a phone); too many for that line —
 *  «🔍 Анализировать» keeps only its sign (short; the words — for TalkBack), as the site's fitRows. */
@Composable
internal fun RowActions(content: @Composable RowScope.(short: Boolean) -> Unit) {
    SubcomposeLayout { c ->
        val free = Constraints(maxHeight = c.maxHeight)
        fun row(key: String, short: Boolean) = subcompose(key) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) { content(this, short) }
        }.map { it.measure(free) }
        var ps = row("full", false)
        if (ps.maxOf { it.width } > c.maxWidth) ps = row("short", true)
        layout(minOf(ps.maxOf { it.width }, c.maxWidth), ps.maxOf { it.height }) { ps.forEach { it.placeRelative(0, 0) } }
    }
}

/** «🔍 Анализировать» of a list row; short — the sign alone. */
@Composable
internal fun AnalyseButton(w: Words, short: Boolean, enabled: Boolean, onClick: () -> Unit) {
    ChunkyButton(onClick = onClick, small = true, bg = Paper, enabled = enabled,
        modifier = if (short) Modifier.semantics { contentDescription = w.t("gvAnalyse") } else Modifier) {
        Text(if (short) "🔍" else "🔍 ${w.t("gvAnalyse")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, maxLines = 1)
    }
}

@Composable
internal fun SmallIcon(icon: String, description: String, onClick: () -> Unit, bg: Color = Paper) {
    Box(
        Modifier.chunky(bg, radius = 12.dp, shadow = 3.dp).size(44.dp).clickable(onClick = onClick).semantics { contentDescription = description },
        contentAlignment = Alignment.Center,
    ) { Text(icon, fontSize = 18.sp, color = Ink) }
}

/** ✏️ — a game's name (one line) and its description (lines): kept with the game (Games.setInfo — in the account too)
 *  and in its PGN (Event, a comment before the moves). The name shows as it is shown: its own, else who played whom
 *  (vs); left so (or emptied) — the game has no name of its own (the site's editInfo, v114). */
@Composable
internal fun GameInfoDialog(name: String?, desc: String?, vs: String, w: Words, onCancel: () -> Unit, onSave: (String, String) -> Unit) {
    var nm by remember { mutableStateOf(name ?: vs) }
    var ds by remember { mutableStateOf(desc ?: "") }
    AlertDialog(
        onDismissRequest = onCancel,
        containerColor = Paper,
        shape = RoundedCornerShape(if (Edition.adult) 14.dp else 24.dp),
        title = { Text(w.t("gInfo"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(w.t("gName"), color = Ink, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                InfoField(nm, vs, single = true) { nm = it.take(Games.NAME_MAX) }
                Spacer(Modifier.size(4.dp))
                Text(w.t("gDesc"), color = Ink, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                InfoField(ds, w.t("gDescPh"), single = false) { ds = it.take(Games.DESC_MAX) }
            }
        },
        confirmButton = {
            Row {
                ChunkyButton(onClick = onCancel, bg = Paper, small = true) { Text(w.t("cancel"), color = Ink, fontWeight = FontWeight.ExtraBold) }
                Spacer(Modifier.width(10.dp))
                ChunkyButton(onClick = { onSave(nm.replace(Regex("""\s+"""), " ").trim().let { if (it == vs) "" else it }, ds) }, small = true) {
                    Text(w.t("save"), color = Ink, fontWeight = FontWeight.ExtraBold)
                }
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
    var change by mutableStateOf<Games.RatingChange?>(null)   // a rated game ended: the game rating before → after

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
        change = Games.end(player, rec.id, res, why)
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
    val rated = remember(id) { Games.isRated(player, id) }
    BackHandler(onBack = onList)   // the game stays: it can be continued
    PlayLayout(
        header = {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                IconBtn("✕", onClick = onList, description = w.t("gameToList"))
                AvatarCircle(player.avatar, 44.dp)
                Column(Modifier.weight(1f)) {
                    Text((rec.nm ?: w.t("gamesVs", rec.e)) + (if (rated) " · ${w.t("gameRated")}" else ""),
                        color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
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
                    // rated — another rated game (at the new rating, the colour by chance); else the same level and colour
                    val n = if (rated) Games.gameLevel(player).let { lv -> Games.start(player, if (Math.random() < 0.5) "w" else "b", lv, lv, rated = true) }
                        else Games.start(player, rec.c, rec.e, rec.me)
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

/** The end: won / Maia won / a draw, why, the game rating's change (a rated game: «Игровой рейтинг: 600 → 620 (+20)»);
 *  «К играм», «Ещё партию» (rated — another rated one; else the same level and colour). */
@Composable
private fun ColumnScope.EndCard(game: MaiaGame, w: Words, onList: () -> Unit, onAgain: () -> Unit) {
    val res = game.result ?: return
    Text(w.t(when (res) { "win" -> "gameWon"; "loss" -> "gameLost"; else -> "gameDrawn" }),
        color = if (res == "win") Meadow else Ink, fontWeight = FontWeight.ExtraBold, fontSize = 22.sp)
    game.reason?.let { Text(w.map("gameReasons")[it] ?: "", color = Ink, fontSize = 15.sp, lineHeight = 20.sp) }
    game.change?.let { ch ->
        val d = ch.after - ch.before
        Text(w.t("gameRatingChange", ch.before, ch.after, (if (d > 0) "+" else if (d < 0) "−" else "±") + kotlin.math.abs(d)),
            color = if (d > 0) Meadow else Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
    }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
        ChunkyButton(onClick = onList, bg = Paper, modifier = Modifier.weight(1f)) { Text(w.t("gameToList"), color = Ink, fontWeight = FontWeight.ExtraBold) }
        ChunkyButton(onClick = onAgain, modifier = Modifier.weight(1f)) { Text(w.t("gameAgain"), color = Ink, fontWeight = FontWeight.ExtraBold) }
    }
}

/* ================= a game looked through ================= */

/** A game looked through: one of «Мои игры» (rec), or one opened in «Анализ партии» (imp: the site's g.imp) — who played
 *  whom, how it ended, the sides its analysis looks at (the child's; an opened game of nobody's — both). */
private class Seen(val rec: GameRecord?, val imp: ImpRec?) {
    // one of the two is there: the other is not looked at (a game of «Мои игры» without a name has nm null — not an
    // opened one's)
    val id: String get() = if (rec != null) rec.id else imp!!.id
    val moves: List<String> get() = if (rec != null) rec.moves else imp!!.moves
    /** The child's side (null — an opened game of nobody's). */
    val c: String? get() = if (rec != null) rec.c else imp!!.c
    val nm: String? get() = if (rec != null) rec.nm else imp!!.nm.ifEmpty { null }
    val ds: String? get() = if (rec != null) rec.ds else imp!!.ds.ifEmpty { null }
    val sides: List<Char> get() = c?.let { listOf(it[0]) } ?: listOf('w', 'b')
    val job: GameAnalysis.Job get() = rec?.let { GameAnalysis.jobOf(it) } ?: GameAnalysis.jobOf(imp!!)
    fun name(w: Words, p: Player, side: Char): String = imp?.name(side) ?: if (side.toString() == rec!!.c) p.name else oppName(w, rec)
    /** «Тёма — Майя 1100»; opened — «White — Black» as written. */
    fun vs(w: Words, p: Player): String = imp?.let { "${it.W} — ${it.B}" } ?: vsTitle(w, p, rec!!)
    /** How it ended: «Победа · мат»; opened — by its result («Победа белых», «Не закончена»). */
    fun result(w: Words): String? = imp?.let { w.map("impResult")[it.R] ?: it.R } ?: rec!!.takeIf { it.finished }?.let { resText(w, it) }
    /** The same for «История партии»: «победили белые». */
    fun ending(w: Words): String = imp?.let { w.map("stEndImp")[it.R] ?: w.map("stEndImp")["*"] ?: "" } ?: resText(w, rec!!).lowercase()
}

/** A game looked through (the site's viewScreen): its name, how it ended, who played whom, the description (✏️); the moves
 *  (◀ ▶, a move tapped), ⇅; after «Анализировать» — the marks, the move's box, the thermometer and the graph, «История
 *  партии»; ⬇ PGN. A game opened in «Анализ партии» (its id in ImportStore) — the same, with «➕ В мои игры» (onMine: the
 *  new game's id — shown as one of «Мои игры»). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun GameViewScreen(player: Player, id: String, onChanged: () -> Unit, onBack: () -> Unit, onMine: (String) -> Unit = {}) {
    BackHandler(onBack = onBack)
    val w = LocalWords.current
    val ctx = LocalContext.current
    var info by remember { mutableIntStateOf(0) }   // renamed: the top and the description again
    val g = remember(id, info) { Games.of(player, id)?.let { Seen(it, null) } ?: ImportStore.get(ctx, player.id, id)?.let { Seen(null, it) } }
    if (g == null) { LaunchedEffect(id) { onBack() }; return }
    val rec = g.rec
    val line = remember(id) { GameRules.line(g.moves) }
    val sans = remember(id) { line.moves.mapIndexed { i, m -> fig(GameRules.san(line.states[i], m)) } }
    val last = line.states.size - 1
    var k by remember(id) { mutableIntStateOf(last) }
    var forward by remember { mutableStateOf(false) }   // one move on: its piece slides (and sounds)
    var editing by remember { mutableStateOf(false) }
    var asking by remember { mutableStateOf(false) }   // «В мои игры»: which side is the child's
    var flipped by remember(id) { mutableStateOf(false) }   // ⇅: the other side at the bottom
    val name = g.nm
    val desc = g.ds
    val show: (Int) -> Unit = { n -> val to = n.coerceIn(0, last); forward = to == k + 1; k = to }
    val save = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/x-chess-pgn")) { uri: Uri? ->
        if (uri != null) runCatching {
            val text = g.imp?.let(Imports::pgnOf) ?: Games.pgn(player, rec!!, w.t("appName") + ": " + vsLabel(w, rec), w.t("gameYou"))
            ctx.contentResolver.openOutputStream(uri)?.use { it.write(text.toByteArray()) }
        }.onFailure { android.util.Log.w("WiseCat", "pgn: $it") }
    }
    // the analysis kept on this phone (GameAnalysis): the marks of the moves, the move's box, the graph
    @Suppress("UNUSED_EXPRESSION") GameAnalysis.version
    val marks = remember(id, GameAnalysis.version) { MoveMarks(GameAnalysis.mistakesOf(ctx, player.id, g.id)) }
    val side = if ((g.c == "b") != flipped) 'b' else 'w'   // the side at the bottom: the thermometer and the graph are its
    val (arrows, boardMarks) = remember(marks, k) { marks.board(k, line.states, line.moves) }
    // the top: the game's name (its own, else who played whom — «Тёма — Майя 1100») and how it ended (the site's v114)
    val vs = g.vs(w, player)
    val mine = { r: ImpRec ->
        mineStart(ctx, player, r, w, ask = { asking = true }) { newId -> onChanged(); onMine(newId) }
    }
    PlayLayout(
        header = {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                IconBtn("✕", onClick = onBack, description = w.t("gameToList"))
                AvatarCircle(player.avatar, 44.dp)
                Column(Modifier.weight(1f)) {
                    Text(name ?: vs, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    g.result(w)?.let { Text(it, color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 1) }
                }
            }
        },
        cat = {},
        board = {
            Board(
                position = line.states[k],
                flip = (g.c == "b") != flipped,
                selected = null, targets = emptySet(),
                lastMove = if (k > 0) line.moves[k - 1] else null,
                arrow = null, arrowColor = ArrowGreen, dimmed = false,
                onTap = {},
                slideLast = forward,
                arrows = arrows, marks = boardMarks,
            )
        },
        below = {
            // the moves first, then what the move was — the analysis is what the page is for; who played whom, the
            // description, ✏️ and «В мои игры» — at the bottom. ◀ ▶ ⇅ (no ⏮ ⏭: pressed by chance too easily — the site's
            // v114); the moves in one line that scrolls (the move looked at — kept in sight); a move tapped — its position
            SiteCard {
                val nav = w.map("gvNav")
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    for ((i, icon) in listOf(1 to "◀", 2 to "▶")) {
                        val on = if (i == 1) k > 0 else k < last
                        ChunkyButton(onClick = { show(if (i == 1) k - 1 else k + 1) }, bg = Paper, small = true,
                            enabled = on, modifier = Modifier.weight(1f).semantics { contentDescription = nav[i.toString()] ?: icon }) {
                            Text(icon, color = Ink, fontSize = 18.sp)
                        }
                    }
                    SmallIcon("⇅", w.t("gvFlip").replace(Regex("""\s*\(F\)$"""), ""), { flipped = !flipped })
                }
                if (sans.isEmpty()) Text(w.t("gamesMoves", 0), color = Muted, fontSize = 14.sp)
                else MoveStrip(sans, k, marks) { show(it) }
            }
            // after the analysis: the move's box (its mark, what kind, the good answers), the thermometer and the graph
            if (marks.an != null && k > 0) SiteCard { MoveBox(w, marks, k, line.states, sans, g.moves, side) }
            if (marks.an?.ev != null) SiteCard { EvalGraph(w, marks, k, side) { show(it) } }
            // the analysis (the site's .gvan): the levels of White and Black by the moves, «Наш уровень» (each side's — an
            // opened game of both), the summary; the PGN from here
            SiteCard {
                AnalysisCard(player, g, sans.size, w, marks, onChanged)
                Text("⬇ ${w.t("gamesPgn")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp,
                    modifier = Modifier.clickable { save.launch(g.imp?.let { Imports.fileName(it) } ?: Games.fileName(player, rec!!)) }.padding(vertical = 4.dp))
            }
            // «📖 История партии» — from the analysis kept; a move in it — to that position (judged from the child's side;
            // an opened game of both — White's)
            if (marks.an?.ev != null) SiteCard {
                GameStory(w, marks, line.states, sans, (g.c ?: "w")[0], names = { c -> g.name(w, player, c) },
                    ending = g.ending(w), levels = GameAnalysis.of(ctx, player.id)[g.id], onMove = { show(it) })
            }
            // the game itself, at the bottom: who played whom (when it has its own name; where from), the description
            // (or «none yet»), ✏️ to change both, «➕ В мои игры» (an opened game)
            SiteCard {
                if (rec != null && (name != null || Games.isOuter(rec))) Text("${fromLabel(rec)}$vs · ${w.t(if (rec.c == "w") "gamesAsW" else "gamesAsB")}",
                    color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.sp, lineHeight = 17.sp)
                if (rec == null && name != null) Text(vs, color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.sp, lineHeight = 17.sp)
                Text(desc ?: w.t("gNoDesc"), color = if (desc != null) Ink else Muted, fontSize = 15.sp, lineHeight = 20.sp,
                    fontStyle = if (desc != null) FontStyle.Normal else FontStyle.Italic)
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("✏️ ${w.t("gEdit")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp,
                        modifier = Modifier.weight(1f).clickable { editing = true }.padding(vertical = 4.dp).semantics { contentDescription = w.t("gInfo") })
                    g.imp?.let { r ->
                        ChunkyButton(onClick = { mine(r) }, small = true, enabled = GameAnalysis.counting != r.id) {
                            Text("➕ ${w.t("toMine")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, maxLines = 1)
                        }
                    }
                }
            }
        },
    )
    if (editing) GameInfoDialog(name, desc, vs, w, onCancel = { editing = false }) { nm, ds ->
        if (rec != null) { Games.setInfo(player, rec.id, nm, ds); onChanged() } else ImportStore.setInfo(ctx, player.id, g.id, nm, ds)
        editing = false; info++
    }
    if (asking) g.imp?.let { r ->
        MineAskDialog(r, w, onCancel = { asking = false }) { c ->
            asking = false
            mineGo(ctx, player, r, c, w) { newId -> onChanged(); onMine(newId) }
        }
    }
}

/** «Анализ»: «🔍 Анализировать» → (GameAnalysis, in the background) each side's level «≈ 1300» and «правдоподобно
 *  1200–1400 · по 30 ходам», then the mistakes, good and tricky moves of the sides looked at (the summary here; the marks —
 *  in the moves and on the board); kept on this device; the child's game's mistakes — into «Ошибки». A game of 6 plies or
 *  fewer — too short. Analysed by an earlier version — the button again (the new rules). */
@Composable
private fun ColumnScope.AnalysisCard(player: Player, g: Seen, plies: Int, w: Words, marks: MoveMarks, onChanged: () -> Unit) {
    val ctx = LocalContext.current
    val A = GameAnalysis
    @Suppress("UNUSED_EXPRESSION") A.version
    val r = A.of(ctx, player.id)[g.id]
    val here = A.counting == g.id
    val job = remember(g.id) { g.job }
    // «Наш уровень»: the level the mistakes are looked at (what players of it would play — Maia), 600…2600; an opened
    // game of both — each side's, by its name; not counted yet — «по ходам» (its level by the moves, counted first)
    var levels by remember(g.id) { mutableStateOf(A.levelsOf(ctx, player, job)) }
    LaunchedEffect(g.id, r) {   // the level counted: the sides left «по ходам» get it
        if (r != null && levels.values.any { it == null }) levels = A.levelsOf(ctx, player, job).mapValues { (c, v) -> levels[c] ?: v }
    }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(w.t("gvAnalysis"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, modifier = Modifier.weight(1f))
        if (plies > 6 && !here) ChunkyButton(onClick = { A.start(ctx, player, job, onChanged, levels) }, small = true, enabled = !A.busy) {
            Text("🔍 ${w.t("gvAnalyse")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp)
        }
    }
    if (plies > 6) for (c in g.sides) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier.semantics { contentDescription = w.t("gvLevelHint") }) {
        val v = levels[c]
        val set = { x: Int -> levels = levels + (c to x.coerceIn(600, 2600)) }
        Text(if (g.sides.size > 1) "${if (c == 'w') "♔" else "♚"} ${g.name(w, player, c)}" else w.t("gvLevel"), color = Ink, fontWeight = FontWeight.Bold,
            fontSize = 15.sp, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
        ChunkyButton(onClick = { set((v ?: GameMistakes.LEVEL) - 50) }, small = true, bg = Paper, enabled = !here && (v ?: 601) > 600) {
            Text("−", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp)
        }
        Text(v?.toString() ?: w.t("impAuto"), color = if (v != null) Ink else Muted, fontWeight = FontWeight.ExtraBold, fontSize = if (v != null) 17.sp else 14.sp,
            modifier = Modifier.widthIn(min = 48.dp), textAlign = TextAlign.Center)
        ChunkyButton(onClick = { set((v ?: GameMistakes.LEVEL) + 50) }, small = true, bg = Paper, enabled = !here && (v ?: 0) < 2600) {
            Text("+", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp)
        }
    }
    when {
        r != null -> for (c in listOf('w', 'b')) {
            val d = r.side(c)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("${if (c == 'w') "♔" else "♚"} ${g.name(w, player, c)}", color = Ink, fontWeight = FontWeight.Bold, fontSize = 15.sp, modifier = Modifier.weight(1f),
                    maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(if (d.n > 0) "≈ ${d.best}" else "—", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp)
            }
            if (d.n > 0) Text(w.t("gvRange", d.lo ?: 0, d.hi ?: 0, d.n), color = Muted, fontSize = 13.sp)
        }
        plies <= 6 -> Text(w.t("gLvFew"), color = Muted, fontSize = 14.sp)
    }
    when {
        here -> {
            Text(analysingText(w), color = Ink, fontSize = 14.sp)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                ChunkyBar(A.loading ?: A.progress, Modifier.weight(1f), height = 10.dp)
                ChunkyButton(onClick = { A.stop(ctx, w) }, bg = Paper, small = true) {   // ⏹ — at once
                    Text("⏹ ${w.t("gStop")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, maxLines = 1)
                }
            }
        }
        A.failed == g.id -> Text(w.t("gLvFail"), color = Muted, fontSize = 14.sp)
    }
    if (marks.an != null) AnalysisSummary(w, marks, g.sides)
}

/** A game's name for the strip: its own, else who played whom (a game of «Мои игры», or one opened in «Анализ партии»). */
internal fun gameTitle(w: Words, player: Player, ctx: android.content.Context, id: String): String? =
    Games.of(player, id)?.let { it.nm ?: vsTitle(w, player, it) } ?: ImportStore.get(ctx, player.id, id)?.let { it.nm.ifEmpty { "${it.W} — ${it.B}" } }

/** The analysis going, from any other screen (it goes on in the background, the site's #anbar): which game, what now and
 *  how far («Разобрано 2 из 5» — a run of the list); tapped — to it (onOpen: the game's view, or the run's list);
 *  ⏹ — it stops at once. */
@Composable
fun AnalysisStrip(player: Player, onOpen: (GameAnalysis.Run, String?) -> Unit) {
    val r = GameAnalysis.run ?: return
    val w = LocalWords.current
    val ctx = LocalContext.current
    val id = GameAnalysis.counting
    val title = id?.let { gameTitle(w, player, ctx, it) }
    Row(
        Modifier.fillMaxWidth().background(Paper).clickable { onOpen(r, id) }.padding(horizontal = 12.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text("🔍 ${title ?: w.t("gvAnalysis")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(listOfNotNull(id?.let { analysingText(w) }, if (!r.one) w.t("gAllProgress", r.k, r.n) else null).joinToString(" · "),
                color = Muted, fontWeight = FontWeight.Bold, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            ChunkyBar(if (r.one) (GameAnalysis.loading ?: GameAnalysis.progress) else GameAnalysis.runFrac(), Modifier.fillMaxWidth(), height = 6.dp)
        }
        ChunkyButton(onClick = { GameAnalysis.stop(ctx, w) }, bg = Paper, small = true) {
            Text("⏹ ${w.t("gStop")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 13.sp, maxLines = 1)
        }
    }
    Box(Modifier.fillMaxWidth().heightIn(min = if (Edition.adult) 1.dp else 2.dp).background(if (Edition.adult) Hairline else Ink))
}

/** What goes now: Maia's download, the level, the mistakes — and how far. */
fun analysingText(w: Words): String = GameAnalysis.loading?.let { w.t("gLvLoading", Math.round(it * 100)) }
    ?: w.t(if (GameAnalysis.stage == "mistakes") "gvMkCounting" else "gLvCounting", Math.round(GameAnalysis.progress * 100))

/** The game's moves in one line that scrolls sideways («1. e4 e5 2. ♘f3 …»; the marks after the analysis): the move
 *  looked at (k) — in sight, about second from the left. */
@Composable
private fun MoveStrip(sans: List<String>, k: Int, marks: MoveMarks, onMove: (Int) -> Unit) {
    val strip = rememberLazyListState()
    LaunchedEffect(k) { if (k > 0) strip.animateScrollToItem(maxOf(0, (k - 1) / 2 - 1)) }
    LazyRow(state = strip, horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
        items((sans.size + 1) / 2) { n ->
            val i = n * 2
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("${n + 1}.", color = Muted, fontWeight = FontWeight.Bold, fontSize = 14.sp, modifier = Modifier.padding(end = 2.dp))
                for (j in listOf(i, i + 1)) if (j < sans.size) {
                    val mk = marks.of(j)
                    MoveChip(sans[j], on = k == j + 1, mark = mk?.first, markColor = mk?.second ?: Ink, lamp = mk?.third == true) { onMove(j + 1) }
                }
            }
        }
    }
}

/** A move in the list; mark — its sign after the analysis (?! ? ?? — coloured by how bad, !? — violet, ! !! — green),
 *  lamp — 💡 something to learn there. */
@Composable
private fun MoveChip(san: String, on: Boolean, mark: String? = null, markColor: Color = Ink, lamp: Boolean = false, onClick: () -> Unit) {
    val shape = RoundedCornerShape(8.dp)
    Text(buildAnnotatedString {
        append(san)
        if (mark != null) withStyle(SpanStyle(color = markColor, fontWeight = FontWeight.Black)) { append(mark) }
        if (lamp) append("💡")
    }, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp, maxLines = 1,
        modifier = Modifier.clip(shape).background(if (on) Sun else Color.Transparent).clickable(onClick = onClick)
            .padding(horizontal = 6.dp, vertical = 3.dp).widthIn(min = 28.dp))
}
