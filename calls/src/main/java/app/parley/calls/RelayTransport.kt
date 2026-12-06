package app.parley.calls

import android.os.Handler
import android.os.Looper
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import okio.ByteString.Companion.toByteString
import java.util.concurrent.TimeUnit

/** Unconnected transport primitive. This does not authenticate, encrypt,
 * buffer or interpret frames. Callers must finish PAKE/reconnect and encrypt
 * every application message before sending; no plaintext chat is permitted. */
class RelayTransport(private val events: Events) {
    interface Events {
        fun connected(direct: Boolean)
        fun frame(bytes: ByteArray)
        fun disconnected(message: String)
    }
    private val main = Handler(Looper.getMainLooper())
    private val readyMarker = "PARLEY-READY-1".toByteArray(Charsets.US_ASCII).toByteString()
    private val client = OkHttpClient.Builder().connectTimeout(8, TimeUnit.SECONDS).pingInterval(30, TimeUnit.SECONDS).build()
    private var generation = 0L
    private var socket: WebSocket? = null
    private var open = false

    @Synchronized fun connect(directBase: String?, relayBase: String?, room: String, deviceId: String) {
        require(validDeviceId(deviceId)) { "Invalid device ID" }
        val direct = directBase?.takeIf { it.isNotBlank() }?.let { requireNotNull(directSocketUrl(it, room)) { "Enter a private LAN WebSocket address." } }
        val relay = relayBase?.takeIf { it.isNotBlank() }?.let { requireNotNull(relaySocketUrl(it, room)) { "Enter a valid HTTPS relay URL." } }
        require(direct != null || relay != null) { "Add a LAN address or relay URL." }
        generation++
        val token = generation
        socket?.cancel(); socket = null; open = false
        attempt(token, direct ?: relay!!, deviceId, direct != null, if (direct != null) relay else null)
    }

    @Synchronized private fun attempt(token: Long, url: String, id: String, direct: Boolean, fallback: String?) {
        if (token != generation) return
        val request = Request.Builder().url(url).header("X-Parley-Device", id).build()
        socket = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                synchronized(this@RelayTransport) {
                    if (token != generation) { webSocket.cancel(); return }
                    socket = webSocket; open = direct
                }
                if (direct) events.connected(true)
                else {
                    // The relay does not queue frames. Wait until the other socket
                    // is present before sending the first PAKE/reconnect frame.
                    main.postDelayed({
                        synchronized(this@RelayTransport) {
                            if (token == generation && socket === webSocket && !open) webSocket.cancel()
                        }
                    }, 20_000)
                }
            }
            override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
                if (bytes.size == 0 || bytes.size > 256 * 1024) { webSocket.close(1003, "Invalid frame"); return }
                var becameReady = false
                synchronized(this@RelayTransport) {
                    if (token != generation || socket !== webSocket) return
                    if (!open && !direct && bytes == readyMarker) { open = true; becameReady = true }
                    else if (!open) { webSocket.close(1003, "Waiting for peer"); return }
                    else if (!direct && bytes == readyMarker) return
                }
                if (becameReady) events.connected(false) else events.frame(bytes.toByteArray())
            }
            override fun onMessage(webSocket: WebSocket, text: String) { webSocket.close(1003, "Binary frames only") }
            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) { webSocket.close(1000, "Closed") }
            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) { lost(webSocket) }
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) { lost(webSocket) }
            private fun lost(webSocket: WebSocket) {
                val retry: Boolean
                synchronized(this@RelayTransport) {
                    if (token != generation || socket !== webSocket) return
                    socket = null; open = false
                    retry = fallback != null
                }
                events.disconnected(if (retry) "LAN connection ended. Trying the relay." else "Connection ended. Reconnect to try again.")
                if (retry) attempt(token, fallback!!, id, false, null)
            }
        })
    }

    /** Abort a stalled handshake so the ordinary LAN-to-relay fallback can run. */
    @Synchronized fun failCurrent() { socket?.cancel() }

    /** Pairing messages or already-encrypted application frames only. */
    @Synchronized fun sendFrame(bytes: ByteArray): Boolean = open && bytes.size in 1..(256 * 1024) && socket?.send(bytes.toByteString()) == true
    @Synchronized fun close() { generation++; open = false; socket?.close(1000, "Closed"); socket = null }
}
