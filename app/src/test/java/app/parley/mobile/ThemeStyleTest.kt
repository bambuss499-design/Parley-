package app.parley.mobile

import app.parley.mobile.model.ThemeStyle
import androidx.compose.ui.graphics.Color
import app.parley.mobile.ui.theme.paletteFor
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ThemeStyleTest {
    @Test
    fun mapsLegacyValuesWithoutDroppingSettings() {
        // The pre-Studio light palettes were graphite and blue: that is Classic,
        // so those users keep the exact pixels they had. Matches desktop, which
        // resolves aero_prism to classic too.
        for (legacy in listOf("aero_prism", "progress_pride", "trans_aurora", "claude_warm")) {
            assertEquals(legacy, ThemeStyle.CLASSIC, ThemeStyle.fromId(legacy))
        }
        assertEquals(ThemeStyle.LIGHT, ThemeStyle.fromId("light"))
        assertEquals(ThemeStyle.CLAUDE, ThemeStyle.fromId("claude"))
        assertEquals(ThemeStyle.CLASSIC, ThemeStyle.fromId("classic"))
        // Every former dark palette becomes Studio, the new default.
        for (legacy in listOf("dark", "chatgpt_noir", "bi_twilight", "nonbinary_solar")) {
            assertEquals(legacy, ThemeStyle.STUDIO, ThemeStyle.fromId(legacy))
        }
        // Unknown and missing values fall back to Studio rather than an unstyled root.
        assertEquals(ThemeStyle.STUDIO, ThemeStyle.fromId(null))
        assertEquals(ThemeStyle.STUDIO, ThemeStyle.fromId("unknown"))
    }

    @Test
    fun everyThemeIdRoundTrips() {
        for (style in ThemeStyle.entries) assertEquals(style, ThemeStyle.fromId(style.id))
    }

    @Test
    fun studioIsInkAndPaperWithOneSignalColour() {
        val studio = paletteFor(ThemeStyle.STUDIO)
        assertTrue("Studio is dark", studio.isDark)
        assertEquals(Color(0xFF111110), studio.bgMid)
        // The gradient-era fields are flat: both ends are the same colour.
        assertEquals(studio.bgTop, studio.bgBottom)
        assertEquals(studio.userBubbleStart, studio.userBubbleEnd)
        assertEquals(1, studio.prideGradient.distinct().size)
        // The accent is the signal orange, and it is not the old blue.
        assertEquals(Color(0xFFE2603C), studio.accentPrimary)
        assertNotEquals(Color(0xFF3347D9), studio.accentPrimary)
    }

    @Test
    fun daylightIsTheSameDrawingOnPaper() {
        val daylight = paletteFor(ThemeStyle.LIGHT)
        assertTrue(!daylight.isDark)
        assertEquals(Color(0xFFF7F6F3), daylight.bgMid)
        assertEquals(Color(0xFFB23A1A), daylight.accentPrimary)
        assertEquals(daylight.userBubbleStart, daylight.userBubbleEnd)
    }

    @Test
    fun classicKeepsTheOriginalBlueAndGraphite() {
        val classic = paletteFor(ThemeStyle.CLASSIC)
        assertEquals(Color(0xFF3347D9), classic.accentPrimary)
        assertEquals(Color(0xFFF1F3F7), classic.bgMid)
    }

    @Test
    fun systemFollowsTheDevice() {
        assertTrue(paletteFor(ThemeStyle.SYSTEM, systemDark = true).isDark)
        assertTrue(!paletteFor(ThemeStyle.SYSTEM, systemDark = false).isDark)
    }
}
