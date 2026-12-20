mod providers;
mod command_session;
mod command_snapshots;
mod command_watchdog;
mod bridge;
mod calls;
mod ci;
mod roblox;
mod db;
mod downloader;
mod engine;
mod hardware;
mod models;
mod migration;
mod voice;
mod web;
mod workspace;

use std::path::{Path, PathBuf};
use std::sync::Arc;
use tauri::{AppHandle, Manager, RunEvent, State};

use crate::bridge::{
    export_extension_folder, export_extension_zip, ArenaBridge, BridgePromptJob, BridgeStatus,
};
use crate::db::Database;
use crate::downloader::{download_model_task, open_folder_in_os, scan_models_in_dir, DownloadManager};
use crate::engine::{resolve_engine_dir, ChatDoneEvent, EngineManager, PromptTurn};
use crate::hardware::{detect_hardware, get_disk_space};
use crate::models::{
    curated_pc_models, AppSettings, ChatMessage, Conversation, CuratedModel, DiskSpaceInfo,
    EngineStatus, HardwareProfile, LocalModelEntry, PersonalityPreset, UsageReport,
    parley_bot_personality, PARLEY_BOT_ID,
};
use crate::voice::{list_offline_tts_voices, listen_offline_speech, SpeechListenResult};
use crate::workspace::{
    create_dir_in_workspace, delete_entry_in_workspace, display_clean_path,
    edit_file_in_workspace, list_dir, move_entry_in_workspace, read_file_slice,
    search_in_workspace, validate_chosen_root, write_file_in_workspace, WorkspaceEntry,
};
use tauri::Emitter;

struct AppState {
    db: Arc<Database>,
    downloader: Arc<DownloadManager>,
    engine: Arc<EngineManager>,
    bridge: Arc<ArenaBridge>,
    calls: Arc<calls::CallsManager>,
    default_model_dir: PathBuf,
    pending_write: std::sync::Mutex<Option<command_session::StagedWrite>>,
    ci_running: std::sync::atomic::AtomicBool,
    roblox: std::sync::Arc<roblox::RobloxMcp>,
}

#[tauri::command]
fn get_curated_models() -> Vec<CuratedModel> {
    curated_pc_models()
}

#[tauri::command]
fn get_hardware_profile(app: AppHandle) -> HardwareProfile {
    let engine_dir = resolve_engine_dir(&app);
    detect_hardware(engine_dir.as_ref())
}

#[tauri::command]
fn get_disk_info(path: String) -> DiskSpaceInfo {
    get_disk_space(Path::new(&path))
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    state
        .db
        .load_settings(&state.default_model_dir.to_string_lossy())
}

#[tauri::command]
fn save_settings(state: State<'_, AppState>, settings: AppSettings) -> Result<(), String> {
    if !settings.model_dir.trim().is_empty() {
        let _ = std::fs::create_dir_all(&settings.model_dir);
    }
    state.db.save_settings(&settings)
}

#[tauri::command]
fn set_model_directory(state: State<'_, AppState>, dir: String) -> Result<Vec<LocalModelEntry>, String> {
    let trimmed = dir.trim().to_string();
    if trimmed.is_empty() {
        return Err("Directory path cannot be empty".into());
    }
    std::fs::create_dir_all(&trimmed)
        .map_err(|e| format!("Could not access or create folder '{trimmed}': {e}"))?;

    let mut settings = state
        .db
        .load_settings(&state.default_model_dir.to_string_lossy())?;
    settings.model_dir = trimmed.clone();
    state.db.save_settings(&settings)?;
    Ok(scan_models_in_dir(Path::new(&trimmed)))
}

#[tauri::command]
fn scan_local_models(state: State<'_, AppState>) -> Result<Vec<LocalModelEntry>, String> {
    let settings = state
        .db
        .load_settings(&state.default_model_dir.to_string_lossy())?;
    Ok(scan_models_in_dir(Path::new(&settings.model_dir)))
}

#[tauri::command]
fn open_models_folder(state: State<'_, AppState>) -> Result<(), String> {
    let settings = state
        .db
        .load_settings(&state.default_model_dir.to_string_lossy())?;
    open_folder_in_os(Path::new(&settings.model_dir))
}

