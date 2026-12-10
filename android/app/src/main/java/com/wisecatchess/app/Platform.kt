package com.wisecatchess.app

import com.wisecatchess.core.Http
import com.wisecatchess.core.Storage
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/** Downloading over HTTPS (no libraries): the body, or an exception. Call off the main thread. */
object UrlHttp : Http {
    override fun get(url: String): ByteArray {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 15_000
        c.readTimeout = 30_000
        c.useCaches = false
        try {
            if (c.responseCode !in 200..299) throw java.io.IOException("HTTP ${c.responseCode}: $url")
            return c.inputStream.use { it.readBytes() }
        } finally {
            c.disconnect()
        }
    }
}

/** data/ on the phone: files under the app's own folder (written through a temp file — never half a file). */
class FileStorage(private val dir: File) : Storage {
    override fun read(name: String): ByteArray? = File(dir, name).takeIf { it.isFile }?.readBytes()
    override fun write(name: String, bytes: ByteArray) {
        val f = File(dir, name)
        f.parentFile?.mkdirs()
        val tmp = File(f.path + ".tmp")
        tmp.writeBytes(bytes)
        if (!tmp.renameTo(f)) { f.delete(); tmp.renameTo(f) }
    }
    override fun delete(name: String) { File(dir, name).delete() }
}
