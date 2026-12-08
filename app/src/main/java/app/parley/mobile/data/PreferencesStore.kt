package app.parley.mobile.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import app.parley.mobile.model.BuiltInPersonalities
import app.parley.mobile.model.CuratedModels
import app.parley.mobile.model.ThemeStyle
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

private val Context.parleyDataStore: DataStore<Preferences> by preferencesDataStore(name = "parley_prefs")

data class UserSettings(
    val theme: ThemeStyle = ThemeStyle.SYSTEM,
    val activeModelId: String = CuratedModels.presets.first().id,
    val activePersonalityId: String = BuiltInPersonalities.defaultPreset().id,
    val activeConversationId: Long = -1L,
    val contextSize: Int = 4096,
    val threadCount: Int = 4,
    val maxTokens: Int = 768,
    val enableThinking: Boolean = false,
    val voiceAutoContinue: Boolean = true,
    val voiceAutoSpeak: Boolean = true,
    val mechanicalKeys: Boolean = false,
    val spaceTheme: Boolean = false,
    /** Parley Bot is a feature: off by default, listed only while on. */
    val parleyBotEnabled: Boolean = false,
    val particles: Boolean = false,
    val arenaApiEnabled: Boolean = false,
    val arenaApiModel: String = ArenaApiClient.DEFAULT_MODEL,
    val arenaUsePersonality: Boolean = true,
    val hasArenaApiKey: Boolean = false
)

class PreferencesStore(context: Context) {
    private val dataStore = context.applicationContext.parleyDataStore

    val settingsFlow: Flow<UserSettings> = dataStore.data.map { prefs ->
        UserSettings(
            theme = ThemeStyle.fromId(prefs[KEY_THEME]),
            activeModelId = prefs[KEY_ACTIVE_MODEL_ID] ?: CuratedModels.presets.first().id,
            activePersonalityId = prefs[KEY_ACTIVE_PERSONALITY_ID]
                ?: BuiltInPersonalities.defaultPreset().id,
            activeConversationId = prefs[KEY_ACTIVE_CONVERSATION_ID] ?: -1L,
            contextSize = prefs[KEY_CONTEXT_SIZE] ?: 4096,
            threadCount = prefs[KEY_THREAD_COUNT] ?: 4,
            maxTokens = prefs[KEY_MAX_TOKENS] ?: 768,
            enableThinking = prefs[KEY_ENABLE_THINKING] ?: false,
            voiceAutoContinue = prefs[KEY_VOICE_AUTO_CONTINUE] ?: true,
            voiceAutoSpeak = prefs[KEY_VOICE_AUTO_SPEAK] ?: true,
            mechanicalKeys = prefs[KEY_MECHANICAL_KEYS] ?: false,
            spaceTheme = prefs[KEY_SPACE_THEME] ?: false,
            parleyBotEnabled = prefs[KEY_PARLEY_BOT] ?: false,
            particles = prefs[KEY_PARTICLES] ?: false,
            arenaApiEnabled = prefs[KEY_ARENA_ENABLED] ?: false,
            arenaApiModel = prefs[KEY_ARENA_MODEL]?.takeIf { it.isNotBlank() } ?: ArenaApiClient.DEFAULT_MODEL,
            arenaUsePersonality = prefs[KEY_ARENA_PERSONALITY] ?: true,
            hasArenaApiKey = !prefs[KEY_ARENA_KEY].isNullOrBlank()
        )
    }

    suspend fun setTheme(theme: ThemeStyle) {
        dataStore.edit { it[KEY_THEME] = theme.id }
    }

    suspend fun setActiveModelId(id: String) {
        dataStore.edit { it[KEY_ACTIVE_MODEL_ID] = id }
    }

    suspend fun setActivePersonalityId(id: String) {
        dataStore.edit { it[KEY_ACTIVE_PERSONALITY_ID] = id }
    }

    suspend fun setActiveConversationId(id: Long) {
        dataStore.edit { it[KEY_ACTIVE_CONVERSATION_ID] = id }
    }

    suspend fun setContextSize(nCtx: Int) {
        dataStore.edit { it[KEY_CONTEXT_SIZE] = nCtx.coerceIn(1024, 8192) }
    }

