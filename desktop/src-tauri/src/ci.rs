//! Local CI terminal: runs a small allow-list of build/test commands inside the
//! user's connected folder. Deliberately no shell, no arbitrary arguments, no
//! inherited environment secrets, and no network service of its own.
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::Ordering;
use std::time::Duration;
use serde::Serialize;
use tokio::process::Command;

const MAX_OUTPUT: usize = 200_000;
const TIMEOUT_SECS: u64 = 600;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CiResult {
    pub ok: bool,
    pub command: String,
    pub code: Option<i32>,
    pub output: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CiPlan {
    pub workspace: String,
    pub commands: Vec<String>,
}

fn workspace_root(state: &crate::AppState) -> Result<PathBuf, String> {
    let settings = state.db.load_settings(&state.default_model_dir.to_string_lossy())?;
    let raw = settings.workspace_dir.ok_or("Connect a workspace folder in Settings first.")?;
    let path = PathBuf::from(raw);
    if !path.is_dir() { return Err("The connected workspace folder is missing. Reconnect it in Settings.".into()); }
    path.canonicalize().map_err(|_| "The connected workspace folder cannot be opened.".to_string())
}

fn read(path: &Path) -> String { std::fs::read_to_string(path).unwrap_or_default() }

fn package_scripts(root: &Path) -> Vec<String> {
    let text = read(&root.join("package.json"));
    let Ok(value) = serde_json::from_str::<serde_json::Value>(&text) else { return Vec::new(); };
    let Some(scripts) = value.get("scripts").and_then(|value| value.as_object()) else { return Vec::new(); };
    scripts.keys()
        .filter(|name| name.chars().all(|ch| ch.is_ascii_alphanumeric() || "-_:.".contains(ch)))
        .filter(|name| matches!(name.as_str(),
            "build" | "test" | "check" | "lint" | "typecheck"
            | "test:behavior" | "check:brand" | "check:extension" | "check:unslop"))
        .map(|name| format!("npm run {name}")).collect()
}

fn gradle_program(root: &Path) -> Option<String> {
    if cfg!(windows) && root.join("gradlew.bat").exists() { Some("gradlew.bat".into()) }
    else if root.join("gradlew").exists() { Some("./gradlew".into()) }
    else { None }
}

fn allowed(root: &Path) -> Vec<String> {
    let mut commands = package_scripts(root);
    if root.join("Cargo.toml").exists() {
        commands.extend(["cargo check".to_string(), "cargo test".to_string(), "cargo build".to_string()]);
    }
    if let Some(gradle) = gradle_program(root) {
        commands.push(format!("{gradle} test"));
        commands.push(format!("{gradle} assembleDebug"));
    }
    commands.extend([
        "git status --short".to_string(),
        "git diff --stat".to_string(),
    ]);
    commands.sort(); commands.dedup(); commands
}

fn split_command(command: &str) -> Option<(String, Vec<String>)> {
    if command.len() > 120 || command.chars().any(|ch| matches!(ch, '\n' | '\r' | ';' | '|' | '&' | '>' | '<' | '$' | '`')) { return None; }
    let mut parts = command.split_whitespace();
    let program = parts.next()?.to_string();
    let args = parts.map(str::to_string).collect::<Vec<_>>();
    Some((program, args))
}

#[tauri::command]
pub async fn ci_plan(app: tauri::AppHandle) -> Result<CiPlan, String> {
    use tauri::Manager;
    let state = app.try_state::<crate::AppState>().ok_or("Settings are unavailable.")?;
    let root = workspace_root(&state)?;
    Ok(CiPlan { workspace: root.to_string_lossy().to_string(), commands: allowed(&root) })
}

#[tauri::command]
pub async fn ci_run(app: tauri::AppHandle, command: String) -> Result<CiResult, String> {
    use tauri::Manager;
    let state = app.try_state::<crate::AppState>().ok_or("Settings are unavailable.")?;
    let root = workspace_root(&state)?;
    let requested = command.trim().to_string();
    if !allowed(&root).iter().any(|item| item == &requested) {
        return Err("That command is not in Parley's local CI allow-list. Use one of the suggested build/test commands.".into());
    }
    if state.ci_running.swap(true, Ordering::SeqCst) {
        return Err("A local CI command is already running. Wait for it to finish.".into());
    }
    struct Reset<'a>(&'a std::sync::atomic::AtomicBool);
    impl Drop for Reset<'_> { fn drop(&mut self) { self.0.store(false, Ordering::SeqCst); } }
    let _reset = Reset(&state.ci_running);
    let (program, args) = split_command(&requested).ok_or("That command contains unsupported characters.")?;
    // Windows resolves npm and the Gradle wrapper through .cmd/.bat shims, which
    // CreateProcess cannot start directly. Only the already-validated allow-list
    // string is passed to cmd, and no user-supplied argument reaches it.
    #[cfg(target_os = "windows")]
    let (program, args) = if program == "npm" || program.ends_with(".bat") {
        ("cmd".to_string(), vec!["/C".to_string(), requested.clone()])
    } else { (program, args) };
    let mut process = Command::new(&program);
    process.args(&args).current_dir(&root)
        .env_clear()
        .env("PATH", std::env::var_os("PATH").unwrap_or_default())
        .env("SystemRoot", std::env::var_os("SystemRoot").unwrap_or_default())
        .env("HOME", std::env::var_os("HOME").unwrap_or_default())
        .env("TEMP", std::env::var_os("TEMP").unwrap_or_default())
        .env("TMP", std::env::var_os("TMP").unwrap_or_default())
        .env("USERPROFILE", std::env::var_os("USERPROFILE").unwrap_or_default())
        .env("APPDATA", std::env::var_os("APPDATA").unwrap_or_default())
        .env("LOCALAPPDATA", std::env::var_os("LOCALAPPDATA").unwrap_or_default())
        .env("CARGO_HOME", std::env::var_os("CARGO_HOME").unwrap_or_default())
        .env("RUSTUP_HOME", std::env::var_os("RUSTUP_HOME").unwrap_or_default())
        .env("JAVA_HOME", std::env::var_os("JAVA_HOME").unwrap_or_default())
        .env("GRADLE_USER_HOME", std::env::var_os("GRADLE_USER_HOME").unwrap_or_default())
        .env("ANDROID_HOME", std::env::var_os("ANDROID_HOME").unwrap_or_default())
        .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(target_os = "windows")]
    { process.creation_flags(0x08000000); } // no console window flash
    let output = match tokio::time::timeout(Duration::from_secs(TIMEOUT_SECS), process.output()).await {
        Err(_) => return Ok(CiResult { ok: false, command: requested, code: None, output: "The command timed out after 10 minutes and was stopped.".into() }),
        Ok(Err(_)) => return Ok(CiResult { ok: false, command: requested, code: None, output: format!("Could not start `{program}`. Make sure it is installed and available on PATH.") }),
        Ok(Ok(output)) => output,
    };
    let mut text = String::new();
    text.push_str(&String::from_utf8_lossy(&output.stdout));
    if !output.stderr.is_empty() {
        if !text.is_empty() { text.push('\n'); }
        text.push_str(&String::from_utf8_lossy(&output.stderr));
    }
    if text.chars().count() > MAX_OUTPUT {
        text = text.chars().take(MAX_OUTPUT).collect::<String>();
        text.push_str("\n… output truncated by Parley.");
    }
    let code = output.status.code();
    Ok(CiResult { ok: output.status.success(), command: requested, code, output: text })
}
