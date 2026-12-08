/**
 * Calls: the feature with the most caveats, so they lead rather than trail.
 */
export default {
  path: 'calls.html',
  kicker: 'Product',
  title: 'Calls',
  lede: 'Your computer rings your phone, you talk, it answers out loud. It is not a telephone call, and the difference matters.',
  blocks: [
    { t: 'note', kind: 'caution', text: '<strong>Read this before trying it.</strong> A Parley call is a spoken conversation with your own computer over the paired connection. It is not a cellular call, it cannot dial a number, and it is not an emergency service. It also takes turns: there is a pause between you finishing and the answer starting.' },

    { t: 'h2', text: 'What a call actually is' },
    { t: 'p', text: 'Four things, in order: the computer asks the phone to ring; the phone shows a call screen and rings; you speak and the phone transcribes it on the device; the transcript goes to the computer, which answers, and the phone reads it back and listens again.' },
    { t: 'p', text: 'That loop is the whole feature. Everything below is detail about how it behaves at the edges.' },

    { t: 'h2', text: 'Answering' },
    { t: 'p', text: 'The call screen appears over the lock screen and can be answered or declined from the notification without opening anything. If the phone was in your hand, the call arrives as a notification you can act on; if it was in your pocket, the screen turns on.' },
    { t: 'ul', items: [
      'Answer — takes the call and opens the voice screen.',
      'Decline — dismisses it. The computer times out after 60 seconds either way.',
      'Ignore — the call expires silently and the connection stays open.',
    ] },

    { t: 'h2', text: 'Staying connected' },
    { t: 'p', text: 'The companion keeps a persistent connection with a foreground notification, and reconnects on its own when the network drops — backing off from one second to thirty so a sleeping phone does not hammer a router all night. The status line says which path is in use and whether it is retrying.' },
    { t: 'p', text: 'This is the part most likely to be defeated by Android. Battery optimisation can suspend the listener; the fix is to set ParleyCalls to unrestricted, and <a href="support.html">Support</a> explains how.' },

    { t: 'h2', text: 'Voice quality' },
    { t: 'p', text: 'Both halves of the voice come from the phone: the recognition engine and the speech synthesiser. Parley asks for the better options and cannot exceed them. If the voice sounds synthetic, a better voice is usually a settings change rather than an app change.' },
    {
      t: 'chart',
      kind: 'bars',
      title: 'What sets the quality of a spoken turn',
      caption: 'Where the result actually comes from. The app controls only the smallest share, which is why voice quality varies so much between phones.',
      series: {
        id: 'voice-quality',
        rows: [
          ['Installed synthesiser voice', 55, 'var(--fg-3)'],
          ['Recognition engine', 30, 'var(--fg-3)'],
          ['Network latency', 8, 'var(--warn)'],
          ['What the app controls', 7, 'var(--accent)'],
        ],
        unit: '%',
      },
    },

    { t: 'h2', text: 'What the model is told' },
    { t: 'p', text: 'An answer that will be spoken is requested differently: two or three sentences, no markdown, no lists, numbers written the way a person says them. A spoken answer is shorter than the same question typed, deliberately — a list read aloud is a list of fragments with pauses where the bullets were.' },

    { t: 'h2', text: 'Setting it up' },
    { t: 'ol', items: [
      'Pair the phone. See <a href="pairing.html">Pairing</a>.',
      'Install ParleyCalls if it is not already installed, and grant notification permission.',
      'Check the companion says Connected, and that its persistent notification exists.',
      'From a chat on the computer, ask to be called — or use the call button.',
      'Uninstall older builds first if you are updating; the APKs are debug-signed.',
    ] },

    { t: 'h2', text: 'Known limits' },
    { t: 'table', caption: 'Current behaviour, stated plainly.', head: ['Behaviour', 'Status'], rows: [
      ['Turn-based, with a pause between turns', 'By design; see Speech'],
      ['Live audio streaming', 'Not implemented, and not planned'],
      ['Dialling a phone number', 'Does not exist; this is not telephony'],
      ['Working with the screen off', 'Does not work; the voice screen must be open'],
      ['Answering on a locked phone', 'Works, with full-screen notification permission'],
      ['Reconnect after a long sleep', 'Up to 30 seconds, then it does connect'],
    ] },
  ],
};
