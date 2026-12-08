import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const kt = (f) => fs.readFileSync(path.join(root, 'calls/src/main/java/app/parley/calls', f), 'utf8');

test('the listener cannot stop itself on a dropped connection', () => {
  // stopSelf() on the first drop was why a call "kept disconnecting" with no way
  // back: the service that owns the retry loop was the thing being killed.
  const service = kt('CallListenerService.kt');
  // Strip comments first: the doc comment explains the removed call, and a
  // naive match on the whole file would fail on its own explanation.
  const code = service.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /stopSelf\s*\(/, 'the service must not kill itself');
  assert.match(service, /START_STICKY/, 'Android must be allowed to restart it');
  assert.match(service, /Reconnect\.arm/);
});

test('a drop schedules a retry instead of giving up', () => {
  const hub = kt('ConnectionHub.kt');
  assert.match(hub, /Reconnect\.onDropped\(\)/, 'a drop must arm the retry loop');
  assert.match(hub, /Reconnect\.onConnected\(\)/);
  // The old code tore down the service from the status handler.
  assert.doesNotMatch(hub, /connectionLost\(\)/, 'nothing may stop the listener on a drop');
});

test('reconnect reads the preferences the UI actually writes', () => {
  // These were different files, so the retry loop always found no address and
  // gave up silently. This is the bug that made the loop useless even when it ran.
  const hub = kt('ConnectionHub.kt');
  const activity = kt('MainActivity.kt');
  const hubPrefs = /getSharedPreferences\(SETTINGS_PREFS/.test(hub);
  assert.ok(hubPrefs, 'hub must read the shared settings file');
  assert.match(hub, /SETTINGS_PREFS = "calls_settings"/);
  assert.match(activity, /getSharedPreferences\("calls_settings"/);
});

test('an invitation rings even when the service is not running', () => {
  const hub = kt('ConnectionHub.kt');
  const alerts = kt('CallAlerts.kt');
  // Gating the ring on serviceActive is what left phones silent.
  const ring = hub.slice(hub.indexOf('val rang = CallAlerts.ring'));
  assert.ok(!/serviceActive/.test(ring.slice(0, 200)), 'ringing must not require the service');
  assert.match(alerts, /RingtoneManager/, 'it has to make a sound');
  assert.match(alerts, /VibrationEffect/, 'and a buzz');
  assert.match(alerts, /setFullScreenIntent/, 'and reach the lock screen');
});

test('notification permission is requested at launch, not behind a button', () => {
  const activity = kt('MainActivity.kt');
  const onStart = activity.slice(activity.indexOf('override fun onStart()'), activity.indexOf('override fun onNewIntent'));
  assert.match(onStart, /POST_NOTIFICATIONS/, 'without this the phone cannot ring at all');
});

test('the call screen is a call screen', () => {
  const screen = fs.readFileSync(path.join(root, 'calls/src/main/java/app/parley/calls/CallScreen.kt'), 'utf8');
  for (const part of ['formatElapsed', 'Waveform', 'onEnd', 'onMute']) {
    assert.ok(screen.includes(part), `call screen is missing ${part}`);
  }
  assert.match(screen, /0xFFC62828/, 'the end button is the red a call app uses');
  const activity = kt('MainActivity.kt');
  assert.match(activity, /CallScreen\(/, 'the voice screen must render it');
});

test('speech asks for a language the engine understands, and more candidates', () => {
  const voice = kt('VoiceSession.kt');
  // A full region tag (en-GB) made engines without that exact model fall back
  // badly; a bare language is understood everywhere. It was also only set when
  // actually known, rather than forced.
  assert.match(voice, /putExtra\(RecognizerIntent\.EXTRA_LANGUAGE, tag\)/);
  assert.doesNotMatch(voice.replace(/\/\/.*$/gm, ''), /toLanguageTag\(\)/);
  assert.match(voice, /EXTRA_MAX_RESULTS/);
  // Asking for offline on a device with no offline model was making it worse.
  assert.match(voice, /EXTRA_PREFER_OFFLINE, offline/);
  // A minimum utterance length chopped the first word off every sentence.
  assert.doesNotMatch(
    voice.slice(voice.indexOf('startListening')).replace(/\/\/.*$/gm, ''),
    /EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS/
  );
});

test('a spoken answer is requested in spoken form', () => {
  const app = fs.readFileSync(path.join(root, 'desktop/src/App.tsx'), 'utf8');
  const tool = fs.readFileSync(path.join(root, 'desktop/src/parleyToolCall.ts'), 'utf8');
  assert.match(app, /SPOKEN_ANSWER_INSTRUCTION/);
  assert.match(app, /spokenRequest\.current = true/);
  assert.match(tool, /No markdown, headings, bullet points/);
  assert.match(tool, /two or three sentences/);
});
