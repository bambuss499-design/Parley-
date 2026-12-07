export type ModelProvider = 'claude' | 'openai' | 'gemini' | 'meta' | 'mistral' | 'nvidia' | 'perplexity' | 'arena' | 'other';
/** Provider inference is a visual hint, never a claim about a router's hidden model. */
export function modelProvider(id: string): ModelProvider {
  const value = id.toLowerCase();
  if (value === 'coding-router-preview' || value === 'arena-router' || value.startsWith('arena/')) return 'arena';
  if (/^(anthropic\/|anthropic-|claude[-_/])/.test(value)) return 'claude';
  if (/^(openai\/|openai-|gpt[-_/]|chatgpt[-_/]|o[134](?:[-_/]|$))/.test(value)) return 'openai';
  if (/^(google\/|google-|gemini[-_/]|gemma[-_/])/.test(value)) return 'gemini';
  if (/^(meta\/|meta-|meta-llama\/|llama[-_/])/.test(value)) return 'meta';
  if (/^(mistral\/|mistralai\/|mistral[-_/]|codestral[-_/]|magistral[-_/]|pixtral[-_/])/.test(value)) return 'mistral';
  if (/^(nvidia\/|nvidia-)/.test(value)) return 'nvidia';
  if (/^(perplexity\/|sonar[-_/])/.test(value)) return 'perplexity';
  return 'other';
}
export function modelLabel(id: string): string {
  if (id === 'coding-router-preview' || id === 'arena-router') return 'Arena Router';
  return id;
}
