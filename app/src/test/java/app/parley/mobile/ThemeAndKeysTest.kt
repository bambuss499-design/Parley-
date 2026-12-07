package app.parley.mobile

import app.parley.mobile.model.ThemeStyle
import app.parley.mobile.ui.theme.paletteFor
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ThemeAndKeysTest {
    @Test fun claudeThemeIsWarmLightAndDarkRespectsSystem() {
        val light = paletteFor(ThemeStyle.CLAUDE, systemDark = false)
        val dark = paletteFor(ThemeStyle.CLAUDE, systemDark = true)
        assertNotEquals(light.bgMid, dark.bgMid)
        assertTrue(light.isDark.not())
        assertTrue(dark.isDark)
        assertNotEquals(light.accentPrimary, dark.accentPrimary)
    }

    @Test fun existingThemeIdsKeepWorking() {
        assertEquals(ThemeStyle.CLAUDE, ThemeStyle.fromId("claude"))
        assertEquals(ThemeStyle.LIGHT, ThemeStyle.fromId("light"))
        assertEquals(ThemeStyle.DARK, ThemeStyle.fromId("chatgpt_noir"))
        assertEquals(ThemeStyle.SYSTEM, ThemeStyle.fromId("unknown"))
    }
}