#[tauri::command]
fn delete_local_model(
    state: State<'_, AppState>,
    model_path: String,
    mmproj_path: Option<String>,
) -> Result<(), String> {
    let settings = state
        .db
        .load_settings(&state.default_model_dir.to_string_lossy())?;
    let root = validate_chosen_root(Path::new(&settings.model_dir))?;

    let mp = std::fs::canonicalize(Path::new(&model_path))
        .map_err(|e| format!("Model file not accessible: {e}"))?;
    if !mp.starts_with(&root) {
        return Err("Refusing to delete file outside your chosen model directory".into());
    }
    if mp.exists() {
        std::fs::remove_file(&mp).map_err(|e| e.to_string())?;
    }
    if let Some(mmp) = mmproj_path {
        if let Ok(canon_mm) = std::fs::canonicalize(Path::new(&mmp)) {
            if canon_mm.starts_with(&root) && canon_mm.exists() {
                let _ = std::fs::remove_file(&canon_mm);
            }
        }
    }
    Ok(())
}

#[tauri::command]
async fn import_external_gguf(
    state: State<'_, AppState>,
    source_model_path: String,
    source_mmproj_path: Option<String>,
    copy_into_model_dir: bool,
) -> Result<LocalModelEntry, String> {
    let src = PathBuf::from(&source_model_path);
    if !src.exists() {
        return Err("Selected .gguf file does not exist".into());
    }

    let settings = state
        .db
        .load_settings(&state.default_model_dir.to_string_lossy())?;

    let (final_model, final_mmproj) = if copy_into_model_dir {
        let target_dir = PathBuf::from(&settings.model_dir);
        tokio::fs::create_dir_all(&target_dir)
            .await
            .map_err(|e| e.to_string())?;

        let model_name = src
            .file_name()
            .ok_or_else(|| "Invalid model filename".to_string())?;
        let dest_model = target_dir.join(model_name);
        if src != dest_model {
            tokio::fs::copy(&src, &dest_model)
                .await
                .map_err(|e| format!("Failed copying GGUF into model folder: {e}"))?;
        }

        let dest_mmproj = if let Some(ref mp) = source_mmproj_path {
            let mp_src = PathBuf::from(mp);
            if mp_src.exists() {
                if let Some(name) = mp_src.file_name() {
                    let dest = target_dir.join(name);
                    if mp_src != dest {
                        tokio::fs::copy(&mp_src, &dest)
                            .await
                            .map_err(|e| format!("Failed copying mmproj file: {e}"))?;
                    }
                    Some(dest)
                } else {
                    None
                }
            } else {
                None
            }
        } else {
            None
        };
        (dest_model, dest_mmproj)
    } else {
        (
            src,
            source_mmproj_path.map(PathBuf::from).filter(|p| p.exists()),
        )
    };

    let size_bytes = std::fs::metadata(&final_model).map(|m| m.len()).unwrap_or(0);
    let mmproj_size_bytes = final_mmproj
        .as_ref()
        .and_then(|p| std::fs::metadata(p).ok())
        .map(|m| m.len())
        .unwrap_or(0);
    let fname = final_model
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("Imported Model")
        .to_string();

    Ok(LocalModelEntry {
        id: final_model.to_string_lossy().to_string(),
        name: fname
            .strip_suffix(".gguf")
            .unwrap_or(&fname)
            .replace('_', " "),
        model_path: final_model.to_string_lossy().to_string(),
        mmproj_path: final_mmproj.map(|p| p.to_string_lossy().to_string()),
        size_bytes,
        mmproj_size_bytes,
        has_vision: mmproj_size_bytes > 0,
        supports_thinking: fname.to_lowercase().contains("qwen3"),
        curated_id: None,
        fit_note: "Imported GGUF · Tuned automatically at load".into(),
    })
}

#[tauri::command]
async fn start_model_download(
    app: AppHandle,
    state: State<'_, AppState>,
    model_id: String,
    model_url: String,
    model_filename: String,
    mmproj_url: Option<String>,
    mmproj_filename: Option<String>,
) -> Result<(), String> {
    let settings = state
        .db
        .load_settings(&state.default_model_dir.to_string_lossy())?;
    let target_dir = PathBuf::from(&settings.model_dir);
    let mgr = Arc::clone(&state.downloader);

    tokio::spawn(async move {
        let _ = download_model_task(
            app,
            mgr,
            model_id,
            model_url,
            model_filename,
            mmproj_url,
            mmproj_filename,
            target_dir,
        )
        .await;
    });
    Ok(())
}

#[tauri::command]
fn cancel_model_download(state: State<'_, AppState>, model_id: String) {
    state.downloader.cancel(&model_id);
}

#[tauri::command]
async fn get_engine_status(state: State<'_, AppState>) -> Result<EngineStatus, String> {
    Ok(state.engine.get_status().await)
}

#[tauri::command]
async fn get_engine_logs(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    Ok(state.engine.get_logs().await)
}

