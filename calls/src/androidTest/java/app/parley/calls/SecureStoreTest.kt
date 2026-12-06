package app.parley.calls

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import android.content.Context
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SecureStoreTest {
    @Test fun storesAuthenticatedCiphertextAndUnpairs() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val store = SecureStore(context)
        store.clear()
        val secret = "sample secret not to be stored in plain text".toByteArray()
        try {
            store.put("peer_key", secret)
            assertArrayEquals(secret, store.get("peer_key"))
            val persisted = context.getSharedPreferences("paired_secrets", Context.MODE_PRIVATE).getString("peer_key", "")!!
            assertFalse(persisted.contains("sample secret"))
            context.getSharedPreferences("paired_secrets", Context.MODE_PRIVATE).edit().putString("other_key", persisted).commit()
            assertThrows(Exception::class.java) { store.get("other_key") }
            store.clear()
            assertNull(store.get("peer_key"))
        } finally { store.clear() }
    }
}
