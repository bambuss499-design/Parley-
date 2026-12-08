# Parley

Parley is a work-in-progress chat app for Windows and Android. This branch builds on the existing local-model app; it is **not a finished release**. Windows includes Arena API key storage, model discovery and a separate API chat. Android now has an optional Arena API chat with encrypted key storage; both are implemented in source but have not been verified against a live Arena account in CI. See [website/README.md](website/README.md) for the static site and its manual Pages step. Desktop text commands are experimental and opt-in. ParleyCalls phone pairing is experimental and LAN-only unless you operate your own relay; away mode is not implemented. See [HANDOFF.md](HANDOFF.md) for the detailed status and [DESIGN.md](DESIGN.md) for the design audit.

## Windows

The desktop app uses Tauri, Rust and React with a bundled `llama-server` built for Vulkan. It supports local GGUF models, optional vision projectors, a model-folder picker, chat history, personalities, offline Windows speech, Markdown export, image attachments, optional web tools and access to one user-selected folder. Folder access has read-only and full-access modes. The hardware profile is designed for low-VRAM hybrid GPU and system-memory use; actual performance depends on the model and machine.

### Look and Statistics

The app ships with **Studio**: ink, paper and graphite, one signal colour, flat
surfaces and hairlines. **Daylight** is the same drawing on white paper, and
**Classic** keeps the previous blue palette for anyone who prefers it. Theme is
in Settings, and settings migrated from older builds land on the nearest match
rather than an unstyled screen.

**Statistics** reads your local message history and nothing else: daily activity
bars, assistant replies and tokens, time spent generating, spend estimated from
list prices, and a streak strip. Models that run on this machine are reported as
"not priced" instead of being given a guess, and the numbers come from one query
set so the totals cannot disagree with the charts.

### Experimental text commands

Text commands are off by default. In Settings, enable **Text commands** and choose a workspace folder to let local or Arena API chats request file actions in that folder. Read-only mode blocks changes; full access can modify files. Arena API requests can send selected file contents to Arena. The app records an activity entry and sends a bounded result back to the model privately. It saves pre-change snapshots in app data, but an undo interface is not yet available. This feature has not yet been verified with a live model and should not be used with valuable data without a separate backup. Path checks are not hardened against concurrent filesystem changes by other processes. Overwrite and edit preflight rejects files with multiple hard links, but the Windows check has not been verified and a link can still be changed after checking. Avoid workspaces containing hard-linked files. Commands are conservatively blocked after reading untrusted file or web data. Chats containing images or recognizable fenced, quoted, or tool-transcript documents in prior history cannot authorize them; start a separate text-only chat to confirm file actions.

The text-command switch does not disable the existing local model's native tool calls. Configure workspace permissions separately. Native file changes and web actions are conservatively blocked after successful file or web results, or when a chat contains images, recognizable quoted documents in its history or untrusted mentions of `parley_` commands; this can prevent normal multi-step workflows. These checks do not prove the origin of model instructions.

Workspace browsing and search are bounded and may omit results. The manual editor accepts UTF-8 files up to 2 MiB, checks for changes before saving, and stores a pre-save snapshot, but it has no undo interface. Use **Open snapshots** in the workspace to inspect saved manifests and original file copies; some snapshots may correspond to unsuccessful operations, so compare them and back up current files before manual recovery. Snapshots are not encrypted, can contain sensitive file contents, and are retained in application data without automatic expiry; review and manage that folder yourself. New snapshots are refused once the approximate 2 GiB or 1,000-entry limit is reached, rather than deleting existing backups. Saving replaces the file and may not preserve all filesystem metadata. Keep an independent backup and avoid simultaneous external edits. Manual file creation and deletion also require preflight snapshots; manual folder changes do not. Local native workspace mutations now require snapshot preflight as well, but remain a separate tool path with different provenance safeguards. Directory moves and deletes through AI tools are blocked until recursive recovery is available. At most one successful AI file mutation and forty attempted actions are allowed per response across the native and text-command paths; provider follow-ups are also capped. Actions are blocked unless the provider confirms a complete response with a recognized finish reason; truncated or filtered rounds do not execute.

### Experimental browser bridge

Parley Bridge uses your signed-in Arena tab in Agent Mode. It types prompts into that tab and streams the response into Parley. The bridge is experimental and requires an open, signed-in tab; it is not an API connection. Export the extension from the Experimental screen, enable developer mode in your browser's extensions page, choose **Load unpacked**, and select the extracted folder. The Manifest V3 extension targets Chrome-compatible browsers including Edge, Brave and Opera. Keep the tab in Agent Mode. The desktop bridge listens on `127.0.0.1:47821`.

### Build the desktop app

Node.js 22, a Rust toolchain and the Tauri v2 Windows prerequisites are required. Install frontend dependencies and check the frontend with:

```sh
cd desktop
npm ci
npm run check:extension
npm run build
```

The Windows workflow downloads the llama.cpp Vulkan engine and builds an NSIS installer and portable ZIP. See `.github/workflows/build-windows.yml` for the exact build steps. Do not rely on local development builds to contain the engine unless it has been placed in the resources folder.

## Android

The Android app uses Kotlin, Compose and llama.cpp through JNI. It includes local GGUF and vision models, chat history, personalities, camera and gallery attachments, and on-device speech recognition and text-to-speech where supported by the phone. The build targets Android 12 or later on arm64 devices. The Android workflow installs JDK 17, the Android SDK, NDK and CMake, then builds an APK; see `.github/workflows/build-apk.yml`.

The current workflow uses a debug signing key for its release build. That is not a stable release-signing scheme: independently generated debug keys cannot guarantee that updates install over each other. A stable signing configuration must be added before release. Never commit a signing key or password.

## Data migration and testing

The desktop copies the prior database into its new app-data directory on first launch using a SQLite snapshot. It leaves the old database and model files in place. The Android app copies the previous database and settings files within the same app sandbox, and keeps the original files. Android still uses its original application ID because a different app ID cannot directly read the old app's private data; a separately tested export/import path is needed before changing it. Signing must also match for an in-place update. Back up data before testing either migration.

The migrations, local model, voice, vision and browser bridge have not been verified on real devices in this session. Android migration instrumentation tests are provided but have not been run on an emulator or phone. Do not interpret a successful build as a hardware test.
