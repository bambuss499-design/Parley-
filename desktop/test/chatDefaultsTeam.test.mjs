import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const data = new Map();
globalThis.localStorage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)), removeItem: key => data.delete(key) };
async function moduleFrom(path) {
  const source = fs.readFileSync(new URL(path, import.meta.url), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
}
const defaults = await moduleFrom('../src/chatDefaults.ts');
test('new chat defaults to Arena API and only accepts supported provider settings', () => {
  data.clear(); assert.equal(defaults.getDefaultChatKind(), 'arena_api');
  for (const kind of ['arena_api', 'local', 'arena_agent']) { localStorage.setItem(defaults.DEFAULT_CHAT_KEY, kind); assert.equal(defaults.getDefaultChatKind(), kind); }
  localStorage.setItem(defaults.DEFAULT_CHAT_KEY, 'invalid'); assert.equal(defaults.getDefaultChatKind(), 'arena_api');
});
