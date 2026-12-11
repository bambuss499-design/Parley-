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

At commit `58498cc`, Android JVM tests passed after the namespace and native-symbol rename, but the APK job was still building when checked: https://github.com/bambuss499-design/Parley-/actions/runs/47705973506. The later instrumentation test compilation and final Android/Windows jobs must also be checked. Desktop builds and manifest checks passed locally after `aeb7100`; this is not a device or accessibility test. A local Linux SQLite experiment verified the snapshot algorithm with a committed WAL and no-overwrite link; it does not replace the Android instrumentation test.

## Continuation at `ce534a2`

The Android and Windows workflows at `f53b617` both passed: https://github.com/bambuss499-design/Parley-/actions/runs/47706432547 and https://github.com/bambuss499-design/Parley-/actions/runs/47706432761. The Android job at `60794c9` compiled the new corrupted-source migration instrumentation test; it has not been run on a device, and the APK build was still running at last check. Later runs, including the Rust streaming change at `ce534a2`, must be checked and failures fixed. No local Rust/Android toolchain is installed here.

The chat personality selectors now display names instead of emoji while retaining stored personality data. Desktop frontend build and extension manifest check passed locally at `beb922c`. The local engine SSE reader now buffers bytes through the end of each line to avoid corrupting UTF-8 split across network chunks and reports transport errors rather than silently succeeding; a Rust test covers all split positions. CI has not yet verified that change. This is not the Arena provider or the requested command watchdog.

Release remains blocked: design migration is incomplete and untested visually; Android app ID remains unchanged to preserve private data, stable APK signing and real migration verification are missing; no Arena API provider, secure key UI, command protocol, away/autopilot, ParleyCalls, encrypted relay or combined release exist. Continue in the user's requested milestone order, and do not publish incomplete artifacts. README now describes current functionality and signing limitations rather than presenting the old branding as a finished product.

Arena API work started: the Windows settings screen can save/remove a key in Credential Manager and query the official model-list endpoint without logging the key. API chat, provider selection, Android Keystore integration and streaming are not yet implemented. This change needs Windows CI and live-account verification; a successful frontend build alone cannot validate credential storage or network requests.

The official Arena API docs were rechecked: the OpenAI-compatible endpoint is `https://api.arena.ai/v1` and `GET /v1/models` uses Bearer authentication. Windows CI run https://github.com/bambuss499-design/Parley-/actions/runs/47707481020 was running at last check; inspect its Rust tests/build before extending the provider. The API key and account were not tested live. No release was published.

Arena API backend streaming is being implemented: `send_arena_api_stream` uses the official fixed endpoint and existing cancellation/events, Credential Manager key, bounded SSE line buffer, sanitized HTTP errors and optional image data URLs. This backend is not yet connected to the UI or tested with a live Arena key. No command watchdog is wired to this stream.

Desktop Arena API streaming is now connected as a separate conversation type with a model ID setting and a clear notice that messages and attachments leave the device. It reuses the existing stream cancellation and message persistence. The first frontend build failed on an unused prop; `85ee93d` fixed it and the subsequent desktop frontend build and extension check passed. Windows backend CI and live Arena chat/image/account tests are still required. Android provider support remains unimplemented.

A standalone incremental command syntax recognizer was added with tests for chunk splits, Markdown fences, quoted/indented lines, multiline termination and bounds. It is deliberately not connected to execution: unquoted model echoes, hidden prompt/provenance, user/tool/web/file content boundaries, exactly-once command IDs, sandbox dispatch, undo and UI activity must be addressed before enabling actions. The syntax currently supports whitespace-delimited key=value arguments, not quoted values. Rust tests are pending CI.

Corrected the command parser iterator before CI: a multiline marker must be the final argument. This parser remains disabled and must not be connected to file execution until provenance and safety checks are complete.

Desktop chat now removes the temporary empty assistant row if a stream cannot start (for example when the Arena key is missing), so the error does not leave a blank reply. Rust CI and live account verification are still pending.

The workspace resolver now rejects absolute paths even when they point inside the selected root, requiring relative paths as requested. This is a deliberate compatibility tightening; callers must use relative paths. The existing canonical/symlink checks and read-only enforcement remain. A Rust test was added; Windows CI must verify it. The Android app ID remains unchanged because replacing it without an export/import path would strand existing app-private data.

The command parser now accepts JSON-quoted argument values (including spaces and escaped characters) and rejects malformed quotes; it remains disabled until provenance and execution safety are addressed. CI must run the new parser tests.

The command recognizer now has a typed translation for the requested workspace operations. Translation has no side effects and is not wired to the engine; it validates arguments and maps into the existing workspace tools. It does not yet implement snapshots, exactly-once dispatch, hidden result rounds or safe provenance, so no command execution is enabled. CI must verify the Rust mapping tests.

Added an isolated workspace integration test for translated file commands: read-only blocks writes, full access allows an in-sandbox write, and traversal is rejected. It does not enable command execution in the app and has not yet run in CI.

The mapped `parley_file_create` now uses an atomic create-new workspace operation instead of overwriting an existing file. A test checks duplicate creation fails without changing contents. Commands remain unwired pending safety and snapshot work; CI is pending.

## Command watchdog continuation

The desktop local engine and Arena API stream now feed assistant content through the incremental watchdog, translate recognized file commands into the workspace tool layer, and return capped results in a private follow-up. The implementation limits command batches to ten, total commands to forty, and provider rounds to ten; it tracks duplicates, applies read-only mode, requires a snapshot for file mutations, and reports activity. It records observed command names from chat/tool input, ignores fenced code, several quotation/transcript forms and reasoning, and conservatively blocks further text commands after a successful file/web tool result until another user turn. This reduces prompt-injection exposure but **does not prove provenance**: a model can transform or paraphrase malicious instructions. The old native tool-call fallback is separate and still needs security review. Snapshot files are recorded outside the workspace but there is no undo UI, and directory deletion/moves are restricted. Command text itself is still visible in chat; only the result follow-up is hidden. The extension provider is not wired to the watchdog.

Rust tests were added for split chunks, fences, quotes, limits, command permissions and snapshots; the local sandbox has no Rust toolchain. Latest command changes have not been verified in CI or with a live model; multiple workflow runs were queued at the last CI check. Do not call the job complete or publish a release until CI and runtime tests pass and provenance/undo limitations are addressed. Next focus: verify and fix Rust CI, then exercise real streaming and implement safe source provenance and undo before extending to the next feature.

The text command protocol now has an explicit desktop Settings switch, defaulting off, and a reference sourced from the same prompt used by the providers. This switch does not disable the older local native tool-call mechanism. Text commands are more restrictive than the requested final behavior: after successful untrusted file/web results no more text commands execute in that response, image-bearing conversation history blocks them, and at most one mutation is allowed per response. These limits need a reviewed authorization design rather than silently relaxing them. Snapshot metadata is stored outside the workspace but cannot yet be restored in the UI. Frontend build and extension resource check passed locally; latest Rust code and end-to-end behavior still need CI and live-model testing. No extension-provider or Android command integration has been implemented.

Further command safety: before dispatch the app re-reads the saved enable switch and workspace grant, and treats unknown modes as read-only. Each response gets distinct activity IDs, text commands are opt-in, follow-up and total command counts are capped, and snapshots are required before a mutation. A response permits at most one mutation; after a successful file/web result it blocks further text commands until a new user turn. Image history also blocks file commands. These restrictions and replay filtering are conservative safeguards, not a proof that all model output has trustworthy provenance. Existing local native tools remain separate. New Rust tests cover grant revocation, snapshot-before-edit, overwrite prevention, split code fences and limits; they have not yet been run locally because Rust is absent. Latest native CI status must be checked. The requested job is not signed off until automated and live-model tests pass; undo UI and extension integration remain outstanding.

Command safety was tightened further: commands are blocked for conversation histories containing images or recognizable user-pasted fenced/quoted passages, after untrusted file/web results, or if the user revokes the switch or changes workspace during streaming. This intentionally prevents some legitimate multi-step work and does not establish perfect semantic provenance. `parley_file_create` now writes a same-directory temporary file and installs it with a non-replacing hard link; filesystems that do not support hard links will reject creation rather than overwrite. The desktop settings reference is generated from the model prompt. Frontend build passed; native CI and live-model testing remain necessary, and the original native tool-call fallback and undo UI are still outstanding.

All desktop Rust source files parsed without syntax errors using `web-tree-sitter` and the Rust grammar in the sandbox. This is syntax-only validation, not Rust compilation or test execution. Native Windows CI and live-model streaming tests remain required.

