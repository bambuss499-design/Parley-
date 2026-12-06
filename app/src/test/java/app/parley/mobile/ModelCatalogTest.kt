package app.parley.mobile

import app.parley.mobile.model.BuiltInPersonalities
import app.parley.mobile.model.CuratedModels
import app.parley.mobile.model.ThemeStyle
import app.parley.mobile.ui.theme.paletteFor
import org.junit.Assert.assertEquals
import androidx.compose.ui.graphics.Color
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ModelCatalogTest {
    @Test
    fun curatedModelsIncludeVisionAndMidRangeFriendlyOptions() {
        assertTrue(CuratedModels.presets.any { it.supportsVision })
        assertTrue(CuratedModels.presets.all { it.modelUrl.startsWith("https://huggingface.co/") })
        assertTrue(CuratedModels.presets.all { !it.supportsVision || !it.mmprojUrl.isNullOrBlank() })
        assertTrue(CuratedModels.presets.any { it.totalApproxMb <= 1650L })
    }

    @Test
    fun builtInPersonalitiesHaveValidSamplingAndVoiceProfiles() {
        assertTrue(BuiltInPersonalities.presets.size >= 5)
        BuiltInPersonalities.presets.forEach { preset ->
            assertTrue(preset.systemPrompt.isNotBlank())
            assertTrue(preset.temperature in 0.1f..1.5f)
            assertTrue(preset.ttsPitch in 0.6f..1.5f)
            assertTrue(preset.ttsRate in 0.6f..1.5f)
            assertTrue(preset.isBuiltIn)
        }
    }

    @Test
    fun allThemeStylesResolvePalettesWithOneAccent() {
        ThemeStyle.entries.forEach { style ->
            val palette = paletteFor(style)
            assertTrue(palette.prideGradient.all { it == palette.accentPrimary })
            assertFalse(palette.style.label.isBlank())
        }
        assertEquals(Color(0xFF3347D9), paletteFor(ThemeStyle.LIGHT).accentPrimary)
        assertEquals(Color(0xFF8392FF), paletteFor(ThemeStyle.DARK).accentPrimary)
        val light = paletteFor(ThemeStyle.LIGHT)
        val dark = paletteFor(ThemeStyle.DARK)
        assertEquals(Color(0xFFF1F3F7), light.bgMid)
        assertEquals(Color(0xFFFFFFFF), light.glassSurface)
        assertEquals(Color(0xFFE7EBF2), light.codeBackground)
        assertEquals(Color(0xFFD6DCE7), light.glassBorder)
        assertEquals(Color(0xFF141A26), light.textPrimary)
        assertEquals(Color(0xFF434E66), light.textSecondary)
        assertEquals(Color(0xFF17794F), light.statusSuccess)
        assertEquals(Color(0xFFB02A2A), light.statusError)
        assertEquals(Color(0xFF0E121A), dark.bgMid)
        assertEquals(Color(0xFF141924), dark.glassSurface)
        assertEquals(Color(0xFF1B2131), dark.codeBackground)
        assertEquals(Color(0xFF283044), dark.glassBorder)
        assertEquals(Color(0xFFE8ECF5), dark.textPrimary)
        assertEquals(Color(0xFFB0BAD0), dark.textSecondary)
        assertEquals(Color(0xFF4CC38A), dark.statusSuccess)
        assertEquals(Color(0xFFF0707A), dark.statusError)
        assertTrue(paletteFor(ThemeStyle.SYSTEM, systemDark = true).isDark)
        assertFalse(paletteFor(ThemeStyle.SYSTEM, systemDark = false).isDark)
    }
}
