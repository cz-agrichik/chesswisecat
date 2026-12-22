package com.wisecatchess.app

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.DialogProperties
import com.wisecatchess.core.Family
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.text.DateFormat
import java.util.Date

private val ErrorRed = Color(0xFFB3261E)

/**
 * "Progress in the account" on the players screen (the rules — Sync.kt, as the site's): sign in with Google; then
 * either the phone is linked — its progress goes to the account (the main device) — or it is stale (another device
 * played: load the fresh progress), or not linked yet: see the account's family and put it on this phone (after a
 * question if the phone has players of its own), or — the account being empty — save the phone's family there.
 */
/** What a failed Google sign-in says (Cloud.SignInFailed): the reason in words, then Google's own words in brackets —
    the person can send them to us. */
private fun signInError(w: Words, e: Cloud.SignInFailed): String {
    val why = when (e.kind) {
        Cloud.SignInFailed.Kind.SETUP -> w.app("accSetupFail")
        Cloud.SignInFailed.Kind.NO_ACCOUNT -> w.app("accNoAccount")
        Cloud.SignInFailed.Kind.NO_NET -> w.app("accNoNet")
        Cloud.SignInFailed.Kind.OTHER -> w.app("accSignInFail")
    }
    return if (e.detail.isBlank()) why else "$why\n(${e.detail.take(200)})"
}

