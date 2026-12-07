# Pre-release verification checklist

These checks require real Windows and Android devices and a deployed relay. Passing builds alone does not establish that the features work or that the experimental cryptography is secure. Record the commit, device models, OS versions and outcomes; do not publish a release as complete while critical checks are outstanding.

## Desktop and data

- Install a matching Windows build, load a local model, send and cancel a response, restart, and verify the message history and partial response persist. Exercise Arena API model discovery, a real response, invalid credentials and rate limiting separately.
- With a disposable workspace and independent backup, exercise reads, writes, edits, moves and deletes in full access; verify read-only mode denies mutations. Check snapshots are outside the workspace and inspect their contents. General or automatic undo is not available; the editor can undo its most recent save only while its panel remains open. Test that undo refuses a file changed externally. The content check is not atomic with replacement, and metadata may not be preserved. Snapshots are unencrypted and must not be treated as an automatic recovery guarantee.
- Start read-only autopilot with low limits, confirm turns are at least one minute apart, stop during a response and check that the stream stops. Confirm that time, error and turn limits work and that workspace modifications are denied. Test Windows idle trigger and return activity, including sleep/resume. Provider requests can incur charges.
- Test the browser bridge against a live Arena tab, including stop and reconnect. Browser/site changes can break this integration.

## Android and companion

- Back up an existing Android installation first. On a test device, verify upgrade and data migration using the **same signing key** as the installed app; a debug-signed CI APK is not a valid stable upgrade path. Run the migration instrumentation tests and check conversations, settings and model paths.
- Pair ParleyCalls with the computer on a trusted LAN, compare and approve the fingerprint on both devices, exchange messages and reconnect after restarting each side. Repeat with a deployed relay and after LAN interruption. Test mismatched fingerprints, removing the pairing and network loss during a request.
- With the same chat open on both devices, start and stop bounded read-only autopilot from the phone and verify the computer actually stops. Exercise foreground push-to-talk, microphone denial, recognition failure, TTS failure and draft preservation on the target Galaxy A56 and another Android device.
- On the phone, enable background listening, grant notifications and (where available) full-screen notification access, then put the app in the background with the computer and phone connected. Arm the ten-minute idle invitation on the computer. Verify notification, vibration, lock-screen privacy, decline, expiry, unlock and answer, microphone permission, automatic transcript, spoken answer, mute, and that the microphone stops when leaving the screen. Repeat with denied permissions, network loss, process termination, Android 15 foreground-service timeout and Samsung battery restrictions. Neither delivery nor full-screen display is guaranteed; there is no cellular/Telecom integration or emergency calling. No physical-device test has yet been performed. Independent security review of the pairing and encryption protocol is still required.

## Release

Configure persistent signing as described in `android-signing.md`, retain the signing keys securely, and verify the resulting APK certificate fingerprints and update behavior. Run all build/test workflows at the exact same commit, review their artifacts and signing markers, then follow `release.md`. Never publish debug-signed packages as stable updates. Relay deployment, external service availability and billing remain the operator's responsibility.

## Deleted-file recovery

In a disposable workspace, delete a test file through Parley's workspace controls, open **Recover deleted file**, and restore the backup. Verify its content. Try restoring while the target exists, with a different workspace selected, in read-only mode, with a missing parent, and through a symbolic link or junction; each must be refused without overwriting the existing file. Snapshot entries may come from unsuccessful actions and are not proof of deletion. This feature restores only missing files from deletion snapshots; it is not general undo, does not restore metadata, and remains subject to filesystem races. Keep independent backups.

### Arena model picker and window closing

In an Arena API chat, open the model picker in the chat toolbar. It fetches the model IDs available to the saved key; search, select one, and send a message. Switching while a response is streaming applies to the next request. New assistant messages store the requested model ID in the chat database; pre-existing messages have no recorded ID and are not assigned a guessed model. Arena Router does not reveal the underlying model. Provider marks are inferred from recognizable model IDs, with a neutral icon for unknown IDs. API access, pricing, and model availability depend on the Arena account.

To check close behavior on Windows, test the X button with no editor changes, with an unsaved workspace draft (cancel and confirm), and while a workspace save is in progress. The app must not discard a draft without confirmation, and should close when no guard vetoes it. The close listener requires the Tauri window-destroy capability. These checks still require a real installed Windows build; automated tests exercise the shared decision logic, not the native window manager.

Arena API chats no longer receive the local personality prompt by default. Parley is the app name; it should not instruct an API model to present itself as Parley or a local model. Users can deliberately enable the personality prompt in Settings → General & Arena → Behavior instructions; their custom behavior instructions and old conversation history may still influence replies. Test with a fresh chat and a direct model. Arena Router does not disclose its underlying model, so the app must not assert a particular provider for router responses.

### Installer locked-file recovery

Parley's Windows installer checks only processes running from the selected installation directory before replacing files. If a matching Parley or bundled engine process is found, interactive setup asks permission before closing it (unsaved work can be lost); silent setup aborts rather than force-closing it. An exclusive-write preflight also reports a locked executable caused by permissions, antivirus or another user. Retry after resolving the lock or cancel—do not choose Ignore on an NSIS file error. The check is best effort: another process can lock a file after the check, and antivirus/permission failures are not necessarily caused by Parley. It does not remove chat data. The CI Windows job tests process path scoping and the silent locked-executable case; an interactive upgrade still needs testing on an actual Windows PC.
