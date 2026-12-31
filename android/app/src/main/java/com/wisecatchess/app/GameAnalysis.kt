package com.wisecatchess.app

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.wisecatchess.core.Chess
import com.wisecatchess.core.GameLevel
import com.wisecatchess.core.GameMistakes
import com.wisecatchess.core.GameMistakesRec
import com.wisecatchess.core.MistakeFinder
import com.wisecatchess.core.Mistakes
import com.wisecatchess.core.SfResult
import com.wisecatchess.core.SfScore
import com.wisecatchess.core.GameLevels
import com.wisecatchess.core.GameRecord
import com.wisecatchess.core.Games
import com.wisecatchess.core.ImpRec
import com.wisecatchess.core.Imports
import com.wisecatchess.core.LevelSearch
import com.wisecatchess.core.Player
import com.wisecatchess.core.Progress
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

/**
 * «Анализировать» — the site's app/game.js analyseGame: the level by the game (Maia — MaiaEngine, downloaded the first
 * time — on its moves, each side against the other's level as played; core LevelSearch), then the child's mistakes,
 * good moves and tricky ones at GameMistakes.LEVEL (core MistakeFinder — the site's level/mistakes.js — with the site's
 * Stockfish, app/Stockfish.kt, and Maia), and Stockfish on every position (the thermometer, the graph); the mistakes
 * of our themes go into «Ошибки» (Mistakes.addGame — the player's book, synced). One game at a time, in the
 * background: leaving the screen doesn't stop it. The level and the analysis are kept only on this device
 * (files/levels.json and files/mistakes.json — the site's localStorage chesswisecat.levels.v1 and .mistakes.v1).
 * A game opened in «Анализ партии» (ImportStore) is analysed the same way, but each side looked at (both, unless opened
 * as one's) at its own level — its level by the moves, against the other side's Elo of the PGN; nothing of it goes to
 * «Ошибки» until it goes «В мои игры» (moveTo).
 */
object GameAnalysis {
    /** The game being analysed (null — none), how far (0…1), Maia's download (null — none), what goes now
     *  ('level' | 'mistakes'). */
    var counting by mutableStateOf<String?>(null)
        private set
    var progress by mutableStateOf(0f)
        private set
    var loading by mutableStateOf<Float?>(null)
        private set
    var stage by mutableStateOf("level")
        private set
    /** The game whose analysis failed last (its button is there again). */
    var failed by mutableStateOf<String?>(null)
        private set
    /** Up by one when a level or an analysis is kept or forgotten: the screens read it to redraw. */
    var version by mutableIntStateOf(0)
        private set

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var all: MutableMap<String, MutableMap<String, GameLevel>>? = null
    private var mk: MutableMap<String, MutableMap<String, GameMistakesRec>>? = null

    private fun file(ctx: Context) = File(ctx.filesDir, GameLevels.FILE)
    private fun load(ctx: Context): MutableMap<String, MutableMap<String, GameLevel>> =
        all ?: GameLevels.parse(runCatching { file(ctx).takeIf { it.isFile }?.readText() }.getOrNull()).also { all = it }
    private fun store(ctx: Context) {
        val a = all ?: return
        write(file(ctx), GameLevels.encode(a))
        version++
    }
    private fun mkFile(ctx: Context) = File(ctx.filesDir, GameMistakes.FILE)
    private fun mkLoad(ctx: Context): MutableMap<String, MutableMap<String, GameMistakesRec>> =
        mk ?: GameMistakes.parse(runCatching { mkFile(ctx).takeIf { it.isFile }?.readText() }.getOrNull()).also { mk = it }
    private fun mkStore(ctx: Context) {
        val a = mk ?: return
        write(mkFile(ctx), GameMistakes.encode(a))
        version++
    }
    private fun write(f: File, text: String) {
        runCatching {
            val tmp = File(f.path + ".tmp")
            tmp.writeText(text)
            if (!tmp.renameTo(f)) { f.delete(); tmp.renameTo(f) }
        }
    }

    /** A player's games counted here: gameId → the level. */
    fun of(ctx: Context, playerId: String): Map<String, GameLevel> = load(ctx)[playerId].orEmpty()
    /** A game's analysis kept here (null — none; an earlier version's — still there, but not fresh). */
    fun mistakesOf(ctx: Context, playerId: String, gameId: String): GameMistakesRec? = mkLoad(ctx)[playerId]?.get(gameId)
    /** Analysed by this version (else «Анализировать» comes back: new rules reach the games analysed before). */
    fun analysed(ctx: Context, playerId: String, gameId: String): Boolean = GameMistakes.fresh(mistakesOf(ctx, playerId, gameId))
    /** Up to date (the site's freshFor): this version, and a game of the child's — at the level set now (v157). */
    fun analysed(ctx: Context, player: Player, gameId: String, imp: Boolean): Boolean =
        GameMistakes.fresh(mistakesOf(ctx, player.id, gameId), imp, Progress.mkLevel(player))

