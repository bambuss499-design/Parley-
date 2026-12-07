package app.parley.calls

import org.junit.Assert.*
import org.junit.Test

class AutopilotRequestTest {
    @Test fun validatesHardLimitsAndUtf8Size() {
        assertTrue(validAutopilotRequest("chat", true, "continue", 40, 120, 3))
        assertTrue(validAutopilotRequest("chat", false, "", 0, 0, 0))
        assertFalse(validAutopilotRequest("", false, "", 0, 0, 0))
        assertFalse(validAutopilotRequest("chat", true, " ", 1, 1, 1))
        assertFalse(validAutopilotRequest("chat", true, "continue", 41, 120, 3))
        assertFalse(validAutopilotRequest("chat", true, "continue", 40, 121, 3))
        assertFalse(validAutopilotRequest("chat", true, "continue", 40, 120, 4))
        assertFalse(validAutopilotRequest("chat", true, "😀".repeat(1001), 1, 1, 1))
    }
}
