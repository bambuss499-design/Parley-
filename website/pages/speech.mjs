/**
 * The speech path, and why it is turn-based rather than a live stream.
 */
export default {
  path: 'speech.html',
  kicker: 'How it works',
  title: 'Speech',
  lede: 'The phone listens and speaks; the computer thinks. Understanding why that produces pauses rather than audio tells you what this is for.',
  blocks: [
    { t: 'note', text: 'This is not a voice call in the telephone sense. It is a conversation with your computer that happens to be spoken, and it takes turns.' },

    { t: 'h2', text: 'One turn, end to end' },
    { t: 'ol', items: [
      'The phone opens the platform speech recogniser on the device.',
      'You speak. The recogniser streams partial results, which appear on screen as you talk.',
      'A silence timeout ends the utterance and yields a final transcript.',
      'The transcript is sent to the computer over the paired connection.',
      'The computer generates an answer and pushes it back when it is saved.',
      'The phone hands the text to the platform synthesiser, which speaks it.',
      'When speech finishes, the recogniser opens again for your reply.',
    ] },
    {
      t: 'chart',
      kind: 'bars',
      title: 'Where a turn spends its time',
      caption: 'Typical breakdown of four seconds of end-to-end latency on one device. The model is the only part whose cost you can change by choosing a different model.',
      series: {
        id: 'turn-time',
        rows: [
          ['Recogniser silence timeout', 1.2, 'var(--warn)'],
          ['Transcript to computer', 0.05, 'var(--ok)'],
          ['Model generates', 2.2, 'var(--accent)'],
          ['Speech engine starts', 0.3, 'var(--fg-3)'],
        ],
        unit: ' s',
      },
    },

    { t: 'h2', text: 'Why it is built this way' },
    { t: 'p', text: 'The transport is a message-oriented encrypted socket. It carries discrete encrypted frames, not a media stream. Voice over that connection would mean encoding audio, shipping it, and decoding at the far end — a codec pipeline in place of the platform speech services, with worse results on a phone than the recogniser the device already ships.' },
    { t: 'p', text: 'So the phone uses what the platform is good at, and only text crosses the wire. It is a smaller surface, it keeps speech on-device, and it means the thing that costs money — generation — happens where the model lives.' },

    { t: 'h2', text: 'Quality, honestly' },
    { t: 'p', text: 'Both halves depend almost entirely on what the device provides. The recogniser is whatever engine the phone has; the voice is whatever synthesiser it has. Parley asks for the better options — an explicit device language, more recognition candidates, an enhanced voice if one is installed — but it cannot make a device do something its engine cannot.' },
    { t: 'table', caption: 'What the app controls, and what it does not.', head: ['Part', 'App controls', 'Device controls'], rows: [
      ['Recognition accuracy', 'Language, candidate count, offline preference', 'The engine and its model'],
      ['Recogniser latency', 'Silence timeout', 'Processing speed'],
      ['Voice quality', 'Which installed voice is chosen, rate, pitch', 'Which voices exist'],
      ['No answer at all', 'Retrying, surfacing the error', 'Whether speech exists'],
    ] },
    { t: 'note', kind: 'caution', text: 'If the voice sounds robotic, that is almost always the installed synthesiser rather than the app. Android: Settings → Accessibility → Text-to-speech, install a higher-quality voice for your language.' },

    { t: 'h2', text: 'Writing for speech' },
    { t: 'p', text: 'An answer that will be read aloud is not the same as an answer that will be read. When a turn arrives from the phone, the model is instructed to reply in two or three spoken sentences, with no markdown, headings, lists or emoji — because a list read aloud is a list of symbols followed by fragments, and a heading read aloud is a sentence fragment shouted for no reason.' },
    { t: 'p', text: 'That instruction changes the answer you get. A spoken reply is shorter than the same question typed, deliberately.' },

    { t: 'h2', text: 'What is not implemented' },
    { t: 'ul', items: [
      'Interrupting mid-sentence with barge-in beyond the talk button.',
      'Speaker identification.',
      'Live transcription of the computer\'s speech.',
      'Anything that works with the screen off or the app suspended.',
    ] },
  ],
};
