package com.luai.localai.ui.theme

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
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.luai.localai.model.ThemeStyle

@Immutable
data class LuaiPalette(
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

val LocalLuaiPalette = staticCompositionLocalOf { paletteFor(ThemeStyle.AERO_PRISM) }

fun paletteFor(style: ThemeStyle): LuaiPalette = when (style) {
    ThemeStyle.AERO_PRISM -> LuaiPalette(
        style = style,
        isDark = false,
        bgTop = Color(0xFFD9F7FF),
        bgMid = Color(0xFFECF8FF),
        bgBottom = Color(0xFFE7FFF4),
        orbBubbleA = Color(0x6638BDF8),
        orbBubbleB = Color(0x5534D399),
        orbBubbleC = Color(0x4DA78BFA),
        glassSurface = Color(0xCCFFFFFF),
        glassElevated = Color(0xEBFFFFFF),
        glassBorder = Color(0xE6FFFFFF),
        userBubbleStart = Color(0xFF0284C7),
        userBubbleEnd = Color(0xFF0EA5E9),
        userBubbleText = Color(0xFFFFFFFF),
        textPrimary = Color(0xFF0A2239),
        textSecondary = Color(0xFF3E607A),
        accentPrimary = Color(0xFF0284C7),
        accentSecondary = Color(0xFF0EA5A4),
        codeBackground = Color(0xFF0F2135),
        prideGradient = listOf(
            Color(0xFFFF5978),
            Color(0xFFFFB703),
            Color(0xFF2ED59B),
            Color(0xFF22B8FF),
            Color(0xFFA855F7)
        ),
        statusSuccess = Color(0xFF059669),
        statusWarning = Color(0xFFD97706),
        statusError = Color(0xFFDC2626)
    )

    ThemeStyle.PROGRESS_PRIDE -> LuaiPalette(
        style = style,
        isDark = false,
        bgTop = Color(0xFFFFEEF4),
        bgMid = Color(0xFFF3F8FF),
        bgBottom = Color(0xFFE9FFF6),
        orbBubbleA = Color(0x52FF6B8B),
        orbBubbleB = Color(0x52FBBF24),
        orbBubbleC = Color(0x5238BDF8),
        glassSurface = Color(0xD1FFFFFF),
        glassElevated = Color(0xF0FFFFFF),
        glassBorder = Color(0xEBFFFFFF),
        userBubbleStart = Color(0xFF7C3AED),
        userBubbleEnd = Color(0xFFEC4899),
        userBubbleText = Color(0xFFFFFFFF),
        textPrimary = Color(0xFF1A162B),
        textSecondary = Color(0xFF564F72),
        accentPrimary = Color(0xFF9333EA),
        accentSecondary = Color(0xFF06B6D4),
        codeBackground = Color(0xFF1D1831),
        prideGradient = listOf(
            Color(0xFFE40303),
            Color(0xFFFF8C00),
            Color(0xFFFFD800),
            Color(0xFF00A859),
            Color(0xFF1E90FF),
            Color(0xFF8B3DFF)
        ),
        statusSuccess = Color(0xFF059669),
        statusWarning = Color(0xFFD97706),
        statusError = Color(0xFFDC2626)
    )

    ThemeStyle.TRANS_AURORA -> LuaiPalette(
        style = style,
        isDark = false,
        bgTop = Color(0xFFD9F3FF),
        bgMid = Color(0xFFFCF8FF),
        bgBottom = Color(0xFFFFE6F1),
        orbBubbleA = Color(0x665BCEFA),
        orbBubbleB = Color(0x5CF5A9B8),
        orbBubbleC = Color(0x88FFFFFF),
        glassSurface = Color(0xD4FFFFFF),
        glassElevated = Color(0xF2FFFFFF),
        glassBorder = Color(0xF0FFFFFF),
        userBubbleStart = Color(0xFF1CA4E8),
        userBubbleEnd = Color(0xFFEC6B9E),
        userBubbleText = Color(0xFFFFFFFF),
        textPrimary = Color(0xFF192438),
        textSecondary = Color(0xFF54637B),
        accentPrimary = Color(0xFF1A9BE0),
        accentSecondary = Color(0xFFE26699),
        codeBackground = Color(0xFF162033),
        prideGradient = listOf(
            Color(0xFF5BCEFA),
            Color(0xFFF5A9B8),
            Color(0xFFFFFFFF),
            Color(0xFFF5A9B8),
            Color(0xFF5BCEFA)
        ),
        statusSuccess = Color(0xFF059669),
        statusWarning = Color(0xFFD97706),
        statusError = Color(0xFFDC2626)
    )

    ThemeStyle.BI_TWILIGHT -> LuaiPalette(
        style = style,
        isDark = true,
        bgTop = Color(0xFF140D2A),
        bgMid = Color(0xFF19133D),
        bgBottom = Color(0xFF0C1838),
        orbBubbleA = Color(0x52D60270),
        orbBubbleB = Color(0x529B4F96),
        orbBubbleC = Color(0x520055CC),
        glassSurface = Color(0x99231B49),
        glassElevated = Color(0xCC2C225B),
        glassBorder = Color(0x45FFFFFF),
        userBubbleStart = Color(0xFFD60270),
        userBubbleEnd = Color(0xFF5B3CE8),
        userBubbleText = Color(0xFFFFFFFF),
        textPrimary = Color(0xFFF6F2FF),
        textSecondary = Color(0xFFC3B8E8),
        accentPrimary = Color(0xFFF472B6),
        accentSecondary = Color(0xFF60A5FA),
        codeBackground = Color(0xFF0B081B),
        prideGradient = listOf(
            Color(0xFFD60270),
            Color(0xFF9B4F96),
            Color(0xFF3B82F6),
            Color(0xFFD60270)
        ),
        statusSuccess = Color(0xFF34D399),
        statusWarning = Color(0xFFFBBF24),
        statusError = Color(0xFFF87171)
    )

    ThemeStyle.NONBINARY_SOLAR -> LuaiPalette(
        style = style,
        isDark = true,
        bgTop = Color(0xFF141122),
        bgMid = Color(0xFF1D1730),
        bgBottom = Color(0xFF12101A),
        orbBubbleA = Color(0x47FCF434),
        orbBubbleB = Color(0x529C59D1),
        orbBubbleC = Color(0x33FFFFFF),
        glassSurface = Color(0xA6241E38),
        glassElevated = Color(0xD42E2646),
        glassBorder = Color(0x40FFFFFF),
        userBubbleStart = Color(0xFF9C59D1),
        userBubbleEnd = Color(0xFF6D28D9),
        userBubbleText = Color(0xFFFFFFFF),
        textPrimary = Color(0xFFFDFBF5),
        textSecondary = Color(0xFFD0C5E6),
        accentPrimary = Color(0xFFFACC15),
        accentSecondary = Color(0xFFC084FC),
        codeBackground = Color(0xFF0C0A14),
        prideGradient = listOf(
            Color(0xFFFCF434),
            Color(0xFFFFFFFF),
            Color(0xFF9C59D1),
            Color(0xFF474759)
        ),
        statusSuccess = Color(0xFF34D399),
        statusWarning = Color(0xFFFACC15),
        statusError = Color(0xFFF87171)
    )

    ThemeStyle.CLAUDE_WARM -> LuaiPalette(
        style = style,
        isDark = false,
        bgTop = Color(0xFFF7F3EC),
        bgMid = Color(0xFFF5EFE6),
        bgBottom = Color(0xFFEEE6DA),
        orbBubbleA = Color(0x38D97757),
        orbBubbleB = Color(0x2E7DD3FC),
        orbBubbleC = Color(0x30C084FC),
        glassSurface = Color(0xE0FBF8F3),
        glassElevated = Color(0xF5FFFDF9),
        glassBorder = Color(0xFFDED3C3),
        userBubbleStart = Color(0xFFC96442),
        userBubbleEnd = Color(0xFFD97757),
        userBubbleText = Color(0xFFFFFFFF),
        textPrimary = Color(0xFF261E18),
        textSecondary = Color(0xFF6F6258),
        accentPrimary = Color(0xFFC96442),
        accentSecondary = Color(0xFF2B7A78),
        codeBackground = Color(0xFF1F1B18),
        prideGradient = listOf(
            Color(0xFFD97757),
            Color(0xFFF59E0B),
            Color(0xFF10B981),
            Color(0xFF38BDF8),
            Color(0xFFA855F7)
        ),
        statusSuccess = Color(0xFF15803D),
        statusWarning = Color(0xFFB45309),
        statusError = Color(0xFFB91C1C)
    )

    ThemeStyle.CHATGPT_NOIR -> LuaiPalette(
        style = style,
        isDark = true,
        bgTop = Color(0xFF0E1116),
        bgMid = Color(0xFF131820),
        bgBottom = Color(0xFF0B0E12),
        orbBubbleA = Color(0x3310A37F),
        orbBubbleB = Color(0x2B38BDF8),
        orbBubbleC = Color(0x2BA855F7),
        glassSurface = Color(0xB81D232E),
        glassElevated = Color(0xE0242B38),
        glassBorder = Color(0x2EFFFFFF),
        userBubbleStart = Color(0xFF10A37F),
        userBubbleEnd = Color(0xFF0E8C6D),
        userBubbleText = Color(0xFFFFFFFF),
        textPrimary = Color(0xFFF1F5F9),
        textSecondary = Color(0xFF9BA8B8),
        accentPrimary = Color(0xFF19C37D),
        accentSecondary = Color(0xFF38BDF8),
        codeBackground = Color(0xFF080A0D),
        prideGradient = listOf(
            Color(0xFF19C37D),
            Color(0xFF38BDF8),
            Color(0xFFA855F7),
            Color(0xFFEC4899),
            Color(0xFFF59E0B)
        ),
        statusSuccess = Color(0xFF19C37D),
        statusWarning = Color(0xFFFBBF24),
        statusError = Color(0xFFF87171)
    )
}

private val LuaiTypography = Typography(
    headlineMedium = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 26.sp,
        lineHeight = 32.sp
    ),
    titleLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 20.sp,
        lineHeight = 26.sp
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        lineHeight = 22.sp
    ),
    bodyLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 15.5.sp,
        lineHeight = 23.sp
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp
    )
)

