package app.parley.calls

import java.net.URI
import java.net.URLDecoder

internal data class PairInvite(val code: String, val room: String, val lan: String)

/** A scanned invitation only fills the form; the person must explicitly pair. */
internal fun parsePairInvite(value: String): PairInvite? {
    if (value.length > 1024) return null
    val uri = runCatching { URI(value) }.getOrNull() ?: return null
    if (uri.scheme != "parleycalls" || uri.host != "pair" || uri.userInfo != null || uri.port != -1 || uri.fragment != null || uri.rawPath.orEmpty().isNotEmpty()) return null
    val items = uri.rawQuery?.split('&') ?: return null
    if (items.size != 3) return null
    val values = mutableMapOf<String, String>()
    for (item in items) {
        val parts = item.split('=', limit = 2)
        if (parts.size != 2) return null
        val name = runCatching { URLDecoder.decode(parts[0], "UTF-8") }.getOrNull() ?: return null
        val content = runCatching { URLDecoder.decode(parts[1], "UTF-8") }.getOrNull() ?: return null
        if (name !in setOf("code", "room", "lan") || values.put(name, content) != null) return null
    }
    val code = values["code"] ?: return null
    val room = values["room"] ?: return null
    val lan = values["lan"] ?: return null
    if (code.length != 8 || code.any { it !in "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" } || directSocketUrl(lan, room) == null) return null
    return PairInvite(code, room, lan)
}
