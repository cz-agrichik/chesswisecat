package com.wisecatchess.app

import android.content.Context
import android.net.Uri
import android.widget.Toast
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
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import com.wisecatchess.core.ImpRec
import com.wisecatchess.core.Imports
import com.wisecatchess.core.PgnGame
import com.wisecatchess.core.Player
import com.wisecatchess.core.Site
import com.wisecatchess.core.SiteFetch
import com.wisecatchess.core.SiteGame
import com.wisecatchess.core.SiteHttp
import com.wisecatchess.core.SitePick
import com.wisecatchess.core.SiteUser
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/*
 * «Анализ партии» — the site's app/game.js analysisScreen (v139…v141): games from elsewhere, opened from a PGN file or a
 * PGN pasted, looked through and analysed as «Мои игры» (GameViewScreen, GameAnalysis), but on a page of their own and
 * kept on this phone only (ImportStore — the site's localStorage chesswisecat.imports.v1); both sides looked at, or the
 * side of the name picked; nothing from them goes to «Ошибки» or the lessons — until the child's own one goes «В мои
 * игры» (the child's side by the player's nicknames, else as opened, else asked). A login's games on Lichess and
 * Chess.com (core Sites — the site's SITES; SitePickPage) come in the same way, the player's side known.
 */

/** The games opened in «Анализ партии» (core Imports: files/imports.json, per player, the newest first, at most
 *  Imports.MAX — the oldest go). Not synced. */
object ImportStore {
    /** Up by one when the list changes: the screens read it to redraw. */
    var version by mutableIntStateOf(0)
        private set
    private var all: MutableMap<String, MutableList<ImpRec>>? = null
    private fun file(ctx: Context) = File(ctx.filesDir, Imports.FILE)
    private fun load(ctx: Context): MutableMap<String, MutableList<ImpRec>> =
        all ?: Imports.parse(runCatching { file(ctx).takeIf { it.isFile }?.readText() }.getOrNull()).also { all = it }
    private fun store(ctx: Context) {
        val a = all ?: return
        runCatching {
            val f = file(ctx); val tmp = File(f.path + ".tmp")
            tmp.writeText(Imports.encode(a))
            if (!tmp.renameTo(f)) { f.delete(); tmp.renameTo(f) }
        }.onFailure { android.util.Log.w("WiseCat", "imports: $it") }
        version++
    }

    fun of(ctx: Context, playerId: String): List<ImpRec> = load(ctx)[playerId].orEmpty()
    fun get(ctx: Context, playerId: String, id: String): ImpRec? = of(ctx, playerId).firstOrNull { it.id == id }
    /** New games first (the site's addImports). */
    fun add(ctx: Context, playerId: String, recs: List<ImpRec>) {
        val list = load(ctx).getOrPut(playerId) { mutableListOf() }
        list.addAll(0, recs)
        while (list.size > Imports.MAX) list.removeAt(list.lastIndex)
        store(ctx)
    }
    /** ✏️: the name (empty — none of its own) and the description (the site's editInfo). */
    fun setInfo(ctx: Context, playerId: String, id: String, nm: String, ds: String) {
        val r = get(ctx, playerId, id) ?: return
        r.nm = nm.take(com.wisecatchess.core.Games.NAME_MAX)
        r.ds = ds.replace(Regex("\r\n?"), "\n").trim().take(com.wisecatchess.core.Games.DESC_MAX)
        store(ctx)
    }
    fun remove(ctx: Context, playerId: String, id: String) {
        if (load(ctx)[playerId]?.removeAll { it.id == id } == true) store(ctx)
    }
}

/** A short message at the bottom (the site's UI.toast). */
internal fun impToast(ctx: Context, text: String) = Toast.makeText(ctx, text, Toast.LENGTH_LONG).show()

/** «➕ В мои игры» (the site's toMine): a finished game only; the child's side by the player's nicknames, else as it was
 *  opened — else ask() (MineAskDialog → mineGo). done(the new game's id) — the family to save. */
