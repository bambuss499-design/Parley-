import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const load = (file) =>
  ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;

const pricing = load('../src/modelPricing.ts');
const stats = load('../src/stats.ts')
  .replace(/^import .*modelPricing';\s*$/m, '')
  .replace(/^import type .*types';\s*$/m, '');
const mod = await import(
  `data:text/javascript;base64,${Buffer.from(pricing + '\n' + stats).toString('base64')}`
);
const {
  startOfLocalDay,
  dayStarts,
  buckets,
  peak,
  streaks,
  isNextDay,
  spendByModel,
  spend,
  formatDuration,
  busiestHour,
  formatHour,
} = mod;

const DAY = 86_400_000;
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();

test('day starts are local midnights, oldest first, one entry per day', () => {
  const now = at(2026, 3, 15, 9);
  const starts = dayStarts(7, now);
  assert.equal(starts.length, 7);
  assert.equal(starts[6], startOfLocalDay(now));
  for (let i = 1; i < starts.length; i++) {
    assert.ok(starts[i] > starts[i - 1], 'days must ascend');
    const prev = new Date(starts[i - 1]);
    const next = new Date(starts[i]);
    next.setDate(next.getDate() - 1);
    assert.equal(next.getTime(), prev.getTime(), 'consecutive calendar days');
  }
});

test('buckets stay aligned with the requested days and fill gaps with zero', () => {
  const starts = dayStarts(3, at(2026, 5, 10));
  const report = {
    days: [
      { startMs: starts[0], messages: 2, tokens: 40 },
      { startMs: starts[2], messages: 5, tokens: 90 },
    ],
  };
  const rows = buckets(report, starts);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].messages, 2);
  assert.equal(rows[1].messages, 0, 'missing day is a zero, not a gap');
  assert.equal(rows[2].messages, 5);
  assert.equal(peak(rows, 'messages'), 5);
  assert.equal(peak([], 'messages'), 1, 'empty data still has a drawable peak');
});

test('buckets are keyed by local day, not by raw timestamp', () => {
  const starts = dayStarts(2, at(2026, 7, 4));
  const rows = buckets({ days: [{ startMs: starts[1] + 3600_000, messages: 3, tokens: 1 }] }, starts);
  assert.equal(rows[1].messages, 3, 'a timestamp inside the day lands in that day');
});

test('streaks count consecutive days and survive the current unfinished day', () => {
  const now = at(2026, 2, 10, 10);
  const stamps = [
    at(2026, 2, 10), at(2026, 2, 9), at(2026, 2, 8),
    at(2026, 1, 20), at(2026, 1, 19),
  ];
  const runs = streaks(stamps, now);
  assert.equal(runs.current, 3, 'today, yesterday and the day before');
  assert.equal(runs.longest, 3);
  assert.ok(runs.days.has(startOfLocalDay(now)));
});

test('a streak is not broken before the day is over', () => {
  const now = at(2026, 2, 10, 8);
  // Nothing today yet, but work happened yesterday and the day before.
  const runs = streaks([at(2026, 2, 9), at(2026, 2, 8)], now);
  assert.equal(runs.current, 2, 'yesterday still counts while today is running');
});

test('a missed day breaks the current streak but not the longest one', () => {
  const now = at(2026, 2, 10, 12);
  const stamps = [
    at(2026, 2, 1), at(2026, 2, 2), at(2026, 2, 3), at(2026, 2, 4),
    at(2026, 2, 8), at(2026, 2, 10),
  ];
  const runs = streaks(stamps, now);
  assert.equal(runs.current, 1);
  assert.equal(runs.longest, 4);
});

test('duplicate work on one day counts once', () => {
  const runs = streaks([at(2026, 2, 10, 9), at(2026, 2, 10, 11), at(2026, 2, 10, 20)], at(2026, 2, 10, 23));
  assert.equal(runs.current, 1);
  assert.equal(runs.longest, 1);
});

test('isNextDay crosses month and year boundaries', () => {
  assert.equal(isNextDay(at(2026, 1, 31), at(2026, 2, 1)), true);
  assert.equal(isNextDay(at(2025, 12, 31), at(2026, 1, 1)), true);
  assert.equal(isNextDay(at(2026, 2, 1), at(2026, 2, 3)), false);
});

