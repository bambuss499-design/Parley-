//! Cloud chat providers: Arena, OpenAI, Anthropic, Google Gemini, OpenRouter,
//! Groq, DeepSeek, xAI, Mistral and Together. Keys live only in the OS
//! credential store and are never written to the database or error messages.
use serde::Serialize;
use serde_json::{json, Value};
use std::time::Duration;
use zeroize::Zeroizing;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Protocol {
    /// OpenAI-compatible `/chat/completions` streaming.
    OpenAi,
    Anthropic,
    Gemini,
}

pub struct Provider {
    pub id: &'static str,
    pub label: &'static str,
    /// Base URL without a trailing slash. Gemini uses `/models`.
    pub base: &'static str,
    pub protocol: Protocol,
    /// Shown only when model discovery is unavailable. The UI also accepts a
    /// typed model ID, so new models do not require an app update.
    pub fallback_models: &'static [&'static str],
    pub key_url: &'static str,
}

pub const PROVIDERS: &[Provider] = &[
    Provider { id: "arena", label: "Arena", base: "https://api.arena.ai/v1", protocol: Protocol::OpenAi,
        fallback_models: &["coding-router-preview"], key_url: "https://platform.arena.ai" },
    Provider { id: "openai", label: "OpenAI", base: "https://api.openai.com/v1", protocol: Protocol::OpenAi,
        fallback_models: &["gpt-4.1", "gpt-4o", "o4-mini"], key_url: "https://platform.openai.com/api-keys" },
    Provider { id: "anthropic", label: "Anthropic", base: "https://api.anthropic.com/v1", protocol: Protocol::Anthropic,
        fallback_models: &["claude-sonnet-4-5", "claude-opus-4-1", "claude-3-7-sonnet-latest"], key_url: "https://console.anthropic.com/settings/keys" },
    Provider { id: "google", label: "Google Gemini", base: "https://generativelanguage.googleapis.com/v1beta", protocol: Protocol::Gemini,
        fallback_models: &["gemini-2.5-pro", "gemini-2.5-flash"], key_url: "https://aistudio.google.com/apikey" },
    Provider { id: "openrouter", label: "OpenRouter", base: "https://openrouter.ai/api/v1", protocol: Protocol::OpenAi,
        fallback_models: &["openai/gpt-4o", "anthropic/claude-sonnet-4", "google/gemini-2.5-pro"], key_url: "https://openrouter.ai/keys" },
    Provider { id: "groq", label: "Groq", base: "https://api.groq.com/openai/v1", protocol: Protocol::OpenAi,
        fallback_models: &["llama-3.3-70b-versatile"], key_url: "https://console.groq.com/keys" },
    Provider { id: "deepseek", label: "DeepSeek", base: "https://api.deepseek.com/v1", protocol: Protocol::OpenAi,
        fallback_models: &["deepseek-chat", "deepseek-reasoner"], key_url: "https://platform.deepseek.com/api_keys" },
    Provider { id: "xai", label: "xAI Grok", base: "https://api.x.ai/v1", protocol: Protocol::OpenAi,
        fallback_models: &["grok-4", "grok-3"], key_url: "https://console.x.ai" },
    Provider { id: "mistral", label: "Mistral", base: "https://api.mistral.ai/v1", protocol: Protocol::OpenAi,
        fallback_models: &["mistral-large-latest"], key_url: "https://console.mistral.ai/api-keys" },
    Provider { id: "together", label: "Together AI", base: "https://api.together.xyz/v1", protocol: Protocol::OpenAi,
        fallback_models: &["meta-llama/Llama-3.3-70B-Instruct-Turbo"], key_url: "https://api.together.ai/settings/api-keys" },
    Provider { id: "perplexity", label: "Perplexity", base: "https://api.perplexity.ai", protocol: Protocol::OpenAi,
        fallback_models: &["sonar-pro", "sonar"], key_url: "https://www.perplexity.ai/settings/api" },
];

pub fn provider(id: &str) -> Result<&'static Provider, String> {
    PROVIDERS.iter().find(|item| item.id == id).ok_or_else(|| "Choose a supported provider.".to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderStatus {
    pub id: &'static str,
    pub label: &'static str,
    pub configured: bool,
    pub key_url: &'static str,
    pub fallback_models: &'static [&'static str],
}

#[cfg(target_os = "windows")]
fn credential(id: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new("app.parley.desktop.providers", id)
        .map_err(|_| "Windows Credential Manager is unavailable.".to_string())
}

/// Arena keys saved by earlier versions used a different credential entry.
#[cfg(target_os = "windows")]
fn legacy_arena_credential() -> Result<keyring::Entry, String> {
    keyring::Entry::new("app.parley.desktop.arena", "api-key")
        .map_err(|_| "Windows Credential Manager is unavailable.".to_string())
}

pub(crate) fn read_key(id: &str) -> Result<Zeroizing<String>, String> {
    let provider = provider(id)?;
    #[cfg(target_os = "windows")]
    {
        let key = match credential(provider.id)?.get_password() {
            Ok(key) => key,
            Err(keyring::Error::NoEntry) if provider.id == "arena" => {
                legacy_arena_credential()?.get_password().map_err(|_| "No Arena API key was found. Add one in Settings → AI providers.")?
            }
            Err(_) => return Err(format!("No {} API key was found. Add one in Settings → AI providers.", provider.label)),
        };
        if key.trim().is_empty() { return Err(format!("The saved {} key is empty. Replace it in Settings.", provider.label)); }
        Ok(Zeroizing::new(key))
    }
    #[cfg(not(target_os = "windows"))]
    { let _ = provider; Err("Provider keys are currently stored only on Windows.".into()) }
}

