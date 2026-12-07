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

/// Only expose known, non-sensitive gateway codes. Never echo arbitrary
/// upstream error bodies, which may contain request data or credentials.
fn arena_error(status: u16, code: Option<&str>, retry_after: Option<u64>) -> String {
    match (status, code) {
        (401, _) => "Arena rejected the API key. Create or copy an active key from the Arena API dashboard, save it, then test again.".into(),
        (403, _) => "Arena accepted the key but denied access. Check your workspace and model permissions.".into(),
        (402, Some("paid_credits_required")) => "This direct model needs eligible paid or all-model promotional funds. Try coding-router-preview or check your Arena balance.".into(),
        (402, _) => "Arena reports insufficient eligible funds for this request. Check your workspace balance.".into(),
        (429, _) => retry_after.map(|seconds| format!("Arena rate limit reached. Wait {seconds} seconds before retrying.")).unwrap_or_else(|| "Arena rate limit reached. Wait before retrying.".into()),
        (400 | 422, Some("unsupported_model" | "model_not_allowed" | "missing_model")) => "Arena does not allow the selected model. Test the connection and choose an available model ID.".into(),
        (400 | 422, Some("billing_unbounded_request")) => "Arena requires an output-token limit for this request. Check the maximum tokens setting.".into(),
        (413, _) => "The message or attachments are too large for Arena. Remove an attachment or shorten the conversation.".into(),
        (400 | 422, _) => format!("Arena rejected the request (HTTP {status}). Check the model ID and try a new chat without attachments."),
        (500..=599, _) => format!("Arena or the model provider is unavailable (HTTP {status}). Retry later or choose another model."),
        _ => format!("Arena returned HTTP {status}. Check account access and try again."),
    }
}

async fn describe_arena_error(response: reqwest::Response) -> String {
    use futures_util::StreamExt;
    let status = response.status().as_u16();
    let retry = response.headers().get(reqwest::header::RETRY_AFTER).and_then(|v| v.to_str().ok()).and_then(|v| v.parse().ok());
    let mut stream = response.bytes_stream();
    let mut body = Vec::new();
    while let Some(Ok(chunk)) = stream.next().await {
        if body.len() + chunk.len() > 16 * 1024 { break; }
        body.extend_from_slice(&chunk);
    }
    let parsed: Option<serde_json::Value> = serde_json::from_slice(&body).ok();
    let code = parsed.as_ref().and_then(|value| value.get("error")).and_then(|value| value.get("code")).and_then(|value| value.as_str());
    arena_error(status, code, retry)
}

#[cfg(test)]
mod diagnostics_tests {
    use super::arena_error;
    #[test]
    fn useful_errors_do_not_echo_untrusted_codes() {
        assert!(arena_error(401, None, None).contains("API key"));
        assert!(arena_error(403, None, None).contains("permissions"));
        assert!(arena_error(402, Some("paid_credits_required"), None).contains("coding-router-preview"));
        assert!(arena_error(429, None, Some(7)).contains("7 seconds"));
        assert!(arena_error(422, Some("model_not_allowed"), None).contains("model"));
        assert!(!arena_error(400, Some("secret-user-content"), None).contains("secret-user-content"));
    }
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
    if !response.status().is_success() { return Err(describe_arena_error(response).await); }
    let list: ModelList = response.json().await.map_err(|_| "Arena returned an invalid model list. Retry later.".to_string())?;
    Ok(list.data.into_iter().map(|model| model.id).collect())
}


/// A deliberate, low-token, user-triggered test of the actual chat endpoint.
/// The fixed prompt contains no conversation or workspace data; Arena may charge.
#[tauri::command]
pub async fn arena_test_api_chat(model: String) -> Result<String, String> {
    let model = model.trim();
    if model.is_empty() || model.len() > 256 || model.chars().any(char::is_control) { return Err("Choose an Arena model first.".into()); }
    let key = api_key()?;
    let client = reqwest::Client::builder().redirect(reqwest::redirect::Policy::none()).timeout(Duration::from_secs(60)).build().map_err(|_| "Could not initialize the Arena connection.")?;
    let response = client.post("https://api.arena.ai/v1/chat/completions").bearer_auth(key.as_str())
        .json(&serde_json::json!({"model": model, "messages": [{"role":"user","content":"Reply with the single word OK."}], "max_tokens": 32}))
        .send().await.map_err(|_| "Could not reach Arena. Check your connection and retry.")?;
    if !response.status().is_success() { return Err(describe_arena_error(response).await); }
    use futures_util::StreamExt;
    let mut stream = response.bytes_stream();
    let mut body = Vec::new();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|_| "Arena test response was interrupted.")?;
        if body.len() + chunk.len() > 64 * 1024 { return Err("Arena test response was too large.".into()); }
        body.extend_from_slice(&chunk);
    }
    let value: serde_json::Value = serde_json::from_slice(&body).map_err(|_| "Arena returned an invalid test response.")?;
    if value["choices"][0]["message"]["content"].as_str().map_or(false, |text| !text.trim().is_empty()) {
        Ok("Chat response received. Open a new Arena API chat to start talking.".into())
    } else { Err("Arena returned no text for the test. Try another model or check your account access.".into()) }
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
        if !response.status().is_success() { return Err(describe_arena_error(response).await); }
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
        let results = crate::engine::dispatch_commands(&app, stream_id, &mut session, &commands, workspace_root.as_deref(), read_only, snapshots.as_deref(), true);
        messages.push(serde_json::json!({"role":"user", "content":crate::engine::private_command_results(results)}));
        let _ = app.emit("chat-delta", crate::engine::ChatDeltaEvent { stream_id: stream_id.to_owned(), content_delta: "\n\n".into(), thinking_delta: String::new() });
    }
    Ok(())
}