The current command branch has additional tests for user-paste and image guards, quoted text, symlink/path containment, read-only move/delete and edit snapshots. Pre-change snapshot files and metadata are now flushed before mutations. Rust syntax parsing and desktop frontend build pass locally; these do not replace the pending Windows Rust tests, nor a real streaming/permission-revocation test. The command job is still not fully verified, and undo and extension integration remain incomplete.

Both native workflows now use branch-scoped concurrency so a newer Arena-branch push cancels superseded builds in the same workflow; main is not configured to cancel in-progress builds. Four known queued superseded runs were cancelled to reduce runner congestion. Builds launched before concurrency was added may still occupy runners and need cleanup; the newest Windows/Android builds still must complete before the command work can be verified. Rust grammar parsing was rerun successfully, but remains syntax-only.

Command parsing now treats tool transcript and HTML blockquote tags case-insensitively. Snapshotting rejects implicit parent creation, flushes backup files before a mutation, and is still not an undo feature. Tests were added but require Rust CI; local tree-sitter parsing checks syntax only. Only branch-local commits were pushed.

Reasoning delimiters are also treated case-insensitively. An unverified nightly compiler from a third-party npm package was examined only inside a network-isolated chroot; this is not a trusted or representative production toolchain and is not a substitute for Windows CI.
Tool transcript tags with attributes are now excluded as well; provenance checks remain heuristic and text-command mode stays opt-in.
README now distinguishes the experimental desktop text-command layer from the unimplemented away/Calls work and warns about concurrent filesystem changes. Path canonicalization alone does not prevent races from another local process.
Reasoning tags with attributes are ignored too. An isolated experimental local compiler attempt could not run Cargo's rustc subprocess (OS error 2) after two attempts; it was abandoned. Native CI remains necessary.
Snapshot copying now bounds bytes actually read as well as the initial metadata size, and creates a writable backup independently of the source's read-only attributes. Filesystem race concerns otherwise remain.
Added an oversized-file snapshot rejection test using a sparse test file; it still needs native CI execution.
Pasted tool transcript tags now make user input ineligible for text-command authorization even if the transcript does not literally contain a command name.
Corrected the transcript-tag iterator to pass a string slice to the Rust pattern API; grammar-only parsing cannot catch such type errors.
A split-at-every-boundary test now covers attributed tool and reasoning tags as well as earlier fenced-code cases; native tests are pending CI.
The attributed-tag matcher now explicitly uses a string slice for `match_indices`, avoiding ambiguous owned-string pattern coercion.
The non-replacing file creator no longer attempts to delete a temporary name if exclusive creation failed (for example on a collision).
The large-file test explicitly closes its file handle before cleanup, including on Windows; `set_len` may allocate space depending on filesystem.

Latest CI check (after ten further commits): Windows run for `341e68f` was in progress; `36e1367` Windows was pending and Android was queued. Subsequent pushes may cancel them under branch concurrency. No successful Windows build has yet confirmed the integrated watchdog. Older progress notes above describing commands as unwired are historical, not current status. Next job remains Windows CI/type-check and live streaming validation before safe undo or broader rollout.
Added a character-by-character stream test combining fenced code, UTF-8 text and a multiline command; it checks exactly-once emission without assuming chunk boundaries.
The untrusted-input replay guard now fails closed on abnormally long command names instead of retaining arbitrarily large names.
Oversized untrusted input lines also fail the replay guard closed rather than being parsed into large command headers; ordinary chat remains available.
Additional malformed-argument tests cover duplicate keys, missing values, invalid keys and malformed JSON-quoted values, followed by a valid command.
Local and Arena content streams now stop before buffering more than 16 MiB of response text (local also counts buffered reasoning); a size error occurs before text-command dispatch. Native tool-call arguments and Arena reasoning buffering need separate review.
Native local tool-call stream indices, IDs, names and argument buffers are now bounded as well, preventing unbounded allocation from a malformed stream. This does not otherwise change the native tool authorization path, which still needs security review.

Re-ran desktop TypeScript/Vite build and bundled extension validation successfully; Vite still reports a chunk-size warning. All 16 Rust files parsed with the grammar checker again, but no Rust compilation occurred. Windows and Android CI must complete on a current revision before any release.
Recognizable triple-quoted and typographic quoted user passages now also block text-command authorization, consistent with the existing quoted-document safeguard.
Correction: the preceding documentation commit was made after an editing script failed; this commit actually applies the quoted-passage safeguard and tests.
The shared protocol reference and README now describe the expanded pasted-document restrictions accurately; these checks remain heuristic.
Added mapping tests for missing fields, missing/unexpected bodies, invalid booleans and negative limits; native Rust CI is still required.
Added a CRLF split-boundary test covering fenced text and multiline commands; body newlines are normalized to LF by the parser.
Move snapshot preflight now treats destination inspection errors other than not-found as failures instead of assuming the destination is absent. This is not a replacement for race-free filesystem operations.
Added a snapshot test for an absent create target, checking manifest state without modifying the target. Snapshot manifests still do not capture a verified post-state, so cannot yet support safe conflict-aware undo.
User input beginning with an ASCII double quote is now treated as a recognizable quotation too; this intentionally may require a separate text-only confirmation for benign messages.
Correction: the preceding note was committed after the edit script failed; this commit applies the ASCII quotation guard.
The quotation guard test now includes an ASCII double-quoted user passage.
Workspace grant handling now treats any mode other than explicit `full` as read-only, including native tools and manual workspace actions. This is independent of the text-command switch and avoids accidental writes for malformed persisted modes.
Started the next workspace-safety job: added complete, bounded UTF-8 editor reads and compare-before-save helpers. They are not wired to the UI yet. This comparison is not an atomic transaction against other processes and the existing editor still needs its corrupting line-numbered preview save replaced before use.
The workspace editor now loads the whole UTF-8 file instead of writing a 350-line, line-numbered preview back to disk. Saves compare against the original and reject changes detected since loading; a simultaneous external write can still race the comparison. This addresses a preexisting data-loss issue but awaits native CI.
Editor load/save UI responses are discarded if the selected file or workspace changed while awaiting them. Filesystem races and switching a workspace during a backend operation are still not atomic.
Manual editor saves now also carry their original workspace grant and the backend rejects a different current workspace. As elsewhere, operating-system filesystem races remain outside these checks.
Added editor regression tests for files longer than the old preview, CRLF preservation, stale saves, binary data and invalid UTF-8; they require Windows Rust CI.
Manual workspace file creation now uses the existing non-replacing create operation rather than overwriting an existing file with an empty one. Hard-link filesystem support is required for this conservative operation.
Manual editor saves now require a pre-change snapshot in app data after checking the loaded contents, then check them again before writing. Backups are not yet accessible through an undo UI and concurrent external modifications remain a race.
Manual editor saves now prevent repeated clicks while in flight and distinguish a successful save from a subsequent preview-refresh failure.
The manual editor has an explicit cancel action with confirmation for unsaved changes. Other navigation paths still need a full unsaved-draft review.
The workspace panel now treats unknown workspace modes as read-only and asks before discarding a dirty editor draft when opening another entry, switching/revoking the workspace or deleting an entry. Other app navigation can still unmount the panel and needs review.
Completed SSE lines are now size-checked before parsing for both providers, and the local stream rejects invalid UTF-8 rather than accepting lossy replacement characters. The existing partial-line checks remain in place.
Manual editor saves prepare and flush a same-directory temporary file, preserve permissions and recheck the original before replacement, rather than truncating the original while writing. Platform-specific replacement behavior and concurrent external changes still require testing; snapshot-backed restoration is not yet exposed.
Workspace switching/revocation now resets the editor state and parent navigation checks for a dirty draft. Temporary-file replacement preserves Rust file permissions but does not promise preservation of all ACLs, alternate streams, hard links or other filesystem metadata; avoid using the editor on files where those are required until platform-specific handling is added.
Workspace preview/tool reads now enforce the 2 MiB limit while reading rather than after allocating the entire file; large files return an actionable error.
Closing the workspace drawer now also checks for unsaved editor changes. Switching other top-level views can still unmount the panel without that confirmation.
The editor now warns users that replacement may not preserve all filesystem metadata and recommends a separate backup. The textarea has an accessible label.
Added a regression test that both preview and editor reads reject files over 2 MiB without reading them in full; native execution remains pending.
The file preview ignores stale asynchronous open results after a later selection or workspace switch; this avoids showing an earlier file under a newer selection.