#[tauri::command]
async fn load_model(
    app: AppHandle,
    state: State<'_, AppState>,
    model_path: String,
    mmproj_path: Option<String>,
    model_name: String,
    supports_thinking: bool,
) -> Result<EngineStatus, String> {
    let mut settings = state
        .db
        .load_settings(&state.default_model_dir.to_string_lossy())?;
    settings.active_model_path = Some(model_path.clone());
    settings.active_mmproj_path = mmproj_path.clone();
    state.db.save_settings(&settings)?;

    let engine_dir = resolve_engine_dir(&app);
    let hw = detect_hardware(engine_dir.as_ref());

    state
        .engine
        .load_model(
            &app,
            PathBuf::from(model_path),
            mmproj_path.map(PathBuf::from),
            model_name,
            supports_thinking,
            &hw,
            &settings,
        )
        .await
}

#[tauri::command]
async fn unload_model(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    state.engine.unload(&app).await;
    Ok(())
}

#[tauri::command]
fn approve_staged_write(app: AppHandle, state: tauri::State<AppState>, id: String) -> Result<(), String> {
    let staged = {
        let mut slot = state.pending_write.lock().map_err(|_| "Approval state is unavailable.")?;
        if slot.is_none() { return Err("No change is waiting for approval.".into()); }
        if slot.as_ref().map_or(true, |item| item.id != id) {
            return Err("A different change is waiting for approval. Review it first.".into());
        }
        slot.take().ok_or("No change is waiting for approval.")?
    };
    // Re-check that the user still has this exact folder connected with write access.
    let settings = state.db.load_settings(&state.default_model_dir.to_string_lossy())?;
    let current_root = settings.workspace_dir.as_deref().map(std::path::Path::new);
    if current_root != Some(staged.root.as_path()) {
        return Err("The connected workspace folder changed. Nothing was written; ask Parley again.".into());
    }
    if staged.read_only || settings.workspace_mode == "read_only" {
        return Err("This folder is read-only. Switch to full access, then ask again.".into());
    }
    let mut session = command_session::CommandSession::default();
    let record = session.dispatch_approved(&staged.command, Some(&staged.root), staged.read_only, staged.snapshot_base.as_deref());
    let _ = app.emit("workspace-changed", true);
    let _ = app.emit("workspace-approval-result", serde_json::json!({ "ok": record.ok, "message": record.output_preview.clone() }));
    let _ = app.emit("chat-tool", engine::ChatToolEvent { stream_id: staged.stream_id, record });
    Ok(())
}

#[tauri::command]
fn deny_staged_write(app: AppHandle, state: tauri::State<AppState>, id: String) -> Result<(), String> {
    let denied = {
        let mut slot = state.pending_write.lock().map_err(|_| "Approval state is unavailable.")?;
        let matches = slot.as_ref().map_or(false, |item| item.id == id);
        if matches { slot.take().is_some() } else { false }
    };
    if denied {
        let _ = app.emit("workspace-approval-result", serde_json::json!({ "ok": false, "message": "You denied the change. Nothing was written." }));
        Ok(())
    } else {
        Err("No change is waiting for approval.".into())
    }
}

#[tauri::command]
fn get_command_reference() -> &'static str {
    crate::engine::COMMAND_PROMPT
}

/// Seconds since the last keyboard or pointer input in the current Windows
/// session. This is a best-effort signal, not proof that a person is absent.
#[tauri::command]
fn get_user_idle_seconds() -> Result<u64, String> {
    #[cfg(target_os = "windows")]
    {
        #[repr(C)] struct LastInputInfo { size: u32, tick: u32 }
        #[link(name = "user32")] extern "system" { fn GetLastInputInfo(info: *mut LastInputInfo) -> i32; }
        #[link(name = "kernel32")] extern "system" { fn GetTickCount() -> u32; }
        let mut info = LastInputInfo { size: std::mem::size_of::<LastInputInfo>() as u32, tick: 0 };
        if unsafe { GetLastInputInfo(&mut info) } == 0 { return Err("Windows idle detection is unavailable.".into()); }
        let now = unsafe { GetTickCount() };
        let elapsed = u64::from(now.wrapping_sub(info.tick)) / 1000;
        // Windows may report non-monotonic injected timestamps. Fail closed
        // rather than treating an implausible wrap as proof of absence.
        if elapsed > 24 * 60 * 60 { return Err("Windows reported an invalid idle duration.".into()); }
        Ok(elapsed)
    }
    #[cfg(not(target_os = "windows"))]
    { Err("Away detection is currently supported only on Windows.".into()) }
}

fn request_is_read_only(mode: &str, force: Option<bool>) -> bool {
    force.unwrap_or(false) || mode != "full"
}

#[cfg(test)]
mod request_permission_tests {
    #[test]
    fn forced_read_only_never_relaxes_workspace_permissions() {
        assert!(super::request_is_read_only("full", Some(true)));
        assert!(super::request_is_read_only("read_only", Some(false)));
        assert!(super::request_is_read_only("unexpected", None));
        assert!(!super::request_is_read_only("full", None));
    }
}

