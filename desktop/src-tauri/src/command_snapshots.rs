//! Pre-mutation backups for command execution. Undo UI is not implemented yet.
use std::{fs, path::Path};
use serde_json::{json, Value};
use crate::workspace::{resolve_in_workspace, validate_chosen_root};

const MAX_SNAPSHOT_BYTES: u64 = 256 * 1024 * 1024;
const MAX_SNAPSHOT_TOTAL_BYTES: u64 = 2 * 1024 * 1024 * 1024;
const MAX_SNAPSHOT_ENTRIES: usize = 1_000;

#[cfg(unix)]
fn ensure_single_link(path: &Path) -> Result<(), String> {
    use std::os::unix::fs::MetadataExt;
    let metadata = fs::metadata(path).map_err(|_| "Could not inspect file links; no changes were made.")?;
    if metadata.nlink() != 1 { return Err("Files with multiple hard links cannot be modified safely.".into()); }
    Ok(())
}

#[cfg(windows)]
fn ensure_single_link(path: &Path) -> Result<(), String> {
    use std::os::windows::io::AsRawHandle;
    #[repr(C)]
    struct FileTime { low: u32, high: u32 }
    #[repr(C)]
    struct FileInformation {
        attributes: u32,
        creation: FileTime,
        access: FileTime,
        write: FileTime,
        volume: u32,
        size_high: u32,
        size_low: u32,
        link_count: u32,
        index_high: u32,
        index_low: u32,
    }
    #[link(name = "kernel32")]
    extern "system" { fn GetFileInformationByHandle(handle: *mut std::ffi::c_void, info: *mut FileInformation) -> i32; }
    let file = fs::File::open(path).map_err(|_| "Could not inspect file links; no changes were made.")?;
    let mut info = std::mem::MaybeUninit::<FileInformation>::uninit();
    // The Windows API initializes the whole structure on success. The file
    // handle remains owned and open for the duration of the call.
    let ok = unsafe { GetFileInformationByHandle(file.as_raw_handle(), info.as_mut_ptr()) };
    if ok == 0 { return Err("Could not inspect file links; no changes were made.".into()); }
    let info = unsafe { info.assume_init() };
    if info.link_count != 1 { return Err("Files with multiple hard links cannot be modified safely.".into()); }
    Ok(())
}

#[cfg(not(any(unix, windows)))]
fn ensure_single_link(_path: &Path) -> Result<(), String> {
    Err("Hard-link safety checks are unavailable on this platform.".into())
}

fn check_snapshot_capacity(base: &Path, incoming: u64) -> Result<u64, String> {
    let mut total = incoming;
    let entries = fs::read_dir(base).map_err(|_| "Could not inspect snapshot storage.")?;
    for (index, entry) in entries.enumerate() {
        if index + 1 >= MAX_SNAPSHOT_ENTRIES { return Err("Snapshot storage has reached its entry limit. Review saved snapshots before continuing.".into()); }
        let entry = entry.map_err(|_| "Could not inspect snapshot storage.")?;
        let metadata = fs::symlink_metadata(entry.path()).map_err(|_| "Could not inspect snapshot storage.")?;
        if is_link_or_reparse(&metadata) || !metadata.is_dir() { return Err("Snapshot storage contains an unexpected entry. Review it before continuing.".into()); }
        let original = entry.path().join("original");
        match fs::symlink_metadata(original) {
            Ok(metadata) if !is_link_or_reparse(&metadata) && metadata.is_file() => total = total.saturating_add(metadata.len()),
            Ok(_) => return Err("Snapshot storage contains an unexpected backup. Review it before continuing.".into()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {},
            Err(_) => return Err("Could not inspect snapshot storage.".into()),
        }
    }
    if total > MAX_SNAPSHOT_TOTAL_BYTES { return Err("Snapshot storage has reached its size limit. Review saved snapshots before continuing.".into()); }
    Ok(MAX_SNAPSHOT_TOTAL_BYTES - total + incoming)
}

pub(crate) fn is_link_or_reparse(metadata: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        // FILE_ATTRIBUTE_REPARSE_POINT, including directory junctions.
        metadata.file_type().is_symlink() || metadata.file_attributes() & 0x400 != 0
    }
    #[cfg(not(windows))]
    { metadata.file_type().is_symlink() }
}