Latest local verification after the workspace editor changes: TypeScript/Vite build and extension validation pass (Vite retains the large-chunk warning). Rust source has only been grammar-parsed; native compilation, editor behavior on Windows, and full live streaming tests are still outstanding. Last CI check showed the newest visible Windows/Android jobs queued and older revisions canceled; no new success can be claimed. Next: allow a current build to finish, fix any native errors, test editor replacement and command streaming on Windows, and implement reviewed conflict-aware undo rather than restoring blindly.
The text editor now refuses NUL-containing save content as well as binary/NUL-containing inputs; a regression assertion verifies the original remains untouched.
Workspace search now bounds actual per-file reads even if a file grows after directory metadata was collected; files above 512 KiB are skipped as before.
Directory enumeration now considers at most 5,000 entries per directory before sorting and returning at most 500 total. Very large directories can therefore yield a partial listing; a paginated UI would be needed for complete browsing.
File-search and model-facing directory results now explicitly warn that bounded traversal can be incomplete, rather than implying no match proves absence. The workspace browser itself still needs visible pagination/limits.
Bounded-search and directory warnings are placed first so truncated private command results retain them; the wording no longer assumes a misleading exact depth count.
The workspace browser now warns that folder listings are bounded and may be incomplete. Pagination is still unimplemented.
Added a workspace-search test that checks both positive and no-match results disclose bounded traversal; it has not run on Rust CI yet.
README now explains bounded browsing/search, manual editor replacement and snapshot limitations, and the separate native-tool path. No claim of undo or complete metadata preservation is made.
Added a model-facing directory listing test to ensure the incomplete-listing notice appears before entries.

Most recent local checks after bounded browsing/search: frontend production build and extension check passed; Rust grammar parsing passed but did not compile or run Rust tests. Current CI remains unverified and recent rapid pushes cancel older branch jobs. Do not infer native success from local frontend checks. Next, let a current Windows/Android run finish, repair native failures, then test snapshot recovery and streaming on real Windows.
The top-level workspace panel now remains mounted while another view is active, preserving unsaved editor drafts across tab navigation rather than silently discarding them. App shutdown and externally changed grants still need explicit draft handling.
Editor drafts retain the workspace in which they were opened; a changed grant now blocks saving and tells the user to copy the draft before reopening, even when the new workspace contains an identically named file.
CI concurrency now leaves an in-progress build running and replaces only superseded pending builds. This allows a native result while work continues; the completed revision still must be compared with current HEAD.
Preview, editor and search reads now reject non-regular files before opening them, avoiding straightforward blocking on special files; concurrent replacement races remain possible.
Added a portable regression test that preview and editor reads reject directories. Platform-specific special-file and race testing remains outstanding.
Manual workspace deletion now asks for explicit confirmation and warns that directory deletion is recursive and cannot currently be undone in the UI. It does not yet snapshot manual deletes.
Local native workspace tools now revalidate the current folder grant and read-only status at dispatch rather than retaining a revoked or switched grant from stream start. This does not disable native tools, add snapshots to them, or prove trusted provenance.
Local native web tools now also check the current Internet Access setting at dispatch; if settings cannot be loaded, they fail closed. A request already in flight cannot be recalled.
The local model's raw XML-like tool-call fallback is conservatively skipped when the response contains recognizable fenced, quoted, blockquote or tool-result material. Structured native tool calls remain separate, and this heuristic is not a complete provenance guarantee. The first edit attempt failed because of script quoting; the simpler corrected edit succeeded.
Added a raw-fallback guard test covering fenced, quoted, blockquote and tool-result output; it remains pending native CI.
Raw native tool-call fallback now rejects more than 40 parsed calls or a tool-call payload above 1 MiB, consistent with the bounded structured-stream path. Native tool authorization remains separate from text commands.
Native tool outputs and errors are capped before UI activity and private follow-up, consistent with the existing bounded preview policy; truncated output is not a complete source.
Local completed-event UTF-8 and size checks now have an isolated regression test. The streaming transport and dispatch still need native and live integration testing.
Local and Arena completed SSE lines now use the same tested UTF-8/size predicate; provider-specific event parsing and live behavior still need CI and integration coverage.
Editor regression coverage now also checks that a successful replacement leaves no Parley temporary file behind.
Workspace UI no longer makes a blanket claim that the application has zero access to computer files when the workspace grant is absent; it describes the narrower file-tool grant and backup requirement.
Workspace grant copy now describes canonical path checks without promising absolute protection against concurrent filesystem changes.
The grant-validation test now covers the native workspace path independently of the text-command enable switch, including revocation, changed roots and unknown modes.
Added explicit mapping coverage for all eight requested file operations. Rust CI is still needed to execute it.

Latest local verification: desktop frontend production build and bridge-resource check pass; Rust grammar parsing passes but does not compile or run tests. Local native workspace and internet grants are rechecked before dispatch, raw fallback is guarded in recognizable quoted content, and full command mappings have tests. CI was last seen queued; no new Windows success, live model test, safe undo, Android command integration or release has been established. Next priority remains native CI and conflict-aware snapshot recovery.
Settings now describes the absent workspace grant without claiming all PC file access is impossible, and shows unrecognized access modes as read-only to match backend enforcement.
Added an IPC action to open the existing app-data snapshot folder without creating it if no snapshots exist. No restore logic is exposed yet; snapshots may represent failed or incomplete operations and cannot safely be applied automatically.
The workspace panel can now open the saved snapshot directory for manual inspection and warns that some snapshots may correspond to failed operations. This is not an undo feature; users must compare and back up current files before any manual recovery.
Snapshot inspection remains available even after a workspace grant is revoked; the button opens only an existing app-data folder and does not restore anything automatically.
README documents manual snapshot inspection and warns that snapshots do not by themselves prove a successful operation or safely restore a file.
Snapshot-inspection buttons share one error-handling path; manual recovery remains intentionally outside the app.
Snapshot inspection messaging now explicitly states that native tools and manual deletes are not covered, and that a snapshot does not prove an operation succeeded.
Manual file deletion now requires a pre-change snapshot; recursive folder deletion and native tools are still not snapshotted. The snapshot notice was updated. Undo UI is still absent, and concurrent filesystem changes can race checks.
Added a binary-file delete snapshot regression test to verify raw original bytes and operation metadata are retained before deletion.
Documentation now distinguishes manual file deletion (snapshotted) from recursive directory deletion and native tools (not snapshotted).
Local native workspace mutations now require the same pre-change snapshot preflight as text commands (native `write_file` uses the create/overwrite preflight). Directory delete/move and implicit parent creation are conservatively blocked for native AI actions until recursive recovery exists; read-only behavior remains enforced. Manual recursive folder deletion is still not snapshotted. Native CI and runtime verification remain outstanding.
The native snapshot guard also covers an explicitly named `create_file` call, even though it is not normally advertised in the native tool schema, and marks successful creations as workspace changes.
Snapshot coverage guidance now reflects native workspace preflight, while noting that native tool provenance remains separate and manual recursive folder deletion is not covered.
Added a native write test covering unavailable snapshots, read-only mode, and preservation of original bytes before overwrite. It is pending native CI.
Native overwrites now retain their actual `write_file` operation name in snapshot manifests rather than being mislabeled as creates; the native snapshot test checks the manifest.
Added a native-tool test that recursive directory deletion is blocked rather than performed without a recursive snapshot.
Native workspace mutations now also fail closed after successful file/web results or recognizable pasted/image-bearing conversation data. This intentionally prevents read-then-write in one response and requires a separate text-only confirmation; it is still heuristic, not complete provenance isolation.
Native web requests are also blocked after untrusted file/web/image/pasted content in the same response to reduce instruction-driven exfiltration; this prevents ordinary search-then-fetch chains until a separate confirmation. The guard is conservative and not a proof of provenance.
Added a shared-session test for tool-result, image and pasted-document untrusted flags used by native action guards; full cross-provider behavioral testing remains pending.
README now explains that native file modifications and web actions are conservatively blocked after untrusted data, including the impact on normal multi-step workflows and the limits of heuristic checks.
Snapshot preflight now rejects special files, dangling links and target metadata errors instead of treating them as absent; this reduces the risk of native writes to pipes or device-like paths. Filesystem races still require OS-level hardening.
Added a Unix-only regression test for dangling-link mutation rejection; Windows junction and reparse-point behavior still needs native testing.
Single-quoted user passages now receive the same conservative text-command and native-action restrictions as other recognizable quoted documents; a matching regression case was added.
Native side effects are also blocked when untrusted conversation content contains a `parley_` command name, reducing one cross-protocol replay path. This broad heuristic may reject benign discussions of the protocol and still cannot establish semantic provenance.
README includes the conservative native-action block for untrusted `parley_` mentions so users understand why some otherwise legitimate operations require a separate chat.
The one-successful-mutation-per-response limit now applies across native and text file commands, not just the text protocol. This is a conservative interim safeguard that restricts normal multi-file workflows pending a reviewed authorization/undo design.
Added a cross-protocol regression test ensuring a recorded native mutation blocks a later text-command mutation in the same response.
Native mutation bookkeeping now reuses the same classification as its untrusted-data and per-response checks, reducing the chance of mismatched action lists.
README now calls out the shared one-mutation-per-response cap for local native and text commands.

