// Two features with one failure mode between them: a model that can ask for
// something it is not allowed to do, or is allowed to do something it cannot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = dirname(fileURLToPath(import.meta.url));
const toolCall = readFileSync(resolve(ROOT, '../src/robloxToolCall.ts'), 'utf8');
const chat = readFileSync(resolve(ROOT, '../src/robloxChat.ts'), 'utf8');
const app = readFileSync(resolve(ROOT, '../src/App.tsx'), 'utf8');
const rust = readFileSync(resolve(ROOT, '../src-tauri/src/roblox.rs'), 'utf8');
const skill = readFileSync(resolve(ROOT, '../src/robloxSkills/animation.ts'), 'utf8');
const settings = readFileSync(resolve(ROOT, '../src/components/SettingsView.tsx'), 'utf8');

const tools = { name: 'x', description: '', inputSchema: {}, requiresApproval: false };

// The predicate is plain TypeScript with no imports; strip annotations and run it.
// From the set to the end of the predicate's body, so the function comes with
// it. Slicing to the word "export function" stops at its doc comment instead.
const code = toolCall.slice(
  toolCall.indexOf('const AUTONOMOUS_TOOLS'),
  toolCall.indexOf('PLAYTEST_LOOP_NOTE =') > 0
    ? toolCall.lastIndexOf('}', toolCall.indexOf('PLAYTEST_LOOP_NOTE =')) + 1
    : toolCall.length
);
// The source is TypeScript; strip the two annotations this block has rather
// than hand-copying the list, which is how the copy would drift.
const js = code
  .replace(/: Set<string>/, '')
  .replace(/\(tool: RobloxTool\): boolean/, '(tool)')
  .replace(/export function runsWithoutAsking/, 'function runsWithoutAsking');
const runsWithoutAsking = new Function(`${js}
  return runsWithoutAsking;`)();

test('starting and stopping a playtest needs no card', () => {
  // The ask, literally. Both directions, because being able to start and not
  // stop is worse than being able to do neither.
  assert.equal(runsWithoutAsking({ ...tools, name: 'start_stop_play' }), true);
  assert.equal(runsWithoutAsking({ ...tools, name: 'get_console_output' }), true);
});

test('a writing tool still asks, even one that is not on the list', () => {
  // Studio's own flag is the authority on whether a tool writes. A tool we have
  // never heard of must be asked about, because that is the case where a guess
  // is expensive.
  assert.equal(runsWithoutAsking({ ...tools, name: 'start_stop_play', requiresApproval: true }), false,
    'Studio says it writes today, so Studio wins');
  assert.equal(runsWithoutAsking({ ...tools, name: 'multi_edit' }), false);
  assert.equal(runsWithoutAsking({ ...tools, name: 'execute_luau' }), false);
  assert.equal(runsWithoutAsking({ ...tools, name: 'a_tool_roblox_added_last_week' }), false,
    'unknown tools ask');
});

test('the rust side agrees with the typescript side', () => {
  // Two lists of the same thing is two chances to disagree. This is the one that
  // decides whether the app shows a card, so it has to match.
  const block = rust.slice(rust.indexOf('let autonomous = matches!'), rust.indexOf('if autonomous { return false; }'));
  for (const name of ['start_stop_play', 'get_console_output', 'screen_capture', 'character_navigation', 'user_keyboard_input', 'user_mouse_input']) {
    assert.match(block, new RegExp(`"${name}"`), `${name} must be unattended in Rust too`);
  }
  assert.doesNotMatch(block, /"multi_edit"|"execute_luau"|"save_place"/,
    'a writing tool must never be in the unattended list');
});

test('an unattended call is actually run, on both model paths', () => {
  // The predicate is worthless if nothing consults it. Both the native path and
  // the bridge path have to run the call rather than setting a pending card.
  assert.match(app, /runsWithoutAsking\(robloxRequest\.tool\)/);
  assert.match(app, /runsWithoutAsking\(bridgeRoblox\.tool\)/);
  // After the save, not on a setTimeout from the completion handler. Firing it
  // early delivered the result with a history that did not contain the request:
  // the model got `[Tool result] ...` and no memory of asking.
  assert.match(app, /if \(robloxAuto && robloxRequest\) \{\s*void runRobloxTool\(robloxRequest\);/);
  assert.match(app, /if \(autoBridgeTool\) void runRobloxTool\(autoBridgeTool\);/);
  assert.doesNotMatch(app, /setTimeout\(\(\) => \{ void runRobloxTool\(/, 'no early fire');
  // And the request must not also become a card.
  assert.match(app, /robloxRequest && !robloxAuto/);
  assert.match(app, /bridgeRoblox && !bridgeProblem && !bridgeAuto/);
});

test('the model is told it may test its own work', () => {
  // A model that does not know asks permission for something it can already do,
  // and the person sees a card that should not exist.
  assert.match(chat, /PLAYTEST_LOOP_NOTE/);
  assert.match(chat, /run with no card, so use them without asking/);
  assert.match(chat, /Do not tell the person to test it for you/);
  assert.match(chat, /and stop it/, 'stopping is the half that is easy to forget');
  // The compact prompt has the short version, or the bridge never learns it.
  assert.match(chat, /run without a card: use them to test your own work/);
});

test('the animation skill has the numbers and not just the advice', () => {
  assert.match(skill, /export const ANIMATION_SKILL = `/);
  // The specific things that were wrong: grip, viewmodel, easing.
  assert.match(skill, /reverse grip/i, 'karambit grip is stated');
  assert.match(skill, /index finger through the ring/i);
  assert.match(skill, /RenderPriority\.Camera\.Value \+ 1/, 'the viewmodel timing value');
  assert.match(skill, /CubicV2/, 'the real enum member');
  assert.match(skill, /has exactly five values/);
  assert.match(skill, /Foot\.X/, 'the ankle counter-rotation');
  // A skill that says "use good easing" is not a skill. There have to be numbers.
  const numbers = skill.match(/\d+(\.\d+)?/g) || [];
  assert.ok(numbers.length > 60, `expected a document of values, found ${numbers.length} numbers`);
});

test('the skill is offered when the turn is about animation, and not otherwise', () => {
  // Sending a thousand words on every turn is a cost with no benefit, and on the
  // bridge it is a visible one because the text rides in a message.
  assert.match(skill, /export function turnNeedsAnimationSkill/);
  assert.match(app, /turnNeedsAnimationSkill/);
  assert.match(chat, /options\.animation === true/);
  // The vocabulary test has to catch the symptom, not only the word, because
  // "the knife is in the wrong place" never says "animation".
  const matcher = skill.slice(skill.indexOf('const ANIMATION_WORDS'));
  for (const word of ['karambit', 'viewmodel', 'stiff', 'slides']) {
    assert.ok(matcher.includes(word), `${word} must trigger the skill`);
  }
});

test('the max output setting is findable and goes high enough', () => {
  // It existed, at the bottom of the Hardware section, labelled "Max Generation
  // Tokens", under a heading about a GTX 1050. The complaint was that it could
  // not be found, which is a different bug from it not existing.
  assert.match(settings, /Answer length/, 'it has its own section now');
  assert.match(settings, /Max output tokens/, 'and a name that says what it is');
  assert.match(settings, /category !== 'general'[\s\S]{0,400}Answer length/,
    'it lives in General & AI, where someone looking for it would go');
  assert.match(settings, /max=\{MAX_OUTPUT_TOKENS\}/, 'the ceiling is high enough to matter');
  assert.doesNotMatch(settings, /32768/, 'the old ceiling is gone, not just relaxed elsewhere');
});
