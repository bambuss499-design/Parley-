package app.parley.calls

import java.net.Inet6Address
import java.net.InetAddress
import java.net.URI

private val roomPattern = Regex("[a-f0-9]{64}")
private val idPattern = Regex("[a-f0-9]{32}")

internal fun relaySocketUrl(base: String, room: String): String? {
    if (!roomPattern.matches(room)) return null
    val uri = runCatching { URI(base.trim()) }.getOrNull() ?: return null
    if (uri.scheme != "https" || uri.host.isNullOrBlank() || uri.userInfo != null || uri.query != null || uri.fragment != null || uri.port !in -1..65535 || uri.port == 0) return null
    val path = uri.rawPath.orEmpty().trimEnd('/')
    return "wss://${uri.rawAuthority}$path/v1/rooms/$room"
}

internal fun directSocketUrl(base: String, room: String): String? {
    if (!roomPattern.matches(room)) return null
    val uri = runCatching { URI(base.trim()) }.getOrNull() ?: return null
    if (uri.scheme != "ws" || uri.host.isNullOrBlank() || uri.userInfo != null || uri.query != null || uri.fragment != null || uri.port !in 1..65535 || uri.rawPath.orEmpty() !in listOf("", "/")) return null
    val host = uri.host.removePrefix("[").removeSuffix("]")
    val ipv4 = host.split('.')
    val private = if (ipv4.size == 4 && ipv4.all { it.isNotEmpty() && it.all(Char::isDigit) && (it == "0" || !it.startsWith('0')) && (it.toIntOrNull() ?: -1) in 0..255 }) {
        val a = ipv4[0].toInt(); val b = ipv4[1].toInt()
        a == 10 || (a == 172 && b in 16..31) || (a == 192 && b == 168) || (a == 169 && b == 254)
    } else if (host.contains(':') && host.all { it in "0123456789abcdefABCDEF:" }) {
        val address = runCatching { InetAddress.getByName(host) }.getOrNull()
        address is Inet6Address && (address.address[0].toInt() and 0xfe == 0xfc || address.isLinkLocalAddress)
    } else false
    if (!private) return null
    return "ws://${uri.rawAuthority}/v1/rooms/$room"
}

internal fun validDeviceId(id: String): Boolean = idPattern.matches(id)
