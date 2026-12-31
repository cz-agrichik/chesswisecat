package com.wisecatchess.app

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.wisecatchess.core.Chess
import com.wisecatchess.core.GameRules
import com.wisecatchess.core.Games
import com.wisecatchess.core.MbookItem
import com.wisecatchess.core.Mistakes
import com.wisecatchess.core.Player
import com.wisecatchess.core.Position
import com.wisecatchess.core.Progress
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/* «Ошибки» (the site's app/mistakes.js): the child's own mistakes from their games, to play again. The analysis of a
   game finds them («Анализировать» — here, GameAnalysis, or on the site; the book is the player's, synced); here — the
   page (all, then a volume for each theme; under them, apart — the aside folders «без темы» and «не нашего уровня»,
   v156: not in «Играть мои ошибки»), a volume (its mistakes to look through, the one picked on the board), and playing
   (PuzzleScreen: LessonItem.Mistake). */

/** What a mistake teaches, its colour (styles.css --mk-…: 'r' easy to avoid … 'i' idle; else as 'y', the site's COL). */
private val MK_COL = mapOf("r" to 0xFFDF5353, "y" to 0xFFE8B10C, "n" to 0xFF7C8DB5, "g" to 0xFF9AA0A6, "i" to 0xFF22AC38).mapValues { Color(it.value) }
fun mkColor(col: String): Color = MK_COL[col] ?: MK_COL.getValue("y")
private val BadRed = Color(0xFFC8324F)

private val FIGS = mapOf('K' to "♔", 'Q' to "♕", 'R' to "♖", 'B' to "♗", 'N' to "♘")
/** A move in words with its piece's figurine (the site's sanOf: ♘xh4); not a move here — as it is. */
fun mkSan(pos: Position, uci: String): String = Chess.findMove(pos, uci)?.let { mkFig(GameRules.san(pos, it)) } ?: uci
/** SAN with the pieces' figurines (the site's fig): ♘f3, e8=♕. */
fun mkFig(san: String): String {
    val a = if (san.isNotEmpty() && san[0] in FIGS) FIGS.getValue(san[0]) + san.substring(1) else san
    return Regex("=([QRBN])").replace(a) { "=" + FIGS.getValue(it.groupValues[1][0]) }
}

/** Where a mistake came from: «Из партии с Майей 800, 27 дек.», or a game played elsewhere — «Из партии с Opp1, …»;
 *  the game deleted — nothing. */
fun mkFrom(w: Words, p: Player, it: MbookItem): String {
    val g = Games.of(p, it.gid) ?: return ""
    val date = Instant.ofEpochMilli(g.t0).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("d MMM", Locale.forLanguageTag(w.lang)))
    return if (Games.isOuter(g)) w.t("mkFromImp", g.op ?: w.t("outerOpp"), date) else w.t("mkFrom", g.e, date)
}
/** At which level a mistake is one (site v157, said outright): found at — «уровень 800»; «не ошибка на нашем уровне» —
 *  from which level it is one («ошибка с уровня 1200»; none — «не ошибка и на 2600»). */
fun mkLvText(w: Words, it: MbookItem): String =
    if (it.theme == 7) (it.ulv?.let { w.t("mkUpLevel", it) } ?: w.t("mkUpNone")) else it.lv?.let { w.t("mkAtLevel", it) } ?: ""
/** Where it came from and its level, one line. */
fun mkFromLv(w: Words, p: Player, it: MbookItem): String = listOf(mkFrom(w, p, it), mkLvText(w, it)).filter { it.isNotEmpty() }.joinToString(" · ")

/** «Ошибки ищем на уровне 800 [− +]» (site v157: «Мои игры», «Ошибки»): the level the child's games are analysed at —
 *  who of that level would have played what. Changed — kept at once (Progress.setMkLevel; onChanged — the family saved),
 *  and a moment later the games analysed before are counted again in the background (GameAnalysis.relevel). */
