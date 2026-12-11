//! Roblox Studio MCP bridge.
//!
//! Roblox ships a local stdio MCP server inside Studio. Parley speaks the
//! JSON-RPC protocol directly, so any cloud model Parley supports can use the
//! same tools through a small, explicit approval loop. The bridge never talks
//! to a remote URL and never stores a Studio credential.
use std::collections::HashMap;
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Serialize;
use serde_json::{json, Value};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, Command};
use tokio::sync::{oneshot, Mutex as AsyncMutex};

const PROTOCOL: &str = "2025-06-18";
const REQUEST_TIMEOUT: Duration = Duration::from_secs(25);
const TOOL_TIMEOUT: Duration = Duration::from_secs(120);

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RobloxTool {
    pub name: String,
    pub description: String,
    pub input_schema: Value,
    pub requires_approval: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RobloxStatus {
    pub available: bool,
    pub connected: bool,
    pub server: String,
    pub tools: Vec<RobloxTool>,
    pub note: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RobloxCall {
    pub tool: String,
    pub text: String,
    pub is_error: bool,
}

pub struct RobloxMcp {
    session: AsyncMutex<Option<Arc<Session>>>,
}

struct Session {
    writer: Arc<AsyncMutex<ChildStdin>>,
    pending: Arc<Mutex<HashMap<u64, oneshot::Sender<Result<Value, String>>>>>,
    next: AtomicU64,
    child: AsyncMutex<Child>,
    tools: Mutex<Vec<RobloxTool>>,
    server: String,
}

fn server_path() -> Result<(String, Vec<String>, PathBuf), String> {
    if let Some(custom) = std::env::var_os("PARLEY_ROBLOX_MCP") {
        let path = PathBuf::from(custom);
        if path.is_file() { return Ok((path.to_string_lossy().to_string(), vec![], path)); }
        return Err("PARLEY_ROBLOX_MCP points to a file that does not exist.".into());
    }
    #[cfg(target_os = "windows")]
    {
        let local = std::env::var_os("LOCALAPPDATA").ok_or("LOCALAPPDATA is unavailable; open Roblox Studio once, then retry.")?;
        let path = PathBuf::from(local).join("Roblox").join("mcp.bat");
        if !path.is_file() {
            return Err("Roblox Studio's MCP launcher was not found. Update Studio, open Assistant → … → Manage MCP Servers, and enable Studio as MCP server.".into());
        }
        Ok(("cmd.exe".into(), vec!["/c".into(), path.to_string_lossy().to_string()], path))
    }
    #[cfg(target_os = "macos")]
    {
        let candidates = [
            PathBuf::from("/Applications/RobloxStudio.app/Contents/MacOS/StudioMCP"),
            PathBuf::from(std::env::var_os("HOME").unwrap_or_default()).join("Applications/RobloxStudio.app/Contents/MacOS/StudioMCP"),
        ];
        for path in candidates {
            if path.is_file() { return Ok((path.to_string_lossy().to_string(), vec![], path)); }
        }
        Err("Roblox Studio's StudioMCP binary was not found in /Applications. Update Studio and enable Studio as MCP server.".into())
    }
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        Err("Roblox Studio's MCP server only runs on Windows and macOS. Set PARLEY_ROBLOX_MCP to a compatible local stdio server if you use one under Wine.".into())
    }
}

fn requires_approval(name: &str) -> bool {
    // Starting and stopping a playtest does not change the place, and the stop
    // half has to be reachable without a click: a session that cannot be closed
    // unattended is a session left running. The loop's other tools are here for
    // the same reason, and every one of them is either read-only or simulated
    // input inside a session that is discarded when it ends.
    let autonomous = matches!(
        name,
        "start_stop_play"
            | "get_console_output"
            | "screen_capture"
            | "character_navigation"
            | "user_keyboard_input"
            | "user_mouse_input"
            | "wait_job_finished"
    );
    if autonomous { return false; }
    !(name.starts_with("script_read")
        || name.starts_with("script_search")
        || name.starts_with("script_grep")
        || name.starts_with("search_")
        || name.starts_with("inspect_")
        || name.starts_with("get_")
        || name.starts_with("list_")
        || name.starts_with("screen_capture")
        || name.starts_with("http_get")
        || name.starts_with("read_")
        || name.starts_with("wait_")
        || name.starts_with("skill"))
}

fn parse_tools(value: &Value) -> Vec<RobloxTool> {
    value.get("tools").and_then(Value::as_array).map(|tools| tools.iter().filter_map(|tool| {
        let name = tool.get("name")?.as_str()?.to_string();
        Some(RobloxTool {
            name: name.clone(),
            description: tool.get("description").and_then(Value::as_str).unwrap_or("").to_string(),
            input_schema: tool.get("inputSchema").cloned().unwrap_or_else(|| json!({"type":"object"})),
            requires_approval: requires_approval(&name),
        })
    }).collect()).unwrap_or_default()
}

impl Session {
    async fn write(&self, message: &Value) -> Result<(), String> {
        let mut line = serde_json::to_vec(message).map_err(|_| "Could not encode an MCP message.")?;
        line.push(b'\n');
        let mut writer = self.writer.lock().await;
        writer.write_all(&line).await.map_err(|_| "Roblox Studio's MCP server closed the connection. Reconnect and keep Studio open.")?;
        writer.flush().await.map_err(|_| "Could not flush the Roblox MCP request.")?;
        Ok(())
    }

    async fn request(&self, method: &str, params: Value, timeout: Duration) -> Result<Value, String> {
        let id = self.next.fetch_add(1, Ordering::SeqCst);
        let (sender, receiver) = oneshot::channel();
        self.pending.lock().map_err(|_| "Roblox MCP state is unavailable.")?.insert(id, sender);
        let message = json!({"jsonrpc":"2.0","id":id,"method":method,"params":params});
        if let Err(error) = self.write(&message).await {
            if let Ok(mut pending) = self.pending.lock() { pending.remove(&id); }
            return Err(error);
        }
        match tokio::time::timeout(timeout, receiver).await {
            Ok(Ok(result)) => result,
            Ok(Err(_)) => Err("Roblox MCP closed before answering.".into()),
            Err(_) => {
                if let Ok(mut pending) = self.pending.lock() { pending.remove(&id); }
                Err(format!("Roblox Studio did not answer `{method}` in time. Check that Studio is open with a place loaded."))
            }
        }
    }

    async fn stop(&self) {
        if let Ok(mut pending) = self.pending.lock() {
            for (_, sender) in pending.drain() { let _ = sender.send(Err("Roblox MCP disconnected.".into())); }
        }
        let mut child = self.child.lock().await;
        let _ = child.start_kill();
        let _ = child.wait().await;
    }
}

impl RobloxMcp {
    pub fn new() -> Self { Self { session: AsyncMutex::new(None) } }

    pub async fn status(&self) -> RobloxStatus {
        let available = server_path().is_ok();
        let session = self.session.lock().await.clone();
        match session {
            Some(session) => RobloxStatus {
                available,
                connected: true,
                server: session.server.clone(),
                tools: session.tools.lock().map(|tools| tools.clone()).unwrap_or_default(),
                note: "Connected to Roblox Studio over a local stdio MCP server.".into(),
            },
            None => RobloxStatus {
                available,
                connected: false,
                server: String::new(),
                tools: Vec::new(),
                note: if available { "Start Roblox Studio, open a place, then enable Studio as MCP server under Assistant → Manage MCP Servers.".into() } else { server_path().err().unwrap_or_else(|| "Roblox Studio MCP is unavailable.".into()) },
            },
        }
    }

    pub async fn disconnect(&self) {
        let session = self.session.lock().await.take();
        if let Some(session) = session { session.stop().await; }
    }

    pub async fn connect(&self) -> Result<RobloxStatus, String> {
        self.disconnect().await;
        let (program, args, path) = server_path()?;
        let mut command = Command::new(&program);
        command.args(&args).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).kill_on_drop(true);
        #[cfg(target_os = "windows")]
        { command.creation_flags(0x08000000); }
        let mut child = command.spawn().map_err(|_| format!("Could not start Roblox Studio MCP at {}. Update Studio and enable Studio as MCP server.", path.display()))?;
        let stdin = child.stdin.take().ok_or("Roblox MCP did not provide stdin.")?;
        let stdout = child.stdout.take().ok_or("Roblox MCP did not provide stdout.")?;
        let session = Arc::new(Session {
            writer: Arc::new(AsyncMutex::new(stdin)),
            pending: Arc::new(Mutex::new(HashMap::new())),
            next: AtomicU64::new(1),
            child: AsyncMutex::new(child),
            tools: Mutex::new(Vec::new()),
            server: format!("Roblox Studio · {}", path.display()),
        });
        *self.session.lock().await = Some(session.clone());

        // Read replies, and decline unsupported server-initiated requests
        // instead of leaving the server waiting forever.
        let pending = session.pending.clone();
        let writer = session.writer.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(stdout).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let Ok(message) = serde_json::from_str::<Value>(&line) else { continue };
                if let Some(id) = message.get("id").and_then(Value::as_u64) {
                    if message.get("method").is_some() {
                        let reply = json!({"jsonrpc":"2.0","id":id,"error":{"code":-32601,"message":"Parley does not implement this server request."}});
                        let _ = write_line(&writer, &reply).await;
                        continue;
                    }
                    let result = if let Some(error) = message.get("error") {
                        Err(error.get("message").and_then(Value::as_str).unwrap_or("Roblox MCP returned an error.").to_string())
                    } else { Ok(message.get("result").cloned().unwrap_or(Value::Null)) };
                    if let Ok(mut pending) = pending.lock() { if let Some(sender) = pending.remove(&id) { let _ = sender.send(result); } }
                }
            }
            if let Ok(mut pending) = pending.lock() {
                for (_, sender) in pending.drain() { let _ = sender.send(Err("Roblox MCP closed the connection. Is Studio still open?".into())); }
            }
        });

        let initialized = session.request("initialize", json!({
            "protocolVersion": PROTOCOL,
            "capabilities": {},
            "clientInfo": { "name": "Parley", "version": "1.0.0" }
        }), REQUEST_TIMEOUT).await;
        if let Err(error) = initialized {
            self.disconnect().await;
            return Err(format!("{} Keep Roblox Studio open and enable Studio as MCP server in Assistant → Manage MCP Servers.", error));
        }
        let _ = session.write(&json!({"jsonrpc":"2.0","method":"notifications/initialized"})).await;
        let listed = session.request("tools/list", json!({}), REQUEST_TIMEOUT).await;
        let tools = match listed {
            Ok(value) => parse_tools(&value),
            Err(error) => { self.disconnect().await; return Err(error); }
        };
        if tools.is_empty() {
            self.disconnect().await;
            return Err("Roblox Studio connected but exposed no MCP tools. Update Studio and enable Studio as MCP server.".into());
        }
        if let Ok(mut stored) = session.tools.lock() { *stored = tools.clone(); }
        Ok(RobloxStatus { available: true, connected: true, server: session.server.clone(), note: "Connected. Every call can read or change your open place; approve tools you trust.".into(), tools })
    }

    pub async fn call(&self, tool: String, arguments: Value, approved: bool) -> Result<RobloxCall, String> {
        let session = self.session.lock().await.clone().ok_or("Connect Roblox Studio first.")?;
        let meta = session.tools.lock().map_err(|_| "Roblox tool list is unavailable.")?.iter().find(|entry| entry.name == tool).cloned()
            .ok_or("That tool is not in the connected Roblox Studio tool list.")?;
        if meta.requires_approval && !approved {
            return Err("APPROVAL_REQUIRED: this Roblox tool can modify your open place. Review the arguments and approve it explicitly.".into());
        }
        let result = session.request("tools/call", json!({"name": tool, "arguments": arguments}), TOOL_TIMEOUT).await?;
        let is_error = result.get("isError").and_then(Value::as_bool).unwrap_or(false);
        let text = result.get("content").and_then(Value::as_array).map(|items| items.iter().filter_map(|item| {
            if let Some(text) = item.get("text").and_then(Value::as_str) { return Some(text.to_string()); }
            if item.get("type").and_then(Value::as_str) == Some("image") { return Some("[image returned by Roblox Studio]".to_string()); }
            None
        }).collect::<Vec<_>>().join("\n")).unwrap_or_else(|| result.to_string());
        Ok(RobloxCall { tool, text: text.chars().take(200_000).collect(), is_error })
    }
}

