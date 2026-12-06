# Handoff

## Source and baseline

The user identified the correct existing source as `arena/4f0d226b-luai` at commit `9fa9d2d71746a71341711d6885f134681a433415`. Its tree was imported into the current Arena branch without switching branches. The earlier empty-repository scaffold was removed. Desktop and Android source, native code, the sandbox and bridge are present. The imported Windows and Android workflows still build on Arena branches, but their automatic prerelease steps were restricted to `main` to avoid publishing unintended separate releases from work in progress. Do not assume these builds are green until their runs are checked.

## Verified locally

`npm ci` and `npm run build` succeeded in `desktop/`; npm reported no dependency vulnerabilities at that time. This does not test the Tauri backend, Android, model inference, devices, voice, or a live Arena tab. Local Rust, JDK, Gradle and Android SDK are unavailable. No UI screenshots or accessibility audit have been run.

Source inspection found Tauri workspace canonical-path and symlink/junction containment checks, and extension code for Agent Mode and the feedback Yes action. These are code observations, not proof of runtime behavior. The existing workflows build Windows and Android separately; they also create separate prereleases on main. The desktop manifest references 16, 32, 48 and 128 pixel icon files that exist in the source.

## Remaining work

All six requested milestones remain incomplete. Milestone 1 now has a transitional desktop light/dark/system palette, locally bundled desktop fonts, theme-aware header logo, Windows/extension icons, Android adaptive icon, and legacy desktop theme mapping. Android now also has a preliminary light/dark/system palette, bundled fonts and flat background; legacy theme IDs are mapped without deleting preferences. Android CI has not yet verified that theme change. The desktop frontend builds locally, but these changes have not been validated visually. The desktop message and composer have a first pass and Android voice uses a flat audio-reactive orb, but old components still contain legacy styles and require a full redesign. The bridge display name and icons were updated without changing the existing protocol or Gecko ID; live bridge behavior has not been tested. A desktop database migration is implemented: it uses SQLite online backup (including WAL) from the old app-local directory, checks integrity, and installs the copy without replacing an existing new database. Desktop identifiers, package names and Windows artifact names were changed. The migration has unit tests but Rust/Windows CI has not yet validated them; test it with real installed and portable data before release. Continue milestone 1: audit desktop and Android screens and document the ordered unslop passes; replace the legacy theme while retaining existing features; bundle the fonts; implement exact logo and adaptive assets; rename packages, identifiers, artifacts and UI; carefully design and test a non-destructive migration of Android and desktop data and settings. Changing Android application ID prevents a new app from directly reading the old app's private storage: investigate an explicit export/import or another feasible migration path and document user steps rather than claiming an automatic copy works. JNI symbol names, native build targets and paths need coordinated changes. Check desktop storage paths and model directory settings before migration. Run the required name search after completing the migration.

Then implement the requested provider abstraction and OS-secure key storage, command protocol and sandbox protections, away mode and snapshots, companion app and authenticated encrypted pairing/relay, bridge update, and unified build/release. Official API documentation is at https://platform.arena.ai/docs/api; it describes the OpenAI-compatible base `https://api.arena.ai/v1`, bearer authentication, `GET /v1/models`, and `POST /v1/chat/completions`. Verify image input and streaming details against current official docs before implementation.

No Parley release artifacts, companion app, relay deployment, signing configuration, or hardware verification exist yet. Do not claim these work or provide invented download links. Keep working on the current Arena branch and do not push to or modify main. Review CI logs, fix failures and push after each completed milestone.

## CI status at latest update

Baseline Windows and Android builds at commit `4ed6503` passed. The Android build at `9ef41da` failed its old theme test; commit `596c3e7` updated that test to check the new palette and its subsequent CI result must be checked. Newer Windows builds are in progress; check their logs and the database migration tests before shipping. No release was published for this branch.

## CI update

The Windows workflow at commit `1c1a0de` passed, including the Rust tests, Tauri installer build and packaging: https://github.com/bambuss499-design/Parley-/actions/runs/47701836024. This verifies the automated build and unit tests, not actual migration or UI on Windows. The Android workflow at `596c3e7` passed the JVM test step including the corrected theme test, and its APK build was still running when last checked: https://github.com/bambuss499-design/Parley-/actions/runs/47701702810. The newer Android build at `1c1a0de` was still running: https://github.com/bambuss499-design/Parley-/actions/runs/47701836053. Check all latest results before making a release.

## Latest partial design work

Android message rows now display names and times without message bubbles, the streaming reasoning disclosure is user-controlled, and the bundled mono font is used in code. Desktop sidebar and chat title have received an initial spacing and keyboard pass. These changes are not visually audited. `npm run build` and `npm run check:extension` pass locally. The Android changes after `1c1a0de` require a new successful CI build. Android app ID and internal package names have intentionally not been changed without a safe migration path.

## Current continuation status

Desktop now has a collapsible panel showing the existing recorded tool activity for a selected answer, not the new command protocol or full citation system. The latest frontend build and extension manifest check passed locally. Android JVM tests passed at `96550e4` after the chat-layout changes; its APK build was still running at last check: https://github.com/bambuss499-design/Parley-/actions/runs/47702523455. The final Android, Windows and visual/device checks remain outstanding. Milestone 1 is still incomplete; do not start the release or claim feature parity from these partial changes.

The Android app now includes a same-application-ID data-file migration to the new database and preference filenames. It snapshots the SQLite database with `VACUUM INTO`, checks integrity, installs copies without overwriting existing data, and retains the source files. This does not migrate between different Android application IDs: the app ID remains unchanged to avoid stranding private data. The migration must be tested on a real upgrade, including WAL, preferences, model paths and images, before changing the ID or shipping.

Android Kotlin namespace and JNI names have been changed to `app.parley.mobile` and the native library to `parley_jni`. The Android **application ID remains the old ID** deliberately so existing private data can remain accessible; namespace and application ID are distinct. The new namespace/native linkage must be verified by CI and on hardware, and this is not completion of the requested application-ID migration.

Android migration instrumentation tests are in `app/src/androidTest/java/app/parley/mobile/data/LegacyDataMigrationTest.kt`; the workflow compiles them, but no emulator or physical device has run them. Run them on an API 31+ emulator with `./gradlew connectedDebugAndroidTest` and on an upgrade device before release; account for signing and the application-ID restriction.
