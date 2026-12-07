package app.parley.calls

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

/** User-started foreground service. It owns no microphone and does not restart
 * itself after process death or force-stop. */
class CallListenerService : Service() {
    companion object {
        private const val LISTENER_CHANNEL = "parley_connection"
        private const val INVITE_CHANNEL = "parley_invitations"
        private const val SERVICE_ID = 2101
        private const val INVITE_ID = 2102
        private var current: CallListenerService? = null
        fun notifyInvitation() { current?.showInvitation() }
        fun connectionLost() { current?.stopSelf() }
        fun dismissInvitation() { current?.let { NotificationManagerCompat.from(it).cancel(INVITE_ID) } }
    }
    override fun onCreate() {
        super.onCreate()
        current = this
        ConnectionHub.serviceActive = true
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(LISTENER_CHANNEL, "Parley connection", NotificationManager.IMPORTANCE_LOW))
        manager.createNotificationChannel(NotificationChannel(INVITE_CHANNEL, "Voice invitations", NotificationManager.IMPORTANCE_HIGH).apply {
            enableVibration(true); vibrationPattern = longArrayOf(0, 500, 500, 500, 500, 500)
            lockscreenVisibility = Notification.VISIBILITY_PRIVATE
        })
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notification = NotificationCompat.Builder(this, LISTENER_CHANNEL).setSmallIcon(android.R.drawable.stat_sys_phone_call)
            .setContentTitle("ParleyCalls is connected").setContentText("Waiting for your paired computer. Tap to open.")
            .setContentIntent(open).setOngoing(true).setCategory(NotificationCompat.CATEGORY_SERVICE).build()
        startForeground(SERVICE_ID, notification)
    }
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = START_NOT_STICKY
    override fun onBind(intent: Intent?): IBinder? = null
    override fun onDestroy() {
        current = null; ConnectionHub.serviceActive = false; ConnectionHub.disconnect()
        NotificationManagerCompat.from(this).cancel(INVITE_ID)
        super.onDestroy()
    }
    private fun showInvitation() {
        if (ConnectionHub.pending() == null) return
        val open = PendingIntent.getActivity(this, 1, Intent(this, IncomingActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val builder = NotificationCompat.Builder(this, INVITE_CHANNEL).setSmallIcon(android.R.drawable.stat_sys_phone_call)
            .setContentTitle("Parley voice invitation").setContentText("Your paired computer is inviting you to a voice conversation.")
            .setCategory(NotificationCompat.CATEGORY_CALL).setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setContentIntent(open).setFullScreenIntent(open, true)
            .setTimeoutAfter(60_000).setAutoCancel(true)
        try { NotificationManagerCompat.from(this).notify(INVITE_ID, builder.build()) } catch (_: SecurityException) { /* permission denied; no background delivery */ }
    }
}
