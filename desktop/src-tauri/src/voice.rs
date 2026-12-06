use serde::Serialize;
use std::process::Command;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeechListenResult {
    pub ok: bool,
    pub text: String,
    pub message: String,
}

fn hidden_ps(script: &str) -> Command {
    let mut cmd = Command::new("powershell.exe");
    cmd.args([
        "-NoProfile",
        "-NonInteractive",
        "-WindowStyle",
        "Hidden",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        script,
    ]);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

pub fn list_offline_tts_voices() -> Vec<String> {
    if !cfg!(windows) {
        return Vec::new();
    }
    let script = r#"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.GetInstalledVoices() | ForEach-Object { $_.VoiceInfo.Name }
"#;
    let Ok(out) = hidden_ps(script).output() else {
        return Vec::new();
    };
    if !out.status.success() {
        return Vec::new();
    }
    String::from_utf8_lossy(&out.stdout)
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect()
}

pub fn listen_offline_speech(timeout_secs: u32) -> SpeechListenResult {
    if !cfg!(windows) {
        return SpeechListenResult {
            ok: false,
            text: String::new(),
            message: "Windows SAPI dictation is available on Windows PCs".into(),
        };
    }

    let secs = timeout_secs.clamp(3, 25);
    let script = format!(
        r#"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
try {{
    Add-Type -AssemblyName System.Speech
    $rec = New-Object System.Speech.Recognition.SpeechRecognitionEngine
    $rec.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
    $rec.SetInputToDefaultAudioDevice()
    $res = $rec.Recognize([TimeSpan]::FromSeconds({secs}))
    if ($null -ne $res -and $res.Text) {{
        Write-Output ("TEXT:" + $res.Text)
    }} else {{
        Write-Output "EMPTY:"
    }}
}} catch {{
    Write-Output ("ERR:" + $_.Exception.Message)
}}
"#
    );

    let out = match hidden_ps(&script).output() {
        Ok(o) => o,
        Err(e) => {
            return SpeechListenResult {
                ok: false,
                text: String::new(),
                message: format!("Could not start Windows Speech engine: {e}"),
            }
        }
    };

    let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
    for line in stdout.lines() {
        if let Some(txt) = line.strip_prefix("TEXT:") {
            return SpeechListenResult {
                ok: true,
                text: txt.trim().to_string(),
                message: "Transcribed offline via Windows Speech".into(),
            };
        }
        if let Some(err) = line.strip_prefix("ERR:") {
            return SpeechListenResult {
                ok: false,
                text: String::new(),
                message: format!("Windows offline speech unavailable: {}", err.trim()),
            };
        }
    }

    SpeechListenResult {
        ok: true,
        text: String::new(),
        message: "No speech detected — try speaking closer or type below".into(),
    }
}
