//! Arena API credentials and model discovery. Secrets never enter the database.
use serde::Deserialize;
use std::time::Duration;
use zeroize::Zeroizing;

#[cfg(target_os = "windows")]
fn credential() -> Result<keyring::Entry, String> {
    keyring::Entry::new("app.parley.desktop.arena", "api-key")
        .map_err(|_| "Windows Credential Manager is unavailable.".to_string())
}

#[tauri::command]
pub fn arena_save_api_key(key: String) -> Result<(), String> {
    let key = Zeroizing::new(key);
    let key = key.trim();
    if key.is_empty() || key.len() > 4096 || key.chars().any(char::is_control) {
        return Err("Enter a valid Arena API key.".into());
    }
    #[cfg(target_os = "windows")]
    { credential()?.set_password(key).map_err(|_| "Could not save the key in Windows Credential Manager.".into()) }
    #[cfg(not(target_os = "windows"))]
    { Err("Arena API key storage is currently supported only on Windows.".into()) }
}

#[tauri::command]
pub fn arena_delete_api_key() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        match credential()?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(_) => Err("Could not remove the key from Windows Credential Manager.".into()),
        }
    }
    #[cfg(not(target_os = "windows"))]
    { Err("Arena API key storage is currently supported only on Windows.".into()) }
}

pub(crate) fn api_key() -> Result<Zeroizing<String>, String> {
    #[cfg(target_os = "windows")]
    { credential()?.get_password().map(Zeroizing::new).map_err(|_| "No Arena API key was found. Save one in settings.".into()) }
    #[cfg(not(target_os = "windows"))]
    { Err("Arena API key storage is currently supported only on Windows.".into()) }
}

#[derive(Deserialize)]
struct Model { id: String }
#[derive(Deserialize)]
struct ModelList { data: Vec<Model> }

#[tauri::command]
pub async fn arena_list_api_models() -> Result<Vec<String>, String> {
    let key = api_key()?;
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(20))
        .build().map_err(|_| "Could not initialize the Arena connection.".to_string())?;
    let response = client.get("https://api.arena.ai/v1/models")
        .bearer_auth(key.as_str())
        .send().await.map_err(|_| "Could not reach Arena. Check your internet connection and retry.".to_string())?;
    let status = response.status();
    if status == reqwest::StatusCode::UNAUTHORIZED || status == reqwest::StatusCode::FORBIDDEN {
        return Err("Arena rejected the key. Check the key and account access.".into());
    }
    if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
        let wait = response.headers().get(reqwest::header::RETRY_AFTER)
            .and_then(|h| h.to_str().ok()).and_then(|s| s.parse::<u64>().ok());
        return Err(match wait {
            Some(seconds) => format!("Arena rate limit reached. Retry after {seconds} seconds."),
            None => "Arena rate limit reached. Wait and retry.".into(),
        });
    }
    if status == reqwest::StatusCode::PAYMENT_REQUIRED { return Err("Arena requires available account funds. Check your balance or choose an eligible model.".into()); }
    if !status.is_success() {
        return Err(format!("Arena model discovery returned HTTP {}. Retry later.", status.as_u16()));
    }
    let list: ModelList = response.json().await.map_err(|_| "Arena returned an invalid model list. Retry later.".to_string())?;
    Ok(list.data.into_iter().map(|model| model.id).collect())
}