fn valid_secret(key: &str) -> bool {
    !key.is_empty() && key.len() <= 4096 && !key.chars().any(char::is_control)
}

#[tauri::command]
pub fn cloud_provider_status() -> Vec<ProviderStatus> {
    PROVIDERS.iter().map(|provider| {
        let configured = read_key(provider.id).is_ok();
        ProviderStatus { id: provider.id, label: provider.label, configured, key_url: provider.key_url, fallback_models: provider.fallback_models }
    }).collect()
}

#[tauri::command]
pub fn cloud_save_key(provider_id: String, key: String) -> Result<(), String> {
    let provider = provider(&provider_id)?;
    let key = Zeroizing::new(key);
    let key = key.trim();
    if !valid_secret(key) { return Err("Enter a valid API key.".into()); }
    #[cfg(target_os = "windows")]
    { credential(provider.id)?.set_password(key).map_err(|_| "Could not save the key in Windows Credential Manager.".into()) }
    #[cfg(not(target_os = "windows"))]
    { let _ = key; Err("Provider keys are currently stored only on Windows.".into()) }
}

#[tauri::command]
pub fn cloud_delete_key(provider_id: String) -> Result<(), String> {
    let provider = provider(&provider_id)?;
    #[cfg(target_os = "windows")]
    {
        let entry = credential(provider.id)?;
        let removed = match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(_) => Err("Could not remove the key from Windows Credential Manager.".to_string()),
        };
        // Clear the pre-provider Arena entry as well so the key is really gone.
        if provider.id == "arena" {
            if let Ok(legacy) = legacy_arena_credential() { let _ = legacy.delete_credential(); }
        }
        removed
    }
    #[cfg(not(target_os = "windows"))]
    { let _ = provider; Err("Provider keys are currently stored only on Windows.".into()) }
}

fn client(timeout_secs: u64) -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(timeout_secs))
        .build().map_err(|_| "Could not initialize the provider connection.".to_string())
}

/// Only known status codes are described. Upstream bodies are never echoed:
/// they may repeat prompts, account details or credentials.
fn provider_error(label: &str, status: u16, code: Option<&str>, retry_after: Option<u64>) -> String {
    match (status, code) {
        (401, _) => format!("{label} rejected the API key. Check the key in Settings → AI providers, save it again, then test."),
        (402, _) | (403, Some("insufficient_quota")) => format!("{label} reports insufficient credits or quota for this request. Check your balance. Your saved chat is not affected."),
        (403, _) => format!("{label} accepted the key but denied this request. Check key permissions, account access and the selected model."),
        (404, _) => format!("{label} does not recognise this endpoint or model. Refresh the model list or choose another model."),
        (413, _) => format!("The request is too large for {label}. Shorten the conversation, remove an attachment, or start a new chat."),
        (429, _) => retry_after.map(|seconds| format!("{label} rate limit reached. Wait {seconds} seconds, then send again.")).unwrap_or_else(|| format!("{label} rate limit reached. Wait a moment, then send again.")),
        (529, _) => format!("{label} is temporarily overloaded. Retry in a few seconds; this chat is fine."),
        (400 | 422, Some("model_not_found" | "invalid_model" | "unsupported_model")) => format!("{label} does not offer the selected model. Refresh the list or type a valid model ID."),
        (400 | 422, Some("billing_unbounded_request")) => format!("{label} requires an output-token limit for this request. Lower the maximum tokens setting."),
        (400 | 422, _) => format!("{label} rejected the request (HTTP {status}). Check the model ID and try a new chat without attachments."),
        (500..=599, _) => format!("{label} or the model provider is unavailable (HTTP {status}). Retry later or choose another model."),
        _ => format!("{label} returned HTTP {status}. Check account access and try again."),
    }
}

#[cfg(test)]
mod provider_tests {
    use super::*;

    #[test]
    fn usage_is_read_from_each_protocols_stream_shape() {
        // OpenAI-compatible: one final chunk carries the whole usage block.
        let openai: Value = serde_json::from_str(
            r#"{"choices":[],"usage":{"prompt_tokens":1200,"completion_tokens":340}}"#,
        )
        .unwrap();
        assert_eq!(
            usage_from_openai(&openai),
            TokenUsage { input: Some(1200), output: Some(340) }
        );

        // Anthropic splits it: input arrives on message_start, output on message_delta.
        let start: Value = serde_json::from_str(
            r#"{"type":"message_start","message":{"usage":{"input_tokens":800,"output_tokens":1}}}"#,
        )
        .unwrap();
        let delta: Value = serde_json::from_str(
            r#"{"type":"message_delta","usage":{"output_tokens":250}}"#,
        )
        .unwrap();
        let merged = usage_from_anthropic(&start).merge(usage_from_anthropic(&delta));
        assert_eq!(merged, TokenUsage { input: Some(800), output: Some(250) });

        // Gemini names the fields differently.
        let gemini: Value = serde_json::from_str(
            r#"{"usageMetadata":{"promptTokenCount":90,"candidatesTokenCount":12}}"#,
        )
        .unwrap();
        assert_eq!(
            usage_from_gemini(&gemini),
            TokenUsage { input: Some(90), output: Some(12) }
        );
    }

