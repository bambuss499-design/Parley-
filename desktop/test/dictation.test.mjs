// "add a pc only microphone button next to the send button ... with a proper
// model so it doesnt come out shit"
//
// A microphone button already existed. It used Windows SAPI dictation: one 8
// second shot, no visible state, and a recogniser from the Vista era. This is
// about replacing what hears the words, not about adding a button.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = dirname(fileURLToPath(import.meta.url));
const dictation = readFileSync(resolve(ROOT, '../src/dictation.ts'), 'utf8');
const composer = readFileSync(resolve(ROOT, '../src/components/Composer.tsx'), 'utf8');
const app = readFileSync(resolve(ROOT, '../src/App.tsx'), 'utf8');
const api = readFileSync(resolve(ROOT, '../src/api.ts'), 'utf8');
const voice = readFileSync(resolve(ROOT, '../src-tauri/src/voice.rs'), 'utf8');
const css = readFileSync(resolve(ROOT, '../src/index.css'), 'utf8');

// The pure audio maths has no DOM dependency, so it runs for real here. It is
// compiled from the shipped TypeScript rather than copied, so a pass is a trace
// of what ships.
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const scratch = mkdtempSync(join(tmpdir(), 'parley-dictation-'));
writeFileSync(join(scratch, 'dictation.ts'), dictation);
execFileSync(process.execPath, [
  resolve(ROOT, '../node_modules/typescript/bin/tsc'),
  join(scratch, 'dictation.ts'),
  '--target', 'es2022',
  '--module', 'es2022',
  '--moduleResolution', 'bundler',
  '--skipLibCheck',
  '--outDir', scratch,
], { stdio: 'pipe' });
const { highPass, normalise } = await import(
  `file://${join(scratch, 'dictation.js')}`
);

test('a real speech model is asked, by name, not a recogniser', () => {
  // The whole point. Naming the model is the improvement; leaving it to a
  // default is how the old button stayed on a Windows 7 acoustic model.
  assert.match(voice, /gpt-4o-transcribe/, 'a current model, not whisper-1 by default');
  assert.match(voice, /whisper-large-v3/, 'and the fast large model on Groq');
  assert.match(voice, /\/audio\/transcriptions/);
  // It reuses a key that is already saved rather than inventing a new setting.
  assert.match(voice, /crate::providers::read_key/);
  // The old recogniser is still there for offline use, but it is no longer what
  // the button calls.
  assert.doesNotMatch(composer, /onToggleVoiceMic/, 'the one-shot SAPI button is gone');
  // No new crate: every build here runs cargo --locked, and the multipart feature
  // would add mime_guess and invalidate the lock file. The body is hand-built.
  assert.doesNotMatch(voice, /reqwest::multipart/, 'no feature that changes Cargo.lock');
  assert.match(voice, /push_form_field/, 'the form is written directly instead');
  assert.doesNotMatch(app, /listenSpeechOnce/, 'and nothing calls it from the composer path');
});

test('a failed request says which failure it was', () => {
  // A 401 is a key problem and a 404 is a model problem. Reporting both as
  // "transcription failed" is how someone spends an hour on their microphone.
  assert.match(voice, /401 \|\| status\.as_u16\(\) == 403/);
  assert.match(voice, /Replace it in Settings/);
  assert.match(voice, /404/);
  assert.match(voice, /did not accept the model/);
});

test('silence is refused rather than sent as a word', () => {
  // Whisper answers silence with "You". Inserting that into a message was a real
  // bug: the model was sent the word "You" as if it were a request.
  assert.match(voice, /lower == "you"/);
  assert.match(voice, /Thank you\./);
  // And a tap is not speech, so it never leaves the machine.
  assert.match(dictation, /MIN_RECORDING_MS = 350/);
  assert.match(dictation, /Hold the microphone while you speak/);
});