async fn write_line(writer: &Arc<AsyncMutex<ChildStdin>>, value: &Value) -> Result<(), String> {
    let mut line = serde_json::to_vec(value).map_err(|_| "Could not encode MCP.")?;
    line.push(b'\n');
    let mut writer = writer.lock().await;
    writer.write_all(&line).await.map_err(|_| "MCP connection closed.".to_string())?;
    writer.flush().await.map_err(|_| "MCP connection closed.".to_string())
}

#[tauri::command]
pub async fn roblox_mcp_status(state: tauri::State<'_, crate::AppState>) -> Result<RobloxStatus, String> {
    Ok(state.roblox.status().await)
}

#[tauri::command]
pub async fn roblox_mcp_connect(state: tauri::State<'_, crate::AppState>) -> Result<RobloxStatus, String> {
    state.roblox.connect().await
}

#[tauri::command]
pub async fn roblox_mcp_disconnect(state: tauri::State<'_, crate::AppState>) -> Result<(), String> {
    state.roblox.disconnect().await;
    Ok(())
}

#[tauri::command]
pub async fn roblox_mcp_call_tool(state: tauri::State<'_, crate::AppState>, tool: String, arguments: Value, approved: bool) -> Result<RobloxCall, String> {
    state.roblox.call(tool, arguments, approved).await
}

