import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const load = (file) => ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { CLOUD_PROVIDERS } = await import(`data:text/javascript;base64,${Buffer.from(load('../src/cloudProviders.ts')).toString('base64')}`);
const { historyForPrompt } = await import(`data:text/javascript;base64,${Buffer.from(load('../src/chatHistory.ts')).toString('base64')}`);

test('desktop and Rust provider lists stay in sync', () => {
  const rust = fs.readFileSync(new URL('../../desktop/src-tauri/src/providers.rs', import.meta.url), 'utf8');
  const ids = [...rust.matchAll(/\bProvider \{ id: "([a-z]+)"/g)].map(match => match[1]).sort();
  assert.deepEqual(ids, CLOUD_PROVIDERS.map(provider => provider.id).sort());
  assert.equal(new Set(ids).size, ids.length);
  for (const provider of CLOUD_PROVIDERS) assert.ok(provider.fallbackModels.length > 0 && provider.keyUrl.startsWith('https://'));
});

test('saved error notices are never replayed as conversation history', () => {
  const base = { conversationId: 'c', thinking: '', images: [], toolEvents: [], tokensPerSec: null, tokenCount: null, createdAt: 1, modelId: null };
  const history = historyForPrompt([
    { ...base, id: '1', role: 'user', content: 'build a site' },
    { ...base, id: '2', role: 'assistant', content: 'Engine notice: Arena response was truncated or filtered.' },
    { ...base, id: '3', role: 'assistant', content: 'Provider notice: rate limited' },
    { ...base, id: '4', role: 'assistant', content: '' },
    { ...base, id: '5', role: 'assistant', content: 'Done — files written.' },
  ]);
  assert.deepEqual(history.map(turn => turn.content), ['build a site', 'Done — files written.']);
});

test('legitimate text that mentions a notice is kept', () => {
  const base = { conversationId: 'c', thinking: '', images: [], toolEvents: [], tokensPerSec: null, tokenCount: null, createdAt: 1, modelId: null };
  const history = historyForPrompt([{ ...base, id: '1', role: 'assistant', content: 'The Engine notice: text was quoted in the docs.' }]);
  assert.equal(history.length, 1);
});
