use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::UNIX_EPOCH;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceEntry {
    pub name: String,
    pub rel_path: String,
    pub is_dir: bool,
    pub size_bytes: u64,
    pub modified_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolExecutionRecord {
    pub id: String,
    pub tool_name: String,
    pub target_path: String,
    pub summary: String,
    pub ok: bool,
    pub output_preview: String,
}

pub fn display_clean_path(p: &Path) -> String {
    let s = p.to_string_lossy().to_string();
    if let Some(stripped) = s.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{stripped}")
    } else if let Some(stripped) = s.strip_prefix(r"\\?\") {
        stripped.to_string()
    } else {
        s
    }
}

/// Validates and canonicalizes the single root folder the user explicitly chose.
pub fn validate_chosen_root(dir: &Path) -> Result<PathBuf, String> {
    if !dir.exists() {
        return Err(format!("Chosen folder does not exist: {}", dir.display()));
    }
    if !dir.is_dir() {
        return Err(format!("Chosen path is not a folder: {}", dir.display()));
    }
    let canon = fs::canonicalize(dir)
        .map_err(|e| format!("Could not resolve chosen folder: {e}"))?;
    Ok(canon)
}

/// Strict sandbox path resolver:
/// Guarantees the returned path ALWAYS lives strictly inside `canonical_root`
/// (blocking `..` escapes, external absolute paths, drive hops, UNC paths, and symlinks/junctions
/// pointing outside `canonical_root`).
pub fn resolve_in_workspace(
    canonical_root: &Path,
    raw_path: &str,
    allow_root: bool,
) -> Result<(PathBuf, String), String> {
    let trimmed = raw_path.trim();
    if trimmed.contains('\0') {
        return Err("Invalid null byte in path".into());
    }

    let candidate_rel = if trimmed.is_empty() || trimmed == "." {
        if !allow_root {
            return Err("Refusing destructive operation on the workspace root folder itself".into());
        }
        PathBuf::new()
    } else {
        let path = Path::new(trimmed);
        if path.is_absolute() || path.components().any(|c| matches!(c, Component::Prefix(_) | Component::RootDir)) {
            return Err("Use a relative path inside the chosen workspace folder.".into());
        }
        path.to_path_buf()
    };

    // Normalize lexical components safely without letting '..' escape above root
    let mut normalized_parts: Vec<std::ffi::OsString> = Vec::new();
    for comp in candidate_rel.components() {
        match comp {
            Component::CurDir => {}
            Component::Normal(seg) => normalized_parts.push(seg.to_os_string()),
            Component::ParentDir => {
                if normalized_parts.pop().is_none() {
                    return Err(format!(
                        "Access denied: path traversal '{}' escapes the chosen folder",
                        trimmed
                    ));
                }
            }
            Component::RootDir | Component::Prefix(_) => {
                return Err(format!("Access denied: invalid path prefix in '{}'", trimmed));
            }
        }
    }

    if normalized_parts.is_empty() && !allow_root {
        return Err("Refusing operation on the workspace root folder itself".into());
    }

    let mut full = canonical_root.to_path_buf();
    for part in &normalized_parts {
        full.push(part);
    }

    // Verify canonicalized deepest existing ancestor is STILL strictly inside canonical_root
    // (defeats Windows directory junctions / symlinks pointing outside the chosen folder).
    let mut probe = full.as_path();
    let mut tail: Vec<std::ffi::OsString> = Vec::new();
    while !probe.exists() {
        let Some(name) = probe.file_name() else {
            break;
        };
        tail.push(name.to_os_string());
        let Some(parent) = probe.parent() else {
            break;
        };
        probe = parent;
    }

    let canon_existing = fs::canonicalize(probe)
        .map_err(|e| format!("Failed resolving path inside chosen folder: {e}"))?;
    if !canon_existing.starts_with(canonical_root) {
        return Err(format!(
            "Access denied: symlink/junction target '{}' escapes your chosen folder",
            display_clean_path(&canon_existing)
        ));
    }

    let mut verified = canon_existing;
    for seg in tail.into_iter().rev() {
        verified.push(seg);
    }
    if !verified.starts_with(canonical_root) {
        return Err("Access denied: resolved path escapes your chosen folder".into());
    }

    let rel_display = normalized_parts
        .iter()
        .map(|s| s.to_string_lossy().to_string())
        .collect::<Vec<_>>()
        .join("/");
    let rel_clean = if rel_display.is_empty() {
        ".".into()
    } else {
        rel_display
    };

    Ok((verified, rel_clean))
}

