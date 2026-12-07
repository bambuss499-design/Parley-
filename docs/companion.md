# ParleyCalls setup and current limits

ParleyCalls is experimental. Pairing and encryption have not had an independent security audit, and the LAN, relay, speech and device flows have not been verified end to end. Do not use them for sensitive information until independently reviewed and tested. The companion currently handles one paired computer and one phone; attachments and full chat history are not synchronized.

## Pair on a local network

1. Start Parley on Windows and open Settings → ParleyCalls. Enter the computer's private IPv4 address, for example `192.168.1.10`. Allow inbound TCP port 47822 through the Windows firewall only on a trusted private network.
2. Tap Generate pairing code. On the phone, open ParleyCalls → Pair and scan the QR code (or enter the displayed code, room and address). Keep the invitation private.
3. Start pairing and compare the confirmation string on both devices. Approve only if it matches. Remove the pairing on both devices if either device is lost or compromised.
4. For a new session after restarting Parley, start the paired connection in Windows settings and tap Reconnect on the phone. Open the same existing chat on the computer before sending from the phone. Refresh the phone chat to see a completed answer; snapshots omit attachments and shorten long messages.

The phone's Autopilot controls can start or stop the desktop's bounded read-only run for the chat currently open on the computer. They require a live paired connection; they do not create a background call. See `docs/autopilot.md` for limits and risks.

Phone messages can use the chat's configured provider and workspace permissions. If workspace tools are enabled, requests may cause file operations under the existing access settings. Review the desktop activity and keep independent backups; automatic undo is not yet available.

## Optional relay

The relay needs a Cloudflare account with Durable Objects. Install Node.js 22 or newer and run these commands from the repository root:

```sh
cd relay
npm test
npx wrangler@4 login
npx wrangler@4 deploy
```

Copy the HTTPS Worker URL printed by Wrangler into the relay setting on both the computer and phone. Save it before pairing/reconnecting. The current relay and clients must be deployed together: clients wait for the relay's peer-ready signal before sending their initial handshake. The computer must remain running with the listener enabled. The relay is not a mailbox: it does not queue offline messages, and room IDs and device IDs are routing metadata rather than authentication. Someone who learns the room ID can occupy a slot and disrupt service. The relay cannot replace end-to-end peer verification. Cloudflare pricing and availability depend on the account, and this deployment has not been tested here.

## Experimental ten-minute invitation

On the computer, open the chat, keep the authenticated companion listener connected, and explicitly arm the ten-minute away invitation in Settings. After at least ten minutes since arming and ten minutes of Windows keyboard/pointer inactivity, the computer attempts to send one encrypted invitation to the currently connected phone. After pairing and connecting, explicitly enable Background invitations in phone Settings. A persistent Android foreground-service notification indicates the listener is running. Keep ParleyCalls running in the background; an invitation can appear as a vibrating high-priority notification or full-screen alert, subject to notification permissions, full-screen access, sound settings and Android/One UI background restrictions. Accepting opens a foreground voice conversation that transcribes and sends speech automatically and reads answers aloud; microphone access requires permission and pauses when the voice screen is no longer visible. It is not a cellular call and cannot contact emergency services. Dismissing or not answering does not activate the microphone. The invitation expires after one minute. A queued send is not a delivery confirmation. The timer is approximate, does not survive closing the app, and is disarmed when the active chat changes or idle detection fails. There is no offline queue or cellular/Telecom call, and the service does not restart itself after process death or force-stop. Windows sleep, Android restrictions, disconnected networks and injected input can prevent or delay delivery. This feature has not been tested on physical devices.

## Voice and Samsung devices

The ordinary voice conversation is foreground, push-to-talk chat. An accepted background invitation can also start an automatic speech-to-text and text-to-speech conversation on the foreground screen; this is not a cellular/Telecom call. Open a chat, choose Voice conversation, grant microphone permission, speak, then explicitly send the transcript. The phone reads a new completed answer with Android TTS; the snapshot can be shortened. Tapping Speak stops ongoing playback. Speech recognition or TTS may use a network depending on the installed Android service. Keep the voice screen open for microphone use; background microphone operation is not implemented. Full-screen delivery is subject to Android permissions and system policy.

On Samsung phones including the Galaxy A56, One UI battery restrictions may suspend network or speech services in the background. If later background support is added and verified, check Settings → Apps → ParleyCalls → Battery and the phone's sleeping-app settings; allow notifications and microphone access when prompted. The listener is best effort: battery restrictions, process termination, permission denial and network loss can prevent invitations. No Galaxy A56 or other physical phone has been tested in this workspace.

### Team canvas

Open **Team canvas** from the chat title bar in any chat. The chat area becomes a dot-grid canvas with a window per member and a task dock; the sidebar and title bar stay usable. Members start with Lead, Builder and Reviewer and you can add up to eight. Each member has a name, role, provider, model and instructions. Window positions are saved per chat and restored when you reopen the canvas or restart the app.

A short task goes to the selected start member. A large or project-shaped task gets a planning pass; the lead can delegate with `@Name: task` or `HANDOFF: Name - task`, and delegated members can hand back. Every step is a normal streaming provider request, so each turn may be billed. A round stops at the **Turns** limit, when the queue is empty, or when you press **Stop**. The team cannot reliably inspect and fix a whole project autonomously, and there is no general undo.

Team members use the cloud providers listed in their settings. Local-only installations need a provider key; the canvas does not load a GGUF model through the local engine. In an Arena API chat the main assistant receives recent team replies on its next turn as untrusted context. Team configuration, transcript and window geometry remain in local WebView storage, are not included in chat export, and are removed when the parent chat is deleted. The canvas is available in every chat, but the main-chat context hand-off is currently limited to Arena API chats.

A connected workspace folder still grants Arena API chats access to the file-command protocol without enabling the separate local text-command switch. The model must choose to use it; it is not a full folder upload. Requested file contents go to the provider. The selected read-only/full mode, path sandbox, prompt-injection checks, per-response mutation limits, and pre-change snapshot requirements still apply to each request. File results are bounded previews; after reading external data further actions in the same response are blocked. Quoted material and images can also block commands.

### Pairing troubleshooting

On Windows, open Settings → Phone pairing. Detected bindable private IPv4 addresses are offered as suggestions; choose the computer's Wi-Fi address, not a VPN/virtual adapter. Address detection asks the OS about routes without sending packets and validates candidate addresses by binding locally; it cannot determine which network the phone can reach. Put both devices on the same non-guest Wi-Fi, allow Parley through Windows Firewall on private networks if prompted, and check TCP port 47822. The app does not alter firewall rules. Generate a new invitation; in ParleyCalls scan it, tap Pair, then compare and approve the matching string on both devices. The invitation stays active when navigating away from Settings, but expires and is cancelled when Parley closes. If a previous attempt saved a key on one side only, unpair on both devices before retrying. Diagnostic messages distinguish common connection, timeout and rejection failures, but router client isolation, firewall policies, antivirus and incorrect network selection can still prevent pairing. No physical device or real user network has been verified in CI.

Team windows show the same message bubbles as the main chat. Drag a header to move a window, drag the lower-right corner to resize it, and use the controls to minimize or close it. Each window shows only that member's slice of the shared discussion; they are views of one team session, not independent chats. Moving or minimizing a window does not grant extra permissions or bypass existing safety limits.
