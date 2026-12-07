package app.parley.mobile.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import app.parley.mobile.ui.theme.LocalParleyPalette
import kotlin.math.sin
import kotlin.random.Random

@Composable
fun AeroBackground(
    modifier: Modifier = Modifier,
    particles: Boolean = false,
    content: @Composable () -> Unit
) {
    val palette = LocalParleyPalette.current
    Box(modifier = modifier.fillMaxSize().background(palette.bgMid)) {
        if (particles) {
            val stars = remember {
                List(48) {
                    Triple(Random.nextFloat(), Random.nextFloat(), 0.5f + Random.nextFloat() * 1.6f)
                }
            }
            var drift by remember { mutableStateOf(0f) }
            LaunchedEffect(Unit) {
                while (true) {
                    drift += 0.0016f
                    if (drift > 1f) drift -= 1f
                    kotlinx.coroutines.delay(48)
                }
            }
            Canvas(modifier = Modifier.fillMaxSize()) {
                stars.forEachIndexed { index, (sx, sy, radius) ->
                    val y = ((sy + drift * (0.4f + radius * 0.3f)) % 1f) * size.height
                    val twinkle = 0.6f + 0.4f * sin((drift * 6.28f + index).toDouble()).toFloat()
                    drawCircle(
                        color = Color(0xFFCFC4FF).copy(alpha = 0.10f + 0.28f * twinkle),
                        radius = radius * 1.5f,
                        center = Offset(sx * size.width, y)
                    )
                }
            }
        }
        content()
    }
}
