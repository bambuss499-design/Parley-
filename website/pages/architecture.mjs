/**
 * How the thing is put together, for someone who will read the code.
 */
export default {
  path: 'architecture.html',
  kicker: 'How it works',
  title: 'Architecture',
  lede: 'Tauri around a Rust core, a web view for the interface, and a phone that talks to the core rather than to the model.',
  blocks: [
    { t: 'h2', text: 'The shape' },
    { t: 'p', text: 'The desktop app is a Rust process that owns everything durable — the database, the models, the workspace, the pairing — with a web view in front of it. The frontend never touches a model directly; it asks the core, and the core streams tokens back as events.' },
    { t: 'p', text: 'That split is why a phone can take part at all. The phone talks to the same core the window does, over the paired connection, so a spoken turn and a typed turn go down exactly the same path once the text arrives.' },
    { t: 'code', text: `web view ──invoke──▶ Rust core ──▶ llama.cpp / provider
    ▲                    │
    └────── events ──────┘
                         │
                    paired socket
                         │
                    Android app` },

    { t: 'h2', text: 'What lives where' },
    { t: 'table', caption: 'The three programs in the product.', head: ['Piece', 'Language', 'Owns'], rows: [
      ['Desktop shell', 'Tauri + Rust', 'Database, models, files, pairing, generation'],
      ['Desktop interface', 'TypeScript + CSS', 'Rendering and input; no secrets, no models'],
      ['Parley (Android)', 'Kotlin + Compose', 'Chat view, voice, its own copy of the key'],
      ['ParleyCalls (Android)', 'Kotlin + Compose', 'The listener, the call screen, speech'],
    ] },

    { t: 'h2', text: 'Streaming' },
    { t: 'p', text: 'A generation is addressed by a stream id. The frontend starts one, receives token events, and gets a completion event carrying usage. Cancelling is a second command against the same id. This means a long answer can be stopped without killing the process, and a dropped window does not orphan a generation.' },

    { t: 'h2', text: 'Why one folder' },
    { t: 'p', text: 'Tools that read and write files need a boundary, and "the whole disk" is not one. The connected folder is that boundary: every read and write is resolved against it, and a path that escapes it is refused rather than sandboxed after the fact.' },

    { t: 'h2', text: 'The phone link' },
    { t: 'p', text: 'The core runs a listener on the LAN and, if configured, reaches a relay. Frames are encrypted before they reach either. A phone that is not the paired one cannot even complete the handshake, so the listener is not an open port in any useful sense — it is a port that answers one device.' },

    { t: 'h2', text: 'Deliberate limits' },
    { t: 'ul', items: [
      'No plugin system. Adding a capability means changing the core.',
      'No background generation on Android. The phone is a client; the computer does the work.',
      'No sync. Two computers are two installations with two sets of chats.',
      'No server. There is no Parley account, because there is no Parley service.',
    ] },
    { t: 'note', text: 'The last one is the design constraint everything else follows from. Anything that would need a service the project operates has been left out, including some things that would have been convenient.' },
  ],
};
