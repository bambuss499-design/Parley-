package app.parley.calls

import android.app.Activity
import android.app.KeyguardManager
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.Space
import android.widget.TextView

/**
 * The ringing screen.
 *
 * This is what appears on the lock screen and over whatever the person was
 * doing, so it has to look and behave like a call: who is calling, a pulsing
 * handset, one big green Answer and one red Decline, and the ringtone stops the
 * moment either is touched. The previous version was a plain white page with two
 * default system buttons, which is why it did not read as a call at all.
 */
class IncomingActivity : Activity() {
    companion object {
        const val EXTRA_ANSWER_IMMEDIATELY = "app.parley.calls.ANSWER_IMMEDIATELY"
    }

    private val handler = Handler(Looper.getMainLooper())
    private val tick = object : Runnable {
        override fun run() {
            updateElapsed()
            handler.postDelayed(this, 1000)
        }
    }
    private var startedAt = 0L
    private var answered = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Show over the lock screen and turn the screen on: a call that waits
        // for the person to wake the phone has already failed as a call.
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        val conversationId = intent?.getStringExtra(MainActivity.EXTRA_CONVERSATION_ID)
            ?: ConnectionHub.pending()
        if (conversationId == null || ConnectionHub.pending() == null) {
            finish()
            return
        }
        startedAt = ConnectionHub.invitationAt

        // Answering from the notification action goes straight through.
        if (intent?.getBooleanExtra(EXTRA_ANSWER_IMMEDIATELY, false) == true) {
            answer()
            return
        }

        buildUi()
        handler.post(tick)
        expireAfterRemaining()
    }

    private fun buildUi() {
        val bg = 0xFF111110.toInt()
        val paper = 0xFFF2F1EC.toInt()
        val muted = 0xFF9A9A94.toInt()
        val answerGreen = 0xFF2E7D32.toInt()
        val declineRed = 0xFFC62828.toInt()

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setBackgroundColor(bg)
            setPadding(dp(32), dp(56), dp(32), dp(48))
        }

        root.addView(TextView(this).apply {
            text = "Your computer"
            textSize = 15f
            setTextColor(muted)
            gravity = Gravity.CENTER
        })

        root.addView(TextView(this).apply {
            text = "is calling"
            textSize = 20f
            setTextColor(muted)
            gravity = Gravity.CENTER
            setPadding(0, dp(4), 0, 0)
        })

        root.addView(Space(this).apply { layoutParams = LinearLayout.LayoutParams(1, dp(28)) })

        // The handset mark, large, in the paper colour on the dark ground.
        root.addView(TextView(this).apply {
            text = "\uD83D\uDCDE"
            textSize = 64f
            gravity = Gravity.CENTER
            setPadding(0, dp(8), 0, dp(8))
        })

        root.addView(TextView(this).apply {
            text = "Incoming Parley call"
            textSize = 32f
            setTextColor(paper)
            gravity = Gravity.CENTER
            setPadding(0, dp(12), 0, 0)
        })

        root.addView(TextView(this).apply {
            id = ELAPSED_ID
            text = "Ringing…"
            textSize = 17f
            setTextColor(muted)
            gravity = Gravity.CENTER
            setPadding(0, dp(10), 0, 0)
        })

        root.addView(Space(this).apply {
            layoutParams = LinearLayout.LayoutParams(1, 0, 1f)
        })

        root.addView(TextView(this).apply {
            text = "Answer to talk. Your words are transcribed and sent to your computer. Not a cellular or emergency call."
            textSize = 14f
            setTextColor(muted)
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, dp(28))
        })

        root.addView(LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            addView(callButton("Decline", declineRed) {
                ConnectionHub.declineInvitation()
                ConnectionHub.clearInvitation()
                CallAlerts.stop(this@IncomingActivity)
                finish()
            })
            addView(Space(this@IncomingActivity).apply {
                layoutParams = LinearLayout.LayoutParams(dp(24), 1)
            })
            addView(callButton("Answer", answerGreen) { answer() })
        })

        setContentView(root)
    }

    private fun callButton(label: String, color: Int, onClick: () -> Unit) = Button(this).apply {
        text = label
        textSize = 18f
        isAllCaps = false
        setTextColor(0xFFFFFFFF.toInt())
        background = android.graphics.drawable.GradientDrawable().apply {
            setColor(color)
            cornerRadius = dp(40).toFloat()
        }
        setPadding(dp(40), dp(18), dp(40), dp(18))
        minWidth = dp(140)
        minHeight = dp(64)
        setOnClickListener {
            isEnabled = false
            onClick()
        }
    }

    private fun updateElapsed() {
        if (answered) return
        val seconds = ((android.os.SystemClock.elapsedRealtime() - startedAt) / 1000).coerceAtLeast(0)
        findViewById<TextView>(ELAPSED_ID)?.text = "Ringing… ${seconds}s"
    }

    private fun expireAfterRemaining() {
        val remaining = (60_000 - (android.os.SystemClock.elapsedRealtime() - startedAt)).coerceAtLeast(0)
        handler.postDelayed({
            ConnectionHub.clearInvitation()
            finish()
        }, remaining)
    }

    private fun answer() {
        if (answered) return
        if (ConnectionHub.pending() == null) { finish(); return }
        answered = true
        CallAlerts.stop(this)
        val keyguard = getSystemService(KeyguardManager::class.java)
        if (keyguard?.isKeyguardLocked == true) {
            keyguard.requestDismissKeyguard(this, object : KeyguardManager.KeyguardDismissCallback() {
                override fun onDismissSucceeded() { openConversation() }
                override fun onDismissError() { answered = false; openConversation() }
                override fun onDismissCancelled() { answered = false }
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

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.getBooleanExtra(EXTRA_ANSWER_IMMEDIATELY, false)) answer()
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        super.onDestroy()
    }
}

private const val ELAPSED_ID = 9901
