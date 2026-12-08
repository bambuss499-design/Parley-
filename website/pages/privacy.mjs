/**
 * Privacy: what actually leaves the machine, and when.
 */
export default {
  path: 'privacy.html',
  kicker: 'How it works',
  title: 'Privacy',
  lede: 'Local is local. Cloud is a request to a provider you chose. There is no third category.',
  blocks: [
    { t: 'h2', text: 'The short version' },
    { t: 'table', caption: 'Every network request the app can make.', head: ['Request', 'Leaves the machine', 'Can be avoided'], rows: [
      ['Local model inference', 'Nothing', 'Always — it is local'],
      ['Cloud provider call', 'Your messages, to that provider', 'Use a local model'],
      ['Phone pairing', 'Encrypted frames over LAN or your relay', 'Do not pair a phone'],
      ['Update check', 'A version request', 'Block it; the app works'],
      ['Relay traffic', 'Encrypted frames, via a relay you run', 'Same Wi-Fi only'],
    ] },
    { t: 'note', kind: 'ok', text: 'There is no analytics, no crash reporting, no telemetry and no account. There is no Parley server to send anything to.' },

    { t: 'h2', text: 'Local inference' },
    { t: 'p', text: 'A local model runs in the same process tree as the app, on your hardware. Your prompt, the answer, and the reasoning stream never touch a socket. The only file I/O is the model file and the connected folder.' },
    { t: 'p', text: 'This is the whole reason the app exists, and it is the one claim that is entirely under the app\'s control rather than a provider\'s.' },

    { t: 'h2', text: 'Cloud providers' },
    { t: 'p', text: 'When you use a provider key, your message goes to that provider under your account, subject to their retention policy. The app tells you which provider before you send, and shows the model name in the transcript so a chat that moved providers is not a guess.' },
    { t: 'ul', items: [
      'The key is stored locally and sent only to its own provider.',
      'No request is routed through a Parley service, because there is not one.',
      'Images and attachments are sent as content, which means a provider that keeps prompts keeps them too.',
    ] },

    { t: 'h2', text: 'The phone link' },
    { t: 'p', text: 'Frames are encrypted before they reach the transport, so the LAN listener and the relay both carry ciphertext. What a relay learns is that two endpoints connected and roughly how much data moved — not what was said.' },
    { t: 'p', text: 'A paired phone can read the chats you open to it. That is the cost of the feature, and it is why pairing deserves the fingerprint check it describes.' },

    { t: 'h2', text: 'Speech' },
    { t: 'p', text: 'Speech recognition and synthesis run through the platform engines on the phone. Most devices now do both on-device; some still send audio to the vendor\'s server. The app asks for on-device recognition when it is available, and says which it got on the call screen.' },
    { t: 'note', kind: 'caution', text: 'On a phone whose recogniser is cloud-backed, your spoken audio goes to that vendor. Parley cannot change that; the device settings can.' },

    { t: 'h2', text: 'What is stored on disk' },
    { t: 'ul', items: [
      'Chats and messages, in a local database.',
      'Provider keys, encrypted with the OS credential store where it exists.',
      'The pairing secret, in the platform key store.',
      'Settings, including the connected folder path.',
    ] },
  ],
};