fn should_skip_recursive(name: &str) -> bool {
    matches!(
        name,
        ".git" | "node_modules" | "target" | "dist" | "build" | "__pycache__" | ".next" | ".venv"
    )
}

fn collect_entries(
    canonical_root: &Path,
    dir: &Path,
    recursive: bool,
    depth: usize,
    max_depth: usize,
    include_hidden: bool,
    out: &mut Vec<WorkspaceEntry>,
) -> Result<(), String> {
    if out.len() >= 500 {
        return Ok(());
    }
    let read = fs::read_dir(dir).map_err(|e| format!("Could not read directory: {e}"))?;
    // Bound enumeration before sorting; results are already capped at 500.
    let mut children: Vec<_> = read.flatten().take(5_000).collect();
    children.sort_by_key(|e| {
        let is_dir = e.file_type().map(|t| t.is_dir()).unwrap_or(false);
        (!is_dir, e.file_name().to_string_lossy().to_lowercase())
    });

    for entry in children {
        if out.len() >= 500 {
            break;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if !include_hidden && name.starts_with('.') {
            continue;
        }

        let path = entry.path();
        // Enforce symlink/junction containment during directory traversal
        let Ok(canon_child) = fs::canonicalize(&path) else {
            continue;
        };
        if !canon_child.starts_with(canonical_root) {
            continue;
        }

        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        let is_dir = meta.is_dir();
        let size_bytes = if is_dir { 0 } else { meta.len() };
        let modified_ms = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);

        let rel = canon_child
            .strip_prefix(canonical_root)
            .map(|p| p.to_string_lossy().replace('\\', "/"))
            .unwrap_or_else(|_| name.clone());

        out.push(WorkspaceEntry {
            name: name.clone(),
            rel_path: rel,
            is_dir,
            size_bytes,
            modified_ms,
        });

        if is_dir && recursive && depth < max_depth && !should_skip_recursive(&name) {
            let _ = collect_entries(
                canonical_root,
                &canon_child,
                true,
                depth + 1,
                max_depth,
                include_hidden,
                out,
            );
        }
    }
    Ok(())
}

pub fn list_dir(
    root: &Path,
    rel_path: &str,
    recursive: bool,
    max_depth: usize,
    include_hidden: bool,
) -> Result<Vec<WorkspaceEntry>, String> {
    let canonical_root = validate_chosen_root(root)?;
    let (target, _) = resolve_in_workspace(&canonical_root, rel_path, true)?;
    if !target.is_dir() {
        return Err(format!("'{}' is not a folder", rel_path));
    }
    let mut out = Vec::new();
    collect_entries(
        &canonical_root,
        &target,
        recursive,
        0,
        max_depth.min(6),
        include_hidden,
        &mut out,
    )?;
    Ok(out)
}

pub fn read_file_slice(
    root: &Path,
    rel_path: &str,
    start_line: usize,
    limit: usize,
) -> Result<String, String> {
    let canonical_root = validate_chosen_root(root)?;
    let (target, clean_rel) = resolve_in_workspace(&canonical_root, rel_path, false)?;
    if !target.exists() {
        return Err(format!("File not found: {clean_rel}"));
    }
    if !target.is_file() {
        return Err(format!("'{clean_rel}' is not a regular file; use list_dir for folders."));
    }

    use std::io::Read;
    let file = fs::File::open(&target).map_err(|e| format!("Failed reading '{clean_rel}': {e}"))?;
    let mut bytes = Vec::new();
    file.take(2 * 1024 * 1024 + 1).read_to_end(&mut bytes).map_err(|e| format!("Failed reading '{clean_rel}': {e}"))?;
    if bytes.len() > 2 * 1024 * 1024 {
        return Err(format!("File '{clean_rel}' is larger than 2 MB; split it before reading."));
    }
    if bytes.iter().take(4096).any(|&b| b == 0) {
        return Err(format!(
            "'{clean_rel}' appears to be a binary file ({} bytes).",
            bytes.len()
        ));
    }

    let text = String::from_utf8_lossy(&bytes);
    let lines: Vec<&str> = text.lines().collect();
    let total = lines.len();
    let start_idx = start_line.saturating_sub(1).min(total);
    let max_lines = limit.clamp(1, 500);
    let end_idx = (start_idx + max_lines).min(total);

    let mut out = format!(
        "File: {clean_rel} (lines {}-{} of {total})\n",
        if total == 0 { 0 } else { start_idx + 1 },
        end_idx
    );
    for (idx, line) in lines[start_idx..end_idx].iter().enumerate() {
        out.push_str(&format!("{:>5}: {line}\n", start_idx + idx + 1));
    }
    if end_idx < total {
        out.push_str(&format!(
            "... ({} more lines; call read_file with start_line={})\n",
            total - end_idx,
            end_idx + 1
        ));
    }
    Ok(out)
}

