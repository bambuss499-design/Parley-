import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source = fs.readFileSync(new URL('../src/awayInvitation.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
const { awayInvitationDue } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
test('invitation requires ten minutes since arming and of Windows inactivity', () => {
  assert.equal(awayInvitationDue(1000, 600999, 600), false);
  assert.equal(awayInvitationDue(1000, 601000, 599), false);
  assert.equal(awayInvitationDue(1000, 601000, 600), true);
  assert.equal(awayInvitationDue(1000, 999, 9999), false);
  assert.equal(awayInvitationDue(1000, 601000, NaN), false);
});
