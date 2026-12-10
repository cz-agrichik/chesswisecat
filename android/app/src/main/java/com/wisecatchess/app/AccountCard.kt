package com.wisecatchess.app

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.wisecatchess.core.Family
import kotlinx.coroutines.launch
import java.text.DateFormat
import java.util.Date


/**
 * "Progress in the account" on the players screen — READ ONLY for now: sign in with Google, see the family
 * in the account, put it on this phone (replacing this phone's players, after a question). Nothing goes back.
 */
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
    var done by remember { mutableStateOf(false) }

    fun read(u: Cloud.User) = scope.launch {
        busy = true; error = null
        try { remote = Cloud.read(ctx, u) } catch (e: Exception) { error = e.message ?: e.toString() }
        busy = false
    }

    SiteCard(Modifier.fillMaxWidth()) {
        Text("☁️ ${w.t("accTitle")}", color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp)
        Text(w.app("accReadOnly"), color = Ink.copy(alpha = 0.7f), fontSize = 13.sp)
        val u = user
        if (u == null) {
            // as on the site: a sun button with the G in a white circle
            ChunkyButton(
                onClick = {
                    scope.launch {
                        busy = true; error = null
                        try { Cloud.signIn(ctx)?.let { user = it; read(it) } } catch (e: Exception) { error = e.message ?: e.toString() }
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
        } else {
            Text("${u.name}  ·  ${u.email}", color = Ink, fontWeight = FontWeight.Bold)
            val r = remote
            when {
                busy -> Text("…", color = Ink)
                r == null -> TextButton(onClick = { read(u) }) { Text(w.app("accRead"), color = Ink) }
                r.family == null -> Text(w.app("accEmpty"), color = Ink)
                else -> {
                    for (p in r.family.players) Text("${p.avatar} ${p.name}   🏅 ${p.rating}   ⭐ ${p.points}", color = Ink, fontSize = 16.sp)
                    if (r.device != null || r.updatedAt != null) Text(
                        w.app("accMain") + " " + listOfNotNull(r.device, r.updatedAt?.let { DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(Date(it)) }).joinToString(", "),
                        color = Ink.copy(alpha = 0.7f), fontSize = 13.sp,
                    )
                    if (done) Text("✅ " + w.app("accLoaded"), color = Color(0xFF2E7D32), fontWeight = FontWeight.Bold)
                    else ChunkyButton(onClick = { asking = true }, modifier = Modifier.fillMaxWidth()) {
                        Text(w.app("accLoad"), color = Ink, fontWeight = FontWeight.ExtraBold)
                    }
                }
            }
            TextButton(onClick = { Cloud.signOut(ctx); user = null; remote = null; done = false }) { Text(w.t("accOut"), color = Ink.copy(alpha = 0.7f)) }
        }
        error?.let { Text(it, color = Color(0xFFB3261E), fontSize = 12.sp) }
    }

    val r = remote
    if (asking && r?.family != null) AlertDialog(
        onDismissRequest = { asking = false },
        title = { Text(w.app("accLoad")) },
        text = { Text(w.app("accLoadWarn")) },
        confirmButton = {
            TextButton(onClick = {
                asking = false
                val keep = family.currentId
                family.players.clear(); family.players += r.family.players
                family.currentId = if (family.players.any { it.id == keep }) keep else family.players.firstOrNull()?.id
                done = true
                onLoaded()
            }) { Text(w.app("accLoadYes"), color = Color(0xFFB3261E)) }
        },
        dismissButton = { TextButton(onClick = { asking = false }) { Text(w.t("cancel")) } },
        shape = RoundedCornerShape(24.dp),
    )
}
