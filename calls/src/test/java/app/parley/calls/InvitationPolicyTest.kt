package app.parley.calls

import org.junit.Assert.*
import org.junit.Test

class InvitationPolicyTest {
    @Test fun invitationExpiresAndClockRollbackFailsClosed() {
        assertTrue(invitationIsLive(1000, 1000))
        assertTrue(invitationIsLive(1000, 60_999))
        assertFalse(invitationIsLive(1000, 61_000))
        assertFalse(invitationIsLive(1000, 999))
        assertFalse(invitationIsLive(-1, 0))
    }
}