Current local verification: desktop frontend build and extension checks pass (Vite large-chunk warning); Rust grammar parses but no native compilation has run locally. Native mutations now require preflight snapshots and share the single-mutation limit with text commands, while recognized untrusted content blocks native side effects. These restrictions are intentionally conservative and still need Windows CI and real-model validation. Manual folder deletion remains unsnapshotted and undo is not implemented. Two older queued CI runs were canceled to clear the way for newer revisions; no current success has been confirmed.
Raw native tool fallback is now also disabled when textual reasoning tags are present, with an added regression case. Structured reasoning deltas were already kept separate from content parsing.
The watchdog now also ignores textual `analysis` and `reasoning` blocks, including attributed and case-insensitive opening tags, rather than only `think` blocks.
The native raw-tool fallback guard also rejects textual `reasoning` tags, matching the watchdog exclusion.
User-pasted reasoning/transcript tags now block command authorization just like other recognizable pasted documents, with a regression case.
New snapshot manifests include a version, creation timestamp and explicit `prepared` state. This state only indicates a preflight backup, not whether the operation later succeeded; old manifests remain readable as files for manual inspection.
The mounted workspace panel now requests confirmation before closing the window with a dirty editor draft and prevents close during a save. This relies on Tauri close events and must be tested on Windows; forced termination cannot be intercepted.
Window-close draft protection now explains when a save is still running and reports listener setup failures rather than silently assuming protection is active.
Added async cancellation checkpoints before text-command batches and between native tool actions. This does not interrupt an already-started synchronous filesystem operation; cancellation and permission revocation remain subject to timing and require runtime testing.
The exhaustive chunk-boundary transcript test also covers attributed `analysis` blocks, verifying they do not emit file commands.

Latest checks after snapshot inspection, close protection and native guard changes: desktop frontend build and extension check pass (Vite chunk warning); Rust grammar parsing passes but no native compilation/test execution has been performed locally. CI was still queued at the previous check; stale pre-concurrency runs were canceled. Latest functionality remains unverified on Windows, with live models, or on Android. Next: native CI fixes and Windows runtime testing, followed by conflict-aware undo and the remaining provider/companion work.
Manual editor saves now avoid replacing or snapshotting a file when its content is unchanged, after verifying the file still matches the loaded version.
The local native-tool system prompt now describes the actual one-mutation cap, blocked directory mutations and conservative untrusted-result restrictions, rather than promising unrestricted multi-step web/file access.
Native actions now share the text-command session's forty-action response budget, with a cross-protocol limit test. The ten-round provider cap still applies; native tool batches can contain up to forty parsed calls but calls beyond the shared budget are blocked.
Native tool calls on the final provider round are now blocked with an actionable limit error, matching the text protocol and avoiding unreported side effects without a follow-up.
Manual file creation now also records a preflight manifest outside the workspace; existing files remain protected by the non-replacing creator. Manual folder creation/deletion is not snapshotted, and these preflight records do not by themselves prove success.
Workspace messaging and README distinguish AI file changes from reads and document the manual-file snapshot coverage precisely.
Snapshot guidance now warns that backups may contain sensitive contents and have no automatic retention policy. No snapshots are deleted automatically.
Snapshot preflight now refuses new snapshots when storage exceeds 2 GiB of original-file backups or 1,000 existing entries, and never deletes old backups automatically. The check is not a cross-process reservation, so simultaneous operations can exceed it; metadata overhead is not included. Users must inspect/manage backups manually when full.
Corrected the snapshot entry-limit boundary so a 1,001st snapshot is not admitted when 1,000 entries already exist. Files growing during a copy can also exceed the estimate despite the per-file cap.
Added a snapshot-capacity test for the size boundary and unexpected storage entries. Windows CI remains required, and the cap is deliberately non-destructive.
The snapshot copy now also respects the remaining estimated storage budget if a source grows during copying; simultaneous processes can still race the capacity check.
Snapshot capacity tests now include existing saved bytes and verify that the returned remaining allowance accounts for them.
Added a snapshot entry-count boundary regression test using temporary empty directories; no user snapshots are removed by the application quota check.
README documents the non-destructive approximate snapshot quota and manual cleanup requirement. Concurrent snapshot operations can still race the capacity check.
Legacy workspace write, edit and move IPC actions now also require snapshot preflight; moving directories or replacing an existing destination through these actions is blocked until safe recursive recovery exists. These APIs are not currently used by the workspace panel, and require native CI/runtime verification.
Manual workspace IPC actions now share one snapshot-storage path resolver, including the manual inspection action.
Added a snapshot test for move destination metadata and original-file preservation without performing a move. The manifest is preflight-only and cannot establish the later post-state.
README now documents the shared forty-action response budget as well as the one-successful-mutation limit and capped follow-up rounds.
Added direct preflight coverage for refusing an existing move destination while leaving both files unchanged.

Latest local checks: frontend production build and extension validation pass, with the existing Vite chunk warning. All Rust source parses with the grammar checker, but is not type-checked or test-executed locally. Approximate snapshot quota is 2 GiB/1,000 entries and never deletes old snapshots; concurrent quota races are still possible. Current Windows/Android CI was pending at the last check. Next jobs: obtain native CI results, test snapshot/editor behavior on Windows, and implement safe post-state-aware undo; no release is ready.
Snapshot-backed mutations now reject recognizable symbolic-link components, including links that point back inside the workspace, to avoid changing a link target when the apparent path names the link. Windows reparse-point coverage and concurrent replacement races still need native testing; manual recursive folder deletion remains outside snapshot preflight.
Manual deletion now applies the same recognizable symbolic-link path rejection, including for directories, before deleting. This remains a preflight check rather than a race-free OS sandbox.
Added Unix regression coverage for both file and directory links pointing within the selected workspace; neither may be used by snapshot-backed deletion.
Manual directory creation also rejects recognizable symbolic-link components. It is not yet snapshotted and may still create missing parent directories.
On Unix, snapshot storage and each snapshot directory are now restricted to owner access (0700) before saving contents. Windows relies on the app-data directory ACL; its permissions need Windows verification and snapshots are not encrypted.
Snapshot preflight rejects a symbolic-link storage directory itself before changing directory permissions or creating backup entries. Parent-path and concurrent replacement races are not fully eliminated.
Added Unix-only tests for private snapshot directory modes and refusal of a symlinked snapshot root. Windows ACL behavior still requires a real Windows environment.
Snapshot inspection UI and README explicitly state that backups are not encrypted; they can contain sensitive file contents and have no automatic expiry.
Manual editor content is now validated before creating a snapshot, so invalid binary or oversized edits do not consume backup quota.
Added boundary coverage for editor content validation at 2 MiB and rejection of NUL-containing content.
Recognizable XML-like `quote`/`quoted` blocks are now treated as untrusted data by the watchdog, user-paste guard and native raw fallback. Other quotation formats and transformed instructions remain a provenance limitation.
Recognizable fenced/quoted/transcript material in prior assistant history now blocks subsequent file actions too, rather than only scanning it for literal command names. This may require starting a clean text-only chat after ordinary code examples and remains a heuristic safeguard.
Renamed the shared chat-content observation method to reflect its use for both user and assistant history; behavior is unchanged.
The shared protocol prompt and README now reflect that recognizable quoted documents anywhere in prior conversation history can block side effects, not only user-pasted documents.
Added a session test for fenced material in prior chat history, which is conservatively treated as untrusted regardless of whether it contains a literal command.
Opening snapshots for manual inspection now also rejects a symbolic-link storage root instead of following it. This is still a preflight check and is not race-free.
On Unix, snapshot-backed overwrite/edit preflight now rejects files with multiple hard links, avoiding straightforward writes through an in-workspace link to an outside inode. Windows hard-link detection is not yet implemented; canonical paths alone do not protect against that case, and filesystem races remain.
README explicitly warns that Windows hard links can bypass the intended one-folder mutation boundary until native hard-link detection or replacement-based writes are implemented.
Windows snapshot-backed overwrite/edit preflight now queries `GetFileInformationByHandle` and fails closed unless the file has exactly one hard link; Unix uses metadata link count. This is an uncompiled, untested Windows FFI change and does not prevent a hard link or path from being swapped after the check. Windows CI and real filesystem tests are mandatory.
Added a cross-platform hard-link regression test for snapshot-backed writes/edits, including an outside file linked into the workspace. The Windows FFI path remains unverified until native CI and runtime tests run.
README now reflects the newly added but unverified Windows link-count check and continues to warn about hard links and concurrent filesystem races.
Internal-link regression coverage now also verifies that a file move cannot target a linked directory in snapshot preflight.
Windows snapshot and mutation preflight now also rejects metadata carrying `FILE_ATTRIBUTE_REPARSE_POINT` (including junctions), not only Rust's symbolic-link flag. This remains uncompiled/unverified in Windows CI and is subject to races between checks and operations.
The local native stream now stops with an actionable error as soon as the shared action budget is exhausted instead of producing repeated blocked results and further follow-up rounds.
Both text-command providers now terminate with an actionable error if another batch is requested after the shared forty-action budget is exhausted, preventing redundant follow-up loops.
Both workspace drawer close buttons now have accessible names; interactive draft-close behavior still needs runtime verification.

