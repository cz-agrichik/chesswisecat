package com.wisecatchess.app

import android.content.Context
import android.os.Build
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.FirebaseNetworkException
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseAuthException
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.firestore.Blob
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.ListenerRegistration
import com.google.firebase.firestore.MetadataChanges
import com.google.firebase.firestore.SetOptions
import com.google.firebase.firestore.Source
import com.google.firebase.firestore.Transaction
import com.wisecatchess.core.Family
import com.wisecatchess.core.familyFromAccount
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeout
import java.io.ByteArrayOutputStream
import java.util.zip.GZIPInputStream
import java.util.zip.GZIPOutputStream

/**
 * The family's account — the same as the site's (game/account.js), with the same rules: Firebase project wisecatchess,
 * the row users/google:<uid>, the progress users/<id>/data/family (gzip JSON { players }). ONE device of an account
 * writes to it — the main one, whose number (browserId) is in the row; the phone is one more such device with its own
 * number (deviceId) and name ("Android app · <model>"). The phone becomes the main one only on purpose (claim — after
 * taking the account's family, or writing its own into an empty account); while it is, its changes go there (push);
 * someone took over elsewhere (the site) → the phone is stale and writes nothing (Sync.kt). Every write is a
 * transaction that checks this first — offline it fails instead of waiting. Google only (Telegram — later).
 * The config is public (as the site's src/account-config.js). The rules: firestore.rules (the fields of the row and
 * of the family document — exactly these).
 */
object Cloud {
    private const val API_KEY = "AIzaSyBBxqhF-9rmzEVD9fZtG52UWdV2zP1oXyA"            // the Android key of the project
    private const val PROJECT = "wisecatchess"
    private const val SENDER = "993598717242"
    /** The project's web OAuth client: Google gives the ID token for it (Credential Manager's serverClientId). */
    private const val WEB_CLIENT = "993598717242-besbbjrc5unhum9lsk22gb8d5scig09r.apps.googleusercontent.com"
    /** A Firestore document is up to 1 MiB (and firestore.rules: gz ≤ 1 000 000 bytes). */
    private const val MAX_DOC = 1_000_000

    private fun app(ctx: Context): FirebaseApp = FirebaseApp.getApps(ctx).firstOrNull() ?: FirebaseApp.initializeApp(
        ctx,
        FirebaseOptions.Builder().setApplicationId(BuildConfig.FIREBASE_APP_ID).setApiKey(API_KEY)
            .setProjectId(PROJECT).setGcmSenderId(SENDER).setStorageBucket("$PROJECT.firebasestorage.app").build(),
    )
    private fun auth(ctx: Context) = FirebaseAuth.getInstance(app(ctx))
    private fun db(ctx: Context) = FirebaseFirestore.getInstance(app(ctx))

    data class User(val uid: String, val name: String, val email: String, val photo: String? = null) {
        val accountId get() = "google:$uid"
    }

    /** Who is signed in on this phone (Firebase keeps it between starts), or null. */
    fun user(ctx: Context): User? = auth(ctx).currentUser?.let { User(it.uid, it.displayName ?: "", it.email ?: "", it.photoUrl?.toString()) }

    /**
     * Signing in with Google didn't work (signIn): SETUP — Google refused this build of the app: the SHA-1 of the key it
     * is signed with is not in Firebase (docs/ANDROID.md); the person can't fix it, only we can. Google says it as
     * «[16] Account reauth failed» — and that comes as a CANCELLATION, so without this check the app said nothing —
     * or «[28444] Developer console is not set up correctly». NO_ACCOUNT — no Google account on the phone; NO_NET — no
     * connection; OTHER — anything else. detail — Google's (or Firebase's) own words: the card shows them small.
     */
    class SignInFailed(val kind: Kind, val detail: String) : Exception(detail) {
        enum class Kind { SETUP, NO_ACCOUNT, NO_NET, OTHER }
    }
    /** Google's words that mean the app is not set up for signing in (not the person's doing). */
    private fun isSetup(msg: String) =
        listOf("[16]", "reauth", "28444", "[10]", "developer console", "DEVELOPER_ERROR").any { msg.contains(it, ignoreCase = true) }
    private fun words(e: GetCredentialException) = e.errorMessage?.toString() ?: e.message ?: e.type

    /** Google sign-in (the account chooser). Null — the user closed it; SignInFailed — it didn't work. ctx must be the Activity. */
    suspend fun signIn(ctx: Context): User? {
        val token = googleToken(ctx) ?: return null
        try {
            auth(ctx).signInWithCredential(GoogleAuthProvider.getCredential(token, null)).await()
        } catch (e: FirebaseNetworkException) {
            throw SignInFailed(SignInFailed.Kind.NO_NET, e.message ?: "")
        } catch (e: FirebaseAuthException) {
            throw SignInFailed(SignInFailed.Kind.OTHER, "${e.errorCode}: ${e.message ?: ""}")
        }
        return user(ctx)
    }

