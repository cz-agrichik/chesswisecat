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
import com.wisecatchess.core.SfScore
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json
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
 * deep(fen, ucis) — the site's deepFor (each mistake checked deeper, v156): a move judged deeply once — kept (files/
 * sfdeep2.json — the site's chesswisecat.sfdeep.v2, the last 6000 moves); the moves not judged yet — one search (2 s).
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

    /** A deeper look at some moves of a position (the site's deepFor): each move → the judgement after it, White's side
     *  (Sf.parseDeep); from the ones kept on this device, else one search — kept then. Throws when the engine can't run. */
    suspend fun deep(fen: String, ucis: List<String>): Map<String, SfScore> {
        val k = { u: String -> SfCache.key(fen) + "|" + u }
        val out = LinkedHashMap<String, SfScore>()
        val missing = withContext(Dispatchers.IO) { ucis.filter { u -> deepKept(k(u))?.also { out[u] = it } == null } }
        if (missing.isEmpty()) return out
        if (failed) throw IllegalStateException("stockfish: failed to start")
        val key = SfCache.key(fen) + "|" + missing.sorted().joinToString(" ")
        val job = goingDeep.computeIfAbsent(key) { scope.async(start = CoroutineStart.LAZY) { Sf.parseDeep(fen, searchDeep(fen, missing), missing).also { r -> r.forEach { (u, sc) -> deepKeep(k(u), sc) } } } }
        job.invokeOnCompletion { goingDeep.remove(key, job) }
        job.start()
        out.putAll(job.await())
        return out
    }
    private val goingDeep = ConcurrentHashMap<String, Deferred<Map<String, SfScore>>>()

    private suspend fun searchDeep(fen: String, ucis: List<String>, depth: Int = Sf.DEEP_DEPTH, ms: Int = Sf.DEEP_MS): List<String> {
        val w = open()
        val id = ids.incrementAndGet()
        val answer = CompletableDeferred<List<String>>()
        waiting[id] = answer
        try {
            withContext(Dispatchers.Main) { w.evaluateJavascript("SF.deep($id, ${JSONObject.quote(fen)}, ${JSONObject.quote(ucis.joinToString(" "))}, $depth, $ms)", null) }
            return answer.await()
        } finally { waiting.remove(id) }
    }

    /** The n best moves of a position, each with the judgement if it is played (the site's Engines.top, MultiPV n,
     *  CONFIG sfDepth / sfMs; v161 «недооценили ответ соперника»); not kept, as on the site. Throws when it can't run. */
    suspend fun top(fen: String, n: Int = 2): List<Pair<String, SfScore>> {
        if (Sf.terminal(Chess.parseFEN(fen)) != null) return emptyList()
        if (failed) throw IllegalStateException("stockfish: failed to start")
        val w = open()
        val id = ids.incrementAndGet()
        val answer = CompletableDeferred<List<String>>()
        waiting[id] = answer
        try {
            withContext(Dispatchers.Main) { w.evaluateJavascript("SF.top($id, ${JSONObject.quote(fen)}, $n, ${Sf.DEPTH}, ${Sf.MOVE_MS})", null) }
            return Sf.parseTop(fen, answer.await())
        } finally { waiting.remove(id) }
    }

    /** A longer look, not kept (the site's Engines.analyse with { ms, depth }: «Апеллировать», v158): the position. */
    suspend fun lookLonger(fen: String, ms: Int, depth: Int = 40): SfResult {
        Sf.terminal(Chess.parseFEN(fen))?.let { return it }
        if (failed) throw IllegalStateException("stockfish: failed to start")
        return Sf.parse(fen, search(fen, depth, ms))
    }
    /** … and some of its moves side by side (Engines.deep with { ms, depth }). */
    suspend fun deepLonger(fen: String, ucis: List<String>, ms: Int, depth: Int = 40): Map<String, SfScore> {
        if (failed) throw IllegalStateException("stockfish: failed to start")
        return Sf.parseDeep(fen, searchDeep(fen, ucis, depth, ms), ucis)
    }

    /** The engine started ahead (a lesson with mistakes opens): the first search then doesn't wait for it. */
    fun warm() { scope.launch { runCatching { open() } } }

    private suspend fun search(fen: String, depth: Int = Sf.DEPTH, ms: Int = Sf.MOVE_MS): List<String> {
        val w = open()
        val id = ids.incrementAndGet()
        val answer = CompletableDeferred<List<String>>()
        waiting[id] = answer
        try {
            withContext(Dispatchers.Main) { w.evaluateJavascript("SF.go($id, ${JSONObject.quote(fen)}, $depth, $ms)", null) }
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
        write(file(), text)
    }
    private fun write(f: File, text: String) {
        runCatching {
            val tmp = File(f.path + ".tmp")
            tmp.writeText(text)
            if (!tmp.renameTo(f)) { f.delete(); tmp.renameTo(f) }
        }
    }

    /* ---- the moves judged deeply, kept on this device (the site's SFD_KEY: "position|uci", the last 6000) ---- */
    private const val DEEP_FILE = "sfdeep2.json"
    private const val DEEP_MAX = 6000
    private val DEEP_SER = MapSerializer(String.serializer(), SfScore.serializer())
    private val DEEP_JSON = Json { ignoreUnknownKeys = true; explicitNulls = false }
    private var deepCache: LinkedHashMap<String, SfScore>? = null
    private var savingDeep: Job? = null
    private fun deepFile() = File(app.filesDir, DEEP_FILE)
    @Synchronized private fun deepAll(): LinkedHashMap<String, SfScore> = deepCache
        ?: LinkedHashMap(runCatching { File(app.filesDir, "sfdeep.json").delete(); DEEP_JSON.decodeFromString(DEEP_SER, deepFile().readText()) }.getOrDefault(emptyMap())).also { deepCache = it }   // v156's file (by sets of moves) — gone
    @Synchronized private fun deepKept(key: String): SfScore? = deepAll()[key]
    @Synchronized private fun deepKeep(key: String, r: SfScore) {
        val m = deepAll(); m.remove(key); m[key] = r
        while (m.size > DEEP_MAX) m.remove(m.keys.first())
        savingDeep?.cancel()
        savingDeep = scope.launch { delay(800); val text = synchronized(this@Stockfish) { deepCache?.let { DEEP_JSON.encodeToString(DEEP_SER, it) } } ?: return@launch; write(deepFile(), text) }
    }
}
