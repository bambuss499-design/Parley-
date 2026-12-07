export type CloudProvider = { id: string; label: string; hint: string; keyUrl: string; fallbackModels: string[]; keyHint: string };
export const CLOUD_PROVIDERS: CloudProvider[] = [
  { id: 'arena', label: 'Arena', hint: 'Default. Routes many models through one Arena key.', keyUrl: 'https://platform.arena.ai', fallbackModels: ['coding-router-preview'], keyHint: 'Arena API key' },
  { id: 'openai', label: 'OpenAI', hint: 'GPT and reasoning models directly from OpenAI.', keyUrl: 'https://platform.openai.com/api-keys', fallbackModels: ['gpt-4.1', 'gpt-4o', 'o4-mini'], keyHint: 'OpenAI API key (sk-…)' },
  { id: 'anthropic', label: 'Anthropic', hint: 'Claude models directly from Anthropic.', keyUrl: 'https://console.anthropic.com/settings/keys', fallbackModels: ['claude-sonnet-4-5', 'claude-opus-4-1', 'claude-3-7-sonnet-latest'], keyHint: 'Anthropic API key (sk-ant-…)' },
  { id: 'google', label: 'Google Gemini', hint: 'Gemini models through the Google AI Studio API.', keyUrl: 'https://aistudio.google.com/apikey', fallbackModels: ['gemini-2.5-pro', 'gemini-2.5-flash'], keyHint: 'Google AI API key' },
  { id: 'openrouter', label: 'OpenRouter', hint: 'One key for many vendors; model IDs look like vendor/model.', keyUrl: 'https://openrouter.ai/keys', fallbackModels: ['openai/gpt-4o', 'anthropic/claude-sonnet-4', 'google/gemini-2.5-pro'], keyHint: 'OpenRouter API key' },
  { id: 'groq', label: 'Groq', hint: 'Very fast hosted open models.', keyUrl: 'https://console.groq.com/keys', fallbackModels: ['llama-3.3-70b-versatile'], keyHint: 'Groq API key' },
  { id: 'deepseek', label: 'DeepSeek', hint: 'DeepSeek chat and reasoning models.', keyUrl: 'https://platform.deepseek.com/api_keys', fallbackModels: ['deepseek-chat', 'deepseek-reasoner'], keyHint: 'DeepSeek API key' },
  { id: 'xai', label: 'xAI Grok', hint: 'Grok models from xAI.', keyUrl: 'https://console.x.ai', fallbackModels: ['grok-4', 'grok-3'], keyHint: 'xAI API key' },
  { id: 'mistral', label: 'Mistral', hint: 'Mistral and Codestral hosted models.', keyUrl: 'https://console.mistral.ai/api-keys', fallbackModels: ['mistral-large-latest'], keyHint: 'Mistral API key' },
  { id: 'together', label: 'Together AI', hint: 'Open models hosted by Together AI.', keyUrl: 'https://api.together.ai/settings/api-keys', fallbackModels: ['meta-llama/Llama-3.3-70B-Instruct-Turbo'], keyHint: 'Together API key' },
  { id: 'perplexity', label: 'Perplexity', hint: 'Search-grounded Sonar models.', keyUrl: 'https://www.perplexity.ai/settings/api', fallbackModels: ['sonar-pro', 'sonar'], keyHint: 'Perplexity API key (pplx-…)' },
];
export function cloudProvider(id: string): CloudProvider {
  return CLOUD_PROVIDERS.find(provider => provider.id === id) ?? CLOUD_PROVIDERS[0];
}
export const CLOUD_PROVIDER_KEY = 'parley.cloud.provider';
export function modelKey(provider: string) { return `parley.cloud.model.${provider}`; }
export function savedModel(provider: string) {
  const meta = cloudProvider(provider);
  return localStorage.getItem(modelKey(provider)) || meta.fallbackModels[0] || '';
}