    /** A game deleted: its level and its analysis go too (its mistakes in «Ошибки» — Games.delete). */
    fun forget(ctx: Context, playerId: String, gameId: String) {
        if (load(ctx)[playerId]?.remove(gameId) != null) store(ctx)
        if (mkLoad(ctx)[playerId]?.remove(gameId) != null) mkStore(ctx)
    }

    /** An opened game gone «В мои игры» as g (side c): its level and its analysis move to the new id (the site's
     *  outerFrom); the child's side's mistakes — into «Ошибки» (the player's book: save the family after). */
    fun moveTo(ctx: Context, player: Player, fromId: String, g: GameRecord) {
        val c = g.c
        load(ctx)[player.id]?.remove(fromId)?.let { lv -> load(ctx).getValue(player.id)[g.id] = lv.copy(c = c); store(ctx) }
        val got = mkLoad(ctx)[player.id]?.remove(fromId) ?: return
        mkLoad(ctx).getValue(player.id)[g.id] = got
        mkStore(ctx)
        if (GameMistakes.fresh(got)) Mistakes.addGame(player, g, got.x.filter { (if (it.ply % 2 == 1) "b" else "w") == c }, got.lvs?.get(c) ?: got.lv)
    }

    /** A game to analyse: one of «Мои игры» (rec), or one opened in «Анализ партии» (rec null: the sides looked at —
     *  its c, else both). oppo — each side's opponent for the level by the moves. */
    class Job(val id: String, val moves: List<String>, val c: String?, val oppo: Map<Char, Int>, val rec: GameRecord?) {
        val imp: Boolean get() = rec == null
        val sides: List<Char> get() = c?.let { listOf(it[0]) } ?: listOf('w', 'b')
    }
    /** The child's game: each side's opponent as played; played elsewhere — the Elo as written, on Maia's step
     *  (the site's countLevel). */
    fun jobOf(g: GameRecord): Job {
        val me = g.c[0]; val maia = if (me == 'w') 'b' else 'w'
        val oppo = if (Games.isOuter(g)) mapOf(me to Imports.maiaElo(g.e.toString()), maia to Imports.maiaElo(g.me.toString()))
            else mapOf(me to g.e, maia to (if (g.me > 0) g.me else g.e))
        return Job(g.id, g.moves, g.c, oppo, g)
    }
    /** An opened game: against the other side's Elo of the PGN (none — 1500). */
    fun jobOf(r: ImpRec): Job = Job(r.id, r.moves, r.c, Imports.oppoOf(r), null)

