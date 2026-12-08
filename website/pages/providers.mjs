/**
 * Providers: local, and the cloud ones with your own key.
 */
export default {
  path: 'providers.html',
  kicker: 'Product',
  title: 'Models',
  lede: 'Run one on your own hardware, or bring a key to one you already pay for. The chat is the same either way.',
  blocks: [
    { t: 'h2', text: 'Local, through llama.cpp' },
    { t: 'p', text: 'Any GGUF file the runtime supports. The app does not download models for you, because a download is a network request with an opinion about where models come from; you point it at a file you already have.' },
    { t: 'p', text: 'The trade is honest: a local model is slower and generally weaker than the best hosted one, and it is the only option where nothing leaves the machine.' },

    { t: 'h2', text: 'Cloud, with your own key' },
    { t: 'p', text: 'Each provider below needs its own key, entered in the app and stored locally. There is no Parley account in the middle; the request goes from your computer to the provider.' },
    { t: 'table', caption: 'What is supported, and what each is for.', head: ['Provider', 'What it is good for', 'Key needed'], rows: [
      ['Arena router', 'One endpoint, several models, no per-token price', 'Yes, an Arena key'],
      ['Anthropic', 'Long reasoning and careful writing', 'Yes'],
      ['OpenAI', 'Broad capability, wide model range', 'Yes'],
      ['Google', 'Long context, strong at documents', 'Yes'],
      ['xAI', 'Fast responses, current information', 'Yes'],
      ['Groq', 'Very low latency on open models', 'Yes'],
      ['OpenRouter', 'One key for many providers', 'Yes'],
    ] },
    { t: 'note', text: 'A key is stored encrypted where the OS provides a store for it, and is sent only to the provider it belongs to. Nothing is proxied through a server operated by this project, because none exists.' },

    { t: 'h2', text: 'Choosing' },
    { t: 'p', text: 'If privacy is the deciding factor, run locally. If quality is, use the best model you have access to. If cost is, local is free after the hardware, and the free tiers of hosted providers change often enough that any table here would be wrong within months.' },

    { t: 'h2', text: 'Switching models mid-chat' },
    { t: 'p', text: 'A chat remembers the model it started with. Changing model mid-conversation is possible and is sometimes what you want — it is also how you get an answer that contradicts the previous one, so the transcript marks where the change happened.' },

    { t: 'h2', text: 'What is not supported' },
    { t: 'ul', items: [
      'Fine-tuning or training anything.',
      'Per-token price tracking. Several providers hide pricing behind a console, and a number the app guessed would be worse than no number.',
      'Automatic failover between providers when one refuses. Retry by hand, with your own judgement about why it refused.',
    ] },
  ],
};