internal fun mineStart(ctx: Context, player: Player, r: ImpRec, w: Words, ask: () -> Unit, done: (String) -> Unit) {
    if (!r.finished) { impToast(ctx, w.t("toMineUnfinished")); return }
    if (GameAnalysis.counting == r.id) { impToast(ctx, w.t("gAllBusy")); return }   // its analysis goes with it
    val c = Imports.mineSide(r, player.nicks.orEmpty())
    if (c != null) mineGo(ctx, player, r, c, w, done) else ask()
}
/** The game → the child's own of side c (Imports.toOuter: into «Мои игры», synced), out of «Анализ партии»; its level and
 *  analysis go with it, the child's side's mistakes — into «Ошибки». Too old to be kept — said, nothing moves. */
internal fun mineGo(ctx: Context, player: Player, r: ImpRec, c: String, w: Words, done: (String) -> Unit) {
    val g = Imports.toOuter(player, r, c) ?: run { impToast(ctx, w.t("toMineOld")); return }
    ImportStore.remove(ctx, player.id, r.id)
    GameAnalysis.moveTo(ctx, player, r.id, g)
    impToast(ctx, w.t("toMineDone"))
    done(g.id)
}
/** «Кто из них ты?» — ♔ White's name, ♚ Black's (the hint: the nicknames in the player's form). */
@Composable
internal fun MineAskDialog(r: ImpRec, w: Words, onCancel: () -> Unit, onPick: (String) -> Unit) {
    AskDialog(w.t("toMineQ"), w.t("toMineHint"), listOf("♔ ${r.W}" to { onPick("w") }, "♚ ${r.B}" to { onPick("b") }), w, onCancel)
}

