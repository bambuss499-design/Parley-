package app.parley.mobile

import android.app.Application
import app.parley.mobile.data.LegacyDataMigration
import app.parley.mobile.data.ParleyDatabase
import app.parley.mobile.data.ModelDownloader
import app.parley.mobile.data.PreferencesStore
import app.parley.mobile.engine.LocalAiEngine

class ParleyApp : Application() {
    lateinit var database: ParleyDatabase
        private set
    lateinit var preferences: PreferencesStore
        private set
    lateinit var engine: LocalAiEngine
        private set
    lateinit var downloader: ModelDownloader
        private set

    override fun onCreate() {
        super.onCreate()
        LegacyDataMigration.migrate(this)
        database = ParleyDatabase(this)
        preferences = PreferencesStore(this)
        engine = LocalAiEngine(this)
        downloader = ModelDownloader(this, database)
    }

    override fun onTerminate() {
        engine.shutdown()
        super.onTerminate()
    }
}
