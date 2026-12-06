package app.parley.mobile

import app.parley.mobile.engine.ThinkingParser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ThinkingParserTest {
    @Test
    fun parsesPlainTextWithoutThinkTags() {
        val parsed = ThinkingParser.parse("  Hello from local model!")
        assertEquals("", parsed.thinking)
        assertEquals("Hello from local model!", parsed.visibleAnswer)
        assertFalse(parsed.isCurrentlyThinking)
    }

    @Test
    fun parsesInProgressThinking() {
        val parsed = ThinkingParser.parse("<think>Comparing Galaxy A56 RAM budget")
        assertEquals("Comparing Galaxy A56 RAM budget", parsed.thinking)
        assertEquals("", parsed.visibleAnswer)
        assertTrue(parsed.isCurrentlyThinking)
    }

    @Test
    fun parsesCompletedThinkingAndAnswer() {
        val parsed = ThinkingParser.parse(
            "<think>Step 1: check pixels.</think>\n\nIt is a glossy cyan sphere."
        )
        assertEquals("Step 1: check pixels.", parsed.thinking)
        assertEquals("It is a glossy cyan sphere.", parsed.visibleAnswer)
        assertFalse(parsed.isCurrentlyThinking)
    }

    @Test
    fun sanitizeForSpeechStripsThinkingAndMarkdown() {
        val raw = "<think>Internal draft</think>**Bold answer** with `inline` and ```kotlin\nval x = 1\n```"
        val spoken = ThinkingParser.sanitizeForSpeech(raw)
        assertEquals("Bold answer with inline and Code snippet omitted.", spoken)
    }
}