    /** The app's engines for the analysis: the site's Stockfish (and its deeper look at a mistake's moves, v156; its two
     *  best moves, v161 — failed: none, as the site's catch), Maia on a batch (the most common moves first). */
    val engines: MistakeFinder.Engines = object : MistakeFinder.Engines {
        override suspend fun sf(fen: String): SfResult = Stockfish.judge(fen)
        override suspend fun deep(fen: String, ucis: List<String>): Map<String, SfScore> = Stockfish.deep(fen, ucis)
        override suspend fun top(fen: String): List<Pair<String, SfScore>>? =
            try { Stockfish.top(fen, 2) } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Exception) { null }
        override suspend fun maia(batch: List<MistakeFinder.Ask>): List<List<Pair<String, Double>>> = withContext(Dispatchers.Default) {
            batch.chunked(64).flatMap { part ->
                MaiaEngine.shares(part.map { q -> LevelSearch.Query((q.prior + q.fen).map(Chess::parseFEN), q.selfElo, q.oppoElo) })
            }.map { m -> m.entries.map { it.key to it.value }.sortedByDescending { it.second } }
        }
    }

    /** Maia ready (downloaded the first time — loading shows how far). */
    suspend fun maiaReady(ctx: Context) {
        val app = ctx.applicationContext
        withContext(Dispatchers.IO) { MaiaEngine.load(app.filesDir) { p -> loading = p } }
        loading = null
    }

    /** The analysis going, one at a time (the site's allRun): a game alone (one — from its row or its view) or
     *  «Анализировать все»; how many games, how many done, when it began; imp — of «Анализ партии». It goes on whatever
     *  screen is open (AnalysisStrip shows it on the others); ⏹ — stop(): at once. */
    class Run(val n: Int, val t0: Long = System.currentTimeMillis(), val imp: Boolean = false, val one: Boolean = false) {
        var k by mutableIntStateOf(0)
            internal set
    }
    var run by mutableStateOf<Run?>(null)
        private set
    private var going: kotlinx.coroutines.Job? = null
    /** Each analysis's own number: one stopped and still finishing touches nothing of the next one. */
    private var token = 0
    /** Busy: a game analysed or a run going (one at a time). */
    val busy: Boolean get() = counting != null || run != null

    /** ⏹: the analysis stops at once — the game going now stays as it was (not analysed; its level, if counted already,
     *  kept), the games done before it are kept. Said so. */
    fun stop(ctx: Context, w: Words) {
        val g = going ?: return
        going = null; token++
        g.cancel()
        run = null; counting = null; loading = null; progress = 0f
        impToast(ctx, w.t("gStopped"))
    }

    /** The games to analyse (the site's toAnalyse): finished, more than 3 moves, not analysed by this version. */
    fun toAnalyse(ctx: Context, player: Player): List<GameRecord> =
        player.games.orEmpty().filter { it.finished && (it.moves.size + 1) / 2 > 3 && !analysed(ctx, player, it.id, false) }
    /** The child's games analysed before (any version, any level) and not up to date now — counted again when the level
     *  changes (relevel; the site's toRedo): not the ones never analysed. */
    fun toRedo(ctx: Context, player: Player): List<GameRecord> =
        player.games.orEmpty().filter { it.finished && (it.moves.size + 1) / 2 > 3 && mistakesOf(ctx, player.id, it.id) != null && !analysed(ctx, player, it.id, false) }
    /** The opened games to analyse: more than 3 moves (finished or not), not analysed by this version. */
    fun toAnalyse(ctx: Context, player: Player, imports: List<ImpRec>): List<ImpRec> =
        imports.filter { (it.moves.size + 1) / 2 > 3 && !analysed(ctx, player.id, it.id) }

    /** The levels a game's mistakes are looked at by default, by side: as analysed before; else the child's game —
     *  GameMistakes.LEVEL, an opened one — its side's level by the moves (on the step of 50; not counted yet — null:
     *  «по ходам», counted first). The site's lvDefault. */
    fun levelsOf(ctx: Context, player: Player, j: Job): Map<Char, Int?> {
        val got = mistakesOf(ctx, player.id, j.id); val r = of(ctx, player.id)[j.id]
        return j.sides.associateWith { c ->
            if (!j.imp) Progress.mkLevel(player)   // the child's game — the level set (v157)
            else got?.lvs?.get(c.toString()) ?: got?.lv?.takeIf { c.toString() == j.c } ?: when {
                r == null -> null
                else -> byMoves(r, c) ?: GameMistakes.LEVEL
            }
        }
    }
    private fun byMoves(r: GameLevel?, c: Char): Int? = r?.side(c)?.takeIf { it.n > 0 }?.best?.let { b -> Math.round(b / 50.0).toInt() * 50 }

    /** Analyse a game (nothing if busy) at the levels by side («Наш уровень»; null — an opened game's by the moves): its
     *  level, if not counted yet (≈ 30 % of the way), then the mistakes; done — kept; the child's game — its mistakes
     *  into «Ошибки», onBook() (the family saved). */
    fun start(ctx: Context, player: Player, j: Job, onBook: () -> Unit = {}, levels: Map<Char, Int?> = levelsOf(ctx, player, j)) {
        if (busy) return
        val app = ctx.applicationContext
        val r = Run(1, imp = j.imp, one = true); run = r
        going = scope.launch { try { analyse(app, player, j, levels, onBook) } finally { if (run === r) run = null; afterRun(app, player, onBook) } }
    }

    /** «Анализировать все»: the games not analysed yet, the newest first, one after another (each at its levels);
     *  ⏹ — stop(); one failing — the run ends there. imports — «Анализ партии»'s list. */
    fun startAll(ctx: Context, player: Player, onBook: () -> Unit, imports: List<ImpRec>? = null, redo: Boolean = false) {
        if (busy) return
        val app = ctx.applicationContext
        val list = if (imports != null) toAnalyse(app, player, imports).sortedByDescending { it.t }.map { jobOf(it) }
            else (if (redo) toRedo(app, player) else toAnalyse(app, player)).sortedByDescending { it.t }.map { jobOf(it) }
        if (list.isEmpty()) return
        val r = Run(list.size, imp = imports != null); run = r
        going = scope.launch {
            try {
                for (j in list) {
                    // the child's game — at its level kept (else LEVEL); an opened one — each side at its level by the moves
                    val lv = if (j.imp) j.sides.associateWith { null } else levelsOf(app, player, j)
                    if (!analyse(app, player, j, lv, onBook)) break
                    r.k++
                }
            } finally { if (run === r) run = null; afterRun(app, player, onBook) }
        }
    }

    /* ---- the level the child's games are analysed at changed (v157: «Ошибки ищем на уровне …», the site's relevel) ---- */
    private var relevelWait = false
    private var relevelJob: kotlinx.coroutines.Job? = null
    /** Set at once (the player saved by the caller); a moment later (more taps — one change) the games analysed before and
     *  not at it now — counted again in the background (the strip at the top, ⏹), Stockfish's part not asked again (kept
     *  with each game: GameMistakes.count before); another analysis going — stopped, then this one. */
    fun relevel(ctx: Context, w: Words, player: Player, onBook: () -> Unit) {
        val app = ctx.applicationContext
        relevelJob?.cancel()
        relevelJob = scope.launch {
            kotlinx.coroutines.delay(1200)
            if (busy) { relevelWait = true; if (run != null) stop(app, w); return@launch }
            val n = toRedo(app, player).size
            if (n > 0) { impToast(app, w.t("mkRelevel", Progress.mkLevel(player), n)); startAll(app, player, onBook, redo = true) }
        }
    }
    private fun afterRun(app: Context, player: Player, onBook: () -> Unit) {
        if (!relevelWait) return
        relevelWait = false
        scope.launch { kotlinx.coroutines.delay(300); if (!busy) startAll(app, player, onBook, redo = true) }
    }

    /** How far a run is, in words: «Разобрано 2 из 5 · осталось ≈ 4 мин». */
    fun runText(w: Words): String? {
        val r = run ?: return null
        val done = r.k + (if (counting != null) progress.toDouble() else 0.0)
        val per = if (r.k > 0) (System.currentTimeMillis() - r.t0) / done else 0.0
        return w.t("gAllProgress", r.k, r.n) + (if (per > 0) " · " + w.t("gAllEta", maxOf(1L, Math.round((r.n - done) * per / 60000))) else "")
    }
    /** How far a run is, 0…1. */
    fun runFrac(): Float = run?.let { r -> ((r.k + (if (counting != null) progress else 0f)) / r.n).coerceIn(0f, 1f) } ?: 0f

    /** One game: the level (if not counted yet), then the mistakes at the levels. False — it failed. */
    private suspend fun analyse(app: Context, player: Player, j: Job, levels: Map<Char, Int?>, onBook: () -> Unit): Boolean {
        val t = ++token   // stopped (⏹) — what is still finishing writes nothing that the next one shows
        counting = j.id; progress = 0f; failed = null; loading = null; stage = "level"
        try {
            maiaReady(app)
            if (load(app)[player.id]?.get(j.id) == null) {
                val plies = LevelSearch.pliesOf(j.moves)
                val n = LevelSearch.estimate(plies)
                var done = 0
                val res = withContext(Dispatchers.Default) {
                    LevelSearch.levelOfGame({ MaiaEngine.shares(it) }, plies, j.oppo, onChunk = { k ->
                        ensureActive()   // ⏹: Maia's counting is not a suspension — it stops here, between the chunks
                        done += k; if (token == t) progress = 0.3f * minOf(0.99f, done.toFloat() / n)
                    })
                }
                load(app).getOrPut(player.id) { mutableMapOf() }[j.id] = GameLevel(res.getValue('w'), res.getValue('b'), j.c, System.currentTimeMillis())
                store(app)
            }
            // the mistakes, good moves and tricky ones of each side looked at, at its level (the site's lvs: «Наш
            // уровень»; an opened game's side not given — its level by the moves, else LEVEL)
            currentCoroutineContext().ensureActive()
            stage = "mistakes"; progress = 0.3f
            val r = load(app)[player.id]?.get(j.id)
            val lvs = j.sides.associateWith { c -> (levels[c] ?: byMoves(r?.takeIf { j.imp }, c) ?: GameMistakes.LEVEL).coerceIn(600, 2600) }
            val before = mistakesOf(app, player.id, j.id)   // what Stockfish said about it before: not asked again (v157)
            val rec = withContext(Dispatchers.Default) {
                GameMistakes.count(engines, j.moves, j.sides, lvs, j.c?.get(0), before) { f -> if (token == t) progress = 0.3f + 0.7f * f.toFloat() }
            }
            currentCoroutineContext().ensureActive()   // stopped while the last answers came: not kept
            mkLoad(app).getOrPut(player.id) { mutableMapOf() }[j.id] = rec
            mkStore(app)
            j.rec?.let { g ->   // and into «Ошибки» — the child's games only
                Mistakes.addGame(player, g, rec.x, rec.lv)
                onBook()
            }
            return true
        } catch (e: Exception) {
            if (e is kotlinx.coroutines.CancellationException) throw e
            android.util.Log.w("WiseCat", "analysis: $e")
            failed = j.id
            return false
        } finally {
            if (token == t) { counting = null; loading = null }
        }
    }
}
