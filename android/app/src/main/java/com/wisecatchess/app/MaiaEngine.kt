package com.wisecatchess.app

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import com.wisecatchess.core.LevelSearch
import com.wisecatchess.core.Maia
import com.wisecatchess.core.Position
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.nio.FloatBuffer
import java.nio.LongBuffer
import java.security.MessageDigest
import kotlin.random.Random

/**
 * Maia on the phone — the site's game/engines.js: the same model (Maia-3, maia3_5m.onnx from the maia3-js package)
 * and the same answer (core Maia: the position and up to 7 before it → the move a player of that level makes here,
 * sampled by Maia's own shares). The model is not in the app (≈ 22 MB) and not in the repository: it comes the first
 * time from jsDelivr (or Hugging Face, as on the site), is checked by its SHA-256 and kept in the app's files
 * (filesDir/maia/); ONNX Runtime (com.microsoft.onnxruntime:onnxruntime-android) is in the app. A live game is not
 * judged (the site's judge: false), so there is no Stockfish here.
 * load and ask — off the main thread (Dispatchers.IO / Default); one at a time.
 */
object MaiaEngine {
    const val VERSION = "maia3-js@0.2.0"
    private const val NAME = "maia3_5m.onnx"
    const val SHA256 = "f7bd01b3e41dceb5e93eb9f4c61e9c4db8b35411effd1d8c984b006cd74bb804"
    const val BYTES = 22_550_022L
    val URLS = listOf(
        "https://cdn.jsdelivr.net/npm/$VERSION/models/$NAME",
        "https://huggingface.co/cemoss17/maia3-onnx/resolve/main/$NAME",
    )

    private var session: OrtSession? = null
    private val lock = Any()

    private fun file(dir: File) = File(dir, "maia/$NAME")

    /** Ready to play: the model downloaded and opened. onProgress (0…1) — only while it really downloads (the first
     *  time): a model already on the phone opens with none, so nothing looks like a new download. Throws when it
     *  can't be. urls — where from, in turn (the default: jsDelivr, then Hugging Face). onProgress — last, so it can
     *  trail. The full SHA-256 is counted once, after the download: then a mark beside the model (its size and time)
     *  says it is the checked one — a model changed or cut since is fetched again. */
    fun load(dir: File, urls: List<String> = URLS, onProgress: (Float) -> Unit = {}) {
        synchronized(lock) {
            if (session != null) return
            val f = file(dir)
            if (!checked(f)) {
                if (!(f.isFile && f.length() == BYTES && sha(f) == SHA256)) download(f, urls, onProgress)
                mark(f)
            }
            val env = OrtEnvironment.getEnvironment()
            val opts = OrtSession.SessionOptions().apply {
                setIntraOpNumThreads(maxOf(1, minOf(4, Runtime.getRuntime().availableProcessors() - 1)))
            }
            session = try { env.createSession(f.path, opts) } catch (e: Exception) {
                f.delete(); markOf(f).delete()   // a model that does not open — fetched again next time
                throw e
            }
        }
    }

    /** Maia's move for the last of [positions] (the game from its start): she plays at [selfElo] against [oppoElo]. */
    fun ask(positions: List<Position>, selfElo: Int, oppoElo: Int, r: Random = Random.Default): Maia.View {
        val input = Maia.prepare(positions, selfElo, oppoElo)
        synchronized(lock) {
            val s = session ?: throw IllegalStateException("Maia is not loaded")
            val env = OrtEnvironment.getEnvironment()
            OnnxTensor.createTensor(env, FloatBuffer.wrap(input.tokens), longArrayOf(1, 64, 96)).use { tokens ->
                OnnxTensor.createTensor(env, LongBuffer.wrap(longArrayOf(input.selfElo)), longArrayOf(1)).use { self ->
                    OnnxTensor.createTensor(env, LongBuffer.wrap(longArrayOf(input.oppoElo)), longArrayOf(1)).use { oppo ->
                        s.run(mapOf("tokens" to tokens, "self_elo" to self, "oppo_elo" to oppo)).use { out ->
                            val move = floats(out, "logits_move", Maia.MOVES)
                            val value = floats(out, "logits_value", 3)
                            return Maia.decode(input, move, value, r.nextDouble())
                        }
                    }
                }
            }
        }
    }

    /** The model takes several positions at once (maia3_5m: a dynamic batch); an older file that takes one — one by one. */
    private var oneByOne = false

