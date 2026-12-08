/**
 * The threat model, stated rather than implied.
 */
export default {
  path: 'security.html',
  kicker: 'Reference',
  title: 'Security',
  lede: 'What is protected, what is not, and who the protection is actually against.',
  blocks: [
    { t: 'note', text: 'This page describes the design. It is not an audit, and no third party has reviewed the pairing implementation.' },

    { t: 'h2', text: 'The pairing' },
    { t: 'p', text: 'Pairing establishes a shared key between one computer and one phone, using a password-authenticated key exchange over the room id. A short code proves intent, and a fingerprint is shown on both screens so the two humans can confirm they are looking at each other.' },
    { t: 'ul', items: [
      'The room id is 32 bytes and is never sent in the clear to the relay; the relay routes by an identifier derived from it.',
      'The exchange is PAKE-based, which means an eavesdropper cannot mount an offline dictionary attack on the code.',
      'The long-term secret is 32 bytes, stored in the platform key store on Android and in the OS credential store on Windows.',
    ] },
    { t: 'note', kind: 'caution', text: '<strong>The code is eight characters.</strong> Its whole job is to bind the exchange to a human decision. The fingerprint comparison is the real check, and skipping it removes most of the value of pairing.' },

    { t: 'h2', text: 'What the phone can see' },
    { t: 'p', text: 'A paired phone can list the chats you open to it and read their contents. This is deliberate — it is what makes a voice call possible — and it means a stolen, unlocked phone with ParleyCalls installed can read the chats that were shared with it.' },
    { t: 'p', text: 'Unpairing removes the key from both ends. Remotely revoking a lost phone is not implemented; unpair on the computer and the phone can no longer complete the handshake, but it may still hold cached messages on disk.' },

    { t: 'h2', text: 'What the relay can see' },
    { t: 'p', text: 'A relay forwards encrypted frames and learns only that two endpoints are talking. If you run your own relay, that is you. If you use someone else\'s, they see connection metadata — timing, sizes, addresses — and not content.' },

    { t: 'h2', text: 'Model providers' },
    { t: 'p', text: 'Your key is stored locally, encrypted with the OS credentials where available, and sent only to the provider it belongs to. There is no Parley server in the path; the app talks to the provider directly.' },
    { t: 'p', text: 'What a provider then does with your messages is governed by their terms, not this page.' },

    { t: 'h2', text: 'Agent turns' },
    { t: 'p', text: 'An agent can run commands and write files inside the connected folder. It cannot write outside it, and the workspace mode decides whether writes are allowed at all. Commands are still a real capability: an agent that is asked to delete something will try.' },
    { t: 'note', kind: 'caution', text: 'Read-only mode exists and should be the default for a chat you do not trust. An agent with write access to a folder containing your keys will eventually be asked to "clean up".' },

    { t: 'h2', text: 'Known gaps' },
    { t: 'ul', items: [
      'No remote revocation for a lost phone.',
      'No certificate pinning on the relay path; it relies on the browser library\'s TLS.',
      'The Windows credential store path has not been exercised on every supported Windows version.',
      'No audit, and no fuzzing of the frame parser beyond size bounds.',
    ] },
  ],
};
