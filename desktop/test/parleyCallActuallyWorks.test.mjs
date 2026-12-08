import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { withParleyTools } from '../src/behavior.ts';
import { PARLEY_CALL_PROTOCOL, parseParleyToolCall } from '../src/parleyToolCall.ts';

const behavior = fs.readFileSync(new URL('../src/behavior.ts', import.meta.url), 'utf8');
const app = fs.readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

test('the call protocol is present even before a phone is paired', () => {
  // This is the bug the user hit: they paired, then asked to be called, and the
  // model said it had no way to call. The protocol was only added when the app
  // already believed a phone was paired, and that belief was read once at launch.
  const prompt = withParleyTools('You are Parley.', false, PARLEY_CALL_PROTOCOL);
  assert.ok(prompt.includes('parley_call'), 'protocol must survive an unpaired phone');
  const paired = withParleyTools('You are Parley.', true, PARLEY_CALL_PROTOCOL);
  assert.ok(paired.includes('parley_call'));
});

test('the protocol forbids claiming it cannot call', () => {
  assert.match(PARLEY_CALL_PROTOCOL, /You can always do this/);
  assert.match(PARLEY_CALL_PROTOCOL, /Never say you cannot make calls/);
});

test('the request the protocol advertises is the request the parser reads', () => {
  const block = PARLEY_CALL_PROTOCOL.match(/```json\n([\s\S]*?)\n```/)[1];
  const action = parseParleyToolCall(block);
  assert.equal(action?.tool, 'parley_call');
  assert.equal(action?.action, 'invite');
});

test('pairing now reaches the chat instead of being read once', () => {
  assert.match(app, /onCallsPairing/);
  assert.match(app, /event\.state === 'paired'/);
  assert.match(behavior, /_phonePaired: boolean/);
});

test('a call starts the listener rather than failing on a dead one', () => {
  const fn = app.slice(app.indexOf('const runParleyCall'));
  const body = fn.slice(0, fn.indexOf('const stopAwayInvitation'));
  assert.match(body, /calls_is_live/);
  assert.match(body, /calls_resume_connection/);
  // The resume must happen before the invite.
  assert.ok(body.indexOf('calls_resume_connection') < body.indexOf('calls_invite_voice_chat'));
});
