/**
 * About: why this exists, without a founding myth.
 */
export default {
  path: 'about.html',
  kicker: 'More',
  title: 'About',
  lede: 'A workspace for models that already exist, built because every alternative wanted an account.',
  blocks: [
    { t: 'h2', text: 'The premise' },
    { t: 'p', text: 'There are two ways to use a good model. You can rent one from a company that watches what you type, or you can run one on hardware you already own and get something slightly worse that you fully control. Parley is for the second case, without pretending the first does not exist.' },
    { t: 'p', text: 'It is one application that talks to either, with the same chat, the same folder, the same personalities. Switching from a local model to a cloud one should change the quality of the answer and nothing else.' },

    { t: 'h2', text: 'The constraint that shaped it' },
    { t: 'p', text: 'No server. Not a login server, not a sync server, not an analytics endpoint. Everything the app needs either runs on the machine or is a provider you already have an account with.' },
    { t: 'p', text: 'That single rule removed a lot: no account recovery, no cross-device sync, no hosted relay, no usage dashboard. Every one of those is a feature people want, and every one would have needed something to operate. The phone pairing exists because a phone is the counterexample worth making an exception for — and it is paired directly, not through a service.' },

    { t: 'h2', text: 'What it is not' },
    { t: 'ul', items: [
      'Not a wrapper around one company\'s API. The provider list is the point.',
      'Not a coding agent first. It is a workspace that can act; the code is one thing it is good at.',
      'Not finished. <a href="status.html">Status</a> is the honest list.',
      'Not a $20 per month subscription. It is an installer.',
    ] },

    { t: 'h2', text: 'The interface' },
    { t: 'p', text: 'The visual direction is paper and ink: a warm neutral ground, one clay accent, and as little chrome as the interface can get away with. It began as a reaction to the default look of every AI tool — dark blue, glowing borders, a gradient behind the heading — and turned into a small design system with four named themes.' },
    { t: 'p', text: 'The site follows the same rules. One accent, no ornamental shadows, tabular numerals, and charts that plot real measurements with a stated baseline rather than decorative sparklines.' },

    { t: 'h2', text: 'How it is built' },
    { t: 'p', text: 'Rust core, Tauri shell, a web view for the interface, and two Kotlin apps. The decisions are written down in <a href="architecture.html">Architecture</a> because the reasons are more useful than the stack.' },

    { t: 'h2', text: 'If you find something wrong' },
    { t: 'p', text: 'Open an issue. The most useful report is one that says what you did, what happened, and which build — especially for anything involving a phone, because that path gets the least automated verification.' },
  ],
};
