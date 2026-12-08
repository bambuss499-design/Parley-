package app.parley.calls

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.Ringtone
import android.media.RingtoneManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

/**
 * Everything that makes an incoming invitation feel like a call.
 *
 * This used to live inside the foreground service, so nothing rang unless that
 * service happened to be running - and it stopped itself on the first dropped
 * connection, which is why a call could go unanswered with the phone silent.
 * The alert now lives here, with an application context, so an invitation rings
 * whether or not the service is up and whether or not the app is in front.
 */
internal object CallAlerts {
    const val INVITE_CHANNEL = "parley_invitations"
    const val LISTENER_CHANNEL = "parley_connection"
    const val INVITE_ID = 2102

    private const val VIBRATE_PATTERN_WAIT = 0L
    private const val VIBRATE_PATTERN_BUZZ = 800L
    private const val VIBRATE_PATTERN_GAP = 900L

    private val main = Handler(Looper.getMainLooper())
    private var appContext: Context? = null
    private var ringtone: Ringtone? = null
    private var vibrating = false

    /** Called once from the service or the activity so alerts work from either. */
    fun attach(context: Context) {
        if (appContext == null) appContext = context.applicationContext
        appContext?.let { ensureChannels(it) }
    }

    fun ensureChannels(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        manager.createNotificationChannel(
            NotificationChannel(LISTENER_CHANNEL, "Parley connection", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Keeps the paired connection open."
                setShowBadge(false)
            }
        )
        // IMPORTANCE_HIGH so the invitation can use a full-screen intent and come
        // through Do Not Disturb when the user allows it. Sound is deliberately
        // null: CallAlerts plays its own ringtone, and letting the channel also
        // play one produced two overlapping rings.
        manager.createNotificationChannel(
            NotificationChannel(INVITE_CHANNEL, "Voice calls", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "A paired computer is calling this phone."
                enableVibration(true)
                vibrationPattern = longArrayOf(0, VIBRATE_PATTERN_BUZZ, VIBRATE_PATTERN_GAP, VIBRATE_PATTERN_BUZZ, VIBRATE_PATTERN_GAP)
                setSound(null, null)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                setBypassDnd(true)
            }
        )
    }

    private fun canPost(context: Context) = NotificationManagerCompat.from(context).areNotificationsEnabled()

    /**
     * Show the incoming-call notification and start ringing and buzzing.
     *
     * Returns false when notifications are blocked, so the caller can say why
     * nothing happened instead of leaving the person waiting for a silent phone.
     */
    fun ring(context: Context, conversationId: String): Boolean {
        attach(context)
        ensureChannels(context)
        if (!canPost(context)) return false

        val fullScreen = PendingIntent.getActivity(
            context,
            1,
            Intent(context, IncomingActivity::class.java)
                .putExtra(MainActivity.EXTRA_CONVERSATION_ID, conversationId)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val answer = PendingIntent.getActivity(
            context,
            2,
            Intent(context, IncomingActivity::class.java)
                .putExtra(MainActivity.EXTRA_CONVERSATION_ID, conversationId)
                .putExtra(IncomingActivity.EXTRA_ANSWER_IMMEDIATELY, true)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val decline = PendingIntent.getBroadcast(
            context,
            3,
            Intent(context, CallActionReceiver::class.java).setAction(CallActionReceiver.ACTION_DECLINE),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val builder = NotificationCompat.Builder(context, INVITE_CHANNEL)
            .setSmallIcon(R.drawable.ic_call_notification)
            .setContentTitle("Incoming Parley call")
            .setContentText("Your paired computer is calling.")
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(true)
            .setContentIntent(fullScreen)
            .setFullScreenIntent(appleFullScreen(fullScreen), true)
            .setTimeoutAfter(60_000)
            // A real call has an answer and a decline, and both work from the
            // shade without opening anything.
            .addAction(R.drawable.ic_call_answer, "Answer", answer)
            .addAction(R.drawable.ic_call_decline, "Decline", decline)
            .setStyle(NotificationCompat.BigTextStyle().bigText("Your paired computer is calling. Answer to talk, or decline to end it."))

        return try {
            NotificationManagerCompat.from(context).notify(INVITE_ID, builder.build())
            playRingtone(context)
            startVibrating(context)
            true
        } catch (_: SecurityException) {
            false
        }
    }

    /** Keep the same pending intent; named for readability at the call site. */
    private fun appleFullScreen(intent: PendingIntent) = intent

    fun stop(context: Context) {
        stopRingtone()
        stopVibrating(context)
        try {
            NotificationManagerCompat.from(context).cancel(INVITE_ID)
        } catch (_: SecurityException) { /* nothing to cancel */ }
    }

    /**
     * Stop the ring and the buzz but leave the notification, so the person can
     * still see the call. Takes a nullable context because the hub may be
     * reporting a drop before anything ever attached one.
     */
    fun stopRingtoneOnly(context: Context?) {
        stopRingtone()
        context?.let { stopVibrating(it) }
    }

    private fun playRingtone(context: Context) {
        stopRingtone()
        val uri = RingtoneManager.getActualDefaultRingtoneUri(context, RingtoneManager.TYPE_RINGTONE)
            ?: RingtoneManager.getActualDefaultRingtoneUri(context, RingtoneManager.TYPE_NOTIFICATION)
            ?: return
        val tone = RingtoneManager.getRingtone(context, uri) ?: return
        try {
            tone.audioAttributes = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
            if (Build.VERSION.SDK_INT >= 28) tone.isLooping = true
            tone.play()
            ringtone = tone
        } catch (_: Exception) {
            ringtone = null
        }
    }

    private fun stopRingtone() {
        try {
            ringtone?.stop()
        } catch (_: Exception) { /* already stopped */ }
        ringtone = null
    }

    private fun vibrator(context: Context): Vibrator? = try {
        if (Build.VERSION.SDK_INT >= 31) {
            context.getSystemService(VibratorManager::class.java)?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            context.getSystemService(Vibrator::class.java)
        }
    } catch (_: Exception) {
        null
    }

    private fun startVibrating(context: Context) {
        val device = vibrator(context) ?: return
        if (!device.hasVibrator()) return
        val pattern = longArrayOf(VIBRATE_PATTERN_WAIT, VIBRATE_PATTERN_BUZZ, VIBRATE_PATTERN_GAP, VIBRATE_PATTERN_BUZZ, VIBRATE_PATTERN_GAP)
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                device.vibrate(VibrationEffect.createWaveform(pattern, 1))
            } else {
                @Suppress("DEPRECATION")
                device.vibrate(pattern, 1)
            }
            vibrating = true
        } catch (_: Exception) {
            vibrating = false
        }
    }

    private fun stopVibrating(context: Context) {
        if (!vibrating) return
        try {
            vibrator(context)?.cancel()
        } catch (_: Exception) { /* nothing to cancel */ }
        vibrating = false
    }
}
