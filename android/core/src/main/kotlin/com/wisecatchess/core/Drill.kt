package com.wisecatchess.core

import kotlin.math.pow
import kotlin.random.Random

/* Opening cards inside lessons — the site's game/drill.js (the rules are described there and in README.md →
   «Дебюты в уроках»). What is learned is a MOVE IN A POSITION: the level is kept per "<position> <uci>"
   (player.drill.mv), the same in every opening. Checked tests: fixtures/chess.json → drill. */

/** Our move of an opening: node — the position, move — our move there, before — our moves' positions on the way. */
class DrillItem(val g: Game, val node: Node, val move: Node, val key: String, val before: List<String>) {
    var leaf = false; internal set
}

/** A card: the target move and the way to it from the start; weight — how likely it is to come; behind — how many
 *  moves of ours are behind it in the checked openings. */
class DrillCard(val item: DrillItem, val level: Int, val weight: Double, val path: List<Node>, val behind: Int = 0) {
    val g get() = item.g
    val key get() = item.key
    val move get() = item.move
}

class Drill(private val book: OpeningBook) {
    /** trunk — our moves played by themselves before the opening's start (moveKeys); has — every moveKey of ours the
     *  opening has (its moves and the trunk). */
    private class Index(val items: List<DrillItem>, val moves: Map<String, Set<String>>, val byKey: Map<String, DrillItem>,
        val trunk: List<String>, val has: Set<String>)
    private val cache = HashMap<String, Index>()

    private fun index(g: Game): Index = synchronized(cache) {
        cache.getOrPut(g.id) {
            val items = ArrayList<DrillItem>(); val byKey = HashMap<String, DrillItem>(); val moves = HashMap<String, MutableSet<String>>()
            fun walk(n: Node, before: List<String>) {
                if (n.children.isEmpty()) return
                if (n.state.turn == g.player) {
                    val key = n.state.key
                    moves.getOrPut(key) { LinkedHashSet() }.addAll(n.children.mapNotNull { it.uci })
                    if (key !in byKey) { val it = DrillItem(g, n, n.children[0], key, before); byKey[key] = it; items += it }
                    walk(n.children[0], before + key)
                } else n.children.forEach { walk(it, before) }
            }
            walk(g.start, emptyList())
            // a leaf: no move of ours after it (no item has it as the last move of its way)
            val inner = items.mapNotNull { it.before.lastOrNull() }.toSet()
            for (it in items) it.leaf = it.key !in inner
            val trunk = ArrayList<String>()
            var t: Node = g.start
            while (true) {
                val par = t.parent ?: break
                if (par.state.turn == g.player) trunk += moveKey(par.state.key, t.uci!!)
                t = par
            }
            Index(items, moves, byKey, trunk, trunk.toSet() + items.map { moveKey(it.key, it.move.uci!!) })
        }
    }

    fun items(g: Game): List<DrillItem> = index(g).items

    fun isOn(p: Player, id: String) = p.drill.on[id] == true
    /** "All familiar": every move of the opening is at least level 1 (no meeting by the arrow). */
    fun isFam(p: Player, id: String) = p.drill.fam?.get(id) == true

    /** The knowledge key of the opening's move in the position `key`. */
    fun moveKeyOf(gid: String, key: String): String? {
        val g = book.get(gid) ?: return null
        val it = index(g).byKey[key] ?: return null
        return moveKey(key, it.move.uci!!)
    }
    fun stored(p: Player, gid: String, key: String): Int = moveKeyOf(gid, key)?.let { p.drill.mv[it] } ?: 0
    fun levelOf(p: Player, gid: String, key: String): Int = maxOf(stored(p, gid, key), if (isFam(p, gid)) 1 else 0)
    fun setLevel(p: Player, gid: String, key: String, lv: Int) { moveKeyOf(gid, key)?.let { p.drill.mv[it] = lv } }

    /** Old progress drill.lv[opening][position] → drill.mv (the higher level); what can't be converted stays in lv. */
    fun migrate(p: Player) {
        val old = p.drill.lv ?: return
        for (id in old.keys.toList()) {
            val m = old[id] ?: continue
            for (key in m.keys.toList()) {
                val mk = moveKeyOf(id, key) ?: continue
                p.drill.mv[mk] = maxOf(p.drill.mv[mk] ?: 0, m[key] ?: 0)
                m.remove(key)
            }
            if (m.isEmpty()) old.remove(id)
        }
        if (old.isEmpty()) p.drill.lv = null
    }

    /** Only the openings of this kind ("kids" / "adult") — the app's builds; null — as on the site (the children's, and
     *  the grown-up ones too for «Папакот»). */
    var only: String? = null

    fun checked(p: Player, adult: Boolean): List<Game> {
        val kind = only
        return (if (kind != null) book.list(kind) else book.visible(adult)).filter { isOn(p, it.id) }
    }
    private fun ready(p: Player, it: DrillItem) = it.before.all { k -> levelOf(p, it.g.id, k) >= Config.DRILL_MAX_LEVEL }

    /** "grey" | "red" | "yellow" | "light" | "green" | "dark" for our move in the position `key`. */
    fun colour(p: Player, g: Game, key: String): String {
        val it = index(g).byKey[key]; val lv = levelOf(p, g.id, key)
        return when {
            lv >= Config.DRILL_DARK_LEVEL -> "dark"
            lv > Config.DRILL_GREEN_LEVEL -> "green"
            lv >= Config.DRILL_GREEN_LEVEL -> "light"
            lv >= Config.DRILL_MAX_LEVEL -> "yellow"
            it != null && ready(p, it) -> "red"
            else -> "grey"
        }
    }

