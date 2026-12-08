package app.parley.calls

import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.os.IBinder
import androidx.core.app.NotificationCompat

/**
 * Keeps the paired connection alive in the background so a call can arrive.
 *
 * Three things changed after calls were found to go silent:
 *
 *  - it returns START_STICKY, so Android brings it back rather than leaving the
 *    phone unreachable until the app is opened again;
 *  - it never stops itself. `connectionLost()` used to `stopSelf()` on the first
 *    drop, which is precisely when the reconnect loop needs it to stay alive;
 *  - it reconnects on its own using the saved pairing, with backoff.
 */
class CallListenerService : Service() {
    companion object {
        private const val SERVICE_ID = 2101

        fun start(context: android.content.Context) {
            androidx.core.content.ContextCompat.startForegroundService(
                context,
                Intent(context, CallListenerService::class.java)
            )
        }
    }

    override fun onCreate() {
        super.onCreate()
        ConnectionHub.init(this)
        CallAlerts.attach(this)
        CallAlerts.ensureChannels(this)
        ConnectionHub.serviceActive = true
        Reconnect.arm(this)

        val open = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = NotificationCompat.Builder(this, CallAlerts.LISTENER_CHANNEL)
            .setSmallIcon(R.drawable.ic_call_notification)
            .setContentTitle("ParleyCalls is ready")
            .setContentText("Waiting for your paired computer.")
            .setContentIntent(open)
            .setOngoing(true)
            .setShowWhen(false)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
        startForeground(SERVICE_ID, notification)
    }

    /**
     * A killed service returns with a null intent; both cases must bring the
     * connection back, so there is no branch that just idles here.
     */
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        Reconnect.arm(this)
        if (!ConnectionHub.connected) {
            if (ConnectionHub.hasPairing(this)) Reconnect.onDropped()
        }
        return START_STICKY
    }

    override fun onDestroy() {
        ConnectionHub.serviceActive = false
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}

