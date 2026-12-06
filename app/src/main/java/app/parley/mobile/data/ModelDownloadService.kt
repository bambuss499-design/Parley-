package app.parley.mobile.data

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import app.parley.mobile.ParleyApp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch

class ModelDownloadService : Service() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    override fun onCreate() {
        super.onCreate()
        ensureChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> {
                val modelId = intent.getStringExtra(EXTRA_MODEL_ID).orEmpty()
                val notification = buildNotification("Downloading local AI model...", 0, true)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(
                        NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
                    )
                } else {
                    startForeground(NOTIFICATION_ID, notification)
                }

                val app = application as ParleyApp
                val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                if (modelId.isNotBlank()) {
                    app.downloader.startCuratedDownload(modelId)
                }
                var sawDownloading = false
                serviceScope.launch {
                    app.downloader.downloadState.collectLatest { state ->
                        if (state.isDownloading) {
                            sawDownloading = true
                            val pct = (state.progress * 100f).toInt().coerceIn(0, 100)
                            val label = "${state.modelName}: ${state.statusText}"
                            nm.notify(NOTIFICATION_ID, buildNotification(label, pct, false))
                        } else if (sawDownloading || modelId.isBlank()) {
                            stopForeground(STOP_FOREGROUND_REMOVE)
                            stopSelf()
                        }
                    }
                }
            }
            ACTION_CANCEL -> {
                (application as ParleyApp).downloader.cancelDownload()
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
            }
        }
        return START_NOT_STICKY
    }

    private fun ensureChannel() {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
            CHANNEL_ID,
            "Local Model Downloads",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Progress for offline GGUF AI model downloads"
        }
        nm.createNotificationChannel(channel)
    }

    private fun buildNotification(text: String, progress: Int, indeterminate: Boolean) =
        NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Parley models")
            .setContentText(text)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setProgress(100, progress, indeterminate)
            .build()

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        serviceScope.cancel()
        super.onDestroy()
    }

    companion object {
        const val CHANNEL_ID = "parley_downloads"
        const val NOTIFICATION_ID = 4102
        const val ACTION_START = "app.parley.mobile.action.START_DOWNLOAD"
        const val ACTION_CANCEL = "app.parley.mobile.action.CANCEL_DOWNLOAD"
        const val EXTRA_MODEL_ID = "model_id"

        fun start(context: Context, modelId: String) {
            val intent = Intent(context, ModelDownloadService::class.java).apply {
                action = ACTION_START
                putExtra(EXTRA_MODEL_ID, modelId)
            }
            context.startForegroundService(intent)
        }

        fun cancel(context: Context) {
            val intent = Intent(context, ModelDownloadService::class.java).apply {
                action = ACTION_CANCEL
            }
            context.startService(intent)
        }
    }
}
