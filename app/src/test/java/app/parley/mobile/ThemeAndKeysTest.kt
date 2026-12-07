package app.parley.mobile

import app.parley.mobile.model.ThemeStyle
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ThemeAndKeysTest {
    @Test fun claudeIsItsOwnMobileTheme() {
        assertEquals(ThemeStyle.CLAUDE, ThemeStyle.fromId("claude"))
        assertTrue(ThemeStyle.entries.count { it.id == "claude" } == 1)
        assertTrue(ThemeStyle.CLAUDE.label.contains("Claude"))
        assertNotEquals(ThemeStyle.LIGHT, ThemeStyle.CLAUDE)
    }

    @Test fun existingThemeIdsKeepWorking() {
        assertEquals(ThemeStyle.LIGHT, ThemeStyle.fromId("light"))
        // Studio replaced Dark, so stored dark palettes resolve to it rather
        // than failing. ThemeStyleTest covers the full legacy table.
        assertEquals(ThemeStyle.STUDIO, ThemeStyle.fromId("chatgpt_noir"))
        // Unknown or missing values fall back to the default, which is Studio,
        // not System: guessing "follow the device" hides a broken setting.
        assertEquals(ThemeStyle.STUDIO, ThemeStyle.fromId("unknown"))
        assertEquals(ThemeStyle.SYSTEM, ThemeStyle.fromId("system"))
    }
}