#[tauri::command]
async fn send_arena_api_stream(
    app: AppHandle, state: State<'_, AppState>, stream_id: String, model: String,
    system_prompt: String, history: Vec<PromptTurn>, max_tokens: u32, force_read_only: Option<bool>, provider: Option<String>,
) -> Result<(), String> {
    let settings = state.db.load_settings(&state.default_model_dir.to_string_lossy())?;
    // A selected folder is the permission grant for API file tools. Fail clearly
    // if it no longer exists rather than silently removing access.
    let workspace_root = settings.workspace_dir.as_deref().map(Path::new).map(validate_chosen_root).transpose()?;
    let commands_enabled = workspace_root.is_some();
    state.engine.start_cloud_stream(app, stream_id, provider.unwrap_or_else(|| "arena".into()), model, system_prompt, history, max_tokens, workspace_root, request_is_read_only(&settings.workspace_mode, force_read_only), commands_enabled).await
}

#[tauri::command]
async fn send_chat_stream(
    app: AppHandle,
    state: State<'_, AppState>,
    stream_id: String,
    system_prompt: String,
    history: Vec<PromptTurn>,
    enable_thinking: bool,
    temperature: f32,
    top_p: f32,
    top_k: i32,
    repeat_penalty: f32,
    max_tokens: u32,
    force_read_only: Option<bool>,
) -> Result<(), String> {
    let settings = state
        .db
        .load_settings(&state.default_model_dir.to_string_lossy())?;
    let workspace_root = settings
        .workspace_dir
        .as_deref()
        .map(Path::new)
        .and_then(|p| validate_chosen_root(p).ok());
    let workspace_read_only = request_is_read_only(&settings.workspace_mode, force_read_only);

    state
        .engine
        .start_chat_stream(
            app,
            stream_id,
            system_prompt,
            history,
            enable_thinking,
            temperature,
            top_p,
            top_k,
            repeat_penalty,
            max_tokens,
            workspace_root,
            workspace_read_only,
            settings.internet_enabled,
            settings.command_protocol_enabled,
        )
        .await
}

fn workspace_snapshot_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map(|path| path.join("command-snapshots"))
        .map_err(|_| "Snapshot storage is unavailable; no changes were made.".into())
}

fn require_workspace_root(state: &State<'_, AppState>) -> Result<(PathBuf, bool), String> {
    let settings = state
        .db
        .load_settings(&state.default_model_dir.to_string_lossy())?;
    let Some(raw) = settings.workspace_dir else {
        return Err("No workspace folder selected. Grant access to a folder first.".into());
    };
    let root = validate_chosen_root(Path::new(&raw))?;
    Ok((root, settings.workspace_mode != "full"))
}

#[tauri::command]
fn set_workspace_directory(state: State<'_, AppState>, dir: String) -> Result<String, String> {
    let root = validate_chosen_root(Path::new(dir.trim()))?;
    let clean = display_clean_path(&root);
    let mut settings = state
        .db
        .load_settings(&state.default_model_dir.to_string_lossy())?;
    settings.workspace_dir = Some(clean.clone());
    state.db.save_settings(&settings)?;
    Ok(clean)
}

#[tauri::command]
fn clear_workspace_directory(state: State<'_, AppState>) -> Result<(), String> {
    let mut settings = state
        .db
        .load_settings(&state.default_model_dir.to_string_lossy())?;
    settings.workspace_dir = None;
    state.db.save_settings(&settings)
}

#[tauri::command]
fn ws_list_dir(
    state: State<'_, AppState>,
    rel_path: String,
    recursive: bool,
) -> Result<Vec<WorkspaceEntry>, String> {
    let (root, _) = require_workspace_root(&state)?;
    list_dir(&root, &rel_path, recursive, 3, false)
}

#[tauri::command]
fn ws_search_files(
    state: State<'_, AppState>,
    query: String,
    rel_path: String,
) -> Result<String, String> {
    let (root, _) = require_workspace_root(&state)?;
    search_in_workspace(&root, &query, &rel_path, 60)
}

#[tauri::command]
fn ws_read_file(
    state: State<'_, AppState>,
    rel_path: String,
    start_line: usize,
    limit: usize,
) -> Result<String, String> {
    let (root, _) = require_workspace_root(&state)?;
    read_file_slice(&root, &rel_path, start_line, limit)
}

#[tauri::command]
fn ws_read_editor_file(state: State<'_, AppState>, rel_path: String) -> Result<String, String> {
    let (root, _) = require_workspace_root(&state)?;
    workspace::read_editor_file(&root, &rel_path)
}

