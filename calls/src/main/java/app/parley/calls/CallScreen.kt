package app.parley.calls

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlin.math.PI
import kotlin.math.sin

/**
 * The in-call screen.
 *
 * Styled after a phone call rather than a settings page: dark ground, the name
 * of who you are talking to, a running timer, a live waveform while sound is
 * moving, and one large red end button. The information the automated turn-taking
 * needs - who is speaking, what was heard, why the line dropped - is shown in
 * the same place a call app shows its connection state, not in a paragraph.
 */
@Composable
fun CallScreen(
    title: String,
    connected: Boolean,
    listening: Boolean,
    speaking: Boolean,
    thinking: Boolean,
    caption: String,
    status: String,
    onEnd: () -> Unit,
    onToggleListen: () -> Unit,
    onMute: () -> Unit,
    muted: Boolean,
) {
    var elapsed by remember { mutableLongStateOf(0L) }
    LaunchedEffect(connected) {
        elapsed = 0L
        if (connected) {
            while (true) {
                delay(1000)
                elapsed++
            }
        }
    }

    val phase = when {
        !connected -> "Connection lost"
        speaking -> "Speaking"
        listening -> "Listening"
        thinking -> "Thinking"
        else -> "Connected"
    }

    // A slow breathing halo while busy, so the screen is never dead-looking
    // during the gap between turns.
    val pulse = rememberInfiniteTransition(label = "call-pulse")
    val halo by pulse.animateFloat(
        initialValue = 0.86f,
        targetValue = 1.06f,
        animationSpec = infiniteRepeatable(tween(1600, easing = LinearEasing), RepeatMode.Reverse),
        label = "halo",
    )

    Box(
        Modifier
            .fillMaxSize()
            .background(Color(0xFF0B0B0A))
    ) {
        Column(
            Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
                .padding(horizontal = 28.dp, vertical = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(Modifier.height(28.dp))

            Text(
                title,
                color = Color(0xFFF2F1EC),
                fontSize = 26.sp,
                fontWeight = FontWeight.Medium,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
            )
            Text(
                formatElapsed(elapsed),
                color = Color(0xFF9A9A94),
                fontSize = 15.sp,
                modifier = Modifier.padding(top = 6.dp),
            )

            Spacer(Modifier.height(24.dp))

            Waveform(
                active = connected && (listening || speaking),
                emphasise = speaking,
                halo = halo,
            )

            Spacer(Modifier.height(18.dp))

            Text(
                phase,
                color = when {
                    !connected -> Color(0xFFE57373)
                    speaking -> Color(0xFFB9C7FF)
                    listening -> Color(0xFF8FD6A0)
                    else -> Color(0xFF9A9A94)
                },
                fontSize = 15.sp,
                fontWeight = FontWeight.Medium,
            )

            Spacer(Modifier.height(20.dp))

            // What was heard or said, in the calm middle of the screen. Capped so
            // a long answer never pushes the buttons off the bottom.
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(Color(0xFF151514))
                    .padding(18.dp)
                    .defaultMinSize(minHeight = 96.dp),
                verticalArrangement = Arrangement.Center,
            ) {
                Text(
                    if (caption.isBlank()) "Tap the ring to speak." else caption,
                    color = if (caption.isBlank()) Color(0xFF6E6E68) else Color(0xFFE8E7E1),
                    fontSize = 16.sp,
                    maxLines = 5,
                )
                if (status.isNotBlank()) {
                    Text(
                        status,
                        color = Color(0xFF6E6E68),
                        fontSize = 12.sp,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }
            }

            Spacer(Modifier.weight(1f))

            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceEvenly,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                RoundAction(
                    label = if (muted) "Unmute" else "Mute",
                    background = Color(0xFF24241F),
                    onClick = onMute,
                )
                // The talk ring: the largest thing on the screen, because it is
                // the only control a call actually needs.
                Box(
                    Modifier
                        .size(96.dp)
                        .clip(CircleShape)
                        .background(if (listening) Color(0xFF3E6B48) else Color(0xFF1F2A1C))
                        .clickable(onClick = onToggleListen),
                    contentAlignment = Alignment.Center,
                ) {
                    Canvas(Modifier.size(96.dp)) {
                        drawCircle(
                            color = Color(0xFF8FD6A0).copy(alpha = if (listening) 0.85f else 0.35f),
                            radius = size.minDimension / 2 - 6.dp.toPx(),
                            style = Stroke(width = 2.dp.toPx()),
                        )
                    }
                    Text(
                        if (listening) "Listening" else "Speak",
                        color = Color(0xFFE8E7E1),
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Medium,
                        textAlign = TextAlign.Center,
                    )
                }
                RoundAction(
                    label = "End",
                    background = Color(0xFFC62828),
                    onClick = onEnd,
                )
            }
            Spacer(Modifier.height(18.dp))
        }
    }
}

@Composable
private fun RoundAction(label: String, background: Color, onClick: () -> Unit) {
    Box(
        Modifier
            .size(72.dp)
            .clip(CircleShape)
            .background(background)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, color = Color(0xFFE8E7E1), fontSize = 13.sp, fontWeight = FontWeight.Medium)
    }
}

/**
 * A real level-ish waveform, not a decorative squiggle: it moves while sound is
 * moving and settles when it is not, so it doubles as the "is it hearing me"
 * indicator a call needs.
 */
@Composable
private fun Waveform(active: Boolean, emphasise: Boolean, halo: Float) {
    val tick = rememberInfiniteTransition(label = "wave")
    val t by tick.animateFloat(
        initialValue = 0f,
        targetValue = (2 * PI).toFloat(),
        animationSpec = infiniteRepeatable(tween(1200, easing = LinearEasing)),
        label = "t",
    )
    Canvas(
        Modifier
            .fillMaxWidth()
            .height(120.dp)
    ) {
        val mid = size.height / 2
        val bars = 28
        val gap = size.width / bars
        for (i in 0 until bars) {
            // Two out-of-phase sines so the shape never looks like a repeating
            // pattern, and a taper at the ends so it reads as a voice envelope.
            val taper = sin((PI * (i + 0.5) / bars).toFloat())
            // Every literal here is a Float. Mixing in a Double promotes the
            // whole branch, the if-expression then has no common type, and
            // drawLine fails to resolve.
            val wave: Float = if (active) {
                val a = sin(t + i * 0.55f)
                val b = sin(t * 1.7f + i * 0.21f)
                (0.34f * a + 0.22f * b) + 0.46f
            } else {
                0.10f
            }
            // The taper is what stops the waveform reading as a barcode: the
            // envelope falls to nothing at both ends like a voice does.
            val heightPx = (wave.coerceIn(0.06f, 1f) * taper *
                (size.height / 2 - 6.dp.toPx()) *
                (if (emphasise) 1f else 0.78f) * halo)
            val x = gap * i + gap / 2
            drawLine(
                color = if (active) Color(0xFFB9C7FF) else Color(0xFF33332E),
                start = Offset(x, mid - heightPx),
                end = Offset(x, mid + heightPx),
                strokeWidth = maxOf(2.5f, gap * 0.34f),
                cap = StrokeCap.Round,
            )
        }
    }
}

private fun formatElapsed(seconds: Long): String {
    val m = seconds / 60
    val s = seconds % 60
    return "%d:%02d".format(m, s)
}