The last limited CI status query returned no in-progress or failed runs among its newest results; it did not establish any successful native build for these revisions. The latest Windows hard-link/reparse checks are uncompiled and must be verified by CI plus Windows filesystem tests. Frontend production build and extension checks still pass; no release has been published. Next: get a current native CI result and fix it before attempting conflict-aware undo or release assembly.
Create-file snapshot preflight now rejects an existing destination before saving a redundant backup; actual creation remains non-replacing. A regression test verifies the original remains unchanged and no snapshot record is created.
Workspace tool previews now detect truncation by character count rather than UTF-8 byte count, avoiding a false ellipsis for short non-ASCII output.
Added a Unicode preview regression test covering non-ASCII output below and above the 600-character cutoff.
Local and Arena streams now reject `length` and `content_filter` finish reasons before executing any actions from that round, even if the stream subsequently ends normally. Added predicate tests; live-provider behavior and other finish-reason conventions remain unverified.
Actions now require a recognized OpenAI-compatible completion reason (`stop`, `tool_calls` or `function_call`) as well as stream completion. Unknown or missing reasons fail closed when actions are present; plain replies are unaffected. This is intentionally conservative and may reject provider-specific conventions until live compatibility is verified.
README documents that actions require a recognized complete provider round and that truncated/filtered rounds do not execute.
Both streams now fail closed if they receive another nonempty delta after a recognized completion reason, preventing a later chunk from acquiring action authority after a premature finish marker. Provider compatibility remains unverified.
The post-completion-delta guard is shared by both providers and has predicate coverage for pre-finish, empty and nonempty post-finish deltas.
The streaming test module explicitly imports the JSON macro used by the new guard assertions. Rust type-checking and test execution still depend on native CI.
The action-completion predicate test now explicitly covers unknown provider finish reasons, which fail closed for actions until verified.
Snapshot-inspection messaging now also reminds users that preflight backups may correspond to failed operations; no automatic restore is offered.
Both providers now reject non-object, non-null stream deltas before dispatching actions; shared predicate tests cover valid empty and invalid scalar deltas. Malformed-event handling still needs provider integration testing.
Moved the stream-line helper comment back to the helper after adding shared completion predicates; no behavior changed.
Stream delta validation now rejects invalid content/reasoning/role types and non-array tool-call payloads instead of silently dropping them; shared predicate tests were extended.
Native streamed tool-call fragments now reject malformed indices, identifiers and function argument/name types rather than silently converting them into partial calls; tests cover representative malformed fragments.
Snapshot metadata regression coverage now checks that the preflight manifest records a numeric creation timestamp.
The workspace integration test now uses a unique temporary directory rather than deleting a fixed-name path at startup, reducing the risk of clobbering unrelated local data during testing.
Native tool batches now require valid JSON-object arguments for every call before executing any of that round's actions. Malformed arguments no longer silently default to an empty object; provider compatibility and native tests remain unverified.
The multiline command opener now tolerates trailing spaces while still requiring `<<<` as the final token; a parser test covers it.
Text-command settings now explicitly warn that the switch does not disable native tools, undo is unavailable, and filesystem checks can race other processes; users are advised to keep an independent backup.
The watchdog now treats unprefixed Markdown blockquote continuations as quoted until a blank line, with exhaustive split-boundary coverage. This intentionally blocks commands immediately following a quote without a separating blank line.
Latest local check after the Markdown quote and safety-copy changes: `npm run build` and `npm run check:extension` both passed; Vite reports a large-chunk warning. Native code and device behavior are still unverified. Next: get a completed Windows native build/test, then address conflict-aware undo and companion work rather than treating prepared snapshots as undo.
Added a focused regression test for the blank-line boundary that ends a lazy Markdown quote; execution remains blocked through its continuation.
Added Unix regression coverage that snapshot quota inspection rejects a symlinked backup instead of traversing it. CI query after `b9ca68d` showed Windows `14a2701` in progress and newer builds pending; this is not native verification.
Added a separate Unix regression for symlinked snapshot record directories. Rust grammar parsing still passes, but does not establish native compilation.
Workspace mutation dispatch now requires all required string arguments rather than silently substituting empty strings; this prevents a malformed native write from erasing a file. Regression coverage checks missing, null and numeric content. Preflight may still leave a prepared snapshot for rejected arguments.
Added a regression for missing `new_text`: an invalid edit must not silently delete the matched text. Native execution of tests is still pending.
Added coverage distinguishing intentionally empty file content from omitted mutation fields; explicitly empty strings remain supported.

## Priority 1 continuation (2026-12-06)

- Pushed `f4e312a` through `ba4faac` on `arena/c3e4f6b3-parley`: renamed the bridge's internal messages and request header to Parley and bumped it to 1.0.4 (the old installed extension must be reloaded/replaced); added collapsed per-answer action disclosure and HTTP(S) link chips; removed legacy desktop palette CSS; completed more Android Material color roles and fixed light code-block/dark control contrast; added theme-token checks.
- Added `desktop/scripts/check-brand-resources.mjs` to both build workflows. Local checks verified the referenced Windows ICO/PNG files, both copies of extension 16/32/48/128 icons, desktop favicon, Android adaptive launcher resources and glyph. `npm run build`, `npm run check:extension`, and `npm run check:brand` pass locally; Vite reports a large-chunk warning. Android and Windows native compilation/runtime checks have not been run locally.
- A tracked case-insensitive old-name search now finds only migration/test code, the Android application ID retained for installed-data compatibility, and historical references in `DESIGN.md` and this handoff. Do not change the Android ID without a tested export/import and compatible stable signing; changing it silently strands existing app data. The historical design document was intentionally not rewritten.
- Both allowed CI checks were used this turn. The latest check reported `f4e312a` Android and Windows runs pending, and no non-cancelled completed result in the 70 most recent runs. Newer commits have not been checked. Next turn, check the latest Windows and Android runs and fix any failure first. Do not start priority 2 until priority 1 is pushed and both CI builds are green. The action disclosure reports action count rather than an unmeasured duration, so the requested measured “Worked for” display remains incomplete; live bridge and Android migration/device behavior remain unverified.
- ParleyCalls, conflict-aware undo, the remaining provider/away/autopilot work, stable Android signing and the unified release remain unfinished. No release has been published.

## Later continuation — experimental companion and autopilot

This handoff predates the companion and relay work above. As of this continuation, the repository includes an experimental paired Android companion, foreground push-to-talk, an opaque two-peer relay, and a bounded foreground read-only autopilot with optional Windows idle trigger and phone start/stop controls. See `docs/companion.md`, `docs/autopilot.md`, `docs/verification.md`, and `docs/release.md` for current usage, risks and release gates. Crypto has not received an independent security audit. There is no deployed relay or verified real-device/provider session. Android CI currently reports debug signing: stable upgrades require configuring and retaining the correct signing keys.

This is not a finished release: background/full-screen calling, the ten-minute call trigger and conflict-aware automatic undo are not implemented. Autopilot intentionally cannot modify workspace files. Do not publish or represent these capabilities as complete. Native CI for recent commits needs checking; local desktop build, policy tests, relay tests, brand/extension checks and mocked release-gate tests pass. Follow the device verification checklist before release.

## Later continuation — Studio theme, Statistics and v1.0.0-studio-paper

The visual redesign landed. Desktop, ParleyCalls and the Android screens now
share one language: ink, paper and graphite, one signal colour, flat surfaces,
hairlines, radii of 4/8/12 and no gradients, glass, shadows, glow, resting
animation or emoji. Themes are `studio` (default, dark), `light` (Daylight, the
same drawing on paper), `system`, `claude` and `classic`. Classic keeps the
previous blue palette. Every legacy theme id maps to the nearest surviving theme
rather than being dropped. The mark was redrawn and all 57 icon files are
generated from one script.

A Statistics tab reads only local message history: activity bars, replies,
tokens, generation time, spend from list prices and a streak strip. Models that
run locally are reported as "not priced". The Rust `usage_report` query set and
the TypeScript maths are covered by tests.

Gates, all of which now run in CI on Windows, and which pass locally:

- `npm run build`, `npm run test:behavior` (79 tests), `npm run check:brand`
  (brand resources + 40 desktop contrast checks + 28 Android contrast checks),
  `npm run check:unslop` (13 rules over 49 files).
