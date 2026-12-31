package com.wisecatchess.app

import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.runtime.LaunchedEffect
import kotlinx.coroutines.delay
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.wisecatchess.core.Config
import com.wisecatchess.core.Family
import com.wisecatchess.core.FamilyStore
import com.wisecatchess.core.Player
import com.wisecatchess.core.Progress
import com.wisecatchess.core.PuzzlePicker


/** The site's avatars and the think-pause choices (src/game/progress.js AVATARS, config.js pauseOptions). */
val AVATARS = listOf("🦸", "🧚", "🧑‍🚀", "🦄", "🐱", "🦖")
val PAUSE_OPTIONS = listOf(0, 3, 5, 7, 10)   // the site's pauseOptions (v151); a pause kept as 2 s stays, its button just not lit
const val NAME_MAX = 14
/** The puzzle level set by hand: 0 … LEVEL_MAX (the site's Progress.LEVEL_MAX); empty — by the rating. */
const val LEVEL_MAX = 3000

/**
 * Who solves: the players of this phone; a tap chooses, ✏️ edits, "+" adds. The first start opens the
 * new player's form at once. Settings as on the site: language (the build's languages — Edition), name,
 * avatar, boy / girl (and "doesn't matter" if the build offers it; otherwise a new player is a boy until changed),
 * the pause after a mistake, the share of opening cards, the puzzle level (🎯: empty — by the rating, a number — puzzles
 * around it; the rating itself never changes by hand). Deleting asks to type the name (a child can't wipe a profile by tapping around).
 * The form speaks the language chosen in it. The look is the site's (v110): a card for every player; the form — a sheet
 * from the bottom (PlayerSheet: editing saves every change at once, «Done» only closes; a new player — on «Done»), on
 * tabs as the site's v149 — «Основное» (who, the language, delete), «Обучение» (the pause: none, 3, 5, 7, 10 s — v151;
 * the shares, the level), «Ники».
 * rev — App's «saved» counter: a player is changed in place (the same object), so Compose can't see it by itself;
 * the cards are drawn anew when it moves (a name changed in the form shows on its card at once). bookIds — the books
 * of the catalog (the form's «Вес обычных задач» counts the player's ⭐ books among them).
 */
@Composable
fun PlayersScreen(family: Family, rev: Int, bookIds: List<String>, onChanged: () -> Unit, onDone: () -> Unit) {
    var editing by remember { mutableStateOf<Player?>(null) }
    var creating by remember { mutableStateOf(family.players.isEmpty()) }   // the first start: the form at once
    if (creating || editing != null) PlayerSheet(
        player = editing,
        first = family.players.isEmpty(),
        bookIds = bookIds,
        onCreate = { name, avatar, gender, pause, lang, share, flow, level, mk, nicks ->
            val now = System.currentTimeMillis()
            val np = Player(id = FamilyStore.newId(), name = name, avatar = avatar, gender = gender, pauseSec = pause,
                lang = lang, openingShare = share, bookFlow = flow, level = level, mistakeShare = mk, createdAt = now, updatedAt = now)
            np.nicks = nicks.toMutableList().ifEmpty { null }
            family.players += np; family.currentId = np.id
            onChanged(); creating = false; onDone()
        },
        onEdited = onChanged,
        onDelete = editing?.let { p -> {
            family.players.removeAll { it.id == p.id }
            if (family.currentId == p.id) family.currentId = family.players.firstOrNull()?.id
            onChanged(); editing = null
            if (family.players.isEmpty()) creating = true
        } },
        onClose = { editing = null; creating = false },
        // the first start: the family may already be in the account (the site) — take it instead of typing
        footer = if (family.players.isEmpty()) ({ AccountCard(family, onLoaded = { onChanged(); creating = false; onDone() }) }) else null,
    )
    BackHandler(onBack = onDone)
    val w = LocalWords.current
    val lying = screenShape().lying
    // upright: the cards, the account under them; lying: the cards on the left, the account on the right
    TwoPanePage(
        left = {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                IconBtn("←", onClick = onDone)
                Text(w.t("whoSolves"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 26.sp)
            }
            // the cards in rows (the site's .pcard): the chosen one sun-soft; ✏️ in the corner; the last — "+ new player";
            // two in a row, more when lying and there is room
            val cards: List<Player?> = family.players + listOf(null)
            BoxWithConstraints(Modifier.fillMaxWidth()) {
                val cols = if (lying) maxOf(2, ((maxWidth + 14.dp) / 174.dp).toInt()) else 2
                key(rev) { Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    for (row in cards.chunked(cols)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(14.dp), modifier = Modifier.fillMaxWidth()) {
                            for (p in row) {
                                if (p == null) NewPlayerCard(w.t("newPlayer"), Modifier.weight(1f)) { creating = true }
                                else PlayerCard(p, p.id == family.current?.id, Modifier.weight(1f),
                                    onPick = { family.currentId = p.id; onChanged(); onDone() }, onEdit = { editing = p })
                            }
                            repeat(cols - row.size) { Spacer(Modifier.weight(1f)) }
                        }
                    }
                } }
            }
        },
        right = { AccountCard(family, onLoaded = onChanged) },
    )
}

