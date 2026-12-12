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

/**
 * Speech to text with a hosted model.
 *
 * There is already a microphone button, and it uses Windows SAPI dictation: one
 * shot, eight seconds, no way to see that it is listening, and a Windows 7-era
 * acoustic model. That is what "it comes out shit" means. It also cannot be
 * improved by prompting: the recogniser is the limit.
 *
 * So this transcribes with a hosted speech model instead, reusing whatever API
 * key is already saved for that provider. Anything with a Whisper-family
 * endpoint works, and the endpoint is chosen by provider rather than hardcoded
 * to one vendor:
 *
 *   OpenAI      POST /audio/transcriptions       whisper-1, gpt-4o-transcribe
 *   Groq        POST /audio/transcriptions       whisper-large-v3 (fast, cheap)
 *   OpenRouter  POST /audio/transcriptions       forwards to the above
 *
 * A model is named explicitly, never left to a default, because the difference
 * between whisper-1 and gpt-4o-transcribe is the difference between the thing
 * that was already shipped and something worth using.
 */
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TranscriptionResult {
    pub ok: bool,
    pub text: String,
    pub model: String,
    pub provider: String,
    pub message: String,
}

/// A provider that can transcribe, and the model to ask for on it.
///
/// Ordered by what actually transcribes well, not by what is cheapest: the
/// complaint was quality. Groq's whisper-large-v3 is included because it is the
/// same model family as OpenAI's large and markedly faster, which matters for a
/// button someone holds down.
fn transcription_route(provider: &str) -> Option<(&'static str, &'static str)> {
    match provider {
        "openai" => Some(("https://api.openai.com/v1", "gpt-4o-transcribe")),
        "groq" => Some(("https://api.groq.com/openai/v1", "whisper-large-v3")),
        "openrouter" => Some(("https://openrouter.ai/api/v1", "openai/whisper-1")),
        _ => None,
    }
}

#[tauri::command]
pub async fn transcribe_audio(
    provider: String,
    audio_base64: String,
    mime: String,
) -> Result<TranscriptionResult, String> {
    let Some((base, model)) = transcription_route(&provider) else {
        return Ok(TranscriptionResult {
            ok: false,
            text: String::new(),
            model: String::new(),
            provider,
            message: "That provider does not transcribe speech. Add an OpenAI, Groq or OpenRouter key in Settings → AI providers.".into(),
        });
    };
    let key = crate::providers::read_key(&provider)?;
    let bytes = base64_decode(&audio_base64)?;
    if bytes.len() < 512 {
        return Ok(TranscriptionResult {
            ok: false,
            text: String::new(),
            model: model.into(),
            provider,
            message: "That recording was empty. Hold the button while you speak.".into(),
        });
    }
    // The multipart body is written here rather than with reqwest's `multipart`
    // feature. That feature pulls in mime_guess, which changes Cargo.lock, and
    // every build in this repository runs with --locked: a new transitive crate
    // is a failed build on a machine with no network. The format is four
    // boundaries and a Content-Disposition header per field, which is less code
    // than the dependency cost.
    let boundary = "----ParleySpeechBoundary7d91f3a2";
    let mut body: Vec<u8> = Vec::new();
    // The file part needs its own filename and content type, which is the one
    // part that is not a plain field.
    body.extend_from_slice(
        format!(
            "--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"speech.{ext}\"\r\nContent-Type: {mime}\r\n\r\n",
            ext = file_extension(&mime)
        )
        .as_bytes(),
    );
    body.extend_from_slice(&bytes);
    body.extend_from_slice(b"\r\n");
    push_form_field(&mut body, boundary, "model", &model);
    // A whisper-style endpoint returns a plain sentence with this, rather than a
    // json object to unwrap for exactly one field.
    push_form_field(&mut body, boundary, "response_format", "json");
    push_form_field(&mut body, boundary, "temperature", "0");
    body.extend_from_slice(format!("--{boundary}--\r\n").as_bytes());

    let response = reqwest::Client::new()
        .post(format!("{base}/audio/transcriptions"))
        .header("Authorization", format!("Bearer {}", key.as_str()))
        .header(
            reqwest::header::CONTENT_TYPE,
            format!("multipart/form-data; boundary={boundary}"),
        )
        .body(body)
        .send()
        .await
        .map_err(|_| format!("Could not reach {provider} to transcribe. Check the connection and retry."))?;

    let status = response.status();
    let body = response.text().await.unwrap_or_default();
    if !status.is_success() {
        // A 401 here is not a transcription problem, it is a key problem, and
        // saying so saves the person from changing a microphone setting.
        let hint = if status.as_u16() == 401 || status.as_u16() == 403 {
            format!("The saved {provider} key was refused. Replace it in Settings → AI providers.")
        } else if status.as_u16() == 404 {
            format!("{provider} did not accept the model `{model}` for transcription. Try another audio provider.")
        } else {
            let trimmed = body.chars().take(180).collect::<String>();
            format!("{provider} could not transcribe that recording ({status}). {trimmed}")
        };
        return Ok(TranscriptionResult { ok: false, text: String::new(), model: model.into(), provider, message: hint });
    }

    let value: serde_json::Value = serde_json::from_str(&body).unwrap_or(serde_json::Value::Null);
    let text = value
        .get("text")
        .and_then(|t| t.as_str())
        // Some gateways answer with plain text rather than json.
        .map(|t| t.to_string())
        .unwrap_or_else(|| body.trim().to_string());

    let cleaned = tidy_transcript(&text);
    if cleaned.is_empty() {
        return Ok(TranscriptionResult {
            ok: false,
            text: String::new(),
            model: model.into(),
            provider,
            message: "No words were recognised. Speak a little closer to the microphone.".into(),
        });
    }
    Ok(TranscriptionResult { ok: true, text: cleaned, model: model.into(), provider, message: String::new() })
}

