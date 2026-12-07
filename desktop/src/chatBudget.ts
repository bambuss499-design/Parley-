/**
 * Optional self-imposed cooldown for heavy chat use. It is deliberately local,
 * easy to turn off, and never blocks a reply that is already streaming.
 */
export const BUDGET_EVENT = 'parley-budget-change';
const STORAGE_KEY = 'parley.chatBudget.v1';
const WINDOW_MS = 15 * 60 * 1000;

export type ChatBudget = {
  enabled: boolean;
  /** Messages inside the 15-minute window that trigger a cooldown. */
  threshold: number;
  cooldownMinutes: number;
  /** Recent user-message timestamps (milliseconds). */
  turns: number[];
  cooldownUntil: number;
};

export const DEFAULT_BUDGET: ChatBudget = {
  enabled: false,
  threshold: 12,
  cooldownMinutes: 60,
  turns: [],
  cooldownUntil: 0,
};

export function normalizeBudget(value: unknown): ChatBudget {
  const source = value && typeof value === 'object' ? value as Partial<ChatBudget> : {};
  const clamp = (n: unknown, min: number, max: number, fallback: number) => {
    const number = typeof n === 'number' && Number.isFinite(n) ? n : fallback;
    return Math.min(max, Math.max(min, Math.round(number)));
  };
  return {
    enabled: source.enabled === true,
    threshold: clamp(source.threshold, 3, 100, DEFAULT_BUDGET.threshold),
    cooldownMinutes: clamp(source.cooldownMinutes, 1, 24 * 60, DEFAULT_BUDGET.cooldownMinutes),
    turns: Array.isArray(source.turns)
      ? source.turns.filter((turn): turn is number => typeof turn === 'number' && Number.isFinite(turn)).slice(-100)
      : [],
    cooldownUntil: typeof source.cooldownUntil === 'number' && Number.isFinite(source.cooldownUntil) ? source.cooldownUntil : 0,
  };
}

export function loadBudget(): ChatBudget {
  try { return normalizeBudget(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')); }
  catch { return { ...DEFAULT_BUDGET }; }
}

export function saveBudget(budget: ChatBudget): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeBudget(budget)));
  window.dispatchEvent(new CustomEvent(BUDGET_EVENT));
}

export function setBudgetEnabled(enabled: boolean): ChatBudget {
  const budget = loadBudget();
  const next = enabled ? { ...budget, enabled } : { ...budget, enabled, cooldownUntil: 0, turns: [] };
  saveBudget(next);
  return next;
}

/** Pure reducer so the heavy-use rule is testable without a browser. */
export function recordUserTurn(budget: ChatBudget, now: number): ChatBudget {
  if (!budget.enabled) return budget;
  const turns = [...budget.turns.filter(turn => now - turn < WINDOW_MS), now];
  if (turns.length >= budget.threshold) {
    return { ...budget, turns: [], cooldownUntil: now + budget.cooldownMinutes * 60_000 };
  }
  return { ...budget, turns };
}

export function cooldownRemaining(budget: ChatBudget, now: number): number {
  if (!budget.enabled) return 0;
  return Math.max(0, budget.cooldownUntil - now);
}

export function formatCooldown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  return `${seconds}s`;
}
