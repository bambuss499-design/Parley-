/**
 * Every dependency that matters, with its licence. Kept accurate because a
 * credits page that guesses is worse than none.
 */
export default {
  path: 'credits.html',
  kicker: 'More',
  title: 'Credits',
  lede: 'The work this is built on. Licences are the ones each project publishes; if one is wrong here, it is a mistake worth reporting.',
  blocks: [
    { t: 'note', text: 'Parley is assembled from other people\'s work. The application code is the small part.' },

    { t: 'h2', text: 'The model runtime' },
    { t: 'table', caption: 'Nothing in this product answers a question without these.', head: ['Project', 'What it does', 'Licence'], rows: [
      ['llama.cpp', 'Local GGUF inference', 'MIT'],
      ['ggml', 'The tensor library under llama.cpp', 'MIT'],
      ['Tauri', 'Desktop shell and web view bridge', 'MIT / Apache-2.0'],
      ['Rust', 'The desktop core', 'MIT / Apache-2.0'],
    ] },

    { t: 'h2', text: 'Android' },
    { t: 'table', caption: 'Both apps.', head: ['Project', 'What it does', 'Licence'], rows: [
      ['Kotlin', 'The language both apps are written in', 'Apache-2.0'],
      ['Jetpack Compose', 'The UI toolkit', 'Apache-2.0'],
      ['OkHttp', 'The WebSocket transport', 'Apache-2.0'],
      ['ZXing', 'QR scanning for pairing', 'Apache-2.0'],
      ['AndroidX', 'Platform support libraries', 'Apache-2.0'],
    ] },

    { t: 'h2', text: 'The connection' },
    { t: 'table', caption: 'The pairing uses a password-authenticated key exchange.', head: ['Project', 'What it does', 'Licence'], rows: [
      ['SPAKE2 reference', 'The PAKE construction behind pairing', 'MIT'],
      ['ring', 'Cryptographic primitives in Rust', 'ISC-style'],
      ['rustls', 'TLS for the relay path', 'MIT / Apache-2.0'],
    ] },

    { t: 'h2', text: 'Typefaces' },
    { t: 'p', text: 'The site and the app use two families, both bundled rather than fetched from a third party, so opening the app never makes a request to a font host.' },
    { t: 'table', caption: 'Fonts, with the licence text shipped alongside.', head: ['Family', 'Used for', 'Licence'], rows: [
      ['Bricolage Grotesque', 'Headings', 'SIL Open Font License 1.1'],
      ['Geist', 'Body text', 'SIL Open Font License 1.1'],
      ['Geist Mono', 'Code, labels, numerals', 'SIL Open Font License 1.1'],
    ] },

    { t: 'h2', text: 'Influences worth naming' },
    { t: 'p', text: 'The interface audit behind this site follows the <em>unslop</em> skill by Damir Sokolovsky (CC BY 4.0), which is the clearest written account of what makes an interface look generated rather than designed. Several rules in the build — no gradients, no ornamental glows, no pill-shaped everything, one accent, tabular numerals — come directly from it.' },
    { t: 'p', text: 'The paper-and-ink palette began as an attempt to avoid the default dark-blue-on-dark-grey that every AI tool ships with. It is not borrowed from anywhere, but it is not original either; it is a warm neutral and a single clay accent, which is a very old idea.' },

    { t: 'h2', text: 'Reporting a licence problem' },
    { t: 'p', text: 'If something here is attributed wrongly or a licence is missing from the shipped archive, that is a real problem and not a formality. Open an issue on the repository.' },
  ],
};
