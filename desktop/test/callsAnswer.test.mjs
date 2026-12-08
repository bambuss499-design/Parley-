import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rust = fs.readFileSync(new URL('../../desktop/src-tauri/src/calls.rs', import.meta.url), 'utf8');
const lib = fs.readFileSync(new URL('../../desktop/src-tauri/src/lib.rs', import.meta.url), 'utf8');
const app = fs.readFileSync(new URL('../../desktop/src/App.tsx', import.meta.url), 'utf8');
const phone = fs.readFileSync(new URL('../../calls/src/main/java/app/parley/calls/MainActivity.kt', import.meta.url), 'utf8');
const incoming = fs.readFileSync(new URL('../../calls/src/main/java/app/parley/calls/IncomingActivity.kt', import.meta.url), 'utf8');

test('the desktop can push a finished answer to the phone', () => {
  // The send reply only means "accepted"; the answer arrives later and used to
  // reach nobody, so the phone waited forever.
  assert.match(rust, /pub fn calls_notify_answer/);
  assert.match(rust, /"type": "assistant_answer"/);
  // Registered as a command, or the frontend cannot invoke it.
  assert.match(lib, /calls::calls_notify_answer/);
});

test('the desktop calls it when an answer is saved', () => {
  assert.match(app, /calls_notify_answer/);
  // Must be after saveMessage, or the phone could be told about a message that
  // then fails to persist.
  const save = app.indexOf('await api.saveMessage(finished)');
  const notify = app.indexOf("invoke('calls_notify_answer'");
  assert.ok(save > 0 && notify > save, 'notify must follow the save');
});

test('the phone handles the answer and hands it to the speaker', () => {
  assert.match(phone, /"assistant_answer" ->/);
  const handler = phone.slice(phone.indexOf('"assistant_answer" ->'));
  const body = handler.slice(0, handler.indexOf('"autopilot_result"'));
  // This assertion used to require voiceWaiting = false here, which is exactly
  // the bug: the speak effect gates on that flag, so clearing it in the handler
  // meant the answer was received and silently discarded. It must be raised.
  assert.match(body, /voiceWaiting = true/);
  assert.doesNotMatch(body.replace(/\/\/.*$/gm, ''), /voiceWaiting = false/);
});

test('an answered call carries which chat to open', () => {
  assert.match(incoming, /EXTRA_CONVERSATION_ID/);
  assert.match(phone, /const val EXTRA_CONVERSATION_ID/);
  assert.match(phone, /consumeAnsweredConversation/);
  // Read in onNewIntent too, because a call can be answered while open.
  const onNew = phone.slice(phone.indexOf('override fun onNewIntent'));
  assert.match(onNew, /getStringExtra\(EXTRA_CONVERSATION_ID\)/);
});

test('nothing is pushed when no phone is attached', () => {
  const notify = rust.slice(rust.indexOf('pub fn calls_notify_answer'));
  const body = notify.slice(0, notify.indexOf('pub fn calls_invite_voice_chat'));
  assert.match(body, /None => Ok\(\(\)\)/);
});
