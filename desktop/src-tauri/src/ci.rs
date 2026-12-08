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
    // Git steps only where git applies. `git status` walks up to find a
    // repository, so inside a subdirectory of one it works and stays useful.
    if is_git_work_tree(root) {
        commands.extend([
            "git status --short".to_string(),
            "git diff --stat".to_string(),
        ]);
    }
    commands.sort(); commands.dedup(); commands
}

/// True when git has a work tree at or above this folder.
///
/// Offering `git status` outside one was the whole of the reported failure: the
/// connected folder was a plain Documents directory, so the plan listed two git
/// commands and nothing else, and both exited 128. A command that cannot work
/// here is not a step, it is a broken button.
fn is_git_work_tree(root: &Path) -> bool {
    let mut cursor = Some(root);
    while let Some(dir) = cursor {
        if dir.join(".git").exists() { return true; }
        cursor = dir.parent();
    }
    false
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

#[cfg(test)]
mod ci_tests {
    use super::*;

    #[test]
    fn a_plain_folder_gets_no_git_steps() {
        // The reported failure: a Documents folder with no repository, where the
        // only plan on offer was two git commands that both exit 128.
        let dir = std::env::temp_dir().join("parley-ci-plain-folder");
        std::fs::create_dir_all(&dir).unwrap();
        let plan = allowed(&dir);
        assert!(!plan.iter().any(|c| c.starts_with("git ")), "got {plan:?}");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn a_repository_gets_its_git_steps() {
        let dir = std::env::temp_dir().join("parley-ci-repo-folder");
        std::fs::create_dir_all(dir.join(".git")).unwrap();
        std::fs::write(dir.join("Cargo.toml"), "[package]\nname = \"x\"\nversion = \"0.1.0\"\nedition = \"2021\"\n").unwrap();
        let plan = allowed(&dir);
        assert!(plan.contains(&"git status --short".to_string()), "got {plan:?}");
        assert!(plan.contains(&"cargo check".to_string()), "got {plan:?}");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn a_subdirectory_of_a_repository_still_offers_git() {
        // Git walks up to the work tree, so a project folder picked inside a
        // bigger checkout can still be inspected.
        let outer = std::env::temp_dir().join("parley-ci-outer-repo");
        let inner = outer.join("project");
        std::fs::create_dir_all(outer.join(".git")).unwrap();
        std::fs::create_dir_all(&inner).unwrap();
        let plan = allowed(&inner);
        assert!(plan.contains(&"git status --short".to_string()), "got {plan:?}");
        std::fs::remove_dir_all(&outer).ok();
    }

    #[test]
    fn package_scripts_are_allow_listed_by_name() {
        let dir = std::env::temp_dir().join("parley-ci-node-project");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("package.json"),
            r#"{"scripts":{"build":"tsc","test":"node --test","evil":"rm -rf /","deploy":"aws s3 sync ."}}"#).unwrap();
        let plan = allowed(&dir);
        assert!(plan.contains(&"npm run build".to_string()), "got {plan:?}");
        assert!(plan.contains(&"npm run test".to_string()), "got {plan:?}");
        assert!(!plan.iter().any(|c| c.contains("evil") || c.contains("deploy")), "got {plan:?}");
        std::fs::remove_dir_all(&dir).ok();
    }
}
