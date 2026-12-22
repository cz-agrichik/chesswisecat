package com.wisecatchess.app

import android.content.Context
import android.content.SharedPreferences
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.wisecatchess.core.Family
import com.wisecatchess.core.Player
import com.wisecatchess.core.familyFromAccount
import com.wisecatchess.core.familyToAccount
import com.google.firebase.firestore.ListenerRegistration
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

/**
 * The phone and the account — the site's rules (game/account.js), so the family in the account is never mixed up:
 * • ONE main device writes to the account. The phone becomes it only on purpose: it takes the account's family whole
 *   (take — "Загрузить семью на этот телефон") or, the account being empty, writes its own there (give). Then the phone
 *   is LINKED to that account.
 * • Linked and main: every change on the phone (a puzzle, a lesson, a setting) goes to the account a moment later
 *   (App → push), the whole family, every field (core: familyToAccount — and what the app doesn't know is kept).
 *   No network → it waits (pending, kept between starts) and goes at the next change or start.
 * • Someone signed in or played on another device (the site) → that one is the main one now: the phone is STALE,
 *   writes nothing and offers one thing — load the account's version (adopt = take) and be the main one again.
 *   What the phone did after that is not written (as on the site: a stale device only adopts) — so it is found at
 *   once: while the app is on screen it watches the account's row (as the site's watch), and App then covers every
 *   screen with the question (as the site's sticky dialog); also at start and at a write.
 * • The app goes away (another app, the screen off): what waits goes at once, not after the pause.
 * The site then finds itself stale the same way and offers "Загрузить из аккаунта".
 */
object Sync {
    /** Another device is the main one: who and when (null — not stale). */
    var stale by mutableStateOf<Cloud.Write.Stale?>(null)
    /** Changes on the phone not in the account yet. */
    var pending by mutableStateOf(false)
    /** The account this phone writes to (accountId), or null. */
    var linkedTo by mutableStateOf<String?>(null)
        private set
    /** The last exchange failed (no network): the changes wait. */
    var failing by mutableStateOf(false)
    /** The account was deleted on another device and the phone signed out (gone): App says so once. */
    var goneNotice by mutableStateOf(false)

    private lateinit var prefs: SharedPreferences
    private lateinit var rawFile: File
    private var rev = 0
    private var lastSent: String? = null
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var family: Family? = null
    private var watcher: ListenerRegistration? = null

    /** The family the app shows (App): written when the app goes away. */
    fun attach(f: Family) { family = f }

    /** The app is on screen (MainActivity.onStart): watch the account — someone else becomes the main device →
     *  stale within a second, not at the next start. */
    fun foreground(ctx: Context) = listen(ctx)

    /** The app went away (MainActivity.onStop): stop watching; what waits goes now — the child may open the site next. */
    fun background(ctx: Context) {
        unlisten()
        val f = family ?: return
        if (pending) scope.launch { push(ctx, f) }
    }

    private fun listen(ctx: Context) {
        if (watcher != null) return
        val u = runCatching { Cloud.user(ctx) }.getOrNull() ?: return
        if (!linked(u)) return
        val me = Cloud.deviceId(ctx)
        watcher = runCatching {
            Cloud.watch(ctx, u, onGone = { if (linkedTo == u.accountId) gone(ctx) }) { id, device, at ->
                // the row says who is the main device now: another one — stale; this phone (it took over again) — not
                if (linkedTo == u.accountId) stale = if (id != null && id != me) Cloud.Write.Stale(device, at) else null
            }
        }.getOrNull()
    }
    private fun unlisten() { watcher?.remove(); watcher = null }

    fun init(ctx: Context) {
        prefs = ctx.getSharedPreferences("account", Context.MODE_PRIVATE)
        linkedTo = prefs.getString("linked", null)
        pending = prefs.getBoolean("pending", false)
        rawFile = File(File(ctx.filesDir, "players"), "account.json")
    }

    fun linked(u: Cloud.User?): Boolean = u != null && linkedTo == u.accountId

    /** The account's family as last read or written (its JSON): the fields the app doesn't know come from here. */
    private fun raw(): String? = rawFile.takeIf { it.isFile }?.readText()
    private fun keepRaw(json: String) { rawFile.parentFile?.mkdirs(); rawFile.writeText(json) }
    private fun markPending(v: Boolean) { pending = v; prefs.edit().putBoolean("pending", v).apply() }
    private fun link(accountId: String?) {
        linkedTo = accountId
        prefs.edit().putString("linked", accountId).apply()
        if (accountId == null) { rawFile.delete(); markPending(false); lastSent = null; unlisten() }
    }

    /** The family changed on the phone (App's save): it will go to the account (App calls push a moment later). */
    fun changed() {
        rev++
        if (linkedTo != null && !pending) markPending(true)
    }

