package com.wisecatchess.core

import kotlin.random.Random

/* The openings as move trees (data/openings/<id>.json → the site's game/opening-book.js) and the lines a child
   learns (the site's core/pgn.js → lines, weightedShuffle, alternatives). */

/** A move of the study (the root has none): state — the position after it. */
class Node(val san: String?, val nag: String, val uci: String?, val move: Move?, val state: Position, val parent: Node?) {
    val children = ArrayList<Node>()
    override fun toString() = san ?: "start"
}

/** An opening: start — where the learning starts (a grown-up chapter that continues another one: after its first moves). */
class Game(val meta: OpeningMeta, val player: Char, val root: Node, val start: Node) {
    val id get() = meta.id
    val kind get() = meta.kind
    val icon get() = meta.icon
}

class OpeningBook(private val content: Content) {
    private val games = HashMap<String, Game?>()

    fun get(id: String): Game? = synchronized(games) { games.getOrPut(id) { build(id) } }

    /** The openings of one kind ("kids" / "adult"), in their order. */
    fun list(kind: String): List<Game> = content.index.openings.filter { it.kind == kind }.mapNotNull { get(it.id) }

    /** The openings of a kind by folder (the site's list: the folders in the catalog's order, each with its openings;
     *  then the openings in no folder). The children's have no folders. */
    class Folders(val folders: List<Pair<OpeningGroup, List<Game>>>, val loose: List<Game>)
    fun folders(kind: String): Folders {
        val games = list(kind)
        val groups = content.index.groups.filter { gr -> games.any { it.meta.group == gr.id } }
        return Folders(groups.map { gr -> gr to games.filter { it.meta.group == gr.id } }, games.filter { g -> groups.none { it.id == g.meta.group } })
    }

    /** What a player sees: the children's openings; the grown-up ones too for «Папакот». */
    fun visible(adult: Boolean): List<Game> = list("kids") + if (adult) list("adult") else emptyList()

    private fun build(id: String): Game? {
        val meta = content.index.openings.firstOrNull { it.id == id } ?: return null
        val f = content.opening(id) ?: return null
        val root = Node(null, "", null, null, Chess.parseFEN(f.root.fen), null)
        fun add(parent: Node, t: TreeNode) {
            val m = Chess.findMove(parent.state, t.uci ?: return) ?: return
            val n = Node(t.san, t.nag ?: "", t.uci, m, Chess.make(parent.state, m), parent)
            parent.children += n
            t.children.forEach { add(n, it) }
        }
        f.root.children.forEach { add(root, it) }
        var start = root
        for (u in f.start) start = start.children.firstOrNull { it.uci == u } ?: start
        return Game(meta, if (f.player == "b") 'b' else 'w', root, start)
    }
}

/** A line to learn: path — the nodes; from — the first one new compared to the line before; moves — the indexes of
 *  the child's moves in path (at or after from); main — the main line. */
class Line(val path: List<Node>, val from: Int, val moves: List<Int>, val main: Boolean)

object Lines {
    /** Items in a random order, weighted: the first pick is items[i] with chance weight(i) / sum. */
    fun <T> weightedShuffle(items: List<T>, weight: (T) -> Double, rnd: Random): List<T> {
        val left = items.toMutableList(); val out = ArrayList<T>()
        while (left.isNotEmpty()) {
            val sum = left.sumOf(weight)
            var k = 0
            if (sum > 0) { var r = rnd.nextDouble() * sum; while (k < left.size - 1) { r -= weight(left[k]); if (r < 0) break; k++ } }
            out += left.removeAt(k)
        }
        return out
    }

    /** The lines to learn (the site's Pgn.lines): at the child's turn the first move only, at the opponent's every move;
     *  depth first. rnd — shuffle the opponent's replies at every fork, weighted by how much there is to learn down each. */
    fun lines(root: Node, player: Char, rnd: Random? = null): List<Line> {
        fun next(n: Node): List<Node> = if (n.state.turn == player) n.children.take(1) else n.children
        val w = HashMap<Node, Int>()
        fun weight(n: Node): Int = w.getOrPut(n) { next(n).sumOf { c -> (if (n.state.turn == player) 1 else 0) + weight(c) } }
        val raw = ArrayList<List<Node>>()
        fun walk(n: Node, path: List<Node>) {
            val kids = next(n)
            if (kids.isEmpty()) { raw += path; return }
            val order = if (rnd != null && kids.size > 1)
                weightedShuffle(kids, { c -> ((if (n.state.turn == player) 1 else 0) + weight(c)).toDouble() }, rnd) else kids
            for (c in order) walk(c, path + c)
        }
        walk(root, emptyList())
        val out = ArrayList<Line>(); var prev: List<Node> = emptyList()
        for (full in raw) {
            var end = full.size
            while (end > 0 && full[end - 1].parent!!.state.turn != player) end--   // a line ends with the child's last move
            val path = full.subList(0, end)
            var from = 0
            while (from < path.size && from < prev.size && path[from] === prev[from]) from++
            val moves = (from until path.size).filter { path[it].parent!!.state.turn == player }
            if (moves.isEmpty()) continue
            out += Line(path, from, moves, full.all { it === it.parent!!.children[0] })
            prev = path
        }
        return out
    }

    /** The other good moves where the child is to move (all but the main one). */
    fun alternatives(n: Node): List<Node> = n.parent!!.children.filter { it !== n }

    /** How many moves of ours the lines have (the site's movesToLearn). */
    fun movesToLearn(g: Game): Int = lines(g.start, g.player).sumOf { it.moves.size }

    /** The most points a whole run can give (the site's OpeningController.max). */
    fun maxPoints(g: Game): Int = Config.OP_MAIN_LINE + (lines(g.start, g.player).size - 1) * Config.OP_SIDE_LINE + Config.OP_LIVES * Config.OP_PER_LIFE
}
