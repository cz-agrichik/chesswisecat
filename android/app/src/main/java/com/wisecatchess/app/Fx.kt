package com.wisecatchess.app

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.platform.LocalDensity
import com.wisecatchess.core.Chess
import com.wisecatchess.core.Move
import com.wisecatchess.core.Position
import com.wisecatchess.core.Status
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.math.PI
import kotlin.math.floor
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.random.Random

/**
 * The site's sounds, vibration and confetti (ui/visuals.js: UI.sound, UI.vibrate, UI.confetti), called where the site
 * calls them (app/play.js, app/openings.js, ui/board.js).
 * Sounds — no files, as on the site: the same notes, waves, lengths and volumes as its WebAudio beeps, made once into
 * samples and played through AudioTrack (the media volume; MainActivity points the volume keys at it). Sound on / off —
 * this phone's own setting (the site keeps it in the browser, not in the account either): 🔊 on the shelf.
 * Vibration — as on the site, also with the sound off. Confetti: a burst over every screen (ConfettiLayer in App),
 * none when the phone has animations turned off (the site: prefers-reduced-motion).
 */
object Fx {
    private const val RATE = 44100
    private var app: Context? = null
    /** Off — no sounds (the site's Progress.state.muted; on by default — CONFIG.soundOnByDefault). */
    var muted by mutableStateOf(false)
        private set
    private val worker = Executors.newSingleThreadScheduledExecutor()
    private val ready = HashMap<String, ShortArray>()           // only the worker thread touches it

    fun init(ctx: Context) {
        val a = ctx.applicationContext
        app = a
        muted = a.getSharedPreferences("settings", Context.MODE_PRIVATE).getBoolean("muted", false)
        worker.execute { for (k in SOUNDS.keys) samples(k) }    // ready before the first move
    }

    fun toggleMuted() {
        muted = !muted
        app?.getSharedPreferences("settings", Context.MODE_PRIVATE)?.edit()?.putBoolean("muted", muted)?.apply()
    }

    // ---------- sounds: notes in Hz, the wave, each note's length, the step between notes, the volume ----------
    private class Beep(val notes: List<Double>, val square: Boolean = false, val dur: Double = 0.13, val gap: Double = 0.09, val vol: Double = 0.12)

    private val SOUNDS = mapOf(
        "move" to Beep(listOf(620.0), dur = 0.07, vol = 0.09),
        "capture" to Beep(listOf(440.0, 300.0), dur = 0.09, gap = 0.05, vol = 0.11),
        "check" to Beep(listOf(880.0, 700.0), dur = 0.1, gap = 0.07),
        "good" to Beep(listOf(660.0, 880.0), gap = 0.08, dur = 0.12),
        "bad" to Beep(listOf(200.0, 160.0), square = true, dur = 0.15, gap = 0.11, vol = 0.05),
        "win" to Beep(listOf(523.0, 659.0, 784.0, 1047.0), gap = 0.1, dur = 0.2),
        "big" to Beep(listOf(523.0, 659.0, 784.0, 1047.0, 784.0, 1047.0, 1319.0), gap = 0.11, dur = 0.22),
    )

    fun move() = play("move")
    fun capture() = play("capture")
    fun check() = play("check")
    fun good() = play("good")
    fun bad() = play("bad")
    fun win() = play("win")
    fun big() = play("big")

    /** A move on the board (the site's BoardController.playMove): check — its sound; mate — none (the win comes);
     *  a capture; else the plain move. */
    fun moveSound(after: Position, m: Move) {
        when (Chess.status(after)) {
            Status.CHECK -> check()
            Status.MATE -> {}
            else -> if (m.captured != null) capture() else move()
        }
    }

    private fun play(name: String) {
        if (muted || app == null) return
        worker.execute {
            try {
                val pcm = samples(name)
                val track = AudioTrack.Builder()
                    .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                    .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(RATE).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                    .setBufferSizeInBytes(pcm.size * 2)
                    .setTransferMode(AudioTrack.MODE_STATIC)
                    .build()
                track.write(pcm, 0, pcm.size)
                track.play()
                worker.schedule({ try { track.release() } catch (e: Exception) {} }, pcm.size * 1000L / RATE + 300, TimeUnit.MILLISECONDS)
            } catch (e: Exception) { /* no sound this time — nothing else depends on it */ }
        }
    }

    private fun samples(name: String): ShortArray = ready.getOrPut(name) { render(SOUNDS.getValue(name)) }