    /** Maia on many positions at once (the level by a game — core LevelSearch): for each question, the share of each
     *  legal move (temperature 1, as maia3-js gives them to the site's search). */
    fun shares(batch: List<LevelSearch.Query>): List<Map<String, Double>> {
        if (batch.isEmpty()) return emptyList()
        if (oneByOne && batch.size > 1) return batch.flatMap { shares(listOf(it)) }
        val inputs = batch.map { Maia.prepare(it.positions, it.selfElo, it.oppoElo) }
        val n = inputs.size
        synchronized(lock) {
            val s = session ?: throw IllegalStateException("Maia is not loaded")
            val env = OrtEnvironment.getEnvironment()
            val tok = FloatArray(n * Maia.TOKENS)
            inputs.forEachIndexed { i, x -> System.arraycopy(x.tokens, 0, tok, i * Maia.TOKENS, Maia.TOKENS) }
            val dims = longArrayOf(n.toLong())
            try {
                OnnxTensor.createTensor(env, FloatBuffer.wrap(tok), longArrayOf(n.toLong(), 64, 96)).use { tokens ->
                    OnnxTensor.createTensor(env, LongBuffer.wrap(LongArray(n) { inputs[it].selfElo }), dims).use { self ->
                        OnnxTensor.createTensor(env, LongBuffer.wrap(LongArray(n) { inputs[it].oppoElo }), dims).use { oppo ->
                            s.run(mapOf("tokens" to tokens, "self_elo" to self, "oppo_elo" to oppo)).use { out ->
                                val move = floats(out, "logits_move", n * Maia.MOVES)
                                return inputs.mapIndexed { i, x ->
                                    val off = i * Maia.MOVES
                                    val p = Maia.shares(x.legal, { move[off + it].toDouble() })
                                    x.legal.indices.associate { x.legal[it].uci to p[it] }
                                }
                            }
                        }
                    }
                }
            } catch (e: Exception) {
                if (n == 1) throw e
                oneByOne = true
            }
        }
        return batch.flatMap { shares(listOf(it)) }
    }

    private fun floats(out: OrtSession.Result, name: String, n: Int): FloatArray {
        val t = out.get(name).orElseThrow { IOException("no $name") } as OnnxTensor
        val b = t.floatBuffer
        if (b.remaining() < n) throw IOException("$name: ${b.remaining()} < $n")
        return FloatArray(n).also { b.get(it) }
    }

    /** The model, from the first address that gives it whole and right (written through a temp file). */
    private fun download(f: File, urls: List<String>, onProgress: (Float) -> Unit) {
        f.parentFile?.mkdirs()
        val tmp = File(f.path + ".part")
        var last: Exception? = null
        for (url in urls) {
            try {
                val digest = MessageDigest.getInstance("SHA-256")
                val c = URL(url).openConnection() as HttpURLConnection
                c.connectTimeout = 15_000
                c.readTimeout = 30_000
                c.instanceFollowRedirects = true
                try {
                    if (c.responseCode !in 200..299) throw IOException("HTTP ${c.responseCode}: $url")
                    val total = c.contentLengthLong.takeIf { it > 0 } ?: BYTES
                    var got = 0L; var shown = -1
                    c.inputStream.use { inp ->
                        tmp.outputStream().use { out ->
                            val buf = ByteArray(64 * 1024)
                            while (true) {
                                val n = inp.read(buf)
                                if (n < 0) break
                                out.write(buf, 0, n); digest.update(buf, 0, n); got += n
                                val pct = (got * 100 / total).toInt()
                                if (pct != shown) { shown = pct; onProgress((got.toFloat() / total).coerceIn(0f, 0.99f)) }
                            }
                        }
                    }
                } finally {
                    c.disconnect()
                }
                val sum = hex(digest.digest())
                if (sum != SHA256) throw IOException("sha256 $sum: $url")
                if (!tmp.renameTo(f)) { f.delete(); if (!tmp.renameTo(f)) throw IOException("rename ${f.path}") }
                return
            } catch (e: Exception) {
                last = e
                tmp.delete()
            }
        }
        throw last ?: IOException("no model")
    }

    private fun markOf(f: File) = File(f.path + ".ok")
    private fun stamp(f: File) = "$SHA256 ${f.length()} ${f.lastModified()}"
    /** The model is the one checked after its download (the mark matches its size and time). */
    private fun checked(f: File): Boolean =
        f.isFile && f.length() == BYTES && markOf(f).let { m -> m.isFile && runCatching { m.readText() }.getOrNull() == stamp(f) }
    private fun mark(f: File) { runCatching { markOf(f).writeText(stamp(f)) } }

    private fun sha(f: File): String {
        val d = MessageDigest.getInstance("SHA-256")
        f.inputStream().use { inp -> val buf = ByteArray(64 * 1024); while (true) { val n = inp.read(buf); if (n < 0) break; d.update(buf, 0, n) } }
        return hex(d.digest())
    }

    private fun hex(b: ByteArray) = b.joinToString("") { "%02x".format(it) }
}
