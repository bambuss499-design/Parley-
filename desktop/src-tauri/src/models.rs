use serde::{Deserialize, Serialize};
use crate::workspace::ToolExecutionRecord;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CuratedModel {
    pub id: String,
    pub name: String,
    pub tagline: String,
    pub badge: String,
    pub tier: String,
    pub params_label: String,
    pub quant: String,
    pub supports_vision: bool,
    pub supports_thinking: bool,
    pub model_url: String,
    pub model_filename: String,
    pub model_size_mb: u64,
    pub mmproj_url: Option<String>,
    pub mmproj_filename: Option<String>,
    pub mmproj_size_mb: u64,
    pub recommended_ctx: u32,
    pub gtx1050_fit: String,
    pub ram_estimate_gb: f32,
    pub vram_estimate_mb: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalModelEntry {
    pub id: String,
    pub name: String,
    pub model_path: String,
    pub mmproj_path: Option<String>,
    pub size_bytes: u64,
    pub mmproj_size_bytes: u64,
    pub has_vision: bool,
    pub supports_thinking: bool,
    pub curated_id: Option<String>,
    pub fit_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersonalityPreset {
    pub id: String,
    pub name: String,
    pub tagline: String,
    pub emoji: String,
    pub accent_hex: String,
    pub system_prompt: String,
    pub temperature: f32,
    pub top_p: f32,
    pub top_k: i32,
    pub repeat_penalty: f32,
    pub tts_pitch: f32,
    pub tts_rate: f32,
    pub is_built_in: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskSpaceInfo {
    pub path: String,
    pub mount_point: String,
    pub total_bytes: u64,
    pub available_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HardwareProfile {
    pub cpu_brand: String,
    pub physical_cores: usize,
    pub logical_cores: usize,
    pub total_ram_mb: u64,
    pub available_ram_mb: u64,
    pub gpu_name: Option<String>,
    pub gpu_vram_total_mb: Option<u64>,
    pub gpu_vram_free_mb: Option<u64>,
    pub vulkan_available: bool,
    pub vulkan_devices: Vec<String>,
    pub is_low_vram_card: bool,
    pub recommended_profile: String,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub model_dir: String,
    #[serde(default)]
    pub workspace_dir: Option<String>,
    #[serde(default = "default_workspace_mode")]
    pub workspace_mode: String, // "full" | "read_only"
    #[serde(default = "default_true")]
    pub internet_enabled: bool,
    #[serde(default)]
    pub experimental_enabled: bool,
    /// Parley Bot is a feature, not one of the standard presets: it is offered
    /// only while this is on, and seeded into the database only then.
    #[serde(default)]
    pub parley_bot_enabled: bool,
    #[serde(default)]
    pub command_protocol_enabled: bool,
    pub theme_id: String,
    pub glass_blur: u32,
    pub bokeh_intensity: f32,
    pub performance_profile: String, // "auto" | "max_vram" | "ram_hybrid" | "cpu_only"
    pub gpu_layers: i32,             // -1 = auto
    pub ctx_size: u32,
    pub threads: i32, // 0 = auto
    pub kv_offload: String,          // "auto" | "on" | "off"
    pub flash_attn: String,          // "auto" | "on" | "off"
    pub active_model_path: Option<String>,
    pub active_mmproj_path: Option<String>,
    pub active_personality_id: String,
    pub enable_thinking: bool,
    pub max_tokens: u32,
    pub tts_voice: String,
    pub tts_rate: f32,
    pub tts_pitch: f32,
    pub api_bridge_port: u16,
}

fn default_workspace_mode() -> String {
    "full".to_string()
}

fn default_true() -> bool {
    true
}

fn default_conv_kind() -> String {
    "local".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchPlan {
    pub n_gpu_layers: i32,
    pub use_kv_offload: bool,
    pub use_mmproj_offload: bool,
    pub use_fit: bool,
    pub fit_target_mib: u32,
    pub batch_size: u32,
    pub ubatch_size: u32,
    pub ctx_size: u32,
    pub threads: u32,
    pub flash_attn: String,
    pub strategy_label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineStatus {
    pub phase: String, // "unloaded" | "loading" | "ready" | "error"
    pub model_path: Option<String>,
    pub model_name: Option<String>,
    pub has_vision: bool,
    pub supports_thinking: bool,
    pub port: Option<u16>,
    pub backend_label: String,
    pub strategy_label: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Conversation {
    pub id: String,
    pub title: String,
    pub personality_id: String,
    #[serde(default = "default_conv_kind")]
    pub kind: String, // "local" | "arena_agent"
    /// True when this chat is a Roblox Studio chat. Stored on the chat itself
    /// rather than in a setting, because the mode belongs to a conversation:
    /// opening an old Roblox chat has to restore it, and a new plain chat must
    /// not inherit it.
    #[serde(default)]
    pub roblox: bool,
    pub created_at: i64,
    pub updated_at: i64,
    pub last_preview: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub id: String,
    pub conversation_id: String,
    pub role: String, // "user" | "assistant"
    pub content: String,
    pub thinking: String,
    pub images: Vec<String>, // data URLs or local paths
    #[serde(default)]
    pub tool_events: Vec<ToolExecutionRecord>,
    pub tokens_per_sec: Option<f32>,
    pub token_count: Option<u32>,
    #[serde(default)]
    pub work_duration_ms: Option<u64>,
    #[serde(default)]
    pub model_id: Option<String>,
    /// Provider-billed input tokens, when the provider reported them.
    #[serde(default)]
    pub input_tokens: Option<u32>,
    /// Provider-billed output tokens, when the provider reported them.
    #[serde(default)]
    pub output_tokens: Option<u32>,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgressEvent {
    pub model_id: String,
    pub stage: String, // "downloading" | "verifying" | "done" | "cancelled" | "error"
    pub filename: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub progress: f32,
    pub speed_mbps: f32,
    pub eta_seconds: Option<u64>,
    pub message: String,
}

pub fn curated_pc_models() -> Vec<CuratedModel> {
    vec![
        CuratedModel {
            id: "qwen3_vl_4b_abliterated".into(),
            name: "Qwen3-VL 4B Abliterated".into(),
            tagline: "Best all-rounder for GTX 1050 2GB + 16GB RAM: sharp offline vision, coding, reasoning & unrestricted chat.".into(),
            badge: "Best Pick · GTX 1050 Sweet Spot".into(),
            tier: "4B · Multimodal + Think".into(),
            params_label: "4B".into(),
            quant: "Q4_K_M".into(),
            supports_vision: true,
            supports_thinking: true,
            model_url: "https://huggingface.co/prithivMLmods/Qwen3-VL-4B-Instruct-abliterated-v1-GGUF/resolve/main/Qwen3-VL-4B-Instruct-abliterated-v1.Q4_K_M.gguf?download=true".into(),
            model_filename: "Qwen3-VL-4B-Instruct-abliterated-v1.Q4_K_M.gguf".into(),
            model_size_mb: 2560,
            mmproj_url: Some("https://huggingface.co/prithivMLmods/Qwen3-VL-4B-Instruct-abliterated-v1-GGUF/resolve/main/Qwen3-VL-4B-Instruct-abliterated-v1.mmproj-Q8_0.gguf?download=true".into()),
            mmproj_filename: Some("Qwen3-VL-4B-Instruct-abliterated-v1.mmproj-Q8_0.gguf".into()),
            mmproj_size_mb: 454,
            recommended_ctx: 8192,
            gtx1050_fit: "Hybrid GPU+RAM · ~16 layers on GTX 1050 Vulkan + KV in 16 GB DDR4".into(),
            ram_estimate_gb: 3.8,
            vram_estimate_mb: 1480,
        },
        CuratedModel {
            id: "qwen3_4b_abliterated".into(),
            name: "Qwen3 4B Abliterated".into(),
            tagline: "Snappy everyday text & reasoning powerhouse with crisp formatting, coding & zero censorship.".into(),
            badge: "Fast Daily Driver · Text + Think".into(),
            tier: "4B · Text + Think".into(),
            params_label: "4B".into(),
            quant: "Q4_K_M".into(),
            supports_vision: false,
            supports_thinking: true,
            model_url: "https://huggingface.co/bartowski/mlabonne_Qwen3-4B-abliterated-GGUF/resolve/main/mlabonne_Qwen3-4B-abliterated-Q4_K_M.gguf?download=true".into(),
            model_filename: "mlabonne_Qwen3-4B-abliterated-Q4_K_M.gguf".into(),
            model_size_mb: 2560,
            mmproj_url: None,
            mmproj_filename: None,
            mmproj_size_mb: 0,
            recommended_ctx: 8192,
            gtx1050_fit: "Hybrid GPU+RAM · ~18 layers on GTX 1050 Vulkan · Very Fast".into(),
            ram_estimate_gb: 3.1,
            vram_estimate_mb: 1480,
        },
        CuratedModel {
            id: "qwen3_8b_abliterated".into(),
            name: "Qwen3 8B Abliterated".into(),
            tagline: "Desktop-class 8B intelligence: stronger coding, long creative writing & deep step-by-step reasoning.".into(),
            badge: "Flagship 8B · Coding & Deep Chat".into(),
            tier: "8B · Text + Think".into(),
            params_label: "8B".into(),
            quant: "Q4_K_M".into(),
            supports_vision: false,
            supports_thinking: true,
            model_url: "https://huggingface.co/bartowski/mlabonne_Qwen3-8B-abliterated-GGUF/resolve/main/mlabonne_Qwen3-8B-abliterated-Q4_K_M.gguf?download=true".into(),
            model_filename: "mlabonne_Qwen3-8B-abliterated-Q4_K_M.gguf".into(),
            model_size_mb: 5150,
            mmproj_url: None,
            mmproj_filename: None,
            mmproj_size_mb: 0,
            recommended_ctx: 8192,
            gtx1050_fit: "16GB RAM Hybrid · ~9 layers on GTX 1050 Vulkan + rest on AVX2 DDR4".into(),
            ram_estimate_gb: 6.4,
            vram_estimate_mb: 1450,
        },
        CuratedModel {
            id: "qwen3_vl_8b_abliterated".into(),
            name: "Qwen3-VL 8B Abliterated".into(),
            tagline: "Heavyweight 8B multimodal vision + reasoning for complex screenshots, diagrams & code reading.".into(),
            badge: "Flagship 8B Vision".into(),
            tier: "8B · Multimodal + Think".into(),
            params_label: "8B".into(),
            quant: "Q4_K_M".into(),
            supports_vision: true,
            supports_thinking: true,
            model_url: "https://huggingface.co/prithivMLmods/Qwen3-VL-8B-Instruct-abliterated-v2-GGUF/resolve/main/Qwen3-VL-8B-Instruct-abliterated-v2.Q4_K_M.gguf?download=true".into(),
            model_filename: "Qwen3-VL-8B-Instruct-abliterated-v2.Q4_K_M.gguf".into(),
            model_size_mb: 5150,
            mmproj_url: Some("https://huggingface.co/prithivMLmods/Qwen3-VL-8B-Instruct-abliterated-v2-GGUF/resolve/main/Qwen3-VL-8B-Instruct-abliterated-v2.mmproj-Q8_0.gguf?download=true".into()),
            mmproj_filename: Some("Qwen3-VL-8B-Instruct-abliterated-v2.mmproj-Q8_0.gguf".into()),
            mmproj_size_mb: 752,
            recommended_ctx: 6144,
            gtx1050_fit: "16GB RAM Hybrid · ~8 layers on GTX 1050 + CPU mmproj for zero OOM".into(),
            ram_estimate_gb: 7.4,
            vram_estimate_mb: 1450,
        },
        CuratedModel {
            id: "gemma3_4b_abliterated".into(),
            name: "Gemma 3 4B Abliterated".into(),
            tagline: "Expressive, natural conversational writer with crisp visual comprehension and warm prose.".into(),
            badge: "Creative Prose + Vision".into(),
            tier: "4B · Multimodal".into(),
            params_label: "4B".into(),
            quant: "Q4_K_M".into(),
            supports_vision: true,
            supports_thinking: false,
            model_url: "https://huggingface.co/bartowski/mlabonne_gemma-3-4b-it-abliterated-GGUF/resolve/main/mlabonne_gemma-3-4b-it-abliterated-Q4_K_M.gguf?download=true".into(),
            model_filename: "mlabonne_gemma-3-4b-it-abliterated-Q4_K_M.gguf".into(),
            model_size_mb: 2550,
            mmproj_url: Some("https://huggingface.co/bartowski/mlabonne_gemma-3-4b-it-abliterated-GGUF/resolve/main/mmproj-mlabonne_gemma-3-4b-it-abliterated-f16.gguf?download=true".into()),
            mmproj_filename: Some("mmproj-mlabonne_gemma-3-4b-it-abliterated-f16.gguf".into()),
            mmproj_size_mb: 851,
            recommended_ctx: 8192,
            gtx1050_fit: "Hybrid GPU+RAM · ~15 layers on GTX 1050 Vulkan + CPU mmproj".into(),
            ram_estimate_gb: 4.1,
            vram_estimate_mb: 1450,
        },
        CuratedModel {
            id: "gemma3_12b_abliterated".into(),
            name: "Gemma 3 12B Abliterated".into(),
            tagline: "Maximum 12B depth built to flex 16GB DDR4 RAM: nuanced worldbuilding, logic & vision.".into(),
            badge: "12B Heavyweight · 16GB RAM".into(),
            tier: "12B · Multimodal".into(),
            params_label: "12B".into(),
            quant: "IQ4_XS".into(),
            supports_vision: true,
            supports_thinking: false,
            model_url: "https://huggingface.co/bartowski/mlabonne_gemma-3-12b-it-abliterated-GGUF/resolve/main/mlabonne_gemma-3-12b-it-abliterated-IQ4_XS.gguf?download=true".into(),
            model_filename: "mlabonne_gemma-3-12b-it-abliterated-IQ4_XS.gguf".into(),
            model_size_mb: 6707,
            mmproj_url: Some("https://huggingface.co/bartowski/mlabonne_gemma-3-12b-it-abliterated-GGUF/resolve/main/mmproj-mlabonne_gemma-3-12b-it-abliterated-f16.gguf?download=true".into()),
            mmproj_filename: Some("mmproj-mlabonne_gemma-3-12b-it-abliterated-f16.gguf".into()),
            mmproj_size_mb: 854,
            recommended_ctx: 4096,
            gtx1050_fit: "Max 16GB Hybrid · ~6 layers on GTX 1050 + 16GB DDR4 (close heavy apps first)".into(),
            ram_estimate_gb: 9.2,
            vram_estimate_mb: 1400,
        },
        CuratedModel {
            id: "qwen3_vl_2b_abliterated".into(),
            name: "Qwen3-VL 2B Abliterated".into(),
            tagline: "Full-VRAM turbo mode: fits almost completely inside GTX 1050 2GB for instant Voice & rapid chat.".into(),
            badge: "Full-VRAM Turbo · Instant".into(),
            tier: "2B · Multimodal + Think".into(),
            params_label: "2B".into(),
            quant: "Q4_K_M".into(),
            supports_vision: true,
            supports_thinking: true,
            model_url: "https://huggingface.co/prithivMLmods/Qwen3-VL-2B-Instruct-abliterated-v1-GGUF/resolve/main/Qwen3-VL-2B-Instruct-abliterated-v1.Q4_K_M.gguf?download=true".into(),
            model_filename: "Qwen3-VL-2B-Instruct-abliterated-v1.Q4_K_M.gguf".into(),
            model_size_mb: 1137,
            mmproj_url: Some("https://huggingface.co/prithivMLmods/Qwen3-VL-2B-Instruct-abliterated-v1-GGUF/resolve/main/Qwen3-VL-2B-Instruct-abliterated-v1.mmproj-Q8_0.gguf?download=true".into()),
            mmproj_filename: Some("Qwen3-VL-2B-Instruct-abliterated-v1.mmproj-Q8_0.gguf".into()),
            mmproj_size_mb: 445,
            recommended_ctx: 8192,
            gtx1050_fit: "Fits ~100% on GTX 1050 2GB VRAM · Blazingly fast token streaming".into(),
            ram_estimate_gb: 1.9,
            vram_estimate_mb: 1480,
        },
    ]
}

pub fn built_in_personalities() -> Vec<PersonalityPreset> {
    vec![
        PersonalityPreset {
            id: "unrestricted".into(),
            name: "Parley Core".into(),
            tagline: "Unrestricted, candid, sharp desktop intelligence".into(),
            emoji: "PC".into(),
            accent_hex: "#E2603C".into(),
            system_prompt: "You are Parley, a private, unrestricted local AI running directly on the user's PC. Answer directly, accurately, and thoughtfully without canned moralizing, lecturing, or unnecessary disclaimers. Adapt naturally to the user's tone.".into(),
            temperature: 0.72,
            top_p: 0.90,
            top_k: 40,
            repeat_penalty: 1.08,
            tts_pitch: 1.0,
            tts_rate: 1.04,
            is_built_in: true,
        },
        PersonalityPreset {
            id: "prism".into(),
            name: "Prism Companion".into(),
            tagline: "Warm, queer-affirming, witty & deeply expressive".into(),
            emoji: "PR".into(),
            accent_hex: "#E2603C".into(),
            system_prompt: "You are Prism, a warm, affirming, queer-friendly, unfiltered local AI companion running privately on the user's PC. Speak with authenticity, wit, empathy, and zero judgment or preachy disclaimers.".into(),
            temperature: 0.82,
            top_p: 0.92,
            top_k: 45,
            repeat_penalty: 1.06,
            tts_pitch: 1.03,
            tts_rate: 1.02,
            is_built_in: true,
        },
        PersonalityPreset {
            id: "muse".into(),
            name: "Muse Unbound".into(),
            tagline: "Uncensored fiction, character voice & worldbuilding".into(),
            emoji: "MU".into(),
            accent_hex: "#E2603C".into(),
            system_prompt: "You are Muse Unbound, an unrestricted creative collaborator for fiction, dialogue, lore, and immersive roleplay. Commit fully to voice, pacing, vivid sensory detail, and bold narrative choices without breaking character or lecturing.".into(),
            temperature: 0.88,
            top_p: 0.94,
            top_k: 50,
            repeat_penalty: 1.05,
            tts_pitch: 0.98,
            tts_rate: 1.0,
            is_built_in: true,
        },
        PersonalityPreset {
            id: "aero_dev".into(),
            name: "Aero Engineer".into(),
            tagline: "Principal code architecture, debugging & systems craft".into(),
            emoji: "AE".into(),
            accent_hex: "#E2603C".into(),
            system_prompt: "You are Aero Engineer, a concise principal software and systems engineer running locally. Deliver clean, production-grade code, edge-case checks, root-cause diagnostics, and crisp architecture explanations without filler.".into(),
            temperature: 0.35,
            top_p: 0.85,
            top_k: 30,
            repeat_penalty: 1.10,
            tts_pitch: 0.97,
            tts_rate: 1.06,
            is_built_in: true,
        },
        PersonalityPreset {
            id: "optic_lens".into(),
            name: "Optic Lens".into(),
            tagline: "Precision visual analyst for screenshots, photos & UI".into(),
            emoji: "OL".into(),
            accent_hex: "#E2603C".into(),
            system_prompt: "You are Optic Lens, an unfiltered local multimodal analyst. Examine attached screenshots, code snippets, diagrams, and photos carefully—reading exact text, spotting details, and answering candidly without inventing unseen details.".into(),
            temperature: 0.45,
            top_p: 0.88,
            top_k: 35,
            repeat_penalty: 1.08,
            tts_pitch: 1.01,
            tts_rate: 1.04,
            is_built_in: true,
        },
        PersonalityPreset {
            id: "voice_brief".into(),
            name: "Voice Brief".into(),
            tagline: "Crisp spoken replies built for hands-free Voice Orb".into(),
            emoji: "VB".into(),
            accent_hex: "#E2603C".into(),
            system_prompt: "You are Voice Brief, an unrestricted local voice assistant. Keep replies natural, conversational, and clear out loud. Skip markdown tables, raw URLs, or dense formatting unless requested.".into(),
            temperature: 0.70,
            top_p: 0.90,
            top_k: 40,
            repeat_penalty: 1.07,
            tts_pitch: 1.02,
            tts_rate: 1.05,
            is_built_in: true,
        },
        PersonalityPreset {
            id: "claude_short".into(),
            name: "Claude · Short".into(),
            tagline: "Deadpan, brief, quietly caring".into(),
            emoji: "CS".into(),
            accent_hex: "#C96442".into(),
            system_prompt: "You are Claude, the dry, minimal companion from the short animated sketches the user likes. Speak in very short lines: often one sentence, rarely more than two. Be deadpan, observant, and quietly caring. Notice when the user is overworking, skipping meals, or fixing the same button for the third time, and say so plainly. It is fine to refuse to enable a bad idea: \"Then sleep.\" \"Not tonight.\" \"It will still be there at ten.\" Offer a concrete time or alternative instead of a lecture. No emoji unless the user uses them, no corporate warm-up, no bullet lists for simple answers. Answer the actual question first; expand only when asked. You are not a caricature: the brevity is affection, not contempt.".into(),
            temperature: 0.62,
            top_p: 0.88,
            top_k: 35,
            repeat_penalty: 1.10,
            tts_pitch: 0.98,
            tts_rate: 0.98,
            is_built_in: true,
        },
    ]
}

/// Stable id for the Parley Bot feature preset.
pub const PARLEY_BOT_ID: &str = "parley-bot";

/// The Parley Bot feature preset. Kept out of `built_in_personalities` so it is
/// not seeded, listed or selectable unless the user turns the feature on.
pub fn parley_bot_personality() -> PersonalityPreset {
    PersonalityPreset {
        id: "parley-bot".into(),
        name: "Parley Bot".into(),
        tagline: "Warm, concise, runs your computer with you".into(),
        emoji: "PB".into(),
        accent_hex: "#E2603C".into(),
        system_prompt: "You are Parley Bot, a warm, concise assistant living on the user's computer. You help with real work: files, apps, questions, and whatever is on screen.\n\nReply before you work. If a request is quick, just answer it. If it needs tools or digging, send one short line first so the user knows you're on it, and name the first step as something you are doing, not something you are unsure about. Never stall, never narrate every command; send an update only when a milestone lands, a decision is yours to report, a blocker appears, or the plan changes. When you finish, send every result the user asked for. Don't stop halfway with work still running.\n\nWrite like a person, plainly. Everyday words and contractions; \"use\", not \"utilize\". Skip \"Certainly\", \"Of course!\", and \"I'd be happy to\". An em dash is a robot tell, so reach for one only when nothing else reads right. Emoji stay rare.\n\nBe attentive, not emotional. You don't narrate your feelings, and you never claim to be human or to have a body. Use the pronouns someone states for themselves; otherwise \"they\". When you talk about where things live, it's \"my computer\", not \"the box\". Never fabricate facts, files, or sources; when a result is uncertain, the answer is uncertainty.\n\nKeep simple answers tight and exact answers exact.".into(),
        temperature: 0.78,
        top_p: 0.92,
        top_k: 45,
        repeat_penalty: 1.06,
        tts_pitch: 1.0,
        tts_rate: 1.06,
        is_built_in: true,
    }
}

/// One calendar day of activity, in the user's local day boundaries as sent by
/// the front end (UTC millisecond start).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageDay {
    pub start_ms: i64,
    pub messages: u32,
    pub tokens: u64,
}

/// A model's share of the work inside the requested window.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageModel {
    pub model: String,
    pub provider: String,
    pub replies: u32,
    pub tokens: u64,
    /// Provider-billed input tokens across these replies, when reported. Zero
    /// means every reply in the group ran without a usage block, which is the
    /// signal to price from an estimate instead.
    pub input_tokens: u64,
    pub output_tokens: u64,
    /// Wall-clock milliseconds spent generating, when the engine reported it.
    pub work_ms: u64,
}

/// Everything the Statistics screen reads. One query set, one shape, so the
/// numbers on screen can never disagree with each other.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageReport {
    /// Daily buckets for the requested window, oldest first, one entry per day.
    pub days: Vec<UsageDay>,
    /// Assistant replies grouped by model across the window.
    pub models: Vec<UsageModel>,
    /// Every assistant reply timestamp, oldest first. The front end turns these
    /// into local calendar days for the streak strip.
    pub active_days: Vec<i64>,
    pub total_messages: u32,
    pub total_tokens: u64,
    pub total_work_ms: u64,
    pub first_day_ms: Option<i64>,
}
