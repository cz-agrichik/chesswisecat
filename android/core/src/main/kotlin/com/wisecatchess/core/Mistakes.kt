package com.wisecatchess.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlin.math.pow
import kotlin.random.Random

/**
 * A mistake of the child's own in the book «Ошибки» (the site's app/mistakes.js, the player's `mbook`, docs/DATA.md):
 * id «gameId:ply», the game (gid) and the ply; fen0 — the position before the opponent's last move (null: the child's
 * first move of the game) and that move (opp); fen — the position before the mistake, uci — the mistake; cls — its class
 * (0…6, how bad), theme (8, 0…5; 6, 7 — the aside folders, v156), col — what it teaches ('r' easy to avoid, 'y' could be avoided, 'n' no theme, 'g'
 * expected, 'i' idle); alts — the good answers (UCI, up to 12); lv — the level of the analysis; t — when it came in;
 * how it went: n played, ok solved at once, lrn solved at once so many times in a row, s the last result
 * ('clean' | 'mistakes' | 'shown'), last — when.
 */
@Serializable
data class MbookItem(
    val id: String, val gid: String, val ply: Int, val fen0: String?, val opp: String?, val fen: String, val uci: String,
    val cls: Int, val theme: Int, val col: String, val alts: List<String>, val lv: Int?, val t: Long,
    val n: Int, val ok: Int, val lrn: Int, val s: String?, val last: Long,
    /** The analysis's version it came from (v157: before Mistakes.MB_V — not kept); «не ошибка на нашем уровне» (7) —
     *  from which level it is one (ulv; null — not even at 2600). */
    val v: Int = 0, val ulv: Int? = null,
)

/**
 * «Ошибки» — the book of the child's own mistakes (the site's app/mistakes.js and progress.js cleanMbook). The book
 * comes from the account: the site finds the mistakes («Анализировать»); this app plays them again and writes back how
 * each went (record). The book is kept as it came — an item's fields this app doesn't know stay — and read through
 * items (cleaned as the site cleans it: a bad item left out, newest first, at most MAX).
 */
object Mistakes {
    const val MAX = 400
    /** The book keeps the mistakes of the analysis from this version on (the site's MB_V = MK_V 10, v157). */
    const val MB_V = 10
    /** Two hearts (the site's LIVES): a wrong move — one; both gone — the arrows of the good answers. */
    const val LIVES = 2
    /** The themes of the book in the order of the list: 8 — a piece blundered, 0…5 — activity in the opening, activity,
     *  poor development, a hanging piece, a simple tactic, a mate; 11 — «недооценили ответ соперника» (site v161). */
    val THEMES = listOf(8, 0, 1, 2, 3, 4, 5, 11)
    /** Apart (v156, the site's ASIDE): 6 «без темы», 7 «не ошибка на нашем уровне» — kept, a folder each under the
     *  themes, to look at or play there; not in «Играть мои ошибки», not in the lessons, not counted on the tile;
     *  10 «Обжалованные» (site v159) — an appeal won: only to look at, kept through a new analysis of the game. */
    val ASIDE = listOf(6, 7, 10)
    /** «Апеллировать» (site v158): how long Stockfish looks — half the position, half the move against its best. */
    const val APPEAL_MS = 5000
    private val KEPT = THEMES + ASIDE
    private val RESULTS = listOf("clean", "mistakes", "shown")
    private val COLS = listOf("r", "y", "n", "g", "i")
    private val UCI = Regex("""^[a-h][1-8][a-h][1-8][qrbn]?$""")
    private val FEN = Regex("""^[1-8pnbrqkPNBRQK/]{15,71} [wb] (-|[KQkq]{1,4}) (-|[a-h][36]) \d{1,4} \d{1,4}$""")
    private val ID = Regex("""^g\w{1,23}:\d{1,4}$""")
    private val GID = Regex("""^g\w{1,23}$""")