pub(crate) fn reject_link_components(root: &Path, clean: &str) -> Result<(), String> {
    let mut current = root.to_path_buf();
    for component in Path::new(clean).components() {
        current.push(component.as_os_str());
        match fs::symlink_metadata(&current) {
            Ok(metadata) if is_link_or_reparse(&metadata) => return Err("Changing paths through symbolic links or reparse points is not supported.".into()),
            Ok(_) => {},
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => break,
            Err(_) => return Err("Could not inspect the target path; no changes were made.".into()),
        }
    }
    Ok(())
}

/// Save original files outside the granted workspace before modifying them.
/// Directories and existing move destinations are rejected until recursive undo exists.
pub fn before_mutation(root: &Path, snapshot_base: &Path, tool: &str, args: &Value) -> Result<(), String> {
    if !matches!(tool, "write_file" | "create_file" | "edit_file" | "move_entry" | "delete_entry" | "create_dir") { return Ok(()); }
    let root = validate_chosen_root(root)?;
    // Check the closest existing ancestor before creating any directories so
    // an invalid snapshot path cannot itself mutate the chosen workspace.
    let mut existing = snapshot_base;
    while !existing.exists() {
        existing = existing.parent().ok_or("Could not resolve the snapshot folder.")?;
    }
    let ancestor = fs::canonicalize(existing).map_err(|_| "Could not resolve the snapshot folder.".to_string())?;
    if ancestor.starts_with(&root) { return Err("Snapshots must be outside the workspace.".into()); }
    fs::create_dir_all(snapshot_base).map_err(|_| "Could not create the snapshot folder.".to_string())?;
    let base_metadata = fs::symlink_metadata(snapshot_base).map_err(|_| "Could not inspect the snapshot folder.")?;
    if is_link_or_reparse(&base_metadata) || !base_metadata.is_dir() { return Err("Snapshot storage must be a normal directory.".into()); }
    let base = fs::canonicalize(snapshot_base).map_err(|_| "Could not resolve the snapshot folder.".to_string())?;
    if base.starts_with(&root) { return Err("Snapshots must be outside the workspace.".into()); }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&base, fs::Permissions::from_mode(0o700)).map_err(|_| "Could not secure snapshot storage.")?;
    }
    let field = if tool == "move_entry" { "from_path" } else { "path" };
    let relative = args.get(field).and_then(Value::as_str).ok_or("Missing workspace path.")?;
    let (source, clean) = resolve_in_workspace(&root, relative, false)?;
    reject_link_components(&root, &clean)?;
    match fs::symlink_metadata(&source) {
        Ok(_) if tool == "create_file" => return Err("The destination already exists; choose another path.".into()),
        Ok(metadata) if !metadata.is_file() && !metadata.is_dir() => return Err("Special files and unresolved links cannot be changed.".into()),
        Err(error) if error.kind() != std::io::ErrorKind::NotFound => return Err("Could not inspect the target; no changes were made.".into()),
        _ => {},
    }
    if tool == "move_entry" {
        let to = args.get("to_path").and_then(Value::as_str).ok_or("Missing destination path.")?;
        let (target, target_clean) = resolve_in_workspace(&root, to, false)?;
        reject_link_components(&root, &target_clean)?;
        match fs::symlink_metadata(&target) {
            Ok(_) => return Err("Move destination already exists; choose another path.".into()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {},
            Err(_) => return Err("Could not inspect the move destination; no changes were made.".into()),
        }
        if !target.parent().map_or(false, Path::is_dir) { return Err("Create the destination folder before moving a file.".into()); }
    }
    if matches!(tool, "write_file" | "create_file" | "create_dir") && !source.parent().map_or(false, Path::is_dir) {
        return Err("Create the parent folder first.".into());
    }
    if matches!(tool, "edit_file" | "move_entry" | "delete_entry") && !source.is_file() {
        return Err("Only existing files can be changed by this command.".into());
    }
    if matches!(tool, "write_file" | "edit_file") && source.is_file() { ensure_single_link(&source)?; }
    let size = if source.is_file() {
        let size = fs::metadata(&source).map_err(|_| "Could not inspect the file for snapshotting.")?.len();
        if size > MAX_SNAPSHOT_BYTES { return Err("The file is too large to snapshot; no changes were made.".into()); }
        size
    } else { 0 };
    let copy_limit = check_snapshot_capacity(&base, size)?.min(MAX_SNAPSHOT_BYTES);
    let directory = base.join(uuid::Uuid::new_v4().to_string());
    fs::create_dir(&directory).map_err(|_| "Could not create a snapshot.".to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if fs::set_permissions(&directory, fs::Permissions::from_mode(0o700)).is_err() {
            let _ = fs::remove_dir_all(&directory);
            return Err("Could not secure the snapshot directory.".into());
        }
    }
    if source.is_file() {
        let original = directory.join("original");
        let copy_result = (|| -> Result<(), String> {
            use std::io::Read;
            let input = fs::File::open(&source).map_err(|e| e.to_string())?;
            let mut output = fs::OpenOptions::new().write(true).create_new(true).open(&original).map_err(|e| e.to_string())?;
            let bytes = std::io::copy(&mut input.take(copy_limit + 1), &mut output).map_err(|e| e.to_string())?;
            if bytes > copy_limit { return Err("The file grew beyond the available snapshot capacity.".into()); }
            output.sync_all().map_err(|e| e.to_string())?;
            Ok(())
        })();
        if let Err(e) = copy_result {
            let _ = fs::remove_dir_all(&directory);
            return Err(format!("Could not save a snapshot: {e}"));
        }
    }
    let previous_kind = if source.is_file() { "file" } else if source.is_dir() { "directory" } else { "absent" };
    let created_at_ms = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis().min(u64::MAX as u128) as u64;
    let manifest = json!({"schema_version":1,"state":"prepared","created_at_ms":created_at_ms,"tool":tool,"workspace_root":root.to_string_lossy(),"path":clean,"destination":args.get("to_path"),"had_file":source.is_file(),"previous_kind":previous_kind});
    let metadata_path = directory.join("manifest.json");
    if let Err(e) = fs::write(&metadata_path, manifest.to_string()).and_then(|_| fs::OpenOptions::new().write(true).open(&metadata_path)?.sync_all()) {
        let _ = fs::remove_dir_all(&directory);
        return Err(format!("Could not save snapshot metadata: {e}"));
    }
    Ok(())
}

