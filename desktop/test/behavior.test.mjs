import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const data = new Map();
globalThis.localStorage = {
  getItem: key => data.has(key) ? data.get(key) : null,
  setItem: (key, value) => data.set(key, String(value)),
  removeItem: key => data.delete(key),
};
const source = fs.readFileSync(new URL('../src/behavior.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
const behavior = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

test('defaults, per-chat override, deliberate blank override, and bounds', () => {
  data.clear();
  const safety = behavior.SAFETY_INSTRUCTION;
  assert.equal(behavior.composeSystemPrompt(' personality ', 'a'), `${safety}\n\npersonality`);
  localStorage.setItem(behavior.BEHAVIOR_GLOBAL, ' default instructions ');
  assert.equal(behavior.composeSystemPrompt('persona', 'a'), `${safety}\n\npersona\n\ndefault instructions`);
  localStorage.setItem(behavior.behaviorOverrideKey('a'), 'chat instructions');
  assert.equal(behavior.effectiveBehavior('a'), 'chat instructions');
  assert.equal(behavior.effectiveBehavior('b'), 'default instructions');
  localStorage.setItem(behavior.behaviorOverrideKey('a'), '');
  assert.equal(behavior.effectiveBehavior('a'), '');
  localStorage.setItem(behavior.behaviorOverrideKey('a'), 'x'.repeat(9000));
  assert.equal(behavior.effectiveBehavior('a').length, 8000);
  localStorage.removeItem(behavior.behaviorOverrideKey('a'));
  assert.equal(behavior.effectiveBehavior('a'), 'default instructions');
});

test('Arena API does not silently apply the local Parley persona', () => {
  data.clear();
  const localPersona = 'You are Parley, running locally on this PC.';
  const prompt = behavior.composeApiSystemPrompt(localPersona, 'a', false);
  assert.ok(!prompt.includes(localPersona));
  assert.ok(prompt.includes('not your model or provider'));
  assert.ok(prompt.includes('rather than guessing'));
  localStorage.setItem(behavior.BEHAVIOR_GLOBAL, 'Be brief.');
  assert.ok(behavior.composeApiSystemPrompt(localPersona, 'a', false).includes('Be brief.'));
  assert.ok(behavior.composeApiSystemPrompt(localPersona, 'a', true).includes(localPersona));
  assert.ok(behavior.composeSystemPrompt(localPersona, 'a').includes(localPersona));
});
