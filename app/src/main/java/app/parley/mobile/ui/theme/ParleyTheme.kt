package app.parley.mobile.ui.theme

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.parley.mobile.R
import app.parley.mobile.model.ThemeStyle

@Immutable
data class ParleyPalette(
    val style: ThemeStyle,
    val isDark: Boolean,
    val bgTop: Color,
    val bgMid: Color,
    val bgBottom: Color,
    val orbBubbleA: Color,
    val orbBubbleB: Color,
    val orbBubbleC: Color,
    val glassSurface: Color,
    val glassElevated: Color,
    val glassBorder: Color,
    val userBubbleStart: Color,
    val userBubbleEnd: Color,
    val userBubbleText: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val accentPrimary: Color,
    val accentSecondary: Color,
    val codeBackground: Color,
    val prideGradient: List<Color>,
    val statusSuccess: Color,
    val statusWarning: Color,
    val statusError: Color
)

val LocalParleyPalette = staticCompositionLocalOf { paletteFor(ThemeStyle.LIGHT) }

fun paletteFor(style: ThemeStyle, systemDark: Boolean = false): ParleyPalette {
    // Claude-inspired warm palette: cream paper, ink text and terracotta accent.
    if (style == ThemeStyle.CLAUDE) {
        val dark = systemDark
        return ParleyPalette(
            style = style, isDark = dark,
            bgTop = if (dark) Color(0xFF262624) else Color(0xFFFAF9F5),
            bgMid = if (dark) Color(0xFF262624) else Color(0xFFFAF9F5),
            bgBottom = if (dark) Color(0xFF1F1E1D) else Color(0xFFF5F3EC),
            orbBubbleA = Color(0xFFD97757), orbBubbleB = Color(0xFFE5B96B), orbBubbleC = Color(0xFFC96442),
            glassSurface = if (dark) Color(0xFF30302E) else Color(0xFFFFFFFF),
            glassElevated = if (dark) Color(0xFF383836) else Color(0xFFFFFFFF),
            glassBorder = if (dark) Color(0xFF46463F) else Color(0xFFE6E2D6),
            userBubbleStart = if (dark) Color(0xFF3A3936) else Color(0xFFF0EEE6),
            userBubbleEnd = if (dark) Color(0xFF3A3936) else Color(0xFFF0EEE6),
            userBubbleText = if (dark) Color(0xFFF5F4EF) else Color(0xFF1F1E1B),
            textPrimary = if (dark) Color(0xFFF5F4EF) else Color(0xFF1F1E1B),
            textSecondary = if (dark) Color(0xFFB7B4AA) else Color(0xFF6E6B62),
            accentPrimary = if (dark) Color(0xFFD97757) else Color(0xFFC96442),
            accentSecondary = if (dark) Color(0xFFE5B96B) else Color(0xFFB05730),
            codeBackground = if (dark) Color(0xFF1F1E1D) else Color(0xFFF0EEE6),
            // One accent per theme keeps the existing palette contract.
            prideGradient = listOf(if (dark) Color(0xFFD97757) else Color(0xFFC96442), if (dark) Color(0xFFD97757) else Color(0xFFC96442)),
            statusSuccess = if (dark) Color(0xFF7FBF8F) else Color(0xFF3F7D52),
            statusWarning = if (dark) Color(0xFFE5B96B) else Color(0xFF9A7125),
            statusError = if (dark) Color(0xFFF0866B) else Color(0xFFB23A2A)
        )
    }
    val dark = style == ThemeStyle.DARK || (style == ThemeStyle.SYSTEM && systemDark)
    val bg = if (dark) Color(0xFF0E121A) else Color(0xFFF1F3F7)
    val surface = if (dark) Color(0xFF141924) else Color.White
    val sunk = if (dark) Color(0xFF1B2131) else Color(0xFFE7EBF2)
    val line = if (dark) Color(0xFF283044) else Color(0xFFD6DCE7)
    val fg = if (dark) Color(0xFFE8ECF5) else Color(0xFF141A26)
    val fg2 = if (dark) Color(0xFFB0BAD0) else Color(0xFF434E66)
    val accent = if (dark) Color(0xFF8392FF) else Color(0xFF3347D9)
    return ParleyPalette(
        style = style, isDark = dark,
        bgTop = bg, bgMid = bg, bgBottom = bg,
        orbBubbleA = accent, orbBubbleB = accent, orbBubbleC = accent,
        glassSurface = surface, glassElevated = surface, glassBorder = line,
        userBubbleStart = surface, userBubbleEnd = surface, userBubbleText = fg,
        textPrimary = fg, textSecondary = fg2, accentPrimary = accent, accentSecondary = accent,
        codeBackground = sunk, prideGradient = listOf(accent, accent),
        statusSuccess = if (dark) Color(0xFF4CC38A) else Color(0xFF17794F),
        statusWarning = fg2,
        statusError = if (dark) Color(0xFFF0707A) else Color(0xFFB02A2A)
    )
}