#[tauri::command]
fn ws_save_editor_file(app: AppHandle, state: State<'_, AppState>, workspace_dir: String, rel_path: String, expected: String, content: String) -> Result<String, String> {
    let (root, ro) = require_workspace_root(&state)?;
    if ro { return Err("Workspace is in Read-Only mode".into()); }
    if validate_chosen_root(Path::new(&workspace_dir))? != root { return Err("The workspace changed. Reopen the file before saving.".into()); }
    workspace::validate_editor_content(&content)?;
    if workspace::read_editor_file(&root, &rel_path)? != expected { return Err("The file changed on disk. Reopen it before saving your edits.".into()); }
    if content == expected { return Ok("No changes to save.".into()); }
    let snapshots = workspace_snapshot_dir(&app)?;
    command_snapshots::before_mutation(&root, &snapshots, "edit_file", &serde_json::json!({"path": rel_path}))?;
    workspace::save_editor_file(&root, &rel_path, &expected, &content)
}

#[tauri::command]
fn ws_create_file(app: AppHandle, state: State<'_, AppState>, rel_path: String, content: String) -> Result<String, String> {
    let (root, ro) = require_workspace_root(&state)?;
    if ro { return Err("Workspace is in Read-Only mode".into()); }
    let snapshots = workspace_snapshot_dir(&app)?;
    command_snapshots::before_mutation(&root, &snapshots, "create_file", &serde_json::json!({"path": rel_path}))?;
    workspace::create_file_in_workspace(&root, &rel_path, &content)
}

#[tauri::command]
fn ws_write_file(
    app: AppHandle,
    state: State<'_, AppState>,
    rel_path: String,
    content: String,
) -> Result<String, String> {
    let (root, ro) = require_workspace_root(&state)?;
    if ro {
        return Err("Workspace is in Read-Only mode".into());
    }
    let snapshots = workspace_snapshot_dir(&app)?;
    command_snapshots::before_mutation(&root, &snapshots, "write_file", &serde_json::json!({"path": rel_path}))?;
    write_file_in_workspace(&root, &rel_path, &content)
}

#[tauri::command]
fn ws_edit_file(
    app: AppHandle,
    state: State<'_, AppState>,
    rel_path: String,
    old_text: String,
    new_text: String,
) -> Result<String, String> {
    let (root, ro) = require_workspace_root(&state)?;
    if ro {
        return Err("Workspace is in Read-Only mode".into());
    }
    let snapshots = workspace_snapshot_dir(&app)?;
    command_snapshots::before_mutation(&root, &snapshots, "edit_file", &serde_json::json!({"path": rel_path}))?;
    edit_file_in_workspace(&root, &rel_path, &old_text, &new_text)
}

#[tauri::command]
fn ws_create_dir(state: State<'_, AppState>, rel_path: String) -> Result<String, String> {
    let (root, ro) = require_workspace_root(&state)?;
    if ro {
        return Err("Workspace is in Read-Only mode".into());
    }
    let (_, clean) = workspace::resolve_in_workspace(&root, &rel_path, false)?;
    command_snapshots::reject_link_components(&root, &clean)?;
    create_dir_in_workspace(&root, &rel_path)
}

#[tauri::command]
fn ws_move_entry(
    app: AppHandle,
    state: State<'_, AppState>,
    from_path: String,
    to_path: String,
) -> Result<String, String> {
    let (root, ro) = require_workspace_root(&state)?;
    if ro {
        return Err("Workspace is in Read-Only mode".into());
    }
    let snapshots = workspace_snapshot_dir(&app)?;
    command_snapshots::before_mutation(&root, &snapshots, "move_entry", &serde_json::json!({"from_path": from_path, "to_path": to_path}))?;
    move_entry_in_workspace(&root, &from_path, &to_path)
}

#[tauri::command]
fn ws_delete_entry(app: AppHandle, state: State<'_, AppState>, rel_path: String) -> Result<String, String> {
    let (root, ro) = require_workspace_root(&state)?;
    if ro {
        return Err("Workspace is in Read-Only mode".into());
    }
    let (target, clean) = workspace::resolve_in_workspace(&root, &rel_path, false)?;
    command_snapshots::reject_link_components(&root, &clean)?;
    if target.is_file() {
        let snapshots = workspace_snapshot_dir(&app)?;
        command_snapshots::before_mutation(&root, &snapshots, "delete_entry", &serde_json::json!({"path": rel_path}))?;
    }
    delete_entry_in_workspace(&root, &rel_path)
}

