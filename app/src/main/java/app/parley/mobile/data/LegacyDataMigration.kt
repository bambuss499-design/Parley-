package app.parley.mobile.data

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import java.io.File
import java.nio.file.Files
import java.util.UUID

/** Copies data within the existing application sandbox without deleting the source. */
object LegacyDataMigration {
    fun migrate(context: Context) {
        val oldDatabase = context.getDatabasePath("luai_local.db")
        val newDatabase = context.getDatabasePath("parley.db")
        if (oldDatabase.exists() && !newDatabase.exists()) {
            newDatabase.parentFile?.mkdirs()
            val temporary = File(newDatabase.parentFile, ".migration-${UUID.randomUUID()}.db")
            try {
                SQLiteDatabase.openDatabase(oldDatabase.path, null, SQLiteDatabase.OPEN_READONLY).use { old ->
                    // SQLite makes a consistent snapshot including committed WAL frames.
                    old.execSQL("VACUUM INTO ?", arrayOf(temporary.absolutePath))
                }
                SQLiteDatabase.openDatabase(temporary.path, null, SQLiteDatabase.OPEN_READONLY).use { copy ->
                    copy.rawQuery("PRAGMA integrity_check", null).use { cursor ->
                        check(cursor.moveToFirst() && cursor.getString(0) == "ok") {
                            "The copied chat database failed its integrity check. Keep the original app data and retry."
                        }
                    }
                }
                installIfAbsent(temporary, newDatabase)
            } finally {
                temporary.delete()
            }
        }

        val preferencesDir = File(context.filesDir, "datastore")
        val previousPreferences = File(preferencesDir, "luai_prefs.preferences_pb")
        val currentPreferences = File(preferencesDir, "parley_prefs.preferences_pb")
        if (previousPreferences.exists() && !currentPreferences.exists()) {
            check(preferencesDir.isDirectory || preferencesDir.mkdirs()) { "Cannot create the settings folder." }
            val temporary = File(preferencesDir, ".migration-${UUID.randomUUID()}.prefs")
            try {
                previousPreferences.copyTo(temporary, overwrite = false)
                installIfAbsent(temporary, currentPreferences)
            } finally {
                temporary.delete()
            }
        }
    }

    private fun installIfAbsent(source: File, target: File) {
        try {
            // Both files are in the same private directory; a hard link creates
            // the target atomically and does not replace a concurrently created file.
            Files.createLink(target.toPath(), source.toPath())
        } catch (e: java.nio.file.FileAlreadyExistsException) {
            // A completed migration or a new database always wins.
        }
    }
}