/// Clean up what a speech model returns before it goes in a composer.
///
/// A transcriber is not a parser, so this is deliberately small: it fixes the
/// things that are certainly wrong in dictated text and leaves style alone.
pub fn tidy_transcript(raw: &str) -> String {
    let mut text = raw.trim().to_string();
    if text.is_empty() {
        return text;
    }
    // Whisper's stock filler for silence. Inserting it into a message was an
    // actual bug: "You" was sent to the model as a word.
    let lower = text.to_lowercase();
    if lower == "you" || lower == "thank you." || lower == "thanks for watching!" {
        return String::new();
    }
    // Collapse runs of whitespace, which dictation produces at every pause.
    text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    // A dictated sentence gets a full stop if it has no terminal punctuation.
    // The composer is prose, not a code field, and a bare clause reads as an
    // unfinished thought to a model.
    let ends = text.chars().last().map(|c| matches!(c, '.' | '!' | '?' | ':' | ';' | ',' | ')' | ']' | '`')).unwrap_or(true);
    if !ends {
        text.push('.');
    }
    text
}

/// One `multipart/form-data` field: a boundary, a disposition, the value.
fn push_form_field(body: &mut Vec<u8>, boundary: &str, name: &str, value: &str) {
    body.extend_from_slice(
        format!(
            "--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n"
        )
        .as_bytes(),
    );
}

fn file_extension(mime: &str) -> &'static str {
    match mime {
        "audio/ogg" | "audio/ogg;codecs=opus" => "ogg",
        "audio/mp4" => "mp4",
        "audio/mpeg" => "mp3",
        "audio/wav" | "audio/wave" => "wav",
        _ => "webm",
    }
}

fn base64_decode(input: &str) -> Result<Vec<u8>, String> {
    use base64::Engine as _;
    base64::engine::general_purpose::STANDARD
        .decode(input.split(',').next_back().unwrap_or(input).trim())
        .map_err(|_| "The recording could not be decoded.".to_string())
}

#[cfg(test)]
mod tests {
    use super::{file_extension, push_form_field, tidy_transcript, transcription_route};

    #[test]
    fn the_multipart_body_is_well_formed() {
        // This replaced reqwest's `multipart` feature, which would have added a
        // crate and invalidated Cargo.lock, and every build here runs --locked.
        // A malformed body is a 400 from every provider, so it is checked.
        let boundary = "B0undary";
        let mut body: Vec<u8> = Vec::new();
        push_form_field(&mut body, boundary, "model", "gpt-4o-transcribe");
        body.extend_from_slice(format!("--{boundary}--\r\n").as_bytes());
        let text = String::from_utf8_lossy(&body);
        assert!(text.starts_with("--B0undary\r\n"));
        assert!(text.contains("Content-Disposition: form-data; name=\"model\"\r\n\r\n"));
        assert!(text.contains("\r\n\r\ngpt-4o-transcribe\r\n"));
        assert!(text.ends_with("--B0undary--\r\n"), "a body without a closing boundary is truncated");

        // The mime decides the filename extension, and a wrong one makes some
        // providers refuse the file rather than fail to transcribe it.
        assert_eq!(file_extension("audio/webm;codecs=opus"), "webm");
        assert_eq!(file_extension("audio/ogg"), "ogg");
        assert_eq!(file_extension("audio/mp4"), "mp4");
    }

    #[test]
    fn a_speech_model_is_named_for_every_provider_that_has_one() {
        // Naming the model is the whole improvement. Leaving it to a default is
        // how the old button ended up on a Windows 7 acoustic model.
        assert_eq!(transcription_route("openai").map(|r| r.1), Some("gpt-4o-transcribe"));
        assert_eq!(transcription_route("groq").map(|r| r.1), Some("whisper-large-v3"));
        assert!(transcription_route("anthropic").is_none(), "no audio endpoint to call");
        assert!(transcription_route("google").is_none());
    }

    #[test]
    fn the_stock_filler_for_silence_never_reaches_the_composer() {
        // Whisper answers silence with "You" or "Thank you." Sending either as a
        // message is worse than sending nothing.
        assert_eq!(tidy_transcript("You"), "");
        assert_eq!(tidy_transcript("  you  "), "");
        assert_eq!(tidy_transcript("Thank you."), "");
        assert_eq!(tidy_transcript(""), "");
    }

    #[test]
    fn dictated_text_is_tidied_without_being_rewritten() {
        // Pauses produce runs of whitespace, and a clause with no stop reads as an
        // unfinished thought. Nothing else is changed: the person's words are not
        // the transcriber's to edit.
        assert_eq!(tidy_transcript("fix   the   knife   animation"), "fix the knife animation.");
        assert_eq!(tidy_transcript("make it faster!"), "make it faster!");
        assert_eq!(tidy_transcript("add a playtest loop"), "add a playtest loop.");
        // Existing punctuation is left exactly as it is.
        assert_eq!(tidy_transcript("why is it sliding?"), "why is it sliding?");
    }
}
