import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const load = (file) => ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const budgetModule = await import(`data:text/javascript;base64,${Buffer.from(load('../src/chatBudget.ts')).toString('base64')}`);
const { normalizeBudget, recordUserTurn, cooldownRemaining, formatCooldown, DEFAULT_BUDGET } = budgetModule;

test('cooldown is off unless explicitly enabled', () => {
  const budget = normalizeBudget({ threshold: 3, cooldownMinutes: 30 });
  assert.equal(budget.enabled, false);
  assert.equal(cooldownRemaining(recordUserTurn(budget, 1000), 1000), 0);
});

test('heavy use triggers the configured cooldown exactly once', () => {
  let budget = normalizeBudget({ ...DEFAULT_BUDGET, enabled: true, threshold: 3, cooldownMinutes: 60 });
  budget = recordUserTurn(budget, 1_000);
  budget = recordUserTurn(budget, 2_000);
  budget = recordUserTurn(budget, 3_000);
  assert.equal(budget.turns.length, 0);
  assert.equal(cooldownRemaining(budget, 3_000), 60 * 60_000);
  assert.equal(formatCooldown(cooldownRemaining(budget, 3_000)), '1h 0m');
});

test('turns older than the 15-minute window do not count', () => {
  let budget = normalizeBudget({ ...DEFAULT_BUDGET, enabled: true, threshold: 2, cooldownMinutes: 5 });
  budget = recordUserTurn(budget, 0);
  budget = recordUserTurn(budget, 16 * 60_000);
  assert.equal(budget.turns.length, 1);
  assert.equal(budget.cooldownUntil, 0);
});

test('cooldown expires on its own', () => {
  const budget = normalizeBudget({ ...DEFAULT_BUDGET, enabled: true, cooldownUntil: 10_000 });
  assert.equal(cooldownRemaining(budget, 9_999), 1);
  assert.equal(cooldownRemaining(budget, 10_001), 0);
});

test('malformed settings fall back to safe limits', () => {
  const budget = normalizeBudget({ enabled: true, threshold: 9999, cooldownMinutes: -4, turns: ['x', 4] });
  assert.equal(budget.threshold, 100);
  assert.equal(budget.cooldownMinutes, 1);
  assert.deepEqual(budget.turns, [4]);
});