/// Read a complete UTF-8 text file for the manual editor, without lossy conversion.
pub fn read_editor_file(root: &Path, rel_path: &str) -> Result<String, String> {
    use std::io::Read;
    let root = validate_chosen_root(root)?;
    let (target, clean) = resolve_in_workspace(&root, rel_path, false)?;
    if !target.is_file() { return Err(format!("'{clean}' is not a regular file.")); }
    let file = fs::File::open(&target).map_err(|e| format!("Could not open '{clean}': {e}"))?;
    let mut bytes = Vec::new();
    file.take(2 * 1024 * 1024 + 1).read_to_end(&mut bytes).map_err(|e| format!("Could not read '{clean}': {e}"))?;
    if bytes.len() > 2 * 1024 * 1024 { return Err("File is too large for the editor (2 MB limit).".into()); }
    if bytes.contains(&0) { return Err("Binary files cannot be edited as text.".into()); }
    String::from_utf8(bytes).map_err(|_| "This file is not valid UTF-8 and cannot be edited as text.".into())
}

pub fn validate_editor_content(content: &str) -> Result<(), String> {
    if content.len() > 2 * 1024 * 1024 { return Err("File is too large for the editor (2 MB limit).".into()); }
    if content.as_bytes().contains(&0) { return Err("Binary files cannot be saved from the text editor.".into()); }
    Ok(())
}

/// Avoid overwriting a file that changed since the editor loaded it.
pub fn save_editor_file(root: &Path, rel_path: &str, expected: &str, content: &str) -> Result<String, String> {
    validate_editor_content(content)?;
    use std::io::Write;
    if read_editor_file(root, rel_path)? != expected { return Err("The file changed on disk. Reopen it before saving your edits.".into()); }
    if content == expected { return Ok("No changes to save.".into()); }
    let root = validate_chosen_root(root)?;
    let (target, clean) = resolve_in_workspace(&root, rel_path, false)?;
    let parent = target.parent().ok_or("Invalid file path.")?;
    let temporary = parent.join(format!(".parley-edit-{}.tmp", uuid::Uuid::new_v4()));
    let mut file = fs::OpenOptions::new().write(true).create_new(true).open(&temporary).map_err(|e| format!("Could not prepare '{clean}': {e}"))?;
    let result = (|| -> Result<(), String> {
        file.write_all(content.as_bytes()).map_err(|e| format!("Could not write '{clean}': {e}"))?;
        file.sync_all().map_err(|e| format!("Could not save '{clean}': {e}"))?;
        drop(file);
        let permissions = fs::metadata(&target).map_err(|e| format!("Could not inspect '{clean}': {e}"))?.permissions();
        fs::set_permissions(&temporary, permissions).map_err(|e| format!("Could not preserve permissions on '{clean}': {e}"))?;
        if read_editor_file(&root, rel_path)? != expected { return Err("The file changed on disk. Reopen it before saving your edits.".into()); }
        fs::rename(&temporary, &target).map_err(|e| format!("Could not replace '{clean}': {e}"))?;
        Ok(())
    })();
    let _ = fs::remove_file(&temporary);
    result?;
    Ok(format!("Saved {clean}"))
}

pub fn write_file_in_workspace(
    root: &Path,
    rel_path: &str,
    content: &str,
) -> Result<String, String> {
    let canonical_root = validate_chosen_root(root)?;
    let (target, clean_rel) = resolve_in_workspace(&canonical_root, rel_path, false)?;
    if target.is_dir() {
        return Err(format!("'{clean_rel}' is a directory"));
    }
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed creating folders: {e}"))?;
    }
    // Re-verify after parent dir creation
    let (verified, _) = resolve_in_workspace(&canonical_root, &clean_rel, false)?;
    fs::write(&verified, content).map_err(|e| format!("Failed writing '{clean_rel}': {e}"))?;
    Ok(format!("Wrote {} bytes to {clean_rel}", content.len()))
}

