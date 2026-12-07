package app.parley.calls

import org.junit.Assert.*
import org.junit.Test
import java.net.ConnectException
import java.net.SocketTimeoutException

class ConnectionFailureTest {
    @Test fun explainsLanFailuresWithoutLeakingExceptionDetails() {
        val refused = connectionFailureHint(ConnectException("private-secret"), null)
        assertTrue(refused.contains("Wi-Fi"))
        assertFalse(refused.contains("private-secret"))
        assertTrue(connectionFailureHint(SocketTimeoutException(), null).contains("47822"))
        assertTrue(connectionFailureHint(Exception(), 403).contains("fresh QR"))
        assertTrue(connectionFailureHint(Exception(), null, "192.168.56.1").contains("VirtualBox"))
    }
}
