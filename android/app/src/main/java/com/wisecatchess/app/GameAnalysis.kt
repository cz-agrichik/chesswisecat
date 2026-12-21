package com.wisecatchess.app

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.wisecatchess.core.GameLevel
import com.wisecatchess.core.GameLevels
import com.wisecatchess.core.GameRecord
import com.wisecatchess.core.LevelSearch
import com.wisecatchess.core.Player
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

/**
 * The level by a game — the site's «Анализировать» (app/game.js countLevel): Maia (MaiaEngine — downloaded the first
 * time) on the game's moves, each side against the other's level as it was played; the search — core LevelSearch.
 * One game at a time, in the background: leaving the screen doesn't stop it, the result is kept when it's done. Kept
 * only on this device (files/levels.json — the site's localStorage chesswisecat.levels.v1: not in the account), so
 * the screens show the level of the games counted here.
 */
object GameAnalysis {
    /** The game being counted (null — none), how far (0…1), Maia's download (null — none). */
    var counting by mutableStateOf<String?>(null)
        private set
    var progress by mutableStateOf(0f)
        private set
    var loading by mutableStateOf<Float?>(null)
        private set
    /** The game whose count failed last (its button is there again). */
    var failed by mutableStateOf<String?>(null)
        private set
    /** Up by one when a level is kept or forgotten: the screens read it to redraw. */
    var version by mutableIntStateOf(0)
        private set

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var all: MutableMap<String, MutableMap<String, GameLevel>>? = null

    private fun file(ctx: Context) = File(ctx.filesDir, GameLevels.FILE)
    private fun load(ctx: Context): MutableMap<String, MutableMap<String, GameLevel>> =
        all ?: GameLevels.parse(runCatching { file(ctx).takeIf { it.isFile }?.readText() }.getOrNull()).also { all = it }
    private fun store(ctx: Context) {
        val a = all ?: return
        runCatching {
            val f = file(ctx); val tmp = File(f.path + ".tmp")
            tmp.writeText(GameLevels.encode(a))
            if (!tmp.renameTo(f)) { f.delete(); tmp.renameTo(f) }
        }
        version++
    }

    /** A player's games counted here: gameId → the level. */
    fun of(ctx: Context, playerId: String): Map<String, GameLevel> = load(ctx)[playerId].orEmpty()

    /** A game deleted: its level goes too. */
    fun forget(ctx: Context, playerId: String, gameId: String) {
        val mine = load(ctx)[playerId] ?: return
        if (mine.remove(gameId) != null) store(ctx)
    }

    /** Count a game's level (nothing if another one is being counted). */
    fun start(ctx: Context, player: Player, g: GameRecord) {
        if (counting != null) return
        val app = ctx.applicationContext
        counting = g.id; progress = 0f; failed = null; loading = null
        scope.launch {
            try {
                withContext(Dispatchers.IO) { MaiaEngine.load(app.filesDir) { p -> loading = p } }
                loading = null
                val plies = LevelSearch.pliesOf(g)
                val me = g.c[0]; val maia = if (me == 'w') 'b' else 'w'
                val oppo = mapOf(me to g.e, maia to (if (g.me > 0) g.me else g.e))   // each side's opponent, as played
                val n = LevelSearch.estimate(plies)
                var done = 0
                val res = withContext(Dispatchers.Default) {
                    LevelSearch.levelOfGame({ MaiaEngine.shares(it) }, plies, oppo, onChunk = { k ->
                        done += k; progress = minOf(0.99f, done.toFloat() / n)
                    })
                }
                load(app).getOrPut(player.id) { mutableMapOf() }[g.id] = GameLevel(res.getValue('w'), res.getValue('b'), g.c, System.currentTimeMillis())
                store(app)
            } catch (e: Exception) {
                android.util.Log.w("WiseCat", "level: $e")
                failed = g.id
            } finally {
                counting = null; loading = null
            }
        }
    }
}
