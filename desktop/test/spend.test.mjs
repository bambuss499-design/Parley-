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