#[tauri::command]
fn ws_list_deleted_backups(app: AppHandle, state: State<'_, AppState>) -> Result<Vec<command_snapshots::DeletedFileBackup>, String> {
    let (root, _) = require_workspace_root(&state)?;
    command_snapshots::list_deleted_backups(&root, &workspace_snapshot_dir(&app)?)
}

#[tauri::command]
fn ws_restore_deleted_backup(app: AppHandle, state: State<'_, AppState>, workspace_dir: String, id: String) -> Result<String, String> {
    let (root, ro) = require_workspace_root(&state)?;
    if ro { return Err("Workspace is in Read-Only mode.".into()); }
    if validate_chosen_root(Path::new(&workspace_dir))? != root { return Err("The workspace changed. Refresh the backup list.".into()); }
    let path = command_snapshots::restore_deleted_backup(&root, &workspace_snapshot_dir(&app)?, &id)?;
    let _ = app.emit("workspace-changed", true);
    Ok(path)
}

#[tauri::command]
fn ws_open_snapshots(app: AppHandle) -> Result<(), String> {
    let path = workspace_snapshot_dir(&app)?;
    let metadata = std::fs::symlink_metadata(&path).map_err(|_| "No saved snapshots were found yet.")?;
    if command_snapshots::is_link_or_reparse(&metadata) || !metadata.is_dir() { return Err("Snapshot storage is not a normal directory; inspect it manually.".into()); }
    open_folder_in_os(&path)
}

#[tauri::command]
fn ws_open_in_explorer(state: State<'_, AppState>) -> Result<(), String> {
    let (root, _) = require_workspace_root(&state)?;
    open_folder_in_os(&root)
}

#[tauri::command]
async fn get_bridge_status(state: State<'_, AppState>) -> Result<BridgeStatus, String> {
    Ok(state.bridge.get_status().await)
}

#[tauri::command]
async fn send_arena_bridge_prompt(
    app: AppHandle,
    state: State<'_, AppState>,
    prompt_id: String,
    conversation_id: String,
    text: String,
    instructions: Option<String>,
    images: Vec<String>,
) -> Result<(), String> {
    let job = BridgePromptJob {
        prompt_id,
        conversation_id,
        text,
        instructions,
        images,
        // Direct mode is a supported mode, so this is not a requirement any
        // more. It used to be `true`, which made the extension refuse to send
        // whenever the open tab was not in Agent Mode - a mode the person may
        // have chosen on purpose. A send that refuses to send is the bug class
        // this file has been fixing, so the flag no longer authorises anything:
        // it only asks for a best-effort switch.
        require_agent_mode: false,
        created_at: std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis() as i64)
            .unwrap_or(0),
    };
    state.bridge.enqueue_prompt(&app, job).await
}

#[tauri::command]
async fn cancel_arena_bridge_prompt(
    app: AppHandle,
    state: State<'_, AppState>,
    prompt_id: String,
) -> Result<(), String> {
    state.bridge.cancel_prompt(&app, &prompt_id).await;
    Ok(())
}

#[tauri::command]
async fn set_bridge_choice_auto(state: State<'_, AppState>, enabled: bool) -> Result<bool, String> {
    Ok(state.bridge.set_choice_auto(enabled).await)
}

#[tauri::command]
async fn get_pending_bridge_choices(
    state: State<'_, AppState>,
) -> Result<Vec<crate::bridge::BridgeChoice>, String> {
    Ok(state.bridge.pending_choices().await)
}

#[tauri::command]
async fn answer_bridge_choice(
    app: AppHandle,
    state: State<'_, AppState>,
    choice_id: String,
    chosen: String,
) -> Result<bool, String> {
    Ok(state.bridge.resolve_choice(&app, &choice_id, &chosen).await)
}

#[tauri::command]
fn export_arena_extension_folder(
    app: AppHandle,
    target_parent_dir: String,
) -> Result<String, String> {
    let path = export_extension_folder(&app, Path::new(&target_parent_dir))?;
    let _ = open_folder_in_os(Path::new(&path));
    Ok(path)
}

#[tauri::command]
fn export_arena_extension_zip(
    app: AppHandle,
    dest_zip_path: String,
) -> Result<String, String> {
    let out = export_extension_zip(&app, Path::new(&dest_zip_path))?;
    if let Some(parent) = Path::new(&dest_zip_path).parent() {
        let _ = open_folder_in_os(parent);
    }
    Ok(out)
}

