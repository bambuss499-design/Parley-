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

/**
 * The whole visible palette: one ground, one surface, one hairline, three text
 * roles and one accent. Fields that used to hold gradients (bgTop/Bottom,
 * userBubbleStart/End, prideGradient) are kept flat so existing call sites keep
 * working, but both ends of each pair are the same colour by construction.
 */
@Immutable
data class ParleyPalette(
    val style: ThemeStyle,
    val isDark: Boolean,
    val bgTop: Color,
    val bgMid: Color,
    val bgBottom: Color,
    val surface: Color,
    val glassSurface: Color,
    val glassElevated: Color,
    val glassBorder: Color,
    val rule: Color,
    val userBubbleStart: Color,
    val userBubbleEnd: Color,
    val userBubbleText: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val textMuted: Color,
    val accentPrimary: Color,
    val accentSecondary: Color,
    val onAccent: Color,
    val codeBackground: Color,
    val prideGradient: List<Color>,
    val statusSuccess: Color,
    val statusWarning: Color,
    val statusError: Color
)

val LocalParleyPalette = staticCompositionLocalOf { paletteFor(ThemeStyle.STUDIO) }

/** Studio and Daylight: the same drawing, inverted. */
private fun studio(dark: Boolean): ParleyPalette {
    val bg = if (dark) Color(0xFF111110) else Color(0xFFF7F6F3)
    val surface = if (dark) Color(0xFF181816) else Color(0xFFFFFFFF)
    val sunk = if (dark) Color(0xFF0C0C0B) else Color(0xFFEFEEE8)
    val line = if (dark) Color(0xFF2A2A26) else Color(0xFFE2E0D8)
    val rule = if (dark) Color(0xFF3A3A34) else Color(0xFFC9C6BC)
    val fg = if (dark) Color(0xFFF2F1EC) else Color(0xFF16150F)
    val fg2 = if (dark) Color(0xFFA8A69D) else Color(0xFF55534B)
    val fg3 = if (dark) Color(0xFF86847B) else Color(0xFF6D6B62)
    val accent = if (dark) Color(0xFFE2603C) else Color(0xFFB23A1A)
    val onAccent = if (dark) Color(0xFF111110) else Color(0xFFFFFFFF)
    return ParleyPalette(
        style = if (dark) ThemeStyle.STUDIO else ThemeStyle.LIGHT,
        isDark = dark,
        bgTop = bg, bgMid = bg, bgBottom = bg,
        surface = surface,
        glassSurface = surface, glassElevated = surface, glassBorder = line, rule = rule,
        userBubbleStart = sunk, userBubbleEnd = sunk, userBubbleText = fg,
        textPrimary = fg, textSecondary = fg2, textMuted = fg3,
        accentPrimary = accent, accentSecondary = accent, onAccent = onAccent,
        codeBackground = sunk,
        prideGradient = listOf(accent, accent),
        statusSuccess = if (dark) Color(0xFF6FAE83) else Color(0xFF2F6B45),
        statusWarning = if (dark) Color(0xFFC9A227) else Color(0xFF7A5C00),
        statusError = if (dark) Color(0xFFE0806F) else Color(0xFFA32E21)
    )
}

