package com.wisecatchess.app

import android.annotation.SuppressLint
import android.content.Context
import android.net.Uri
import android.util.Log
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import com.wisecatchess.core.Chess
import com.wisecatchess.core.Sf
import com.wisecatchess.core.SfCache
import com.wisecatchess.core.SfResult
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.async
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/**
 * Stockfish on the phone — the site's own build (Stockfish 19 lite, single-threaded: vendor/stockfish-19.0.2, put into
 * the APK's assets by app/build.gradle.kts; GPL-3.0 — its Copying.txt beside it), so a position is judged here as on
 * the site. It runs as there, in Web Workers speaking UCI (assets/sf.html), inside a WebView nobody sees; the page's
 * requests the app answers from its assets (a made-up https address — the files never leave the phone).
 * judge(fen) — the site's sfFor: mate / stalemate without the engine; else from the judgements kept on this device
 * (files/sfcache.json — the site's chesswisecat.sfcache.v1), else a search (depth 14 or 1.5 s) — kept then.
 */
@SuppressLint("SetJavaScriptEnabled")
object Stockfish {
    private const val HOST = "appassets.androidplatform.net"
    private val FILES = mapOf(
        "sf.html" to "text/html", "stockfish-19-lite-single.js" to "text/javascript", "stockfish-19-lite-single.wasm" to "application/wasm",
    )
    private lateinit var app: Context
    private var page: CompletableDeferred<WebView>? = null       // touched on the main thread only
    private val waiting = ConcurrentHashMap<Int, CompletableDeferred<List<String>>>()
    private val ids = AtomicInteger()
    private var cache: SfCache? = null
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var saving: Job? = null

    fun init(ctx: Context) { app = ctx.applicationContext }

    /** The engine couldn't start on this phone (till the app starts again): no more waiting for it. */
    @Volatile var failed = false
        private set

    /** A position judged from White's side, and Stockfish's best move there. Throws when the engine can't run.
     *  The same position asked again while it is searched — the same search (the site's sfMemo: judged alike). */
    suspend fun judge(fen: String): SfResult {
        Sf.terminal(Chess.parseFEN(fen))?.let { return it }
        withContext(Dispatchers.IO) { cached(fen) }?.let { return it }
        if (failed) throw IllegalStateException("stockfish: failed to start")
        val key = SfCache.key(fen)
        val job = going.computeIfAbsent(key) { scope.async(start = CoroutineStart.LAZY) { Sf.parse(fen, search(fen)).also { keep(fen, it) } } }
        job.invokeOnCompletion { going.remove(key, job) }
        job.start()
        return job.await()
    }
    private val going = ConcurrentHashMap<String, Deferred<SfResult>>()

    /** The engine started ahead (a lesson with mistakes opens): the first search then doesn't wait for it. */
    fun warm() { scope.launch { runCatching { open() } } }

    private suspend fun search(fen: String): List<String> {
        val w = open()
        val id = ids.incrementAndGet()
        val answer = CompletableDeferred<List<String>>()
        waiting[id] = answer
        try {
            withContext(Dispatchers.Main) { w.evaluateJavascript("SF.go($id, ${JSONObject.quote(fen)}, ${Sf.DEPTH}, ${Sf.MOVE_MS})", null) }
            // no time limit here: an analysis asks hundreds at once, each waits its turn at a worker (as on the site)
            return answer.await()
        } finally { waiting.remove(id) }
    }

    /** The page, loaded (once; a page that failed to load — made anew next time). */
    private suspend fun open(): WebView {
        val p = withContext(Dispatchers.Main) { page ?: CompletableDeferred<WebView>().also { page = it; make(it) } }
        try { return withTimeout(30_000) { p.await() } }
        catch (e: Exception) {
            if (e is CancellationException && e !is TimeoutCancellationException) throw e   // the asker left: not the engine's fault
            Log.w("WiseCat", "stockfish: $e")
            failed = true
            withContext(NonCancellable + Dispatchers.Main) { if (page === p) { page = null; p.cancel() } }
            throw e
        }
    }

    private fun make(ready: CompletableDeferred<WebView>) {
        val w = WebView(app)
        w.settings.javaScriptEnabled = true
        w.settings.allowFileAccess = false
        w.settings.allowContentAccess = false
        w.addJavascriptInterface(Bridge, "Android")
        w.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, req: WebResourceRequest): WebResourceResponse? = answer(req.url)
            override fun onPageFinished(view: WebView, url: String) { if (!ready.isCompleted) ready.complete(view) }
            override fun onReceivedError(view: WebView, req: WebResourceRequest, error: android.webkit.WebResourceError) {
                if (req.isForMainFrame) ready.completeExceptionally(IllegalStateException("stockfish page: ${error.description}"))
            }
        }
        w.loadUrl("https://$HOST/sf.html")
    }

    /** The page's requests: its three files from the assets; nothing else (no network). */
    private fun answer(url: Uri): WebResourceResponse {
        val name = url.path?.trimStart('/') ?: ""
        val mime = FILES[name]
        if (url.host != HOST || mime == null) return WebResourceResponse("text/plain", null, 404, "Not Found", null, null)
        return WebResourceResponse(mime, if (mime.startsWith("text/")) "utf-8" else null, app.assets.open(name))
    }

    /** What the page says back (on the page's own thread). Public: the WebView calls it by reflection. */
    object Bridge {
        @JavascriptInterface fun done(id: Int, text: String) { waiting[id]?.complete(text.split('\n')) }
        @JavascriptInterface fun fail(id: Int, why: String) {
            Log.w("WiseCat", "stockfish: $why")
            waiting[id]?.completeExceptionally(IllegalStateException(why))
        }
    }

    /* ---- the judgements kept on this device ---- */
    private fun file() = File(app.filesDir, SfCache.FILE)
    @Synchronized private fun kept(): SfCache =
        cache ?: SfCache.parse(runCatching { file().takeIf { it.isFile }?.readText() }.getOrNull()).also { cache = it }
    @Synchronized private fun cached(fen: String): SfResult? = kept()[fen]
    @Synchronized private fun keep(fen: String, r: SfResult) {
        kept().put(fen, r)
        saving?.cancel()
        saving = scope.launch { delay(800); store() }   // a moment after the last one (the site: 800 ms)
    }
    private fun store() {
        val text = synchronized(this) { cache?.encode() } ?: return
        runCatching {
            val f = file(); val tmp = File(f.path + ".tmp")
            tmp.writeText(text)
            if (!tmp.renameTo(f)) { f.delete(); tmp.renameTo(f) }
        }
    }
}