#[tauri::command]
fn open_arena_website() -> Result<(), String> {
    let url = "https://arena.ai";
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        std::process::Command::new("cmd")
            .args(["/C", "start", "", url])
            .creation_flags(0x0800_0000)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(url)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(url)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn cancel_chat_stream(
    app: AppHandle,
    state: State<'_, AppState>,
    stream_id: String,
) -> Result<(), String> {
    if !state.engine.cancel_stream_by_id(&stream_id).await { return Ok(()); }
    let _ = app.emit(
        "chat-done",
        ChatDoneEvent {
            stream_id,
            cancelled: true,
            tokens_per_sec: None,
            token_count: None, input_tokens: None, output_tokens: None,
            error: None,
        },
    );
    Ok(())
}

#[tauri::command]
fn list_personalities(state: State<'_, AppState>) -> Result<Vec<PersonalityPreset>, String> {
    let mut presets = state.db.list_personalities()?;
    // Parley Bot is a feature, not a standing preset. While the feature is off
    // it stays out of the list even if an older build left a row behind.
    let enabled = state
        .db
        .load_settings(&state.default_model_dir.to_string_lossy())
        .map(|s| s.parley_bot_enabled)
        .unwrap_or(false);
    if !enabled {
        presets.retain(|p| p.id != PARLEY_BOT_ID);
    }
    Ok(presets)
}

/// Add or remove the Parley Bot row when the user switches the feature on or
/// off. The list command also filters, so a stale row can never show up, but
/// deleting keeps the database honest about what is enabled.
#[tauri::command]
fn set_parley_bot(state: State<'_, AppState>, enabled: bool) -> Result<(), String> {
    if enabled {
        state.db.upsert_personality(&parley_bot_personality())
    } else {
        state.db.remove_built_in_personality(PARLEY_BOT_ID)
    }
}

#[tauri::command]
fn save_personality(state: State<'_, AppState>, preset: PersonalityPreset) -> Result<(), String> {
    state.db.upsert_personality(&preset)
}

#[tauri::command]
fn delete_personality(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.db.delete_personality(&id)
}

#[tauri::command]
fn list_conversations(state: State<'_, AppState>) -> Result<Vec<Conversation>, String> {
    state.db.list_conversations()
}

/// Usage, spend and streaks for the Statistics screen. The front end sends the
/// local-midnight boundaries so a "day" matches the user's clock, not UTC.
#[tauri::command]
fn get_usage_report(state: State<'_, AppState>, day_starts: Vec<i64>) -> Result<UsageReport, String> {
    state.db.usage_report(&day_starts)
}

#[tauri::command]
fn create_conversation(state: State<'_, AppState>, conv: Conversation) -> Result<(), String> {
    state.db.create_conversation(&conv)
}

#[tauri::command]
fn update_conversation_meta(
    state: State<'_, AppState>,
    id: String,
    title: Option<String>,
    personality_id: Option<String>,
    last_preview: Option<String>,
    updated_at: i64,
) -> Result<(), String> {
    state.db.update_conversation_meta(
        &id,
        title.as_deref(),
        personality_id.as_deref(),
        last_preview.as_deref(),
        updated_at,
    )
}

#[tauri::command]
fn set_conversation_roblox(state: State<'_, AppState>, id: String, roblox: bool) -> Result<(), String> {
    state.db.set_conversation_roblox(&id, roblox)
}

#[tauri::command]
fn delete_conversation(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.db.delete_conversation(&id)
}

#[tauri::command]
fn list_messages(state: State<'_, AppState>, conversation_id: String) -> Result<Vec<ChatMessage>, String> {
    state.db.list_messages(&conversation_id)
}

#[tauri::command]
fn save_message(state: State<'_, AppState>, message: ChatMessage) -> Result<(), String> {
    state.db.upsert_message(&message)
}

#[tauri::command]
fn edit_user_and_truncate(state: State<'_, AppState>, message: ChatMessage, expected: String) -> Result<(), String> {
    state.db.edit_user_and_truncate(&message, &expected)
}
#[tauri::command]
fn truncate_from_message(state: State<'_, AppState>, conversation_id: String, id: String, created_at: i64) -> Result<(), String> {
    state.db.truncate_from_message(&conversation_id, &id, created_at)
}

#[tauri::command]
fn delete_messages_from(
    state: State<'_, AppState>,
    conversation_id: String,
    created_at_inclusive: i64,
) -> Result<(), String> {
    state
        .db
        .delete_messages_from(&conversation_id, created_at_inclusive)
}

#[tauri::command]
fn export_markdown_file(path: String, content: String) -> Result<(), String> {
    std::fs::write(&path, content).map_err(|e| format!("Failed saving file: {e}"))
}

#[tauri::command]
fn read_image_as_data_url(path: String) -> Result<String, String> {
    use base64::Engine as _;
    let p = Path::new(&path);
    let bytes = std::fs::read(p).map_err(|e| format!("Could not read image {}: {e}", p.display()))?;
    let ext = p
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("png")
        .to_lowercase();
    let mime = match ext.as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "bmp" => "image/bmp",
        _ => "image/png",
    };
    let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
    Ok(format!("data:{mime};base64,{encoded}"))
}

