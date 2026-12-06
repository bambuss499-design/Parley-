package com.luai.localai

import android.app.Application
import com.luai.localai.data.LegacyDataMigration
import com.luai.localai.data.LuaiDatabase
import com.luai.localai.data.ModelDownloader
import com.luai.localai.data.PreferencesStore
import com.luai.localai.engine.LocalAiEngine

class LuaiApp : Application() {
    lateinit var database: LuaiDatabase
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
        database = LuaiDatabase(this)
        preferences = PreferencesStore(this)
        engine = LocalAiEngine(this)
        downloader = ModelDownloader(this, database)
    }

    override fun onTerminate() {
        engine.shutdown()
        super.onTerminate()
    }
}
