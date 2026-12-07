# Manual verification steps

CI can build the desktop app, the Android app and the Rust crates. It cannot
prove that a phone can see a PC, that a provider accepts a key, or that a
layout reads well. These are the checks that still need a person.

## Desktop: pairing a phone (ParleyCalls)

Use a Windows PC and the ParleyCalls APK from the same commit. Both devices
must be on the same Wi-Fi network; a guest network, a VPN on either device, or
client isolation on the router usually prevents pairing.

1. Open **ParleyCalls → Pair a phone**. Confirm the status says
   **Experimental · same network** and that the flow starts with one **Pair a
   phone** button, not a wall of networking fields.
2. Confirm the suggested address is the Wi-Fi address (usually 192.168.x.x),
   not a VirtualBox/Hyper-V/VPN adapter. Open **Advanced connection settings**
   and check each detected adapter is labelled, with virtual adapters showing
   the warning.
3. Click **Pair a phone**. A QR appears and a countdown starts (about two
   minutes). The QR must never be sent anywhere by Parley; it is rendered
   locally.
4. Scan the QR with ParleyCalls on the phone. Both screens must show the same
   short confirmation code after the phone connects.
5. On the PC, click **They do not match** once. Expected: pairing is declined,
   a friendly message appears, and no pairing is saved. Repeat with a correct
   code and **They match** on both devices.
6. Expected after approval: **Phone connected**, and the phone can send a chat
   message to the PC while the paired listener is running.
7. Stop the PC listener, then try messaging from the phone. Expected: an
   actionable "unreachable / check that both devices are on the same Wi-Fi"
   message, not a stack trace.
8. Let an invitation expire without scanning it. Expected: "Pairing code
   expired. Generate a new one." Scanning the old QR must not pair.
9. Try the same QR twice. Expected: the single-use invitation is rejected the
   second time.
10. Unpair from the PC. Expected: the saved credential is removed and the
    phone must pair again. Relaunch Parley and confirm the unpair persisted.
11. Turn on a VPN on the phone (or move one device to a guest network) and
    repeat. Expected: pairing fails with a network explanation; it must not
    claim that pairing works over the internet.
12. Leave the pairing screen while an invitation is open. Expected: the
    listener is cancelled and the code cannot be reused.

## Desktop: Arena API, balance and spend

1. Add an Arena key in Settings, start a cloud chat, and send a message.
   Expected: streaming reply; no key text in the UI, logs or error messages.
2. Send a second message. Expected: the existing personality is applied
   without being repeated as a user message or duplicated in the system text.
3. Switch provider in the model picker and send again. The personality and
   chat instructions must remain applied, and the model badge must show the
   real model used.
4. Click **Check remaining balance** for OpenRouter, DeepSeek and Arena.
   Expected: a dollar figure where the provider exposes one; for every other
   provider, an honest "does not expose account balance" note.
5. Check the per-message line: token estimate and approximate cost next to the
   model name. Unknown models must show no invented price.
6. Turn on **Money saving**, set a low threshold and cooldown, send until the
   threshold is reached. Expected: chat is blocked with a countdown and an
   explicit bypass; the setting is off by default.

## Desktop: smart routing

1. Leave routing off and send a short and a long message. Expected: nothing
   changes; the manually selected model is used.
2. Configure all three tiers with real provider/model pairs, enable routing,
   and send a short request in a new cloud chat. Expected: **Routed** pill with
   a reason, and the cheap model.
3. Send a code-heavy/security question in a new chat. Expected: Strong tier.
4. In the same chat, send a short follow-up. Expected: the chat stays on its
   routed model (sticky).
5. Manually pick another model. Expected: the manual selection wins for that
   chat from then on.
6. Attach an image. Expected: Strong tier, with the reason mentioning vision.
7. Send an ambiguous medium-length request (160–1200 characters, no code)
   with the Cheap tier configured to a reachable provider. Expected: either a
   reason that names the 1–5 score, or an explicit "difficulty check
   unavailable; kept Standard" note. The send must never hang on the check.
8. Start a local-model chat with routing enabled. Expected: it stays local.

## Desktop: local CI terminal

1. Open a chat with a connected workspace containing `package.json` (or
   `Cargo.toml` / a Gradle wrapper). Click **CI** in the title bar.
2. Expected: a terminal panel lists only detected, allow-listed commands and
   states that it is not a hosted CI service.
3. Run one command. Expected: output and exit status appear; failures are
   reported without closing the panel.
4. Click **Launch CI**. Expected: commands run sequentially; a failure is
   visible, and output is capped rather than freezing the UI.
5. Confirm that no arbitrary shell input is accepted and that the panel cannot
   run outside the connected folder.

## Android: Arena API

1. Install the APK from the build for the same commit. Open **Settings** and
   find **Arena API (optional)**.
2. Paste an Arena key and press **Save key**. Expected: the field clears, the
   settings show that a key is saved, and the key is not displayed again.
3. Enable **Use Arena API for new messages**, keep the default model (or set a
   model your account can access), and send a message in a chat with no local
   model loaded. Expected: a streaming reply, no "download a model" block.
4. Force-stop and reopen the app. Expected: the toggle and model persist; the
   key remains saved (encrypted with Android Keystore).
5. Remove the key. Expected: API mode stops sending and gives a clear "add a
   key or switch off Arena API" message; it must not silently fall back to a
   local model.
6. Enter an invalid key. Expected: "Arena rejected the API key" with no key
   material in the message.
