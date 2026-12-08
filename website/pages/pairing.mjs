/**
 * Pairing explained at the level of what the person does and what protects them.
 */
export default {
  path: 'pairing.html',
  kicker: 'How it works',
  title: 'Pairing',
  lede: 'One code, one room, one fingerprint. What each does, and which one is actually doing the work.',
  blocks: [
    { t: 'h2', text: 'What you do' },
    { t: 'ol', items: [
      'On the computer, open the calls panel and generate an invitation. A QR code and an eight-character code appear.',
      'On the phone, scan the QR code — it carries the code, the room and the address. Typing those by hand is possible and is the fallback.',
      'Both screens show a fingerprint. Compare them. If they differ, something is impersonating one end; stop.',
      'Approve on both. The key is stored and the connection becomes usable.',
    ] },
    { t: 'note', kind: 'caution', text: '<strong>The fingerprint is the security check.</strong> The code proves somebody intended to pair; the fingerprint proves you are pairing with the machine in front of you. Comparing it is the one step a person must not skip.' },

    { t: 'h2', text: 'What each part is' },
    { t: 'table', caption: 'The three values, and which one is secret.', head: ['Value', 'What it is', 'Secret?'], rows: [
      ['Code', 'Eight characters proving intent', 'Briefly; it is not stored'],
      ['Room', '32 bytes identifying the connection', 'Yes; never sent to the relay in the clear'],
      ['Fingerprint', 'A short digest both ends derive', 'No — but it must match'],
    ] },

    { t: 'h2', text: 'Why it survives a restart' },
    { t: 'p', text: 'Pairing produces a 32-byte secret. Both ends store it in the platform key store and use it to authenticate every later connection, which is why you pair once rather than every time.' },
    { t: 'p', text: 'A reconnect re-authenticates but does not re-pair: the same handshake proves both sides still hold the secret, and a failure there means the secret is gone or someone else is answering.' },

    { t: 'h2', text: 'When to unpair' },
    { t: 'ul', items: [
      'You no longer have the phone. Unpair on the computer; the phone cannot complete a handshake without the secret, though it may still hold cached messages.',
      'You reinstalled the phone app. The key store does not survive a reinstall.',
      'The fingerprint ever mismatched. That is not a warning; it is a stop.',
    ] },

    { t: 'h2', text: 'What can go wrong' },
    { t: 'table', caption: 'The failures worth knowing before they happen.', head: ['Symptom', 'Cause', 'Fix'], rows: [
      ['"Cannot reach the computer"', 'Wrong address, firewall, or a VPN on either end', 'Use the Wi-Fi address; allow the app on private networks'],
      ['Connected, then fails', 'The other end restarted between handshake steps', 'Generate a fresh invitation'],
      ['Pairing works, calls do not', 'The listener is not running on the phone', 'Check the persistent notification'],
      ['Fingerprint mismatch', 'Something is in the middle, or a stale invitation', 'Stop. Generate a new invitation on the computer'],
    ] },
  ],
};