#[cfg(test)]
mod tests {
    use super::{parse_tools, requires_approval};
    use serde_json::json;

    #[test]
    fn read_tools_are_separated_from_writes() {
        for name in ["script_read", "script_search", "script_grep", "search_game_tree", "inspect_instance", "get_console_output", "screen_capture", "list_roblox_studios"] {
            assert!(!requires_approval(name), "{name} should be read-only");
        }
        for name in ["multi_edit", "execute_luau", "save_place", "insert_asset", "upload_image", "generate_mesh"] {
            assert!(requires_approval(name), "{name} should require approval");
        }
    }

    #[test]
    fn the_playtest_loop_runs_without_a_card() {
        // "Start and stop a playtest yourself" is exactly this list. It used to
        // require approval, so the model could ask for a play session and the
        // person had to press a button to start it and another to end it.
        for name in ["start_stop_play", "get_console_output", "screen_capture", "character_navigation", "user_keyboard_input", "user_mouse_input"] {
            assert!(!requires_approval(name), "{name} should run unattended");
        }
        // Writing still asks. This is the line that must not move.
        for name in ["multi_edit", "execute_luau", "save_place"] {
            assert!(requires_approval(name), "{name} still changes the place");
        }
    }

    #[test]
    fn tool_schema_is_parsed_without_exposing_unknown_fields() {
        let tools = parse_tools(&json!({"tools":[
            {"name":"script_read","description":"Read a script","inputSchema":{"type":"object"}},
            {"name":"execute_luau","description":"Run code","inputSchema":{"type":"object","properties":{"code":{"type":"string"}}}}
        ]}));
        assert_eq!(tools.len(), 2);
        assert!(!tools[0].requires_approval);
        assert!(tools[1].requires_approval);
        assert_eq!(tools[1].input_schema["properties"]["code"]["type"], "string");
    }
}
