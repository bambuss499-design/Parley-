package com.luai.localai.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import com.luai.localai.ui.theme.LocalLuaiPalette
import kotlin.math.cos
import kotlin.math.sin

@Composable
fun AeroBackground(
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit
) {
    val palette = LocalLuaiPalette.current
    val transition = rememberInfiniteTransition(label = "aero_ambient")
    val drift by transition.animateFloat(
        initialValue = 0f,
        targetValue = (2.0 * Math.PI).toFloat(),
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 18_000, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "drift"
    )

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(palette.bgTop, palette.bgMid, palette.bgBottom)
                )
            )
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = size.width
            val h = size.height

            // Soft Pride aurora wash near top corner
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        palette.orbBubbleA,
                        palette.orbBubbleA.copy(alpha = 0f)
                    ),
                    center = Offset(
                        x = w * 0.22f + cos(drift) * w * 0.06f,
                        y = h * 0.16f + sin(drift) * h * 0.03f
                    ),
                    radius = w * 0.62f
                ),
                center = Offset(
                    x = w * 0.22f + cos(drift) * w * 0.06f,
                    y = h * 0.16f + sin(drift) * h * 0.03f
                ),
                radius = w * 0.62f
            )

            // Secondary aqua / rose bokeh orb
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        palette.orbBubbleB,
                        palette.orbBubbleB.copy(alpha = 0f)
                    ),
                    center = Offset(
                        x = w * 0.85f - sin(drift) * w * 0.06f,
                        y = h * 0.42f + cos(drift) * h * 0.04f
                    ),
                    radius = w * 0.56f
                ),
                center = Offset(
                    x = w * 0.85f - sin(drift) * w * 0.06f,
                    y = h * 0.42f + cos(drift) * h * 0.04f
                ),
                radius = w * 0.56f
            )

            // Lower luminous Frutiger bubble
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        palette.orbBubbleC,
                        palette.orbBubbleC.copy(alpha = 0f)
                    ),
                    center = Offset(
                        x = w * 0.38f + sin(drift * 0.7f) * w * 0.05f,
                        y = h * 0.86f
                    ),
                    radius = w * 0.60f
                ),
                center = Offset(
                    x = w * 0.38f + sin(drift * 0.7f) * w * 0.05f,
                    y = h * 0.86f
                ),
                radius = w * 0.60f
            )

            // Subtle Frutiger Aero glassy droplet accents
            val dropletCenter = Offset(w * 0.88f, h * 0.12f)
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        Color.White.copy(alpha = if (palette.isDark) 0.06f else 0.32f),
                        Color.Transparent
                    ),
                    center = dropletCenter,
                    radius = w * 0.15f
                ),
                center = dropletCenter,
                radius = w * 0.15f
            )
        }
        content()
    }
}
