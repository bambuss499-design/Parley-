package app.parley.mobile.data

import android.content.Context
import android.content.ContextWrapper
import android.database.sqlite.SQLiteDatabase
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class LegacyDataMigrationTest {
    private lateinit var root: File
    private lateinit var context: Context

    @Before fun setUp() {
        val app = ApplicationProvider.getApplicationContext<Context>()
        root = File(app.cacheDir, "migration-test-${UUID.randomUUID()}").apply { mkdirs() }
        context = object : ContextWrapper(app) {
            override fun getDatabasePath(name: String): File = File(File(root, "databases").apply { mkdirs() }, name)
            override fun getFilesDir(): File = File(root, "files").apply { mkdirs() }
        }
    }

    @After fun tearDown() { root.deleteRecursively() }

    @Test fun copiesCommittedWalAndPreferencesWithoutOverwriting() {
        val source = context.getDatabasePath("luai_local.db")
        val old = SQLiteDatabase.openOrCreateDatabase(source, null)
        old.enableWriteAheadLogging()
        old.execSQL("CREATE TABLE messages (body TEXT NOT NULL)")
        old.execSQL("INSERT INTO messages VALUES ('kept')")
        val prefs = File(context.filesDir, "datastore/luai_prefs.preferences_pb")
        prefs.parentFile!!.mkdirs()
        prefs.writeText("settings bytes")

        LegacyDataMigration.migrate(context)
        val newDatabase = context.getDatabasePath("parley.db")
        assertTrue(source.exists())
        SQLiteDatabase.openDatabase(newDatabase.path, null, SQLiteDatabase.OPEN_READWRITE).use { copy ->
            copy.rawQuery("SELECT body FROM messages", null).use { cursor ->
                assertTrue(cursor.moveToFirst()); assertEquals("kept", cursor.getString(0))
            }
            copy.execSQL("INSERT INTO messages VALUES ('new')")
        }
        val newPrefs = File(context.filesDir, "datastore/parley_prefs.preferences_pb")
        assertEquals("settings bytes", newPrefs.readText())
        newPrefs.writeText("updated")
        LegacyDataMigration.migrate(context)
        assertEquals("updated", newPrefs.readText())
        SQLiteDatabase.openDatabase(newDatabase.path, null, SQLiteDatabase.OPEN_READONLY).use { copy ->
            copy.rawQuery("SELECT count(*) FROM messages", null).use { cursor ->
                assertTrue(cursor.moveToFirst()); assertEquals(2, cursor.getInt(0))
            }
        }
        old.close()
    }

    @Test fun corruptSourceDoesNotCreateDestination() {
        val source = context.getDatabasePath("luai_local.db")
        source.writeText("not a sqlite database")
        var failed = false
        try {
            LegacyDataMigration.migrate(context)
        } catch (_: Exception) {
            failed = true
        }
        assertTrue(failed)
        assertEquals("not a sqlite database", source.readText())
        assertFalse(context.getDatabasePath("parley.db").exists())
    }

    @Test fun freshInstallDoesNotCreateFiles() {
        LegacyDataMigration.migrate(context)
        assertFalse(context.getDatabasePath("parley.db").exists())
        assertFalse(File(context.filesDir, "datastore/parley_prefs.preferences_pb").exists())
    }
}