    /** The way from the start to the target position: the moves, in order. */
    fun pathTo(it: DrillItem): List<Node> {
        val path = ArrayList<Node>()
        var n: Node? = it.node
        while (n != null && n !== it.g.start) { path.add(0, n); n = n.parent }
        return path
    }

    /** What is behind each move of ours in these openings: moveKey → the moves of ours after it (moveKeys). The same
     *  move in several openings — the moves after it in every one of them; an opening that starts later (its first
     *  moves played by themselves) — behind each move of ours on that way too. As the site's behindOf. */
    private fun behindOf(games: List<Game>): Map<String, Set<String>> {
        val behind = HashMap<String, MutableSet<String>>()
        for (g in games) {
            val ix = index(g)
            for (x in ix.items) {
                val mk = moveKey(x.key, x.move.uci!!)
                for (bm in ix.trunk + x.before.map { k -> moveKey(k, ix.byKey.getValue(k).move.uci!!) }) {
                    if (bm == mk) continue
                    behind.getOrPut(bm) { HashSet() }.add(mk)
                }
            }
        }
        return behind
    }

    /** How likely a move is to be a card (0 — never): red 1 + `behind` (how many moves of ours are behind it — the
     *  trunk first: 1.e4 of nine openings is learned at once), a yellow leaf 1, a green leaf 1/3 at 5, 1/9 at 6, … */
    fun weight(p: Player, it: DrillItem, behind: Int = 0): Double {
        val lv = levelOf(p, it.g.id, it.key)
        if (!ready(p, it)) return 0.0
        if (lv < Config.DRILL_MAX_LEVEL) return 1.0 + behind
        if (!it.leaf) return 0.0
        return if (lv < Config.DRILL_GREEN_LEVEL) 1.0 else Config.DRILL_ASK_BASE.pow(-(lv - Config.DRILL_GREEN_LEVEL + 1).toDouble())
    }

    /** What a card can ask now: red moves and the leaves (with their weights); the same move in two checked openings — once. */
    fun cards(p: Player, adult: Boolean): List<DrillCard> {
        val out = ArrayList<DrillCard>(); val seen = HashSet<String>()
        val games = checked(p, adult); val behind = behindOf(games)
        for (g in games) for (it in items(g)) {
            val mk = moveKey(it.key, it.move.uci!!)
            if (!seen.add(mk)) continue
            val b = behind[mk]?.size ?: 0
            val w = weight(p, it, b)
            if (w > 0) out += DrillCard(it, levelOf(p, g.id, it.key), w, pathTo(it), b)
        }
        return out
    }

    /** The checked openings that have this move (a moveKey) — as a move of theirs or played by itself before their start. */
    fun openingsWith(p: Player, adult: Boolean, mk: String): List<Game> = checked(p, adult).filter { mk in index(it).has }

    private var last: String? = null
    /** A random card by the weights — not the same as the last one when there is another. */
    fun pick(p: Player, adult: Boolean, rnd: Random = Random.Default): DrillCard? {
        val all = cards(p, adult)
        val c = if (all.size > 1) all.filter { moveKey(it.key, it.move.uci!!) != last } else all
        if (c.isEmpty()) return null
        var r = rnd.nextDouble() * c.sumOf { it.weight }
        var pick = c.last()
        for (x in c) { pick = x; r -= x.weight; if (r < 0) break }
        last = moveKey(pick.key, pick.move.uci!!)
        return pick
    }

    /** A lesson's next card: an opening card with the player's share (%) if there is one, else null. */
    fun maybe(p: Player, adult: Boolean, rnd: Random = Random.Default): DrillCard? {
        val share = p.openingShare
        if (share <= 0 || rnd.nextDouble() * 100 >= share) return null
        return pick(p, adult, rnd)
    }

    /** Every move of ours the checked openings have in this position (uci) — "also good". */
    fun accepted(p: Player, adult: Boolean, state: Position): Set<String> {
        val key = state.key; val set = HashSet<String>()
        for (g in checked(p, adult)) index(g).moves[key]?.let { set.addAll(it) }
        return set
    }

    data class Mastery(val learned: Int, val green: Int, val studying: Int, val red: Int, val yellow: Int, val light: Int, val green6: Int, val dark: Int, val total: Int)
    fun mastery(p: Player, g: Game): Mastery {
        val c = HashMap<String, Int>()
        val its = items(g)
        for (it in its) c.merge(colour(p, g, it.key), 1, Int::plus)
        fun n(k: String) = c[k] ?: 0
        val green = n("light") + n("green") + n("dark")
        return Mastery(n("yellow") + green, green, n("red"), n("red"), n("yellow"), n("light"), n("green"), n("dark"), its.size)
    }

    companion object {
        /** The knowledge: the position (4 FEN fields) + the move (uci). */
        fun moveKey(key: String, uci: String) = "$key $uci"

        /** How often each card comes in the long run (0…1, in the same order) if nothing changes: pick() never gives the
         *  same card twice in a row, so a card of weight w out of the total W comes in a share ∝ w·(W − w) (the steady
         *  state of that chain), not w/W; one card — always. As the site's Drill.chances. */
        fun chances(cs: List<DrillCard>): List<Double> {
            if (cs.size < 2) return cs.map { 1.0 }
            val total = cs.sumOf { it.weight }
            val raw = cs.map { it.weight * (total - it.weight) }
            val sum = raw.sum()
            return raw.map { it / sum }
        }
    }
}
