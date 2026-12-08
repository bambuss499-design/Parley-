import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const src = ts.transpileModule(
  fs.readFileSync(new URL('../src/parleyToolCall.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } },
).outputText;
const { parseParleyToolCall, stripParleyToolCall, PARLEY_CALL_PROTOCOL } = await import(
  `data:text/javascript;base64,${Buffer.from(src).toString('base64')}`
);

test('a fenced call block is recognised', () => {
  const answer = 'Calling you now.\n\n```json\n{"tool": "parley_call", "arguments": {"action": "invite"}}\n```';
  assert.deepEqual(parseParleyToolCall(answer), { tool: 'parley_call', action: 'invite' });
});

test('the shapes models actually emit are all accepted', () => {
  const shapes = [
    '```\n{"tool":"parley_call","arguments":{"action":"invite"}}\n```',
    '```json\n{"name":"parley_call","parameters":{"action":"invite"}}\n```',
    '{"tool":"parley_call"}', // action omitted means invite
    'Sure.\n{"tool": "parley_call", "arguments": {}}',
  ];
  for (const shape of shapes) {
    assert.deepEqual(parseParleyToolCall(shape), { tool: 'parley_call', action: 'invite' }, shape);
  }
});

test('prose that merely mentions the tool is not a call', () => {
  // This is the failure the user hit: the model explained the protocol instead
  // of using it. Explaining must never ring a phone.
  const answer = 'You can add a parley_call entry to the command protocol block and wire it on the app side.';
  assert.equal(parseParleyToolCall(answer), null);
});

test('another tool name is ignored', () => {
  assert.equal(parseParleyToolCall('```json\n{"tool":"roblox_run","arguments":{}}\n```'), null);
});

test('an invented action is ignored rather than treated as invite', () => {
  const answer = '```json\n{"tool":"parley_call","arguments":{"action":"hangup"}}\n```';
  assert.equal(parseParleyToolCall(answer), null);
});

test('malformed json does not throw', () => {
  assert.equal(parseParleyToolCall('```json\n{"tool": "parley_call", broken\n```'), null);
  assert.equal(parseParleyToolCall('```json\nnot json at all\n```'), null);
  assert.equal(parseParleyToolCall(''), null);
});

test('the block is removed from the answer before it is stored', () => {
  const answer = 'Calling you now.\n\n```json\n{"tool": "parley_call", "arguments": {"action": "invite"}}\n```';
  assert.equal(stripParleyToolCall(answer), 'Calling you now.');
});

test('stripping leaves ordinary code blocks alone', () => {
  const answer = 'Here is an example:\n\n```json\n{"tool": "roblox_run", "arguments": {}}\n```\nDone.';
  assert.match(stripParleyToolCall(answer), /roblox_run/);
});

test('stripping does not leave a trailing run of blank lines', () => {
  const answer = 'Text.\n\n\n\n```json\n{"tool":"parley_call","arguments":{"action":"invite"}}\n```\n\n\n';
  assert.equal(stripParleyToolCall(answer), 'Text.');
});

test('the protocol text tells the model not to claim a call it has not made', () => {
  assert.match(PARLEY_CALL_PROTOCOL, /Do not claim you have called/);
  assert.match(PARLEY_CALL_PROTOCOL, /parley_call/);
});
