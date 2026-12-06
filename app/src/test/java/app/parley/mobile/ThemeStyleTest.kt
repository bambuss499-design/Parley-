package app.parley.mobile

import app.parley.mobile.model.ThemeStyle
import org.junit.Assert.assertEquals
import org.junit.Test

class ThemeStyleTest {
    @Test fun mapsLegacyValuesWithoutDroppingSettings() {
        assertEquals(ThemeStyle.LIGHT, ThemeStyle.fromId("aero_prism"))
        assertEquals(ThemeStyle.DARK, ThemeStyle.fromId("chatgpt_noir"))
        assertEquals(ThemeStyle.SYSTEM, ThemeStyle.fromId(null))
        assertEquals(ThemeStyle.SYSTEM, ThemeStyle.fromId("unknown"))
        for (style in ThemeStyle.entries) assertEquals(style, ThemeStyle.fromId(style.id))
    }
}