- The Windows workflow used to run every gate inside one step and reported only
  a step number; it now has one step per gate.
- `.gitattributes` pins LF. Without it, a Windows checkout used CRLF and
  `check-contrast.mjs` could not find the theme block, so the build died before
  compiling anything. `test/lineEndings.test.mjs` runs both contrast scripts
  against a CRLF copy of the tree and fails with the original error if this
  regresses.

Verified in CI at `b621961`: Windows, Parley Android (JVM tests included),
ParleyCalls and the browser extension all built successfully. Android builds
have not been run locally, because no JDK, Gradle or Android SDK is available
here; the CI result is the only evidence, and no physical device has been used.

Release `v1.0.0-studio-paper` is published as a prerelease with
`Parley-Windows-and-Android.zip`, built by the collector from successful,
same-commit artifacts and checked for non-empty files and Android signing mode.

Two repository-level limits were found while publishing, both outside the code:
the workflow token cannot create releases (`403 Resource not accessible by
integration`), so a release was created through the authenticated CLI and the
bundle was uploaded by the publisher; and this sandbox cannot reach
`blob.core.windows.net`, so artifact downloads only work inside CI. The
publisher is now idempotent, so an existing release receives the asset instead
of failing on a duplicate tag.

## Correction pass after review

Three reports came back and all three were real:

1. **Classic was not the old palette.** Compared token by token against the
   original theme, exactly one had drifted: `--fg-3` shipped `#5E6A83` where the
   original was `#65718A`, because I had darkened it to satisfy a check. Classic
   is byte-exact again. Muted text on the sunk surface now uses a separate
   `--fg-3-sunk` token, so no palette has to be repainted to pass a check.

2. **The unslop guard was skipping the theme file.** `theme.css` was excluded
   with a comment claiming the contrast check covered it. Contrast and slop are
   different questions, and the file could have carried a gradient or a pill
   with nothing looking. Nothing is skipped now. It immediately found a 999px
   scrollbar thumb radius. The guard also only read `desktop/src` and only
   `.ts/.tsx/.css`, so every Rust and Kotlin string was invisible; it now walks
   106 files including the native sources, and has a rule for a second palette
   hiding in a native string.

3. **"Parley Bot" already existed, misspelled as "Payrus".** It is a built-in
   personality. It and seven others each carried an emoji and their own Tailwind
   accent hue, which is a second colour system that ignores the theme. All eight
   now use a two-letter tag and the one accent, on desktop and Android, and the
   name is spelled Parley.

The team UI's eight pastel member accents were the same problem in a different
place: members are now told apart by their initial on a flat chip, with one
accent.

Verified with renders of the team canvas and the CI panel against the shipped
Studio tokens, plus build, 79 tests, 44 desktop and 28 Android contrast checks,
and unslop clean over 106 files with no exclusions.

## Parley Bot, calls and the Arena picker (2026-12-06)

Three corrections, all pushed to `arena/c3e4f6b3-parley`.

**Parley Bot follows Grok Bot.** The preset was a sarcastic chatbot prompt
written in the spirit of the Grok chatbot. The researched Grok Bot is a
different thing: a warm, concise desktop agent. The prompt now says to answer
before working, to send one line first only when a task needs tools, to update
at milestones rather than narrating commands, and to deliver every result at
the end. Plain words and contractions, no "Certainly" or "I'd be happy to", em
dashes demoted to last resort, attentive warmth without claiming to be human,
stated pronouns else "they", and "my computer" instead of "the box". Same text
on desktop (`models.rs`) and phone (`Models.kt`). The preset id moved from
`payrus` to `parley-bot`, with an alias in `App.tsx` and `MainViewModel.kt` so
chats and settings saved under the old id still resolve. Without the alias a
saved selection would have fallen through to the first preset.

**Calls could never deploy.** `relay/src.mjs` exported `MAX_FRAME_BYTES`,
`READY` and `announceReady` as module exports. The Workers runtime reads every
named export as an entry point, so wrangler refused to start: "Incorrect type
for map entry 'MAX_FRAME_BYTES'". `RelayRoom` also did not extend
`DurableObject`. Both fixed, with `internals` holding the three non-entry
values for tests. This was found by actually booting the worker, and the old
unit tests could not have found it because they inject fake sockets.

A live check now runs in CI after the unit tests: start `wrangler dev`, dial
two real sockets through a room, and assert a duplicate device is refused, both
peers are told ready, a binary frame crosses unchanged, and an oversized frame
closes the sender. `npm run test:live` runs it locally. It is a separate entry
point from `npm test` on purpose; folding it into the glob made the unit step
fail once with no server listening.

Still not exercised: an actual `wrangler deploy` to a Cloudflare account. The
relay README says so plainly and no longer claims the relay is untested.

**The Arena picker listed invented models.** The mobile picker offered four
hardcoded ids, three of which exist nowhere. It now lists what the key can
actually call: `GET /v1/models` with the user's key, router first because
`coding-router-preview` is the only id Arena documents as always available, and
a failure falls back to the router alone rather than an empty menu. `ArenaModel`
is defined, `ModelsSheet` branches on arena mode, the title chip names the
Arena model in API mode instead of whatever GGUF is loaded, and the list
refreshes when the switch turns on and when the picker opens.

Gates: build 741ms, 79/79 behaviour, 44+28 contrast, unslop clean (14 rules,
106 files), relay 7/7 plus the live room check. CI green on all eight
workflows at `50b52c8`, including the Android APK that compiles this Kotlin.

## Parley Bot is a feature (2026-12-06)

Parley Bot was seeded into every install and always listed, so eight personas
where seven were asked for. It is now behind a switch, off by default.

Desktop: the preset moved out of `built_in_personalities` into
`parley_bot_personality()`. A persisted `parleyBotEnabled` setting drives it:
`seed_defaults` writes the row only while the switch is on, `list_personalities`
filters the id when it is off, and `set_parley_bot` writes or removes the row.
The toggle lives in the Experimental tab. Turning it off moves an active Parley
Bot selection back to Parley Core rather than leaving a dangling id.

Mobile: the same split. The preset left `BuiltInPersonalities.presets` and joins
through `visiblePresets(enabled)`, so it is always appended and never becomes
the default. The ViewModel merges it only when the flag is set and keeps custom
presets. The switch is a `ToggleRow` in Settings.

Two bugs this exposed, both fixed and covered by tests:

- `delete_personality` refuses `is_built_in = 1`, so the toggle could never
  remove its own row. `remove_built_in_personality` handles that case. The Rust
  test caught this on CI, not locally, because there is no cargo here.
- An install that predates the change has the row seeded already, and
  `INSERT OR IGNORE` would have kept the retired sarcastic prompt forever.
  `reconcile_parley_bot` removes the row when the feature is off and replaces
  only the retired prompt when it is on, leaving a user-edited copy alone.

Mobile needed no cleanup: `getAllPersonalities` builds from the built-in list
plus custom rows, so dropping the preset from that list covers existing phones.

Tests: mobile asserts absent-when-off, appended-when-on, never-the-default;
Rust covers seed/list/delete around the flag and the three migration cases.
Gates: build, 79/79 behaviour, 44+28 contrast, unslop clean (14 rules, 106
files), all eight workflows green.

## Statistics: real prices, less copy (2026-12-06)

The spend section had nothing to show because nothing wrote the numbers. Cloud
replies emit `chat-done` with `token_count: None` unconditionally, and the SSE
parser threw away the `usage` block every provider sends. `SUM(token_count)` was
therefore zero for every cloud model, so the only thing Statistics could price
was local runs, which have no list price. That is why the panel said "no priced
model" no matter how much work had gone through it.

The provider stream now keeps what it is told: OpenAI's `prompt_tokens` and
`completion_tokens` from its final chunk (after requesting
`stream_options.include_usage`), Anthropic's split across `message_start` and
`message_delta`, Gemini's `usageMetadata`. Rounds add up because a continuation is
billed separately. The counts reach the message row in `input_tokens` and
`output_tokens`, then the usage report, then the pricer. Where the provider
reported nothing, the old character estimate is still used and the screen says
so, instead of presenting a guess as a bill.

Two bugs were found by the tests added with the fix:

- Anthropic sends `output_tokens: 1` on `message_start` before the real count.
  `merge` used `or`, so the placeholder won and every Claude reply would have
  been priced as a single output token. Later readings now win; input still falls
  back, since `message_delta` omits it.
- The merge was also wrong for cross-round totals until `add_opt` was kept
  separate from `merge`. Adding must sum; merging within a response must replace.

The Arena router is unpriced on purpose and now says so. It picks a model per
request and does not report which one, so any figure would be invented. The
picker labels it "routed, price depends on the model picked", and Statistics
explains the gap per group: ran locally, went through the router, or has no list
price on file.

