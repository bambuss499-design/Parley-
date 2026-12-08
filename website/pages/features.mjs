/**
 * Features, stated as capabilities rather than benefits.
 */
export default {
  path: 'features.html',
  kicker: 'Product',
  title: 'Features',
  lede: 'What the app does today, with the limits of each stated in the same breath.',
  blocks: [
    { t: 'h2', text: 'Models' },
    { t: 'ul', items: [
      '<strong>Local GGUF.</strong> Load a model file from disk and run it on your own hardware. Memory is the constraint, not the CPU.',
      '<strong>Your own provider keys.</strong> The providers on <a href="providers.html">Models</a>, each with a key stored locally.',
      '<strong>Streaming answers.</strong> Tokens appear as they are generated, and a generation can be stopped without losing the partial answer.',
      '<strong>Thinking models.</strong> A separate reasoning stream, shown collapsed so it does not bury the answer.',
    ] },

    { t: 'h2', text: 'The workspace' },
    { t: 'ul', items: [
      '<strong>One connected folder.</strong> Every read and write resolves against it, and a path that escapes it is refused.',
      '<strong>Diff-before-write.</strong> You see what will change before it changes.',
      '<strong>Read-only mode.</strong> Writes refused outright, enforced in the core rather than hidden in the interface.',
      '<strong>Attachments.</strong> Files go into the conversation as content, not as a link the model cannot follow.',
    ] },

    { t: 'h2', text: 'Chats' },
    { t: 'ul', items: [
      'Saved on disk, searchable, with a title the model can suggest and you can override.',
      'Per-chat personality, so the same question can be asked of different assistants.',
      'Long conversations are summarised rather than truncated, so the beginning is not silently dropped.',
    ] },

    { t: 'h2', text: 'The phone' },
    { t: 'ul', items: [
      '<strong>Chat from your phone.</strong> The paired app lists the chats you have opened to it and can send messages into them.',
      '<strong>Calls.</strong> The computer rings the phone; you speak; the phone reads the answer back. See <a href="calls.html">Calls</a>.',
      '<strong>Background listening.</strong> A persistent connection so a call can arrive when the app is closed, with automatic reconnection.',
      '<strong>Autopilot control.</strong> Start, pause and stop a long agent run from the phone.',
    ] },

    { t: 'h2', text: 'Agents' },
    { t: 'ul', items: [
      'Tool requests parsed from the model\'s reply, with no provider-specific function-calling API required.',
      'Autopilot with turn, time and consecutive-error limits, enforced in the core.',
      'Shell commands shown in the transcript as they run, with their output.',
    ] },

    { t: 'h2', text: 'Interface' },
    { t: 'ul', items: [
      'Four themes, each with a real palette rather than an inverted filter.',
      'Every surface respects the system reduced-motion setting.',
      'Keyboard-first: the composer takes focus, and the transcript is reachable without a mouse.',
    ] },

    { t: 'h2', text: 'Deliberately missing' },
    { t: 'table', caption: 'Things that are absent, and why.', head: ['Not included', 'Why'], rows: [
      ['Account or sync', 'There is no server to hold either'],
      ['Team collaboration', 'Would need exactly the account system above'],
      ['Telephone calling', 'The phone link is data, not a phone network'],
      ['Plugin marketplace', 'A capability is a core change, on purpose'],
    ] },
  ],
};
