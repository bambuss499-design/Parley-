package app.parley.mobile.data

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import app.parley.mobile.model.BuiltInPersonalities
import app.parley.mobile.model.ChatMessage
import app.parley.mobile.model.Conversation
import app.parley.mobile.model.LocalModelSpec
import app.parley.mobile.model.MessageRole
import app.parley.mobile.model.PersonalityPreset
import org.json.JSONArray

class ParleyDatabase(context: Context) : SQLiteOpenHelper(
    context.applicationContext,
    DB_NAME,
    null,
    DB_VERSION
) {
    override fun onConfigure(db: SQLiteDatabase) {
        super.onConfigure(db)
        db.setForeignKeyConstraintsEnabled(true)
    }

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE conversations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                personality_id TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                last_preview TEXT NOT NULL DEFAULT ''
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                conversation_id INTEGER NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                thinking TEXT NOT NULL DEFAULT '',
                image_paths TEXT NOT NULL DEFAULT '[]',
                created_at INTEGER NOT NULL,
                is_voice INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY(conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
            )
            """.trimIndent()
        )
        db.execSQL("CREATE INDEX idx_messages_conv ON messages(conversation_id, id)")

        db.execSQL(
            """
            CREATE TABLE custom_personalities (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                tagline TEXT NOT NULL,
                emoji TEXT NOT NULL,
                system_prompt TEXT NOT NULL,
                temperature REAL NOT NULL,
                top_p REAL NOT NULL,
                top_k INTEGER NOT NULL,
                repeat_penalty REAL NOT NULL,
                tts_pitch REAL NOT NULL,
                tts_rate REAL NOT NULL
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE TABLE custom_models (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                subtitle TEXT NOT NULL,
                model_path TEXT NOT NULL,
                mmproj_path TEXT,
                supports_vision INTEGER NOT NULL,
                supports_thinking INTEGER NOT NULL,
                size_mb INTEGER NOT NULL
            )
            """.trimIndent()
        )
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit

    @Synchronized
    fun createConversation(title: String, personalityId: String): Conversation {
        val now = System.currentTimeMillis()
        val values = ContentValues().apply {
            put("title", title)
            put("personality_id", personalityId)
            put("created_at", now)
            put("updated_at", now)
            put("last_preview", "")
        }
        val id = writableDatabase.insertOrThrow("conversations", null, values)
        return Conversation(
            id = id,
            title = title,
            personalityId = personalityId,
            createdAt = now,
            updatedAt = now,
            lastPreview = ""
        )
    }

    @Synchronized
    fun getAllConversations(): List<Conversation> {
        val list = mutableListOf<Conversation>()
        readableDatabase.rawQuery(
            "SELECT id, title, personality_id, created_at, updated_at, last_preview FROM conversations ORDER BY updated_at DESC, id DESC",
            null
        ).use { cursor ->
            while (cursor.moveToNext()) {
                list += Conversation(
                    id = cursor.getLong(0),
                    title = cursor.getString(1),
                    personalityId = cursor.getString(2),
                    createdAt = cursor.getLong(3),
                    updatedAt = cursor.getLong(4),
                    lastPreview = cursor.getString(5)
                )
            }
        }
        return list
    }

    @Synchronized
    fun updateConversationMetadata(
        conversationId: Long,
        title: String? = null,
        personalityId: String? = null,
        lastPreview: String? = null
    ) {
        val values = ContentValues().apply {
            put("updated_at", System.currentTimeMillis())
            if (title != null) put("title", title)
            if (personalityId != null) put("personality_id", personalityId)
            if (lastPreview != null) put("last_preview", lastPreview.take(120))
        }
        writableDatabase.update("conversations", values, "id = ?", arrayOf(conversationId.toString()))
    }

    @Synchronized
    fun deleteConversation(conversationId: Long) {
        writableDatabase.delete("conversations", "id = ?", arrayOf(conversationId.toString()))
    }

    @Synchronized
    fun getMessages(conversationId: Long): List<ChatMessage> {
        val list = mutableListOf<ChatMessage>()
        readableDatabase.rawQuery(
            "SELECT id, conversation_id, role, content, thinking, image_paths, created_at, is_voice FROM messages WHERE conversation_id = ? ORDER BY id ASC",
            arrayOf(conversationId.toString())
        ).use { cursor ->
            while (cursor.moveToNext()) {
                val pathsJson = cursor.getString(5)
                val paths = mutableListOf<String>()
                runCatching {
                    val arr = JSONArray(pathsJson)
                    for (i in 0 until arr.length()) {
                        val p = arr.optString(i)
                        if (p.isNotBlank()) paths += p
                    }
                }
                list += ChatMessage(
                    id = cursor.getLong(0),
                    conversationId = cursor.getLong(1),
                    role = MessageRole.fromWire(cursor.getString(2)),
                    content = cursor.getString(3),
                    thinking = cursor.getString(4),
                    imagePaths = paths,
                    createdAt = cursor.getLong(6),
                    isVoiceMessage = cursor.getInt(7) == 1
                )
            }
        }
        return list
    }

    @Synchronized
    fun insertMessage(message: ChatMessage): ChatMessage {
        val arr = JSONArray()
        message.imagePaths.forEach { arr.put(it) }
        val values = ContentValues().apply {
            put("conversation_id", message.conversationId)
            put("role", message.role.wire)
            put("content", message.content)
            put("thinking", message.thinking)
            put("image_paths", arr.toString())
            put("created_at", message.createdAt)
            put("is_voice", if (message.isVoiceMessage) 1 else 0)
        }
        val id = writableDatabase.insertOrThrow("messages", null, values)
        val preview = message.content.ifBlank {
            if (message.imagePaths.isNotEmpty()) "📷 Photo attached" else ""
        }
        updateConversationMetadata(
            conversationId = message.conversationId,
            lastPreview = preview
        )
        return message.copy(id = id)
    }

    @Synchronized
    fun getAllPersonalities(): List<PersonalityPreset> {
        val custom = mutableListOf<PersonalityPreset>()
        readableDatabase.rawQuery(
            "SELECT id, name, tagline, emoji, system_prompt, temperature, top_p, top_k, repeat_penalty, tts_pitch, tts_rate FROM custom_personalities ORDER BY rowid DESC",
            null
        ).use { cursor ->
            while (cursor.moveToNext()) {
                custom += PersonalityPreset(
                    id = cursor.getString(0),
                    name = cursor.getString(1),
                    tagline = cursor.getString(2),
                    emoji = cursor.getString(3),
                    systemPrompt = cursor.getString(4),
                    temperature = cursor.getFloat(5),
                    topP = cursor.getFloat(6),
                    topK = cursor.getInt(7),
                    repeatPenalty = cursor.getFloat(8),
                    ttsPitch = cursor.getFloat(9),
                    ttsRate = cursor.getFloat(10),
                    isBuiltIn = false
                )
            }
        }
        return BuiltInPersonalities.presets + custom
    }

    @Synchronized
    fun upsertCustomPersonality(preset: PersonalityPreset) {
        val values = ContentValues().apply {
            put("id", preset.id)
            put("name", preset.name)
            put("tagline", preset.tagline)
            put("emoji", preset.emoji)
            put("system_prompt", preset.systemPrompt)
            put("temperature", preset.temperature)
            put("top_p", preset.topP)
            put("top_k", preset.topK)
            put("repeat_penalty", preset.repeatPenalty)
            put("tts_pitch", preset.ttsPitch)
            put("tts_rate", preset.ttsRate)
        }
        writableDatabase.insertWithOnConflict(
            "custom_personalities",
            null,
            values,
            SQLiteDatabase.CONFLICT_REPLACE
        )
    }

    @Synchronized
    fun deleteCustomPersonality(id: String) {
        writableDatabase.delete("custom_personalities", "id = ?", arrayOf(id))
    }

    @Synchronized
    fun getCustomModels(): List<LocalModelSpec> {
        val list = mutableListOf<LocalModelSpec>()
        readableDatabase.rawQuery(
            "SELECT id, name, subtitle, model_path, mmproj_path, supports_vision, supports_thinking, size_mb FROM custom_models ORDER BY rowid DESC",
            null
        ).use { cursor ->
            while (cursor.moveToNext()) {
                val modelPath = cursor.getString(3)
                val mmprojPath = cursor.getString(4)
                val sizeMb = cursor.getLong(7)
                list += LocalModelSpec(
                    id = cursor.getString(0),
                    name = cursor.getString(1),
                    subtitle = cursor.getString(2),
                    badge = "Imported GGUF",
                    supportsVision = cursor.getInt(5) == 1,
                    supportsThinking = cursor.getInt(6) == 1,
                    modelUrl = "",
                    modelFileName = modelPath.substringAfterLast('/'),
                    modelApproxMb = sizeMb,
                    mmprojUrl = null,
                    mmprojFileName = mmprojPath?.substringAfterLast('/'),
                    mmprojApproxMb = 0L,
                    recommendedCtx = 4096,
                    ramNote = "Imported from device storage",
                    isCustom = true,
                    customModelPath = modelPath,
                    customMmprojPath = mmprojPath
                )
            }
        }
        return list
    }

    @Synchronized
    fun insertCustomModel(spec: LocalModelSpec) {
        val values = ContentValues().apply {
            put("id", spec.id)
            put("name", spec.name)
            put("subtitle", spec.subtitle)
            put("model_path", spec.customModelPath ?: "")
            put("mmproj_path", spec.customMmprojPath)
            put("supports_vision", if (spec.supportsVision) 1 else 0)
            put("supports_thinking", if (spec.supportsThinking) 1 else 0)
            put("size_mb", spec.modelApproxMb)
        }
        writableDatabase.insertWithOnConflict(
            "custom_models",
            null,
            values,
            SQLiteDatabase.CONFLICT_REPLACE
        )
    }

    @Synchronized
    fun deleteCustomModel(id: String) {
        writableDatabase.delete("custom_models", "id = ?", arrayOf(id))
    }

    companion object {
        private const val DB_NAME = "parley.db"
        private const val DB_VERSION = 1
    }
}
