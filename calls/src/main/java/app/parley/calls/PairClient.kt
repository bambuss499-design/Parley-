package app.parley.calls

import android.content.Context
import android.os.Handler
import android.os.Looper
import java.security.SecureRandom

/** Pairing protocol for a single invitation. The screen must ask the person to
 * compare fingerprints before calling approve(). */
class PairClient(context: Context, private val events: Events) : RelayTransport.Events {
    interface Events {
        fun status(message: String)
        fun compareFingerprint(value: String)
        fun failed(message: String)
        fun received(json: String)
        fun paired()
    }
    private enum class Stage { IDLE, WAIT_PAIR, WAIT_RECONNECT, WAIT_APPROVAL, PAIRED }
    private val main = Handler(Looper.getMainLooper())
    private val store = SecureStore(context.applicationContext)
    private val transport = RelayTransport(this)
    private var stage = Stage.IDLE
    private var handle = 0L
    private var code = ""
    private var room = ByteArray(0)
    private var deviceId = ""
    private var fingerprint = ""
    private var localApproved = false
    private var peerApproved = false
    private var resuming = false
    private var handshakeEpoch = 0L

    private fun armHandshakeTimeout() {
        val epoch = ++handshakeEpoch
        main.postDelayed({
            synchronized(this) {
                if (epoch == handshakeEpoch && (stage == Stage.WAIT_PAIR || stage == Stage.WAIT_RECONNECT)) {
                    transport.failCurrent()
                }
            }
        }, 15_000)
    }