Copy that restated itself is gone: the two-swatch streak legend, and the
separate hour/history notes, now one line.

Measured on a sample report: the old estimate was 16% low, and produced no figure
at all for the router. Tests: four Rust cases (three usage shapes, absent staying
absent, cross-round addition, later-reading-wins) and three spend tests.
Gates: build, 82/82 behaviour, 44+28 contrast, unslop clean.

## Using unslop properly (2026-12-06)

`check-unslop.mjs` is not unslop. It is fourteen regexes that catch the loudest
tells — gradients, glows, pill radii, emoji, palette colours, uppercase tracking.
Those are real, but they are the surface. The skill it was adapted from
(github.com/heydamir/unslop, CC BY 4.0) is a nine-pass design process, and its
first instruction is to look at the screen before judging it. Every complaint
about "slop" that survived a green lint run was a failure of that, not of the
rules.

What the linter can decide: a gradient exists, an emoji is used as an icon, a
radius is a pill, a colour bypassed the tokens. Deterministic, fast, no opinion.

What it cannot decide: whether the numbers have a hierarchy, whether a chart can
be read, whether two sections say the same thing twice, whether the copy is
noise, whether the screen is balanced. Those need eyes.

So the loop is two halves:

1. **Lint** (`npm run check:unslop`) — the mechanical tells. Runs on every push.
2. **Look** — `desktop/screen` renders a real screen with real styles and fonts,
   the `Render screens` workflow photographs it in Edge on a Windows runner and
   commits the PNGs to `desktop/screen/shots/`. Then read the images against
   `references/signs.md` from the skill and fix what they show.

The second half is what found the real faults here, none of which the linter
could have reported:

- Spend ignored the range button: all three ranges showed identically-scoped
  money, because the report was fetched once for 90 days. The Rust query was
  also missing its upper bound, so a wide window would have dated later messages
  into it as well.
- "By provider" repeated "By model": every model row names its provider, so the
  two tables were the same information twice, doubling the reading.
- The spend total sat mid-sentence inside a paragraph, so the one number that
  matters had no hierarchy.
- The streak strip drew one solid block — a heavy week and a single reply were
  the same square. It now has four ranked steps of the accent.
- Two figures in a row were stretched across four grid tracks and read as
  unrelated facts.

Rules of thumb that came out of this, worth keeping:

- A colour that cannot be computed must say why, per row, not just in a summary.
  "routed, no set price" beats "not priced" because it is a different fact.
- Intensity on a grid must be ranked against the data's own distribution; scaling
  by the maximum washes almost every cell into one step.
- When a linter passes and the screen still reads wrong, the linter is answering
  a different question. Take the picture.

## Calling: what works now, and the gap that remains (2026-12-06)

The report was "the model says it will call me and nothing happens", plus Local
CI failing. Both had concrete causes.

**Model-requested calls.** The Companion button invokes `calls_invite_voice_chat`
directly, but nothing told a model that the tool existed, and nothing read a
request out of an answer, so the model could only talk about calling. Now:

- `parleyToolCall.ts` parses a fenced `{"tool":"parley_call","arguments":
  {"action":"invite"}}` block, in the shapes models actually emit.
- `PARLEY_CALL_PROTOCOL` is appended to the system prompt only while a phone is
  paired (`calls_pairing_status`, re-read on window focus). Offering it with no
  phone would teach the model to promise a call it cannot make.
- The done handler rings the phone, then strips the block so the stored answer is
  prose and read-aloud does not speak JSON.
- Prose that merely *explains* the protocol does not ring anything. That is the
  exact failure in the report and it has a test.

**The gap: the phone cannot receive any of this.** `app/` contains
`VoiceController` (speech to text and text to speech) and nothing else. There is
no socket client, no `Session`, no decryption, and no handler for the
`voice_invitation` message the desktop sends. `INTERNET` is declared but unused
for this. So `calls_invite_voice_chat` on the desktop fails with "the paired
phone is not connected", because nothing on the phone ever connects after the
pairing handshake. Pairing works, and then there is nowhere for the call to go.

That is why a model-requested call and a hand-clicked Companion call fail the
same way. Both are wired correctly on the desktop; the receiving end does not
exist. Building it means: a long-lived session on the phone that reconnects,
the transcript decrypt/encrypt loop, a full-screen incoming-call surface, and
an audio path. That is the `calls/` and `calls-transport` code that currently
only has JNI bindings and Rust, no Android UI. Do this next, as its own task.

**Local CI.** The plan always included `git status --short` and
`git diff --stat`, so a plain folder like `Documents\lmms` produced a two-step
plan where both steps exit 128 and no real steps at all. Git steps now appear
only where git has a work tree at or above the folder, leaving the existing
"no supported commands" empty state to explain the situation. A folder needs a
`package.json`, `Cargo.toml` or Gradle wrapper to have anything to run.

**Icons.** The adaptive foreground filled the safe zone vertically and sat 8dp
left of centre; the in-app `ParleyMark` drew that same foreground inside a 28dp
box, where the glyph was 9.6dp wide and off-centre. Both are fixed and the
legacy bitmaps are generated by `scripts/make-launcher-icons.mjs` rather than
hand-exported.

### Stage 1 done: both ends connect by themselves

The call chain was complete and never used, because reconnecting was a button on
each side.

- **Phone.** `PairClient.resume` had one caller: the Reconnect button that only
  renders once the app already knows it is disconnected. Every launch after
  pairing sat disconnected. `MainActivity` now resumes on launch, keyed on the
  saved pairing being read, so it runs after the async read rather than before.
- **Desktop.** `calls_resume_connection` had one caller: "Start paired
  connection". After a restart nothing listened, so a phone that did reconnect
  had no port. `App.tsx` now starts the listener on launch when a phone is
  paired and a remembered address exists.
- **Unchanged and already correct:** `ConnectionHub` routes `voice_invitation`,
  `CallListenerService` posts a full-screen-intent notification on the
  high-importance invite channel, `IncomingActivity` shows it with
  showWhenLocked and turnScreenOn. `USE_FULL_SCREEN_INTENT` is declared.

So: pair once, and both ends find each other on every later launch.

### Stage 2 done: the loop comes back around

Stage 2 was not audio, and it was a mistake to describe it as such. The phone
already had `VoiceSession` (on-device speech recognition and text to speech),
`VoiceConversation` (push-to-talk, auto-listen, barge-in) and the desktop already
had the model. The loop simply never returned: the phone sent a transcript and
waited for an answer that was never pushed to it.

- `calls_notify_answer` pushes `assistant_answer` when an answer is saved. The
  `send_result` reply only means the message was accepted; the model had not
  answered yet, so that reply could never end the wait.
- The phone appends the answer and clears `voiceWaiting`. The old check tested
  `voicePending`, which `send_result` had already cleared, so it could never fire.
- `IncomingActivity` now carries the chat id on its Intent, read in both
  `onCreate` and `onNewIntent`, so a call answered from the lock screen opens the
  conversation instead of the chat list.

So a call is: computer asks, phone rings, answer, talk, hear the reply, talk
again. What it still is **not**: a real-time audio stream. Each turn is a
transcript round trip with speech recognition and synthesis on the phone, so
there is a pause between turns and no live audio, and it is not a cellular or
emergency call. If someone asks for continuous audio later, that is a different
job: PCM frames over the existing encrypted socket, since there is no WebRTC
stack here.

### Reliability, voice, call UI, and the site

**Calls kept disconnecting.** Three separate causes, all now fixed:

1. `CallListenerService` returned `START_NOT_STICKY` and called `stopSelf()` from
   `connectionLost()` on the first drop — it killed the very service that had to
   retry. It is now `START_STICKY`, never stops itself, and re-arms on every start.
2. `MainActivity` cleared `keepListening` on any drop and on `failed`, so the UI
   then showed "Enable background listening" and stopped trying.
3. The reconnect loop read `parley_calls` preferences while the UI wrote
   `calls_settings`. It always found no address and gave up silently. This is the
   worst of the three: a retry loop that could never have worked.

`Reconnect.kt` now owns retry with backoff from 1 s to 30 s, disarms only on
unpair or explicit stop, and is armed from `onStart`, the service, and the
pairing effect.

**The phone did not ring.** The alert lived inside the foreground service, so
nothing rang unless that service was running; and `POST_NOTIFICATIONS` was only
requested from a button in Settings. `CallAlerts.kt` now owns the ringtone,
looping vibration and full-screen notification from an application context that
does not need the service, and permission is requested in `onStart`. Answer and
Decline are notification actions, handled without opening anything.

**Speech quality.** Recognition now sends an explicit device language, asks for
five candidates, and only prefers offline when an offline model actually exists
(the old code always asked for offline, which several engines handle badly).
Synthesis picks the best available voice in the device language — enhanced or
network-quality over the default — and sets rate and pitch.