    /** The account chooser → a Google ID token (null — closed; SignInFailed — Google refused). ctx must be the Activity. */
    private suspend fun googleToken(ctx: Context): String? {
        val request = GetCredentialRequest.Builder().addCredentialOption(GetSignInWithGoogleOption.Builder(WEB_CLIENT).build()).build()
        val cred = try {
            CredentialManager.create(ctx).getCredential(ctx, request).credential
        } catch (e: GetCredentialCancellationException) {
            val m = words(e)
            if (isSetup(m)) throw SignInFailed(SignInFailed.Kind.SETUP, m)   // Google's refusal, dressed as «cancelled»
            return null   // the person closed the chooser
        } catch (e: NoCredentialException) {
            val m = words(e)
            throw SignInFailed(if (isSetup(m)) SignInFailed.Kind.SETUP else SignInFailed.Kind.NO_ACCOUNT, m)
        } catch (e: GetCredentialException) {
            val m = words(e)
            throw SignInFailed(if (isSetup(m)) SignInFailed.Kind.SETUP else SignInFailed.Kind.OTHER, "${e.type}: $m")
        }
        if (cred !is CustomCredential || cred.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) error("not a Google credential: ${cred.type}")
        return GoogleIdTokenCredential.createFrom(cred.data).idToken
    }

    /** How deleting the account went (the site's deleteAccount). */
    enum class Deleted { DONE, CANCELLED, MISMATCH, OFFLINE, FAILED }

    /**
     * Delete the account for good («Удалить аккаунт» — Google Play's rule; the same as the site's game/account.js
     * deleteAccount): a fresh sign-in with the same Google account first (Firebase deletes a user only after one), then
     * the family and the row in one batch, then the Google user in Firebase Authentication; signed out. The phone keeps
     * its players. Other devices of the account sign out by themselves when they find the row gone (Sync.gone).
     * ctx must be the Activity (the account chooser).
     */
    suspend fun deleteAccount(ctx: Context, u: User): Deleted {
        val me = auth(ctx).currentUser ?: return Deleted.FAILED
        try {
            val token = googleToken(ctx) ?: return Deleted.CANCELLED
            me.reauthenticate(GoogleAuthProvider.getCredential(token, null)).await()
        } catch (e: FirebaseAuthException) {
            return if (e.errorCode == "ERROR_USER_MISMATCH") Deleted.MISMATCH else Deleted.FAILED
        } catch (e: FirebaseNetworkException) {
            return Deleted.OFFLINE
        } catch (e: Exception) {
            return Deleted.FAILED
        }
        try {
            withTimeout(20_000) { db(ctx).runBatch { b -> b.delete(partRef(ctx, u)); b.delete(ref(ctx, u)) }.await() }
        } catch (e: Exception) {
            return if (e is FirebaseFirestoreException && e.code == FirebaseFirestoreException.Code.PERMISSION_DENIED) Deleted.FAILED else Deleted.OFFLINE
        }
        try { withTimeout(20_000) { me.delete().await() } } catch (e: Exception) { android.util.Log.w("WiseCat", "delete user: $e") }
        signOut(ctx)
        return Deleted.DONE
    }

    fun signOut(ctx: Context) = auth(ctx).signOut()

    // ---------- this phone as a device of the account ----------
    /** The phone's own number among the account's devices (the site's browserId): made once, kept. */
    fun deviceId(ctx: Context): String {
        val prefs = ctx.getSharedPreferences("account", Context.MODE_PRIVATE)
        prefs.getString("deviceId", null)?.let { return it }
        val id = "a-" + System.currentTimeMillis().toString(36) + "-" + (0 until 10).map { "abcdefghijklmnopqrstuvwxyz0123456789".random() }.joinToString("")
        prefs.edit().putString("deviceId", id).apply()
        return id
    }
    /** What the other devices show as "the main one now" (≤ 100 characters, as firestore.rules). */
    fun deviceName(): String = "Android app · ${Build.MANUFACTURER} ${Build.MODEL}".take(100)

    /** What the account has: the row's main device and the family — its JSON as it is (null — nothing there yet). */
    data class Remote(
        val exists: Boolean,
        val browserId: String?,
        val device: String?,
        val updatedAt: Long?,
        val familyJson: String?,
        /** When the family document was written (the server's time) — to see that nobody wrote in between. */
        val familyAt: Long?,
    ) {
        val family: Family? by lazy { familyJson?.let { familyFromAccount(it) } }
    }

    private fun ref(ctx: Context, u: User) = db(ctx).collection("users").document(u.accountId)
    private fun partRef(ctx: Context, u: User) = ref(ctx, u).collection("data").document("family")
    private fun unpack(part: DocumentSnapshot): String? =
        part.getBlob("gz")?.toBytes()?.let { GZIPInputStream(it.inputStream()).use { s -> s.readBytes().decodeToString() } } ?: part.getString("json")
    private fun millis(d: DocumentSnapshot, field: String): Long? = d.getTimestamp(field)?.toDate()?.time

