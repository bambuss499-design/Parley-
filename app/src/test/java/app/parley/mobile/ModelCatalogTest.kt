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
        assertTrue(paletteFor(ThemeStyle.SYSTEM, systemDark = true).isDark)
        assertFalse(paletteFor(ThemeStyle.SYSTEM, systemDark = false).isDark)
    }
}