/// A recovery candidate is a backup, not proof that the recorded action
/// succeeded. Old prepared snapshots are intentionally never treated as undo.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeletedFileBackup { pub id: String, pub path: String, pub created_at_ms: u64 }

fn deleted_backup(root: &Path, base: &Path, id: &str) -> Result<(String, std::path::PathBuf, u64), String> {
    let parsed = uuid::Uuid::parse_str(id).map_err(|_| "Invalid snapshot identifier.")?;
    if parsed.to_string() != id { return Err("Invalid snapshot identifier.".into()); }
    let meta = fs::symlink_metadata(base).map_err(|_| "Snapshot storage is unavailable.")?;
    if is_link_or_reparse(&meta) || !meta.is_dir() { return Err("Snapshot storage is not a normal directory.".into()); }
    let base = fs::canonicalize(base).map_err(|_| "Cannot resolve snapshot storage.")?;
    if base.starts_with(root) { return Err("Snapshot storage must be outside the workspace.".into()); }
    let dir = base.join(id);
    let meta = fs::symlink_metadata(&dir).map_err(|_| "Snapshot not found.")?;
    if is_link_or_reparse(&meta) || !meta.is_dir() { return Err("Invalid snapshot directory.".into()); }
    let manifest_path = dir.join("manifest.json");
    let meta = fs::symlink_metadata(&manifest_path).map_err(|_| "Snapshot metadata is missing.")?;
    if is_link_or_reparse(&meta) || !meta.is_file() || meta.len() > 64 * 1024 { return Err("Invalid snapshot metadata.".into()); }
    use std::io::Read;
    let mut manifest_bytes = Vec::new();
    fs::File::open(&manifest_path).map_err(|_| "Cannot read snapshot metadata.")?.take(64 * 1024 + 1).read_to_end(&mut manifest_bytes).map_err(|_| "Cannot read snapshot metadata.")?;
    if manifest_bytes.len() > 64 * 1024 { return Err("Invalid snapshot metadata.".into()); }
    let manifest: Value = serde_json::from_slice(&manifest_bytes).map_err(|_| "Invalid snapshot metadata.")?;
    if manifest["schema_version"] != 1 || manifest["tool"] != "delete_entry" || manifest["previous_kind"] != "file" || manifest["workspace_root"].as_str() != Some(root.to_string_lossy().as_ref()) {
        return Err("This is not a deleted-file backup for the current workspace.".into());
    }
    let path = manifest["path"].as_str().ok_or("Missing snapshot path.")?.to_owned();
    let (_, clean) = resolve_in_workspace(root, &path, false)?;
    reject_link_components(root, &clean)?;
    let original = dir.join("original");
    let meta = fs::symlink_metadata(&original).map_err(|_| "Backup content is missing.")?;
    if is_link_or_reparse(&meta) || !meta.is_file() || meta.len() > MAX_SNAPSHOT_BYTES { return Err("Invalid backup content.".into()); }
    ensure_single_link(&original)?;
    Ok((clean, original, manifest["created_at_ms"].as_u64().unwrap_or(0)))
}