/// Streams the official OpenAI-compatible chat endpoint. No server response body
/// is placed in errors because it may contain sensitive request information.
pub(crate) async fn stream_chat(
    app: tauri::AppHandle,
    stream_id: &str,
    key: Zeroizing<String>,
    model: String,
    mut messages: Vec<serde_json::Value>,
    max_tokens: u32,
    mut session: crate::command_session::CommandSession,
    workspace_root: Option<std::path::PathBuf>,
    read_only: bool,
    snapshots: Option<std::path::PathBuf>,
    commands_enabled: bool,
) -> Result<(), String> {
    use futures_util::StreamExt;
    use tauri::Emitter;
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(300))
        .build().map_err(|_| "Could not initialize the Arena connection.".to_string())?;
    for round in 0..10 {
        let response = client.post("https://api.arena.ai/v1/chat/completions")
            .bearer_auth(key.as_str())
            .json(&serde_json::json!({"model": model, "messages": messages, "stream": true, "max_tokens": max_tokens}))
            .send().await.map_err(|_| "Could not reach Arena. Check your connection and retry.".to_string())?;
        let status = response.status();
        if status == reqwest::StatusCode::UNAUTHORIZED || status == reqwest::StatusCode::FORBIDDEN {
            return Err("Arena rejected the key. Check the key and account access.".into());
        }
        if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
            let wait = response.headers().get(reqwest::header::RETRY_AFTER)
                .and_then(|h| h.to_str().ok()).and_then(|s| s.parse::<u64>().ok());
            return Err(match wait {
                Some(seconds) => format!("Arena rate limit reached. Retry after {seconds} seconds."),
                None => "Arena rate limit reached. Wait and retry.".into(),
            });
        }
        if status == reqwest::StatusCode::PAYMENT_REQUIRED { return Err("Arena requires available account funds. Check your balance or choose an eligible model.".into()); }
        if !status.is_success() {
            return Err(format!("Arena returned HTTP {}. Check the selected model and retry.", status.as_u16()));
        }
        let mut bytes = response.bytes_stream();
        let mut pending = Vec::new();
        let mut done = false;
        let mut action_finished = false;
        let mut content = String::new();
        let mut watchdog = crate::command_watchdog::Watchdog::default();
        let mut commands = Vec::new();
        while let Some(chunk) = bytes.next().await {
            let chunk = chunk.map_err(|_| "Arena connection interrupted. Retry your message.".to_string())?;
            pending.extend_from_slice(&chunk);
            while let Some(pos) = pending.iter().position(|b| *b == b'\n') {
                if !crate::engine::valid_stream_line(&pending[..pos]) { return Err("Arena sent invalid or oversized stream data.".into()); }
                let line = std::str::from_utf8(&pending[..pos]).map_err(|_| "Arena sent invalid stream data.".to_string())?.trim().to_owned();
                pending.drain(..=pos);
                let Some(data) = line.strip_prefix("data:").map(str::trim) else { continue };
                if data == "[DONE]" { done = true; break; }
                if data.is_empty() { continue; }
                let event: serde_json::Value = serde_json::from_str(data).map_err(|_| "Arena sent invalid stream data.".to_string())?;
                if event.get("error").is_some() { return Err("Arena could not complete the request. Check your model and account, then retry.".into()); }
                if crate::engine::malformed_stream_delta(&event["choices"][0]["delta"]) { return Err("Arena sent invalid stream data. No commands in this round were run.".into()); }
                if crate::engine::unexpected_post_finish_delta(action_finished, &event["choices"][0]["delta"]) {
                    return Err("Arena sent data after completing the response. No commands in this round were run.".into());
                }
                let finish_reason = event["choices"][0]["finish_reason"].as_str();
                if crate::engine::action_finish_reason(finish_reason) { action_finished = true; }
                if crate::engine::incomplete_finish_reason(finish_reason) {
                    return Err("Arena response was truncated or filtered. No commands in this round were run; retry with a shorter request.".into());
                }
                let delta = &event["choices"][0]["delta"];
                let text = delta["content"].as_str().unwrap_or("");
                let reasoning = delta["reasoning_content"].as_str().unwrap_or("");
                if content.len().saturating_add(text.len()) > crate::engine::MAX_STREAM_TEXT_BYTES {
                    return Err("Arena response exceeded the size limit. Retry with a shorter answer.".into());
                }
                if !text.is_empty() {
                    let available = 11usize.saturating_sub(commands.len());
                    if commands_enabled { commands.extend(watchdog.feed(text).into_iter().take(available)); }
                    content.push_str(text);
                }
                if !text.is_empty() || !reasoning.is_empty() {
                    let _ = app.emit("chat-delta", crate::engine::ChatDeltaEvent {
                        stream_id: stream_id.to_owned(), content_delta: text.to_owned(), thinking_delta: reasoning.to_owned(),
                    });
                }
            }
            if done { break; }
            if pending.len() > 1024 * 1024 { return Err("Arena sent an oversized stream event.".into()); }
        }
        if !done { return Err("Arena stream ended unexpectedly. Retry your message.".into()); }
        if commands_enabled && watchdog.exceeded_limits() { return Err("The response exceeded the text-command limit. No text commands in this round were run.".into()); }
        let available = 11usize.saturating_sub(commands.len());
        commands.extend(watchdog.finish().into_iter().take(available));
        if commands_enabled && watchdog.exceeded_limits() { return Err("The response exceeded the text-command limit. No text commands in this round were run.".into()); }
        if commands.is_empty() { return Ok(()); }
        if !action_finished { return Err("Arena did not confirm a complete response. No commands in this round were run.".into()); }
        if round == 9 { return Err("The command follow-up limit was reached. Continue in a new message.".into()); }
        if session.actions_exhausted() { return Err("The action limit for this response was reached. Continue in a new message.".into()); }
        messages.push(serde_json::json!({"role":"assistant", "content":content}));
        tokio::task::yield_now().await; // Allow cancellation before beginning synchronous file work.
        let results = crate::engine::dispatch_commands(&app, stream_id, &mut session, &commands, workspace_root.as_deref(), read_only, snapshots.as_deref());
        messages.push(serde_json::json!({"role":"user", "content":crate::engine::private_command_results(results)}));
        let _ = app.emit("chat-delta", crate::engine::ChatDeltaEvent { stream_id: stream_id.to_owned(), content_delta: "\n\n".into(), thinking_delta: String::new() });
    }
    Ok(())
}
