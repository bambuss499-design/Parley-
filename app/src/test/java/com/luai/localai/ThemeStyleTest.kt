package com.luai.localai

import com.luai.localai.model.ThemeStyle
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
