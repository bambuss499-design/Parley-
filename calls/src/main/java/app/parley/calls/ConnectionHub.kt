package app.parley.calls

import android.content.Context
import org.json.JSONObject

/** A single authenticated connection shared by the visible UI and its opt-in
 * foreground service. All PairClient events are delivered on the main thread. */
internal object ConnectionHub : PairClient.Events {
    private var instance: PairClient? = null
    private var observer: PairClient.Events? = null
    var connected: Boolean = false
        private set
    var serviceActive: Boolean = false
    var activityVisible: Boolean = false
    var pendingInvitation: String? = null
        private set
    var acceptedInvitation = false
        private set
    var invitationAt: Long = 0
        private set
    var lastStatus: String = "Disconnected"
        private set

    fun client(context: Context): PairClient = instance ?: PairClient(context.applicationContext, this).also { instance = it }
    fun attach(events: PairClient.Events) { observer = events; if (connected) events.paired() else events.status(lastStatus); pending()?.let { events.received(JSONObject().put("type", "voice_invitation").put("conversationId", it).toString()) } }
    fun detach(events: PairClient.Events) { if (observer === events) observer = null }
    fun pending(): String? {
        if (!invitationIsLive(invitationAt, android.os.SystemClock.elapsedRealtime())) { pendingInvitation = null; acceptedInvitation = false }
        return pendingInvitation
    }
    fun clearInvitation() { pendingInvitation = null; invitationAt = 0; acceptedInvitation = false; CallListenerService.dismissInvitation() }
    fun acceptInvitation() { if (pending() != null) acceptedInvitation = true }
    fun redeliverPending() { pending()?.let { observer?.received(JSONObject().put("type", "voice_invitation").put("conversationId", it).toString()) } }
    override fun status(message: String) {
        lastStatus = message
        if (message.contains("ended", true)) {
            connected = false; clearInvitation()
            if (!message.contains("Trying the relay", true)) CallListenerService.connectionLost()
        }
        observer?.status(message)
    }
    override fun compareFingerprint(value: String) { observer?.compareFingerprint(value) }
    override fun failed(message: String) { connected = false; clearInvitation(); lastStatus = message; CallListenerService.connectionLost(); observer?.failed(message) }
    override fun paired() { connected = true; observer?.paired() }
    override fun received(json: String) {
        val data = runCatching { JSONObject(json) }.getOrNull()
        if (data?.optString("type") == "voice_invitation") {
            val id = data.optString("conversationId")
            if (id.isEmpty() || id.length > 128 || !connected) return
            pendingInvitation = id; acceptedInvitation = false; invitationAt = android.os.SystemClock.elapsedRealtime()
            if (!activityVisible && serviceActive) CallListenerService.notifyInvitation()
        }
        observer?.received(json)
    }
    fun disconnect() { instance?.cancel(); connected = false; clearInvitation(); lastStatus = "Disconnected"; observer?.status("Connection ended.") }
}
