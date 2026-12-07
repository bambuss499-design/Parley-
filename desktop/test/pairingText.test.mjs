import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const load = (file) => ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { friendlyPairingStatus, groupConfirmation } = await import(`data:text/javascript;base64,${Buffer.from(load('../src/pairingText.ts')).toString('base64')}`);

test('expired, mismatched and rejected invitations get actionable messages', () => {
  assert.match(friendlyPairingStatus('Pairing code expired.'), /expired/i);
  assert.match(friendlyPairingStatus('The phone did not approve pairing.'), /declined/i);
  assert.match(friendlyPairingStatus('pairing rejected'), /declined/i);
});

test('firewall/listen failures explain what to do', () => {
  const message = friendlyPairingStatus('Could not listen on that address. Check the address, firewall, and whether the port is already in use.');
  assert.match(message, /Firewall/);
  assert.match(message, /private networks/);
});

test('raw stack-trace-like text is never dumped', () => {
  const message = friendlyPairingStatus('Error: '.padEnd(600, 'x'));
  assert.ok(message.length <= 240);
});

test('confirmation fingerprints are grouped for comparison', () => {
  assert.equal(groupConfirmation('65WQLQZX'), '65WQ LQZX');
  assert.equal(groupConfirmation('abcd efgh'), 'abcd efgh');
});
