use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::VecDeque;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::Mutex;
use zip::write::SimpleFileOptions;
use zip::CompressionMethod;

pub const BRIDGE_PORT: u16 = 47821;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BridgeStatus {
    pub bridge_port: u16,
    pub running: bool,
    pub extension_connected: bool,
    pub arena_tab_open: bool,
    pub agent_mode_ready: bool,
    pub signed_in_hint: bool,
    pub tab_url: Option<String>,
    pub tab_title: Option<String>,
    pub last_heartbeat_ms: u64,
    pub busy: bool,
    pub active_prompt_id: Option<String>,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BridgePromptJob {
    pub prompt_id: String,
    pub conversation_id: String,
    pub text: String,
    pub images: Vec<String>,
    pub require_agent_mode: bool,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BridgeStreamEvent {
    pub prompt_id: String,
    pub content: String,
    pub thinking: String,
    pub status_text: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BridgeCompleteEvent {
    pub prompt_id: String,
    pub content: String,
    pub thinking: String,
    pub error: Option<String>,
}

struct BridgeInner {
    status: BridgeStatus,
    queue: VecDeque<BridgePromptJob>,
    in_flight: Option<BridgePromptJob>,
    cancel_prompt_id: Option<String>,
}

pub struct ArenaBridge {
    inner: Mutex<BridgeInner>,
}

impl Default for ArenaBridge {
    fn default() -> Self {
        Self {
            inner: Mutex::new(BridgeInner {
                status: BridgeStatus {
                    bridge_port: BRIDGE_PORT,
                    running: false,
                    extension_connected: false,
                    arena_tab_open: false,
                    agent_mode_ready: false,
                    signed_in_hint: false,
                    tab_url: None,
                    tab_title: None,
                    last_heartbeat_ms: 0,
                    busy: false,
                    active_prompt_id: None,
                    note: "Install the Parley Bridge in your browser and keep arena.ai open in Agent Mode.".into(),
                },
                queue: VecDeque::new(),
                in_flight: None,
                cancel_prompt_id: None,
            }),
        }
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

impl ArenaBridge {
    pub async fn get_status(&self) -> BridgeStatus {
        let mut g = self.inner.lock().await;
        let now = now_ms();
        let fresh = g.status.last_heartbeat_ms > 0
            && now.saturating_sub(g.status.last_heartbeat_ms) <= 8_000;
        if !fresh && g.status.extension_connected {
            g.status.extension_connected = false;
            g.status.arena_tab_open = false;
            g.status.agent_mode_ready = false;
            g.status.note = "Extension disconnected — check that Chrome/Edge is open.".into();
        }
        g.status.clone()
    }

    pub async fn enqueue_prompt(
        &self,
        app: &AppHandle,
        job: BridgePromptJob,
    ) -> Result<(), String> {
        let st = {
            let mut g = self.inner.lock().await;
            let now = now_ms();
            let connected = g.status.last_heartbeat_ms > 0
                && now.saturating_sub(g.status.last_heartbeat_ms) <= 10_000;
            if !connected {
                return Err(
                    "Browser extension is not connected yet. Open Experimental tab to install/enable the Parley Bridge extension."
                        .into(),
                );
            }
            if !g.status.arena_tab_open {
                return Err(
                    "No open arena.ai tab detected in your browser. Open https://arena.ai (signed in, Agent Mode) in a background tab."
                        .into(),
                );
            }
            g.cancel_prompt_id = None;
            g.status.active_prompt_id = Some(job.prompt_id.clone());
            g.status.busy = true;
            g.queue.push_back(job);
            g.status.clone()
        };
        let _ = app.emit("bridge-status", st);
        Ok(())
    }

    pub async fn cancel_prompt(&self, app: &AppHandle, prompt_id: &str) {
        let st = {
            let mut g = self.inner.lock().await;
            g.queue.retain(|j| j.prompt_id != prompt_id);
            if g.in_flight.as_ref().map(|j| j.prompt_id.as_str()) == Some(prompt_id) {
                g.cancel_prompt_id = Some(prompt_id.to_string());
                g.in_flight = None;
            }
            g.status.busy = false;
            g.status.active_prompt_id = None;
            g.status.clone()
        };
        let _ = app.emit("bridge-status", st);
        let _ = app.emit(
            "bridge-complete",
            BridgeCompleteEvent {
                prompt_id: prompt_id.to_string(),
                content: String::new(),
                thinking: String::new(),
                error: Some("Stopped by user".into()),
            },
        );
    }

    pub fn spawn_server(self: &Arc<Self>, app: AppHandle) {
        let bridge = Arc::clone(self);
        tauri::async_runtime::spawn(async move {
            let listener = match TcpListener::bind(("127.0.0.1", BRIDGE_PORT)).await {
                Ok(l) => l,
                Err(e) => {
                    let mut g = bridge.inner.lock().await;
                    g.status.running = false;
                    g.status.note = format!("Bridge port {BRIDGE_PORT} unavailable: {e}");
                    let _ = app.emit("bridge-status", g.status.clone());
                    return;
                }
            };

            {
                let mut g = bridge.inner.lock().await;
                g.status.running = true;
                let _ = app.emit("bridge-status", g.status.clone());
            }

            loop {
                let Ok((stream, _)) = listener.accept().await else {
                    continue;
                };
                let bridge_c = Arc::clone(&bridge);
                let app_c = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = handle_http_connection(stream, bridge_c, app_c).await;
                });
            }
        });
    }
}

async fn read_http_request(stream: &mut TcpStream) -> Result<(String, String, Vec<u8>), ()> {
    let mut buf = Vec::with_capacity(4096);
    let mut tmp = [0u8; 4096];
    let header_end;

    loop {
        let n = stream.read(&mut tmp).await.map_err(|_| ())?;
        if n == 0 {
            return Err(());
        }
        buf.extend_from_slice(&tmp[..n]);
        if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            header_end = pos + 4;
            break;
        }
        if buf.len() > 64 * 1024 {
            return Err(());
        }
    }

    let head_str = String::from_utf8_lossy(&buf[..header_end]).to_string();
    let mut lines = head_str.lines();
    let first_line = lines.next().ok_or(())?;
    let mut parts = first_line.split_whitespace();
    let method = parts.next().unwrap_or("GET").to_uppercase();
    let path = parts.next().unwrap_or("/").to_string();

    let mut content_length = 0usize;
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            if k.trim().eq_ignore_ascii_case("content-length") {
                content_length = v.trim().parse::<usize>().unwrap_or(0);
            }
        }
    }

    content_length = content_length.min(16 * 1024 * 1024);
    while buf.len() < header_end + content_length {
        let n = stream.read(&mut tmp).await.map_err(|_| ())?;
        if n == 0 {
            break;
        }
        buf.extend_from_slice(&tmp[..n]);
    }

    let body = buf[header_end..buf.len().min(header_end + content_length)].to_vec();
    Ok((method, path, body))
}

