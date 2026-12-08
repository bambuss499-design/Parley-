import { estimateInputTokens, priceForModel } from './modelPricing';
import type { UsageModel, UsageReport } from './types';

export type RangeId = '7d' | '30d' | '90d';

export const RANGES: { id: RangeId; label: string; days: number }[] = [
  { id: '7d', label: '7 days', days: 7 },
  { id: '30d', label: '30 days', days: 30 },
  { id: '90d', label: '90 days', days: 90 },
];

/** Local midnight for a timestamp, in milliseconds. */
export function startOfLocalDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** The local-midnight boundaries for the last `days` days, oldest first. */
export function dayStarts(days: number, now = Date.now()): number[] {
  const today = startOfLocalDay(now);
  const out: number[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    out.push(d.getTime());
  }
  return out;
}

export type DayBucket = { startMs: number; messages: number; tokens: number; day: number };

/** Joins the report's buckets onto the requested days, so gaps stay visible. */
export function buckets(report: UsageReport | null, starts: number[]): DayBucket[] {
  const byStart = new Map((report?.days ?? []).map((d) => [startOfLocalDay(d.startMs), d]));
  return starts.map((startMs) => {
    const found = byStart.get(startMs);
    return {
      startMs,
      messages: found?.messages ?? 0,
      tokens: found?.tokens ?? 0,
      day: new Date(startMs).getDay(),
    };
  });
}

/** Tallest bar value, with a floor of one so a single column still reads. */
export function peak(bucketsIn: DayBucket[], key: 'messages' | 'tokens'): number {
  return Math.max(1, ...bucketsIn.map((b) => b[key]));
}

/* ── Streaks ──────────────────────────────────────────────────────────────── */

export type Streaks = {
  current: number;
  longest: number;
  days: Set<number>;
  /**
   * Replies per calendar day. The strip needs this to show how busy a day was:
   * one solid colour for every active day flattens a heavy week and a single
   * answer into the same square, which is the one thing a calendar should show.
   */
  counts: Map<number, number>;
};

/**
 * Streaks count calendar days with at least one assistant reply. "Current" is
 * today or yesterday — a day that has not finished yet must not break a run.
 */
export function streaks(timestamps: number[], now = Date.now()): Streaks {
  const counts = new Map<number, number>();
  for (const ms of timestamps) {
    const day = startOfLocalDay(ms);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  const days = new Set(counts.keys());

  const sorted = [...days].sort((a, b) => a - b);
  let longest = 0;
  let run = 0;
  let previous: number | null = null;
  for (const day of sorted) {
    run = previous !== null && isNextDay(previous, day) ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = day;
  }

  const today = startOfLocalDay(now);
  const yesterday = shiftDay(today, -1);
  let cursor = days.has(today) ? today : days.has(yesterday) ? yesterday : null;
  let current = 0;
  while (cursor !== null && days.has(cursor)) {
    current++;
    cursor = shiftDay(cursor, -1);
  }
  return { current, longest, days, counts };
}

function shiftDay(ms: number, delta: number): number {
  const d = new Date(ms);
  d.setDate(d.getDate() + delta);
  return d.getTime();
}

/** True when `b` is the calendar day after `a`, across DST changes. */
export function isNextDay(a: number, b: number): boolean {
  return shiftDay(a, 1) === b;
}

/* ── Spend ────────────────────────────────────────────────────────────────── */

export type SpendRow = { key: string; label: string; usd: number; priced: boolean; models: number };
export type Spend = {
  totalUsd: number;
  priced: boolean;
  /** True when any figure is an estimate from character counts. */
  estimated: boolean;
  byProvider: SpendRow[];
  byModel: SpendRow[];
  unpricedModels: number;
};

/**
 * Price per model at list rates.
 *
 * When the provider reported a usage block, the billed input and output counts
 * are used directly. Only when it did not is the split estimated, and the row is
 * marked approximate so the screen can say which it is. Local models have no
 * list price and are reported as unpriced, never as $0.
 */
export function spendByModel(models: UsageModel[]): {
  rows: SpendRow[];
  byProvider: SpendRow[];
  totalUsd: number;
  unpriced: number;
  anyEstimated: boolean;
} {
  const byModel: SpendRow[] = [];
  const providers = new Map<string, SpendRow>();
  let totalUsd = 0;
  let unpriced = 0;
  let anyEstimated = false;

  for (const item of models) {
    const pricing = priceForModel(item.model);
    // A group with no reported usage falls back to the old character estimate.
    const reported = item.inputTokens > 0 || item.outputTokens > 0;
    const inputTokens = reported ? item.inputTokens : estimateInputTokens(item.tokens * 4);
    const outputTokens = reported ? item.outputTokens : item.tokens;
    if (pricing && !reported) anyEstimated = true;
    const usd = pricing
      ? (inputTokens / 1_000_000) * pricing.input + (outputTokens / 1_000_000) * pricing.output
      : 0;
    if (!pricing) unpriced++;
    else totalUsd += usd;
    byModel.push({ key: item.model, label: item.model, usd, priced: Boolean(pricing), models: 1 });

    const row = providers.get(item.provider) ?? {
      key: item.provider,
      label: item.provider,
      usd: 0,
      priced: false,
      models: 0,
    };
    row.usd += usd;
    row.priced = row.priced || Boolean(pricing);
    row.models += 1;
    providers.set(item.provider, row);
  }

  const sortRows = (rows: SpendRow[]) => rows.sort((a, b) => b.usd - a.usd || b.models - a.models);
  return {
    rows: sortRows(byModel),
    byProvider: sortRows([...providers.values()]),
    totalUsd,
    unpriced,
    anyEstimated,
  };
}

export function spend(report: UsageReport | null): Spend {
  const models = report?.models ?? [];
  const { rows, byProvider, totalUsd, unpriced, anyEstimated } = spendByModel(models);
  return {
    totalUsd,
    priced: rows.some((r) => r.priced),
    estimated: anyEstimated,
    byProvider,
    byModel: rows,
    unpricedModels: unpriced,
  };
}

/* ── Formatting ───────────────────────────────────────────────────────────── */

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0m';
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

export function formatDay(startMs: number): string {
  return new Date(startMs).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatCompact(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(Math.round(value));
}

/** "9:41am" style, for the busiest-hour line. */
export function formatHour(hour: number): string {
  const suffix = hour < 12 ? 'am' : 'pm';
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h}${suffix}`;
}

/**
 * The hour of day the most answers were written in, which is the only reading
 * of "when do I actually use this" worth showing.
 */
export function busiestHour(timestamps: number[]): number | null {
  if (timestamps.length === 0) return null;
  const counts = new Array(24).fill(0);
  for (const ms of timestamps) counts[new Date(ms).getHours()]++;
  let best = 0;
  for (let h = 1; h < 24; h++) if (counts[h] > counts[best]) best = h;
  return best;
}
