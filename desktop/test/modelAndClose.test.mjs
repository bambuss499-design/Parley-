import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
async function moduleFrom(path) {
  const source = fs.readFileSync(new URL(path, import.meta.url), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
}
const model = await moduleFrom('../src/modelInfo.ts');
const close = await moduleFrom('../src/windowClose.ts');
test('model identity is conservative and router identity is not invented', () => {
  assert.equal(model.modelProvider('anthropic/claude-sonnet-4'), 'claude');
  assert.equal(model.modelProvider('claude-3-7-sonnet'), 'claude');
  assert.equal(model.modelProvider('openai/gpt-5'), 'openai');
  assert.equal(model.modelProvider('google/gemini-2.5-pro'), 'gemini');
  assert.equal(model.modelProvider('coding-router-preview'), 'arena');
  assert.equal(model.modelLabel('coding-router-preview'), 'Arena Router');
  assert.equal(model.modelProvider('unknown/new-model'), 'other');
  assert.equal(model.modelLabel('unknown/new-model'), 'unknown/new-model');
});
test('one decision considers all editors and preserves a dirty or saving draft', () => {
  let first = { dirty: false, saving: false }; let second = { dirty: true, saving: false };
  const a = close.registerEditorCloseGuard(() => first); const b = close.registerEditorCloseGuard(() => second);
  assert.equal(close.closeDecision(() => false), 'cancel');
  assert.equal(close.closeDecision(() => true), 'allow');
  first = { dirty: false, saving: true };
  let asked = false; assert.equal(close.closeDecision(() => { asked = true; return true; }), 'saving'); assert.equal(asked, false);
  b(); first = { dirty: false, saving: false }; assert.equal(close.closeDecision(() => false), 'allow'); a();
});
