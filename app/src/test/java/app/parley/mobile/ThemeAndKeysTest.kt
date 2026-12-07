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
        assertEquals(ThemeStyle.DARK, ThemeStyle.fromId("chatgpt_noir"))
        assertEquals(ThemeStyle.SYSTEM, ThemeStyle.fromId("unknown"))
    }
}
