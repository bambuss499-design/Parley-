package app.parley.mobile

import app.parley.mobile.model.BuiltInPersonalities
import app.parley.mobile.model.CuratedModels
import app.parley.mobile.model.ThemeStyle
import app.parley.mobile.ui.theme.paletteFor
import androidx.compose.ui.graphics.Color
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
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
    fun parleyBotIsAFeatureNotAStandingPreset() {
        // Off by default: the list the picker shows must not contain it, and the
        // standing presets must be untouched so the default persona never moves.
        assertFalse(BuiltInPersonalities.presets.any { it.id == "parley-bot" })
        assertFalse(BuiltInPersonalities.visiblePresets(false).any { it.id == "parley-bot" })
        assertEquals(
            BuiltInPersonalities.presets,
            BuiltInPersonalities.visiblePresets(false)
        )

        // On: it is appended, not inserted, so it never becomes the default.
        val visible = BuiltInPersonalities.visiblePresets(true)
        assertTrue(visible.any { it.id == "parley-bot" })
        assertEquals(visible.last().id, "parley-bot")
        assertEquals(BuiltInPersonalities.defaultPreset().id, "unrestricted")
    }

    @Test
    fun allThemeStylesResolvePalettesWithOneAccent() {
        // Whatever the theme, the preview swatch and every accent-derived field
        // must agree: one accent per palette, never a gradient.
        ThemeStyle.entries.forEach { style ->
            val palette = paletteFor(style)
            assertTrue(palette.prideGradient.all { it == palette.accentPrimary })
            assertTrue(palette.accentSecondary == palette.accentPrimary)
            // SYSTEM resolves to one of the two Studio cuts, everything else
            // keeps its own identity so the settings grid can label it.
            if (style != ThemeStyle.SYSTEM) assertEquals(style, palette.style)
            assertTrue(palette.style.label.isNotBlank())
        }
    }

    @Test
    fun studioIsInkOnDarkAndDaylightIsTheSameDrawingOnPaper() {
        val dark = paletteFor(ThemeStyle.STUDIO)
        val light = paletteFor(ThemeStyle.LIGHT)

        assertTrue(dark.isDark)
        assertFalse(light.isDark)

        assertEquals(Color(0xFF111110), dark.bgMid)
        assertEquals(Color(0xFF181816), dark.surface)
        assertEquals(Color(0xFF2A2A26), dark.glassBorder)
        assertEquals(Color(0xFFF2F1EC), dark.textPrimary)
        assertEquals(Color(0xFFA8A69D), dark.textSecondary)
        assertEquals(Color(0xFFE2603C), dark.accentPrimary)

        assertEquals(Color(0xFFF7F6F3), light.bgMid)
        assertEquals(Color(0xFFFFFFFF), light.surface)
        assertEquals(Color(0xFFE2E0D8), light.glassBorder)
        assertEquals(Color(0xFF16150F), light.textPrimary)
        assertEquals(Color(0xFF55534B), light.textSecondary)
        assertEquals(Color(0xFFB23A1A), light.accentPrimary)

        // Both cuts share one reading order and one accent family; only the ink
        // is inverted. The old blue must not survive anywhere.
        assertNotEquals(dark.accentPrimary, light.accentPrimary)
        assertNotEquals(Color(0xFF3347D9), dark.accentPrimary)
        assertNotEquals(Color(0xFF3347D9), light.accentPrimary)
    }

    @Test
    fun classicKeepsThePalettePeopleHadBeforeStudio() {
        val classic = paletteFor(ThemeStyle.CLASSIC)
        assertEquals(Color(0xFF3347D9), classic.accentPrimary)
        assertEquals(Color(0xFFF1F3F7), classic.bgMid)
        assertEquals(Color(0xFF141A26), classic.textPrimary)
        assertEquals(Color(0xFF434E66), classic.textSecondary)
        assertEquals(Color(0xFF17794F), classic.statusSuccess)
        assertEquals(Color(0xFFB02A2A), classic.statusError)
    }

    @Test
    fun systemFollowsTheDevice() {
        assertTrue(paletteFor(ThemeStyle.SYSTEM, systemDark = true).isDark)
        assertFalse(paletteFor(ThemeStyle.SYSTEM, systemDark = false).isDark)
    }
}
