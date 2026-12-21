package com.wisecatchess.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/* The content of the site, data/ (docs/DATA.md): the same files the site reads. Unknown fields are ignored —
   the site may add fields at any time; a breaking change raises `schema`. */

/** The data/ format this code reads. A newer one on the site → keep what is on the phone ("update the app"). */
const val CONTENT_SCHEMA = 1

val ContentJson = Json { ignoreUnknownKeys = true }

/** data/index.json — the catalog, in the order of the shelf / the list of openings. */
@Serializable
data class ContentIndex(
    val schema: Int,
    val version: String,
    val langs: List<String> = emptyList(),
    val books: List<BookMeta> = emptyList(),
    val openings: List<OpeningMeta> = emptyList(),
    /** The grown-up openings' folders, in order (a study each — «Королевский рапид 2000», …); an opening's `group` is one. */
    val groups: List<OpeningGroup> = emptyList(),
) {
    /** Every file the index lists. */
    val files: List<FileRef> get() = books.map { FileRef(it.file, it.hash, it.bytes) } + openings.map { FileRef(it.file, it.hash, it.bytes) }
}

data class FileRef(val file: String, val hash: String, val bytes: Long)

@Serializable
data class BookMeta(
    val id: String,
    val color: String,
    val title: Map<String, String>,
    val spine: Map<String, String>? = null,
    val file: String,
    val hash: String,
    val bytes: Long,
    val count: Int,
) {
    fun title(lang: String): String = text(title, lang) ?: id
    /** The shorter text for the spine (none — the title). */
    fun spine(lang: String): String = spine?.get(lang) ?: title(lang)
}

@Serializable
data class OpeningMeta(
    val id: String,
    val kind: String,                 // "kids" | "adult" (the «Папакот» Easter egg)
    val icon: String = "♞",
    val art: String? = null,          // the site's drawn picture (src/ui/opening-art.js); the app shows `icon` for now
    val rating: Int? = null,          // the Lichess rapid the study is made from (1000, 2000) → who it is for: Levels.forStudy
    val round: String? = null,        // "down" | "up": that rapid's level or the next one (null — down)
    val group: String? = null,        // its folder (ContentIndex.groups; none — in no folder)
    val player: String,               // "w" | "b"
    val name: Map<String, String>,
    val main: Map<String, String>? = null,
    val file: String,
    val hash: String,
    val bytes: Long,
    val moves: Int,
) {
    fun name(lang: String): String = text(name, lang) ?: id
    fun main(lang: String): String? = main?.let { text(it, lang) }
}

/** A folder of openings (index.json → groups): its id and name in every language. */
@Serializable
data class OpeningGroup(val id: String, val name: Map<String, String> = emptyMap()) {
    fun name(lang: String): String = text(name, lang) ?: id
}

/** data/books/<id>.json */
@Serializable
data class BookFile(val schema: Int, val id: String, val puzzles: List<Puzzle>)

/** A Lichess puzzle: fen before the first move; moves[0] is the opponent's, then the child and the opponent in turn (UCI). */
@Serializable
data class Puzzle(
    val id: String,
    val fen: String,
    val moves: List<String>,
    val rating: Int,
    val themes: List<String> = emptyList(),
    val url: String = "",
)

/** data/openings/<id>.json */
@Serializable
data class OpeningFile(val schema: Int, val id: String, val player: String, val start: List<String> = emptyList(), val root: TreeNode)

/** A move (the root has none): fen — the position after it; children — in order (see docs/DATA.md). */
@Serializable
data class TreeNode(
    val uci: String? = null,
    val san: String? = null,
    val nag: String? = null,
    val fen: String,
    val children: List<TreeNode> = emptyList(),
)

/** A text of the catalog in the language, else English. */
internal fun text(m: Map<String, String>, lang: String): String? = m[lang]?.takeIf { it.isNotEmpty() } ?: m["en"]
