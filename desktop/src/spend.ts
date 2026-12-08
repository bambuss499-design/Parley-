import { estimateInputTokens, formatUsd, priceForModel } from './modelPricing';

export type SpendMessage = {
  role: string;
  content: string;
  modelId?: string | null;
  tokenCount?: number | null;
  /** Provider-billed split, when the provider sent a usage block. */
  inputTokens?: number | null;
  outputTokens?: number | null;
};

export type MessageSpend = {
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd: number | null;
  approximate: boolean;
  /** True when the token counts came from the provider, not from character maths. */
  reported: boolean;
};

/**
 * Usage is approximate when the provider does not return a usage block. The UI
 * always marks estimates; the invoice from the provider remains authoritative.
 */
export function messageSpend(
  model: string,
  promptChars: number,
  completionChars: number,
  actualCompletionTokens?: number | null,
  reportedInputTokens?: number | null,
): MessageSpend {
  // Prefer what the provider billed. Only count characters when it said nothing,
  // and mark the result approximate in that case.
  const reported = (reportedInputTokens ?? 0) > 0 || (actualCompletionTokens ?? 0) > 0;
  const promptTokens = (reportedInputTokens ?? 0) > 0 ? reportedInputTokens! : estimateInputTokens(promptChars);
  const completionTokens = (actualCompletionTokens ?? 0) > 0 ? actualCompletionTokens! : estimateInputTokens(completionChars);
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
    approximate: !reported || !pricing,
    reported,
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
      const spend = messageSpend(
        model,
        promptChars,
        message.content.length,
        message.outputTokens ?? message.tokenCount,
        message.inputTokens,
      );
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