    private fun status(message: String) { main.post { events.status(message) } }
    @Synchronized fun begin(code: String, roomHex: String, deviceId: String, directUrl: String?, relayUrl: String?) {
        require(code.length == 8 && code.all { it in "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" }) { "Enter the eight-character pairing code." }
        require(roomHex.matches(Regex("[a-f0-9]{64}"))) { "Enter the 64-character room ID." }
        require(validDeviceId(deviceId)) { "Invalid device ID." }
        cancel()
        this.code = code
        this.deviceId = deviceId
        resuming = false
        room = ByteArray(32) { i -> roomHex.substring(i * 2, i * 2 + 2).toInt(16).toByte() }
        try { transport.connect(directUrl, relayUrl, roomHex, deviceId) }
        catch (error: Exception) { this.code = ""; room.fill(0); room = ByteArray(0); throw error }
        status("Connecting to your computer…")
    }
    @Synchronized fun resume(deviceId: String, directUrl: String?, relayUrl: String?) {
        require(validDeviceId(deviceId)) { "Invalid device ID." }
        cancel()
        val record = store.get("pairing") ?: throw IllegalStateException("No saved pairing was found.")
        try {
            require(record.size == 64) { "Saved pairing is invalid. Unpair and pair again." }
            room = record.copyOfRange(0, 32)
        } finally { record.fill(0) }
        val roomHex = room.joinToString("") { "%02x".format(it.toInt() and 0xff) }
        this.deviceId = deviceId
        resuming = true
        try { transport.connect(directUrl, relayUrl, roomHex, deviceId) }
        catch (error: Exception) { resuming = false; room.fill(0); room = ByteArray(0); throw error }
        status("Reconnecting to your computer…")
    }
    @Synchronized override fun connected(direct: Boolean) {
        if (stage == Stage.PAIRED) return
        releaseHandle()
        localApproved = false; peerApproved = false; fingerprint = ""
        try {
            if (resuming) {
                val record = store.get("pairing") ?: run { fail("No saved pairing was found."); return }
                try {
                    if (record.size != 64 || !record.copyOfRange(0, 32).contentEquals(room)) { fail("Saved pairing is invalid. Unpair and pair again."); return }
                    val secret = record.copyOfRange(32, 64)
                    try { handle = CryptoNative.restore(room, secret, false) } finally { secret.fill(0) }
                } finally { record.fill(0) }
                if (handle == 0L) { fail("Could not load the saved pairing."); return }
                val challenge = CryptoNative.beginReconnect(handle) ?: run { fail("Could not authenticate the connection."); return }
                stage = Stage.WAIT_RECONNECT
                armHandshakeTimeout()
                if (!transport.sendFrame(byteArrayOf(4) + challenge)) { fail("Connection closed during reconnect."); return }
                status(if (direct) "Connected over LAN. Authenticating…" else "Connected through relay. Authenticating…")
            } else {
                handle = CryptoNative.start(code, room, false)
                if (handle == 0L) { fail("Could not start secure pairing."); return }
                val message = CryptoNative.outbound(handle) ?: run { fail("Could not start secure pairing."); return }
                stage = Stage.WAIT_PAIR
                armHandshakeTimeout()
                if (!transport.sendFrame(byteArrayOf(1) + message)) { fail("Connection closed during pairing."); return }
                status(if (direct) "Connected over LAN. Checking pairing code…" else "Connected through relay. Checking pairing code…")
            }
        } catch (_: Exception) { fail("Could not load or start secure pairing.") }
        catch (_: LinkageError) { fail("The secure pairing library is unavailable on this device.") }
    }
    @Synchronized override fun frame(bytes: ByteArray) {
        try {
            when (stage) {
                Stage.WAIT_PAIR -> {
                    if (bytes.size != 66 || bytes[0] != 2.toByte()) { fail("Unexpected pairing response."); return }
                    if (!CryptoNative.finish(handle, bytes.copyOfRange(1, 34))) { fail("Invalid pairing response."); return }
                    val proof = CryptoNative.confirmation(handle) ?: run { fail("Pairing expired."); return }
                    if (!CryptoNative.verify(handle, bytes.copyOfRange(34, 66))) { fail("Pairing code did not match."); return }
                    fingerprint = CryptoNative.fingerprint(handle) ?: run { fail("Could not verify pairing."); return }
                    val challenge = CryptoNative.beginReconnect(handle) ?: run { fail("Could not authenticate connection."); return }
                    stage = Stage.WAIT_RECONNECT
                    armHandshakeTimeout()
                    if (!transport.sendFrame(byteArrayOf(3) + proof) || !transport.sendFrame(byteArrayOf(4) + challenge)) fail("Connection closed during pairing.")
                }
                Stage.WAIT_RECONNECT -> {
                    if (bytes.size != 65 || bytes[0] != 5.toByte()) { fail("Unexpected connection response."); return }
                    val proof = CryptoNative.finishInitiator(handle, bytes.copyOfRange(1, 65)) ?: run { fail("Connection authentication failed."); return }
                    if (!transport.sendFrame(byteArrayOf(6) + proof)) { fail("Connection closed during pairing."); return }
                    handshakeEpoch++
                    if (resuming) {
                        stage = Stage.PAIRED
                        resuming = false
                        main.post { events.paired() }
                    } else {
                        stage = Stage.WAIT_APPROVAL
                        val value = fingerprint
                        main.post { events.compareFingerprint(value) }
                        status("Compare the confirmation string on both devices before approving.")
                    }
                }
                Stage.WAIT_APPROVAL -> {
                    val plain = CryptoNative.decrypt(handle, bytes) ?: run { fail("Could not authenticate the other device."); return }
                    if (plain.size != 1 || plain[0] != 1.toByte()) { fail("The other device declined pairing."); return }
                    peerApproved = true
                    finishIfApproved()
                }
                Stage.PAIRED -> {
                    val plain = CryptoNative.decrypt(handle, bytes) ?: run { fail("Could not authenticate the message."); return }
                    val text = try { String(plain, Charsets.UTF_8) } finally { plain.fill(0) }
                    main.post { events.received(text) }
                }
                else -> fail("Unexpected data during pairing.")
            }
        } catch (_: Exception) { fail("Secure pairing failed. Generate a new code and retry.") }
        catch (_: LinkageError) { fail("The secure pairing library is unavailable on this device.") }
    }
    @Synchronized fun approve() {
        if (stage != Stage.WAIT_APPROVAL || localApproved) return
        val encrypted = CryptoNative.encrypt(handle, byteArrayOf(1)) ?: run { fail("Could not approve pairing."); return }
        if (!transport.sendFrame(encrypted)) { fail("Connection closed during approval."); return }
        localApproved = true
        finishIfApproved()
    }
    private fun finishIfApproved() {
        if (!localApproved || !peerApproved || stage != Stage.WAIT_APPROVAL) return
        val identity = org.json.JSONObject().put("type", "identity").put("deviceId", deviceId).toString().toByteArray(Charsets.UTF_8)
        val encryptedIdentity = try { CryptoNative.encrypt(handle, identity) } finally { identity.fill(0) }
        if (encryptedIdentity == null || !transport.sendFrame(encryptedIdentity)) { fail("Connection closed during pairing."); return }
        val secret = CryptoNative.exportSecret(handle) ?: run { fail("Could not save the paired key."); return }
        try {
            require(secret.size == 32 && room.size == 32)
            val record = room + secret
            try { store.put("pairing", record) } finally { record.fill(0) }
        } catch (_: Exception) { fail("Could not save pairing securely. Unpair on the computer and retry."); return }
        finally { secret.fill(0) }
        code = ""; stage = Stage.PAIRED
        main.post { events.paired() }
    }
    @Synchronized fun controlAutopilot(id: String, start: Boolean, prompt: String, turns: Int, minutes: Int, errors: Int): Boolean {
        if (id.isEmpty() || id.length > 128) return false
        if (start && (prompt.isBlank() || prompt.toByteArray(Charsets.UTF_8).size > 4000 || turns !in 1..40 || minutes !in 1..120 || errors !in 1..3)) return false
        return sendRequest(org.json.JSONObject().put("type", "autopilot_control").put("id", id).put("action", if (start) "start" else "stop").put("prompt", prompt).put("turns", turns).put("minutes", minutes).put("errors", errors))
    }
    @Synchronized fun sendMessage(id: String, text: String): Boolean {
        if (id.isEmpty() || id.length > 128 || text.isBlank() || text.toByteArray(Charsets.UTF_8).size > 8192) return false
        return sendRequest(org.json.JSONObject().put("type", "send_message").put("id", id).put("text", text))
    }
    @Synchronized fun requestChats(): Boolean = sendRequest(org.json.JSONObject().put("type", "list_chats"))
    @Synchronized fun requestChat(id: String): Boolean {
        if (id.isEmpty() || id.length > 128) return false
        return sendRequest(org.json.JSONObject().put("type", "get_chat").put("id", id))
    }
    private fun sendRequest(request: org.json.JSONObject): Boolean {
        if (stage != Stage.PAIRED) return false
        val plain = request.toString().toByteArray(Charsets.UTF_8)
        return try {
            val frame = CryptoNative.encrypt(handle, plain) ?: return false
            transport.sendFrame(frame)
        } finally { plain.fill(0) }
    }
    @Synchronized fun reject() {
        if (stage == Stage.WAIT_APPROVAL) CryptoNative.encrypt(handle, byteArrayOf(0))?.let { transport.sendFrame(it) }
        cancel(); status("Pairing cancelled.")
    }
    @Synchronized override fun disconnected(message: String) {
        val wasPaired = stage == Stage.PAIRED
        val relayRetry = message.contains("Trying the relay", ignoreCase = true)
        handshakeEpoch++
        releaseHandle(); stage = Stage.IDLE
        if (wasPaired) {
            code = ""
            if (relayRetry) resuming = true else transport.close()
        }
        status(message)
    }
    @Synchronized fun cancel() {
        handshakeEpoch++
        transport.close(); releaseHandle(); stage = Stage.IDLE; code = ""; deviceId = ""; room.fill(0); room = ByteArray(0)
        localApproved = false; peerApproved = false; fingerprint = ""; resuming = false
    }
    private fun fail(message: String) { cancel(); main.post { events.failed(message) } }
    private fun releaseHandle() { if (handle != 0L) { CryptoNative.destroy(handle); handle = 0 } }
}

internal fun randomDeviceId(): String {
    val bytes = ByteArray(16)
    SecureRandom().nextBytes(bytes)
    return bytes.joinToString("") { "%02x".format(it.toInt() and 0xff) }
}