    #[test]
    fn a_stream_without_usage_reports_none_rather_than_zero() {
        // Zero would be a lie: it would price the reply at $0.00 instead of
        // admitting the provider said nothing.
        let event: Value = serde_json::from_str(r#"{"choices":[{"delta":{"content":"hi"}}]}"#).unwrap();
        assert_eq!(usage_from_openai(&event), TokenUsage::default());
        assert_eq!(TokenUsage::default().total(), None);
    }

    #[test]
    fn usage_adds_up_across_continuation_rounds() {
        let first = TokenUsage { input: Some(100), output: Some(50) };
        let second = TokenUsage { input: Some(180), output: Some(70) };
        assert_eq!(add_opt(first.input, second.input), Some(280));
        assert_eq!(add_opt(first.output, second.output), Some(120));
        // An absent count stays absent instead of becoming zero.
        assert_eq!(add_opt(None, None), None);
        assert_eq!(add_opt(Some(4), None), Some(4));
    }

    #[test]
    fn only_known_providers_are_accepted() {
        assert_eq!(provider("openai").unwrap().label, "OpenAI");
        assert_eq!(provider("anthropic").unwrap().protocol, Protocol::Anthropic);
        assert!(provider("unknown-provider").is_err());
        assert!(provider("../arena").is_err());
    }
    #[test]
    fn errors_never_echo_upstream_text_or_secrets() {
        let message = provider_error("OpenAI", 400, Some("secret-user-content"), None);
        assert!(!message.contains("secret-user-content"));
        assert!(provider_error("Anthropic", 401, None, None).contains("key"));
        assert!(provider_error("Arena", 402, None, None).contains("credits"));
        assert!(provider_error("Groq", 429, None, Some(9)).contains("9 seconds"));
    }
    #[test]
    fn key_validation_rejects_control_characters_and_empty_values() {
        assert!(valid_secret("sk-test"));
        assert!(!valid_secret(""));
        assert!(!valid_secret("bad\nkey"));
        assert!(!valid_secret(&"x".repeat(4097)));
    }
    #[test]
    fn canonical_messages_become_provider_wire_formats() {
        let messages = vec![
            json!({"role":"user", "content":"hello"}),
            json!({"role":"assistant", "content":"hi"}),
        ];
        let anthropic = encode_anthropic("system", &messages, "claude", 100);
        assert_eq!(anthropic["system"], "system");
        assert_eq!(anthropic["max_tokens"], 100);
        let gemini = encode_gemini("system", &messages);
        assert_eq!(gemini["contents"][0]["role"], "user");
        assert_eq!(gemini["contents"][1]["role"], "model");
        assert_eq!(gemini["systemInstruction"]["parts"][0]["text"], "system");
    }

    #[test]
    fn wanting_more_output_than_the_model_writes_asks_for_what_it_writes() {
        // Anthropic rejects a max_tokens above the model's ceiling rather than
        // lowering it, so an unbounded value turns "increase the limit" into a
        // failed request. This is the fix for that: the request asks for 128K and
        // succeeds instead of asking for 131072 and erroring.
        let messages = vec![json!({"role":"user", "content":"hi"})];
        let big = encode_anthropic("system", &messages, "claude-opus", 131_072);
        assert_eq!(big["max_tokens"], 128_000);

        // And a value that is already sane is passed through untouched.
        let small = encode_anthropic("system", &messages, "claude-opus", 16_384);
        assert_eq!(small["max_tokens"], 16_384);
    }
}

#[derive(serde::Deserialize)]
struct ModelEntry { id: String }
#[derive(serde::Deserialize)]
struct ModelList { data: Vec<ModelEntry> }
#[derive(serde::Deserialize)]
struct GeminiModel { name: String }

#[tauri::command]
pub async fn cloud_list_models(provider_id: String) -> Result<Vec<String>, String> {
    let provider = provider(&provider_id)?;
    let key = read_key(provider.id)?;
    let response = match provider.protocol {
        Protocol::OpenAi => {
            let url = if provider.id == "arena" { "https://api.arena.ai/v1/models".to_string() } else { format!("{}/models", provider.base) };
            client(20)?.get(url).bearer_auth(key.as_str()).send().await
        }
        Protocol::Anthropic => client(20)?.get(format!("{}/models?limit=100", provider.base))
            .header("x-api-key", key.as_str()).header("anthropic-version", ANTHROPIC_VERSION).send().await,
        Protocol::Gemini => client(20)?.get(format!("{}/models?pageSize=200", provider.base)).header("x-goog-api-key", key.as_str()).send().await,
    }.map_err(|_| format!("Could not reach {}. Check your internet connection and retry.", provider.label))?;
    if !response.status().is_success() { return Err(describe_error(provider, response).await); }
    match provider.protocol {
        Protocol::OpenAi => {
            let list: ModelList = response.json().await.map_err(|_| format!("{} returned an invalid model list. Retry later.", provider.label))?;
            Ok(list.data.into_iter().map(|model| model.id).collect())
        }
        Protocol::Anthropic => {
            let value: Value = response.json().await.map_err(|_| "Anthropic returned an invalid model list. Retry later.".to_string())?;
            Ok(value["data"].as_array().map(|items| items.iter().filter_map(|item| item["id"].as_str().map(str::to_owned)).collect()).unwrap_or_default())
        }
        Protocol::Gemini => {
            let value: Value = response.json().await.map_err(|_| "Google returned an invalid model list. Retry later.".to_string())?;
            let models: Vec<GeminiModel> = serde_json::from_value(value["models"].clone()).unwrap_or_default();
            Ok(models.into_iter().map(|model| model.name.trim_start_matches("models/").to_owned()).filter(|id| !id.contains("embedding") && !id.contains("aqa")).collect())
        }
    }
}

async fn describe_error(provider: &Provider, response: reqwest::Response) -> String {
    use futures_util::StreamExt;
    let status = response.status().as_u16();
    let retry = response.headers().get(reqwest::header::RETRY_AFTER).and_then(|value| value.to_str().ok()).and_then(|value| value.parse().ok());
    let mut stream = response.bytes_stream();
    let mut body = Vec::new();
    while let Some(Ok(chunk)) = stream.next().await {
        if body.len() + chunk.len() > 16 * 1024 { break; }
        body.extend_from_slice(&chunk);
    }
    let code = serde_json::from_slice::<Value>(&body).ok()
        .and_then(|value| value.get("error").and_then(|error| error.get("code").or_else(|| error.get("type"))).and_then(|code| code.as_str()).map(str::to_owned));
    provider_error(provider.label, status, code.as_deref(), retry)
}

/// A user-triggered, low-token connection test. It contains only a fixed prompt
/// and may be billed by the provider.
#[tauri::command]
pub async fn cloud_test_chat(provider_id: String, model: String) -> Result<String, String> {
    let provider = provider(&provider_id)?;
    let model = model.trim();
    if model.is_empty() || model.len() > 256 || model.chars().any(char::is_control) { return Err("Choose a model first.".into()); }
    let key = read_key(provider.id)?;
    let system = "";
    let messages = vec![json!({"role":"user", "content":"Reply with the single word OK."})];
    let (url, body) = match provider.protocol {
        Protocol::OpenAi => (format!("{}/chat/completions", provider.base), json!({"model": model, "messages": messages, "max_tokens": 32})),
        Protocol::Anthropic => { let mut body = encode_anthropic(system, &messages, model, 32); body["stream"] = json!(false); (format!("{}/messages", provider.base), body) }
        Protocol::Gemini => (format!("{}/models/{}:generateContent", provider.base, model), encode_gemini(system, &messages)),
    };
    let mut builder = client(60)?.post(url).json(&body);
    builder = match provider.protocol {
        Protocol::OpenAi => builder.bearer_auth(key.as_str()),
        Protocol::Anthropic => builder.header("x-api-key", key.as_str()).header("anthropic-version", ANTHROPIC_VERSION),
        Protocol::Gemini => builder.header("x-goog-api-key", key.as_str()),
    };
    let response = builder.send().await.map_err(|_| format!("Could not reach {}. Check your connection and retry.", provider.label))?;
    if !response.status().is_success() { return Err(describe_error(provider, response).await); }
    let value: Value = response.json().await.map_err(|_| format!("{} returned an invalid test response.", provider.label))?;
    let text = match provider.protocol {
        Protocol::OpenAi => value["choices"][0]["message"]["content"].as_str().unwrap_or("").to_owned(),
        Protocol::Anthropic => value["content"].as_array().map(|parts| parts.iter().filter_map(|part| part["text"].as_str()).collect::<String>()).unwrap_or_default(),
        Protocol::Gemini => value["candidates"][0]["content"]["parts"].as_array().map(|parts| parts.iter().filter_map(|part| part["text"].as_str()).collect::<String>()).unwrap_or_default(),
    };
    if text.trim().is_empty() { Err(format!("{} returned no text. Try another model or check account access.", provider.label)) }
    else { Ok(format!("{} replied. Open a cloud chat to start talking.", provider.label)) }
}

/// Optional smart-routing classifier. Sends exactly one short user message to
/// the cheap model and reads one digit. No history, files, personality or key
/// material is added to the prompt, and the response is not stored.
#[tauri::command]
pub async fn cloud_classify(provider_id: String, model: String, prompt: String) -> Result<u8, String> {
    let provider = provider(&provider_id)?;
    let model = model.trim();
    if model.is_empty() || model.len() > 256 || model.chars().any(char::is_control) { return Err("Choose a model first.".into()); }
    if prompt.trim().is_empty() || prompt.chars().count() > 2200 { return Err("The difficulty check needs a short message.".into()); }
    let key = read_key(provider.id)?;
    let system = "You score the difficulty of one request. Reply with a single digit from 1 to 5 and nothing else.";
    let messages = vec![json!({"role":"user", "content": prompt})];
    let (url, body) = match provider.protocol {
        Protocol::OpenAi => (format!("{}/chat/completions", provider.base), json!({"model": model, "messages": messages, "max_tokens": 8, "temperature": 0})),
        Protocol::Anthropic => { let mut body = encode_anthropic(system, &messages, model, 8); body["stream"] = json!(false); body["temperature"] = json!(0); (format!("{}/messages", provider.base), body) }
        Protocol::Gemini => {
            let mut body = encode_gemini(system, &messages); body["generationConfig"] = json!({"maxOutputTokens": 8, "temperature": 0}); (format!("{}/models/{}:generateContent", provider.base, model), body)
        }
    };
    let mut builder = client(8)?.post(url).json(&body);
    builder = match provider.protocol {
        Protocol::OpenAi => builder.bearer_auth(key.as_str()),
        Protocol::Anthropic => builder.header("x-api-key", key.as_str()).header("anthropic-version", ANTHROPIC_VERSION),
        Protocol::Gemini => builder.header("x-goog-api-key", key.as_str()),
    };
    let response = builder.send().await.map_err(|_| format!("Could not reach {}.", provider.label))?;
    if !response.status().is_success() { return Err(describe_error(provider, response).await); }
    let value: Value = response.json().await.map_err(|_| format!("{} returned an unreadable difficulty score.", provider.label))?;
    let text = match provider.protocol {
        Protocol::OpenAi => value["choices"][0]["message"]["content"].as_str().unwrap_or("").to_owned(),
        Protocol::Anthropic => value["content"].as_array().map(|parts| parts.iter().filter_map(|part| part["text"].as_str()).collect::<String>()).unwrap_or_default(),
        Protocol::Gemini => value["candidates"][0]["content"]["parts"].as_array().map(|parts| parts.iter().filter_map(|part| part["text"].as_str()).collect::<String>()).unwrap_or_default(),
    };
    text.chars().find_map(|ch| ch.to_digit(10)).filter(|score| (1..=5).contains(score)).map(|score| score as u8)
        .ok_or_else(|| format!("{} did not return a difficulty score.", provider.label))
}

const ANTHROPIC_VERSION: &str = "2023-06-01";

fn data_url(image: &str) -> Option<(String, String)> {
    let rest = image.strip_prefix("data:")?;
    let (meta, data) = rest.split_once(',')?;
    let media = meta.strip_suffix(";base64")?;
    if !media.starts_with("image/") || data.is_empty() || data.len() > 20_000_000 { return None; }
    Some((media.to_owned(), data.to_owned()))
}

/// Convert canonical OpenAI-style messages into Anthropic Messages API bodies.
fn encode_anthropic(system: &str, messages: &[Value], model: &str, max_tokens: u32) -> Value {
    let mut wire = Vec::new();
    for message in messages {
        let role = message["role"].as_str().unwrap_or("user");
        if role != "user" && role != "assistant" { continue; }
        let mut blocks = Vec::new();
        if let Some(text) = message["content"].as_str() {
            if !text.is_empty() { blocks.push(json!({"type":"text", "text":text})); }
        } else if let Some(parts) = message["content"].as_array() {
            for part in parts {
                if let Some(text) = part["text"].as_str() {
                    if !text.is_empty() { blocks.push(json!({"type":"text", "text":text})); }
                } else if let Some(url) = part["image_url"]["url"].as_str() {
                    if let Some((media, data)) = data_url(url) {
                        blocks.push(json!({"type":"image", "source":{"type":"base64", "media_type":media, "data":data}}));
                    }
                }
            }
        }
        if blocks.is_empty() { blocks.push(json!({"type":"text", "text":"(empty)"})); }
        wire.push(json!({"role": role, "content": blocks}));
    }
    // Anthropic rejects a max_tokens above the model's own output ceiling, and
    // that ceiling is 128K on every current model. Clamping here means a setting
    // of 131072 asks for 128K instead of failing the request outright.
    let bounded = max_tokens.clamp(1, 128_000);
    let mut body = json!({"model": model, "max_tokens": bounded, "messages": wire, "stream": true});
    if !system.trim().is_empty() { body["system"] = json!(system); }
    body
}

fn encode_gemini(system: &str, messages: &[Value]) -> Value {
    let mut contents = Vec::new();
    for message in messages {
        let role = message["role"].as_str().unwrap_or("user");
        if role != "user" && role != "assistant" { continue; }
        let mut parts = Vec::new();
        if let Some(text) = message["content"].as_str() {
            if !text.is_empty() { parts.push(json!({"text": text})); }
        } else if let Some(blocks) = message["content"].as_array() {
            for block in blocks {
                if let Some(text) = block["text"].as_str() {
                    if !text.is_empty() { parts.push(json!({"text": text})); }
                } else if let Some(url) = block["image_url"]["url"].as_str() {
                    if let Some((media, data)) = data_url(url) {
                        parts.push(json!({"inlineData": {"mimeType": media, "data": data}}));
                    }
                }
            }
        }
        if parts.is_empty() { continue; }
        contents.push(json!({"role": if role == "assistant" { "model" } else { "user" }, "parts": parts}));
    }
    let mut body = json!({"contents": contents});
    if !system.trim().is_empty() { body["systemInstruction"] = json!({"parts":[{"text": system}]}); }
    body
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Stop { Complete, Truncated, Filtered }

#[derive(Default)]
struct Round {
    text: String,
    thinking: String,
    stop: Option<Stop>,
    /// Tokens the provider billed for this round: (input, output). Providers that
    /// omit a usage block leave this empty rather than having one guessed here.
    usage: TokenUsage,
}

/// Provider-reported token counts. Kept separate from character estimates so the
/// Statistics screen can say which figure came from the provider.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub(crate) struct TokenUsage {
    pub input: Option<u32>,
    pub output: Option<u32>,
}

impl TokenUsage {
    /// Combine two readings from the same response. Later values win, because
    /// Anthropic reports `output_tokens: 1` on `message_start` and the real count
    /// on `message_delta`; keeping the first value would report a one-token reply.
    fn merge(self, other: TokenUsage) -> TokenUsage {
        TokenUsage {
            input: other.input.or(self.input),
            output: other.output.or(self.output),
        }
    }