    // the site's String(x || '') and +x / int(x) on a JSON value: a number, a numeric string; null — 0, missing — NaN
    // (int: 0), anything else — NaN
    private fun str(e: JsonElement?): String = when (e) { null, is JsonNull -> ""; is JsonPrimitive -> e.content; else -> e.toString() }
    private fun num(e: JsonElement?): Double? = when (e) {
        null -> null
        is JsonNull -> 0.0
        is JsonPrimitive -> if (e.isString) (if (e.content.isBlank()) 0.0 else e.content.trim().toDoubleOrNull())
            else e.booleanOrNull?.let { if (it) 1.0 else 0.0 } ?: e.content.toDoubleOrNull()
        else -> null
    }
    private fun int(e: JsonElement?): Long = num(e)?.takeIf { it.isFinite() }?.let { maxOf(0L, Math.round(it)) } ?: 0L

    /** One item as the site's cleanMbookItem: null — not a mistake of the book. */
    fun cleanItem(e: JsonElement): MbookItem? {
        val x = e as? JsonObject ?: return null
        val id = str(x["id"]); val gid = str(x["gid"])
        if (!ID.matches(id) || !GID.matches(gid) || !id.startsWith("$gid:")) return null
        val fen = str(x["fen"]); val uci = str(x["uci"])
        val th = num(x["theme"])
        if (!FEN.matches(fen) || !UCI.matches(uci) || th == null || th != Math.floor(th) || th.toInt() !in KEPT) return null
        val fen0 = str(x["fen0"]).takeIf { FEN.matches(it) }
        val alts = (x["alts"] as? JsonArray)?.map(::str)?.filter { UCI.matches(it) }?.take(12) ?: emptyList()
        val v = int(x["v"]).toInt()
        if (v < MB_V) return null   // found by the rules before 10 (pawns developing, a tricky move a mistake, no deeper check)
        return MbookItem(
            id, gid, int(x["ply"]).toInt(), fen0, if (fen0 == null) null else str(x["opp"]).takeIf { UCI.matches(it) },
            fen, uci, minOf(6L, int(x["cls"])).toInt(), th.toInt(), str(x["col"]).takeIf { it in COLS } ?: "n", alts,
            minOf(3000L, int(x["lv"])).toInt().takeIf { it != 0 }, int(x["t"]), int(x["n"]).toInt(), int(x["ok"]).toInt(),
            int(x["lrn"]).toInt(), (x["s"] as? JsonPrimitive)?.contentOrNull?.takeIf { it in RESULTS }, int(x["last"]),
            v, if (th.toInt() == 7) minOf(3000L, int(x["ulv"])).toInt().takeIf { it != 0 } else null,
        )
    }

    /** The book as the site's cleanMbook: each id once (the first), newest first, at most MAX. */
    fun clean(raw: JsonElement?): List<MbookItem> {
        val seen = HashSet<String>()
        return ((raw as? JsonArray) ?: emptyList()).mapNotNull(::cleanItem).filter { seen.add(it.id) }.sortedByDescending { it.t }.take(MAX)
    }

    /** The player's book: theme — only its mistakes (an aside folder's too); null — all of our themes (not the aside ones:
     *  «Играть мои ошибки», the lessons, the tile — the site's itemsOf). */
    fun items(p: Player, theme: Int? = null): List<MbookItem> = clean(p.mbook).filter { if (theme == null) it.theme in THEMES else it.theme == theme }
    /** The aside folders' mistakes (the site's allOf, 6 and 7). */
    fun aside(p: Player): List<MbookItem> = clean(p.mbook).filter { it.theme in ASIDE }