val parleyMono = FontFamily(Font(R.font.geist_mono))
private val headingFont = FontFamily(Font(R.font.bricolage_grotesque, FontWeight.SemiBold), Font(R.font.bricolage_grotesque, FontWeight.Bold))
private val uiFont = FontFamily(Font(R.font.geist, FontWeight.Normal), Font(R.font.geist, FontWeight.Medium), Font(R.font.geist, FontWeight.SemiBold))

private val ParleyTypography = Typography(
    headlineMedium = TextStyle(
        fontFamily = headingFont,
        fontWeight = FontWeight.SemiBold,
        fontSize = 26.sp,
        lineHeight = 32.sp
    ),
    titleLarge = TextStyle(
        fontFamily = uiFont,
        fontWeight = FontWeight.SemiBold,
        fontSize = 20.sp,
        lineHeight = 26.sp
    ),
    titleMedium = TextStyle(
        fontFamily = uiFont,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        lineHeight = 22.sp
    ),
    bodyLarge = TextStyle(
        fontFamily = uiFont,
        fontWeight = FontWeight.Normal,
        fontSize = 15.sp,
        lineHeight = 25.5.sp
    ),
    bodyMedium = TextStyle(
        fontFamily = uiFont,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp
    ),
    bodySmall = TextStyle(fontFamily = uiFont, fontSize = 12.sp),
    labelMedium = TextStyle(
        fontFamily = uiFont,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp
    )
)

private val ClaudeTypography = Typography(
    headlineMedium = ParleyTypography.headlineMedium.copy(fontFamily = FontFamily.Serif),
    titleLarge = ParleyTypography.titleLarge.copy(fontFamily = FontFamily.Serif, fontWeight = FontWeight.Normal, fontSize = 21.sp),
    titleMedium = ParleyTypography.titleMedium.copy(fontFamily = FontFamily.Serif, fontWeight = FontWeight.Normal)
)

