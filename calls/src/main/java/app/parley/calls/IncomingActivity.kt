package app.parley.calls

import android.app.Activity
import android.app.KeyguardManager
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/** Lock-screen-safe invitation: no chat content or microphone access here. */
class IncomingActivity : Activity() {
    private val handler = Handler(Looper.getMainLooper())
    private val expire = Runnable { ConnectionHub.clearInvitation(); finish() }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (ConnectionHub.pending() == null) { finish(); return }
        CallListenerService.dismissInvitation()
        val layout = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setPadding(32, 32, 32, 32) }
        layout.addView(TextView(this).apply { text = "Parley voice invitation"; textSize = 24f; gravity = Gravity.CENTER })
        layout.addView(TextView(this).apply { text = "Answer to open an automatic speech conversation. Spoken words are sent to your computer. Not a cellular or emergency call."; textSize = 16f; gravity = Gravity.CENTER; setPadding(0, 24, 0, 24) })
        layout.addView(Button(this).apply { text = "Answer"; setOnClickListener { answer() } })
        layout.addView(Button(this).apply { text = "Decline"; setOnClickListener { ConnectionHub.clearInvitation(); finish() } })
        setContentView(layout)
        handler.postDelayed(expire, (60_000 - (android.os.SystemClock.elapsedRealtime() - ConnectionHub.invitationAt)).coerceAtLeast(0))
    }
    private fun answer() {
        if (ConnectionHub.pending() == null) { finish(); return }
        val keyguard = getSystemService(KeyguardManager::class.java)
        if (keyguard.isKeyguardLocked) {
            keyguard.requestDismissKeyguard(this, object : KeyguardManager.KeyguardDismissCallback() {
                override fun onDismissSucceeded() { openConversation() }
                override fun onDismissError() { finish() }
                override fun onDismissCancelled() { finish() }
            })
        } else openConversation()
    }
    private fun openConversation() {
        val conversationId = ConnectionHub.pending() ?: run { finish(); return }
        if (!ConnectionHub.connected) { finish(); return }
        ConnectionHub.acceptInvitation()
        // Carry the chat across. MainActivity has to know which conversation to
        // open; without this the activity came up on the chat list and the
        // answered call went nowhere.
        startActivity(
            Intent(this, MainActivity::class.java)
                .putExtra(MainActivity.EXTRA_CONVERSATION_ID, conversationId)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        )
        finish()
    }
    override fun onDestroy() { handler.removeCallbacks(expire); super.onDestroy() }
}