pub fn list_deleted_backups(root: &Path, base: &Path) -> Result<Vec<DeletedFileBackup>, String> {
    let root = validate_chosen_root(root)?;
    let meta = match fs::symlink_metadata(base) {
        Ok(meta) => meta,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(_) => return Err("Cannot inspect snapshot storage.".into()),
    };
    if is_link_or_reparse(&meta) || !meta.is_dir() { return Err("Snapshot storage is not a normal directory.".into()); }
    let mut result = Vec::new();
    for entry in fs::read_dir(base).map_err(|_| "Cannot read snapshot storage.")?.take(MAX_SNAPSHOT_ENTRIES) {
        let entry = entry.map_err(|_| "Cannot read snapshot storage.")?;
        let id = entry.file_name().to_string_lossy().to_string();
        if let Ok((path, _, created_at_ms)) = deleted_backup(&root, base, &id) {
            result.push(DeletedFileBackup { id, path, created_at_ms });
        }
    }
    result.sort_by(|a, b| b.created_at_ms.cmp(&a.created_at_ms).then_with(|| a.id.cmp(&b.id)));
    Ok(result)
}

/// Explicitly restore only into an absent path. Never overwrite an existing
/// file, even if its contents appear to match. This is not general undo.
pub fn restore_deleted_backup(root: &Path, base: &Path, id: &str) -> Result<String, String> {
    use std::io::{Read, Write};
    let root = validate_chosen_root(root)?;
    let (path, original, _) = deleted_backup(&root, base, id)?;
    let mut bytes = Vec::new();
    fs::File::open(original).map_err(|_| "Cannot open backup.")?.take(MAX_SNAPSHOT_BYTES + 1).read_to_end(&mut bytes).map_err(|_| "Cannot read backup.")?;
    if bytes.len() as u64 > MAX_SNAPSHOT_BYTES { return Err("Backup is too large to restore.".into()); }
    let (target, clean) = resolve_in_workspace(&root, &path, false)?;
    reject_link_components(&root, &clean)?;
    let mut out = fs::OpenOptions::new().write(true).create_new(true).open(&target)
        .map_err(|_| "Could not create the file; it may already exist or its folder may be missing. Nothing was overwritten.")?;
    out.write_all(&bytes).and_then(|_| out.sync_all()).map_err(|_| "Restore was incomplete. Inspect the newly created file; the backup is unchanged.")?;
    Ok(clean)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn deleted_backup_restores_only_into_an_absent_file_in_original_workspace() {
        let base = std::env::temp_dir().join(format!("parley-recovery-{}", uuid::Uuid::new_v4()));
        let root = base.join("workspace");
        let other = base.join("other");
        let snapshots = base.join("snapshots");
        fs::create_dir_all(&root).unwrap(); fs::create_dir_all(&other).unwrap();
        fs::write(root.join("note.txt"), b"original").unwrap();
        before_mutation(&root, &snapshots, "delete_entry", &json!({"path":"note.txt"})).unwrap();
        let records = list_deleted_backups(&root, &snapshots).unwrap();
        assert_eq!(records.len(), 1);
        let id = &records[0].id;
        assert!(restore_deleted_backup(&root, &snapshots, id).is_err());
        assert_eq!(fs::read(root.join("note.txt")).unwrap(), b"original");
        fs::remove_file(root.join("note.txt")).unwrap();
        assert!(restore_deleted_backup(&other, &snapshots, id).is_err());
        assert!(restore_deleted_backup(&root, &snapshots, "../outside").is_err());
        assert_eq!(restore_deleted_backup(&root, &snapshots, id).unwrap(), "note.txt");
        assert_eq!(fs::read(root.join("note.txt")).unwrap(), b"original");
        fs::write(root.join("note.txt"), b"newer").unwrap();
        assert!(restore_deleted_backup(&root, &snapshots, id).is_err());
        assert_eq!(fs::read(root.join("note.txt")).unwrap(), b"newer");
        fs::remove_dir_all(base).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn recovery_refuses_redirected_target_and_backup() {
        use std::os::unix::fs::symlink;
        let base = std::env::temp_dir().join(format!("parley-recovery-links-{}", uuid::Uuid::new_v4()));
        let root = base.join("workspace"); let snapshots = base.join("snapshots");
        fs::create_dir_all(root.join("sub")).unwrap();
        fs::write(root.join("sub/file"), "original").unwrap();
        before_mutation(&root, &snapshots, "delete_entry", &json!({"path":"sub/file"})).unwrap();
        let record = list_deleted_backups(&root, &snapshots).unwrap().remove(0);
        fs::remove_file(root.join("sub/file")).unwrap(); fs::remove_dir(root.join("sub")).unwrap();
        fs::create_dir(base.join("outside")).unwrap(); symlink(base.join("outside"), root.join("sub")).unwrap();
        assert!(restore_deleted_backup(&root, &snapshots, &record.id).is_err());
        assert!(!base.join("outside/file").exists());
        fs::remove_file(root.join("sub")).unwrap(); fs::create_dir(root.join("sub")).unwrap();
        let original = snapshots.join(&record.id).join("original");
        fs::remove_file(&original).unwrap(); symlink(base.join("outside"), original).unwrap();
        assert!(restore_deleted_backup(&root, &snapshots, &record.id).is_err());
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn hard_linked_files_cannot_be_overwritten() {
        let base = std::env::temp_dir().join(format!("parley-hardlink-{}", uuid::Uuid::new_v4()));
        let root = base.join("workspace");
        fs::create_dir_all(&root).unwrap();
        fs::write(base.join("outside"), "keep").unwrap();
        fs::hard_link(base.join("outside"), root.join("linked")).unwrap();
        for tool in ["write_file", "edit_file"] {
            assert!(before_mutation(&root, &base.join("snapshots"), tool, &json!({"path":"linked"})).is_err());
        }
        assert_eq!(fs::read_to_string(base.join("outside")).unwrap(), "keep");
        fs::remove_dir_all(base).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn snapshot_storage_rejects_symlinked_record() {
        use std::os::unix::fs::symlink;
        let base = std::env::temp_dir().join(format!("parley-record-link-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(base.join("snapshots")).unwrap();
        fs::create_dir(base.join("outside")).unwrap();
        symlink(base.join("outside"), base.join("snapshots/record")).unwrap();
        assert!(check_snapshot_capacity(&base.join("snapshots"), 0).is_err());
        assert!(base.join("outside").is_dir());
        fs::remove_dir_all(base).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn snapshot_storage_rejects_symlinked_backup() {
        use std::os::unix::fs::symlink;
        let base = std::env::temp_dir().join(format!("parley-capacity-link-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(base.join("snapshots/saved")).unwrap();
        fs::write(base.join("outside"), "keep").unwrap();
        symlink(base.join("outside"), base.join("snapshots/saved/original")).unwrap();
        assert!(check_snapshot_capacity(&base.join("snapshots"), 0).is_err());
        assert_eq!(fs::read_to_string(base.join("outside")).unwrap(), "keep");
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn snapshot_capacity_rejects_large_or_unexpected_storage() {
        let base = std::env::temp_dir().join(format!("parley-capacity-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&base).unwrap();
        assert_eq!(check_snapshot_capacity(&base, MAX_SNAPSHOT_TOTAL_BYTES).unwrap(), MAX_SNAPSHOT_TOTAL_BYTES);
        assert!(check_snapshot_capacity(&base, MAX_SNAPSHOT_TOTAL_BYTES + 1).is_err());
        fs::create_dir(base.join("saved")).unwrap();
        fs::write(base.join("saved/original"), "abcd").unwrap();
        assert_eq!(check_snapshot_capacity(&base, 0).unwrap(), MAX_SNAPSHOT_TOTAL_BYTES - 4);
        assert!(check_snapshot_capacity(&base, MAX_SNAPSHOT_TOTAL_BYTES - 3).is_err());
        fs::write(base.join("unexpected"), "data").unwrap();
        assert!(check_snapshot_capacity(&base, 0).is_err());
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn snapshot_entry_limit_blocks_further_records() {
        let base = std::env::temp_dir().join(format!("parley-capacity-count-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&base).unwrap();
        for index in 0..MAX_SNAPSHOT_ENTRIES - 1 { fs::create_dir(base.join(index.to_string())).unwrap(); }
        assert!(check_snapshot_capacity(&base, 0).is_ok());
        fs::create_dir(base.join((MAX_SNAPSHOT_ENTRIES - 1).to_string())).unwrap();
        assert!(check_snapshot_capacity(&base, 0).is_err());
        fs::remove_dir_all(base).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn snapshots_use_private_directories_and_refuse_linked_storage() {
        use std::os::unix::fs::{symlink, PermissionsExt};
        let base = std::env::temp_dir().join(format!("parley-private-{}", uuid::Uuid::new_v4()));
        let root = base.join("workspace");
        let snapshots = base.join("snapshots");
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("note"), "secret").unwrap();
        before_mutation(&root, &snapshots, "edit_file", &json!({"path":"note"})).unwrap();
        assert_eq!(fs::metadata(&snapshots).unwrap().permissions().mode() & 0o777, 0o700);
        let entry = fs::read_dir(&snapshots).unwrap().next().unwrap().unwrap().path();
        assert_eq!(fs::metadata(entry).unwrap().permissions().mode() & 0o777, 0o700);
        symlink(&snapshots, base.join("linked-snapshots")).unwrap();
        assert!(before_mutation(&root, &base.join("linked-snapshots"), "edit_file", &json!({"path":"note"})).is_err());
        fs::remove_dir_all(base).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn internal_links_are_not_used_for_mutations() {
        use std::os::unix::fs::symlink;
        let base = std::env::temp_dir().join(format!("parley-inside-link-{}", uuid::Uuid::new_v4()));
        let root = base.join("workspace");
        fs::create_dir_all(root.join("dir")).unwrap();
        fs::write(root.join("dir/note"), "keep").unwrap();
        symlink("dir/note", root.join("file-link")).unwrap();
        symlink("dir", root.join("dir-link")).unwrap();
        for path in ["file-link", "dir-link/note"] {
            assert!(before_mutation(&root, &base.join("snapshots"), "delete_entry", &json!({"path":path})).is_err());
        }
        assert!(before_mutation(&root, &base.join("snapshots"), "move_entry", &json!({"from_path":"dir/note", "to_path":"dir-link/renamed"})).is_err());
        assert_eq!(fs::read_to_string(root.join("dir/note")).unwrap(), "keep");
        assert!(!root.join("dir/renamed").exists());
        fs::remove_dir_all(base).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn dangling_links_are_not_treated_as_absent_targets() {
        use std::os::unix::fs::symlink;
        let base = std::env::temp_dir().join(format!("parley-dangling-{}", uuid::Uuid::new_v4()));
        let root = base.join("workspace");
        fs::create_dir_all(&root).unwrap();
        symlink("missing", root.join("link")).unwrap();
        assert!(before_mutation(&root, &base.join("snapshots"), "write_file", &json!({"path":"link"})).is_err());
        assert!(!root.join("missing").exists());
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn missing_parent_directories_are_not_created() {
        let base = std::env::temp_dir().join(format!("parley-parents-{}", uuid::Uuid::new_v4()));
        let root = base.join("workspace");
        fs::create_dir_all(&root).unwrap();
        let result = before_mutation(&root, &base.join("snapshots"), "create_file", &json!({"path":"missing/file"}));
        assert!(result.is_err());
        assert!(!root.join("missing").exists());
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn snapshot_size_limit_is_bounded() {
        let base = std::env::temp_dir().join(format!("parley-large-{}", uuid::Uuid::new_v4()));
        let root = base.join("workspace");
        fs::create_dir_all(&root).unwrap();
        let file = fs::File::create(root.join("large")).unwrap();
        file.set_len(MAX_SNAPSHOT_BYTES + 1).unwrap();
        drop(file);
        assert!(before_mutation(&root, &base.join("snapshots"), "edit_file", &json!({"path":"large"})).is_err());
        assert_eq!(fs::metadata(root.join("large")).unwrap().len(), MAX_SNAPSHOT_BYTES + 1);
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn create_preflight_rejects_existing_file_without_snapshot() {
        let base = std::env::temp_dir().join(format!("parley-existing-{}", uuid::Uuid::new_v4()));
        let root = base.join("workspace");
        let snapshots = base.join("snapshots");
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("note"), "keep").unwrap();
        assert!(before_mutation(&root, &snapshots, "create_file", &json!({"path":"note"})).is_err());
        assert_eq!(fs::read_dir(&snapshots).unwrap().count(), 0);
        assert_eq!(fs::read_to_string(root.join("note")).unwrap(), "keep");
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn records_absent_target_before_create() {
        let base = std::env::temp_dir().join(format!("parley-create-snapshot-{}", uuid::Uuid::new_v4()));
        let root = base.join("workspace");
        let snapshots = base.join("snapshots");
        fs::create_dir_all(&root).unwrap();
        before_mutation(&root, &snapshots, "create_file", &json!({"path":"new.txt"})).unwrap();
        let entry = fs::read_dir(&snapshots).unwrap().next().unwrap().unwrap().path();
        let metadata: Value = serde_json::from_slice(&fs::read(entry.join("manifest.json")).unwrap()).unwrap();
        assert_eq!(metadata["previous_kind"], "absent");
        assert!(!entry.join("original").exists());
        assert!(!root.join("new.txt").exists());
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn move_snapshot_rejects_existing_destination() {
        let base = std::env::temp_dir().join(format!("parley-move-exists-{}", uuid::Uuid::new_v4()));
        let root = base.join("workspace");
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("source"), "source").unwrap();
        fs::write(root.join("destination"), "keep").unwrap();
        assert!(before_mutation(&root, &base.join("snapshots"), "move_entry", &json!({"from_path":"source", "to_path":"destination"})).is_err());
        assert_eq!(fs::read_to_string(root.join("source")).unwrap(), "source");
        assert_eq!(fs::read_to_string(root.join("destination")).unwrap(), "keep");
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn move_snapshot_records_destination_and_original() {
        let base = std::env::temp_dir().join(format!("parley-move-snapshot-{}", uuid::Uuid::new_v4()));
        let root = base.join("workspace");
        let snapshots = base.join("snapshots");
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("source"), "original").unwrap();
        before_mutation(&root, &snapshots, "move_entry", &json!({"from_path":"source", "to_path":"dest"})).unwrap();
        let entry = fs::read_dir(&snapshots).unwrap().next().unwrap().unwrap().path();
        let metadata: Value = serde_json::from_slice(&fs::read(entry.join("manifest.json")).unwrap()).unwrap();
        assert_eq!(metadata["destination"], "dest");
        assert_eq!(fs::read_to_string(entry.join("original")).unwrap(), "original");
        assert!(!root.join("dest").exists());
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn delete_snapshot_keeps_original_bytes() {
        let base = std::env::temp_dir().join(format!("parley-delete-snapshot-{}", uuid::Uuid::new_v4()));
        let root = base.join("workspace");
        let snapshots = base.join("snapshots");
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("note"), b"keep\0bytes").unwrap();
        before_mutation(&root, &snapshots, "delete_entry", &json!({"path":"note"})).unwrap();
        let entry = fs::read_dir(&snapshots).unwrap().next().unwrap().unwrap().path();
        assert_eq!(fs::read(entry.join("original")).unwrap(), b"keep\0bytes");
        let metadata: Value = serde_json::from_slice(&fs::read(entry.join("manifest.json")).unwrap()).unwrap();
        assert_eq!(metadata["tool"], "delete_entry");
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn captures_before_edit_and_rejects_nested_storage() {
        let base = std::env::temp_dir().join(format!("parley-snapshot-test-{}", uuid::Uuid::new_v4()));
        let workspace = base.join("workspace");
        let snapshots = base.join("snapshots");
        fs::create_dir_all(&workspace).unwrap();
        fs::write(workspace.join("a.txt"), "original").unwrap();
        assert!(before_mutation(&workspace, &workspace.join("snapshots"), "edit_file", &json!({"path":"a.txt"})).is_err());
        assert!(!workspace.join("snapshots").exists());
        before_mutation(&workspace, &snapshots, "edit_file", &json!({"path":"a.txt"})).unwrap();
        let entry = fs::read_dir(&snapshots).unwrap().next().unwrap().unwrap().path();
        assert_eq!(fs::read_to_string(entry.join("original")).unwrap(), "original");
        let metadata: Value = serde_json::from_slice(&fs::read(entry.join("manifest.json")).unwrap()).unwrap();
        assert_eq!(metadata["path"], "a.txt");
        assert_eq!(metadata["tool"], "edit_file");
        assert_eq!(metadata["previous_kind"], "file");
        assert_eq!(metadata["schema_version"], 1);
        assert_eq!(metadata["state"], "prepared");
        assert!(metadata["created_at_ms"].as_u64().is_some());
        fs::remove_dir_all(base).unwrap();
    }
}
