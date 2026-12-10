package com.wisecatchess.core

import java.security.MessageDigest

/** Downloading: the bytes at the URL, or an exception (no network, HTTP error). */
fun interface Http {
    fun get(url: String): ByteArray
}

/** Where the files are kept on the device (data/ mirrored by name: "index.json", "books/fork.json"…). */
interface Storage {
    fun read(name: String): ByteArray?
    fun write(name: String, bytes: ByteArray)
    fun delete(name: String)
}

/** What a sync ended with. */
sealed class SyncResult {
    /** Up to date with the site; `downloaded` — files that were new or changed. */
    data class Updated(val content: Content, val downloaded: Int) : SyncResult()
    /** No network (or the site failed): what is on the device. */
    data class Offline(val content: Content, val error: String) : SyncResult()
    /** The site has a newer data format than this app knows: what is on the device; the app should be updated. */
    data class AppTooOld(val content: Content?) : SyncResult()
    /** Nothing on the device and no network: can't start (the first start needs the internet). */
    data class Failed(val error: String) : SyncResult()
}

/**
 * The site's data/ on the device: index.json is always asked again, a file only when its hash changed. The index is
 * written last, so an interrupted sync leaves the old index (and the files it names) in place.
 * Files are checked: sha256 of the bytes, the first 16 hex = the hash in the index.
 */
class ContentStore(
    private val http: Http,
    private val storage: Storage,
    private val baseUrl: String = "https://wisecatchess.com/data/",
) {
    fun cached(): Content? = storage.read(INDEX)?.let { Content(parseIndex(it) ?: return null, storage) }

    /** onProgress(0…1) by bytes of the files to download. */
    fun sync(onProgress: (Float) -> Unit = {}): SyncResult {
        val old = cached()
        val raw = try {
            http.get(baseUrl + INDEX + "?t=" + System.currentTimeMillis())   // never a cached index
        } catch (e: Exception) {
            return if (old != null) SyncResult.Offline(old, e.message ?: e.toString()) else SyncResult.Failed(e.message ?: e.toString())
        }
        val index = parseIndex(raw) ?: return if (old != null) SyncResult.Offline(old, "bad index.json") else SyncResult.Failed("bad index.json")
        if (index.schema > CONTENT_SCHEMA) return SyncResult.AppTooOld(old)
        val have = old?.index?.files?.associateBy { it.file }.orEmpty()
        val need = index.files.filter { f -> have[f.file]?.hash != f.hash || storage.read(f.file) == null }
        val total = need.sumOf { it.bytes }.coerceAtLeast(1)
        var done = 0L
        onProgress(0f)
        for (f in need) {
            val bytes = try {
                http.get(baseUrl + f.file + "?h=" + f.hash)
            } catch (e: Exception) {
                return if (old != null) SyncResult.Offline(old, e.message ?: e.toString()) else SyncResult.Failed(e.message ?: e.toString())
            }
            if (hashOf(bytes) != f.hash) {
                val msg = "${f.file}: hash ${hashOf(bytes)} ≠ ${f.hash}"
                return if (old != null) SyncResult.Offline(old, msg) else SyncResult.Failed(msg)
            }
            storage.write(f.file, bytes)
            done += f.bytes
            onProgress(done.toFloat() / total)
        }
        storage.write(INDEX, raw)
        // files no longer in the catalog
        val now = index.files.map { it.file }.toSet()
        have.keys.filter { it !in now }.forEach { storage.delete(it) }
        onProgress(1f)
        return SyncResult.Updated(Content(index, storage), need.size)
    }

    private fun parseIndex(bytes: ByteArray): ContentIndex? =
        try { ContentJson.decodeFromString(ContentIndex.serializer(), bytes.decodeToString()) } catch (e: Exception) { null }

    companion object {
        const val INDEX = "index.json"
        /** sha256, the first 16 hex digits (tools/build-data.js). */
        fun hashOf(bytes: ByteArray): String =
            MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }.take(16)
    }
}

/** The content on the device: the catalog, and the files read when first asked. */
class Content(val index: ContentIndex, private val storage: Storage) {
    private val books = HashMap<String, BookFile>()
    private val openings = HashMap<String, OpeningFile>()

    /** Safe from any thread (the shelf counts the books' ticks in the background). */
    fun puzzles(bookId: String): List<Puzzle> {
        val meta = index.books.firstOrNull { it.id == bookId } ?: return emptyList()
        synchronized(books) { books[bookId]?.let { return it.puzzles } }
        val bytes = storage.read(meta.file) ?: return emptyList()
        val f = ContentJson.decodeFromString(BookFile.serializer(), bytes.decodeToString())
        synchronized(books) { return books.getOrPut(bookId) { f }.puzzles }
    }

    fun opening(id: String): OpeningFile? {
        val meta = index.openings.firstOrNull { it.id == id } ?: return null
        synchronized(openings) { openings[id]?.let { return it } }
        val bytes = storage.read(meta.file) ?: return null
        val f = ContentJson.decodeFromString(OpeningFile.serializer(), bytes.decodeToString())
        synchronized(openings) { return openings.getOrPut(id) { f } }
    }
}