async fn write_http_response(
    stream: &mut TcpStream,
    status_line: &str,
    body_json: &str,
) -> Result<(), ()> {
    let resp = format!(
        "HTTP/1.1 {status_line}\r\n\
         Content-Type: application/json; charset=utf-8\r\n\
         Access-Control-Allow-Origin: *\r\n\
         Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n\
         Access-Control-Allow-Headers: Content-Type, X-Parley-Bridge\r\n\
         Access-Control-Allow-Private-Network: true\r\n\
         Content-Length: {}\r\n\
         Connection: close\r\n\r\n{}",
        body_json.len(),
        body_json
    );
    stream.write_all(resp.as_bytes()).await.map_err(|_| ())?;
    let _ = stream.flush().await;
    Ok(())
}

async fn handle_http_connection(
    mut stream: TcpStream,
    bridge: Arc<ArenaBridge>,
    app: AppHandle,
) -> Result<(), ()> {
    let (method, path, body) = read_http_request(&mut stream).await?;

    if method == "OPTIONS" {
        return write_http_response(&mut stream, "204 No Content", "").await;
    }

    let route = path.split('?').next().unwrap_or("/");
    let payload: Value = if body.is_empty() {
        json!({})
    } else {
        serde_json::from_slice(&body).unwrap_or_else(|_| json!({}))
    };

    match (method.as_str(), route) {
        ("GET", "/bridge/ping") => {
            let st = bridge.get_status().await;
            let json_str = json!({
                "ok": true,
                "app": "Parley",
                "port": BRIDGE_PORT,
                "agentModeOnly": true,
                "status": st
            })
            .to_string();
            write_http_response(&mut stream, "200 OK", &json_str).await
        }

        ("POST", "/bridge/bridge-chat") => {
            // A chat was opened in the tab with shift held, so the extension is
            // treating it as a bridge chat. Nothing is stored: the bridge chat
            // is a property of the tab's conversation, and the extension only
            // reports it so the app can say which chat it is. An unmatched route
            // here would make the extension's post fail and log an error for
            // something harmless, which is why it exists at all.
            let json_str = json!({ "ok": true }).to_string();
            write_http_response(&mut stream, "200 OK", &json_str).await
        }

        ("POST", "/bridge/heartbeat") => {
            let (st, next_job, cancel_id) = {
                let mut g = bridge.inner.lock().await;
                let arena_open = payload
                    .get("arenaTabOpen")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                let agent_ready = payload
                    .get("agentModeReady")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                let signed_in = payload
                    .get("signedInHint")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(true);
                let busy = payload
                    .get("busy")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);

                g.status.running = true;
                g.status.extension_connected = true;
                g.status.arena_tab_open = arena_open;
                g.status.agent_mode_ready = agent_ready;
                g.status.signed_in_hint = signed_in;
                g.status.tab_url = payload
                    .get("tabUrl")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());
                g.status.tab_title = payload
                    .get("tabTitle")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());
                g.status.last_heartbeat_ms = now_ms();
                g.status.busy = busy || g.in_flight.is_some();

                g.status.note = if !arena_open {
                    "Extension connected! Open https://arena.ai in any background tab (Agent Mode).".into()
                } else if !signed_in {
                    "arena.ai tab open — please sign in on arena.ai in your browser.".into()
                } else if !agent_ready {
                    "arena.ai tab open — switching / waiting for Agent Mode.".into()
                } else {
                    "Connected to arena.ai (Agent Mode Ready) in background tab.".into()
                };

                let next_job = if g.in_flight.is_none() && !busy {
                    if let Some(job) = g.queue.pop_front() {
                        g.in_flight = Some(job.clone());
                        g.status.active_prompt_id = Some(job.prompt_id.clone());
                        g.status.busy = true;
                        Some(job)
                    } else {
                        None
                    }
                } else {
                    None
                };

                let cancel_id = g.cancel_prompt_id.take();
                (g.status.clone(), next_job, cancel_id)
            };

            let _ = app.emit("bridge-status", st);
            let resp = json!({
                "ok": true,
                "prompt": next_job,
                "cancelPromptId": cancel_id
            })
            .to_string();
            write_http_response(&mut stream, "200 OK", &resp).await
        }

        ("GET", "/bridge/next-prompt") => {
            let (next_job, cancel_id) = {
                let mut g = bridge.inner.lock().await;
                let next_job = if g.in_flight.is_none() {
                    if let Some(job) = g.queue.pop_front() {
                        g.in_flight = Some(job.clone());
                        g.status.active_prompt_id = Some(job.prompt_id.clone());
                        g.status.busy = true;
                        Some(job)
                    } else {
                        None
                    }
                } else {
                    None
                };
                let cancel_id = g.cancel_prompt_id.take();
                (next_job, cancel_id)
            };
            let resp = json!({
                "ok": true,
                "prompt": next_job,
                "cancelPromptId": cancel_id
            })
            .to_string();
            write_http_response(&mut stream, "200 OK", &resp).await
        }

        ("POST", "/bridge/stream") => {
            let prompt_id = payload
                .get("promptId")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let content = payload
                .get("content")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let thinking = payload
                .get("thinking")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let status_text = payload
                .get("statusText")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());

            if !prompt_id.is_empty() {
                let _ = app.emit(
                    "bridge-stream",
                    BridgeStreamEvent {
                        prompt_id,
                        content,
                        thinking,
                        status_text,
                    },
                );
            }
            write_http_response(&mut stream, "200 OK", r#"{"ok":true}"#).await
        }

        ("POST", "/bridge/complete") => {
            let prompt_id = payload
                .get("promptId")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let content = payload
                .get("content")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let thinking = payload
                .get("thinking")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let error = payload
                .get("error")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());

            let st = {
                let mut g = bridge.inner.lock().await;
                if g.in_flight.as_ref().map(|j| j.prompt_id.as_str()) == Some(prompt_id.as_str())
                {
                    g.in_flight = None;
                }
                g.status.busy = !g.queue.is_empty();
                g.status.active_prompt_id = None;
                g.status.clone()
            };

            if !prompt_id.is_empty() {
                let _ = app.emit(
                    "bridge-complete",
                    BridgeCompleteEvent {
                        prompt_id,
                        content,
                        thinking,
                        error,
                    },
                );
            }
            let _ = app.emit("bridge-status", st);
            write_http_response(&mut stream, "200 OK", r#"{"ok":true}"#).await
        }

        _ => write_http_response(&mut stream, "404 Not Found", r#"{"ok":false,"error":"Not found"}"#).await,
    }
}