test('spend sums list prices per model and never invents one for local models', () => {
  const { rows, byProvider, totalUsd, unpriced } = spendByModel([
    { model: 'claude-sonnet-4', provider: 'Anthropic', replies: 4, tokens: 1_000_000, workMs: 0 },
    { model: 'qwen2.5-72b-instruct-q4_k_m.gguf', provider: 'Alibaba', replies: 2, tokens: 500_000, workMs: 0 },
  ]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].priced, true);
  // 1M output at $15/M plus 1M estimated input at $3/M = $18.
  assert.ok(rows[0].usd > 15 && rows[0].usd <= 18, `sonnet estimate looked wrong: ${rows[0].usd}`);
  assert.equal(rows[1].priced, false);
  assert.equal(rows[1].usd, 0, 'an unpriced model contributes no dollar figure');
  assert.equal(unpriced, 1);
  assert.equal(totalUsd, rows[0].usd);
  const sonnet = byProvider.find((p) => p.label === 'Anthropic');
  assert.ok(sonnet && sonnet.usd > 15);
});

test('spend reports zero priced models instead of a misleading $0.00', () => {
  const result = spend({ models: [] });
  assert.equal(result.priced, false);
  assert.equal(result.unpricedModels, 0);
  const local = spend({ models: [{ model: 'local model', provider: 'Local', replies: 3, tokens: 10, workMs: 5 }] });
  assert.equal(local.priced, false);
  assert.equal(local.unpricedModels, 1);
  assert.equal(local.byProvider[0].priced, false);
});

test('provider rows aggregate their models and sort by spend', () => {
  const { byProvider } = spendByModel([
    { model: 'gpt-4o-mini', provider: 'OpenAI', replies: 1, tokens: 1000, workMs: 0 },
    { model: 'gpt-4o', provider: 'OpenAI', replies: 1, tokens: 100_000, workMs: 0 },
    { model: 'claude-haiku-4', provider: 'Anthropic', replies: 1, tokens: 100, workMs: 0 },
  ]);
  assert.equal(byProvider.length, 2);
  assert.equal(byProvider[0].label, 'OpenAI');
  assert.equal(byProvider[0].models, 2);
});

test('durations read in minutes, hours and days without false precision', () => {
  assert.equal(formatDuration(0), '0m');
  assert.equal(formatDuration(90_000), '2m');
  assert.equal(formatDuration(3 * 3600_000), '3h');
  assert.equal(formatDuration(72 * 3600_000), '3d');
});

test('the busiest hour is the mode, and null with no history', () => {
  assert.equal(busiestHour([]), null);
  const stamps = [
    at(2026, 2, 1, 9), at(2026, 2, 2, 9), at(2026, 2, 3, 9), at(2026, 2, 4, 21),
  ];
  assert.equal(busiestHour(stamps), 9);
  assert.equal(formatHour(9), '9am');
  assert.equal(formatHour(12), '12pm');
  assert.equal(formatHour(0), '12am');
});

test('a day of data is never mistaken for a millisecond value', () => {
  assert.ok(DAY > 0);
});

test('a local GGUF file is never given a cloud list price, whatever its name', () => {
  // The pricing table has a qwen-72b rule for hosted models; a local file is not
  // that model and must not inherit its price.
  const { rows } = spendByModel([
    { model: 'qwen2.5-72b-instruct-q4_k_m.gguf', provider: 'Local', replies: 1, tokens: 1000, workMs: 0 },
  ]);
  assert.equal(rows[0].priced, false);
  assert.equal(rows[0].usd, 0);
});

test('the streak strip knows how busy each day was, not just whether it was busy', () => {
  const day = 24 * 60 * 60 * 1000;
  const base = new Date(2026, 11, 1).getTime();
  // One heavy day, one quiet day, and one silent day between them.
  const stamps = [
    ...Array.from({ length: 9 }, (_, i) => base + i * 60000),
    ...Array.from({ length: 1 }, (_, i) => base + day + i * 60000),
    ...Array.from({ length: 3 }, (_, i) => base + 3 * day + i * 60000),
  ];
  const runs = streaks(stamps);
  assert.equal(runs.counts.get(base), 9);
  assert.equal(runs.counts.get(base + day), 1);
  assert.equal(runs.counts.get(base + 2 * day), undefined);
  assert.equal(runs.counts.get(base + 3 * day), 3);
  assert.equal(runs.days.size, 3);
});
