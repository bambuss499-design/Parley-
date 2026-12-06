package app.parley.calls

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class CryptoNativeTest {
    @Test fun pairingRequiresBothConfirmations() {
        val room = ByteArray(32) { it.toByte() }
        val desktop = CryptoNative.start("ABCDEFGH", room, true)
        val phone = CryptoNative.start("ABCDEFGH", room, false)
        assertTrue(desktop != 0L && phone != 0L)
        try {
            val desktopMessage = requireNotNull(CryptoNative.outbound(desktop))
            val phoneMessage = requireNotNull(CryptoNative.outbound(phone))
            assertTrue(CryptoNative.finish(desktop, phoneMessage))
            assertTrue(CryptoNative.finish(phone, desktopMessage))
            assertNull(CryptoNative.fingerprint(desktop))
            val desktopProof = requireNotNull(CryptoNative.confirmation(desktop))
            val phoneProof = requireNotNull(CryptoNative.confirmation(phone))
            assertTrue(CryptoNative.verify(desktop, phoneProof))
            assertTrue(CryptoNative.verify(phone, desktopProof))
            assertEquals(CryptoNative.fingerprint(desktop), CryptoNative.fingerprint(phone))
            val saved = requireNotNull(CryptoNative.exportSecret(phone))
            assertEquals(32, saved.size)
            val challenge = requireNotNull(CryptoNative.beginReconnect(phone))
            val answer = requireNotNull(CryptoNative.answerReconnect(desktop, challenge))
            val proof = requireNotNull(CryptoNative.finishInitiator(phone, answer))
            assertTrue(CryptoNative.finishResponder(desktop, proof))
            val frame = requireNotNull(CryptoNative.encrypt(phone, "hello".toByteArray()))
            assertArrayEquals("hello".toByteArray(), CryptoNative.decrypt(desktop, frame))
            assertNull(CryptoNative.decrypt(desktop, frame))
            saved.fill(0)
        } finally {
            CryptoNative.destroy(desktop)
            CryptoNative.destroy(phone)
        }
    }

    @Test fun wrongCodeFailsConfirmationAndInvalidHandlesFailClosed() {
        val room = ByteArray(32)
        val desktop = CryptoNative.start("ABCDEFGH", room, true)
        val phone = CryptoNative.start("ABCDEFGJ", room, false)
        try {
            val dm = requireNotNull(CryptoNative.outbound(desktop))
            val pm = requireNotNull(CryptoNative.outbound(phone))
            assertTrue(CryptoNative.finish(desktop, pm))
            assertTrue(CryptoNative.finish(phone, dm))
            assertFalse(CryptoNative.verify(desktop, requireNotNull(CryptoNative.confirmation(phone))))
            assertNull(CryptoNative.fingerprint(desktop))
            assertNull(CryptoNative.outbound(-1))
        } finally {
            CryptoNative.destroy(desktop)
            CryptoNative.destroy(phone)
        }
    }
}
