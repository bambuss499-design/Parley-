/**
 * Deterministic, local-first model routing. No prompt content is sent anywhere
 * to make the decision, and no keys or history leave the device.
 */
export const ROUTING_EVENT = 'parley-routing-change';
export const ROUTING_KEY = 'parley.smartRouting.v1';
export type RouteTier = 'cheap' | 'standard' | 'strong';
export type RouteTarget = { provider: string; model: string };
export type RoutingConfig = {
  enabled: boolean;
  tiers: Record<RouteTier, RouteTarget>;
};

export const EMPTY_ROUTING: RoutingConfig = {
  enabled: false,
  tiers: {
    cheap: { provider: '', model: '' },
    standard: { provider: '', model: '' },
    strong: { provider: '', model: '' },
  },
};

export function loadRouting(): RoutingConfig {
  try {
    const parsed = JSON.parse(localStorage.getItem(ROUTING_KEY) ?? 'null') as Partial<RoutingConfig> | null;
    const tiers = (parsed?.tiers ?? {}) as Partial<Record<RouteTier, Partial<RouteTarget>>>;
    const read = (tier: RouteTier): RouteTarget => ({ provider: String(tiers[tier]?.provider ?? ''), model: String(tiers[tier]?.model ?? '') });
    return { enabled: parsed?.enabled === true, tiers: { cheap: read('cheap'), standard: read('standard'), strong: read('strong') } };
  } catch { return structuredClone(EMPTY_ROUTING); }
}

export function saveRouting(config: RoutingConfig): void {
  localStorage.setItem(ROUTING_KEY, JSON.stringify(config));
  window.dispatchEvent(new CustomEvent(ROUTING_EVENT));
}

export function routingReady(config: RoutingConfig): boolean {
  return Object.values(config.tiers).every(target => target.provider.trim() && target.model.trim());
}

export type TaskSignals = {
  message: string;
  hasImages: boolean;
  devTeam: boolean;
  toolsRequired?: boolean;
  localOnly?: boolean;
  conversationHasImages?: boolean;
};

export type Capability = { vision: boolean; tools: boolean; longContext: boolean; known: boolean };

/** Minimal capability map for common hosted models. Unknown IDs are marked. */
export function capabilityFor(model: string): Capability {
  const id = model.toLowerCase();
  if (!id) return { vision: false, tools: false, longContext: false, known: false };
  const vision = /gpt-4o|gpt-4\.1|o3|o4-mini|claude|gemini|grok|llama-3\.2|mistral-small/.test(id);
  const tools = /gpt|claude|gemini|grok|mistral|llama|deepseek|sonar|qwen/.test(id);
  const longContext = /claude|gemini|gpt-4\.1|sonar|llama-3\.3|mistral-large/.test(id);
  return { vision, tools, longContext, known: true };
}

export type RouteDecision = {
  tier: RouteTier;
  target: RouteTarget;
  reason: string;
  needsClassifier: boolean;
};

const HARD = /(fix|debug|refactor|architect|architecture|security|vulnerab|migrat|optimi[sz]e|race condition|deadlock|reverse engineer|design a|proof|analy[sz]e|benchmark|compiler|protocol)/i;

export function decideRoute(
  config: RoutingConfig,
  signals: TaskSignals,
  options: { manualOverride: boolean; sticky?: RouteTarget | null },
): RouteDecision | null {
  if (!config.enabled || !routingReady(config)) return null;
  if (signals.localOnly) return null;
  if (options.manualOverride) return null;
  const text = signals.message.trim();
  if (options.sticky && options.sticky.provider && options.sticky.model) {
    const tier = (Object.keys(config.tiers) as RouteTier[]).find(key => config.tiers[key].provider === options.sticky!.provider && config.tiers[key].model === options.sticky!.model) ?? 'standard';
    return { tier, target: options.sticky, reason: 'This chat is already routed; keeping its model for consistent context and cost.', needsClassifier: false };
  }
  if (signals.hasImages || signals.conversationHasImages) {
    const target = config.tiers.strong;
    return { tier: 'strong', target, reason: 'Image attached: routed to the vision-capable Strong tier.', needsClassifier: false };
  }
  const code = /```|(^|\n)\s*[<{]|function |class |import |SELECT |def /.test(text);
  const long = text.length > 1200;
  if (signals.devTeam || HARD.test(text) || code || long || signals.toolsRequired) {
    const target = config.tiers.strong;
    const reason = signals.devTeam ? 'Dev Team task: routed to Strong.' : code ? 'Code or tool work: routed to Strong.' : long ? 'Long request: routed to Strong.' : 'Keywords need deeper reasoning: routed to Strong.';
    return { tier: 'strong', target, reason, needsClassifier: false };
  }
  if (text.length > 0 && text.length <= 160) {
    return { tier: 'cheap', target: config.tiers.cheap, reason: 'Short message without code or attachments: routed to Cheap.', needsClassifier: false };
  }
  const target = config.tiers.standard;
  // Only this inconclusive middle band may use the optional one-message
  // classifier; it is never given history, files, personalities or keys.
  return { tier: 'standard', target, reason: 'Ordinary task: routed to Standard. A 1–5 difficulty check can refine this.', needsClassifier: text.length > 160 && text.length <= 1200 && !code };
}

/** Map a 1–5 difficulty score onto a configured tier. */
export function routedFromScore(config: RoutingConfig, score: number): RouteDecision | null {
  if (!Number.isFinite(score) || score < 1 || score > 5 || !routingReady(config)) return null;
  const tier: RouteTier = score <= 2 ? 'cheap' : score >= 4 ? 'strong' : 'standard';
  const labels: Record<RouteTier, string> = { cheap: 'Cheap', standard: 'Standard', strong: 'Strong' };
  return { tier, target: config.tiers[tier], reason: `Difficulty scored ${Math.round(score)}/5 by the Cheap model: routed to ${labels[tier]}.`, needsClassifier: false };
}

/** Exact payload allowed for the optional classifier. Never add history here. */
export function classifierPrompt(message: string): string {
  return `Score the difficulty of this single request from 1 (trivial) to 5 (expert). Reply with only one digit.\n\n${message.slice(0, 2000)}`;
}

export const ROUTE_STICKY_KEY = (conversationId: string) => `parley.route.sticky.${conversationId}`;
export function savedRoute(conversationId: string): RouteTarget | null {
  try { return JSON.parse(localStorage.getItem(ROUTE_STICKY_KEY(conversationId)) ?? 'null') as RouteTarget | null; }
  catch { return null; }
}
export function saveRoute(conversationId: string, target: RouteTarget): void {
  localStorage.setItem(ROUTE_STICKY_KEY(conversationId), JSON.stringify(target));
}
export function clearRoute(conversationId: string): void {
  localStorage.removeItem(ROUTE_STICKY_KEY(conversationId));
}
