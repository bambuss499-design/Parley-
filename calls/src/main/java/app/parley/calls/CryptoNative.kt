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
    @JvmStatic external fun destroy(handle: Long)
}