    /** The site's beep(): each note starts `gap` after the previous one; its volume rises from 0.0001 to `vol` in 12 ms
     *  and falls back to 0.0001 by `dur` (exponential ramps), the note stops 30 ms later. Waves — band-limited (as
     *  WebAudio's): a sum of odd harmonics below half the sample rate. */
    private fun render(b: Beep): ShortArray {
        val t0 = 0.01
        val total = t0 + (b.notes.size - 1) * b.gap + b.dur + 0.03
        val out = DoubleArray((total * RATE).toInt() + 1)
        b.notes.forEachIndexed { i, f ->
            val start = t0 + i * b.gap
            val s0 = (start * RATE).toInt()
            val s1 = min(out.size, ((start + b.dur + 0.03) * RATE).toInt())
            val ks = (1..199 step 2).filter { it * f < RATE / 2.0 }.take(60)
            for (s in s0 until s1) {
                val t = s.toDouble() / RATE - start
                if (t < 0) continue
                val g = envelope(t, b.vol, b.dur)
                val ph = 2 * PI * f * t
                var x = 0.0
                for (k in ks) x += if (b.square) sin(k * ph) / k else (if ((k / 2) % 2 == 0) 1 else -1) * sin(k * ph) / (k * k)
                out[s] += x * (if (b.square) 4 / PI else 8 / (PI * PI)) * g
            }
        }
        return ShortArray(out.size) { (out[it].coerceIn(-1.0, 1.0) * 32767).toInt().toShort() }
    }

    private fun envelope(t: Double, vol: Double, dur: Double): Double {
        val lo = 0.0001; val a = 0.012
        return when {
            t < a -> lo * (vol / lo).pow(t / a)
            t < dur -> vol * (lo / vol).pow((t - a) / (dur - a))
            else -> lo
        }
    }

    // ---------- vibration ----------
    fun vibrate(ms: Long) {
        val a = app ?: return
        try {
            val v: Vibrator? = if (Build.VERSION.SDK_INT >= 31) a.getSystemService(VibratorManager::class.java)?.defaultVibrator
                else @Suppress("DEPRECATION") (a.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator)
            if (v?.hasVibrator() == true) v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE))
        } catch (e: Exception) { /* no vibration */ }
    }

    // ---------- confetti ----------
    /** The burst being shown (a new one replaces it), or null. */
    internal var burst by mutableStateOf<Burst?>(null)
    internal class Burst(val count: Int)

    fun confetti(count: Int) {
        val a = app ?: return
        val scale = try { Settings.Global.getFloat(a.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) } catch (e: Exception) { 1f }
        if (scale == 0f) return
        burst = Burst(if (Edition.adult) (count * 0.6f).toInt() else count)
    }
}

private class Bit(var x: Float, var y: Float, var vx: Float, var vy: Float, val s: Float, var r: Float, val vr: Float, val c: Color)

/** The site's confetti (UI.confetti): pieces fly up from the middle of the screen and fall for 2.6 s; the same speeds,
 *  sizes and colours (per 60 frames a second, whatever the phone's rate). The grown-up build: fewer, its own colours,
 *  no ink outline. Over everything; touches go through. */
@Composable
fun ConfettiLayer() {
    val burst = Fx.burst ?: return
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val w = constraints.maxWidth.toFloat(); val h = constraints.maxHeight.toFloat()
        val dp = LocalDensity.current.density
        val bits = remember(burst) {
            val cols = if (Edition.adult) listOf(Sun, Berry, Meadow, Color(0xFF8FB3C9), Color(0xFFC9B8E0), Paper)
                else listOf(Color(0xFFFFC83D), Color(0xFFFF5C7A), Color(0xFF5CC181), Color(0xFF72C8F2), Color(0xFFB7A6F2), Color.White)
            List(burst.count) {
                Bit(
                    x = w * (0.2f + Random.nextFloat() * 0.6f), y = h * 0.35f,
                    vx = (Random.nextFloat() - 0.5f) * 18 * dp, vy = (-10 - Random.nextFloat() * 14) * dp,
                    s = (6 + Random.nextFloat() * 8) * dp, r = Random.nextFloat() * 6, vr = (Random.nextFloat() - 0.5f) * 0.4f,
                    c = cols[floor(Random.nextFloat() * cols.size).toInt().coerceAtMost(cols.size - 1)],
                )
            }
        }
        var frame by remember(burst) { mutableLongStateOf(0L) }
        LaunchedEffect(burst) {
            val start = withFrameNanos { it }
            var last = start
            while (true) {
                val now = withFrameNanos { it }
                val k = ((now - last) / 16_666_667.0).toFloat().coerceIn(0f, 4f)   // frames of the site's 60 per second
                last = now
                for (p in bits) {
                    p.vy += 0.55f * dp * k; p.x += p.vx * k; p.y += p.vy * k; p.vx *= 0.99f.pow(k); p.r += p.vr * k
                }
                frame = now
                if (now - start > 2_600_000_000L) break
            }
            if (Fx.burst === burst) Fx.burst = null
        }
        Canvas(Modifier.fillMaxSize()) {
            @Suppress("UNUSED_VARIABLE") val f = frame
            for (p in bits) {
                if (p.y > size.height + p.s) continue
                rotate(degrees = p.r * 180f / PI.toFloat(), pivot = Offset(p.x, p.y)) {
                    val tl = Offset(p.x - p.s / 2, p.y - p.s / 3); val sz = Size(p.s, p.s * 0.66f)
                    drawRect(p.c, topLeft = tl, size = sz)
                    if (!Edition.adult) drawRect(Color(0xFF23264A), topLeft = tl, size = sz, style = Stroke(width = 2 * dp))
                    else drawRect(Hairline, topLeft = tl, size = sz, style = Stroke(width = 1 * dp))
                }
            }
        }
    }
}