pub fn resolve_extension_source_dir(app: &AppHandle) -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("extension"));
            candidates.push(dir.join("resources").join("extension"));
        }
    }
    if let Ok(res) = app.path().resource_dir() {
        candidates.push(res.join("resources").join("extension"));
        candidates.push(res.join("extension"));
    }
    candidates.push(
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .join("extension"),
    );

    candidates
        .into_iter()
        .find(|d| d.join("manifest.json").exists())
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| e.to_string())?;
    for entry in fs::read_dir(src).map_err(|e| e.to_string())?.flatten() {
        let path = entry.path();
        let name = entry.file_name();
        if name.to_string_lossy() == ".gitkeep" {
            continue;
        }
        let target = dst.join(name);
        if path.is_dir() {
            copy_dir_recursive(&path, &target)?;
        } else if path.is_file() {
            fs::copy(&path, &target).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

pub fn export_extension_folder(app: &AppHandle, target_parent_dir: &Path) -> Result<String, String> {
    let src = resolve_extension_source_dir(app)
        .ok_or_else(|| "Bundled extension assets were not found inside app resources.".to_string())?;
    let dest = target_parent_dir.join("Parley-Bridge");
    copy_dir_recursive(&src, &dest)?;
    Ok(dest.to_string_lossy().to_string())
}

fn add_dir_to_zip(
    zip: &mut zip::ZipWriter<fs::File>,
    root: &Path,
    cur: &Path,
    options: SimpleFileOptions,
) -> Result<(), String> {
    for entry in fs::read_dir(cur).map_err(|e| e.to_string())?.flatten() {
        let path = entry.path();
        if path.file_name().and_then(|s| s.to_str()) == Some(".gitkeep") {
            continue;
        }
        let rel = path
            .strip_prefix(root)
            .map_err(|e| e.to_string())?
            .to_string_lossy()
            .replace('\\', "/");

        if path.is_dir() {
            zip.add_directory(format!("{rel}/"), options.clone())
                .map_err(|e| e.to_string())?;
            add_dir_to_zip(zip, root, &path, options.clone())?;
        } else if path.is_file() {
            zip.start_file(rel, options.clone()).map_err(|e| e.to_string())?;
            let bytes = fs::read(&path).map_err(|e| e.to_string())?;
            zip.write_all(&bytes).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

pub fn export_extension_zip(app: &AppHandle, dest_zip_path: &Path) -> Result<String, String> {
    let src = resolve_extension_source_dir(app)
        .ok_or_else(|| "Bundled extension assets were not found inside app resources.".to_string())?;
    if let Some(parent) = dest_zip_path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let file = fs::File::create(dest_zip_path).map_err(|e| e.to_string())?;
    let mut zip = zip::ZipWriter::new(file);
    let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    add_dir_to_zip(&mut zip, &src, &src, opts)?;
    zip.finish().map_err(|e| e.to_string())?;
    Ok(dest_zip_path.to_string_lossy().to_string())
}