    /// Total billed tokens, when the provider reported any.
    pub(crate) fn total(self) -> Option<u32> {
        match (self.input, self.output) {
            (Some(i), Some(o)) => Some(i + o),
            (None, Some(o)) => Some(o),
            (Some(i), None) => Some(i),
            (None, None) => None,
        }
    }
}

/// Reads the usage block from an OpenAI-compatible stream event.
/// Shape: `{"usage": {"prompt_tokens": 12, "completion_tokens": 34}}`.
fn usage_from_openai(event: &Value) -> TokenUsage {
    let usage = &event["usage"];
    TokenUsage {
        input: usage["prompt_tokens"].as_u64().map(|v| v.min(u32::MAX as u64) as u32),
        output: usage["completion_tokens"].as_u64().map(|v| v.min(u32::MAX as u64) as u32),
    }
}

/// Anthropic reports usage across two events: `message_start` carries
/// `message.usage.input_tokens`, and `message_delta` carries `usage.output_tokens`.
fn usage_from_anthropic(event: &Value) -> TokenUsage {
    match event["type"].as_str() {
        Some("message_start") => TokenUsage {
            input: event["message"]["usage"]["input_tokens"].as_u64().map(|v| v.min(u32::MAX as u64) as u32),
            output: event["message"]["usage"]["output_tokens"].as_u64().map(|v| v.min(u32::MAX as u64) as u32),
        },
        Some("message_delta") => TokenUsage {
            input: event["usage"]["input_tokens"].as_u64().map(|v| v.min(u32::MAX as u64) as u32),
            output: event["usage"]["output_tokens"].as_u64().map(|v| v.min(u32::MAX as u64) as u32),
        },
        _ => TokenUsage::default(),
    }
}

/// Gemini reports `usageMetadata` on the candidate events.
fn usage_from_gemini(event: &Value) -> TokenUsage {
    let meta = &event["usageMetadata"];
    TokenUsage {
        input: meta["promptTokenCount"].as_u64().map(|v| v.min(u32::MAX as u64) as u32),
        output: meta["candidatesTokenCount"].as_u64().map(|v| v.min(u32::MAX as u64) as u32),
    }
}

/// Saturating add for optional token counts: an absent count stays absent.
fn add_opt(a: Option<u32>, b: Option<u32>) -> Option<u32> {
    match (a, b) {
        (Some(x), Some(y)) => Some(x.saturating_add(y)),
        (Some(x), None) => Some(x),
        (None, Some(y)) => Some(y),
        (None, None) => None,
    }
}

fn stop_from_openai(reason: &str) -> Stop {
    match reason {
        "length" => Stop::Truncated,
        "content_filter" => Stop::Filtered,
        _ => Stop::Complete,
    }
}

fn stop_from_anthropic(reason: &str) -> Stop {
    match reason {
        "max_tokens" => Stop::Truncated,
        "refusal" => Stop::Filtered,
        _ => Stop::Complete,
    }
}

fn stop_from_gemini(reason: &str) -> Stop {
    match reason {
        "MAX_TOKENS" => Stop::Truncated,
        "SAFETY" | "RECITATION" | "BLOCKLIST" | "PROHIBITED_CONTENT" | "SPII" => Stop::Filtered,
        _ => Stop::Complete,
    }
}

/// Stream one request and emit deltas. Returns the round text and stop class.
async fn stream_round(
    app: &tauri::AppHandle,
    stream_id: &str,
    provider: &Provider,
    key: &str,
    model: &str,
    system: &str,
    messages: &[Value],
    max_tokens: u32,
    prior_bytes: usize,
) -> Result<Round, String> {
    use futures_util::StreamExt;
    use tauri::Emitter;
    let client = client(300)?;
    let mut builder = match provider.protocol {
        Protocol::OpenAi => {
            // stream_options.include_usage makes the provider send a final chunk
            // with the billed token counts. Without it every cloud reply lands in
            // the database with no token_count, and Statistics cannot price it.
            // Providers that do not understand the field ignore it.
            let mut body = json!({
                "model": model, "messages": messages, "stream": true, "max_tokens": max_tokens,
                "stream_options": {"include_usage": true}
            });
            if let Some(system) = (!system.trim().is_empty()).then_some(json!({"role":"system", "content": system})) {
                if let Some(array) = body["messages"].as_array_mut() { array.insert(0, system); }
            }
            client.post(format!("{}/chat/completions", provider.base)).bearer_auth(key).json(&body)
        }
        Protocol::Anthropic => client.post(format!("{}/messages", provider.base))
            .header("x-api-key", key).header("anthropic-version", ANTHROPIC_VERSION)
            .json(&encode_anthropic(system, messages, model, max_tokens)),
        Protocol::Gemini => client.post(format!("{}/models/{}:streamGenerateContent?alt=sse", provider.base, model))
            .header("x-goog-api-key", key).json(&encode_gemini(system, messages)),
    };
    builder = builder.header(reqwest::header::ACCEPT, "text/event-stream");
    let response = builder.send().await.map_err(|_| format!("Could not reach {}. Check your internet connection and retry.", provider.label))?;
    if !response.status().is_success() { return Err(describe_error(provider, response).await); }
    let mut stream = response.bytes_stream();
    let mut buffer: Vec<u8> = Vec::new();
    let mut round = Round::default();
    let mut emitted = 0usize;
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|_| format!("{} connection interrupted. Retry your message.", provider.label))?;
        buffer.extend_from_slice(&chunk);
        while let Some(position) = buffer.iter().position(|byte| *byte == b'\n') {
            if !crate::engine::valid_stream_line(&buffer[..position]) { return Err(format!("{} sent invalid stream data.", provider.label)); }
            let line = String::from_utf8_lossy(&buffer[..position]).trim().to_owned();
            buffer.drain(..=position);
            let Some(data) = line.strip_prefix("data:") else { continue };
            let data = data.trim();
            if data.is_empty() || data == "[DONE]" { continue; }
            let event: Value = serde_json::from_str(data).map_err(|_| format!("{} sent invalid stream data.", provider.label))?;
            if let Some(error) = event.get("error") {
                if !error.is_null() {
                    let code = error.get("type").or_else(|| error.get("code")).and_then(|value| value.as_str());
                    return Err(provider_error(provider.label, 502, code, None));
                }
            }
            round.usage = round.usage.merge(match provider.protocol {
                Protocol::OpenAi => usage_from_openai(&event),
                Protocol::Anthropic => usage_from_anthropic(&event),
                Protocol::Gemini => usage_from_gemini(&event),
            });
            let (text, thinking, stop) = match provider.protocol {
                Protocol::OpenAi => {
                    let delta = &event["choices"][0]["delta"];
                    if crate::engine::malformed_stream_delta(delta) { return Err(format!("{} sent invalid stream data.", provider.label)); }
                    (delta["content"].as_str().unwrap_or("").to_owned(),
                     delta["reasoning_content"].as_str().unwrap_or("").to_owned(),
                     event["choices"][0]["finish_reason"].as_str().map(stop_from_openai))
                }
                Protocol::Anthropic => match event["type"].as_str() {
                    Some("content_block_delta") => {
                        let delta = &event["delta"];
                        match delta["type"].as_str() {
                            Some("thinking_delta") => (String::new(), delta["thinking"].as_str().unwrap_or("").to_owned(), None),
                            _ => (delta["text"].as_str().unwrap_or("").to_owned(), String::new(), None),
                        }
                    }
                    Some("message_delta") => {
                        let stop = event["delta"]["stop_reason"].as_str().map(stop_from_anthropic);
                        if stop == Some(Stop::Filtered) { return Err(refusal_message(provider)); }
                        (String::new(), String::new(), stop)
                    }
                    // message_stop must not overwrite a max_tokens stop reason.
                    Some("message_stop") => (String::new(), String::new(), None),
                    Some("error") => {
                        return Err(provider_error(provider.label, 502, event["error"]["type"].as_str(), None));
                    }
                    _ => (String::new(), String::new(), None),
                },
                Protocol::Gemini => {
                    if let Some(block) = event["promptFeedback"]["blockReason"].as_str() {
                        return Err(gemini_block_message(provider, block));
                    }
                    let candidate = &event["candidates"][0];
                    let mut text = String::new();
                    if let Some(parts) = candidate["content"]["parts"].as_array() {
                        for part in parts { if let Some(value) = part["text"].as_str() { text.push_str(value); } }
                    }
                    let stop = candidate["finishReason"].as_str().map(stop_from_gemini);
                    if stop == Some(Stop::Filtered) { return Err(gemini_block_message(provider, "SAFETY")); }
                    (text, String::new(), stop)
                }
            };
            if !text.is_empty() || !thinking.is_empty() {
                if prior_bytes.saturating_add(round.text.len()).saturating_add(text.len()) > crate::engine::MAX_STREAM_TEXT_BYTES {
                    return Err("The response exceeded the size limit. Retry with a shorter answer.".into());
                }
                round.text.push_str(&text);
                round.thinking.push_str(&thinking);
                emitted += 1;
                let _ = app.emit("chat-delta", crate::engine::ChatDeltaEvent {
                    stream_id: stream_id.to_owned(),
                    content_delta: text,
                    thinking_delta: thinking,
                });
            }
            if let Some(stop) = stop { round.stop = Some(stop); }
        }
        if buffer.len() > 1024 * 1024 { return Err(format!("{} sent an oversized stream event.", provider.label)); }
    }
    if round.stop.is_none() {
        if emitted == 0 { return Err(format!("{} ended the response without text. Retry, or choose another model.", provider.label)); }
        round.stop = Some(Stop::Complete);
    }
    Ok(round)
}

