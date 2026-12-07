import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source = fs.readFileSync(new URL('../src/robloxToolCall.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { parseRobloxToolCall } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const tools = [
  { name: 'script_read', description: 'read', inputSchema: {}, requiresApproval: false },
  { name: 'execute_luau', description: 'run', inputSchema: {}, requiresApproval: true },
];
test('a fenced tool call is parsed only when the tool is in the Studio list', () => {
  const call = parseRobloxToolCall('```json\n{"tool":"execute_luau","arguments":{"code":"print(1)","studio_id":"s1"}}\n```', tools);
  assert.equal(call.tool.name, 'execute_luau');
  assert.equal(call.args.code, 'print(1)');
  assert.equal(parseRobloxToolCall('{"tool":"not_a_tool","arguments":{}}', tools), null);
  assert.equal(parseRobloxToolCall('No call here', tools), null);
});
test('name/parameters aliases and a later valid fence are accepted', () => {
  const answer = '```json\n{"note":"not a call"}\n```\nThen:\n```json\n{"name":"script_read","parameters":{"studio_id":"s1"}}\n```';
  const call = parseRobloxToolCall(answer, tools);
  assert.equal(call.tool.name, 'script_read');
  assert.equal(call.args.studio_id, 's1');
});
