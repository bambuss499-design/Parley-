/**
 * Approximate list prices in USD per 1M tokens. Providers change prices often,
 * so every surface that shows these numbers must call them an estimate.
 */
export type ModelPricing = { input: number; output: number };

type Rule = { match: RegExp; pricing: ModelPricing; note?: string };

const RULES: Rule[] = [
  { match: /claude.*opus/i, pricing: { input: 15, output: 75 } },
  { match: /claude.*sonnet/i, pricing: { input: 3, output: 15 } },
  { match: /claude.*haiku/i, pricing: { input: 0.8, output: 4 } },
  { match: /gpt-4o-mini/i, pricing: { input: 0.15, output: 0.6 } },
  { match: /gpt-4o/i, pricing: { input: 2.5, output: 10 } },
  { match: /gpt-4\.1-mini/i, pricing: { input: 0.4, output: 1.6 } },
  { match: /gpt-4\.1/i, pricing: { input: 2, output: 8 } },
  { match: /o4-mini/i, pricing: { input: 1.1, output: 4.4 } },
  { match: /o3/i, pricing: { input: 2, output: 8 } },
  { match: /gemini.*2\.5.*pro/i, pricing: { input: 1.25, output: 10 } },
  { match: /gemini.*2\.5.*flash/i, pricing: { input: 0.3, output: 2.5 } },
  { match: /gemini.*flash/i, pricing: { input: 0.1, output: 0.4 } },
  { match: /gemini/i, pricing: { input: 1.25, output: 10 } },
  { match: /grok/i, pricing: { input: 3, output: 15 } },
  { match: /deepseek.*reason/i, pricing: { input: 0.55, output: 2.19 } },
  { match: /deepseek/i, pricing: { input: 0.27, output: 1.1 } },
  { match: /mistral-large/i, pricing: { input: 2, output: 6 } },
  { match: /mistral/i, pricing: { input: 0.4, output: 2 } },
  { match: /sonar.*pro/i, pricing: { input: 3, output: 15 } },
  { match: /sonar/i, pricing: { input: 1, output: 1 } },
  { match: /llama.*70b/i, pricing: { input: 0.59, output: 0.79 } },
  { match: /llama/i, pricing: { input: 0.2, output: 0.2 } },
  { match: /qwen.*72b/i, pricing: { input: 0.6, output: 0.6 } },
  { match: /mixtral/i, pricing: { input: 0.24, output: 0.24 } },
];

/**
 * A local GGUF file runs on the user's own hardware, so there is no list price
 * to report — regardless of what the file happens to be named.
 */
export function isLocalModel(model: string): boolean {
  const id = model.trim().toLowerCase();
  return id.endsWith('.gguf') || id === 'local model' || id.startsWith('local/');
}

/**
 * Arena's router picks a different model per request and does not say which one
 * served it, so a list price cannot be computed for it. This is a real limit, not
 * a missing table entry: pricing it would mean inventing a model and a rate.
 */
export function isRoutedModel(model: string): boolean {
  const id = model.trim().toLowerCase();
  return id === 'arena-router' || id === 'coding-router-preview' || id.startsWith('arena/coding-router');
}

export function priceForModel(model: string): ModelPricing | null {
  const id = model.trim();
  if (!id || isLocalModel(id) || isRoutedModel(id)) return null;
  return RULES.find(rule => rule.match.test(id))?.pricing ?? null;
}

export function estimateInputTokens(chars: number): number {
  return Math.max(0, Math.ceil(chars / 4));
}

export type CostEstimate = { inputUsd: number; outputUsd: number; totalUsd: number; tokensIn: number; tokensOut: number };

export function estimateCost(model: string, inputChars: number, maxOutputTokens: number): CostEstimate | null {
  const pricing = priceForModel(model);
  if (!pricing) return null;
  const tokensIn = estimateInputTokens(inputChars);
  const tokensOut = Math.max(0, maxOutputTokens);
  const inputUsd = (tokensIn / 1_000_000) * pricing.input;
  const outputUsd = (tokensOut / 1_000_000) * pricing.output;
  return { inputUsd, outputUsd, totalUsd: inputUsd + outputUsd, tokensIn, tokensOut };
}

export function formatUsd(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '$0.00';
  if (value < 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(2)}`;
}

/** Compact per-million label for model rows, e.g. "$3 in · $15 out / 1M". */
export function priceLabel(pricing: ModelPricing | null, model?: string): string {
  if (!pricing && model && isRoutedModel(model)) return 'routed, price depends on the model picked';
  if (!pricing) return 'price not listed';
  return `$${pricing.input} in · $${pricing.output} out / 1M`;
}