/** A question with its answers one under another (the site's .impask). */
@Composable
private fun AskDialog(title: String, text: String, options: List<Pair<String, () -> Unit>>, w: Words, onCancel: () -> Unit) {
    AlertDialog(
        onDismissRequest = onCancel,
        containerColor = Paper,
        shape = RoundedCornerShape(if (Edition.adult) 14.dp else 24.dp),
        title = { Text(title, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 19.sp, lineHeight = 24.sp) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(text, color = Muted, fontSize = 14.sp, lineHeight = 19.sp)
                for ((label, go) in options) ChunkyButton(onClick = go, bg = Paper, small = true, modifier = Modifier.fillMaxWidth()) {
                    Text(label, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        },
        confirmButton = {
            ChunkyButton(onClick = onCancel, bg = Paper, small = true) { Text(w.t("cancel"), color = Ink, fontWeight = FontWeight.ExtraBold) }
        },
    )
}

/** The games read and what to call them: «В файле партий: 3.» or «Партий в тексте: 3.». */
private class Found(val games: List<PgnGame>, val bad: Int, val key: String)

/** A file's text, at most max bytes (a PGN of thousands of games is still a few MB). */
private fun readPgnText(ctx: Context, uri: Uri, max: Int = 8 shl 20): String? = runCatching {
    ctx.contentResolver.openInputStream(uri)?.use { s ->
        val out = ByteArrayOutputStream(); val buf = ByteArray(64 * 1024); var n = 0
        while (n < max) { val k = s.read(buf); if (k < 0) break; out.write(buf, 0, minOf(k, max - n)); n += k }
        out.toString(Charsets.UTF_8.name())
    }
}.onFailure { android.util.Log.w("WiseCat", "pgn read: $it") }.getOrNull()

/**
 * The page (the site's analysisScreen): what it is; «📂 Открыть PGN» (files, several at once), «📋 Вставить PGN» (the
 * text of one game or more), a login on Lichess or Chess.com (SitePickPage: the player's side known); then «Чьи ходы разбирать?» — both sides, or a player of the games by name (in each game
 * that player's side; the games without them — both); «Открытые партии» by days (when opened), each — 📄, the name (✏️),
 * who played whom, the result, whose moves, how long, the description, the levels; 👁, 🔍 «Анализировать», ➕ «В мои
 * игры» (finished), ⬇ PGN as it came, 🗑; «🔍 Анализировать все» over them.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AnalysisPageScreen(player: Player, onChanged: () -> Unit, onView: (String) -> Unit, onBack: () -> Unit, onPlayers: () -> Unit) {
    BackHandler(onBack = onBack)
    val w = LocalWords.current
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var found by remember { mutableStateOf<Found?>(null) }
    var pasting by remember { mutableStateOf(false) }
    var reading by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf<ImpRec?>(null) }
    var deleting by remember { mutableStateOf<ImpRec?>(null) }
    var asking by remember { mutableStateOf<ImpRec?>(null) }   // «В мои игры»: which side is the child's
    var pgnOf by remember { mutableStateOf<ImpRec?>(null) }   // ⬇ of a row: the file picker is open for it
    var picking by remember { mutableStateOf<Pair<Site, String>?>(null) }   // a login's games on a site: its page over this one
    val open = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris: List<Uri> ->
        if (uris.isEmpty()) return@rememberLauncherForActivityResult
        reading = true
        scope.launch {
            val (games, bad) = withContext(Dispatchers.IO) {
                val all = mutableListOf<PgnGame>(); var b = 0
                for (u in uris) { val t = readPgnText(ctx, u) ?: continue; val (g, x) = Imports.readPgn(t); all += g; b += x }
                all to b
            }
            reading = false
            if (games.isEmpty()) impToast(ctx, w.t("impNone")) else found = Found(games, bad, "impFound")
        }
    }
    val saveOne = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/x-chess-pgn")) { uri: Uri? ->
        val r = pgnOf; pgnOf = null
        if (uri != null && r != null) runCatching {
            ctx.contentResolver.openOutputStream(uri)?.use { it.write(Imports.pgnOf(r).toByteArray()) }
        }.onFailure { android.util.Log.w("WiseCat", "pgn: $it") }
    }
    picking?.let { (site, login) -> SitePickPage(player, site, login, onClose = { picking = null }); return }
    PageColumn(max = 640.dp) {
        @Suppress("UNUSED_EXPRESSION") ImportStore.version
        @Suppress("UNUSED_EXPRESSION") GameAnalysis.version
        val list = ImportStore.of(ctx, player.id)
        PageBar(player, onPlayers, onHome = onBack)
        Text(w.t("levelTile"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 26.sp)
        SiteCard {
            Text(w.t("impAbout"), color = Muted, fontSize = 14.sp, lineHeight = 19.sp)
            ChunkyButton(onClick = { open.launch(arrayOf("*/*")) }, enabled = !reading, modifier = Modifier.fillMaxWidth()) {
                Text("📂 ${w.t("impOpen")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
            }
            ChunkyButton(onClick = { pasting = true }, bg = Paper, enabled = !reading, modifier = Modifier.fillMaxWidth()) {
                Text("📋 ${w.t("impPaste")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
            }
            // a login on Lichess, on Chess.com: that player's games (the last one asked, else the first nickname)
            for (site in Site.ALL) LoginRow(site, player, w, enabled = !reading) { u -> picking = site to u }
        }
        // «Открытые партии», «🔍 Анализировать все (n)» — one after another; going — ⏹ and how far
        Text(w.t("impList"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp, modifier = Modifier.padding(top = 6.dp))
        val run = GameAnalysis.run?.takeIf { it.imp }   // «Мои игры»'s run — not this page's
        val left = GameAnalysis.toAnalyse(ctx, player, list)
        if (run != null || left.isNotEmpty()) ChunkyButton(
            onClick = { if (run != null) GameAnalysis.stop(ctx, w) else GameAnalysis.startAll(ctx, player, onChanged, imports = list) },
            bg = Paper, small = true, enabled = run != null || !GameAnalysis.busy,
        ) {
            Text(if (run != null) "⏹ ${w.t("gStop")}" else "🔍 ${w.t("gAnalyseAll", left.size)}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp)
        }
        if (run != null && !run.one) SiteCard {   // a game alone — its row says how far
            Text(GameAnalysis.runText(w) ?: "", color = Ink, fontSize = 14.sp)
            ChunkyBar(GameAnalysis.runFrac(), Modifier.fillMaxWidth(), height = 10.dp)
        }
        val levels = GameAnalysis.of(ctx, player.id)
        val locale = Locale.forLanguageTag(w.lang)
        val timeFmt = remember(locale) { DateTimeFormatter.ofPattern("HH:mm", locale) }
        val dayFmt = remember(locale) { DateTimeFormatter.ofPattern("EEE, d MMMM", locale) }
        val zone = ZoneId.systemDefault()
        val today = LocalDate.now(zone)
        SiteCard {
            if (list.isEmpty()) Text(w.t("impEmpty"), color = Muted, fontSize = 15.sp)
            var day: LocalDate? = null
            for (r in list.sortedByDescending { it.t }) {
                val at = Instant.ofEpochMilli(r.t).atZone(zone)
                if (at.toLocalDate() != day) {
                    day = at.toLocalDate()
                    Text(when (day) { today -> w.t("today"); today.minusDays(1) -> w.t("yesterday"); else -> at.format(dayFmt) },
                        color = Muted, fontWeight = FontWeight.ExtraBold, fontSize = 13.sp, modifier = Modifier.padding(top = 4.dp))
                } else Box(Modifier.fillMaxWidth().padding(vertical = 2.dp).heightIn(min = 2.dp).background(Grey.copy(alpha = 0.6f)))
                val counting = GameAnalysis.counting == r.id
                val lvText = levels[r.id]?.let { lv ->
                    fun side(c: Char) = lv.side(c).let { d -> if (d.n > 0) "≈ ${d.best}" else "—" }
                    w.tv("gLvGame", "n", side('w'), side('b'))
                }
                ImpRow(
                    r, w, time = at.format(timeFmt), level = if (counting) analysingText(w) else lvText,
                    open = { onView(r.id) },
                    analyse = if (!GameAnalysis.analysed(ctx, player.id, r.id) && r.moves.size > 6 && !counting)
                        ({ GameAnalysis.start(ctx, player, GameAnalysis.jobOf(r), onChanged) }) else null,
                    analyseOn = !GameAnalysis.busy,
                    mine = if (r.finished) ({ mineStart(ctx, player, r, w, ask = { asking = r }) { onChanged() } }) else null,
                    mineOn = !counting,
                    pgn = { pgnOf = r; saveOne.launch(Imports.fileName(r)) },
                    edit = { editing = r }, delete = { deleting = r },
                )
            }
        }
        Credits(w, Modifier.padding(bottom = 16.dp))
    }
    found?.let { f ->
        // «Чьи ходы разбирать?»: both sides, or a player by name (the most frequent first)
        val title = w.t(f.key, f.games.size) + (if (f.bad > 0) " " + w.t("impBad", f.bad) else "")
        val add = { who: String? ->
            found = null
            val now = System.currentTimeMillis()
            ImportStore.add(ctx, player.id, f.games.mapIndexed { i, g -> Imports.recOf(g, Imports.sideOf(g, who), now, i) })
            impToast(ctx, w.t("impAdded", f.games.size))
        }
        AskDialog(title, w.t("impWhose"), listOf<Pair<String, () -> Unit>>("♔♚ ${w.t("impBoth")}" to { add(null) }) +
            Imports.names(f.games).map { n -> "👤 $n" to { add(n) } }, w, onCancel = { found = null })
    }
    if (pasting) PasteDialog(w, onCancel = { pasting = false }) { text ->
        val (games, bad) = Imports.readPgn(text)
        if (games.isEmpty()) { impToast(ctx, w.t("impNoneText")); false }
        else { pasting = false; found = Found(games, bad, "impFoundText"); true }
    }
    editing?.let { r ->
        GameInfoDialog(r.nm.ifEmpty { null }, r.ds.ifEmpty { null }, "${r.W} — ${r.B}", w, onCancel = { editing = null }) { nm, ds ->
            ImportStore.setInfo(ctx, player.id, r.id, nm, ds); editing = null
        }
    }
    deleting?.let { r ->
        ConfirmDialog(w.t("gamesDeleteAsk"), yes = w.t("gamesDelete"), no = w.t("stay"),
            onYes = { ImportStore.remove(ctx, player.id, r.id); GameAnalysis.forget(ctx, player.id, r.id); deleting = null },   // its level and analysis go too
            onNo = { deleting = null })
    }
    asking?.let { r ->
        MineAskDialog(r, w, onCancel = { asking = null }) { c -> asking = null; mineGo(ctx, player, r, c, w) { onChanged() } }
    }
}

/** An opened game in the list (the site's .grow of «Анализ партии»): 📄 with the time under it; the name (or who played
 *  whom) with ✏️; «📄 <who — whom · >1-0 · за <name> · 32 хода», the description, the levels; the buttons beside it, or
 *  under it on a narrow phone, on one line (RowActions): 👁, 🔍 (until analysed), ➕ (finished), ⬇, 🗑. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ImpRow(r: ImpRec, w: Words, time: String, level: String?, open: () -> Unit, analyse: (() -> Unit)?, analyseOn: Boolean,
                   mine: (() -> Unit)?, mineOn: Boolean, pgn: () -> Unit, edit: () -> Unit, delete: () -> Unit) {
    val vs = "${r.W} — ${r.B}"
    val side = r.c?.let { w.t("impAs", r.name(it[0])) } ?: w.t("impBothShort")
    val sub = "📄 ${if (r.nm.isNotEmpty()) "$vs · " else ""}${r.R} · $side · ${w.t("gamesMoves", (r.moves.size + 1) / 2)}"
    val buttons: @Composable () -> Unit = {
        RowActions { short ->   // one line; too narrow — «🔍» alone (the site's fitRows)
            SmallIcon("👁", w.t("gvView"), open, bg = Sun)
            analyse?.let { AnalyseButton(w, short, analyseOn, it) }
            if (mine != null && mineOn) SmallIcon("➕", w.t("toMine"), mine)
            SmallIcon("⬇", w.t("gamesPgn"), pgn)
            SmallIcon("🗑", w.t("gamesDelete"), delete)
        }
    }
    val resWords = w.map("impResult")[r.R] ?: r.R
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val narrow = maxWidth < 560.dp
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Column(Modifier.width(40.dp).semantics { contentDescription = resWords }, horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("📄", fontSize = 24.sp, color = Ink, textAlign = TextAlign.Center)
                    Text(time, color = Muted, fontSize = 11.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                }
                Column(Modifier.weight(1f).clickable(onClick = open), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(r.nm.ifEmpty { vs }, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp, maxLines = 2, overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false))
                        Text("✏️", fontSize = 15.sp, modifier = Modifier.clip(RoundedCornerShape(8.dp)).clickable(onClick = edit)
                            .padding(horizontal = 6.dp, vertical = 2.dp).semantics { contentDescription = w.t("gInfo") })
                    }
                    Text(sub, color = Muted, fontWeight = FontWeight.Bold, fontSize = 13.sp, lineHeight = 17.sp)
                    if (r.ds.isNotEmpty()) Text(r.ds, color = Ink.copy(alpha = 0.8f), fontSize = 13.sp, lineHeight = 17.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    level?.let { Text(it, color = Ink, fontWeight = FontWeight.Bold, fontSize = 13.sp, lineHeight = 17.sp) }
                }
                if (!narrow) buttons()
            }
            if (narrow) Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.CenterEnd) { buttons() }
        }
    }
}

/** «Вставить PGN»: the text of one game or more; onGo(text) — read (true — it had games: closed). */
@Composable
private fun PasteDialog(w: Words, onCancel: () -> Unit, onGo: (String) -> Boolean) {
    var text by remember { mutableStateOf("") }
    val shape = RoundedCornerShape(14.dp)
    AlertDialog(
        onDismissRequest = onCancel,
        containerColor = Paper,
        shape = RoundedCornerShape(if (Edition.adult) 14.dp else 24.dp),
        title = { Text(w.t("impPasteH"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 19.sp, lineHeight = 24.sp) },
        text = {
            BasicTextField(
                value = text, onValueChange = { text = it }, minLines = 8, maxLines = 14,
                textStyle = LocalTextStyle.current.merge(TextStyle(color = Ink, fontSize = 14.sp, fontFamily = FontFamily.Monospace)),
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.None, autoCorrectEnabled = false),
                cursorBrush = SolidColor(Ink),
                modifier = Modifier.fillMaxWidth(),
                decorationBox = { inner ->
                    Box(Modifier.fillMaxWidth().clip(shape).background(Paper2).border(OutlineWidth, if (Edition.adult) Hairline else Ink, shape)
                        .padding(horizontal = 12.dp, vertical = 10.dp)) {
                        if (text.isEmpty()) Text(w.t("impPastePh"), color = Muted, fontSize = 14.sp, fontFamily = FontFamily.Monospace)
                        inner()
                    }
                },
            )
        },
        confirmButton = {
            Row {
                ChunkyButton(onClick = onCancel, bg = Paper, small = true) { Text(w.t("cancel"), color = Ink, fontWeight = FontWeight.ExtraBold) }
                Spacer(Modifier.width(10.dp))
                ChunkyButton(onClick = { val t = text.trim(); if (t.isNotEmpty()) onGo(t) }, small = true, enabled = text.isNotBlank()) {
                    Text(w.t("impPasteGo"), color = Ink, fontWeight = FontWeight.ExtraBold)
                }
            }
        },
    )
}

/* ================= a login's games on Lichess and Chess.com ================= */

/** The network for core Sites: a GET (15 s to connect, 30 to read), with who asks — as the sites want of scripts. */
object SiteNet : SiteFetch {
    override suspend fun get(url: String, accept: String?): SiteHttp = withContext(Dispatchers.IO) {
        val c = URL(url).openConnection() as HttpURLConnection
        try {
            c.connectTimeout = 15_000; c.readTimeout = 30_000
            c.setRequestProperty("User-Agent", "WiseChessCat-Android (+https://wisecatchess.com)")
            accept?.let { c.setRequestProperty("Accept", it) }
            val code = c.responseCode
            val body = (if (code in 200..299) c.inputStream else c.errorStream)?.use { it.readBytes().toString(Charsets.UTF_8) } ?: ""
            SiteHttp(code, body)
        } finally { c.disconnect() }
    }
}

/** The last login a player's games were looked at by, per site (the site's chesswisecat.lichess.v1 / .chesscom.v1:
 *  here in the app's preferences; not synced). */
object SiteLogins {
    private fun prefs(ctx: Context) = ctx.getSharedPreferences("sites", Context.MODE_PRIVATE)
    fun last(ctx: Context, site: Site, playerId: String): String? = prefs(ctx).getString("${site.storeKey}:$playerId", null)
    fun keep(ctx: Context, site: Site, playerId: String, login: String) { prefs(ctx).edit().putString("${site.storeKey}:$playerId", login).apply() }
}

/** «♞ Партии с Lichess» — the login (the last one asked, else the first nickname) and «Показать партии». */
@Composable
private fun LoginRow(site: Site, player: Player, w: Words, enabled: Boolean, onGo: (String) -> Unit) {
    val ctx = LocalContext.current
    var login by remember(player.id) { mutableStateOf(SiteLogins.last(ctx, site, player.id) ?: player.nicks?.firstOrNull() ?: "") }
    val go = {
        val u = login.trim()
        if (Site.goodLogin(u)) onGo(u) else impToast(ctx, w.t(site.code + "Bad"))
    }
    val shape = RoundedCornerShape(14.dp)
    Text("${if (site.code == "li") "♞" else "♟"} ${w.t(site.code + "Label")}", color = Ink, fontWeight = FontWeight.Bold, fontSize = 15.sp)
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        BasicTextField(
            value = login, onValueChange = { login = it.take(40) }, singleLine = true,
            textStyle = LocalTextStyle.current.merge(TextStyle(color = Ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.None, autoCorrectEnabled = false, imeAction = ImeAction.Search),
            keyboardActions = KeyboardActions(onSearch = { if (enabled) go() }),
            cursorBrush = SolidColor(Ink),
            modifier = Modifier.weight(1f),
            decorationBox = { inner ->
                Box(Modifier.fillMaxWidth().clip(shape).background(Paper2).border(OutlineWidth, if (Edition.adult) Hairline else Ink, shape)
                    .padding(horizontal = 12.dp, vertical = 10.dp)) {
                    if (login.isEmpty()) Text(w.t(site.code + "Ph"), color = Muted, fontSize = 16.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                    inner()
                }
            },
        )
        ChunkyButton(onClick = go, bg = Paper, small = true, enabled = enabled) {
            Text(w.t("liShow"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, maxLines = 1)
        }
    }
}

/**
 * The games of a login on a site (the site's sitePick): the player found — how many games in all and by speed (a speed
 * picked — its games from the newest); a page at a time («Ещё 20»), each: the colour and how it went, against whom (the
 * rating), when, the speed and clock, the result, how long, the opening; the ones opened before (here or in «Мои игры»)
 * — marked, not picked again; «Открыть выбранные (n)» → «Анализ партии», the player's side known.
 */
@Composable
private fun SitePickPage(player: Player, site: Site, login: String, onClose: () -> Unit) {
    BackHandler(onBack = onClose)
    val w = LocalWords.current
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var user by remember { mutableStateOf<SiteUser?>(null) }
    var say by remember { mutableStateOf(w.t(site.code + "Loading")) }
    var st by remember { mutableStateOf<SitePick?>(null) }
    var end by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(true) }
    val shown = remember { mutableStateListOf<SiteGame>() }
    val picked = remember { mutableStateMapOf<String, SiteGame>() }
    val had = remember { (ImportStore.of(ctx, player.id).mapNotNull { it.src } + player.games.orEmpty().mapNotNull { it.src }).filter { it.isNotEmpty() }.toSet() }
    fun total() { user?.let { u -> say = w.t("liTotal", u.total, shown.size) } }
    fun page() {
        val u = user ?: return; val s = st ?: return
        busy = true; say = w.t(site.code + "Loading")
        scope.launch {
            try {
                val gs = withContext(Dispatchers.Default) { site.page(SiteNet, u, s) }   // a month of Chess.com is big to read
                if (st !== s) return@launch   // another speed picked meanwhile
                shown.addAll(gs); end = s.end; total()
            } catch (e: Exception) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                android.util.Log.w("WiseCat", "${site.name}: $e"); say = w.t(site.code + "Fail")
            } finally { busy = false }
        }
    }
    LaunchedEffect(site, login) {
        try {
            val u = withContext(Dispatchers.Default) { site.user(SiteNet, login) }
            if (u == null) { say = w.t(site.code + "NoUser", login); busy = false; return@LaunchedEffect }
            SiteLogins.keep(ctx, site, player.id, u.name)
            user = u; st = SitePick(""); page()
        } catch (e: Exception) {
            if (e is kotlinx.coroutines.CancellationException) throw e
            android.util.Log.w("WiseCat", "${site.name}: $e"); say = w.t(site.code + "Fail"); busy = false
        }
    }
    val locale = Locale.forLanguageTag(w.lang)
    val dateFmt = remember(locale) { DateTimeFormatter.ofPattern("d MMM yyyy", locale) }
    val perfs = w.map("liPerf"); val results = w.map("liRes")
    // the top (the name, how many, the speeds) and the bottom («Ещё 20», «Открыть выбранные») stay; only the games scroll
    // between them (the site's .lilist in its window)
    BoxWithConstraints(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize().padding(horizontal = pageSide(maxWidth, 640.dp), vertical = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                IconBtn("✕", onClick = onClose, description = w.t("cancel"))
                Text(w.t(site.code + "Title", user?.name ?: login), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 22.sp, lineHeight = 27.sp,
                    modifier = Modifier.weight(1f), maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            Text(say, color = Muted, fontSize = 14.sp, lineHeight = 19.sp)
            user?.let { u ->
                // the speeds: all, then each the player has games of
                val items = listOf("" to "${w.t("liAll")} · ${u.total}") + site.perfs.filter { u.n(it) > 0 }.map { k -> k to "${perfs[k] ?: k} · ${u.n(k)}" }
                Segments(items, st?.perf ?: "", columns = minOf(3, items.size)) { k ->
                    if (!busy && st?.perf != k) { st = SitePick(k); shown.clear(); end = false; page() }
                }
            }
            if (user != null && (shown.isNotEmpty() || end)) SiteCard(Modifier.fillMaxWidth().weight(1f, fill = false)) {
                if (shown.isEmpty()) Text(w.t("liNone"), color = Muted, fontSize = 15.sp)
                LazyColumn(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    itemsIndexed(shown) { i, g ->
                        if (i > 0) Box(Modifier.fillMaxWidth().padding(bottom = 4.dp).heightIn(min = 1.dp).background(Grey.copy(alpha = 0.6f)))
                        PickRow(g, w, was = g.src in had, picked = g.src in picked, dateFmt = dateFmt, perfs = perfs, results = results) {
                            if (g.src in picked) picked.remove(g.src) else picked.put(g.src, g)
                        }
                    }
                }
            }
            if (user != null) Row(horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.End), verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth()) {
                if (!end) ChunkyButton(onClick = { if (!busy) page() }, bg = Paper, small = true, enabled = !busy) {
                    Text(w.t("liMore", Site.PAGE), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, maxLines = 1)
                }
                ChunkyButton(onClick = {
                    // «Открыть выбранные»: the newest first, the player's side known
                    val now = System.currentTimeMillis()
                    val recs = picked.values.sortedByDescending { it.t }.mapIndexedNotNull { i, g ->
                        Imports.readPgn(g.pgn).first.firstOrNull()?.let { r -> Imports.picked(g, r, now, i) }
                    }
                    onClose()
                    if (recs.isNotEmpty()) { ImportStore.add(ctx, player.id, recs); impToast(ctx, w.t("impAdded", recs.size)) }
                }, small = true, enabled = picked.isNotEmpty()) {
                    Text(w.t("liOpen", picked.size), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, maxLines = 1)
                }
            }
        }
    }
}

/** A game in the picker: ☐, the colour and how it went, against whom (the rating); when · the speed and clock · the result
 *  · how long · the opening. Opened before — ticked, paler, «уже открыта» first in that line (the name keeps its room). */
@Composable
private fun PickRow(g: SiteGame, w: Words, was: Boolean, picked: Boolean, dateFmt: DateTimeFormatter, perfs: Map<String, String>,
                    results: Map<String, String>, toggle: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp),
        modifier = Modifier.fillMaxWidth().alpha(if (was) 0.55f else 1f).clickable(enabled = !was, onClick = toggle)) {
        Checkbox(checked = was || picked, onCheckedChange = { toggle() }, enabled = !was,
            colors = CheckboxDefaults.colors(checkedColor = Ink, checkmarkColor = Paper, uncheckedColor = Muted, disabledCheckedColor = Muted))
        Text("${if (g.me == "w") "♔" else "♚"}${when (g.res) { "win" -> "🏆"; "loss" -> "🙀"; else -> "🤝" }}", fontSize = 16.sp, color = Ink)
        Column(Modifier.weight(1f)) {
            Text(w.tv("liVs", if (g.oppR.isNotEmpty()) "r" else "n", g.opp, g.oppR), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp,
                maxLines = 1, overflow = TextOverflow.Ellipsis)
            val speed = (perfs[g.speed] ?: g.speed) + (if (g.clock.isNotEmpty() && g.speed != "daily" && g.speed != "correspondence") " ${g.clock}" else "")
            val line = listOf(Instant.ofEpochMilli(g.t).atZone(ZoneId.systemDefault()).format(dateFmt), speed, results[g.res] ?: "",
                if (g.n > 0) w.t("gamesMoves", g.n) else "", g.opening).filter { it.isNotEmpty() }.joinToString(" · ")
            Text(if (was) buildAnnotatedString { withStyle(SpanStyle(fontWeight = FontWeight.ExtraBold)) { append(w.t("liHad")) }; append(" · $line") } else AnnotatedString(line),
                color = Muted, fontSize = 13.sp, lineHeight = 17.sp, maxLines = 3, overflow = TextOverflow.Ellipsis)
        }
    }
}
