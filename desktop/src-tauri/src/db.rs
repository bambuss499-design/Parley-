use rusqlite::{params, Connection};
use std::path::Path;
use std::sync::Mutex;

use crate::models::{
    built_in_personalities, AppSettings, ChatMessage, Conversation, PersonalityPreset,
};
use crate::workspace::ToolExecutionRecord;

pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    pub fn open(db_path: &Path, default_model_dir: &str) -> Result<Self, String> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let conn = Connection::open(db_path).map_err(|e| e.to_string())?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA foreign_keys = ON;

            CREATE TABLE IF NOT EXISTS settings (
                k TEXT PRIMARY KEY,
                v TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS personalities (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                tagline TEXT NOT NULL,
                emoji TEXT NOT NULL,
                accent_hex TEXT NOT NULL,
                system_prompt TEXT NOT NULL,
                temperature REAL NOT NULL,
                top_p REAL NOT NULL,
                top_k INTEGER NOT NULL,
                repeat_penalty REAL NOT NULL,
                tts_pitch REAL NOT NULL,
                tts_rate REAL NOT NULL,
                is_built_in INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS conversations (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                personality_id TEXT NOT NULL,
                kind TEXT NOT NULL DEFAULT 'local',
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                last_preview TEXT NOT NULL DEFAULT ''
            );

            CREATE TABLE IF NOT EXISTS messages (
                id TEXT PRIMARY KEY,
                conversation_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                thinking TEXT NOT NULL DEFAULT '',
                images_json TEXT NOT NULL DEFAULT '[]',
                tool_events_json TEXT NOT NULL DEFAULT '[]',
                tokens_per_sec REAL,
                token_count INTEGER,
                work_duration_ms INTEGER,
                model_id TEXT,
                created_at INTEGER NOT NULL,
                FOREIGN KEY(conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at);
            ",
        )
        .map_err(|e| e.to_string())?;

        // Backwards-compatible column migrations for existing databases
        let _ = conn.execute(
            "ALTER TABLE conversations ADD COLUMN kind TEXT NOT NULL DEFAULT 'local'",
            [],
        );
        let _ = conn.execute(
            "ALTER TABLE messages ADD COLUMN tool_events_json TEXT NOT NULL DEFAULT '[]'",
            [],
        );

        let _ = conn.execute("ALTER TABLE messages ADD COLUMN work_duration_ms INTEGER", []);
        let has_model_id = {
            let mut stmt = conn.prepare("PRAGMA table_info(messages)").map_err(|e| e.to_string())?;
            let columns = stmt.query_map([], |row| row.get::<_, String>(1)).map_err(|e| e.to_string())?;
            let mut found = false;
            for column in columns { if column.map_err(|e| e.to_string())? == "model_id" { found = true; } }
            found
        };
        if !has_model_id { conn.execute("ALTER TABLE messages ADD COLUMN model_id TEXT", []).map_err(|e| e.to_string())?; }

        let db = Self {
            conn: Mutex::new(conn),
        };
        {
            let conn = db.conn.lock().map_err(|e| e.to_string())?;
            crate::migration::rename_builtin(&conn)?;
        }
        db.seed_defaults(default_model_dir)?;
        Ok(db)
    }

    fn seed_defaults(&self, default_model_dir: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        // Ensure built-in personalities exist
        for p in built_in_personalities() {
            conn.execute(
                "INSERT OR IGNORE INTO personalities (
                    id, name, tagline, emoji, accent_hex, system_prompt,
                    temperature, top_p, top_k, repeat_penalty, tts_pitch, tts_rate, is_built_in
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, 1)",
                params![
                    p.id,
                    p.name,
                    p.tagline,
                    p.emoji,
                    p.accent_hex,
                    p.system_prompt,
                    p.temperature,
                    p.top_p,
                    p.top_k,
                    p.repeat_penalty,
                    p.tts_pitch,
                    p.tts_rate
                ],
            )
            .map_err(|e| e.to_string())?;
        }

        // Seed default model_dir if not set
        let has_dir: bool = conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM settings WHERE k = 'model_dir')",
                [],
                |row| row.get(0),
            )
            .unwrap_or(false);
        if !has_dir {
            conn.execute(
                "INSERT INTO settings (k, v) VALUES ('model_dir', ?1)",
                params![default_model_dir],
            )
            .map_err(|e| e.to_string())?;
        }

        Ok(())
    }

    fn get_kv(&self, conn: &Connection, key: &str) -> Option<String> {
        conn.query_row("SELECT v FROM settings WHERE k = ?1", params![key], |row| {
            row.get(0)
        })
        .ok()
    }

    fn set_kv(&self, conn: &Connection, key: &str, value: &str) -> Result<(), String> {
        conn.execute(
            "INSERT INTO settings (k, v) VALUES (?1, ?2)
             ON CONFLICT(k) DO UPDATE SET v = excluded.v",
            params![key, value],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn load_settings(&self, fallback_model_dir: &str) -> Result<AppSettings, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let model_dir = self
            .get_kv(&conn, "model_dir")
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| fallback_model_dir.to_string());

        // Map legacy values without modifying settings until the user saves.
        let stored_theme = self.get_kv(&conn, "theme_id").unwrap_or_else(|| "system".into());
        let theme_id = match stored_theme.as_str() {
            "light" | "dark" | "system" => stored_theme.clone(),
            "aqua-sky" | "aero_prism" => "light".into(),
            "midnight-prism" | "emerald-aurora" | "amber-sunset" => "dark".into(),
            _ => "system".into(),
        };

        Ok(AppSettings {
            model_dir,
            workspace_dir: self
                .get_kv(&conn, "workspace_dir")
                .filter(|s| !s.trim().is_empty()),
            workspace_mode: self
                .get_kv(&conn, "workspace_mode")
                .unwrap_or_else(|| "full".into()),
            internet_enabled: self
                .get_kv(&conn, "internet_enabled")
                .map(|s| s == "true")
                .unwrap_or(true),
            experimental_enabled: self
                .get_kv(&conn, "experimental_enabled")
                .map(|s| s == "true")
                .unwrap_or(false),
            command_protocol_enabled: self.get_kv(&conn, "command_protocol_enabled").map(|s| s == "true").unwrap_or(false),
            theme_id,
            glass_blur: self
                .get_kv(&conn, "glass_blur")
                .and_then(|s| s.parse().ok())
                .unwrap_or(18),
            bokeh_intensity: self
                .get_kv(&conn, "bokeh_intensity")
                .and_then(|s| s.parse().ok())
                .unwrap_or(0.70),
            performance_profile: self
                .get_kv(&conn, "performance_profile")
                .unwrap_or_else(|| "auto".into()),
            gpu_layers: self
                .get_kv(&conn, "gpu_layers")
                .and_then(|s| s.parse().ok())
                .unwrap_or(-1),
            ctx_size: self
                .get_kv(&conn, "ctx_size")
                .and_then(|s| s.parse().ok())
                .unwrap_or(8192),
            threads: self
                .get_kv(&conn, "threads")
                .and_then(|s| s.parse().ok())
                .unwrap_or(0),
            kv_offload: self
                .get_kv(&conn, "kv_offload")
                .unwrap_or_else(|| "auto".into()),
            flash_attn: self
                .get_kv(&conn, "flash_attn")
                .unwrap_or_else(|| "auto".into()),
            active_model_path: self
                .get_kv(&conn, "active_model_path")
                .filter(|s| !s.is_empty()),
            active_mmproj_path: self
                .get_kv(&conn, "active_mmproj_path")
                .filter(|s| !s.is_empty()),
            active_personality_id: self
                .get_kv(&conn, "active_personality_id")
                .unwrap_or_else(|| "unrestricted".into()),
            enable_thinking: self
                .get_kv(&conn, "enable_thinking")
                .map(|s| s == "true")
                .unwrap_or(true),
            max_tokens: self
                .get_kv(&conn, "max_tokens")
                .and_then(|s| s.parse().ok())
                .unwrap_or(4096),
            tts_voice: self
                .get_kv(&conn, "tts_voice")
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "auto".into()),
            tts_rate: self
                .get_kv(&conn, "tts_rate")
                .and_then(|s| s.parse().ok())
                .unwrap_or(1.04),
            tts_pitch: self
                .get_kv(&conn, "tts_pitch")
                .and_then(|s| s.parse().ok())
                .unwrap_or(1.0),
            api_bridge_port: self
                .get_kv(&conn, "api_bridge_port")
                .and_then(|s| s.parse().ok())
                .unwrap_or(0),
        })
    }

    pub fn save_settings(&self, s: &AppSettings) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        self.set_kv(&conn, "model_dir", &s.model_dir)?;
        self.set_kv(
            &conn,
            "workspace_dir",
            s.workspace_dir.as_deref().unwrap_or(""),
        )?;
        self.set_kv(&conn, "workspace_mode", &s.workspace_mode)?;
        self.set_kv(
            &conn,
            "internet_enabled",
            if s.internet_enabled { "true" } else { "false" },
        )?;
        self.set_kv(
            &conn,
            "experimental_enabled",
            if s.experimental_enabled { "true" } else { "false" },
        )?;
        self.set_kv(&conn, "command_protocol_enabled", if s.command_protocol_enabled { "true" } else { "false" })?;
        self.set_kv(&conn, "theme_id", &s.theme_id)?;
        self.set_kv(&conn, "glass_blur", &s.glass_blur.to_string())?;
        self.set_kv(&conn, "bokeh_intensity", &s.bokeh_intensity.to_string())?;
        self.set_kv(&conn, "performance_profile", &s.performance_profile)?;
        self.set_kv(&conn, "gpu_layers", &s.gpu_layers.to_string())?;
        self.set_kv(&conn, "ctx_size", &s.ctx_size.to_string())?;
        self.set_kv(&conn, "threads", &s.threads.to_string())?;
        self.set_kv(&conn, "kv_offload", &s.kv_offload)?;
        self.set_kv(&conn, "flash_attn", &s.flash_attn)?;
        self.set_kv(
            &conn,
            "active_model_path",
            s.active_model_path.as_deref().unwrap_or(""),
        )?;
        self.set_kv(
            &conn,
            "active_mmproj_path",
            s.active_mmproj_path.as_deref().unwrap_or(""),
        )?;
        self.set_kv(&conn, "active_personality_id", &s.active_personality_id)?;
        self.set_kv(&conn, "enable_thinking", if s.enable_thinking { "true" } else { "false" })?;
        self.set_kv(&conn, "max_tokens", &s.max_tokens.to_string())?;
        self.set_kv(&conn, "tts_voice", &s.tts_voice)?;
        self.set_kv(&conn, "tts_rate", &s.tts_rate.to_string())?;
        self.set_kv(&conn, "tts_pitch", &s.tts_pitch.to_string())?;
        self.set_kv(&conn, "api_bridge_port", &s.api_bridge_port.to_string())?;
        Ok(())
    }

    pub fn list_personalities(&self) -> Result<Vec<PersonalityPreset>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, name, tagline, emoji, accent_hex, system_prompt,
                        temperature, top_p, top_k, repeat_penalty, tts_pitch, tts_rate, is_built_in
                 FROM personalities
                 ORDER BY is_built_in DESC, name ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok(PersonalityPreset {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    tagline: r.get(2)?,
                    emoji: r.get(3)?,
                    accent_hex: r.get(4)?,
                    system_prompt: r.get(5)?,
                    temperature: r.get(6)?,
                    top_p: r.get(7)?,
                    top_k: r.get(8)?,
                    repeat_penalty: r.get(9)?,
                    tts_pitch: r.get(10)?,
                    tts_rate: r.get(11)?,
                    is_built_in: r.get::<_, i64>(12)? != 0,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut list = Vec::new();
        for item in rows {
            list.push(item.map_err(|e| e.to_string())?);
        }
        Ok(list)
    }

    pub fn upsert_personality(&self, p: &PersonalityPreset) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO personalities (
                id, name, tagline, emoji, accent_hex, system_prompt,
                temperature, top_p, top_k, repeat_penalty, tts_pitch, tts_rate, is_built_in
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
            ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                tagline = excluded.tagline,
                emoji = excluded.emoji,
                accent_hex = excluded.accent_hex,
                system_prompt = excluded.system_prompt,
                temperature = excluded.temperature,
                top_p = excluded.top_p,
                top_k = excluded.top_k,
                repeat_penalty = excluded.repeat_penalty,
                tts_pitch = excluded.tts_pitch,
                tts_rate = excluded.tts_rate",
            params![
                p.id,
                p.name,
                p.tagline,
                p.emoji,
                p.accent_hex,
                p.system_prompt,
                p.temperature,
                p.top_p,
                p.top_k,
                p.repeat_penalty,
                p.tts_pitch,
                p.tts_rate,
                if p.is_built_in { 1 } else { 0 }
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_personality(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "DELETE FROM personalities WHERE id = ?1 AND is_built_in = 0",
            params![id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn list_conversations(&self) -> Result<Vec<Conversation>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, title, personality_id, kind, created_at, updated_at, last_preview
                 FROM conversations ORDER BY updated_at DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok(Conversation {
                    id: r.get(0)?,
                    title: r.get(1)?,
                    personality_id: r.get(2)?,
                    kind: r.get(3)?,
                    created_at: r.get(4)?,
                    updated_at: r.get(5)?,
                    last_preview: r.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| e.to_string())?);
        }
        Ok(out)
    }

    pub fn create_conversation(&self, c: &Conversation) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO conversations (id, title, personality_id, kind, created_at, updated_at, last_preview)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                c.id,
                c.title,
                c.personality_id,
                c.kind,
                c.created_at,
                c.updated_at,
                c.last_preview
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn update_conversation_meta(
        &self,
        id: &str,
        title: Option<&str>,
        personality_id: Option<&str>,
        last_preview: Option<&str>,
        updated_at: i64,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        if let Some(t) = title {
            conn.execute(
                "UPDATE conversations SET title = ?1, updated_at = ?2 WHERE id = ?3",
                params![t, updated_at, id],
            )
            .map_err(|e| e.to_string())?;
        }
        if let Some(p) = personality_id {
            conn.execute(
                "UPDATE conversations SET personality_id = ?1, updated_at = ?2 WHERE id = ?3",
                params![p, updated_at, id],
            )
            .map_err(|e| e.to_string())?;
        }
        if let Some(prev) = last_preview {
            conn.execute(
                "UPDATE conversations SET last_preview = ?1, updated_at = ?2 WHERE id = ?3",
                params![prev, updated_at, id],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn delete_conversation(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM conversations WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn list_messages(&self, conversation_id: &str) -> Result<Vec<ChatMessage>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, conversation_id, role, content, thinking, images_json,
                        tool_events_json, tokens_per_sec, token_count, created_at, work_duration_ms, model_id
                 FROM messages WHERE conversation_id = ?1 ORDER BY created_at ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![conversation_id], |r| {
                let imgs_raw: String = r.get(5)?;
                let images: Vec<String> = serde_json::from_str(&imgs_raw).unwrap_or_default();
                let tools_raw: String = r.get(6)?;
                let tool_events: Vec<ToolExecutionRecord> =
                    serde_json::from_str(&tools_raw).unwrap_or_default();
                let tps: Option<f64> = r.get(7)?;
                let tc: Option<i64> = r.get(8)?;
                Ok(ChatMessage {
                    id: r.get(0)?,
                    conversation_id: r.get(1)?,
                    role: r.get(2)?,
                    content: r.get(3)?,
                    thinking: r.get(4)?,
                    images,
                    tool_events,
                    tokens_per_sec: tps.map(|v| v as f32),
                    token_count: tc.map(|v| v as u32),
                    created_at: r.get(9)?,
                    work_duration_ms: r.get::<_, Option<i64>>(10)?.and_then(|v| u64::try_from(v).ok()),
                    model_id: r.get(11)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut list = Vec::new();
        for item in rows {
            list.push(item.map_err(|e| e.to_string())?);
        }
        Ok(list)
    }

    pub fn upsert_message(&self, m: &ChatMessage) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let imgs_json = serde_json::to_string(&m.images).unwrap_or_else(|_| "[]".into());
        let tools_json = serde_json::to_string(&m.tool_events).unwrap_or_else(|_| "[]".into());
        conn.execute(
            "INSERT INTO messages (
                id, conversation_id, role, content, thinking, images_json,
                tool_events_json, tokens_per_sec, token_count, created_at, work_duration_ms, model_id
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
            ON CONFLICT(id) DO UPDATE SET
                content = excluded.content,
                thinking = excluded.thinking,
                images_json = excluded.images_json,
                tool_events_json = excluded.tool_events_json,
                tokens_per_sec = excluded.tokens_per_sec,
                token_count = excluded.token_count,
                work_duration_ms = excluded.work_duration_ms,
                model_id = excluded.model_id",
            params![
                m.id,
                m.conversation_id,
                m.role,
                m.content,
                m.thinking,
                imgs_json,
                tools_json,
                m.tokens_per_sec.map(|v| v as f64),
                m.token_count.map(|v| v as i64),
                m.created_at,
                m.work_duration_ms.and_then(|v| i64::try_from(v).ok()),
                m.model_id
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    /// Atomically edit a user message and remove later messages. Reject stale or
    /// ambiguous timestamps rather than silently deleting an unrelated turn.
    pub fn edit_user_and_truncate(&self, message: &ChatMessage, expected: &str) -> Result<(), String> {
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let matches: i64 = tx.query_row("SELECT count(*) FROM messages WHERE id=?1 AND conversation_id=?2 AND created_at=?3 AND role='user' AND content=?4", params![message.id, message.conversation_id, message.created_at, expected], |r| r.get(0)).map_err(|e| e.to_string())?;
        let tied: i64 = tx.query_row("SELECT count(*) FROM messages WHERE conversation_id=?1 AND created_at=?2 AND id<>?3", params![message.conversation_id, message.created_at, message.id], |r| r.get(0)).map_err(|e| e.to_string())?;
        if matches != 1 || tied != 0 { return Err("The chat changed or contains ambiguous timestamps. Reload it before editing.".into()); }
        tx.execute("UPDATE messages SET content=?1 WHERE id=?2", params![message.content, message.id]).map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM messages WHERE conversation_id=?1 AND created_at>?2", params![message.conversation_id, message.created_at]).map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())
    }
    pub fn truncate_from_message(&self, conversation_id: &str, id: &str, created_at: i64) -> Result<(), String> {
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let matches: i64 = tx.query_row("SELECT count(*) FROM messages WHERE id=?1 AND conversation_id=?2 AND created_at=?3 AND role='assistant'", params![id, conversation_id, created_at], |r| r.get(0)).map_err(|e| e.to_string())?;
        let tied: i64 = tx.query_row("SELECT count(*) FROM messages WHERE conversation_id=?1 AND created_at=?2 AND id<>?3", params![conversation_id, created_at, id], |r| r.get(0)).map_err(|e| e.to_string())?;
        if matches != 1 || tied != 0 { return Err("The chat changed or contains ambiguous timestamps. Reload it before regenerating.".into()); }
        tx.execute("DELETE FROM messages WHERE conversation_id=?1 AND created_at>=?2", params![conversation_id, created_at]).map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())
    }

    pub fn delete_messages_from(&self, conversation_id: &str, created_at_inclusive: i64) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "DELETE FROM messages WHERE conversation_id = ?1 AND created_at >= ?2",
            params![conversation_id, created_at_inclusive],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }
}

#[cfg(test)]
mod command_settings_tests {
    use super::Database;

    #[test]
    fn work_duration_round_trips_without_discarding_messages() {
        use crate::models::{ChatMessage, Conversation};
        let directory = std::env::temp_dir().join(format!("parley-duration-{}", uuid::Uuid::new_v4()));
        let db = Database::open(&directory.join("test.db"), "models").unwrap();
        db.create_conversation(&Conversation { id: "chat".into(), title: "Chat".into(), personality_id: "default".into(), kind: "local".into(), created_at: 1, updated_at: 1, last_preview: String::new() }).unwrap();
        let mut message = ChatMessage { id: "message".into(), conversation_id: "chat".into(), role: "assistant".into(), content: "Hello".into(), thinking: String::new(), images: vec![], tool_events: vec![], tokens_per_sec: None, token_count: None, work_duration_ms: None, model_id: None, created_at: 2 };
        db.upsert_message(&message).unwrap();
        assert_eq!(db.list_messages("chat").unwrap()[0].work_duration_ms, None);
        message.work_duration_ms = Some(1234);
        message.model_id = Some("anthropic/claude-test".into());
        db.upsert_message(&message).unwrap();
        let messages = db.list_messages("chat").unwrap();
        assert_eq!(messages.len(), 1);
        assert_eq!(messages[0].work_duration_ms, Some(1234));
        assert_eq!(messages[0].model_id.as_deref(), Some("anthropic/claude-test"));
        assert_eq!(messages[0].content, "Hello");
        drop(db);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn old_message_table_gains_nullable_model_id_without_losing_history() {
        let directory = std::env::temp_dir().join(format!("parley-model-migration-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&directory).unwrap();
        let path = directory.join("test.db");
        {
            let conn = rusqlite::Connection::open(&path).unwrap();
            conn.execute_batch("CREATE TABLE messages (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, thinking TEXT NOT NULL DEFAULT '', images_json TEXT NOT NULL DEFAULT '[]', tool_events_json TEXT NOT NULL DEFAULT '[]', tokens_per_sec REAL, token_count INTEGER, work_duration_ms INTEGER, created_at INTEGER NOT NULL); INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES ('old', 'chat', 'assistant', 'old answer', 1);").unwrap();
        }
        let db = Database::open(&path, "models").unwrap();
        let messages = db.list_messages("chat").unwrap();
        assert_eq!(messages.len(), 1);
        assert_eq!(messages[0].content, "old answer");
        assert_eq!(messages[0].model_id, None);
        drop(db);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn edits_and_regeneration_are_atomic_and_reject_stale_or_tied_turns() {
        use crate::models::{ChatMessage, Conversation};
        let directory = std::env::temp_dir().join(format!("parley-edit-{}", uuid::Uuid::new_v4()));
        let db = Database::open(&directory.join("test.db"), "models").unwrap();
        db.create_conversation(&Conversation { id: "chat".into(), title: "Chat".into(), personality_id: "default".into(), kind: "local".into(), created_at: 1, updated_at: 1, last_preview: String::new() }).unwrap();
        let message = |id: &str, role: &str, at: i64| ChatMessage { id: id.into(), conversation_id: "chat".into(), role: role.into(), content: id.into(), thinking: String::new(), images: vec![], tool_events: vec![], tokens_per_sec: None, token_count: None, work_duration_ms: None, model_id: None, created_at: at };
        let mut user = message("user", "user", 2);
        db.upsert_message(&user).unwrap();
        db.upsert_message(&message("answer", "assistant", 3)).unwrap();
        user.content = "edited".into();
        assert!(db.edit_user_and_truncate(&user, "stale").is_err());
        assert_eq!(db.list_messages("chat").unwrap().len(), 2);
        db.upsert_message(&message("tie", "assistant", 2)).unwrap();
        assert!(db.edit_user_and_truncate(&user, "user").is_err());
        assert_eq!(db.list_messages("chat").unwrap().len(), 3);
        db.delete_messages_from("chat", 3).unwrap();
        { let conn = db.conn.lock().unwrap(); conn.execute("DELETE FROM messages WHERE id='tie'", []).unwrap(); }
        db.upsert_message(&message("answer", "assistant", 3)).unwrap();
        db.edit_user_and_truncate(&user, "user").unwrap();
        let list = db.list_messages("chat").unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].content, "edited");
        db.upsert_message(&message("answer", "assistant", 3)).unwrap();
        assert!(db.truncate_from_message("chat", "missing", 3).is_err());
        assert_eq!(db.list_messages("chat").unwrap().len(), 2);
        db.truncate_from_message("chat", "answer", 3).unwrap();
        assert_eq!(db.list_messages("chat").unwrap().len(), 1);
        drop(db);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn text_commands_default_off_and_persist() {
        let directory = std::env::temp_dir().join(format!("parley-settings-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&directory).unwrap();
        let db = Database::open(&directory.join("test.db"), "models").unwrap();
        let mut settings = db.load_settings("models").unwrap();
        assert!(!settings.command_protocol_enabled);
        settings.command_protocol_enabled = true;
        db.save_settings(&settings).unwrap();
        assert!(db.load_settings("models").unwrap().command_protocol_enabled);
        settings.command_protocol_enabled = false;
        db.save_settings(&settings).unwrap();
        assert!(!db.load_settings("models").unwrap().command_protocol_enabled);
        drop(db);
        std::fs::remove_dir_all(directory).unwrap();
    }
}
