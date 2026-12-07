import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source = fs.readFileSync(new URL('../src/streamLifecycle.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
const { requestStreamStop, streamLaunchFinished } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

test('stop while starting is deferred until registration finishes', () => {
  const stream = { launchPending: true, stopRequested: false };
  assert.equal(requestStreamStop(stream), 'deferred');
  assert.equal(requestStreamStop(stream), 'deferred');
  assert.equal(streamLaunchFinished(stream), true);
  assert.equal(requestStreamStop(stream), 'cancel');
});
test('starting without stop does not cancel', () => {
  const stream = { launchPending: true, stopRequested: false };
  assert.equal(streamLaunchFinished(stream), false);
  assert.equal(requestStreamStop(stream), 'cancel');
});