    /** How it went (the site's record): played once more, when, the result; at once — one step more learned (its weight a
     *  third), else back to not learned. Written into the item as it came (its other fields stay). */
    fun record(p: Player, id: String, kind: String, now: Long = System.currentTimeMillis()) {
        val list = (p.mbook as? JsonArray)?.toMutableList() ?: return
        val i = list.indexOfFirst { cleanItem(it)?.id == id }
        if (i < 0) return
        val it = cleanItem(list[i]) ?: return
        val clean = kind == "clean"
        list[i] = JsonObject((list[i] as JsonObject) + mapOf(
            "n" to JsonPrimitive(it.n + 1), "last" to JsonPrimitive(now), "s" to JsonPrimitive(kind),
            "ok" to JsonPrimitive(if (clean) it.ok + 1 else it.ok), "lrn" to JsonPrimitive(if (clean) it.lrn + 1 else 0),
        ))
        p.mbook = JsonArray(list); p.updatedAt = now
    }

    /** An appeal won (the site's dismiss, v159): the move goes to «Обжалованные» (theme 10) — not played, not counted; a
     *  new «Анализировать» of the game keeps it there (addGame). The item is changed as it came (its other fields kept). */
    fun dismiss(p: Player, id: String, now: Long = System.currentTimeMillis()) {
        val raw = (p.mbook as? JsonArray) ?: return
        var changed = false
        val list = raw.map { e ->
            val o = e as? JsonObject
            if (o == null || changed || cleanItem(e)?.id != id) e
            else { changed = true; JsonObject(o.filterKeys { it != "ulv" } + ("theme" to JsonPrimitive(10))) }
        }
        if (!changed) return
        p.mbook = JsonArray(list); p.updatedAt = now
    }

    /** «Апеллировать» (the site's appealOf): the position judged longer — top: Stockfish on it (its best move and score);
     *  deep: the move of the game and that best one, side by side; alone: the position after the move on its own (no exact
     *  line of it in deep). → the chances lost (win %) and whether it is still a mistake (as the analysis decides: goodTo
     *  of its class). The best move itself — no mistake. */
    fun appealVerdict(fen: String, uci: String, top: SfResult, deep: Map<String, SfScore>, alone: SfScore?): Pair<Double, Boolean> {
        if (top.best == uci) return 0.0 to false
        val c = if (fen.split(' ').getOrNull(1) == "b") 'b' else 'w'
        val after = deep[uci] ?: alone ?: return 0.0 to true
        val ref = top.best?.let { deep[it] } ?: top.score
        val loss = Sf.lossOf(ref, after, c)
        return loss to (Sf.goodTo(Sf.classOf(loss)) != null)
    }

    /** A game's mistakes into the book (the site's addGame, after «Анализировать»): those of an earlier analysis of it
     *  replaced (how each went — kept), our themes and the aside ones (not idle), each with the position before it, the opponent's move before
     *  that, the good answers, the level, the analysis's version (v) and — «не ошибка на нашем уровне» — from which level it
     *  is one (ulv); the other mistakes stay as they came; newest first, at most MAX. */
    fun addGame(p: Player, g: GameRecord, x: List<MkFound>, lv: Int?, v: Int = GameMistakes.V, now: Long = System.currentTimeMillis()) {
        val raw = (p.mbook as? JsonArray) ?: JsonArray(emptyList())
        val old = HashMap<String, MbookItem>(); val others = mutableListOf<JsonElement>()
        for (e in raw) { val it = cleanItem(e); if (it != null && it.gid == g.id) old.putIfAbsent(it.id, it) else others += e }
        val line = GameRules.line(g.moves)
        val fens = line.states.map(Chess::toFEN)
        val fresh = x.filter { it.ply < fens.size - 1 && it.theme in KEPT }.map { e ->
            val id = "${g.id}:${e.ply}"; val was = old[id]
            val appealed = was?.theme == 10 && was.uci == e.uci   // an appeal won stays won (site v159)
            JsonObject(mapOf(
                "id" to JsonPrimitive(id), "gid" to JsonPrimitive(g.id), "ply" to JsonPrimitive(e.ply),
                "fen0" to (if (e.ply > 0) JsonPrimitive(fens[e.ply - 1]) else JsonNull), "opp" to (if (e.ply > 0) JsonPrimitive(g.moves[e.ply - 1]) else JsonNull),
                "fen" to JsonPrimitive(fens[e.ply]), "uci" to JsonPrimitive(e.uci), "cls" to JsonPrimitive(e.cls), "theme" to JsonPrimitive(if (appealed) 10 else e.theme),
                "col" to JsonPrimitive(e.col), "alts" to JsonArray(e.alts.map { JsonPrimitive(it.uci) }), "lv" to (lv?.let(::JsonPrimitive) ?: JsonNull),
                "t" to JsonPrimitive(was?.t?.takeIf { it != 0L } ?: now), "n" to JsonPrimitive(was?.n ?: 0), "ok" to JsonPrimitive(was?.ok ?: 0),
                "lrn" to JsonPrimitive(was?.lrn ?: 0), "s" to (was?.s?.let(::JsonPrimitive) ?: JsonNull), "last" to JsonPrimitive(was?.last ?: 0L),
                "v" to JsonPrimitive(v),
            ) + (e.up?.lv?.takeIf { e.theme == 7 && !appealed }?.let { mapOf("ulv" to JsonPrimitive(it)) } ?: emptyMap()))
        }
        val all = (others + fresh).sortedByDescending { e -> cleanItem(e)?.t ?: -1L }
        val kept = all.take(MAX)
        p.mbook = if (kept.isEmpty()) null else JsonArray(kept)
        p.updatedAt = now
    }

