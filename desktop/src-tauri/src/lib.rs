mod db;
mod downloader;
mod engine;
mod hardware;
mod models;
mod voice;

use std::path::{Path, PathBuf};
use std::sync::Arc;
use tauri::{AppHandle, Manager, RunEvent, State};

use crate::db::Database;
use crate::downloader::{download_model_task, open_folder_in_os, scan_models_in_dir, DownloadManager};
use crate::engine::{resolve_engine_dir, ChatDoneEvent, EngineManager, PromptTurn};
use crate::hardware::{detect_hardware, get_disk_space};
use crate::models::{
    curated_pc_models, AppSettings, ChatMessage, Conversation, CuratedModel, DiskSpaceInfo,
    EngineStatus, HardwareProfile, LocalModelEntry, PersonalityPreset,
};
use crate::voice::{list_offline_tts_voices, listen_offline_speech, SpeechListenResult};
use tauri::Emitter;

struct AppState {
    db: Arc<Database>,
    downloader: Arc<DownloadManager>,
    engine: Arc<EngineManager>,
    default_model_dir: PathBuf,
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
fn delete_local_model(model_path: String, mmproj_path: Option<String>) -> Result<(), String> {
    let mp = Path::new(&model_path);
    if mp.exists() {
        std::fs::remove_file(mp).map_err(|e| e.to_string())?;
    }
    if let Some(mmp) = mmproj_path {
        let p = Path::new(&mmp);
        if p.exists() {
            let _ = std::fs::remove_file(p);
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
) -> Result<(), String> {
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
        )
        .await
}

#[tauri::command]
async fn cancel_chat_stream(
    app: AppHandle,
    state: State<'_, AppState>,
    stream_id: String,
) -> Result<(), String> {
    state.engine.cancel_stream().await;
    let _ = app.emit(
        "chat-done",
        ChatDoneEvent {
            stream_id,
            cancelled: true,
            tokens_per_sec: None,
            token_count: None,
            error: None,
        },
    );
    Ok(())
}

#[tauri::command]
fn list_personalities(state: State<'_, AppState>) -> Result<Vec<PersonalityPreset>, String> {
    state.db.list_personalities()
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

            let db_path = local_data.join("luai.db");
            let db = Arc::new(
                Database::open(&db_path, &default_model_dir.to_string_lossy())
                    .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))?,
            );

            app.manage(AppState {
                db,
                downloader: Arc::new(DownloadManager::default()),
                engine: Arc::new(EngineManager::default()),
                default_model_dir,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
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
            cancel_chat_stream,
            list_personalities,
            save_personality,
            delete_personality,
            list_conversations,
            create_conversation,
            update_conversation_meta,
            delete_conversation,
            list_messages,
            save_message,
            delete_messages_from,
            export_markdown_file,
            read_image_as_data_url,
            listen_speech_once,
            get_windows_tts_voices,
        ])
        .build(tauri::generate_context!())
        .expect("failed building Luai Desktop")
        .run(|app_handle, event| {
            if let RunEvent::Exit = event {
                let state = app_handle.state::<AppState>();
                tauri::async_runtime::block_on(state.engine.shutdown_blocking());
            }
        });
}
