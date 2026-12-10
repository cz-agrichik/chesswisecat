package com.wisecatchess.core

import kotlinx.serialization.Serializable

/** The players of this device (the site's localStorage 'chesswisecat.v1': players + who is chosen). */
@Serializable
data class Family(val players: MutableList<Player> = mutableListOf(), var currentId: String? = null) {
    val current: Player? get() = players.firstOrNull { it.id == currentId } ?: players.firstOrNull()
}

/** The family as the account keeps it (Firestore users/<id>/data/family, the gzip-ed JSON { players: [...] } —
 *  docs/DATA.md). Fields this app doesn't know yet (openings…) are left out: for now the app only READS the account. */
fun familyFromAccount(json: String): Family = ContentJson.decodeFromString(Family.serializer(), json)

/** Kept in a file on the device (Storage: "family.json"). */
class FamilyStore(private val storage: Storage) {
    fun load(): Family = storage.read(FILE)?.let {
        try { ContentJson.decodeFromString(Family.serializer(), it.decodeToString()) } catch (e: Exception) { null }
    } ?: Family()

    fun save(f: Family) = storage.write(FILE, ContentJson.encodeToString(Family.serializer(), f).encodeToByteArray())

    companion object {
        const val FILE = "family.json"
        fun newId(): String = "p" + System.currentTimeMillis().toString(36) + (0 until 5).map { "abcdefghijklmnopqrstuvwxyz0123456789".random() }.joinToString("")
    }
}
