//! Arena API credentials and model discovery. Secrets never enter the database.
use serde::Deserialize;
use std::time::Duration;

#[cfg(target_os = "windows")]
fn credential() -> Result<keyring::Entry, String> {
    keyring::Entry::new("app.parley.desktop.arena", "api-key")
        .map_err(|_| "Windows Credential Manager is unavailable.".to_string())
}

#[tauri::command]
pub fn arena_save_api_key(key: String) -> Result<(), String> {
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

fn api_key() -> Result<String, String> {
    #[cfg(target_os = "windows")]
    { credential()?.get_password().map_err(|_| "No Arena API key was found. Save one in settings.".into()) }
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
        .bearer_auth(key)
        .send().await.map_err(|_| "Could not reach Arena. Check your internet connection and retry.".to_string())?;
    let status = response.status();
    if status == reqwest::StatusCode::UNAUTHORIZED || status == reqwest::StatusCode::FORBIDDEN {
        return Err("Arena rejected the key. Check the key and account access.".into());
    }
    if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
        return Err("Arena rate limit reached. Wait and retry.".into());
    }
    if !status.is_success() {
        return Err(format!("Arena model discovery returned HTTP {}. Retry later.", status.as_u16()));
    }
    let list: ModelList = response.json().await.map_err(|_| "Arena returned an invalid model list. Retry later.".to_string())?;
    Ok(list.data.into_iter().map(|model| model.id).collect())
}
