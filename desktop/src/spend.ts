import { estimateInputTokens, formatUsd, priceForModel } from './modelPricing';

export type SpendMessage = { role: string; content: string; modelId?: string | null; tokenCount?: number | null };

export type MessageSpend = {
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd: number | null;
  approximate: boolean;
};

/**
 * Usage is approximate when the provider does not return a usage block. The UI
 * always marks estimates; the invoice from the provider remains authoritative.
 */
export function messageSpend(model: string, promptChars: number, completionChars: number, actualCompletionTokens?: number | null): MessageSpend {
  const promptTokens = estimateInputTokens(promptChars);
  const completionTokens = actualCompletionTokens && actualCompletionTokens > 0
    ? actualCompletionTokens
    : estimateInputTokens(completionChars);
  const pricing = priceForModel(model);
  const costUsd = pricing
    ? ((promptTokens / 1_000_000) * pricing.input) + ((completionTokens / 1_000_000) * pricing.output)
    : null;
  return {
    model,
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
    costUsd,
    approximate: !actualCompletionTokens || !pricing,
  };
}

export type ChatSpend = {
  totalTokens: number;
  totalUsd: number;
  perMessage: Map<string, MessageSpend>;
  anyEstimate: boolean;
  priced: boolean;
};

/** Cost per assistant reply; the prompt is everything before that reply. */
export function chatSpend(messages: SpendMessage[], fallbackModel: string, ids?: string[]): ChatSpend {
  const perMessage = new Map<string, MessageSpend>();
  let promptChars = 0;
  let totalTokens = 0;
  let totalUsd = 0;
  let anyEstimate = false;
  let priced = false;
  messages.forEach((message, index) => {
    if (message.role === 'assistant') {
      const model = message.modelId || fallbackModel;
      const spend = messageSpend(model, promptChars, message.content.length, message.tokenCount);
      const id = ids?.[index];
      if (id) perMessage.set(id, spend);
      totalTokens += spend.totalTokens;
      if (spend.costUsd !== null) { totalUsd += spend.costUsd; priced = true; }
      if (spend.approximate) anyEstimate = true;
    }
    promptChars += message.content.length;
  });
  return { totalTokens, totalUsd, perMessage, anyEstimate, priced };
}

export function formatTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}k`;
  return String(Math.max(0, Math.round(tokens)));
}

export function formatSpend(tokens: number, usd: number, priced: boolean, estimate = true): string {
  const prefix = estimate ? '≈ ' : '';
  return priced ? `${prefix}${formatTokens(tokens)} tok · ${prefix}${formatUsd(usd)}` : `${prefix}${formatTokens(tokens)} tok`;
}