@Composable
fun AccountCard(family: Family, onLoaded: () -> Unit) {
    val ctx = LocalContext.current
    val w = LocalWords.current
    val scope = rememberCoroutineScope()
    var user by remember { mutableStateOf(runCatching { Cloud.user(ctx) }.getOrNull()) }
    var remote by remember { mutableStateOf<Cloud.Remote?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var asking by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }   // the «Удалить аккаунт» question is open
    var info by remember { mutableStateOf<String?>(null) }   // «Аккаунт удалён…»
    // signed out by itself (the account deleted on another device — Sync.gone): the card follows
    LaunchedEffect(Sync.linkedTo) { if (Sync.linkedTo == null && user != null) user = runCatching { Cloud.user(ctx) }.getOrNull() }

    fun read(u: Cloud.User) = scope.launch {
        busy = true; error = null
        try { remote = withContext(Dispatchers.IO) { Cloud.read(ctx, u) } } catch (e: Exception) { error = w.app("accNoNet") }
        busy = false
    }
    fun report(r: Sync.Result) {
        when (r) {
            Sync.Result.DONE -> { remote = null; onLoaded() }
            Sync.Result.CHANGED -> { remote = null; error = w.app("accChanged") }
            Sync.Result.OFFLINE -> error = w.app("accNoNet")
            Sync.Result.EMPTY -> { remote = null; error = w.app("accEmpty") }
        }
    }
    fun take(r: Cloud.Remote) = scope.launch { busy = true; error = null; report(Sync.take(ctx, family, r)); busy = false }
    fun give(r: Cloud.Remote) = scope.launch { busy = true; error = null; report(Sync.give(ctx, family, r)); busy = false }

    SiteCard(Modifier.fillMaxWidth()) {
        Text("☁️ ${w.t("accTitle")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp)
        val u = user
        when {
            u == null -> {
                Text(w.app("accIntro"), color = Ink.copy(alpha = 0.75f), fontSize = 14.sp)
                // as on the site: a sun button with the G in a white circle
                ChunkyButton(
                    onClick = {
                        scope.launch {
                            busy = true; error = null; info = null
                            try { Cloud.signIn(ctx)?.let { user = it; read(it) } }
                            catch (e: Cloud.SignInFailed) { error = signInError(w, e) }
                            catch (e: Exception) { error = w.app("accSignInFail") + "\n(" + (e.message ?: e.toString()) + ")" }
                            busy = false
                        }
                    },
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Box(Modifier.size(28.dp).clip(CircleShape).background(Paper).border(2.dp, Ink, CircleShape), contentAlignment = Alignment.Center) {
                        Text("G", color = Color(0xFF4285F4), fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
                    }
                    Text(w.app("accSignIn"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp)
                }
            }
            Sync.linked(u) && Sync.stale != null -> {
                Text("${u.name}  ·  ${u.email}", color = Ink, fontWeight = FontWeight.Bold)
                StaleBlock(family, onLoaded)
            }
            Sync.linked(u) -> {
                Text("${u.name}  ·  ${u.email}", color = Ink, fontWeight = FontWeight.Bold)
                Text(w.app("accSyncOn"), color = Ink, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                Text(w.t("accIn"), color = Ink.copy(alpha = 0.75f), fontSize = 13.sp)
                if (Sync.pending && Sync.failing) Text("⏳ ${w.t("accUnsent")}", color = Muted, fontSize = 13.sp)
            }
            else -> {
                Text("${u.name}  ·  ${u.email}", color = Ink, fontWeight = FontWeight.Bold)
                val r = remote
                when {
                    busy -> Text("…", color = Ink)
                    r == null -> TextButton(onClick = { read(u) }) { Text(w.app("accRead"), color = Ink) }
                    r.familyJson == null -> {
                        // the account is empty: the phone's family can go there
                        Text(w.app("accEmpty"), color = Ink)
                        if (family.players.isNotEmpty()) {
                            ChunkyButton(onClick = { give(r) }, modifier = Modifier.fillMaxWidth()) {
                                Text(w.app("accPushHere"), color = Ink, fontWeight = FontWeight.ExtraBold)
                            }
                            Text(w.app("accLoadNote"), color = Muted, fontSize = 13.sp)
                        }
                    }
                    else -> {
                        for (p in r.family?.players.orEmpty()) Text("${p.avatar} ${p.name}   🏅 ${p.rating}   ⭐ ${p.points}", color = Ink, fontSize = 16.sp)
                        if (r.device != null || r.updatedAt != null) Text(
                            w.app("accMain") + " " + listOfNotNull(r.device, r.updatedAt?.let { DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(Date(it)) }).joinToString(", "),
                            color = Ink.copy(alpha = 0.7f), fontSize = 13.sp,
                        )
                        ChunkyButton(
                            onClick = { if (Sync.phoneHasOwn(family, r)) asking = true else take(r) },
                            modifier = Modifier.fillMaxWidth(),
                        ) { Text(w.app("accLoad"), color = Ink, fontWeight = FontWeight.ExtraBold) }
                        Text(w.app("accLoadNote"), color = Muted, fontSize = 13.sp)
                    }
                }
            }
        }
        if (u != null) Row(verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = { Cloud.signOut(ctx); Sync.unlink(); user = null; remote = null; info = null }) {
                Text(w.t("accOut"), color = Ink.copy(alpha = 0.7f))
            }
            // deleting the account for good (Google Play's rule; the site's .accdel): quiet, red, behind a question
            TextButton(onClick = { error = null; deleting = true }, enabled = !busy) {
                Text(w.t("accDelete"), color = ErrorRed, fontSize = 14.sp, textDecoration = TextDecoration.Underline)
            }
        }
        info?.let { Text(it, color = Ink, fontWeight = FontWeight.Bold, fontSize = 14.sp) }
        error?.let { Text(it, color = ErrorRed, fontSize = 12.sp) }
        // what is kept where (the site's .accprivacy): the policy page of the site, which covers the app too
        val uri = LocalUriHandler.current
        TextButton(onClick = { uri.openUri("https://wisecatchess.com/privacy.html") }) {
            Text(w.t("accPrivacy"), color = Ink.copy(alpha = 0.7f), fontSize = 13.sp, textDecoration = TextDecoration.Underline)
        }
    }

    val du = user
    if (deleting && du != null) DeleteDialog(busy, onCancel = { deleting = false }) {
        scope.launch {
            busy = true; error = null
            val res = Cloud.deleteAccount(ctx, du)
            busy = false; deleting = false
            when (res) {
                Cloud.Deleted.DONE -> { Sync.unlink(); user = null; remote = null; info = w.t("accToastDeleted") }
                Cloud.Deleted.CANCELLED -> {}
                Cloud.Deleted.MISMATCH -> error = w.t("accDelMismatch", "Google")
                Cloud.Deleted.OFFLINE -> error = w.app("accNoNet")
                Cloud.Deleted.FAILED -> error = w.t("accDelFailed")
            }
        }
    }

    val r = remote
    if (asking && r != null) AlertDialog(
        onDismissRequest = { asking = false },
        title = { Text(w.app("accLoad")) },
        text = { Text(w.app("accLoadWarn")) },
        confirmButton = {
            TextButton(onClick = { asking = false; take(r) }) { Text(w.app("accLoadYes"), color = ErrorRed) }
        },
        dismissButton = { TextButton(onClick = { asking = false }) { Text(w.t("cancel")) } },
        shape = RoundedCornerShape(24.dp),
    )
}

/** «Удалить аккаунт навсегда?» — as the site's: what goes, what stays; «Удалить навсегда» comes alive after 3 seconds
 *  (not to press it with a double tap or by habit). */
@Composable
private fun DeleteDialog(busy: Boolean, onCancel: () -> Unit, onYes: () -> Unit) {
    val w = LocalWords.current
    var left by remember { mutableIntStateOf(3) }
    LaunchedEffect(Unit) { while (left > 0) { delay(1000); left-- } }
    AlertDialog(
        onDismissRequest = { if (!busy) onCancel() },
        title = { Text(w.t("accDelTitle"), color = Ink, fontWeight = FontWeight.ExtraBold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(w.tv("accDelText", "g"), color = Ink, fontSize = 15.sp)
                Text(w.t("accDelUndo"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp)
            }
        },
        confirmButton = {
            TextButton(onClick = onYes, enabled = left == 0 && !busy) {
                Text(if (busy) w.t("accDeleting") else if (left > 0) "${w.t("accDelYes")} ($left)" else w.t("accDelYes"),
                    color = if (left == 0 && !busy) ErrorRed else Muted, fontWeight = FontWeight.ExtraBold)
            }
        },
        dismissButton = { TextButton(onClick = onCancel, enabled = !busy) { Text(w.t("accBack"), color = Ink) } },
        shape = RoundedCornerShape(24.dp),
    )
}

/** The account was deleted on another device and this phone signed out (Sync.gone): said once, over every screen. */
@Composable
fun GoneDialog() {
    val w = LocalWords.current
    AlertDialog(
        onDismissRequest = { Sync.goneNotice = false },
        text = { Text(w.t("accGone"), color = Ink, fontSize = 15.sp) },
        confirmButton = { TextButton(onClick = { Sync.goneNotice = false }) { Text("OK", color = Ink, fontWeight = FontWeight.ExtraBold) } },
        shape = RoundedCornerShape(24.dp),
    )
}

/** The question over every screen while the phone is stale (App): it can't be closed — as the site's sticky dialog. */
@Composable
fun StaleDialog(family: Family, onLoaded: () -> Unit) {
    AlertDialog(
        onDismissRequest = {},
        properties = DialogProperties(dismissOnBackPress = false, dismissOnClickOutside = false),
        confirmButton = {},
        text = { Column(verticalArrangement = Arrangement.spacedBy(10.dp)) { StaleBlock(family, onLoaded) } },
        shape = RoundedCornerShape(24.dp),
    )
}

/**
 * This phone is stale (Sync.stale): someone played under the account on another device, the fresh progress is there.
 * One thing to do (as on the site): load it — and the phone is the main device again. Put it in a column (a card).
 */
@Composable
fun StaleBlock(family: Family, onLoaded: () -> Unit) {
    val ctx = LocalContext.current
    val w = LocalWords.current
    val scope = rememberCoroutineScope()
    val s = Sync.stale ?: return
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    Text(w.t("accStaleTitle"), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
    Text(w.t("accStaleText"), color = Ink, fontSize = 14.sp)
    val at = s.at?.let { DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(Date(it)) } ?: "—"
    Text(w.t("accStaleWho", s.device ?: "—", at), color = Muted, fontSize = 13.sp)
    Text(w.t("accStaleHere", Cloud.deviceName()), color = Muted, fontSize = 13.sp)
    ChunkyButton(
        onClick = {
            scope.launch {
                busy = true; error = null
                val r = Sync.adopt(ctx, family)
                busy = false
                if (r == Sync.Result.DONE) onLoaded() else error = w.t("accAdoptFailed")
            }
        },
        enabled = !busy,
        modifier = Modifier.fillMaxWidth(),
    ) { Text(w.t(if (busy) "accAdopting" else "accAdopt"), color = Ink, fontWeight = FontWeight.ExtraBold) }
    error?.let { Text(it, color = ErrorRed, fontSize = 13.sp) }
}