    /** Write the phone's changes, if it is linked, the main device and something changed. Never throws. */
    suspend fun push(ctx: Context, family: Family) {
        val u = runCatching { Cloud.user(ctx) }.getOrNull() ?: return
        if (!linked(u) || stale != null || !pending) return
        val r = rev
        val json = familyToAccount(family, raw())
        if (json == lastSent) { if (r == rev) markPending(false); return }
        try {
            when (val w = withContext(Dispatchers.IO) { Cloud.push(ctx, u, json) }) {
                Cloud.Write.Ok -> { lastSent = json; keepRaw(json); failing = false; if (r == rev) markPending(false) }
                is Cloud.Write.Stale -> stale = w
                Cloud.Write.Changed -> {}
                Cloud.Write.Gone -> gone(ctx)
            }
        } catch (e: Exception) {
            failing = true
        }
    }

    /** At start: still the main device? Not — stale. Changes waiting — write them. Never throws. */
    suspend fun check(ctx: Context, family: Family) {
        val u = runCatching { Cloud.user(ctx) }.getOrNull() ?: return
        if (!linked(u)) return
        try {
            val r = withContext(Dispatchers.IO) { Cloud.read(ctx, u) }
            if (!r.exists) { gone(ctx); return }   // linked, and the row is no more: the account was deleted
            if (r.browserId != Cloud.deviceId(ctx)) { stale = Cloud.Write.Stale(r.device, r.updatedAt); return }
            failing = false
        } catch (e: Exception) { failing = true; return }
        push(ctx, family)
    }

    /** How taking or giving went: done; changed — the account changed meanwhile (look again); offline; empty — nothing to take. */
    enum class Result { DONE, CHANGED, OFFLINE, EMPTY }

    /**
     * Take the account's family whole (as read: `remote`) — it replaces the players of the phone — and become the main
     * device. The account first: only when the phone is the main one does its family change (no network — nothing changes).
     */
    suspend fun take(ctx: Context, family: Family, remote: Cloud.Remote): Result {
        val u = runCatching { Cloud.user(ctx) }.getOrNull() ?: return Result.OFFLINE
        val json = remote.familyJson ?: return Result.EMPTY
        val theirs = runCatching { familyFromAccount(json) }.getOrNull() ?: return Result.EMPTY
        val again = familyToAccount(theirs, json)   // the same family, as this app writes it (every field; the rest kept)
        val w = try { withContext(Dispatchers.IO) { Cloud.claim(ctx, u, again, remote.familyAt) } } catch (e: Exception) { return Result.OFFLINE }
        if (w != Cloud.Write.Ok) return Result.CHANGED
        val keep = family.currentId
        family.players.clear(); family.players += theirs.players
        family.currentId = if (family.players.any { it.id == keep }) keep else family.players.firstOrNull()?.id
        keepRaw(again); lastSent = again
        link(u.accountId); stale = null; failing = false; markPending(false)
        listen(ctx)
        return Result.DONE
    }

    /** Stale: read the account and take its family (the site's adopt — the account wins, no questions). */
    suspend fun adopt(ctx: Context, family: Family): Result {
        val u = runCatching { Cloud.user(ctx) }.getOrNull() ?: return Result.OFFLINE
        val r = try { withContext(Dispatchers.IO) { Cloud.read(ctx, u) } } catch (e: Exception) { return Result.OFFLINE }
        if (!r.exists) { gone(ctx); return Result.DONE }   // deleted meanwhile: nothing to take — signed out
        if (r.familyJson == null) return give(ctx, family, r)
        return take(ctx, family, r)
    }

    /** The account has no family yet (`remote` — as read): write the phone's there and become the main device. */
    suspend fun give(ctx: Context, family: Family, remote: Cloud.Remote): Result {
        val u = runCatching { Cloud.user(ctx) }.getOrNull() ?: return Result.OFFLINE
        if (remote.familyJson != null) return Result.CHANGED
        val json = familyToAccount(family, null)
        val w = try { withContext(Dispatchers.IO) { Cloud.claim(ctx, u, json, null) } } catch (e: Exception) { return Result.OFFLINE }
        if (w != Cloud.Write.Ok) return Result.CHANGED
        keepRaw(json); lastSent = json
        link(u.accountId); stale = null; failing = false; markPending(false)
        listen(ctx)
        return Result.DONE
    }

    /** Signed out: the phone keeps its players and writes nowhere. */
    fun unlink() { link(null); stale = null; failing = false }

    /** The account was deleted (on another device, or by its owner): sign out here — NOT make it again; the players
     *  stay (the site's Account.gone). */
    fun gone(ctx: Context) {
        if (linkedTo == null) return
        runCatching { Cloud.signOut(ctx) }
        unlink()
        goneNotice = true
    }

    /** The phone's players that the account's version would drop or change (for the question before taking). */
    fun phoneHasOwn(family: Family, remote: Cloud.Remote): Boolean {
        val theirs: List<Player> = remote.family?.players ?: emptyList()
        return family.players.any { p -> theirs.none { it == p } }
    }
}
