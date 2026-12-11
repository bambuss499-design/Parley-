// The complaint was "it keeps hitting the max text thingy when i cant increase
// it", while building a prototype. Three ceilings were involved and only one was
// the setting. These lock all three.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = dirname(fileURLToPath(import.meta.url));
const budget = readFileSync(resolve(ROOT, '../src/outputBudget.ts'), 'utf8');
const providers = readFileSync(resolve(ROOT, '../src-tauri/src/providers.rs'), 'utf8');
const db = readFileSync(resolve(ROOT, '../src-tauri/src/db.rs'), 'utf8');
const settings = readFileSync(resolve(ROOT, '../src/components/SettingsView.tsx'), 'utf8');

test('a new install gets a budget that finishes a file, not a paragraph', () => {
  // 4096 is a chat answer. The person was asking for a game prototype and getting
  // a paragraph and a half per turn.
  assert.match(db, /unwrap_or\(16384\)/, 'the stored default is 16384');
  assert.doesNotMatch(db, /unwrap_or\(4096\)/, 'the old default is gone');
  assert.match(budget, /DEFAULT_OUTPUT_TOKENS = 16384/);
});

test('the ceiling is the one the models actually have', () => {
  // Opus 5.5 writes 128K in one response. A ceiling below that means Parley
  // refuses to ask for output the provider would happily produce.
  assert.match(budget, /MAX_OUTPUT_TOKENS = 131072/);
  assert.match(settings, /max=\{MAX_OUTPUT_TOKENS\}/, 'the input uses it');
  assert.doesNotMatch(settings, /32768/, 'the old ceiling is gone');
});

test('a cut-off reply is continued instead of abandoned', () => {
  // Three continuations at 4096 is about a third of a small script, and then the
  // app showed an error blaming a setting that was already at its maximum.
  assert.match(providers, /continuations < 24/, 'the continuation limit is work-sized');
  assert.doesNotMatch(providers, /continuations < 3\b/, 'the old limit is gone');
  assert.match(budget, /MAX_CONTINUATIONS = 24/);
});

test('running out of room is a note, not an error', () => {
  // The old path returned Err, which became a red toast telling the person to
  // raise a setting they had already maxed. That is a dead end, not advice.
  const tail = providers.slice(providers.indexOf('if stop == Stop::Truncated && !round_text.is_empty()'));
  const branch = tail.slice(0, tail.indexOf('let mut watchdog'));
  assert.doesNotMatch(branch, /return Err/, 'being cut off is not a failure');
  assert.match(branch, /was continued \{continuations\} times/, 'the transcript says what happened');
  // And it must not fire when there is no text, or the note is the whole answer.
  assert.match(providers, /Stop::Truncated && !round_text\.is_empty\(\)/);
});

test('asking for more than a model writes is clamped, not rejected', () => {
  // Anthropic errors on a max_tokens above the model ceiling. Without this clamp,
  // raising the setting to its new maximum would break every Anthropic request.
  assert.match(providers, /max_tokens\.clamp\(1, 128_000\)/);
  assert.match(providers, /wanting_more_output_than_the_model_writes/);
});

test('the setting says what it does and offers the useful value', () => {
  assert.match(settings, /Answer length/);
  assert.match(settings, /Raise to \{DEFAULT_OUTPUT_TOKENS\.toLocaleString\(\)\}/,
    'there is a one-click way out of a low stored value');
  // A stored 4096 is not silently rewritten: it is offered, not applied.
  assert.match(budget, /silently changing someone's number is worse/);
});
