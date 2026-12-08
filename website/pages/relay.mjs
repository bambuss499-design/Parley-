/**
 * The relay, and when you need one.
 */
export default {
  path: 'relay.html',
  kicker: 'How it works',
  title: 'Relay',
  lede: 'When the computer and the phone are not on the same network, something has to carry the frames. This is what that something does, and what it costs.',
  blocks: [
    { t: 'h2', text: 'Do you need one?' },
    { t: 'p', text: 'If the phone and the computer are on the same Wi-Fi, no. The direct path is used, it is faster, and nothing leaves your network.' },
    { t: 'p', text: 'You need a relay when they are apart: phone on mobile data, computer at home. The direct path cannot work there without opening a port on your router, and this project is not going to ask you to do that.' },

    { t: 'h2', text: 'What it does' },
    { t: 'p', text: 'A relay is a small WebSocket server that pairs two connections by room and forwards frames between them. It does not decrypt, and it cannot — the frames are already encrypted by the time they reach it.' },
    { t: 'table', caption: 'What the relay can and cannot see.', head: ['Visible to the relay', 'Not visible'], rows: [
      ['That two endpoints connected', 'Message contents'],
      ['Frame sizes and timing', 'Chat titles'],
      ['Client addresses', 'Anything about the model or provider'],
    ] },

    { t: 'h2', text: 'Running your own' },
    { t: 'p', text: 'The relay ships in the repository and is a single binary. Put it behind TLS — the phone will only talk to an <code>https</code> relay — and point both ends at it in settings.' },
    { t: 'code', text: `# both ends, same URL
https://relay.example.com` },
    { t: 'note', text: 'The app refuses a relay URL with credentials, a query string or a fragment in it. That is deliberate: those are the parts that leak into logs.' },

    { t: 'h2', text: 'How falling back works' },
    { t: 'p', text: 'When a direct connection fails or dies, the phone tries the relay on the same attempt. This is why a call sometimes connects more slowly than expected rather than failing: it tried the LAN, timed out, and is now going the long way.' },
    { t: 'p', text: 'The status line says which path is in use — "over LAN" or "through relay" — so you can tell them apart.' },

    { t: 'h2', text: 'The honest caveats' },
    { t: 'ul', items: [
      'A relay you do not operate is a third party that learns you are talking to your computer, and when.',
      'Relaying adds latency: two hops instead of one, usually somewhere between 40 and 200 ms depending on distance.',
      'The relay does not queue. If the phone disconnects, frames in flight are lost, and the handshake starts again.',
      'There is no relay operated by this project. You run it, or you do not have one.',
    ] },
  ],
};
