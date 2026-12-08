import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const load = (file) => ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const pricing = load('../src/modelPricing.ts');
const spending = load('../src/spend.ts').replace(/^import .*modelPricing';\s*$/m, '');
const { messageSpend, chatSpend, formatTokens } = await import(`data:text/javascript;base64,${Buffer.from(pricing + '\n' + spending).toString('base64')}`);

test('per-message spend includes prompt and completion tokens', () => {
  const spend = messageSpend('claude-sonnet-4-5', 4000, 800, 200);
  assert.equal(spend.promptTokens, 1000);
  assert.equal(spend.completionTokens, 200);
  assert.equal(spend.totalTokens, 1200);
  assert.equal(spend.approximate, false);
  assert.ok(spend.costUsd > 0.005 && spend.costUsd < 0.01);
});

test('unknown models still show token counts but no invented price', () => {
  const spend = messageSpend('my-private-model', 400, 400, null);
  assert.equal(spend.totalTokens, 200);
  assert.equal(spend.costUsd, null);
  assert.equal(spend.approximate, true);
});

test('chat spend counts each reply and its preceding prompt once', () => {
  const messages = [
    { role: 'user', content: 'x'.repeat(4000) },
    { role: 'assistant', content: 'y'.repeat(400), modelId: 'claude-haiku-4', tokenCount: 100 },
    { role: 'user', content: 'z'.repeat(400) },
    { role: 'assistant', content: 'w'.repeat(400), modelId: 'claude-haiku-4', tokenCount: 100 },
  ];
  const spend = chatSpend(messages, 'claude-haiku-4', ['a', 'b', 'c', 'd']);
  assert.equal(spend.perMessage.size, 2);
  assert.equal(spend.perMessage.get('b').promptTokens, 1000);
  assert.equal(spend.perMessage.get("d").promptTokens, 1200);
  assert.ok(spend.totalUsd > 0);
  assert.equal(spend.priced, true);
});

test('token formatting stays compact', () => {
  assert.equal(formatTokens(999), '999');
  assert.equal(formatTokens(1200), '1.2k');
  assert.equal(formatTokens(2_400_000), '2.4M');
});

test('provider-billed input tokens are used instead of a character estimate', () => {
  // The provider says 5000 in / 400 out. Character maths would have guessed from
  // the prompt text and the answer length; the billed numbers must win.
  const spend = messageSpend('claude-sonnet-4-5', 400_000, 4000, 400, 5000);
  assert.equal(spend.promptTokens, 5000);
  assert.equal(spend.completionTokens, 400);
  assert.equal(spend.reported, true);
  assert.equal(spend.approximate, false);
  // 5000 * $3/1M + 400 * $15/1M
  assert.ok(Math.abs(spend.costUsd - (5000 / 1e6 * 3 + 400 / 1e6 * 15)) < 1e-9);
});

test('a chat message carries its reported split into the total', () => {
  const messages = [
    { role: 'user', content: 'hello' },
    { role: 'assistant', content: 'hi', modelId: 'gpt-4.1', inputTokens: 1200, outputTokens: 80 },
  ];
  const spend = chatSpend(messages, 'gpt-4.1');
  assert.equal(spend.priced, true);
  assert.equal(spend.anyEstimate, false);
  assert.ok(Math.abs(spend.totalUsd - (1200 / 1e6 * 2 + 80 / 1e6 * 8)) < 1e-9);
});

test('the Arena router reports tokens but is never given an invented price', () => {
  const spend = messageSpend('coding-router-preview', 4000, 800, 300, 900);
  assert.equal(spend.totalTokens, 1200);
  assert.equal(spend.costUsd, null);
  assert.equal(spend.reported, true);
});
