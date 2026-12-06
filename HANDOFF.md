# Handoff

## Source and baseline

The user identified the correct existing source as `arena/4f0d226b-luai` at commit `9fa9d2d71746a71341711d6885f134681a433415`. Its tree was imported into the current Arena branch without switching branches. The earlier empty-repository scaffold was removed. Desktop and Android source, native code, the sandbox and bridge are present. The imported Windows and Android workflows still build on Arena branches, but their automatic prerelease steps were restricted to `main` to avoid publishing unintended separate releases from work in progress. Do not assume these builds are green until their runs are checked.

## Verified locally

`npm ci` and `npm run build` succeeded in `desktop/`; npm reported no dependency vulnerabilities at that time. This does not test the Tauri backend, Android, model inference, devices, voice, or a live Arena tab. Local Rust, JDK, Gradle and Android SDK are unavailable. No UI screenshots or accessibility audit have been run.

Source inspection found Tauri workspace canonical-path and symlink/junction containment checks, and extension code for Agent Mode and the feedback Yes action. These are code observations, not proof of runtime behavior. The existing workflows build Windows and Android separately; they also create separate prereleases on main. The desktop manifest references 16, 32, 48 and 128 pixel icon files that exist in the source.

## Remaining work

All six requested milestones remain incomplete. Milestone 1 now has a transitional desktop light/dark/system palette, locally bundled desktop fonts, theme-aware header logo, Windows/extension icons, Android adaptive icon, and legacy desktop theme mapping. Android now also has a preliminary light/dark/system palette, bundled fonts and flat background; legacy theme IDs are mapped without deleting preferences. Android CI has not yet verified that theme change. The desktop frontend builds locally, but these changes have not been validated visually. The old desktop components still contain legacy styles and require a full redesign. Continue milestone 1: audit desktop and Android screens and document the ordered unslop passes; replace the legacy theme while retaining existing features; bundle the fonts; implement exact logo and adaptive assets; rename packages, identifiers, artifacts and UI; carefully design and test a non-destructive migration of Android and desktop data and settings. Changing Android application ID prevents a new app from directly reading the old app's private storage: investigate an explicit export/import or another feasible migration path and document user steps rather than claiming an automatic copy works. JNI symbol names, native build targets and paths need coordinated changes. Check desktop storage paths and model directory settings before migration. Run the required name search after completing the migration.

Then implement the requested provider abstraction and OS-secure key storage, command protocol and sandbox protections, away mode and snapshots, companion app and authenticated encrypted pairing/relay, bridge update, and unified build/release. Official API documentation is at https://platform.arena.ai/docs/api; it describes the OpenAI-compatible base `https://api.arena.ai/v1`, bearer authentication, `GET /v1/models`, and `POST /v1/chat/completions`. Verify image input and streaming details against current official docs before implementation.

No Parley release artifacts, companion app, relay deployment, signing configuration, or hardware verification exist yet. Do not claim these work or provide invented download links. Keep working on the current Arena branch and do not push to or modify main. Review CI logs, fix failures and push after each completed milestone.
