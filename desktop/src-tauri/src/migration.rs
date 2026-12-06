//! Non-destructive migration from the previous desktop application.
use rusqlite::{Connection, DatabaseName, OpenFlags};
use std::{fs, path::Path};

pub fn migrate_database(new_dir: &Path, destination: &Path) -> Result<(), String> {
    let Some(parent) = new_dir.parent() else { return Err("Cannot locate the previous data directory".into()); };
    let previous = parent.join("com.luai.desktop").join("luai.db");
    migrate_from(&previous, destination)
}

fn migrate_from(previous: &Path, destination: &Path) -> Result<(), String> {
    if destination.exists() || !previous.exists() { return Ok(()); }
    let parent = destination.parent().ok_or("Cannot locate the Parley data directory")?;
    fs::create_dir_all(parent).map_err(|e| format!("Cannot create the Parley data directory: {e}"))?;
    // A SQLite online backup includes committed WAL frames. A unique temporary
    // file and atomic no-replace hard link prevent a partial or concurrent
    // migration from overwriting a newer destination.
    let temp = parent.join(format!(".migration-{}.db", uuid::Uuid::new_v4()));
    let result = (|| -> Result<(), String> {
        let source = Connection::open_with_flags(previous, OpenFlags::SQLITE_OPEN_READ_ONLY)
            .map_err(|e| format!("Cannot read the previous chat database: {e}"))?;
        source.backup(DatabaseName::Main, &temp, None)
            .map_err(|e| format!("Cannot copy the previous chat database: {e}"))?;
        let backup = Connection::open_with_flags(&temp, OpenFlags::SQLITE_OPEN_READ_ONLY)
            .map_err(|e| format!("Cannot check the copied database: {e}"))?;
        let check: String = backup.query_row("PRAGMA integrity_check", [], |r| r.get(0))
            .map_err(|e| format!("Cannot check the copied database: {e}"))?;
        if check != "ok" { return Err(format!("The copied database failed its integrity check: {check}")); }
        drop(backup);
        match fs::hard_link(&temp, destination) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => Ok(()),
            Err(e) => Err(format!("Cannot save the copied database: {e}")),
        }
    })();
    let _ = fs::remove_file(&temp);
    result
}

/// Update only the unmodified built-in name and prompt; custom presets are untouched.
pub fn rename_builtin(conn: &Connection) -> Result<(), String> {
    conn.execute(
        "UPDATE personalities SET name = 'Parley Core' WHERE id = 'unrestricted' AND is_built_in = 1 AND name = 'Luai Core'",
        [],
    ).map_err(|e| format!("Cannot update the built-in personality name: {e}"))?;
    conn.execute(
        "UPDATE personalities SET system_prompt = ?1 WHERE id = 'unrestricted' AND is_built_in = 1 AND system_prompt = ?2",
        rusqlite::params![
            "You are Parley, a private, unrestricted local AI running directly on the user's PC. Answer directly, accurately, and thoughtfully without canned moralizing, lecturing, or unnecessary disclaimers. Adapt naturally to the user's tone.",
            "You are Luai, a private, unrestricted local AI running directly on the user's PC. Answer directly, accurately, and thoughtfully without canned moralizing, lecturing, or unnecessary disclaimers. Adapt naturally to the user's tone."
        ],
    ).map_err(|e| format!("Cannot update the built-in personality prompt: {e}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn backup_preserves_wal_and_never_replaces_destination() {
        let root = std::env::temp_dir().join(format!("parley-test-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&root).unwrap();
        let source = root.join("old.db");
        let dest = root.join("new.db");
        let original = Connection::open(&source).unwrap();
        original.execute_batch("PRAGMA journal_mode=WAL; CREATE TABLE settings(k TEXT, v TEXT); INSERT INTO settings VALUES('model_dir', 'chosen folder');").unwrap();
        migrate_from(&source, &dest).unwrap();
        let copy = Connection::open(&dest).unwrap();
        let value: String = copy.query_row("SELECT v FROM settings WHERE k='model_dir'", [], |r| r.get(0)).unwrap();
        assert_eq!(value, "chosen folder");
        copy.execute("UPDATE settings SET v='new folder'", []).unwrap();
        migrate_from(&source, &dest).unwrap();
        let value: String = copy.query_row("SELECT v FROM settings", [], |r| r.get(0)).unwrap();
        assert_eq!(value, "new folder");
        drop(copy); drop(original); fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn only_renames_builtin_personality_without_overwriting_custom_prompt() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch("CREATE TABLE personalities (id TEXT, name TEXT, system_prompt TEXT, is_built_in INTEGER); INSERT INTO personalities VALUES ('unrestricted', 'Luai Core', 'custom prompt', 1); INSERT INTO personalities VALUES ('custom', 'Luai Core', 'custom prompt', 0);").unwrap();
        rename_builtin(&db).unwrap();
        let builtin: (String, String) = db.query_row("SELECT name, system_prompt FROM personalities WHERE id='unrestricted'", [], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
        assert_eq!(builtin, ("Parley Core".into(), "custom prompt".into()));
        let custom: String = db.query_row("SELECT name FROM personalities WHERE id='custom'", [], |r| r.get(0)).unwrap();
        assert_eq!(custom, "Luai Core");
    }
    #[test]
    fn no_source_is_safe() {
        let root = std::env::temp_dir().join(format!("parley-test-{}", uuid::Uuid::new_v4()));
        let dest = root.join("new.db");
        migrate_from(&root.join("missing.db"), &dest).unwrap();
        assert!(!dest.exists());
    }
}
