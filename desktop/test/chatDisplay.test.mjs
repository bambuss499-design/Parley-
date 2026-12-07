import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const load = (file) => ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { stripCommandBlocks } = await import(`data:text/javascript;base64,${Buffer.from(load('../src/chatDisplay.ts')).toString('base64')}`);
const { estimateCost, priceForModel, formatUsd } = await import(`data:text/javascript;base64,${Buffer.from(load('../src/modelPricing.ts')).toString('base64')}`);

test('a completed file write stays available behind a code card', () => {
  const raw = 'Here you go.\n\nparley_file_create path="index.html" <<<\n<!doctype html>\n<h1>Hi</h1>\n>>>\n\nOpen it in Workspace.';
  const visible = stripCommandBlocks(raw);
  assert.ok(visible.includes('Here you go.'));
  assert.ok(visible.includes('index.html'));
  assert.ok(visible.includes('<!doctype html>'));
  assert.ok(visible.includes('```html'));
  assert.ok(visible.includes('Open it in Workspace.'));
});

test('an unfinished streamed write never leaks a partial file', () => {
  const visible = stripCommandBlocks('Working…\nparley_file_create path="app.tsx" <<<\nconst secret = "half');
  assert.ok(visible.includes('Working…'));
  assert.ok(visible.includes('app.tsx'));
  assert.ok(!visible.includes('half'));
});

test('normal code fences stay visible', () => {
  const text = 'Example:\n```js\nconsole.log(1)\n```';
  assert.equal(stripCommandBlocks(text), text);
});

test('cost estimate uses list prices and the configured output budget', () => {
  assert.deepEqual(priceForModel('claude-sonnet-4-5'), { input: 3, output: 15 });
  const estimate = estimateCost('claude-sonnet-4-5', 4000, 1000);
  assert.equal(estimate.tokensIn, 1000);
  assert.equal(Math.round(estimate.inputUsd * 1e6), 3000);
  assert.equal(Math.round(estimate.outputUsd * 1e6), 15000);
  assert.equal(formatUsd(0.003), '$0.0030');
  assert.equal(estimateCost('some-unknown-model', 4000, 1000), null);
});
