package com.wisecatchess.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject

/** The players of this device (the site's localStorage 'chesswisecat.v1': players + who is chosen). */
@Serializable
data class Family(val players: MutableList<Player> = mutableListOf(), var currentId: String? = null) {
    val current: Player? get() = players.firstOrNull { it.id == currentId } ?: players.firstOrNull()
}

/** The family as the account keeps it (Firestore users/<id>/data/family, the gzip-ed JSON { players: [...] } —
 *  docs/DATA.md). Fields this app doesn't know are skipped here — and kept by familyToAccount (from the raw JSON).
 *  The games are cleaned as the site cleans them on load (Games.clean). */
fun familyFromAccount(json: String): Family = ContentJson.decodeFromString(Family.serializer(), json).also { f -> f.players.forEach(Games::cleanAll) }

/** Writing for the account: EVERY field, the defaults too. The site's sanitize (game/progress.js) takes a missing field
 *  as "none": a player without v = 2 would lose all the progress, without lang — become English, without rating — drop
 *  to the floor. So never the short form the phone keeps in its own file. */
val AccountJson = Json { ignoreUnknownKeys = true; encodeDefaults = true; explicitNulls = true }

/**
 * The family for the account (users/<id>/data/family): { "players": [...] } as the site writes it (Progress.family()).
 * raw — the account's family as last read or written (its JSON text), or null: a player's fields this app doesn't know
 * are kept from there as they are, and so are the family's other top-level fields — a newer site may add fields, an
 * older app must not wipe them (docs/ANDROID.md → "неизвестные поля игрока не терять"). Players deleted on the phone
 * are not written; who is chosen now (currentId) belongs to the phone and is not written either.
 */
fun familyToAccount(f: Family, raw: String?): String {
    val rawFamily = raw?.let { runCatching { AccountJson.parseToJsonElement(it) as? JsonObject }.getOrNull() }
    val rawPlayers = HashMap<String, JsonObject>()
    (rawFamily?.get("players") as? JsonArray)?.forEach { el ->
        val o = el as? JsonObject ?: return@forEach
        val id = (o["id"] as? JsonPrimitive)?.contentOrNull ?: return@forEach
        rawPlayers[id] = o
    }
    val players = JsonArray(f.players.map { p ->
        val mine = AccountJson.encodeToJsonElement(Player.serializer(), p).jsonObject
        val old = rawPlayers[p.id]
        if (old == null) mine else JsonObject(old + mine)   // the app's fields win; the ones it doesn't know stay
    })
    val out = LinkedHashMap<String, JsonElement>(rawFamily ?: emptyMap())
    out["players"] = players
    return AccountJson.encodeToString(JsonObject.serializer(), JsonObject(out))
}

/** Kept in a file on the device (Storage: "family.json"). */
class FamilyStore(private val storage: Storage) {
    fun load(): Family = storage.read(FILE)?.let {
        try { ContentJson.decodeFromString(Family.serializer(), it.decodeToString()).also { f -> f.players.forEach(Games::cleanAll) } } catch (e: Exception) { null }
    } ?: Family()

    fun save(f: Family) = storage.write(FILE, ContentJson.encodeToString(Family.serializer(), f).encodeToByteArray())

    companion object {
        const val FILE = "family.json"
        fun newId(): String = "p" + System.currentTimeMillis().toString(36) + (0 until 5).map { "abcdefghijklmnopqrstuvwxyz0123456789".random() }.joinToString("")
    }
}
