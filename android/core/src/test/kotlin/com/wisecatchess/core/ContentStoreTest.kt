package com.wisecatchess.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ContentStoreTest {
    /** The site: name → bytes; `offline` — every request fails; `asked` — what was downloaded. */
    private class Site : Http {
        val files = HashMap<String, ByteArray>()
        val asked = ArrayList<String>()
        var offline = false
        override fun get(url: String): ByteArray {
            if (offline) throw java.io.IOException("no network")
            val name = url.removePrefix("https://wisecatchess.com/data/").substringBefore('?')
            asked += name
            return files[name] ?: throw java.io.IOException("404 $name")
        }
        fun put(name: String, text: String): String { val b = text.toByteArray(); files[name] = b; return ContentStore.hashOf(b) }
    }

    private class Disk : Storage {
        val files = HashMap<String, ByteArray>()
        override fun read(name: String) = files[name]
        override fun write(name: String, bytes: ByteArray) { files[name] = bytes }
        override fun delete(name: String) { files.remove(name) }
    }

    private fun book(id: String, n: Int) =
        """{"schema":1,"id":"$id","puzzles":[${(1..n).joinToString(",") { """{"id":"$id$it","fen":"8/8/8/8/8/8/8/K6k w - - 0 1","moves":["a1a2","h1h2"],"rating":500,"newField":1}""" }}]}"""

    private fun index(schema: Int, vararg books: Pair<String, String>) =
        """{"schema":$schema,"version":"v","unknown":{"x":1},"books":[${books.joinToString(",") { (id, h) ->
            """{"id":"$id","color":"#fff","title":{"en":"Book $id","ru":"Книга $id"},"file":"books/$id.json","hash":"$h","bytes":100,"count":2}"""
        }}],"openings":[]}"""

    @Test fun firstStartDownloadsEverything_thenOnlyWhatChanged() {
        val site = Site(); val disk = Disk()
        val ha = site.put("books/a.json", book("a", 2)); val hb = site.put("books/b.json", book("b", 3))
        site.put("index.json", index(1, "a" to ha, "b" to hb))
        val store = ContentStore(site, disk)
        val progress = ArrayList<Float>()
        val r1 = store.sync { progress += it }
        assertTrue(r1 is SyncResult.Updated && r1.downloaded == 2)
        assertEquals(1f, progress.last())
        val c = (r1 as SyncResult.Updated).content
        assertEquals(listOf("a", "b"), c.index.books.map { it.id })
        assertEquals("Книга a", c.index.books[0].title("ru"))
        assertEquals("Book a", c.index.books[0].title("el"))   // no Greek → English
        assertEquals(3, c.puzzles("b").size)

        site.asked.clear()
        val r2 = store.sync()
        assertTrue(r2 is SyncResult.Updated && r2.downloaded == 0)
        assertEquals(listOf("index.json"), site.asked)

        val hb2 = site.put("books/b.json", book("b", 4))
        site.put("index.json", index(1, "a" to ha, "b" to hb2))
        site.asked.clear()
        val r3 = store.sync() as SyncResult.Updated
        assertEquals(listOf("index.json", "books/b.json"), site.asked)
        assertEquals(4, r3.content.puzzles("b").size)
    }

    @Test fun offlineUsesWhatIsOnTheDevice_andTheFirstStartNeedsTheNetwork() {
        val site = Site(); val disk = Disk()
        site.put("index.json", index(1, "a" to site.put("books/a.json", book("a", 2))))
        site.offline = true
        assertTrue(ContentStore(site, disk).sync() is SyncResult.Failed)
        site.offline = false
        ContentStore(site, disk).sync()
        site.offline = true
        val r = ContentStore(site, disk).sync()
        assertTrue(r is SyncResult.Offline && r.content.puzzles("a").size == 2)
    }

    @Test fun aNewerFormatOrABadFileKeepsTheOldData() {
        val site = Site(); val disk = Disk()
        val ha = site.put("books/a.json", book("a", 2))
        site.put("index.json", index(1, "a" to ha))
        val store = ContentStore(site, disk)
        store.sync()
        site.put("index.json", index(2, "a" to ha))
        val r = store.sync()
        assertTrue(r is SyncResult.AppTooOld && r.content != null)
        // a file that doesn't match its hash is not taken
        site.files["books/a.json"] = book("a", 5).toByteArray()
        site.put("index.json", index(1, "a" to "0123456789abcdef"))
        val r2 = store.sync()
        assertTrue(r2 is SyncResult.Offline && r2.content.puzzles("a").size == 2)
    }

    @Test fun theRealHashIsTheSiteHash() {
        // tools/build-data.js: sha256 hex, first 16 — for "abc"
        assertEquals("ba7816bf8f01cfea", ContentStore.hashOf("abc".toByteArray()))
    }
}
