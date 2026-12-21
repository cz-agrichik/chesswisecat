package com.wisecatchess.core

/**
 * The study as moves, in paragraphs — the site's openings viewer (app/openings.js → movesHtml). Our other good moves
 * are not shown; the opponent's other replies are. A reply line with no branches of its own goes in brackets; one
 * with branches gets its own paragraph (one step deeper, starting from its first move), and the line it left goes
 * on in a new paragraph — so there are never brackets inside brackets.
 */
object MovesView {
    /** A move: num — "5." / "5…" / ""; cls — "pre" (before the start), "opp", "alt", or our move's level "lv0" | "lv1" |
     *  "lv3" | "lv5" | "lv6" | "lv7" (grey / red / yellow / light / green / dark). */
    data class Mv(val num: String, val node: Node, val cls: String)
    sealed class Tok {
        data class M(val mv: Mv) : Tok()
        /** A side line in brackets. */
        data class V(val mvs: List<Mv>) : Tok()
    }
    class Para(val depth: Int) { val t = ArrayList<Tok>() }

    private val LV = mapOf("grey" to "lv0", "red" to "lv1", "yellow" to "lv3", "light" to "lv5", "green" to "lv6", "dark" to "lv7")

    /** colour — Drill.colour for our move in the position (key). */
    fun paragraphs(g: Game, colour: (String) -> String): List<Para> {
        val before = HashSet<Node>(); run { var n: Node? = g.start; while (n?.parent != null) { before += n; n = n.parent } }
        fun cls(n: Node) = when {
            n in before -> "pre"
            n.parent!!.state.turn != g.player -> "opp"
            n !== n.parent.children[0] -> "alt"
            else -> LV[colour(n.parent.state.key)] ?: "lv0"
        }
        fun num(n: Node, force: Boolean): String {
            val s = n.parent!!.state
            return if (s.turn == 'w') "${s.full}." else if (force) "${s.full}…" else ""
        }
        fun mv(n: Node, force: Boolean) = Mv(num(n, force), n, cls(n))
        fun kids(n: Node): List<Node> = if (n.state.turn == g.player) n.children.take(1) else n.children
        fun complex(a: Node): Boolean { var x = a; while (kids(x).isNotEmpty()) { if (kids(x).size > 1) return true; x = kids(x)[0] }; return false }
        val paras = ArrayList<Para>()
        fun para(depth: Int) = Para(depth).also { paras += it }
        fun walk(n0: Node, depth: Int, p0: Para, force0: Boolean) {
            var n = n0; var p = p0; var force = force0
            while (kids(n).isNotEmpty()) {
                val k = kids(n); val main = k[0]; val rest = k.drop(1)
                p.t += Tok.M(mv(main, force)); force = false
                for (a in rest.filter { !complex(it) } + rest.filter { complex(it) }) {   // the bracketed ones first
                    if (!complex(a)) {
                        val t = arrayListOf(mv(a, true)); var x = a
                        while (kids(x).isNotEmpty()) { t += mv(kids(x)[0], false); x = kids(x)[0] }
                        p.t += Tok.V(t)
                    } else {
                        val q = para(depth + 1); q.t += Tok.M(mv(a, true)); walk(a, depth + 1, q, false)
                        p = para(depth)
                    }
                    force = true
                }
                n = main
            }
        }
        walk(g.root, 0, para(0), true)
        return paras.filter { it.t.isNotEmpty() }
    }

    /** Our move's level class ("lv0" … "lv7") for Drill.colour. */
    fun lvOf(colour: String): String = LV[colour] ?: "lv0"

    /** The whole line from the study's first move to `target` (the queue «🎲 Ходы в обучении»): the target in `cls`, the
     *  moves before it "pre"; a number before White's moves, "N…" before the first one if it is Black's. As the site's lineHtml. */
    fun line(target: Node, cls: String): List<Mv> {
        val ns = ArrayList<Node>()
        var n: Node? = target
        while (n?.parent != null) { ns.add(0, n); n = n.parent }
        return ns.mapIndexed { i, x ->
            val s = x.parent!!.state
            Mv(if (s.turn == 'w') "${s.full}." else if (i == 0) "${s.full}…" else "", x, if (x === target) cls else "pre")
        }
    }

    private val FIG = mapOf('K' to "♔", 'Q' to "♕", 'R' to "♖", 'B' to "♗", 'N' to "♘")
    /** The move as written: figurines (♘) or letters (N), with its mark (!, !?). */
    fun san(n: Node, figurine: Boolean): String {
        var s = n.san ?: ""
        if (figurine) {
            if (s.isNotEmpty() && s[0] in FIG) s = FIG.getValue(s[0]) + s.substring(1)
            s = Regex("=([QRBN])").replace(s) { "=" + FIG.getValue(it.groupValues[1][0]) }
        }
        return s + n.nag
    }
}
