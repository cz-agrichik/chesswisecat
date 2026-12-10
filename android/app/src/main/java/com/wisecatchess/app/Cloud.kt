package com.wisecatchess.app

import android.content.Context
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.firestore.FirebaseFirestore
import com.wisecatchess.core.Family
import com.wisecatchess.core.familyFromAccount
import kotlinx.coroutines.tasks.await
import java.util.zip.GZIPInputStream

/**
 * The family's account — the same as the site's (game/account.js): Firebase project wisecatchess, the row
 * users/google:<uid>, the progress users/<id>/data/family (gzip JSON). FOR NOW READ ONLY: the app signs in, reads
 * the family and can put it on this phone; it never writes to the account (and never becomes the "main device").
 * Google only for now (Telegram — later). The config is public (as the site's src/account-config.js).
 */
object Cloud {
    private const val API_KEY = "AIzaSyBBxqhF-9rmzEVD9fZtG52UWdV2zP1oXyA"            // the Android key of the project
    private const val PROJECT = "wisecatchess"
    private const val SENDER = "993598717242"
    /** The project's web OAuth client: Google gives the ID token for it (Credential Manager's serverClientId). */
    private const val WEB_CLIENT = "993598717242-besbbjrc5unhum9lsk22gb8d5scig09r.apps.googleusercontent.com"

    private fun app(ctx: Context): FirebaseApp = FirebaseApp.getApps(ctx).firstOrNull() ?: FirebaseApp.initializeApp(
        ctx,
        FirebaseOptions.Builder().setApplicationId(BuildConfig.FIREBASE_APP_ID).setApiKey(API_KEY)
            .setProjectId(PROJECT).setGcmSenderId(SENDER).setStorageBucket("$PROJECT.firebasestorage.app").build(),
    )
    private fun auth(ctx: Context) = FirebaseAuth.getInstance(app(ctx))
    private fun db(ctx: Context) = FirebaseFirestore.getInstance(app(ctx))

    data class User(val uid: String, val name: String, val email: String) {
        val accountId get() = "google:$uid"
    }

    /** Who is signed in on this phone (Firebase keeps it between starts), or null. */
    fun user(ctx: Context): User? = auth(ctx).currentUser?.let { User(it.uid, it.displayName ?: "", it.email ?: "") }

    /** Google sign-in (the account chooser). Null — the user closed it. ctx must be the Activity. */
    suspend fun signIn(ctx: Context): User? {
        val request = GetCredentialRequest.Builder().addCredentialOption(GetSignInWithGoogleOption.Builder(WEB_CLIENT).build()).build()
        val cred = try {
            CredentialManager.create(ctx).getCredential(ctx, request).credential
        } catch (e: GetCredentialCancellationException) {
            return null
        }
        if (cred !is CustomCredential || cred.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) error("not a Google credential: ${cred.type}")
        val token = GoogleIdTokenCredential.createFrom(cred.data).idToken
        auth(ctx).signInWithCredential(GoogleAuthProvider.getCredential(token, null)).await()
        return user(ctx)
    }

    fun signOut(ctx: Context) = auth(ctx).signOut()

    /** What the account has: the family (null — nothing there yet) and which device writes to it now. */
    data class Remote(val family: Family?, val device: String?, val updatedAt: Long?)

    suspend fun read(ctx: Context, u: User): Remote {
        val row = db(ctx).collection("users").document(u.accountId).get().await()
        if (!row.exists()) return Remote(null, null, null)
        val part = db(ctx).collection("users").document(u.accountId).collection("data").document("family").get().await()
        val json = part.getBlob("gz")?.toBytes()?.let { GZIPInputStream(it.inputStream()).use { s -> s.readBytes().decodeToString() } }
            ?: part.getString("json")
        return Remote(json?.let { familyFromAccount(it) }, row.getString("device"), row.getTimestamp("updatedAt")?.toDate()?.time)
    }
}