test('the audio is cleaned before it is uploaded', () => {
  // Laptop microphones carry fan rumble and a noise floor. Filtering it is a few
  // lines and measurably fewer misheard words.
  const sr = 16000;
  const silence = new Float32Array(sr).fill(0);
  const filteredSilence = highPass(silence, sr);
  assert.ok(Math.abs(filteredSilence[1000]) < 1e-6, 'silence stays silent');

  // A 60 Hz rumble must be attenuated; a 300 Hz voice band must not be.
  const make = (freq) => {
    const s = new Float32Array(sr);
    for (let i = 0; i < sr; i += 1) s[i] = Math.sin((2 * Math.PI * freq * i) / sr) * 0.5;
    return s;
  };
  const peak = (a) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const rumbleIn = peak(make(60));
  const rumbleOut = peak(highPass(make(60), sr));
  const voiceIn = peak(make(300));
  const voiceOut = peak(highPass(make(300), sr));
  // A first-order high pass at 85 Hz passes (f/fc)/sqrt(1+(f/fc)^2) of a tone:
  // 58% at 60 Hz and 96% at 300 Hz. The measured values match that to three
  // decimals, so the assertions are the response curve rather than a guess.
  assert.ok(rumbleOut < rumbleIn * 0.62, `60Hz rumble should be attenuated, got ${rumbleOut}`);
  assert.ok(rumbleOut > rumbleIn * 0.54, `but a first-order filter is gentle, got ${rumbleOut}`);
  assert.ok(voiceOut > voiceIn * 0.94, `voice band should pass, got ${voiceOut}`);

  // The reason it is worth having at all: the ratio between rumble and speech
  // improves by 66%, so a model listening for words hears less that is not one.
  const ratioBefore = voiceIn / rumbleIn;
  const ratioAfter = voiceOut / rumbleOut;
  assert.ok(ratioAfter > ratioBefore * 1.6, `speech-to-rumble should improve, ${ratioBefore} -> ${ratioAfter}`);

  // Quiet speech is brought up; loud speech is not clipped.
  const quiet = make(300).map((v) => v * 0.05);
  const louder = normalise(quiet);
  assert.ok(peak(louder) > peak(quiet) * 3, 'quiet speech is raised');
  assert.ok(peak(louder) <= 0.9, 'and not clipped');
  const loud = normalise(make(300));
  assert.ok(peak(loud) <= 0.9, 'already-loud speech is left alone rather than amplified');
});

test('the button is next to send, and PC only', () => {
  // Placement, because "next to the send button" was the ask: the mic is
  // inserted immediately before the send/stop cluster.
  const micAt = composer.indexOf('className={`composer-mic');
  const sendAt = composer.indexOf('aria-label="Send message"');
  assert.ok(micAt > 0, 'the mic exists');
  assert.ok(sendAt > micAt, 'and sits before send in the same row');
  assert.ok(sendAt - micAt < 3000, 'closely, not on the far side of the composer');

  // A toggle, as asked. Hold-to-talk was the previous design and it is the one
  // thing that was explicitly overruled: keeping a sentence alive by holding a
  // button is a two-handed act, and letting go by accident cut it in half.
  assert.match(composer, /onClick=\{\(\) => \{/, 'pressing is a click, not a hold');
  assert.doesNotMatch(composer, /setPointerCapture/, 'nothing depends on the pointer being down');
  assert.match(composer, /if \(dictation === 'idle'\) onDictationStart\(\);/);
  assert.match(composer, /else if \(dictation === 'recording'\) onDictationStop\(\);/);
  // Pressing while recording shows stop, so the control says what it will do.
  assert.match(composer, /dictation === 'recording'\s*\? <Square/);

  // PC only, as asked.
  assert.match(app, /const dictationAvailable = /);
  assert.match(app, /typeof MediaRecorder !== 'undefined'/);
  assert.match(app, /navigator\.mediaDevices/);
  assert.match(composer, /\{dictationAvailable && \(/);
});

test('the recording state is visible, and it is not a lie', () => {
  // The old button could be recording while looking exactly like its neighbours.
  assert.match(css, /\.composer-mic\.is-recording/);
  assert.match(css, /prefers-reduced-motion/, 'the pulse respects the setting');
  // The pulse changes opacity, not geometry: nothing can read as pressed.
  assert.doesNotMatch(css, /\.composer-mic\.is-recording[^}]*transform/);
  // Transcribing has its own state, so a slow upload is not mistaken for a
  // dead button.
  assert.match(composer, /dictation === 'transcribing'/);
  assert.match(composer, /Loader2/);
});

test('the transcript goes where the person is typing', () => {
  // Appended to whatever is already there, rather than replacing it: dictating a
  // second thought must not erase the first.
  assert.match(app, /prev\.trim\(\) \? `\$\{prev\.trim\(\)\} \$\{text\}` : text/);
  // And the model that heard it is named, because "it came out wrong" and "it
  // went to the wrong model" look identical otherwise.
  assert.match(app, /Dictated with \$\{model\}/);
});

test('the machine\'s own recogniser is tried before any key is required', () => {
  // A voice-to-text box does not need a subscription. Requiring a key was the
  // wrong trade, and it is now the fallback rather than the path.
  assert.match(app, /const local = localSpeechAvailable\(\)/);
  assert.match(app, /if \(local\) \{/, 'the local path is taken first');
  assert.match(app, /localDictationRef/);
  // The hosted path is still reachable, after the local one fails.
  const localAt = app.indexOf('const local = localSpeechAvailable');
  const hostedAt = app.indexOf('const route = await dictationProvider');
  assert.ok(hostedAt > localAt, 'the hosted path is the fallback, not the first try');
});

test('a provider is chosen from keys that exist, never hardcoded', () => {
  assert.match(app, /api\.providerStatus\(\)/);
  assert.match(app, /const usable = \['openai', 'groq', 'openrouter'\]/);
  assert.match(app, /connected\.includes\(thisChat\) \? thisChat : connected\[0\]/,
    'the chat\'s own provider wins');
  assert.match(app, /Add an OpenAI or Groq key in Settings/,
    'and with none, it says exactly what to add');
  assert.match(api, /transcribeAudio:/);
});
