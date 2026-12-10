package com.wisecatchess.core

import kotlinx.serialization.Serializable
import kotlin.random.Random

/**
 * The site's words (the files in src/i18n), exported by tools/export-texts.js into i18n/texts.json — the same lines of
 * the Cat in every language. A value's template: {0} {1}… the arguments, {L3} a random line of list 3 (with the
 * boys' / girls' extras for a boy / a girl), {P1:one|few|many} the plural of argument 1, {G:m|f|n} by gender.
 */
class Texts private constructor(private val file: TextsFile) {
    @Serializable data class Entry(val t: String? = null, val map: Map<String, String>? = null, val v: Map<String, Entry>? = null)
    @Serializable data class ListDef(val pick: List<String>, val m: List<String> = emptyList(), val f: List<String> = emptyList())
    @Serializable data class Lang(val words: Map<String, Entry>, val lists: Map<String, ListDef> = emptyMap())
    @Serializable data class TextsFile(val langs: Map<String, Lang>)

    val languages: Set<String> get() = file.langs.keys
    fun has(lang: String, key: String): Boolean = file.langs[lang]?.words?.containsKey(key) == true

    /** The text of `key` in `lang` (else English; else the key itself) for a child of `gender` ("m" | "f" | "n"). */
    fun t(lang: String, key: String, gender: String = "n", vararg args: Any, rnd: Random = Random.Default): String =
        tv(lang, key, null, gender, *args, rnd = rnd)

    /** The same, for a text with variants: `variant` names one (e.g. opStart "w" | "b"; opMastery "" | "s" | "g" | "sg");
     *  none — by the first argument; unknown — the last one. */
    fun tv(lang: String, key: String, variant: String?, gender: String = "n", vararg args: Any, rnd: Random = Random.Default): String {
        val (l, e) = find(lang, key) ?: return key
        val entry = e.v?.let { v -> v[variant ?: args.getOrNull(0)?.toString()] ?: v.values.last() } ?: e
        return expand(entry.t ?: return key, l, lang, gender, args, rnd)
    }

    /** An object value (e.g. "genders": m → Boy …). */
    fun map(lang: String, key: String): Map<String, String> = find(lang, key)?.second?.map ?: emptyMap()

    private fun find(lang: String, key: String): Pair<Lang, Entry>? {
        for (code in listOf(lang, "en")) {
            val l = file.langs[code] ?: continue
            val e = l.words[key] ?: continue
            return l to e
        }
        return null
    }

    private fun expand(s: String, l: Lang, lang: String, gender: String, args: Array<out Any>, rnd: Random): String {
        var out = LIST.replace(s) { m ->
            val d = l.lists[m.groupValues[1]] ?: return@replace ""
            val pool = d.pick + (if (gender == "m") d.m else if (gender == "f") d.f else emptyList())
            if (pool.isEmpty()) "" else expand(pool[rnd.nextInt(pool.size)], l, lang, gender, args, rnd)
        }
        out = genders(out, gender)
        out = PLURAL.replace(out) { m ->
            val n = args.getOrNull(m.groupValues[1].toInt())?.toString()?.toIntOrNull() ?: 0
            plural(n, m.groupValues[2].split('|'))
        }
        return ARG.replace(out) { m -> args.getOrNull(m.groupValues[1].toInt())?.toString() ?: m.value }
    }

    /** {G:boy|girl|neutral} → by gender; the parts may hold {0}-like placeholders (braces are balanced). */
    private fun genders(s: String, gender: String): String {
        val sb = StringBuilder(); var i = 0
        while (true) {
            val at = s.indexOf("{G:", i)
            if (at < 0) { sb.append(s, i, s.length); return sb.toString() }
            sb.append(s, i, at)
            var depth = 1; var j = at + 3; val parts = ArrayList<String>(); var start = j
            while (j < s.length && depth > 0) {
                when (s[j]) {
                    '{' -> depth++
                    '}' -> { depth--; if (depth == 0) parts += s.substring(start, j) }
                    '|' -> if (depth == 1) { parts += s.substring(start, j); start = j + 1 }
                }
                j++
            }
            sb.append(when (gender) { "m" -> parts.getOrElse(0) { "" }; "f" -> parts.getOrElse(1) { "" }; else -> parts.getOrElse(2) { parts.getOrElse(0) { "" } } })
            i = j
        }
    }

    companion object {
        private val LIST = Regex("""\{L(\d+)\}""")
        private val PLURAL = Regex("""\{P(\d+):([^}]*)\}""")
        private val ARG = Regex("""\{(\d+)\}""")

        /** The site's rule: ru — one / few / many; en, el, uz, kk — one / other. */
        fun plural(n: Int, forms: List<String>): String {
            if (forms.size == 3) {
                val a = kotlin.math.abs(n) % 100; val b = a % 10
                return if (a in 11..19) forms[2] else if (b == 1) forms[0] else if (b in 2..4) forms[1] else forms[2]
            }
            return if (kotlin.math.abs(n) == 1) forms[0] else forms.getOrElse(1) { forms[0] }
        }

        fun parse(json: String): Texts = Texts(ContentJson.decodeFromString(TextsFile.serializer(), json))

        /** The words shipped with the app (core's resources: i18n/texts.json). */
        val shipped: Texts by lazy {
            parse(Texts::class.java.getResourceAsStream("/i18n/texts.json")!!.readBytes().decodeToString())
        }

        /** The grown-up build's own lines (i18n/texts-adult.json, from android/i18n-adult): only the words it changes. */
        val adultShipped: Texts by lazy {
            Texts::class.java.getResourceAsStream("/i18n/texts-adult.json")?.readBytes()?.decodeToString()?.let { parse(it) }
                ?: Texts(TextsFile(emptyMap()))
        }
    }
}