#[tauri::command]
async fn listen_speech_once(timeout_secs: u32) -> Result<SpeechListenResult, String> {
    tokio::task::spawn_blocking(move || listen_offline_speech(timeout_secs))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_windows_tts_voices() -> Result<Vec<String>, String> {
    tokio::task::spawn_blocking(list_offline_tts_voices)
        .await
        .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let local_data = app
                .path()
                .app_local_data_dir()
                .unwrap_or_else(|_| PathBuf::from("."));
            let default_model_dir = local_data.join("Models");
            let _ = std::fs::create_dir_all(&default_model_dir);

            let db_path = local_data.join("parley.db");
            migration::migrate_database(&local_data, &db_path)
                .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))?;
            let db = Arc::new(
                Database::open(&db_path, &default_model_dir.to_string_lossy())
                    .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))?,
            );

            let bridge = Arc::new(ArenaBridge::default());
            bridge.spawn_server(app.handle().clone());

            app.manage(AppState {
                db,
                downloader: Arc::new(DownloadManager::default()),
                engine: Arc::new(EngineManager::default()),
                bridge,
                calls: Arc::new(calls::CallsManager::default()),
                default_model_dir,
                pending_write: std::sync::Mutex::new(None),
                ci_running: std::sync::atomic::AtomicBool::new(false),
                roblox: std::sync::Arc::new(roblox::RobloxMcp::new()),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            calls::calls_invite_voice_chat,
            calls::calls_notify_answer,
            calls::calls_is_live,
            calls::calls_message_active,
            calls::calls_message_result,
            calls::calls_detect_lan_addresses,
            calls::calls_start_pairing,
            calls::calls_resume_connection,
            calls::calls_approve_pairing,
            calls::calls_cancel_pairing,
            calls::calls_unpair,
            providers::cloud_provider_status,
            providers::cloud_save_key,
            providers::cloud_delete_key,
            providers::cloud_list_models,
            providers::cloud_test_chat,
            get_curated_models,
            get_hardware_profile,
            get_disk_info,
            get_settings,
            save_settings,
            set_model_directory,
            scan_local_models,
            open_models_folder,
            delete_local_model,
            import_external_gguf,
            start_model_download,
            cancel_model_download,
            get_engine_status,
            get_engine_logs,
            load_model,
            unload_model,
            send_chat_stream,
            send_arena_api_stream,
            get_command_reference,
            approve_staged_write,
            deny_staged_write,
            providers::cloud_provider_balance,
            providers::cloud_classify,
            calls::calls_pairing_status,
            ci::ci_plan,
            ci::ci_run,
            roblox::roblox_mcp_status,
            roblox::roblox_mcp_connect,
            roblox::roblox_mcp_disconnect,
            roblox::roblox_mcp_call_tool,
            get_user_idle_seconds,
            cancel_chat_stream,
            set_workspace_directory,
            clear_workspace_directory,
            ws_list_dir,
            ws_search_files,
            ws_read_file,
            ws_read_editor_file,
            ws_save_editor_file,
            ws_create_file,
            ws_write_file,
            ws_edit_file,
            ws_create_dir,
            ws_move_entry,
            ws_delete_entry,
            ws_open_in_explorer,
            ws_open_snapshots,
            ws_list_deleted_backups,
            ws_restore_deleted_backup,
            get_bridge_status,
            send_arena_bridge_prompt,
            cancel_arena_bridge_prompt,
            get_pending_bridge_choices,
            answer_bridge_choice,
            set_bridge_choice_auto,
            export_arena_extension_folder,
            export_arena_extension_zip,
            open_arena_website,
            list_personalities,
            set_parley_bot,
            save_personality,
            delete_personality,
            list_conversations,
            get_usage_report,
            create_conversation,
            update_conversation_meta,
            set_conversation_roblox,
            delete_conversation,
            list_messages,
            save_message,
            delete_messages_from,
            edit_user_and_truncate,
            truncate_from_message,
            export_markdown_file,
            read_image_as_data_url,
            listen_speech_once,
            crate::voice::transcribe_audio,
            get_windows_tts_voices,
        ])
        .build(tauri::generate_context!())
        .expect("failed building Parley")
        .run(|app_handle, event| {
            if let RunEvent::Exit = event {
                let state = app_handle.state::<AppState>();
                // Never leave a windowless Parley process holding the installed
                // executable indefinitely if a model process or mutex stalls.
                tauri::async_runtime::block_on(async {
                    let _ = tokio::time::timeout(std::time::Duration::from_secs(5), state.engine.shutdown_blocking()).await;
                });
            }
        });
}