7. Attach a photo with API mode on. Expected: the image is sent as a data URL;
   if the account/model has no vision access, an actionable provider error is
   shown.
8. Turn API mode off and use a downloaded local model. Expected: the local
   engine still works exactly as before.
9. Start Voice Mode with API mode on and no local model. Expected: replies are
   spoken; Voice Mode does not demand a local download.

## Team canvas

1. Open a chat and press **Team canvas** in the chat title bar. Expected: the
   whole chat area becomes a dot-grid canvas with one window per member and a
   task dock along the bottom; the sidebar and title bar stay usable.
2. Drag a window by its header and resize it from the bottom-right corner.
   Close the canvas, reopen it, and restart the app. Expected: positions and
   sizes are restored; they are stored per conversation.
3. Add a member with **Member**, choose a role and type a model name in that
   member's window, then reload. Expected: the roster, roles and models persist
   (up to 8 members).
4. Send a short task. Expected: only the lead answers unless the lead emits a
   `@Name: task` or `HANDOFF: Name - task` line; a handoff is routed to that
   member's window, which then streams and can hand back. The round stops at
   the **Turns** limit, at the queue end, or on **Stop**.
5. Send a large task (over ~240 characters, or a project-shaped request over
   ~55 characters). Expected: the lead first posts a short plan and member
   assignments, then delegated members work. The plan is not itself treated as
   the final answer.
6. While a round is running, check that **Exit**, member removal, **Reset
   layout** and **Add member** are disabled and that closing the window cannot
   leave the app permanently busy. Press **Stop** once; expected: streaming
   ends and the composer works again.
7. With a cloud provider selected, use the same provider for team members.
   Expected: no request leaves the machine to any other provider than the one
   configured per member. With a local model, verify turns run one at a time.
8. Delete the conversation. Expected: its team config, messages and window
   layout are removed from local storage.

This is a runtime-only check: the TypeScript build and `test:behavior` pass,
but the canvas has not been exercised in a real Tauri window here.

## Claude theme (literal rebrand)

1. Open Settings -> Appearance and choose **Claude**. Expected: the title bar
   swaps the Parley logo/wordmark for the Claude sunburst and serif **Claude**
   wordmark, technical chips (engine, hardware, folder, web, Arena tab) hide,
   the window title and document title become **Claude**, the composer hint
   says "Claude can make mistakes. Please double-check responses.", and export
   headings use Claude.
2. Check the palette: cream background, warm line colour, terracotta accent.
   Expected: spacing and controls are unchanged, so no layout shift.
3. Reload and restart. Expected: the Claude theme and rebrand persist.
4. Switch to another theme. Expected: every Claude label, title and hidden chip
   returns to Parley immediately, without a restart.
5. This is a visual rebrand only; Parley's settings, data and model providers
   do not change identity. Do not describe it as an Anthropic installation.

## Roblox Studio MCP

1. In Roblox Studio open Assistant -> `...` -> **Manage MCP Servers** and
   enable **Studio as MCP server**. Leave Studio open on a place.
2. In Parley open **Experimental**. The **Roblox Studio** card should show
   **Not connected**. Press **Connect**. Expected: **Connected** and a tool
   count; if it fails, the message names the expected `mcp.bat` (Windows) or
   `StudioMCP` (macOS) path and does not crash.
3. Choose any supported cloud provider and model, or **Local model (loaded)** after loading a GGUF model in a local chat. Send: "List my open Roblox Studio
   windows." Expected: the model's answer contains a fenced JSON tool call for
   `list_roblox_studios`; an approval card shows the exact tool and arguments.
4. Press **Run tool**. Expected: the result is appended, the model continues
   automatically for a final answer, and the prompt tells it to reuse the
   `studio_id` returned by `list_roblox_studios` in later calls.
5. With a local model selected, repeat step 4. Expected: the local engine streams the answer and tool calls; no cloud request is made. If no local model is loaded, the panel asks you to load one instead of silently switching provider.
6. Try a read-only tool (`script_read`, `inspect_instance`, `get_console_output`)
   and then a write (`execute_luau`, `multi_edit`, `save_place`). Expected:
   both ask for approval in the UI; declining sends a refusal to the model and
   makes no Studio change.
7. Stop Studio, then call a tool. Expected: a timeout/error is shown as a tool
   error and the panel stays usable; **Disconnect** returns it to Not connected.
8. Check the safety wording: `save_place` saves the open place but never
   publishes, and `execute_luau` / `save_place` / `upload_image` are not
   undoable. Use a test place for the first run.

The Rust MCP client compiles and its unit tests pass in the Windows CI build,
but no real Roblox Studio session is available in this environment, so the
handshake, tool listing and approval loop are still unverified against Studio.

## Website

Run `cd website && python3 -m http.server 8080`, then check:

- Desktop and a narrow phone viewport: no horizontal scrolling; the mobile
  menu opens, closes on link click and on Escape.
- Keyboard-only: skip link is first, focus is visible, nav toggle reports
  expanded/collapsed.
- Download and GitHub links point to
  `https://github.com/bambuss499-design/Parley-/releases/latest` and the
  repository.
- With **prefers-reduced-motion: reduce**, no animation runs.
- No network requests except the page's own assets (fonts are bundled).
- Every experimental feature (ParleyCalls, Team canvas, Roblox Studio MCP, local CI) is labelled
  honestly; the preview is marked "Illustrative interface preview, not a
  screenshot."