private val CARD_HEIGHT = 172.dp

@Composable
private fun PlayerCard(p: Player, on: Boolean, modifier: Modifier, onPick: () -> Unit, onEdit: () -> Unit) {
    Box(modifier.height(CARD_HEIGHT)) {
        Column(
            Modifier.fillMaxSize().padding(top = 8.dp, end = 8.dp).chunky(if (on) SunSoft else Paper, radius = 22.dp)
                .clickable(onClick = onPick).padding(10.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
        ) {
            AvatarCircle(p.avatar, 64.dp)
            Text(p.name, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("🏅 ${p.rating}${p.level?.let { " · 🎯 $it" } ?: ""} · ⭐ ${p.points}", color = Ink, fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        // the pencil sits on the card's corner, as on the site
        Box(
            Modifier.align(Alignment.TopEnd).size(40.dp).clip(CircleShape).background(Paper).border(OutlineWidth, if (Edition.adult) Hairline else Ink, CircleShape).clickable(onClick = onEdit),
            contentAlignment = Alignment.Center,
        ) { Text("✏️", fontSize = 17.sp) }
    }
}

@Composable
private fun NewPlayerCard(label: String, modifier: Modifier, onClick: () -> Unit) {
    Column(
        modifier.height(CARD_HEIGHT).padding(top = 8.dp, end = 8.dp, bottom = 5.dp)
            .drawBehind {
                val r = 22.dp.toPx()
                drawRoundRect(if (Edition.adult) Muted else Ink, cornerRadius = CornerRadius(r, r),
                    style = Stroke(width = OutlineWidth.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(14f, 10f))))
            }
            .clip(RoundedCornerShape(22.dp)).clickable(onClick = onClick).padding(10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
    ) {
        Text("+", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 40.sp)
        Text(label, color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp, textAlign = TextAlign.Center)
    }
}

/**
 * Create (player = null) or edit a player — a sheet that comes up from the bottom (the site's .psheet). Editing saves
 * every change at once (typing — a moment after the last key; a quiet «✓ Saved» in the head) — «Done» only closes.
 * Creating keeps a draft until «Done» (closing the sheet drops it). The form speaks the language chosen in it.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PlayerSheet(
    player: Player?,
    first: Boolean,
    bookIds: List<String>,
    onCreate: (name: String, avatar: String, gender: String, pause: Int, lang: String, share: Int, flow: Int, level: Int?, mk: Int, nicks: List<String>) -> Unit,
    onEdited: () -> Unit,
    onDelete: (() -> Unit)?,
    onClose: () -> Unit,
    footer: (@Composable () -> Unit)? = null,
) {
    var name by remember { mutableStateOf(player?.name ?: "") }
    var avatar by remember { mutableStateOf(player?.avatar ?: AVATARS[0]) }
    // without "doesn't matter" in this build: a boy until changed (a player saved as "n" — on the site — too)
    var gender by remember { mutableStateOf(player?.gender?.takeIf { it == "m" || it == "f" || (it == "n" && Edition.genderNeutral) } ?: Edition.defaultGender) }
    var pause by remember { mutableStateOf(player?.pauseSec ?: Config.MISTAKE_PAUSE_SEC) }
    var lang by remember { mutableStateOf(Edition.langOf(player)) }
    var share by remember { mutableStateOf(player?.openingShare ?: Config.DRILL_DEFAULT_SHARE) }
    var flow by remember { mutableStateOf(player?.let { PuzzlePicker.flowWeight(it) } ?: Config.BOOK_FLOW) }
    var mk by remember { mutableStateOf(player?.mistakeShare ?: 0) }
    var level by remember { mutableStateOf(player?.level?.toString() ?: "") }
    // the nicknames on chess sites, typed through commas (the site's v141): «В мои игры» knows the child's side by them
    var nk by remember { mutableStateOf(player?.nicks?.joinToString(", ") ?: "") }
    var deleting by remember { mutableStateOf(false) }
    // the form on tabs (the site's v149): «Основное» (who, the language, delete), «Обучение» (the pause, the shares, the
    // level), «Ники»; one at a time, the values kept across them (a new player's draft too)
    var tab by remember { mutableStateOf("who") }
    val scroll = rememberScrollState()
    LaunchedEffect(tab) { scroll.scrollTo(0) }
    var saved by remember { mutableStateOf(0) }       // bumps on every save: «✓ Saved» shows for a moment
    var showSaved by remember { mutableStateOf(false) }
    val w = Words(lang, gender)      // the form speaks the language chosen in it
    val genders = w.map("genders")
    val levelOf = { level.trim().toIntOrNull()?.coerceIn(0, LEVEL_MAX) }   // empty — by the rating

    // editing: the form's values → the player, if anything changed (then the family is saved and goes to the account).
    // Nothing is written until the form itself is changed: a value the form shows differently from the player's (a
    // site player's "doesn't matter" shown as a boy, a language this build hasn't) is not written by opening it.
    val initial = remember { listOf(name, avatar, gender, pause, lang, share, flow, level, mk, nk) }
    var touched by remember { mutableStateOf(false) }
    fun saveNow() {
        val p = player ?: return
        if (!touched && listOf(name, avatar, gender, pause, lang, share, flow, level, mk, nk) == initial) return
        touched = true
        val nm = name.trim().ifEmpty { p.name }
        val lv = levelOf()
        val nicks = Progress.nicksOf(nk)
        if (p.name == nm && p.avatar == avatar && p.gender == gender && p.pauseSec == pause && p.lang == lang && p.openingShare == share && p.bookFlow == flow && p.level == lv && p.mistakeShare == mk
            && p.nicks.orEmpty() == nicks) return
        p.name = nm; p.avatar = avatar; p.gender = gender; p.pauseSec = pause; p.lang = lang; p.openingShare = share; p.bookFlow = flow; p.level = lv
        p.mistakeShare = mk
        p.nicks = nicks.toMutableList().ifEmpty { null }
        p.updatedAt = System.currentTimeMillis()
        onEdited(); saved++
    }
    if (player != null) {
        LaunchedEffect(avatar, gender, pause, lang, share, flow, mk) { saveNow() }    // a tap — at once
        LaunchedEffect(name, level, nk) { delay(400); saveNow() }                // typing — a moment after the last key
    }
    LaunchedEffect(saved) { if (saved > 0) { showSaved = true; delay(1400); showSaved = false } }
    val close = { if (player != null) saveNow(); onClose() }
    val done = { if (player == null) onCreate(name.trim().ifEmpty { w.t("defaultName") }, avatar, gender, pause, lang, share, flow, levelOf(), mk, Progress.nicksOf(nk)) else close() }

    val state = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = close,
        sheetState = state,
        containerColor = Paper,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
    ) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(scroll).padding(start = 16.dp, end = 16.dp, bottom = 24.dp).imePadding(),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // the head: the title, «✓ Saved», «Done»
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(w.t(if (player != null) "editPlayer" else if (first) "helloName" else "newPlayer"),
                    color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 22.sp, modifier = Modifier.weight(1f))
                if (showSaved) Text("✓ ${w.t("saved")}", color = Color(0xFF1F8A4C), fontWeight = FontWeight.Bold, fontSize = 13.sp)
                ChunkyButton(onClick = done, small = true) { Text(w.t("done"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp) }
            }
            // the tabs (the site's .pf-tabs: 🙂 Основное, 🎓 Обучение, ♟ Ники)
            Segments(listOf("who" to "🙂 ${w.t("pfTab_who")}", "learn" to "🎓 ${w.t("pfTab_learn")}", "nicks" to "♟ ${w.t("pfTab_nicks")}"), tab) { tab = it }
            if (tab == "who") {
            // who: the avatar big, the name beside it; the avatars under them
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                AvatarCircle(avatar, 64.dp)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(w.t("name"), color = Muted, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    NameField(name, w.t("namePh")) { name = it.take(NAME_MAX) }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                for (a in AVATARS) {
                    val on = a == avatar
                    val shape = RoundedCornerShape(12.dp)
                    Box(
                        Modifier.weight(1f).aspectRatio(1f).clip(shape).background(if (on) SunSoft else Paper2)
                            .border(OutlineWidth, if (on) Ink else Color.Transparent, shape).clickable { avatar = a },
                        contentAlignment = Alignment.Center,
                    ) { Text(a, fontSize = 26.sp) }
                }
            }
            // the language and boy / girl
            FormGroup {
                if (Edition.langs.size > 1) {
                    Label(w.t("language"))
                    // more than three languages: three in a row, the flag above the name (as on the site)
                    val many = Edition.langs.size > 3
                    Segments(
                        Edition.langs.map { it to "${Edition.flags[it] ?: ""}${if (many) "\n" else " "}${Edition.names[it] ?: it}" },
                        lang, columns = if (many) 3 else Edition.langs.size,
                    ) { lang = it }
                }
                Label(w.t("genderQ"))
                val genderList = listOf("m" to "👦 ${genders["m"]}", "f" to "👧 ${genders["f"]}") + if (Edition.genderNeutral) listOf("n" to "🙂 ${genders["n"]}") else emptyList()
                Segments(genderList, gender) { gender = it }
            }
            if (onDelete != null && player != null) {
                TextButton(onClick = { deleting = true }, modifier = Modifier.fillMaxWidth()) { Text("🗑 ${w.t("delPlayer")}", color = Color(0xFFB3261E), fontWeight = FontWeight.Bold) }
            }
            }
            // the pause, the openings in lessons, the puzzle level
            if (tab == "learn") FormGroup {
                Label(w.t("pauseLabel"))
                Segments(PAUSE_OPTIONS.map { it to (if (it == 0) w.t("none") else w.t("sec", it)) }, pause) { pause = it }
                // how often a lesson gives an opening card instead of a puzzle: a slider, its word and % beside the label
                val shares = w.map("drillShares")
                val si = Config.DRILL_SHARES.indexOf(share).coerceAtLeast(0)
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 4.dp)) {
                    Text("♞ ${w.t("drillShareLabel")}", color = Ink, fontWeight = FontWeight.Bold, fontSize = 16.sp, modifier = Modifier.weight(1f))
                    Text("${shares[si.toString()] ?: ""} · ${Config.DRILL_SHARES[si]}%", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp)
                }
                Slider(
                    value = si.toFloat(), onValueChange = { share = Config.DRILL_SHARES[Math.round(it).coerceIn(0, Config.DRILL_SHARES.size - 1)] },
                    valueRange = 0f..(Config.DRILL_SHARES.size - 1).toFloat(), steps = Config.DRILL_SHARES.size - 2,
                    colors = SliderDefaults.colors(thumbColor = Sun, activeTrackColor = Meadow, inactiveTrackColor = Grey, activeTickColor = Ink.copy(alpha = 0.4f), inactiveTickColor = Ink.copy(alpha = 0.3f)),
                )
                // how often a lesson gives one of the child's own mistakes («Ошибки», the site's v132): the same shares;
                // the two together above 100 % — no puzzles, said under it
                val mks = w.map("mkShares")
                val mi = Config.DRILL_SHARES.indexOf(mk).coerceAtLeast(0)
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 4.dp)) {
                    Text("💡 ${w.t("mkShareLabel")}", color = Ink, fontWeight = FontWeight.Bold, fontSize = 16.sp, modifier = Modifier.weight(1f))
                    Text("${mks[mi.toString()] ?: ""} · ${Config.DRILL_SHARES[mi]}%", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp)
                }
                Slider(
                    value = mi.toFloat(), onValueChange = { mk = Config.DRILL_SHARES[Math.round(it).coerceIn(0, Config.DRILL_SHARES.size - 1)] },
                    valueRange = 0f..(Config.DRILL_SHARES.size - 1).toFloat(), steps = Config.DRILL_SHARES.size - 2,
                    colors = SliderDefaults.colors(thumbColor = Sun, activeTrackColor = Meadow, inactiveTrackColor = Grey, activeTickColor = Ink.copy(alpha = 0.4f), inactiveTickColor = Ink.copy(alpha = 0.3f)),
                )
                if (share + mk > 100) Text(w.t("mkShareOver", share + mk), color = Muted, fontSize = 13.sp, lineHeight = 17.sp)
                // the weight of the normal flow beside the player's ⭐ books (the site's v115): 0…10, what it gives now under it
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 4.dp)) {
                    Text("📚 ${w.t("bookFlowLabel")}", color = Ink, fontWeight = FontWeight.Bold, fontSize = 16.sp, modifier = Modifier.weight(1f))
                    Text("$flow", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp)
                }
                Slider(
                    value = flow.toFloat(), onValueChange = { flow = Math.round(it).coerceIn(0, Config.BOOK_FLOW_MAX) },
                    valueRange = 0f..Config.BOOK_FLOW_MAX.toFloat(), steps = Config.BOOK_FLOW_MAX - 1,
                    colors = SliderDefaults.colors(thumbColor = Sun, activeTrackColor = Meadow, inactiveTrackColor = Grey, activeTickColor = Ink.copy(alpha = 0.4f), inactiveTickColor = Ink.copy(alpha = 0.3f)),
                )
                run {
                    val probe = Player(id = "probe", name = "", bookFlow = flow, books = player?.books ?: mutableMapOf())
                    val n = PuzzlePicker.moreCount(bookIds, probe)
                    val pct = { x: Double -> Math.round(x * 100).toInt() }
                    Text(w.tv("bookFlowHint", if (n == 0) "none" else if (flow == 0) "zero" else "some", flow, n,
                        pct(PuzzlePicker.flowShare(probe, n)), pct(PuzzlePicker.moreShare(probe, n))),
                        color = Muted, fontSize = 13.sp, lineHeight = 17.sp)
                }
                // the puzzle level (the site's form: a number, empty — by the rating)
                Label("🎯 ${w.t("levelLabel")}")
                NameField(level, w.t("levelAuto"), number = true) { v -> level = v.filter { it.isDigit() }.take(4) }
                Text(w.t("levelHint", player?.rating ?: Config.RATING_START), color = Muted, fontSize = 13.sp, lineHeight = 17.sp)
            }
            // the nicknames on chess sites (the site's v141; in the account too)
            if (tab == "nicks") FormGroup {
                Label("♟ ${w.t("nicksLabel")}")
                NameField(nk, w.t("nicksPh"), plain = true) { nk = it.take(400) }
                Text(w.t("nicksHint"), color = Muted, fontSize = 13.sp, lineHeight = 17.sp)
            }
            footer?.invoke()
        }
    }
    if (deleting && player != null && onDelete != null) {
        var typed by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { deleting = false },
            title = { Text(w.t("delTitle", player.name), fontWeight = FontWeight.ExtraBold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(w.t("delWarn", player.rating, player.played))
                    Text(w.t("delType", player.name))
                    NameField(typed, "") { typed = it }
                }
            },
            confirmButton = {
                TextButton(onClick = { deleting = false; onDelete() }, enabled = typed.trim().lowercase() == player.name.trim().lowercase()) {
                    Text(w.t("delYes"), color = Color(0xFFB3261E), fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = { TextButton(onClick = { deleting = false }) { Text(w.t("cancel")) } },
            shape = RoundedCornerShape(24.dp),
        )
    }
}

/** A group of the form's rows on paper-2 (the site's .pf-group). */
@Composable
private fun FormGroup(content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Paper2.copy(alpha = 0.6f)).padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp), content = content)
}

@Composable
private fun Label(text: String) = Text(text, color = Ink, fontWeight = FontWeight.Bold, fontSize = 16.sp, modifier = Modifier.padding(top = 4.dp))

/** A text field as on the site (.field input): paper-2, an ink outline, big bold letters; the hint when empty. */
@Composable
private fun NameField(value: String, hint: String, number: Boolean = false, plain: Boolean = false, onChange: (String) -> Unit) {
    val shape = RoundedCornerShape(16.dp)
    BasicTextField(
        value = value, onValueChange = onChange, singleLine = true,
        keyboardOptions = when {   // plain — nicknames: as typed (no capitals, no corrections)
            number -> KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Done)
            plain -> KeyboardOptions(capitalization = KeyboardCapitalization.None, autoCorrectEnabled = false, imeAction = ImeAction.Done)
            else -> KeyboardOptions.Default
        },
        textStyle = LocalTextStyle.current.merge(TextStyle(color = Ink, fontSize = 20.sp, fontWeight = FontWeight.Bold)),
        cursorBrush = SolidColor(Ink),
        modifier = Modifier.fillMaxWidth(),
        decorationBox = { inner ->
            Box(Modifier.fillMaxWidth().clip(shape).background(Paper2).border(OutlineWidth, if (Edition.adult) Hairline else Ink, shape).padding(horizontal = 14.dp, vertical = 12.dp)) {
                if (value.isEmpty() && hint.isNotEmpty()) Text(hint, color = Muted, fontSize = 20.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                inner()
            }
        },
    )
}

/** Choices, one of them on (the site's .seg / .segb): `columns` in a row, rows of the same height. */
@Composable
fun <T> Segments(items: List<Pair<T, String>>, value: T, columns: Int = items.size, onPick: (T) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
        for (row in items.chunked(maxOf(1, columns))) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
                for ((v, label) in row) {
                    val on = v == value
                    val shape = RoundedCornerShape(12.dp)
                    Box(
                        Modifier.weight(1f).fillMaxHeight().clip(shape).background(if (on) SunSoft else Paper2)
                            .border(OutlineWidth, if (on) Ink else Color.Transparent, shape)
                            .clickable { onPick(v) }.padding(vertical = 9.dp, horizontal = 2.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(label, color = Ink, fontWeight = FontWeight.Bold, fontSize = 14.sp, lineHeight = 17.sp, textAlign = TextAlign.Center)
                    }
                }
                repeat(columns - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}
