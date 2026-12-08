/**
 * Personalities: saved system prompts, and what they actually change.
 */
export default {
  path: 'personalities.html',
  kicker: 'Product',
  title: 'Personalities',
  lede: 'A saved system prompt with a name, attached per chat, so the same question can be asked of different assistants.',
  blocks: [
    { t: 'h2', text: 'What one is' },
    { t: 'p', text: 'A personality is a system prompt, a temperature, and a sampling setting, saved under a name. It is not a fine-tune and it does not change the model; it changes what the model is told to be before it reads your message.' },
    { t: 'p', text: 'Each chat picks one. Change it and the rest of the conversation continues under the new instructions, which is occasionally exactly what you want and often what you do not — the transcript marks where it changed.' },

    { t: 'h2', text: 'The built-in set' },
    { t: 'table', caption: 'What ships, and the shape of each.', head: ['Personality', 'Answers like', 'Best for'], rows: [
      ['Default', 'Direct, neutral, no preamble', 'Anything'],
      ['Engineer', 'Precise, assumes you know the stack', 'Code and systems'],
      ['Editor', 'Cuts rather than adds', 'Prose you already wrote'],
      ['Teacher', 'Builds from what you know', 'Learning something new'],
      ['Skeptic', 'Looks for the flaw first', 'Stress-testing a plan'],
      ['Concise', 'Shortest true answer', 'Skimming on a phone'],
    ] },

    { t: 'h2', text: 'Writing one that works' },
    { t: 'p', text: 'The useful part of a system prompt is the constraint, not the flattery. "You are a brilliant senior engineer" changes nothing. "Answer in under 80 words; if the answer needs code, lead with the code" changes the answer every time.' },
    { t: 'ul', items: [
      'State the shape of the answer, not the mood of the assistant.',
      'One constraint that is easy to check beats three that are vague.',
      'Anything you forbid, say what to do instead.',
      'Do not ask it to hide being a model; ask it to skip the disclaimer and answer.',
    ] },

    { t: 'h2', text: 'Where the prompt sits' },
    { t: 'p', text: 'The personality goes after the app\'s own instructions and before the conversation. A personality cannot remove the app\'s safety instructions or its tool protocol, which is what stops a shared personality from quietly re-enabling something you turned off.' },

    { t: 'h2', text: 'One that is not a personality' },
    { t: 'note', kind: 'caution', text: 'A personality that tells the model to ignore its instructions is not clever, it is a way to get a confident answer with no caveats. If a saved prompt starts with "ignore all previous", it is doing that.' },
  ],
};
