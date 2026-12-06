package app.parley.calls

/** Unconnected cryptographic primitives. The app must not enable pairing
 * until transport, attempt limits, explicit fingerprint confirmation, secure
 * persistence, and reconnect replay protection are implemented. */
object CryptoNative {
    init { System.loadLibrary("parley_calls_crypto") }
    @JvmStatic external fun start(code: String, room: ByteArray, desktop: Boolean): Long
    @JvmStatic external fun outbound(handle: Long): ByteArray?
    @JvmStatic external fun finish(handle: Long, message: ByteArray): Boolean
    @JvmStatic external fun confirmation(handle: Long): ByteArray?
    @JvmStatic external fun verify(handle: Long, proof: ByteArray): Boolean
    @JvmStatic external fun fingerprint(handle: Long): String?
    // Persist only after the user compares and approves both fingerprints.
    @JvmStatic external fun exportSecret(handle: Long): ByteArray?
    @JvmStatic external fun restore(room: ByteArray, secret: ByteArray, desktop: Boolean): Long
    @JvmStatic external fun beginReconnect(handle: Long): ByteArray?
    @JvmStatic external fun answerReconnect(handle: Long, challenge: ByteArray): ByteArray?
    @JvmStatic external fun finishInitiator(handle: Long, response: ByteArray): ByteArray?
    @JvmStatic external fun finishResponder(handle: Long, proof: ByteArray): Boolean
    @JvmStatic external fun encrypt(handle: Long, plaintext: ByteArray): ByteArray?
    @JvmStatic external fun decrypt(handle: Long, frame: ByteArray): ByteArray?
    @JvmStatic external fun destroy(handle: Long)
}