@Composable
fun LuaiTheme(
    style: ThemeStyle,
    content: @Composable () -> Unit
) {
    val palette = paletteFor(style)
    val colorScheme = if (palette.isDark) {
        darkColorScheme(
            primary = palette.accentPrimary,
            secondary = palette.accentSecondary,
            background = palette.bgMid,
            surface = palette.glassElevated,
            onPrimary = Color.White,
            onBackground = palette.textPrimary,
            onSurface = palette.textPrimary,
            error = palette.statusError
        )
    } else {
        lightColorScheme(
            primary = palette.accentPrimary,
            secondary = palette.accentSecondary,
            background = palette.bgMid,
            surface = palette.glassElevated,
            onPrimary = Color.White,
            onBackground = palette.textPrimary,
            onSurface = palette.textPrimary,
            error = palette.statusError
        )
    }

    CompositionLocalProvider(LocalLuaiPalette provides palette) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = LuaiTypography,
            content = content
        )
    }
}

fun Modifier.frutigerGlass(
    palette: LuaiPalette,
    shape: Shape = RoundedCornerShape(24.dp),
    elevated: Boolean = false,
    prismBorder: Boolean = false,
    borderWidth: Dp = 1.dp
): Modifier {
    val fillColor = if (elevated) palette.glassElevated else palette.glassSurface
    val borderBrush = if (prismBorder) {
        Brush.linearGradient(palette.prideGradient.map { it.copy(alpha = 0.65f) })
    } else {
        Brush.verticalGradient(
            listOf(
                Color.White.copy(alpha = if (palette.isDark) 0.30f else 0.92f),
                palette.glassBorder.copy(alpha = if (palette.isDark) 0.14f else 0.55f)
            )
        )
    }

    return this
        .clip(shape)
        .background(fillColor, shape)
        .drawWithContent {
            // Frutiger Aero upper glass sheen behind foreground content
            drawRect(
                brush = Brush.verticalGradient(
                    colors = listOf(
                        Color.White.copy(alpha = if (palette.isDark) 0.10f else 0.52f),
                        Color.Transparent
                    ),
                    startY = 0f,
                    endY = size.height * 0.44f
                ),
                topLeft = Offset.Zero,
                size = size
            )
            drawContent()
        }
        .border(BorderStroke(borderWidth, borderBrush), shape)
}
