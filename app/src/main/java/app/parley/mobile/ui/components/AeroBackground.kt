package app.parley.mobile.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import app.parley.mobile.ui.theme.LocalParleyPalette

/**
 * The app ground. It used to carry a drifting particle field; the ground is now
 * a single flat colour, which is all this needs to be. The `particles` flag is
 * still accepted so callers and stored settings keep compiling, and it is
 * deliberately ignored: motion behind text is never worth the noise.
 */
@Composable
fun AeroBackground(
    modifier: Modifier = Modifier,
    @Suppress("UNUSED_PARAMETER") particles: Boolean = false,
    content: @Composable () -> Unit
) {
    val palette = LocalParleyPalette.current
    Box(modifier = modifier.fillMaxSize().background(palette.bgMid)) {
        content()
    }
}
