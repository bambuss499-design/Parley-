package app.parley.calls

import org.junit.Assert.*
import org.junit.Test

class PairInviteTest {
    @Test fun acceptsOnlyACompletePrivateLanInvitation() {
        val room = "a".repeat(64)
        val input = "parleycalls://pair?code=ABCDEFGH&room=$room&lan=ws%3A%2F%2F192.168.1.2%3A47822"
        assertEquals(PairInvite("ABCDEFGH", room, "ws://192.168.1.2:47822"), parsePairInvite(input))
        assertNull(parsePairInvite(input + "&code=ABCDEFGH"))
        assertNull(parsePairInvite(input.replace("192.168.1.2", "8.8.8.8")))
        assertNull(parsePairInvite(input.replace("ABCDEFGH", "INVALID0")))
        assertNull(parsePairInvite(input.replace("parleycalls:", "https:")))
    }
}