    /** A game deleted — its mistakes go too (the site's removeGame); none left — no book. */
    fun removeGame(p: Player, gid: String) {
        val list = p.mbook as? JsonArray ?: return
        val left = list.filter { (it as? JsonObject)?.get("gid")?.let(::str) != gid }
        if (left.size != list.size) p.mbook = if (left.isEmpty()) null else JsonArray(left)
    }

    /** The next card's kind in «Решать» when the player repeats mistakes (the site's play.js pickKind): "mistake",
     *  "opening" or "puzzle" by the shares (%); the two together above 100 — no puzzles, the two in proportion. */
    fun lessonKind(p: Player, rnd: Random = Random.Default): String {
        val o = p.openingShare; val m = p.mistakeShare
        val r = rnd.nextDouble() * maxOf(100, o + m)
        return if (r < m) "mistake" else if (r < m + o) "opening" else "puzzle"
    }

    /** The last mistake played in lessons: not twice in a row (the site's lastInLesson). */
    var lastInLesson: String? = null

    /** Its weight in picking: 1 not learned, solved at once — a third each time (1 → 1/3 → 1/9 …). */
    fun weight(it: MbookItem): Double = 3.0.pow(-it.lrn)

    /** The next one (the site's pick): at random by weight, never the one just played (when there is another). */
    fun pick(items: List<MbookItem>, lastId: String?, rnd: Random = Random.Default): MbookItem? {
        val pool = if (items.size > 1) items.filter { it.id != lastId } else items
        var r = rnd.nextDouble() * pool.sumOf(::weight)
        for (it in pool) { r -= weight(it); if (r <= 0) return it }
        return pool.lastOrNull()
    }

    /** How it stands: "new" — not tried yet, "bad" — the last time not solved at once (work to do), "ok" — learned lrn
     *  times in a row. */
    fun state(it: MbookItem): String = if (it.n == 0) "new" else if (it.lrn == 0) "bad" else "ok"

    /** Its mark by how bad it was (the site's ['', '', '?!', '?!', '?', '?', '??'][cls]). */
    fun mark(cls: Int): String = when (cls) { 2, 3 -> "?!"; 4, 5 -> "?"; 6 -> "??"; else -> "?" }

    /** The move's number before it: «12.» or «12…» (the site's label). */
    fun moveNo(ply: Int): String = "${ply / 2 + 1}${if (ply % 2 == 1) "…" else "."}"
}
