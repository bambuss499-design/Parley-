package app.parley.calls

import android.content.Context
import org.json.JSONObject

/** A single authenticated connection shared by the visible UI and its opt-in
 * foreground service. All PairClient events are delivered on the main thread. */
internal object ConnectionHub : PairClient.Events {
    /**
     * The same preferences file the UI writes. Reading a different one here
     * meant the reconnect loop always found no saved address and gave up, which
     * is one reason a dropped call never came back.
     */
    const val SETTINGS_PREFS = "calls_settings"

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

    /**
     * True while the identity has a saved pairing.
     *
     * Loaded once and kept, because the reconnect loop asks on every attempt and
     * the secure store is not free to read.
     */
    private var pairingKnown = false
    private var pairingChecked = false

    private val prefs: android.content.SharedPreferences?
        get() = appContext?.getSharedPreferences(SETTINGS_PREFS, Context.MODE_PRIVATE)

    private var appContext: Context? = null

    fun init(context: Context) {
        appContext = context.applicationContext
    }

    fun client(context: Context): PairClient = instance ?: run {
        init(context)
        PairClient(context.applicationContext, this).also { instance = it }
    }

    /**
     * True while there is a usable pairing. Cheap after the first call.
     *
     * The whole read is guarded, including constructing the store: it opens the
     * Android keystore in its constructor, and a keystore that has been
     * invalidated (a reinstall, a lock-screen change) throws there rather than on
     * read. A rotation or an error must never be read as "paired", so the result
     * is treated as paired only when the secret actually came back.
     */
    fun hasPairing(context: Context): Boolean {
        if (pairingChecked) return pairingKnown
        init(context)
        val app = context.applicationContext
        pairingKnown = try {
            val secret = SecureStore(app).get("pairing")
            val ok = secret != null && secret.isNotEmpty()
            secret?.fill(0)
            ok
        } catch (_: Throwable) {
            false
        }
        // Only remember a positive answer. A fail-open cache would strand a phone
        // whose keystore was briefly unavailable.
        pairingChecked = pairingKnown
        return pairingKnown
    }

    fun setPaired() {
        pairingKnown = true
        pairingChecked = true
    }

    /** LAN address and relay URL, as saved by the Settings screen. */
    fun savedEndpoints(context: Context): Pair<String, String> {
        init(context)
        val store = try {
            context.applicationContext.getSharedPreferences(SETTINGS_PREFS, Context.MODE_PRIVATE)
        } catch (_: Exception) {
            null
        }
        return Pair(
            store?.getString("lan_url", "") ?: "",
            store?.getString("relay_url", "") ?: ""
        )
    }

    /** Reconnect with the saved pairing. Used by the reconnect loop. */
    fun resume(context: Context, lan: String, relay: String) {
        status("Reconnecting to your computer…")
        try {
            val client = client(context)
            // The same identity the UI generates and stores. Generating a second
            // one here would present a different device to the computer and the
            // saved pairing would be refused.
            val stored = prefs?.getString("device_id", null)
            val deviceId = if (!stored.isNullOrBlank()) stored else randomDeviceId().also { id ->
                prefs?.edit()?.putString("device_id", id)?.apply()
            }
            client.resume(deviceId, lan, relay)
        } catch (error: Exception) {
            notice("Could not reconnect: ${error.message}")
            Reconnect.onDropped()
        }
    }

    fun declineInvitation() {
        // Tell the computer the call was declined so it stops waiting on a phone
        // that already said no. There is no dedicated "decline" frame, and
        // send_message refuses empty text, so this is a one-line message the
        // person never has to see; the desktop already drops the request when
        // the phone reports it could not be delivered.
        callObserver?.onDeclined()
    }

    /** Lets the visible UI show retry progress and declined calls. */
    interface CallObserver {
        fun onDeclined() {}
        fun onNotice(message: String) {}
    }

    private var callObserver: CallObserver? = null
    fun setCallObserver(observer: CallObserver?) { callObserver = observer }

    fun notice(message: String) {
        lastStatus = message
        callObserver?.onNotice(message)
        observer?.status(message)
    }

    fun attach(events: PairClient.Events) {
        observer = events
        if (connected) events.paired() else events.status(lastStatus)
        pending()?.let { events.received(JSONObject().put("type", "voice_invitation").put("conversationId", it).toString()) }
    }

    fun detach(events: PairClient.Events) { if (observer === events) observer = null }

    fun pending(): String? {
        if (!invitationIsLive(invitationAt, android.os.SystemClock.elapsedRealtime())) {
            pendingInvitation = null
            acceptedInvitation = false
        }
        return pendingInvitation
    }

    fun clearInvitation() {
        pendingInvitation = null
        invitationAt = 0
        acceptedInvitation = false
    }

    fun acceptInvitation() { if (pending() != null) acceptedInvitation = true }

    fun redeliverPending() {
        pending()?.let { observer?.received(JSONObject().put("type", "voice_invitation").put("conversationId", it).toString()) }
    }

    override fun status(message: String) {
        lastStatus = message
        if (message.contains("ended", true)) {
            val relayRetry = message.contains("Trying the relay", true)
            connected = false
            clearInvitation()
            // The old code stopped the foreground service here, which is why a
            // call "kept disconnecting" with no way back. Now a drop only
            // schedules another attempt.
            Reconnect.onDropped()
            if (!relayRetry) CallAlerts.stopRingtoneOnly(appContext)
        }
        observer?.status(message)
    }

    override fun compareFingerprint(value: String) { observer?.compareFingerprint(value) }

    override fun failed(message: String) {
        connected = false
        clearInvitation()
        lastStatus = message
        Reconnect.onDropped()
        observer?.failed(message)
    }

    override fun paired() {
        connected = true
        setPaired()
        Reconnect.onConnected()
        observer?.paired()
    }

    override fun received(json: String) {
        val data = runCatching { JSONObject(json) }.getOrNull()
        if (data?.optString("type") == "voice_invitation") {
            val id = data.optString("conversationId")
            if (id.isEmpty() || id.length > 128 || !connected) return
            pendingInvitation = id
            acceptedInvitation = false
            invitationAt = android.os.SystemClock.elapsedRealtime()
            // Ring whenever the person is not already looking at this call.
            // Requiring the service to be alive was the reason phones stayed
            // silent: the service could stop itself and nothing else knew how.
            val app = appContext
            if (app != null && !activityVisible) {
                val rang = CallAlerts.ring(app, id)
                if (!rang) notice("A call came in, but notifications are blocked. Allow ParleyCalls notifications in Android settings.")
            }
        }
        observer?.received(json)
    }

    fun disconnect() {
        instance?.cancel()
        connected = false
        clearInvitation()
        lastStatus = "Disconnected"
        observer?.status("Connection ended.")
    }

    /** Stop retrying for good; used when the person unpairs. */
    fun forget() {
        pairingKnown = false
        pairingChecked = true
        Reconnect.disarm()
    }
}
