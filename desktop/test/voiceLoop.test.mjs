import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const phone = fs.readFileSync(path.join(root, 'calls/src/main/java/app/parley/calls/MainActivity.kt'), 'utf8');
const voice = fs.readFileSync(path.join(root, 'calls/src/main/java/app/parley/calls/VoiceSession.kt'), 'utf8');
const desktop = fs.readFileSync(path.join(root, 'desktop/src/App.tsx'), 'utf8');
const callsRs = fs.readFileSync(path.join(root, 'desktop/src-tauri/src/calls.rs'), 'utf8');

/** The body of one `when` branch, up to the next branch. */
function branch(source, name) {
  const start = source.indexOf(`"${name}" ->`);
  assert.ok(start > 0, `no ${name} branch`);
  const rest = source.slice(start);
  const next = rest.slice(1).search(/\n\s{20}"[a-z_]+" ->/);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

test('an answer arrives and the wait flag is RAISED, not cleared', () => {
  const answer = branch(phone, 'assistant_answer');
  // The single bug that made the assistant silent across three builds: this
  // branch cleared the flag that the speak effect requires, so it never fired.
  assert.match(answer, /voiceWaiting = true/, 'the answer must raise the wait flag');
  assert.doesNotMatch(
    answer.replace(/\/\/.*$/gm, ''),
    /voiceWaiting = false/,
    'clearing it here means the answer is never spoken'
  );
});

test('the send acknowledgement does not start or stop the wait', () => {
  const sendResult = branch(phone, 'send_result');
  const code = sendResult.replace(/\/\/.*$/gm, '');
  // send_result means "accepted", not "answered". Raising the flag here made the
  // phone wait for an answer that did not exist; clearing it cancelled the read.
  assert.doesNotMatch(code, /voiceWaiting = true/, 'send_result must not raise the wait');
  assert.match(code, /if \(!data\.optBoolean\("ok"\) && voicePending\) voiceWaiting = false/,
    'a refused send must release the wait');
});

test('the speak effect fires from the flag and clears it after speaking', () => {
  const start = phone.indexOf('LaunchedEffect(waiting, latestAnswer?.id, voice, screenActive, soundEnabled)');
  assert.ok(start > 0, 'the speak effect is missing entirely');
  const body = phone.slice(start, start + 1200);
  assert.match(body, /!waiting/, 'it must gate on the wait flag');
  assert.match(body, /answer\.id == baseline\) return@LaunchedEffect/, 'it must not repeat an old answer');
  // The receiver is a local holding the delegated session: a delegated property
  // cannot be smart cast, so the effect must copy it out before using it.
  const speakCall = body.match(/val (\w+) = voice[\s\S]{0,400}?\1\.speak\(answer\.text\)/);
  assert.ok(speakCall, 'it must actually call speak on the session');
  assert.match(body, /onAnswerSpoken\(\)/, 'and release the call afterwards');
  // Must release even when synthesis fails, or the call sticks on "Thinking".
  const afterSpeak = body.slice(body.indexOf('.speak(answer.text)'));
  assert.ok(afterSpeak.indexOf('onAnswerSpoken') > 0, 'release must not be conditional on success');
});

test('text to speech speaks on the assistant stream, not the silent default', () => {
  // A phone in silent or vibrate mode mutes the default stream: the call rings
  // and then the assistant is inaudible, which read as "I cannot hear it".
  assert.match(voice, /USAGE_ASSISTANT/);
  assert.match(voice, /CONTENT_TYPE_SPEECH/);
});

test('an answer that arrives before the engine is ready is held, not dropped', () => {
  assert.match(voice, /pendingSpeech/, 'a cold engine must queue the answer');
  const speak = voice.slice(voice.indexOf('fun speak(text: String)'));
  assert.match(speak.slice(0, 900), /pendingSpeech = text/, 'speak must queue while warming');
  assert.match(voice, /pendingSpeech\?\.let \{ held ->[\s\S]{0,120}speak\(held\)/, 'and read it once ready');
});

test('the recogniser no longer forces a minimum utterance length', () => {
  // MINIMUM_LENGTH_MILLIS = 3000 made the engine discard the first word and cut
  // the last: "hello" came back as "ill ho".
  const listen = voice.slice(voice.indexOf('recognizer?.startListening'));
  const intent = listen.slice(0, listen.indexOf('})'));
  assert.doesNotMatch(intent, /EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS/, 'a length floor chops speech');
  assert.doesNotMatch(intent, /EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS/, 'let the engine endpoint');
  assert.doesNotMatch(intent.replace(/\/\/.*$/gm, ''), /toLanguageTag\(\)/,
    'a full region tag made engines fall back');
});

test('the desktop pushes the answer after saving it', () => {
  const saveIdx = desktop.indexOf('await api.saveMessage(finished)');
  const notifyIdx = desktop.indexOf("invoke('calls_notify_answer'");
  assert.ok(saveIdx > 0 && notifyIdx > saveIdx, 'the answer must be saved before it is announced');
  assert.match(callsRs, /"type": "assistant_answer"/);
});

test('pairing brings the listener up, or the phone can never be rung', () => {
  const panel = fs.readFileSync(
    path.join(root, 'desktop/src/components/CallsPairingPanel.tsx'), 'utf8'
  );
  const onPaired = panel.slice(panel.indexOf("state === 'paired'"));
  const code = onPaired.slice(0, 1400);
  // Pairing closes the session that carried it. If nothing restarts the
  // listener, the phone is paired and unreachable and no call can be sent.
  assert.match(code, /calls_resume_connection/, 'pairing must restart the listener');
});

test('the detected LAN address is persisted, not only held in state', () => {
  const panel = fs.readFileSync(
    path.join(root, 'desktop/src/components/CallsPairingPanel.tsx'), 'utf8'
  );
  // It was only in React state, so the listener start after pairing read "".
  assert.match(panel, /localStorage\.setItem\('parley\.calls\.lanAddress', chosen\)/,
    'the address has to be readable by the restart path');
});

test('the call notification uses a bitmap, not an unbindable vector', () => {
  const res = path.join(root, 'calls/src/main/res');
  for (const d of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
    assert.ok(
      fs.existsSync(path.join(res, `drawable-${d}/ic_call_notification.png`)),
      `missing ${d} notification icon; a vector here renders blank on some launchers`
    );
  }
  assert.ok(
    !fs.existsSync(path.join(res, 'drawable/ic_call_notification.xml')),
    'the vector must be gone, or it shadows the bitmaps'
  );
});

test('the adaptive icon declares monochrome only where Android understands it', () => {
  // <monochrome> arrived in API 33. Declaring it in a -v26 resource is what made
  // launchers fail to inflate the icon and fall back to the generic Android one.
  for (const module of ['app', 'calls']) {
    const v26 = fs.readFileSync(
      path.join(root, module, 'src/main/res/mipmap-anydpi-v26/ic_launcher.xml'), 'utf8'
    );
    const v33 = fs.readFileSync(
      path.join(root, module, 'src/main/res/mipmap-anydpi-v33/ic_launcher.xml'), 'utf8'
    );
    assert.doesNotMatch(v26, /monochrome/, `${module}: v26 must not use <monochrome>`);
    assert.match(v33, /monochrome/, `${module}: v33 should supply the themed icon`);
  }
});