@Composable
fun ParleyTheme(
    style: ThemeStyle,
    content: @Composable () -> Unit
) {
    val palette = paletteFor(style, androidx.compose.foundation.isSystemInDarkTheme())
    val colorScheme = if (palette.isDark) {
        darkColorScheme(
            primary = palette.accentPrimary,
            secondary = palette.accentSecondary,
            tertiary = palette.accentPrimary,
            background = palette.bgMid,
            surface = palette.glassElevated,
            surfaceVariant = palette.codeBackground,
            surfaceTint = Color.Transparent,
            outline = palette.glassBorder,
            primaryContainer = if (palette.isDark) Color(0xFF222A55) else Color(0xFFE3E7FC),
            onPrimaryContainer = palette.textPrimary,
            secondaryContainer = if (palette.isDark) Color(0xFF222A55) else Color(0xFFE3E7FC),
            onSecondaryContainer = palette.textPrimary,
            tertiaryContainer = if (palette.isDark) Color(0xFF222A55) else Color(0xFFE3E7FC),
            onTertiaryContainer = palette.textPrimary,
            onPrimary = if (palette.isDark) Color(0xFF0B1022) else Color.White,
            onSecondary = if (palette.isDark) Color(0xFF0B1022) else Color.White,
            onTertiary = if (palette.isDark) Color(0xFF0B1022) else Color.White,
            onBackground = palette.textPrimary,
            onSurface = palette.textPrimary,
            onSurfaceVariant = palette.textSecondary,
            outlineVariant = if (palette.isDark) Color(0xFF1F2638) else Color(0xFFE4E8F0),
            inverseSurface = palette.textPrimary,
            inverseOnSurface = palette.glassElevated,
            inversePrimary = palette.accentPrimary,
            error = palette.statusError,
            onError = if (palette.isDark) Color(0xFF0B1022) else Color.White,
            errorContainer = palette.codeBackground,
            onErrorContainer = palette.statusError,
            surfaceContainerLowest = palette.glassElevated,
            surfaceContainerLow = palette.glassElevated,
            surfaceContainer = palette.glassElevated,
            surfaceContainerHigh = palette.codeBackground,
            surfaceContainerHighest = palette.codeBackground,
            surfaceDim = palette.bgMid,
            surfaceBright = palette.glassElevated,
            scrim = Color.Black
        )
    } else {
        lightColorScheme(
            primary = palette.accentPrimary,
            secondary = palette.accentSecondary,
            tertiary = palette.accentPrimary,
            background = palette.bgMid,
            surface = palette.glassElevated,
            surfaceVariant = palette.codeBackground,
            surfaceTint = Color.Transparent,
            outline = palette.glassBorder,
            primaryContainer = if (palette.isDark) Color(0xFF222A55) else Color(0xFFE3E7FC),
            onPrimaryContainer = palette.textPrimary,
            secondaryContainer = if (palette.isDark) Color(0xFF222A55) else Color(0xFFE3E7FC),
            onSecondaryContainer = palette.textPrimary,
            tertiaryContainer = if (palette.isDark) Color(0xFF222A55) else Color(0xFFE3E7FC),
            onTertiaryContainer = palette.textPrimary,
            onPrimary = if (palette.isDark) Color(0xFF0B1022) else Color.White,
            onSecondary = if (palette.isDark) Color(0xFF0B1022) else Color.White,
            onTertiary = if (palette.isDark) Color(0xFF0B1022) else Color.White,
            onBackground = palette.textPrimary,
            onSurface = palette.textPrimary,
            onSurfaceVariant = palette.textSecondary,
            outlineVariant = if (palette.isDark) Color(0xFF1F2638) else Color(0xFFE4E8F0),
            inverseSurface = palette.textPrimary,
            inverseOnSurface = palette.glassElevated,
            inversePrimary = palette.accentPrimary,
            error = palette.statusError,
            onError = if (palette.isDark) Color(0xFF0B1022) else Color.White,
            errorContainer = palette.codeBackground,
            onErrorContainer = palette.statusError,
            surfaceContainerLowest = palette.glassElevated,
            surfaceContainerLow = palette.glassElevated,
            surfaceContainer = palette.glassElevated,
            surfaceContainerHigh = palette.codeBackground,
            surfaceContainerHighest = palette.codeBackground,
            surfaceDim = palette.bgMid,
            surfaceBright = palette.glassElevated,
            scrim = Color.Black
        )
    }

    CompositionLocalProvider(LocalParleyPalette provides palette) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = if (style == ThemeStyle.CLAUDE) ClaudeTypography else ParleyTypography,
            content = content
        )
    }
}

fun Modifier.frutigerGlass(
    palette: ParleyPalette,
    shape: Shape = RoundedCornerShape(24.dp),
    elevated: Boolean = false,
    prismBorder: Boolean = false,
    borderWidth: Dp = 1.dp
): Modifier {
    val fillColor = if (elevated) palette.glassElevated else palette.glassSurface
    return this.clip(shape).background(fillColor, shape)
        .border(BorderStroke(borderWidth, palette.glassBorder), shape)
}
