package app.parley.calls

import org.junit.Assert.*
import org.junit.Test

class VoiceSessionTest {
    @Test fun splitsAndBoundsSpeech() {
        assertTrue(sentenceChunks(" ").isEmpty())
        assertEquals(listOf("Hello there.", "How are you?"), sentenceChunks("Hello there. How are you?"))
        assertTrue(sentenceChunks("a".repeat(2200)).all { it.length <= 1000 })
        assertEquals(2200, sentenceChunks("a".repeat(2200)).sumOf { it.length })
        val unicode = "a".repeat(999) + "🌍" + "end"
        assertEquals(unicode, sentenceChunks(unicode).joinToString(""))
        assertTrue(sentenceChunks(unicode).none { it.lastOrNull()?.isHighSurrogate() == true })
    }
}
