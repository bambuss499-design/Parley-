package app.parley.calls

import org.junit.Assert.*
import org.junit.Test

class TransportAddressTest {
    private val room = "a".repeat(64)
    @Test fun directAllowsOnlyNumericPrivateLanAddresses() {
        assertEquals("ws://192.168.1.5:47822/v1/rooms/$room", directSocketUrl("ws://192.168.1.5:47822", room))
        for (bad in listOf("ws://example.com:47822", "ws://8.8.8.8:47822", "ws://127.0.0.1:47822", "ws://192.168.01.2:47822", "ws://user:pass@10.0.0.1:47822", "ws://10.0.0.1:47822/path", "http://10.0.0.1:47822")) assertNull(directSocketUrl(bad, room))
    }
    @Test fun relayRequiresHttpsAndRejectsCredentialsAndQueries() {
        assertEquals("wss://relay.example/base/v1/rooms/$room", relaySocketUrl("https://relay.example/base/", room))
        for (bad in listOf("http://relay.example", "https://name:password@relay.example", "https://relay.example/?token=secret", "https://relay.example/#x")) assertNull(relaySocketUrl(bad, room))
        assertNull(relaySocketUrl("https://relay.example", "bad"))
        assertFalse(validDeviceId("bad"))
        assertTrue(validDeviceId("f".repeat(32)))
    }
}