@Composable
fun MkLevelLine(player: Player, onChanged: () -> Unit) {
    val w = LocalWords.current; val ctx = LocalContext.current
    var lv by remember(player.id) { mutableStateOf(Progress.mkLevel(player)) }
    fun change(d: Int) {
        lv = Progress.setMkLevel(player, lv + d * Progress.MK_STEP)
        onChanged()
        GameAnalysis.relevel(ctx, w, player, onChanged)
    }
    SiteCard {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(w.t("mkLevelL"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp, modifier = Modifier.weight(1f))
            ChunkyButton(onClick = { change(-1) }, small = true, bg = Paper, enabled = lv > Progress.MK_MIN) {
                Text("−", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
            }
            Text("$lv", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp, textAlign = TextAlign.Center, modifier = Modifier.widthIn(min = 56.dp))
            ChunkyButton(onClick = { change(1) }, small = true, bg = Paper, enabled = lv < Progress.MK_MAX) {
                Text("+", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
            }
        }
        Text(w.t("mkLevelH"), color = Muted, fontSize = 13.sp, lineHeight = 17.sp)
    }
}

/** A count by its variant: one — its own words, else the plural forms (export-texts.js: mkTileSub, mkCount). */
fun mkCount(w: Words, key: String, n: Int, vararg more: Any): String = w.tv(key, if (n == 1) "1" else "n", n, *more)

private fun countText(w: Words, its: List<MbookItem>) = w.t("mkVolCount", its.count { it.lrn > 0 }, its.size)
/** A volume's name: a theme's, or an aside folder's (the site's volName: mkAsideNames). */
fun mkVolName(w: Words, th: Int): String =
    if (th in Mistakes.ASIDE) w.map("mkAsideNames")[Mistakes.ASIDE.indexOf(th).toString()] ?: "" else w.map("mkThemes")[th.toString()] ?: ""
private fun badCount(its: List<MbookItem>) = its.count { Mistakes.state(it) == "bad" }

/** The page: «▶ Играть мои ошибки» and how many, then a volume for each theme (its count, fixed / not yet as a bar);
 *  under them, apart — the aside folders (a heading, «not in Играть мои ошибки», quieter: dashed, on paper). */
@Composable
fun MistakesScreen(player: Player, saved: Int, onChanged: () -> Unit, onTheme: (Int) -> Unit, onPlayAll: () -> Unit, onBack: () -> Unit, onPlayers: () -> Unit) {
    BackHandler(onBack = onBack)
    LaunchedEffect(Unit) { Stockfish.warm() }   // the judge of «Играть», ready by then
    val w = LocalWords.current
    val items = remember(player.mbook, saved) { Mistakes.items(player) }   // saved — the book changed (a game counted again)
    val aside = remember(player.mbook, saved) { Mistakes.aside(player) }
    PageColumn(max = 640.dp) {
        PageBar(player, onPlayers, onHome = onBack)
        Text(w.t("mkSection"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 26.sp)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            ChunkyButton(onClick = onPlayAll, enabled = items.isNotEmpty()) {
                Text("▶ ${w.t("mkPlayAll")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
            }
            Text(if (items.isEmpty()) w.t("mkNoneYet") else mkCount(w, "mkCount", items.size, items.count { it.lrn > 0 }),
                color = Muted, fontSize = 14.sp, modifier = Modifier.weight(1f))
        }
        MkLevelLine(player, onChanged)
        if (items.isEmpty() && aside.isEmpty()) SiteCard { Text(w.t("mkEmpty"), color = Ink, fontSize = 15.sp, lineHeight = 20.sp) }
        else {
            for (th in Mistakes.THEMES) {
                val its = items.filter { it.theme == th }
                if (its.isNotEmpty()) MkVolume(w, th, its, aside = false) { onTheme(th) }
            }
            if (aside.isNotEmpty()) {
                Column(
                    Modifier.fillMaxWidth().padding(top = 12.dp).drawBehind {
                        drawLine(Grey, Offset(0f, 0f), Offset(size.width, 0f), strokeWidth = 2.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(8f, 8f)))
                    }.padding(top = 14.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(w.t("mkAside"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
                    Text(w.t("mkAsideHint"), color = Muted, fontSize = 13.5.sp, lineHeight = 18.sp)
                }
                for (th in Mistakes.ASIDE) {
                    val its = aside.filter { it.theme == th }
                    if (its.isNotEmpty()) MkVolume(w, th, its, aside = true) { onTheme(th) }
                }
            }
        }
    }
}

/** A volume on the page: its name, how many fixed (not yet — red), the bar; an aside folder — quieter (paper, dashed). */
@Composable
private fun MkVolume(w: Words, th: Int, its: List<MbookItem>, aside: Boolean, onClick: () -> Unit) {
    val ok = its.count { it.lrn > 0 }; val bad = badCount(its)
    val shape = RoundedCornerShape(24.dp)
    val look = if (!aside) Modifier.chunky(Paper, radius = 24.dp)
        else Modifier.clip(shape).background(Paper2).drawBehind {
            drawRoundRect(Grey, cornerRadius = CornerRadius(24.dp.toPx()), style = Stroke(width = 2.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 8f))))
        }
    Column(Modifier.fillMaxWidth().then(look).clickable(onClick = onClick).padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(mkVolName(w, th), color = if (aside) Muted else Ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp)
        Text(buildAnnotatedString {
            append(countText(w, its))
            if (bad > 0) { append(" · "); withStyle(SpanStyle(color = BadRed)) { append(w.t("mkBadCount", bad)) } }
        }, color = Muted, fontSize = 13.sp)
        // fixed — green, not yet — red, the rest — paper
        Row(Modifier.fillMaxWidth().height(10.dp).clip(RoundedCornerShape(5.dp)).background(if (aside) Paper else Paper2)) {
            if (ok > 0) Box(Modifier.weight(ok.toFloat()).fillMaxHeight().background(Meadow))
            if (bad > 0) Box(Modifier.weight(bad.toFloat()).fillMaxHeight().background(BadRed))
            if (its.size - ok - bad > 0) Box(Modifier.weight((its.size - ok - bad).toFloat()).fillMaxHeight())
        }
    }
}

/** A volume: «▶ Играть эту тему», its mistakes newest first — the move of the game with its mark (coloured by what
 *  it teaches), «Лучше было: …», where it came from, how well learned (●●○○○); the one picked — on the board (the move
 *  of the game a red arrow, the good answers green ones). */
@Composable
fun MistakeThemeScreen(player: Player, theme: Int, onPlay: () -> Unit, onBack: () -> Unit, onHome: () -> Unit, onPlayers: () -> Unit) {
    BackHandler(onBack = onBack)
    LaunchedEffect(Unit) { Stockfish.warm() }
    val w = LocalWords.current
    val items = remember(player.mbook, theme) { Mistakes.items(player, theme).sortedWith(compareByDescending<MbookItem> { it.t }.thenBy { it.ply }) }
    var picked by remember(theme) { mutableStateOf(items.firstOrNull()?.id) }
    val it0 = items.firstOrNull { it.id == picked }
    val sc = screenShape()
    TwoPanePage(max = 640.dp, leftWeight = 1f, rightWeight = 1f,
        left = {
            PageBar(player, onPlayers, onHome = onHome)
            BackButton("← ${w.t("mkSection")}", onBack)
            Text(mkVolName(w, theme), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 24.sp)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                ChunkyButton(onClick = onPlay, enabled = items.isNotEmpty()) {
                    Text("▶ ${w.t("mkPlayTheme")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
                }
                val bad = badCount(items)
                Text(buildAnnotatedString {
                    append(countText(w, items))
                    if (bad > 0) { append(" · "); withStyle(SpanStyle(color = BadRed)) { append(w.t("mkBadCount", bad)) } }
                }, color = Muted, fontSize = 14.sp, modifier = Modifier.weight(1f))
            }
            if (it0 != null) {
                val pos = remember(it0.id) { Chess.parseFEN(it0.fen) }
                val arrows = remember(it0.id) {
                    val good = it0.alts.mapNotNull { u -> Chess.findMove(pos, u)?.let { BoardArrow(it.from, it.to, ArrowKind.GOOD) } }
                    val bad = Chess.findMove(pos, it0.uci)?.let { BoardArrow(it.from, it.to, ArrowKind.BAD) }
                    listOfNotNull(bad) + good
                }
                Box(Modifier.widthIn(max = 520.dp).fillMaxWidth().aspectRatio(1f).align(Alignment.CenterHorizontally)) {
                    Board(position = pos, flip = pos.turn == 'b', selected = null, targets = emptySet(), lastMove = null,
                        arrow = null, arrowColor = ArrowGreen, dimmed = false, onTap = {}, slideLast = false, sounds = false, arrows = arrows)
                }
                Text(w.t("mkLookCap"), color = Muted, fontSize = 13.sp, lineHeight = 17.sp)
            }
            if (!sc.lying) MistakeList(w, player, items, picked) { picked = it }
        },
        right = { if (sc.lying) MistakeList(w, player, items, picked) { picked = it } },
    )
}

@Composable
private fun MistakeList(w: Words, player: Player, items: List<MbookItem>, picked: String?, onPick: (String) -> Unit) {
    Column(Modifier.fillMaxWidth().chunky(Paper, radius = 24.dp).padding(vertical = 6.dp)) {
        for (it in items) {
            val pos = remember(it.id) { Chess.parseFEN(it.fen) }
            val st = Mistakes.state(it)
            Column(
                Modifier.fillMaxWidth().background(if (it.id == picked) SunSoft else Color.Transparent).clickable { onPick(it.id) }
                    .padding(horizontal = 14.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(buildAnnotatedString {
                    withStyle(SpanStyle(fontWeight = FontWeight.ExtraBold)) { append(Mistakes.moveNo(it.ply) + mkSan(pos, it.uci)) }
                    withStyle(SpanStyle(color = mkColor(it.col), fontWeight = FontWeight.ExtraBold)) { append(Mistakes.mark(it.cls)) }
                }, color = Ink, fontSize = 17.sp)
                if (it.alts.isNotEmpty()) Text("${w.t("mkBetter")}: ${it.alts.joinToString(", ") { u -> mkSan(pos, u) }}", color = Ink, fontSize = 14.sp)
                mkFromLv(w, player, it).takeIf { s -> s.isNotEmpty() }?.let { s -> Text(s, color = Muted, fontSize = 12.sp) }
                // how well learned: ●●○○○ (solved at once n times in a row); not tried / not yet — in words too
                val words = when (st) { "new" -> w.t("mkNotTried"); "bad" -> w.t("mkNotYet"); else -> "" }
                Text(buildAnnotatedString {
                    append("●".repeat(minOf(5, it.lrn)) + "○".repeat(maxOf(0, 5 - it.lrn)))
                    if (words.isNotEmpty()) { append(" "); withStyle(SpanStyle(fontStyle = FontStyle.Italic, fontSize = 12.sp)) { append(words) } }
                }, color = when (st) { "bad" -> BadRed; "new" -> Muted; else -> Meadow }, fontSize = 14.sp)
            }
        }
    }
}
