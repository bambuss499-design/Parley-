package app.parley.calls

import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.os.SystemClock

/**
 * Keeps the paired connection up, permanently, with backoff.
 *
 * The old behaviour was: the service was optional, `START_NOT_STICKY`, and
 * `connectionLost()` stopped it outright on the first drop. So one wifi blink,
 * one screen-off, one Android doze, and the phone went silent with no way back
 * except opening the app. Every retry also had to be triggered by a person.
 *
 * This drives the retries itself: on any drop it waits a moment and reconnects
 * with exponential backoff, and it keeps going until the person unpairs or
 * stops listening deliberately. The transport's own LAN-then-relay fallback
 * still runs underneath; this only decides *when* to try again.
 */
internal object Reconnect {
    /** Grows to this and stops growing, so a sleeping phone keeps trying. */
    private const val MAX_DELAY_MS = 30_000L
    private const val FIRST_DELAY_MS = 1_000L

    private val main = Handler(Looper.getMainLooper())
    private var context: Context? = null
    private var attempts = 0
    private var scheduled = false
    private var armed = false
    private val retry = Runnable { attempt() }

    /** Begin watching. Safe to call repeatedly. */
    fun arm(appContext: Context) {
        context = appContext.applicationContext
        armed = true
        // Channels are idempotent; do it here so alerts work even if the
        // service was killed before it could create them.
        CallAlerts.ensureChannels(appContext)
    }

    /** Stop retrying. Used when the person turns listening off or unpairs. */
    fun disarm() {
        armed = false
        scheduled = false
        main.removeCallbacks(retry)
        attempts = 0
    }

    /** True while a retry is pending, for the UI to report honestly. */
    fun isRetrying(): Boolean = scheduled

    /** Called on any drop. Schedules the next attempt rather than giving up. */
    fun onDropped() {
        if (!armed || scheduled) return
        val delay = if (attempts == 0) FIRST_DELAY_MS
        else minOf(MAX_DELAY_MS, FIRST_DELAY_MS shl minOf(attempts, 5))
        attempts++
        scheduled = true
        main.postDelayed(retry, delay)
    }

    /** The connection came back; forget the backoff so the next drop is quick. */
    fun onConnected() {
        attempts = 0
        scheduled = false
        main.removeCallbacks(retry)
    }

    private fun attempt() {
        scheduled = false
        val app = context ?: return
        if (!armed) return
        if (ConnectionHub.connected) { onConnected(); return }
        if (!ConnectionHub.hasPairing(app)) {
            // Nothing saved: retrying forever would be pointless noise.
            disarm()
            ConnectionHub.notice("Not paired any more. Open ParleyCalls to pair your computer.")
            return
        }
        val settings = ConnectionHub.savedEndpoints(app)
        if (settings.first.isBlank() && settings.second.isBlank()) {
            disarm()
            ConnectionHub.notice("No computer address is saved. Open ParleyCalls and pair again.")
            return
        }
        ConnectionHub.resume(app, settings.first, settings.second)
        // If the attempt fails, PairClient reports it and ConnectionHub schedules
        // the next one through onDropped().
        main.postDelayed({
            if (armed && !ConnectionHub.connected && !scheduled) onDropped()
        }, 12_000)
    }
}

/**
 * Buttons on the incoming-call notification.
 *
 * Declining from the shade has to work without opening the app, and without the
 * service being alive, so decline is handled here by a receiver rather than by
 * an activity.
 */
class CallActionReceiver : android.content.BroadcastReceiver() {
    companion object {
        const val ACTION_DECLINE = "app.parley.calls.DECLINE"
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION_DECLINE) return
        CallAlerts.stop(context)
        ConnectionHub.declineInvitation()
        // Declining is not a reason to tear down the connection; keep listening
        // for the next call.
        ConnectionHub.clearInvitation()
        ConnectionHub.notice("Call declined.")
    }
}