fn refusal_message(provider: &Provider) -> String {
    format!("{} blocked this response with a safety filter. Any partial answer is kept, nothing is locked, and the chat still works. Reword or shorten your message, or retry. This is not a billing error.", provider.label)
}

fn gemini_block_message(provider: &Provider, reason: &str) -> String {
    let hint = match reason {
        "SAFETY" => "a safety filter",
        "RECITATION" => "possible reproduced copyrighted text",
        "PROHIBITED_CONTENT" => "prohibited content",
        _ => "a content filter",
    };
    format!("{} stopped the response because of {hint}. Nothing was added to the saved chat and the rest of the chat still works. Reword the request or retry.", provider.label)
}

/// Stream a chat, execute the existing text-command protocol, and continue
/// automatically when the provider stops because of the output-token limit.
/// Command safety limits and workspace revalidation are unchanged.
#[allow(clippy::too_many_arguments)]
pub(crate) async fn stream_chat(
    app: tauri::AppHandle,
    stream_id: &str,
    provider_id: &str,
    key: Zeroizing<String>,
    model: String,
    system_prompt: String,
    mut messages: Vec<Value>,
    max_tokens: u32,
    mut session: crate::command_session::CommandSession,
    workspace_root: Option<std::path::PathBuf>,
    read_only: bool,
    snapshots: Option<std::path::PathBuf>,
    commands_enabled: bool,
    usage_out: &mut TokenUsage,
) -> Result<(), String> {
    use tauri::Emitter;
    let provider = provider(provider_id)?;
    let mut total_bytes = 0usize;
    for round in 0..10 {
        let mut round_text = String::new();
        let mut continuations = 0;
        let stop = loop {
            let result = stream_round(&app, stream_id, provider, key.as_str(), &model, &system_prompt, &messages, max_tokens, total_bytes).await?;
            total_bytes = total_bytes.saturating_add(result.text.len());
            // Every round is billed separately, so add them up as they go. A
            // continuation round reports its own prompt, which already includes
            // the text so far.
            *usage_out = TokenUsage {
                input: add_opt(usage_out.input, result.usage.input),
                output: add_opt(usage_out.output, result.usage.output),
            };
            round_text.push_str(&result.text);
            let stop = result.stop.unwrap_or(Stop::Complete);
            // Keep going. Three was the number that turned a long answer into an
            // error naming a setting the person had already maxed out. A reply
            // that reaches the ceiling is unfinished, and the honest thing is to
            // finish it; the bound is there so a pathological model cannot loop
            // forever, not so ordinary work hits it.
            if stop == Stop::Truncated && continuations < 24 {
                continuations += 1;
                messages.push(json!({"role":"assistant", "content": round_text.clone()}));
                messages.push(json!({"role":"user", "content": "Continue exactly where you stopped. Do not repeat text already shown and do not restart the answer."}));
                continue;
            }
            break stop;
        };
        if stop == Stop::Filtered { return Err(refusal_message(provider)); }
        // A reply that is still unfinished after every continuation is not an
        // error: the model did what it was asked and ran out of room in one
        // response. Returning an error made the app show a red toast telling the
        // person to raise a setting that was already at its maximum, which is
        // exactly the dead end they were already in. The text is kept; the note
        // says what to do next and stays in the transcript.
        if stop == Stop::Truncated && !round_text.is_empty() {
            let note = format!(
                "\n\n---\n*This reply reached the {max_tokens}-token ceiling and was continued {continuations} times. Nothing was cut off: ask for the next part to continue.*"
            );
            let _ = app.emit("chat-delta", crate::engine::ChatDeltaEvent {
                stream_id: stream_id.to_owned(),
                content_delta: note,
                thinking_delta: String::new(),
            });
        }
        let mut watchdog = crate::command_watchdog::Watchdog::default();
        let mut commands = if commands_enabled { watchdog.feed(&round_text) } else { Vec::new() };
        if commands_enabled { commands.extend(watchdog.finish()); }
        if commands_enabled && watchdog.exceeded_limits() {
            return Err("The response exceeded the text-command limit. No text commands in this round were run.".into());
        }
        if commands.is_empty() { return Ok(()); }
        if round == 9 { return Err("The command follow-up limit was reached. Continue in a new message.".into()); }
        if session.actions_exhausted() { return Err("The action limit for this response was reached. Continue in a new message.".into()); }
        messages.push(json!({"role":"assistant", "content": round_text.clone()}));
        tokio::task::yield_now().await; // Allow cancellation before synchronous file work.
        let results = crate::engine::dispatch_commands(&app, stream_id, &mut session, &commands, workspace_root.as_deref(), read_only, snapshots.as_deref(), true);
        messages.push(json!({"role":"user", "content": crate::engine::private_command_results(results)}));
        let _ = app.emit("chat-delta", crate::engine::ChatDeltaEvent { stream_id: stream_id.to_owned(), content_delta: "\n\n".into(), thinking_delta: String::new() });
    }
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderBalance {
    pub available: bool,
    pub currency: String,
    pub remaining: Option<f64>,
    pub used: Option<f64>,
    pub note: String,
}

fn number_at(value: &Value, paths: &[&[&str]]) -> Option<f64> {
    for path in paths {
        let mut cursor = value;
        let mut found = true;
        for key in *path {
            match cursor.get(*key) { Some(next) => cursor = next, None => { found = false; break } }
        }
        if !found { continue; }
        if let Some(number) = cursor.as_f64() { return Some(number); }
        if let Some(text) = cursor.as_str() {
            if let Ok(number) = text.trim().replace(',', "").parse::<f64>() { return Some(number); }
        }
    }
    None
}

/// Best-effort account balance. Only documented, read-only billing endpoints
/// are called; a provider that does not expose one gets an honest explanation
/// instead of an invented number. Keys never appear in the returned payload.
#[tauri::command]
pub async fn cloud_provider_balance(provider_id: String) -> Result<ProviderBalance, String> {
    let info = provider(&provider_id)?;
    let key = read_key(info.id)?;
    let unavailable = |note: &str| ProviderBalance { available: false, currency: "USD".into(), remaining: None, used: None, note: note.into() };
    let client = reqwest::Client::builder().timeout(Duration::from_secs(15)).build().map_err(|_| "Could not create a network client.".to_string())?;
    let (url, auth) = match info.id {
        "openrouter" => ("https://openrouter.ai/api/v1/credits".to_string(), format!("Bearer {}", key.as_str())),
        "deepseek" => ("https://api.deepseek.com/user/balance".to_string(), format!("Bearer {}", key.as_str())),
        "arena" => ("https://api.arena.ai/v1/credits".to_string(), format!("Bearer {}", key.as_str())),
        _ => return Ok(unavailable(&format!("{} does not expose account balance through its public API. Check the provider dashboard for remaining credit.", info.label))),
    };
    let response = client.get(url).header(reqwest::header::AUTHORIZATION, auth).send().await
        .map_err(|_| format!("Could not reach {}. Check your internet connection.", info.label))?;
    if !response.status().is_success() {
        return Ok(unavailable(&format!("{} did not return a balance. Check the provider dashboard for remaining credit.", info.label)));
    }
    let body: Value = response.json().await.map_err(|_| format!("{} returned a balance response Parley could not read.", info.label))?;
    let used = number_at(&body, &[&["used"], &["usage"], &["data", "total_usage"], &["data", "used"]]);
    // OpenRouter reports purchased credits and lifetime usage separately, so
    // remaining is the difference rather than the purchased total.
    let remaining = if info.id == "openrouter" {
        match (number_at(&body, &[&["data", "total_credits"]]), used) {
            (Some(total), Some(used)) => Some(total - used),
            (total, _) => total,
        }
    } else {
        number_at(&body, &[&["remaining"], &["balance"], &["credits"], &["data", "remaining"], &["data", "balance"], &["balance_infos", "0", "total_balance"]])
    };
    // DeepSeek returns a list of currency balances; read the first entry explicitly.
    let remaining = remaining.or_else(|| body["balance_infos"].as_array().and_then(|items| items.first()).and_then(|item| item["total_balance"].as_str()).and_then(|value| value.parse::<f64>().ok()));
    match remaining {
        Some(remaining) => Ok(ProviderBalance { available: true, currency: "USD".into(), remaining: Some(remaining), used, note: format!("Reported by {}.", info.label) }),
        None => Ok(unavailable(&format!("{} responded, but its balance format is not supported yet. Check the provider dashboard.", info.label))),
    }
}