    /** What the account has now — from the server only (the phone's cache may be old: no network → an error). */
    suspend fun read(ctx: Context, u: User): Remote = withTimeout(20_000) {
        val row = ref(ctx, u).get(Source.SERVER).await()
        if (!row.exists()) return@withTimeout Remote(false, null, null, null, null, null)
        val part = partRef(ctx, u).get(Source.SERVER).await()
        Remote(true, row.getString("browserId"), row.getString("device"), millis(row, "updatedAt"),
            if (part.exists()) unpack(part) else null, if (part.exists()) millis(part, "updatedAt") else null)
    }

    /** Watch the account's row while the app is on screen (the site's watch): onRow(browserId, device, updatedAt) at
     *  once and on every change — only what the server says (a snapshot from the phone's cache may be old and would
     *  call the phone stale for nothing; MetadataChanges.INCLUDE — so that the server's word comes even when it only
     *  confirms the cache). */
    fun watch(ctx: Context, u: User, onGone: () -> Unit = {}, onRow: (String?, String?, Long?) -> Unit): ListenerRegistration =
        ref(ctx, u).addSnapshotListener(MetadataChanges.INCLUDE) { snap, err ->
            if (err == null && snap != null && !snap.metadata.isFromCache) {
                if (snap.exists()) onRow(snap.getString("browserId"), snap.getString("device"), millis(snap, "updatedAt"))
                else onGone()   // the row is no more: the account was deleted (on another device)
            }
        }

    /** How a write went: Ok; Stale — another device is the main one (who, when): nothing written; Changed — the family
     *  in the account is not the one read (someone wrote in between): nothing written. */
    sealed interface Write {
        data object Ok : Write
        data class Stale(val device: String?, val at: Long?) : Write
        data object Changed : Write
        /** The row is no more — the account was deleted: nothing written (not made anew). */
        data object Gone : Write
    }

    /** The family document: gzip JSON (Firestore Bytes), as the site writes it (fields — as firestore.rules). */
    private fun packDoc(json: String, me: String): Map<String, Any> {
        val bytes = ByteArrayOutputStream().also { o -> GZIPOutputStream(o).use { it.write(json.encodeToByteArray()) } }.toByteArray()
        if (bytes.size > MAX_DOC) error("tooBig")
        return mapOf("gz" to Blob.fromBytes(bytes), "size" to json.length, "browserId" to me, "updatedAt" to FieldValue.serverTimestamp())
    }

    /** The row, as the site's rowData: who signed in, and that this phone is the main device. createdAt — only for a new row. */
    private fun rowData(u: User, me: String, exists: Boolean, login: Boolean): Map<String, Any?> {
        val ts = FieldValue.serverTimestamp()
        val m = mutableMapOf<String, Any?>(
            "accountId" to u.accountId, "provider" to "google", "providerName" to u.name.ifEmpty { u.email }.take(200),
            "email" to u.email.ifEmpty { null }?.take(200), "tgId" to null, "tgUsername" to null, "photo" to u.photo?.take(1000),
            "browserId" to me, "device" to deviceName(), "updatedAt" to ts,
        )
        if (login) m["lastLoginAt"] = ts
        if (!exists) m["createdAt"] = ts
        return m
    }

    /** Become the main device and write `json` as the family (the site's claim). expectAt — the family document's time
     *  as read (null — there was none): if it is not the same now, someone wrote in between → Changed, nothing written. */
    suspend fun claim(ctx: Context, u: User, json: String, expectAt: Long?): Write {
        val me = deviceId(ctx)
        val doc = packDoc(json, me)
        val row = ref(ctx, u); val part = partRef(ctx, u)
        return withTimeout(30_000) {
            db(ctx).runTransaction(Transaction.Function<Write> { t ->
                val r = t.get(row)
                val p = t.get(part)
                if (p.exists() && millis(p, "updatedAt") != expectAt) return@Function Write.Changed
                t.set(row, rowData(u, me, r.exists(), login = true), SetOptions.merge())
                t.set(part, doc)
                Write.Ok
            }).await()
        }
    }

    /** Write `json` as the family while this phone is the main device (the site's push); another one is → Stale. */
    suspend fun push(ctx: Context, u: User, json: String): Write {
        val me = deviceId(ctx)
        val doc = packDoc(json, me)
        val row = ref(ctx, u); val part = partRef(ctx, u)
        return withTimeout(30_000) {
            db(ctx).runTransaction(Transaction.Function<Write> { t ->
                val r = t.get(row)
                if (!r.exists()) return@Function Write.Gone   // the main device's row is gone: deleted — not to make it again
                if (r.getString("browserId") != me) return@Function Write.Stale(r.getString("device"), millis(r, "updatedAt"))
                t.set(row, rowData(u, me, r.exists(), login = false), SetOptions.merge())
                t.set(part, doc)
                Write.Ok
            }).await()
        }
    }
}