**The AI's answers now suit speech.** A request that arrives from the phone sets
`spokenRequest`, and the system prompt then carries `SPOKEN_ANSWER_INSTRUCTION`:
two or three sentences, no markdown, no lists, numbers written as spoken.

**The call UI is a call UI.** `CallScreen.kt` replaces the settings-page layout:
dark ground, caller name, running timer, a live waveform that moves with sound,
one large talk ring, a red end button, and mute. `IncomingActivity` is a real
ringing screen with Answer and Decline over the lock screen.

**The site is 24 pages.** `shell.js` owns the header, footer and catalogue so
pages cannot drift; `website/pages/*.mjs` hold content and
`website/build-pages.mjs` renders it. Charts draw from real JSON, with a table
fallback. The landing page was rebuilt: the six uniform icon cards, the
speculative "smart routing" claim and the "Claude theme" feature are gone.

Tests: 119 behaviour tests including `callsResilience.test.mjs` (8) and
`website.test.mjs` (8). Rust and Kotlin still compile only on CI.

## paper-12: the phone fixes

Release `v1.0.0-studio-paper-12`, asset 102,448,167 B from combined build
48182344066 on commit `9221f22`. All eight workflows green at that commit.

Four defects were found by reading the code, not by testing a device. Each has a
test that fails if the fix is reverted (`desktop/test/voiceLoop.test.mjs`).

**The assistant was silent because the wrong flag was cleared.** The handler for
an arriving answer set `voiceWaiting = false`, and the effect that speaks an
answer gates on exactly that flag. The answer was received, appended, and
dropped. It now raises the flag. Speech also moved to `USAGE_ASSISTANT` so a
phone in silent mode does not mute it, and an answer arriving before the engine
is ready is queued rather than refused.

**The phone never rang because pairing stopped the listener.** `calls_start_pairing`
ends the session, and nothing resumed it, so a paired phone was unreachable. The
panel now calls `calls_resume_connection` when pairing completes. The detected
LAN address was held only in React state, so that resume had an empty address;
it is now persisted to `localStorage` under `parley.calls.lanAddress`.

**"hello" became "ill ho"** because of `EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS`
set to 3000 and both silence lengths at 1200 ms, which forced the engine to keep
listening past the sentence and then cut it. Both are removed, `MAX_RESULTS` is
3, and the language is a bare `Locale.getDefault().language` rather than a full
region tag that many engines have no model for.

**A generic Android icon is an inflation failure, not a small drawing.** The
mark was already 46% x 55% of the visible window and correctly centred; the
`<monochrome>` layer had been declared inside `mipmap-anydpi-v26`, and launchers
on API 31-32 reject a resource they cannot parse. Themed icons now live in
`mipmap-anydpi-v33` and the v26 resource holds only background and foreground.
The notification icon is a bitmap at five densities because several launchers
render a vector there as nothing.

One compile error reached CI and was fixed in `d9ad417`: `voice` is a delegated
property so Kotlin cannot smart cast it after a null check.

### Still unverified, on hardware

Nothing here has been run on a phone. Specifically unknown: whether the v33
split makes the launcher draw the mark on the user's device (if it still shows a
generic icon, the launcher is caching the old resource, and uninstall plus
reinstall is the test); whether an incoming call actually rings and vibrates
with the app closed; whether the answer is audible on a real speaker; and
whether the recogniser now transcribes a normal sentence without clipping.

## paper-13: Roblox chats, the motion site, and the Yes/No card

Release `v1.0.0-studio-paper-13`, asset 102,447,736 B from combined build
48665514115 on commit `a8bfa39`. All nine workflows green: Rust compiled, both
Android APKs built, the Windows installer built, the extension built.

**Roblox Studio is a mode on a chat, not a panel.** A toggle in the message
toolbar turns the open chat into a Roblox chat and stores that on the
conversation row, so reopening an old Roblox chat restores it and a new chat
starts plain. The schema change is `ALTER TABLE conversations ADD COLUMN roblox
INTEGER NOT NULL DEFAULT 0`, which leaves existing chats as normal chats.

**It works with any model because the protocol is text.** The request is a
fenced JSON block rather than a vendor tool API, so a local GGUF, every cloud
provider, and the browser bridge all work: the bridge sends text to a tab and
reads text back. The extension therefore also supports it, which was the point.

**No tool runs without a decision.** The request is stripped from the answer,
shown with its arguments, and only runs when Run is pressed. Declining sends a
refusal the model is told not to retry. A tool-only answer leaves no empty
bubble.

**The extension stopped answering the Yes/No card.** It was clicking Yes on
Arena's "Was this task successful?" card on a timer. That click is attributed to
the person and the question is being asked of them. The card is now only read,
so its text stays out of the answer, and never pressed.

**Shift-click New chat** arms a bridge chat: the modifier is read in the capture
phase on pointerdown and the click is left alone, so the page still opens the
chat it would have opened. The arming expires after ten minutes.

### The website

The site gained a scroll-motion layer: a hero that splits its headline and
assembles its mockup, a pinned evidence scene whose four memory bars grow to
their true proportions of the 20 GB maximum, a horizontal decisions track, a
phone-link timeline, a staggered directory and a closing section that moves to
the accent. The other 23 pages get reveals, a nav that hides on scroll down, a
progress bar and a ruled backdrop.

Two things had to be fixed after running the pages in a real DOM with the real
GSAP: `motion.js` only defined its loader and nothing called it, so the inner
pages had no animation at all; and `home.js` returned early under reduced motion
before the code that creates the pins, which left the three pinned scenes
registered for exactly the reader who asked for none. Every pin now also carries
an explicit `disabled` flag.

The libraries are vendored in `website/assets/vendor` rather than loaded from
jsDelivr. The repository's own test says a third-party request from a page about
privacy is a contradiction, and the brief asked for the CDN; the vendored copies
win, and `website/scripts/check-motion.mjs` enforces it. The first design pass
also used gradients, pill radii and a glow, all of which the site's own audit
bans. Those are flat fills and rules now.

### Not verified

Roblox chat has not been tried against a live Studio session. Nobody has clicked
Run on a real tool call, and whether Roblox's MCP server is still reachable by
the same stdio path in the current Studio release is unknown. The shift-click
arming depends on the page's New chat button matching one of several label
patterns; if Arena renames it, the modifier simply stops being seen and the chat
opens as a normal chat, which fails safe but silently.

The site's animation was run in jsdom with real GSAP, not in a browser: this
environment cannot install a Chromium (it needs libnspr4, which is not
available). What that does verify is that every page builds its animation graph
without throwing and that nothing is left invisible; what it cannot verify is
how it looks. Nobody has watched the pins.

## paper-15: the card is answered in the app

Release `v1.0.0-studio-paper-15`, asset 102,488,478 B.

Arena ends a turn with a "Was this task successful?" card. Parley used to press
Yes on it, on a timer, which is a click attributed to the person on a question
being asked of them. That was removed. It then did nothing, so the card sat in a
background tab where the person, working in Parley, never saw it.

It is mirrored now. The extension reads the question and the option labels from
the page, the app shows them as buttons, and picking one presses that exact
button in the tab. The transport is the existing heartbeat: the extension
reports the card, the core holds it until it is answered or the page drops it,
and the answer rides back on the same response.

Three properties this has that the old clicker did not:

- The options are read from the page's buttons, so a card worded differently
  still works. Nothing assumes Yes and No.
- The answer is keyed to an id derived from the question and its labels, so it
  cannot land on a card that replaced the one it was about. A stale id presses
  nothing.
- Auto-answering is a switch, off by default, and the card says so when it is on.

### Two bugs found by running the real functions against a DOM

- A `\byes\b` test never matched a card whose buttons render flush, because
  innerText joins them as "successful?YesNo" and neither word has a boundary on
  both sides. Detection is by the card's buttons now.
- The same pattern stripped the card out of the answer text, where textContent
  concatenates children the same way, so the card could leak into a transcript.

### A Rust error that only CI could find

`resolve_choice` wrote `g.last_choice` while `g.choices` was still borrowed
mutably: E0499. There is no Rust toolchain in this environment, and the build
log is uploaded at the end of the job, which a failing step never reaches, so
the first failure reported only "step 14 failed". The workflow now prints the
compiler errors as annotations. That is what turned a red job into one line
pointing at the borrow.

### Not verified

The card has not been seen on the real arena.ai page. The detection is written
against the card's shape (a question, two short buttons) rather than a captured
DOM, so if the real card puts its buttons outside the container that holds the
question, nothing is found and no question appears. That fails safe — nothing is
clicked — but it fails silently, and the fix would be to widen the container
search.