    suspend fun setThreadCount(threads: Int) {
        dataStore.edit { it[KEY_THREAD_COUNT] = threads.coerceIn(2, 8) }
    }

    suspend fun setMaxTokens(maxTokens: Int) {
        dataStore.edit { it[KEY_MAX_TOKENS] = maxTokens.coerceIn(128, 4096) }
    }

    suspend fun setEnableThinking(enabled: Boolean) {
        dataStore.edit { it[KEY_ENABLE_THINKING] = enabled }
    }

    suspend fun setVoiceAutoContinue(enabled: Boolean) {
        dataStore.edit { it[KEY_VOICE_AUTO_CONTINUE] = enabled }
    }

    suspend fun setVoiceAutoSpeak(enabled: Boolean) {
        dataStore.edit { it[KEY_VOICE_AUTO_SPEAK] = enabled }
    }

    suspend fun setMechanicalKeys(enabled: Boolean) {
        dataStore.edit { it[KEY_MECHANICAL_KEYS] = enabled }
    }

    suspend fun setSpaceTheme(enabled: Boolean) {
        dataStore.edit { it[KEY_SPACE_THEME] = enabled }
    }

    suspend fun setParleyBotEnabled(enabled: Boolean) {
        dataStore.edit { it[KEY_PARLEY_BOT] = enabled }
    }

    suspend fun setParticles(enabled: Boolean) {
        dataStore.edit { it[KEY_PARTICLES] = enabled }
    }

    suspend fun setArenaApiEnabled(enabled: Boolean) {
        dataStore.edit { it[KEY_ARENA_ENABLED] = enabled }
    }

    suspend fun setArenaApiModel(model: String) {
        dataStore.edit { it[KEY_ARENA_MODEL] = model.trim().take(120) }
    }

    suspend fun setArenaUsePersonality(enabled: Boolean) {
        dataStore.edit { it[KEY_ARENA_PERSONALITY] = enabled }
    }

    /** Stores the key encrypted with an Android Keystore key; blank removes it. */
    suspend fun setArenaApiKey(key: String) {
        val trimmed = key.trim()
        dataStore.edit { prefs ->
            if (trimmed.isEmpty()) prefs.remove(KEY_ARENA_KEY)
            else prefs[KEY_ARENA_KEY] = SecureKeyStore.encrypt(trimmed)
        }
    }

    suspend fun arenaApiKey(): String {
        val encrypted = dataStore.data.first()[KEY_ARENA_KEY] ?: return ""
        return SecureKeyStore.decrypt(encrypted)
    }

    companion object {
        private val KEY_THEME = stringPreferencesKey("theme_id")
        private val KEY_ACTIVE_MODEL_ID = stringPreferencesKey("active_model_id")
        private val KEY_ACTIVE_PERSONALITY_ID = stringPreferencesKey("active_personality_id")
        private val KEY_ACTIVE_CONVERSATION_ID = longPreferencesKey("active_conversation_id")
        private val KEY_CONTEXT_SIZE = intPreferencesKey("context_size")
        private val KEY_THREAD_COUNT = intPreferencesKey("thread_count")
        private val KEY_MAX_TOKENS = intPreferencesKey("max_tokens")
        private val KEY_ENABLE_THINKING = booleanPreferencesKey("enable_thinking")
        private val KEY_VOICE_AUTO_CONTINUE = booleanPreferencesKey("voice_auto_continue")
        private val KEY_VOICE_AUTO_SPEAK = booleanPreferencesKey("voice_auto_speak")
        private val KEY_MECHANICAL_KEYS = booleanPreferencesKey("mechanical_keys")
        private val KEY_SPACE_THEME = booleanPreferencesKey("space_theme")
        private val KEY_PARLEY_BOT = booleanPreferencesKey("parley_bot_enabled")
        private val KEY_PARTICLES = booleanPreferencesKey("particles")
        private val KEY_ARENA_ENABLED = booleanPreferencesKey("arena_api_enabled")
        private val KEY_ARENA_MODEL = stringPreferencesKey("arena_api_model")
        private val KEY_ARENA_PERSONALITY = booleanPreferencesKey("arena_api_personality")
        private val KEY_ARENA_KEY = stringPreferencesKey("arena_api_key_v1")
    }
}
