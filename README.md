# Luai — Private, Unrestricted Local Android AI

**Luai** is a 100% on-device Android AI assistant powered by `llama.cpp` (`v1.1.0` with ARM **KleidiAI** acceleration & **libmtmd** multimodal vision), engineered to run smoothly on mid-range smartphones such as the **Samsung Galaxy A56 5G** (Exynos 1580, 8 GB / 12 GB RAM) as well as flagship devices.

## Highlights

- **100% Local & Unrestricted**: Downloads and runs abliterated/uncensored GGUF models directly on your phone (`Qwen3-VL 2B Abliterated`, `Qwen2.5-VL 3B Abliterated`, `Qwen3 1.7B Abliterated`, `Llama 3.2 1B Abliterated`) or lets you import any `.gguf` (+ optional `mmproj.gguf`) from local storage. Zero cloud APIs or telemetry.
- **Vision Understanding**: Snap a photo with the camera or attach images from your gallery (`ImageDecoder` EXIF-normalized to `<= 672 px`) for completely offline visual Q&A.
- **Offline Voice Mode**: Live **Aero-Prism Voice Orb** pairing Android's on-device `SpeechRecognizer` with sentence-buffered streaming `TextToSpeech`, personality pitch/rate profiles, tap-to-interrupt barge-in, and hands-free loop mode.
- **Multi-Chat & Custom Personalities**: Create and switch local SQLite chat threads, pick from 6 built-in unrestricted personas (`Luai Core`, `Prism Companion`, `Muse Unbound`, `Aero Engineer`, `Optic Lens`, `Voice Brief`), or author custom personalities with custom system prompts, sampling parameters, and voice settings.
- **Frutiger Aero × Pride × Editorial Aesthetics**: 7 luminous glassmorphism & editorial themes (`Frutiger Aero × Pride`, `Pride Glass`, `Trans Aurora`, `Bi Twilight`, `Enby Prism`, `Warm Parchment`, `Clean Obsidian`).

## Architecture

- `app/src/main/cpp/`: JNI bridge (`luai_jni.cpp`) over `llama.cpp` `v1.1.0` (`llama`, `llama-common`, `mtmd`, `ggml` with `GGML_CPU_KLEIDIAI=ON` and `GGML_CPU_ALL_VARIANTS=ON`).
- `app/src/main/java/com/luai/localai/`:
  - `engine/`: `LlamaNative`, `LocalAiEngine`, `ThinkingParser` (`<think>` block parsing & TTS sanitization).
  - `data/`: `LuaiDatabase` (`SQLiteOpenHelper`), `PreferencesStore` (`DataStore`), `ModelDownloader` (resumable HTTP `Range` downloader + SAF GGUF importer), `ModelDownloadService` (`dataSync` foreground service).
  - `voice/`: `VoiceController` (on-device STT + streaming sentence TTS).
  - `util/`: `ImagePreprocessor` (EXIF-correct RGB scaling).
  - `ui/`: Jetpack Compose Material 3 UI, `AeroBackground`, `VoiceModeOverlay`, `MarkdownText`, `ModelsSheet`, `PersonalitiesSheet`, `SettingsSheet`, and `ChatScreen`.

## Building

Triggered automatically in GitHub Actions (`.github/workflows/build-apk.yml`) on every push, producing a directly installable `arm64-v8a` APK (`Luai-v1.0.0-arm64.apk`) via both GitHub Actions artifacts and GitHub Releases.
