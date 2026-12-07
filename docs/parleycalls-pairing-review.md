# ParleyCalls pairing review

Reviewed before changing the UI (commit base `57e99b8`).

## What already existed

- **Cryptography** (`calls-crypto`): an 8-character code from the OS CSPRNG
  (`OsRng`), a random 32-byte room, SPAKE2 over Ed25519, HKDF-SHA256 to derive
  the paired key, per-message authenticated encryption, replay rejection and
  tamper rejection. The invitation is single-use by construction, expires, and
  limits an invitation to five attempts. Tests cover expiry, replay, tamper and
  confirmation mismatch.
- **Transport** (`calls-transport`): phone and desktop both compute a
  confirmation string from the derived key. A pairing only completes after
  both sides call accept; the phone's encrypted identity message is checked
  against the transport device ID.
- **Desktop flow** (`calls.rs`): binds port 47822 on the selected private IPv4
  address, optionally uses an operator-supplied HTTPS relay, emits
  `calls-pairing` events (`waiting`, `confirm`, `paired`, `error`,
  `cancelled`), stores the paired key in the Windows credential store, then
  serves chat requests over the paired connection.
- **Problems found**: the old panel exposed address, port, relay and manual
  room fields before the user could do the simple thing; raw backend errors
  reached the UI; virtual/VPN adapters could be preselected; there was no
  persisted pairing status on reopen; the wording implied more than a LAN
  pairing in practice.

## What changed

- Primary flow is now **Pair a phone** → QR → same confirmation code on both
  screens → **They match / They do not match** → **Phone connected**.
- IPv4 address selection, adapter labels, virtual-adapter warning, relay and
  manual invitation live under **Advanced connection settings** (collapsed).
- The panel reads `calls_pairing_status` on mount so a saved pairing is shown
  as connected after a restart.
- Errors are mapped to short actionable text in `pairingText.ts` (expired,
  rejected, closed, firewall, unreachable, malformed, relay unavailable),
  with raw text capped at 240 characters and no stack traces.
- A status line explains that local pairing is same-network only and that a
  relay is something the operator must provide.
- Timer and event listener are cleaned up; cancelling or leaving the panel
  cancels the invitation.

## Residual risks

- The QR necessarily contains the one-time code, room and LAN address. That is
  the invitation secret; the UI says not to screenshot or share it. It is
  short-lived and single-use, but screen capture or a shoulder-surfer can
  still use it during its window.
- Pairing and secure storage are Windows-only; other platforms report that
  pairing is unsupported rather than pretending.
- The relay path is implemented but not exercised by CI against a real relay;
  do not describe internet pairing as supported.
- Router client isolation, Windows Firewall and multiple adapters remain
  environment problems. The UI can explain them; it cannot fix them.
- Manual APK verification is required for the full flow (see
  `docs/manual-tests.md`).