fun paletteFor(style: ThemeStyle, systemDark: Boolean = false): ParleyPalette = when (style) {
    ThemeStyle.STUDIO -> studio(true)
    ThemeStyle.LIGHT -> studio(false)
    ThemeStyle.SYSTEM -> studio(systemDark)

    // The palette Parley shipped before Studio, kept intact for anyone who
    // prefers it. Light only; it never had a dark variant.
    ThemeStyle.CLASSIC -> ParleyPalette(
        style = ThemeStyle.CLASSIC, isDark = false,
        bgTop = Color(0xFFF1F3F7), bgMid = Color(0xFFF1F3F7), bgBottom = Color(0xFFF1F3F7),
        surface = Color(0xFFFFFFFF),
        glassSurface = Color(0xFFFFFFFF), glassElevated = Color(0xFFFFFFFF),
        glassBorder = Color(0xFFD6DCE7), rule = Color(0xFFC3CBDB),
        userBubbleStart = Color(0xFFFFFFFF), userBubbleEnd = Color(0xFFFFFFFF),
        userBubbleText = Color(0xFF141A26),
        textPrimary = Color(0xFF141A26), textSecondary = Color(0xFF434E66),
        textMuted = Color(0xFF5E6A83),
        accentPrimary = Color(0xFF3347D9), accentSecondary = Color(0xFF3347D9),
        onAccent = Color(0xFFFFFFFF),
        codeBackground = Color(0xFFE7EBF2),
        prideGradient = listOf(Color(0xFF3347D9), Color(0xFF3347D9)),
        statusSuccess = Color(0xFF17794F), statusWarning = Color(0xFF7A5C00),
        statusError = Color(0xFFB02A2A)
    )

    // Warm cream reading layout with a serif wordmark and a terracotta accent.
    ThemeStyle.CLAUDE -> {
        val dark = systemDark
        val bg = if (dark) Color(0xFF262624) else Color(0xFFFAF9F5)
        val surface = if (dark) Color(0xFF30302E) else Color(0xFFFFFFFF)
        val elevated = if (dark) Color(0xFF383836) else Color(0xFFFFFFFF)
        val line = if (dark) Color(0xFF46463F) else Color(0xFFE6E2D6)
        val sunk = if (dark) Color(0xFF3A3936) else Color(0xFFF0EEE6)
        val fg = if (dark) Color(0xFFF5F4EF) else Color(0xFF1F1E1B)
        val fg2 = if (dark) Color(0xFFB7B4AA) else Color(0xFF57544D)
        val fg3 = if (dark) Color(0xFF948F84) else Color(0xFF716C62)
        val accent = if (dark) Color(0xFFD97757) else Color(0xFFC96442)
        ParleyPalette(
            style = ThemeStyle.CLAUDE, isDark = dark,
            bgTop = bg, bgMid = bg, bgBottom = bg,
            surface = surface,
            glassSurface = surface, glassElevated = elevated, glassBorder = line,
            rule = if (dark) Color(0xFF5A5A52) else Color(0xFFD9D4C6),
            userBubbleStart = sunk, userBubbleEnd = sunk, userBubbleText = fg,
            textPrimary = fg, textSecondary = fg2, textMuted = fg3,
            accentPrimary = accent, accentSecondary = accent,
            onAccent = if (dark) Color(0xFF1F1E1B) else Color(0xFFFFFFFF),
            codeBackground = if (dark) Color(0xFF1F1E1D) else Color(0xFFF0EEE6),
            prideGradient = listOf(accent, accent),
            statusSuccess = if (dark) Color(0xFF7FBF8F) else Color(0xFF3F7D52),
            statusWarning = if (dark) Color(0xFFE5B96B) else Color(0xFF8A6420),
            statusError = if (dark) Color(0xFFF0866B) else Color(0xFFB23A2A)
        )
    }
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
            secondary = palette.accentPrimary,
            tertiary = palette.accentPrimary,
            background = palette.bgMid,
            surface = palette.surface,
            surfaceVariant = palette.codeBackground,
            surfaceTint = Color.Transparent,
            outline = palette.glassBorder,
            primaryContainer = palette.codeBackground,
            onPrimaryContainer = palette.textPrimary,
            secondaryContainer = palette.codeBackground,
            onSecondaryContainer = palette.textPrimary,
            tertiaryContainer = palette.codeBackground,
            onTertiaryContainer = palette.textPrimary,
            onPrimary = palette.onAccent,
            onSecondary = palette.onAccent,
            onTertiary = palette.onAccent,
            onBackground = palette.textPrimary,
            onSurface = palette.textPrimary,
            onSurfaceVariant = palette.textSecondary,
            outlineVariant = palette.glassBorder,
            inverseSurface = palette.textPrimary,
            inverseOnSurface = palette.glassElevated,
            inversePrimary = palette.accentPrimary,
            error = palette.statusError,
            onError = palette.onAccent,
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
            secondary = palette.accentPrimary,
            tertiary = palette.accentPrimary,
            background = palette.bgMid,
            surface = palette.surface,
            surfaceVariant = palette.codeBackground,
            surfaceTint = Color.Transparent,
            outline = palette.glassBorder,
            primaryContainer = palette.codeBackground,
            onPrimaryContainer = palette.textPrimary,
            secondaryContainer = palette.codeBackground,
            onSecondaryContainer = palette.textPrimary,
            tertiaryContainer = palette.codeBackground,
            onTertiaryContainer = palette.textPrimary,
            onPrimary = palette.onAccent,
            onSecondary = palette.onAccent,
            onTertiary = palette.onAccent,
            onBackground = palette.textPrimary,
            onSurface = palette.textPrimary,
            onSurfaceVariant = palette.textSecondary,
            outlineVariant = palette.glassBorder,
            inverseSurface = palette.textPrimary,
            inverseOnSurface = palette.glassElevated,
            inversePrimary = palette.accentPrimary,
            error = palette.statusError,
            onError = palette.onAccent,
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

/** A flat card: one surface, one hairline, no blur and no highlight. */
fun Modifier.parleySurface(
    palette: ParleyPalette,
    shape: Shape = RoundedCornerShape(8.dp),
    elevated: Boolean = false,
    borderWidth: Dp = 1.dp
): Modifier {
    val fillColor = if (elevated) palette.glassElevated else palette.glassSurface
    return this.clip(shape).background(fillColor, shape)
        .border(BorderStroke(borderWidth, palette.glassBorder), shape)
}
