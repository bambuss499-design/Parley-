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
const team = await moduleFrom('../src/devTeam.ts');
test('new chat defaults to Arena API and only accepts supported provider settings', () => {
  data.clear(); assert.equal(defaults.getDefaultChatKind(), 'arena_api');
  for (const kind of ['arena_api', 'local', 'arena_agent']) { localStorage.setItem(defaults.DEFAULT_CHAT_KEY, kind); assert.equal(defaults.getDefaultChatKind(), kind); }
  localStorage.setItem(defaults.DEFAULT_CHAT_KEY, 'invalid'); assert.equal(defaults.getDefaultChatKind(), 'arena_api');
});
test('team histories are isolated per chat, bounded and corruption safe', () => {
  data.clear(); team.saveTeam('one', [{ role: 'user', content: 'private' }, { role: 'builder', content: 'built' }, { role: 'reviewer', content: 'reviewed' }]);
  assert.deepEqual(team.loadTeam('two'), []);
  assert.equal(team.teamContext('one'), 'builder: built\n\nreviewer: reviewed');
  assert.ok(!team.teamContext('one').includes('private'));
  team.saveTeam('two', Array.from({ length: 70 }, (_, i) => ({role:'builder', content:String(i)})));
  assert.equal(team.loadTeam('two').length, 60); assert.equal(team.loadTeam('two')[0].content, '10');
  localStorage.setItem(team.teamKey('one'), '{invalid'); assert.deepEqual(team.loadTeam('one'), []);
});