/// Create a new file without replacing an existing file or link.
pub fn create_file_in_workspace(root: &Path, rel_path: &str, content: &str) -> Result<String, String> {
    use std::io::Write;
    let canonical_root = validate_chosen_root(root)?;
    let (target, clean_rel) = resolve_in_workspace(&canonical_root, rel_path, false)?;
    let parent = target.parent().ok_or("Invalid file path.")?;
    let temporary = parent.join(format!(".parley-create-{}.tmp", uuid::Uuid::new_v4()));
    let mut file = fs::OpenOptions::new().write(true).create_new(true).open(&temporary)
        .map_err(|e| format!("Could not prepare '{clean_rel}': {e}"))?;
    let result = (|| -> Result<(), String> {
        file.write_all(content.as_bytes()).map_err(|e| format!("Could not write '{clean_rel}': {e}"))?;
        file.sync_all().map_err(|e| format!("Could not save '{clean_rel}': {e}"))?;
        drop(file);
        fs::hard_link(&temporary, &target).map_err(|e| format!("Could not create '{clean_rel}': {e}"))?;
        Ok(())
    })();
    let _ = fs::remove_file(&temporary);
    result?;
    Ok(format!("Created {clean_rel}"))
}

pub fn edit_file_in_workspace(
    root: &Path,
    rel_path: &str,
    old_text: &str,
    new_text: &str,
) -> Result<String, String> {
    let canonical_root = validate_chosen_root(root)?;
    let (target, clean_rel) = resolve_in_workspace(&canonical_root, rel_path, false)?;
    if !target.is_file() {
        return Err(format!("File not found: {clean_rel}"));
    }
    if old_text.is_empty() {
        return Err("old_text must not be empty".into());
    }

    let original =
        fs::read_to_string(&target).map_err(|e| format!("Failed reading '{clean_rel}': {e}"))?;
    let count = original.matches(old_text).count();
    if count == 0 {
        return Err(format!(
            "old_text did not match anything in '{clean_rel}'. Read the file first to copy exact text."
        ));
    }
    if count > 1 {
        return Err(format!(
            "old_text matched {count} places in '{clean_rel}'. Provide a slightly larger unique snippet."
        ));
    }

    let updated = original.replacen(old_text, new_text, 1);
    fs::write(&target, &updated).map_err(|e| format!("Failed saving '{clean_rel}': {e}"))?;
    Ok(format!("Edited {clean_rel} successfully"))
}

pub fn create_dir_in_workspace(root: &Path, rel_path: &str) -> Result<String, String> {
    let canonical_root = validate_chosen_root(root)?;
    let (target, clean_rel) = resolve_in_workspace(&canonical_root, rel_path, false)?;
    fs::create_dir_all(&target).map_err(|e| format!("Failed creating folder '{clean_rel}': {e}"))?;
    Ok(format!("Created folder {clean_rel}"))
}

pub fn move_entry_in_workspace(
    root: &Path,
    from_rel: &str,
    to_rel: &str,
) -> Result<String, String> {
    let canonical_root = validate_chosen_root(root)?;
    let (src, clean_src) = resolve_in_workspace(&canonical_root, from_rel, false)?;
    let (dst, clean_dst) = resolve_in_workspace(&canonical_root, to_rel, false)?;
    if !src.exists() {
        return Err(format!("Source does not exist: {clean_src}"));
    }
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::rename(&src, &dst)
        .map_err(|e| format!("Failed moving '{clean_src}' -> '{clean_dst}': {e}"))?;
    Ok(format!("Moved {clean_src} -> {clean_dst}"))
}

pub fn delete_entry_in_workspace(root: &Path, rel_path: &str) -> Result<String, String> {
    let canonical_root = validate_chosen_root(root)?;
    let (target, clean_rel) = resolve_in_workspace(&canonical_root, rel_path, false)?;
    if !target.exists() {
        return Err(format!("Path does not exist: {clean_rel}"));
    }
    if target.is_dir() {
        fs::remove_dir_all(&target)
            .map_err(|e| format!("Failed deleting folder '{clean_rel}': {e}"))?;
        Ok(format!("Deleted folder {clean_rel}"))
    } else {
        fs::remove_file(&target)
            .map_err(|e| format!("Failed deleting file '{clean_rel}': {e}"))?;
        Ok(format!("Deleted file {clean_rel}"))
    }
}

