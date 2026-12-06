package app.parley.calls

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Encrypts small pairing secrets under a non-exportable Android Keystore key.
 * Backups are disabled in the application manifest. Never log inputs or errors
 * containing secret material. A failed read must not be treated as a pairing. */
class SecureStore(context: Context) {
    private val preferences = context.getSharedPreferences("paired_secrets", Context.MODE_PRIVATE)
    private val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    private val alias = "app.parley.calls.pairing.v1"

    @Synchronized private fun key(create: Boolean): SecretKey? {
        (keyStore.getKey(alias, null) as? SecretKey)?.let { return it }
        if (!create) return null
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build())
        return generator.generateKey()
    }

    @Synchronized fun put(name: String, secret: ByteArray) {
        require(name.matches(Regex("[a-z0-9_-]{1,48}")))
        require(secret.size in 1..4096)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, requireNotNull(key(true)))
        cipher.updateAAD(name.toByteArray(Charsets.UTF_8))
        val blob = cipher.iv + cipher.doFinal(secret)
        check(preferences.edit().putString(name, Base64.encodeToString(blob, Base64.NO_WRAP)).commit()) { "Could not save encrypted pairing data." }
    }

    @Synchronized fun get(name: String): ByteArray? {
        require(name.matches(Regex("[a-z0-9_-]{1,48}")))
        val encoded = preferences.getString(name, null) ?: return null
        val blob = Base64.decode(encoded, Base64.NO_WRAP)
        require(blob.size in 29..4124) { "Invalid encrypted pairing data." }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, requireNotNull(key(false)) { "Pairing key is unavailable." }, GCMParameterSpec(128, blob.copyOfRange(0, 12)))
        cipher.updateAAD(name.toByteArray(Charsets.UTF_8))
        return cipher.doFinal(blob, 12, blob.size - 12)
    }

    @Synchronized fun clear() {
        check(preferences.edit().clear().commit()) { "Could not remove encrypted pairing data." }
        if (keyStore.containsAlias(alias)) keyStore.deleteEntry(alias)
    }
}
