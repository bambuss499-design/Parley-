/**
 * Known broken things. A status page that only lists successes is marketing.
 */
export default {
  path: 'status.html',
  kicker: 'Reference',
  title: 'Status',
  lede: 'What is known to be broken right now, so it is not a surprise later.',
  blocks: [
    { t: 'note', kind: 'caution', text: 'This is a work-in-progress application. The list below is what is known; it is not a complete list of what is wrong.' },

    { t: 'h2', text: 'Known problems' },
    { t: 'table', caption: 'Current known issues, most impactful first.', head: ['Area', 'Problem', 'Workaround'], rows: [
      ['Calls', 'Turn-based, not live audio: there is a clear pause between speaking and hearing the answer', 'None; it is a design limit of on-device speech'],
      ['Calls', 'Reconnect after a long sleep can take up to 30 seconds', 'Open the app; it reconnects immediately on foreground'],
      ['Calls', 'Declining from the notification does not tell the computer', 'The call times out after 60 seconds either way'],
      ['Android', 'Debug-signed builds cannot install over an older one', 'Uninstall first'],
      ['Android', 'The companion needs notification permission or it cannot ring', 'Granted on first launch in current builds'],
      ['Desktop', 'First token after loading a large model can take 10 seconds or more', 'Use a smaller model, or keep it warm'],
      ['Desktop', 'A provider refusal is not retried with a fallback', 'Retry manually'],
    ] },

    { t: 'h2', text: 'Verification honesty' },
    { t: 'p', text: 'CI compiles the Rust, compiles both Android apps, runs the relay and crypto suites, and builds the installer. What CI cannot do is hold a phone. <strong>Nothing in the voice path has been verified on physical hardware by an automated test</strong> — only by hand, on one device.' },
    { t: 'p', text: 'So: if a call does not work on your phone, the most likely explanation is a real bug in code that was never tested on hardware like yours, not something you did wrong.' },

    { t: 'h2', text: 'Recently fixed' },
    { t: 'ul', items: [
      'The assistant refusing to call after pairing (studio-paper-10).',
      'The launcher icon rendering as a dark square (studio-paper-10).',
      'Answers never reaching the phone at the end of a spoken turn (studio-paper-9).',
      'Answering a call from the lock screen losing the conversation (studio-paper-9).',
      'The companion stopping its listener on the first dropped connection (studio-paper-10).',
    ] },

    { t: 'h2', text: 'Not planned' },
    { t: 'p', text: 'Being explicit about these saves everyone time: real-time audio calling, cellular dialling, a hosted sync service, multi-user collaboration, and anything that requires a server the project has to operate.' },
  ],
};