pub fn search_in_workspace(
    root: &Path,
    query: &str,
    sub_path: &str,
    max_results: usize,
) -> Result<String, String> {
    let canonical_root = validate_chosen_root(root)?;
    let (start_dir, _) = resolve_in_workspace(&canonical_root, sub_path, true)?;
    let q = query.trim();
    if q.is_empty() {
        return Err("Search query cannot be empty".into());
    }
    let q_lower = q.to_lowercase();
    let limit = max_results.clamp(1, 100);

    let mut entries = Vec::new();
    collect_entries(&canonical_root, &start_dir, true, 0, 5, false, &mut entries)?;

    let mut hits = Vec::new();
    for entry in entries {
        if hits.len() >= limit {
            break;
        }
        if entry.rel_path.to_lowercase().contains(&q_lower) {
            hits.push(format!("[name] {}", entry.rel_path));
        }
        if entry.is_dir || entry.size_bytes > 512 * 1024 {
            continue;
        }
        let Ok((abs, _)) = resolve_in_workspace(&canonical_root, &entry.rel_path, false) else {
            continue;
        };
        use std::io::Read;
        if !abs.is_file() { continue; }
        let Ok(file) = fs::File::open(&abs) else { continue };
        let mut bytes = Vec::new();
        if file.take(512 * 1024 + 1).read_to_end(&mut bytes).is_err() || bytes.len() > 512 * 1024 { continue; }
        if bytes.iter().take(1024).any(|&b| b == 0) {
            continue;
        }
        let text = String::from_utf8_lossy(&bytes);
        for (idx, line) in text.lines().enumerate() {
            if line.to_lowercase().contains(&q_lower) {
                let snippet: String = line.trim().chars().take(160).collect();
                hits.push(format!("{}:{}: {snippet}", entry.rel_path, idx + 1));
                if hits.len() >= limit {
                    break;
                }
            }
        }
    }

    let note = "Search is depth-limited, scans at most 500 entries and skips files above 512 KiB; results may be incomplete.";
    if hits.is_empty() {
        Ok(format!("No matches found for '{q}'. {note}"))
    } else {
        Ok(format!("{note}\n{}", hits.join("\n")))
    }
}

pub fn openai_tool_definitions(read_only: bool) -> Value {
    let mut defs = vec![
        json!({
            "type": "function",
            "function": {
                "name": "list_dir",
                "description": "List files and subfolders inside the user's chosen folder.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "path": { "type": "string", "description": "Relative path inside the folder (use '.' for root)" },
                        "recursive": { "type": "boolean", "description": "Whether to traverse nested subfolders" }
                    },
                    "required": ["path"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "search_files",
                "description": "Search filenames and file text contents inside the user's chosen folder.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "query": { "type": "string", "description": "Text or filename substring to search for" },
                        "path": { "type": "string", "description": "Optional relative subfolder (default '.')" }
                    },
                    "required": ["query"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "read_file",
                "description": "Read a text file inside the user's chosen folder with line numbers.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "path": { "type": "string", "description": "Relative path to the file" },
                        "start_line": { "type": "integer", "description": "1-based start line (default 1)" },
                        "limit": { "type": "integer", "description": "Max lines to read (default 250)" }
                    },
                    "required": ["path"]
                }
            }
        }),
    ];

    if !read_only {
        defs.extend([
            json!({
                "type": "function",
                "function": {
                    "name": "write_file",
                    "description": "Create or overwrite a file inside the user's chosen folder.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "path": { "type": "string", "description": "Relative path to write" },
                            "content": { "type": "string", "description": "Full text content to write" }
                        },
                        "required": ["path", "content"]
                    }
                }
            }),
            json!({
                "type": "function",
                "function": {
                    "name": "edit_file",
                    "description": "Replace a unique exact snippet inside an existing file in the user's chosen folder.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "path": { "type": "string", "description": "Relative path to edit" },
                            "old_text": { "type": "string", "description": "Exact existing snippet to match once" },
                            "new_text": { "type": "string", "description": "Replacement text" }
                        },
                        "required": ["path", "old_text", "new_text"]
                    }
                }
            }),
            json!({
                "type": "function",
                "function": {
                    "name": "create_dir",
                    "description": "Create a subfolder inside the user's chosen folder.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "path": { "type": "string", "description": "Relative folder path to create" }
                        },
                        "required": ["path"]
                    }
                }
            }),
            json!({
                "type": "function",
                "function": {
                    "name": "move_entry",
                    "description": "Rename or move a file or subfolder strictly within the user's chosen folder.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "from_path": { "type": "string", "description": "Current relative path" },
                            "to_path": { "type": "string", "description": "New relative path" }
                        },
                        "required": ["from_path", "to_path"]
                    }
                }
            }),
            json!({
                "type": "function",
                "function": {
                    "name": "delete_entry",
                    "description": "Delete a file or subfolder inside the user's chosen folder.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "path": { "type": "string", "description": "Relative path to delete" }
                        },
                        "required": ["path"]
                    }
                }
            }),
        ]);
    }

    Value::Array(defs)
}

