# Parley (work in progress)

This branch transitions the existing desktop and Android applications to Parley. The redesign and migration are not complete; see [HANDOFF.md](HANDOFF.md) for the current status and remaining milestones. Do not treat the branch artifacts as a finished release.

The desktop now copies the previous desktop database on first launch into its new app-data directory, using a SQLite online backup. It leaves the old database and model files in place. Back up your data before testing; installed and portable migrations have not been tested on a real Windows machine. Android still uses its original application ID and data locations; changing those safely requires a separately tested export/import path. The Arena API provider, command protocol, ParleyCalls and relay do not exist yet.

The imported application documentation below describes the original app and may not reflect the redesign in progress.

---

# Luai — Private, Unrestricted Local AI (Windows PC & Android)

**Luai** is a 100% offline, private, unrestricted local AI suite built in two native editions:

1. **Luai Desktop (Windows 10/11 x64 `.exe`)** — Tauri v2 + Rust + React 19 Aero Prism Studio powered by `llama.cpp` Vulkan Hybrid GPU+RAM acceleration (`desktop/`).
2. **Luai Mobile (Android `arm64-v8a` `.apk`)** — Jetpack Compose Material 3 app powered by `llama.cpp` `v1.1.0` with ARM **KleidiAI** & **libmtmd** multimodal vision (`app/`).

---

## Windows PC Edition (`desktop/`)

Designed for polished desktop ergonomics and **OOM-safe hybrid GPU + DDR4 speed**, specially tuned for systems like **NVIDIA GTX 1050 (2 GB VRAM) + 16 GB DDR4 RAM**:

- **Zero-OOM GTX 1050 2 GB Hybrid Acceleration**: Uses `--n-gpu-layers auto --fit on --fit-target 320 --no-kv-offload --no-mmproj-offload` so Vulkan dynamically packs maximum model layers into 2 GB VRAM while holding KV cache and overflow weights cleanly in 16 GB DDR4 system RAM (with automatic safe AVX2 CPU fallback if VRAM is busy).
- **User-Selectable Model Folder**: Pick any drive or folder (`D:\AI\Models`, secondary SSD, etc.) via native Windows folder picker, view real-time drive free space, open in Windows Explorer, import any existing `.gguf` + `mmproj`, and download models with pause/resume (`HTTP Range`).
- **Stronger Curated PC Abliterated Catalog**:
  - `Qwen3-VL 4B Abliterated` (Q4_K_M + Vision `mmproj` — best GTX 1050 sweet spot)
  - `Qwen3 4B Abliterated` (Fast daily driver + reasoning)
  - `Qwen3 8B Abliterated` & `Qwen3-VL 8B Abliterated` (Desktop 8B coding/vision + DDR4 hybrid)
  - `Gemma 3 4B Abliterated` & `Gemma 3 12B Abliterated` (Creative prose & vision across 16 GB RAM)
  - `Qwen3-VL 2B Abliterated` (Full-VRAM turbo mode)
- **Single-Folder PC Access (Strictly Contained)**: Zero PC file access by default; pick **one folder** via native Windows dialog to grant full (or Read-Only) `list`, `search`, `read`, `write`, `edit`, `mkdir`, `move`, and `delete` AI tool-calling strictly inside that folder with canonical path/symlink containment (`desktop/src-tauri/src/workspace.rs`).
- **Live Internet Access Toggle**: Toggle `Internet On / Offline` in chat to let local models run `web_search` and SSRF-guarded public `fetch_webpage` calls (`desktop/src-tauri/src/web.rs`).
- **Experimental · Arena.ai Agent Mode Bridge (`desktop/extension/`)**: Export/install the Manifest V3 browser extension in Chrome, Edge, Brave, Opera, or Firefox where you are signed in to `arena.ai` in **Agent Mode**. Hold **`A` + click New Chat** (or press **`Ctrl+Shift+A`** / click **⚡**) in Luai to chat with your open background `arena.ai` Agent Mode tab directly inside Luai's Aero GUI (`127.0.0.1:47821`, Agent Mode Only).
- **Polished Frutiger Aero Prism Studio UI**: 4 live glassmorphism themes (`Midnight Prism`, `Aqua Sky Aero`, `Emerald Aurora`, `Amber Prism`), adjustable glass blur & bokeh glow, drag-and-drop images & `.gguf` files from Windows Explorer, `Ctrl+V` Snipping Tool screenshot paste, GFM Markdown + `highlight.js` code cards, collapsible `<think>` traces, 6 built-in + custom personalities, offline Windows `System.Speech` voice dictation & TTS, and `.md` chat export.

### Building Windows `.exe`

Automated via `.github/workflows/build-windows.yml`, producing both:
- `Luai-Desktop-v1.0.0-x64-Setup.exe` (Per-user NSIS Installer)
- `Luai-Desktop-v1.0.0-x64-Portable.zip` (Standalone Portable Folder)

---

## Android Edition (`app/`)

- **100% Local & Unrestricted**: Runs abliterated GGUF models directly on Android (`Qwen3-VL 2B`, `Qwen2.5-VL 3B`, `Qwen3 1.7B`, `Llama 3.2 1B`) or any imported `.gguf` (+ optional `mmproj.gguf`).
- **Vision & Voice Orb**: Camera/gallery image understanding (`<= 672 px`) + live **Aero-Prism Voice Orb** using Android on-device `SpeechRecognizer` and sentence-buffered streaming `TextToSpeech`.
- **Automated CI**: `.github/workflows/build-apk.yml` builds and publishes `Luai-v1.0.0-arm64.apk`.