pub fn execute_workspace_tool(
    root: &Path,
    read_only: bool,
    call_id: &str,
    tool_name: &str,
    args: &Value,
) -> ToolExecutionRecord {
    let target_path = args
        .get("path")
        .or_else(|| args.get("from_path"))
        .and_then(|v| v.as_str())
        .unwrap_or(".")
        .to_string();

    let is_write_tool = matches!(
        tool_name,
        "write_file" | "create_file" | "edit_file" | "create_dir" | "move_entry" | "delete_entry"
    );

    if read_only && is_write_tool {
        let msg = "Workspace is currently set to Read-Only mode. Switch to Full Access to modify files.".to_string();
        return ToolExecutionRecord {
            id: call_id.to_string(),
            tool_name: tool_name.to_string(),
            target_path,
            summary: format!("Blocked write ({tool_name}) in Read-Only mode"),
            ok: false,
            output_preview: msg,
        };
    }

    // Never coerce missing or mistyped mutation fields to empty strings. In
    // particular, a missing content field must not erase an existing file.
    let required_strings: &[&str] = match tool_name {
        "write_file" | "create_file" => &["path", "content"],
        "edit_file" => &["path", "old_text", "new_text"],
        "create_dir" | "delete_entry" => &["path"],
        "move_entry" => &["from_path", "to_path"],
        _ => &[],
    };
    if required_strings.iter().any(|key| args.get(*key).and_then(Value::as_str).is_none()) {
        return ToolExecutionRecord {
            id: call_id.to_string(), tool_name: tool_name.to_string(), target_path,
            summary: format!("Blocked invalid arguments for {tool_name}"), ok: false,
            output_preview: "Required tool arguments are missing or have the wrong type. No changes were made.".into(),
        };
    }

    let res: Result<String, String> = match tool_name {
        "list_dir" => {
            let p = args.get("path").and_then(|v| v.as_str()).unwrap_or(".");
            let recursive = args.get("recursive").and_then(|v| v.as_bool()).unwrap_or(false);
            list_dir(root, p, recursive, 3, false).map(|entries| {
                let listing = if entries.is_empty() {
                    "(no visible entries found)".to_string()
                } else {
                    entries
                        .into_iter()
                        .map(|e| {
                            if e.is_dir {
                                format!("[DIR]  {}/", e.rel_path)
                            } else {
                                format!("[FILE] {} ({} bytes)", e.rel_path, e.size_bytes)
                            }
                        })
                        .collect::<Vec<_>>()
                        .join("\n")
                };
                format!("Listing is bounded and may be incomplete.\n{listing}")
            })
        }
        "search_files" => {
            let q = args.get("query").and_then(|v| v.as_str()).unwrap_or("");
            let p = args.get("path").and_then(|v| v.as_str()).unwrap_or(".");
            search_in_workspace(root, q, p, 50)
        }
        "read_file" => {
            let p = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
            let start = args.get("start_line").and_then(|v| v.as_u64()).unwrap_or(1) as usize;
            let limit = args.get("limit").and_then(|v| v.as_u64()).unwrap_or(250) as usize;
            read_file_slice(root, p, start, limit)
        }
        "create_file" => {
            let p = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
            let c = args.get("content").and_then(|v| v.as_str()).unwrap_or("");
            create_file_in_workspace(root, p, c)
        }
        "write_file" => {
            let p = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
            let c = args.get("content").and_then(|v| v.as_str()).unwrap_or("");
            write_file_in_workspace(root, p, c)
        }
        "edit_file" => {
            let p = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
            let old = args.get("old_text").and_then(|v| v.as_str()).unwrap_or("");
            let new = args.get("new_text").and_then(|v| v.as_str()).unwrap_or("");
            edit_file_in_workspace(root, p, old, new)
        }
        "create_dir" => {
            let p = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
            create_dir_in_workspace(root, p)
        }
        "move_entry" => {
            let from = args.get("from_path").and_then(|v| v.as_str()).unwrap_or("");
            let to = args.get("to_path").and_then(|v| v.as_str()).unwrap_or("");
            move_entry_in_workspace(root, from, to)
        }
        "delete_entry" => {
            let p = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
            delete_entry_in_workspace(root, p)
        }
        _ => Err(format!("Unknown tool: {tool_name}")),
    };

    match res {
        Ok(output) => {
            let truncated = output.chars().count() > 600;
            let preview: String = output.chars().take(600).collect();
            let summary = match tool_name {
                "list_dir" => format!("Listed {}", target_path),
                "search_files" => format!("Searched {}", target_path),
                "read_file" => format!("Read {}", target_path),
                "write_file" => format!("Wrote {}", target_path),
                "create_file" => format!("Created {}", target_path),
                "edit_file" => format!("Edited {}", target_path),
                "create_dir" => format!("Created folder {}", target_path),
                "move_entry" => format!("Moved {}", target_path),
                "delete_entry" => format!("Deleted {}", target_path),
                _ => tool_name.to_string(),
            };
            ToolExecutionRecord {
                id: call_id.to_string(),
                tool_name: tool_name.to_string(),
                target_path,
                summary,
                ok: true,
                output_preview: if truncated {
                    format!("{preview}…")
                } else {
                    output
                },
            }
        }
        Err(err) => ToolExecutionRecord {
            id: call_id.to_string(),
            tool_name: tool_name.to_string(),
            target_path: target_path.clone(),
            summary: format!("Failed {tool_name} on {target_path}"),
            ok: false,
            output_preview: err,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_write_content_never_erases_a_file() {
        let root = std::env::temp_dir().join(format!("parley-invalid-write-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("note"), "keep").unwrap();
        for args in [json!({"path":"note"}), json!({"path":"note", "content":null}), json!({"path":"note", "content":42})] {
            let result = execute_workspace_tool(&root, false, "one", "write_file", &args);
            assert!(!result.ok);
            assert_eq!(fs::read_to_string(root.join("note")).unwrap(), "keep");
        }
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn explicitly_empty_write_content_is_allowed() {
        let root = std::env::temp_dir().join(format!("parley-empty-write-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&root).unwrap();
        let result = execute_workspace_tool(&root, false, "one", "create_file", &json!({"path":"empty", "content":""}));
        assert!(result.ok);
        assert_eq!(fs::read(root.join("empty")).unwrap(), b"");
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn malformed_edit_does_not_remove_matched_text() {
        let root = std::env::temp_dir().join(format!("parley-invalid-edit-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("note"), "keep").unwrap();
        let result = execute_workspace_tool(&root, false, "one", "edit_file", &json!({"path":"note", "old_text":"keep"}));
        assert!(!result.ok);
        assert_eq!(fs::read_to_string(root.join("note")).unwrap(), "keep");
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn unicode_tool_preview_only_marks_real_truncation() {
        let root = std::env::temp_dir().join(format!("parley-unicode-preview-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("note"), "α".repeat(400)).unwrap();
        let record = execute_workspace_tool(&root, true, "one", "read_file", &json!({"path":"note"}));
        assert!(record.ok);
        assert!(!record.output_preview.ends_with('…'));
        fs::write(root.join("note"), "α".repeat(700)).unwrap();
        let record = execute_workspace_tool(&root, true, "two", "read_file", &json!({"path":"note"}));
        assert!(record.output_preview.ends_with('…'));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn tool_listing_reports_it_may_be_incomplete() {
        let root = std::env::temp_dir().join(format!("parley-list-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("note"), "content").unwrap();
        let result = execute_workspace_tool(&root, true, "one", "list_dir", &json!({"path":"."}));
        assert!(result.ok);
        assert!(result.output_preview.starts_with("Listing is bounded and may be incomplete."));
        assert!(result.output_preview.contains("note"));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn workspace_search_reports_its_limits() {
        let root = std::env::temp_dir().join(format!("parley-search-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("notes"), "hello world\n").unwrap();
        let found = search_in_workspace(&root, "hello", ".", 10).unwrap();
        assert!(found.starts_with("Search is depth-limited"));
        assert!(found.contains("notes:1: hello world"));
        let empty = search_in_workspace(&root, "unmatched", ".", 10).unwrap();
        assert!(empty.contains("results may be incomplete"));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn workspace_readers_reject_directories() {
        let root = std::env::temp_dir().join(format!("parley-read-dir-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(root.join("sub")).unwrap();
        assert!(read_editor_file(&root, "sub").is_err());
        assert!(read_file_slice(&root, "sub", 1, 10).is_err());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn workspace_reads_and_editor_reject_oversized_files() {
        let root = std::env::temp_dir().join(format!("parley-read-limit-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&root).unwrap();
        let file = fs::File::create(root.join("large")).unwrap();
        file.set_len(2 * 1024 * 1024 + 1).unwrap();
        drop(file);
        assert!(read_editor_file(&root, "large").is_err());
        assert!(read_file_slice(&root, "large", 1, 1).is_err());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn editor_content_validation_has_a_bounded_size() {
        assert!(validate_editor_content(&"a".repeat(2 * 1024 * 1024)).is_ok());
        assert!(validate_editor_content(&"a".repeat(2 * 1024 * 1024 + 1)).is_err());
        assert!(validate_editor_content("bad\0text").is_err());
    }

    #[test]
    fn editor_preserves_full_text_and_rejects_stale_or_binary_input() {
        let base = std::env::temp_dir().join(format!("parley-editor-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&base).unwrap();
        let original = format!("{}tail", "line\r\n".repeat(400));
        fs::write(base.join("text"), &original).unwrap();
        assert_eq!(read_editor_file(&base, "text").unwrap(), original);
        fs::write(base.join("text"), "changed externally").unwrap();
        assert!(save_editor_file(&base, "text", &original, "edited").is_err());
        assert_eq!(fs::read_to_string(base.join("text")).unwrap(), "changed externally");
        assert!(save_editor_file(&base, "text", "changed externally", "bad\0text").is_err());
        assert_eq!(fs::read_to_string(base.join("text")).unwrap(), "changed externally");
        save_editor_file(&base, "text", "changed externally", "edited\r\n").unwrap();
        assert_eq!(fs::read(base.join("text")).unwrap(), b"edited\r\n");
        assert!(!fs::read_dir(&base).unwrap().any(|entry| entry.unwrap().file_name().to_string_lossy().starts_with(".parley-edit-")));
        fs::write(base.join("binary"), b"a\0b").unwrap();
        assert!(read_editor_file(&base, "binary").is_err());
        fs::write(base.join("invalid"), [0xff]).unwrap();
        assert!(read_editor_file(&base, "invalid").is_err());
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn undo_like_editor_save_refuses_external_changes() {
        let root = std::env::temp_dir().join(format!("parley-undo-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("note"), "before").unwrap();
        save_editor_file(&root, "note", "before", "after").unwrap();
        fs::write(root.join("note"), "external change").unwrap();
        assert!(save_editor_file(&root, "note", "after", "before").is_err());
        assert_eq!(fs::read_to_string(root.join("note")).unwrap(), "external change");
        fs::write(root.join("note"), "after").unwrap();
        save_editor_file(&root, "note", "after", "before").unwrap();
        assert_eq!(fs::read_to_string(root.join("note")).unwrap(), "before");
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn sandbox_blocks_escape_and_allows_nested_rw() {
        let base = std::env::temp_dir().join(format!("parley-ws-test-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(base.join("sub")).unwrap();
        let canon = validate_chosen_root(&base).unwrap();

        assert!(resolve_in_workspace(&canon, "../outside.txt", false).is_err());
        assert!(resolve_in_workspace(&canon, "sub/../../outside.txt", false).is_err());
        assert!(resolve_in_workspace(&canon, "/etc/passwd", false).is_err());
        assert!(resolve_in_workspace(&canon, &canon.join("sub/inside.txt").to_string_lossy(), false).is_err());
        assert!(resolve_in_workspace(&canon, ".", false).is_err());
        assert!(resolve_in_workspace(&canon, ".", true).is_ok());

        assert!(create_file_in_workspace(&canon, "missing/new.txt", "content").is_err());
        assert!(!canon.join("missing").exists());
        create_file_in_workspace(&canon, "sub/new.txt", "first").unwrap();
        assert!(create_file_in_workspace(&canon, "sub/new.txt", "second").is_err());
        assert_eq!(fs::read_to_string(canon.join("sub/new.txt")).unwrap(), "first");
        assert!(!fs::read_dir(canon.join("sub")).unwrap().any(|entry| entry.unwrap().file_name().to_string_lossy().starts_with(".parley-create-")));

        let wrote = write_file_in_workspace(&canon, "sub/hello.txt", "line1\nline2\n").unwrap();
        assert!(wrote.contains("sub/hello.txt"));

        let edited = edit_file_in_workspace(&canon, "sub/hello.txt", "line2", "line2_edited").unwrap();
        assert!(edited.contains("Edited"));

        let read = read_file_slice(&canon, "sub/hello.txt", 1, 20).unwrap();
        assert!(read.contains("line2_edited"));

        let moved = move_entry_in_workspace(&canon, "sub/hello.txt", "sub/renamed.txt").unwrap();
        assert!(moved.contains("renamed.txt"));

        let deleted = delete_entry_in_workspace(&canon, "sub/renamed.txt").unwrap();
        assert!(deleted.contains("Deleted"));

        let _ = fs::remove_dir_all(&base);
    }
}
