// Three bugs from one session, all in the extension.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = dirname(fileURLToPath(import.meta.url));
const content = readFileSync(resolve(ROOT, '../extension/content.js'), 'utf8');
const app = readFileSync(resolve(ROOT, '../src/App.tsx'), 'utf8');
const chat = readFileSync(resolve(ROOT, '../src/robloxChat.ts'), 'utf8');

test('every turn carries the instructions, not just the first', () => {
  // Deduplicating the instruction block meant turn two had none. The model then
  // had no idea it was a Studio chat and answered "Arena doesn't offer a Roblox
  // Studio connector", because from its side that is exactly what it saw.
  const send = content.slice(content.indexOf('const instructions = typeof job.instructions'));
  const branch = send.slice(0, send.indexOf('await pasteImagesIfPresent'));
  assert.match(branch, /if \(instructions\) \{/, 'instructions are sent whenever present');
  assert.doesNotMatch(branch, /instructionKey/, 'no dedupe key');
  assert.doesNotMatch(content, /lastInstructionsKey/, 'and no remembered key to skip with');
});

test('the instructions are hidden in the tab, not just marked', () => {
  assert.match(content, /function hideInstructionEcho/, 'there is a hider');
  assert.match(content, /function sweepInstructionNodes/);
  assert.match(content, /el\.style\.display = "none"/, 'the block is actually hidden');
  // Called on every prompt, so a re-render is covered.
  const send = content.slice(content.indexOf('const instructions = typeof job.instructions'));
  assert.match(send.slice(0, 1800), /hideInstructionEcho\(\)/, 'called when a prompt is sent');
  // And the innermost node wins, so the person's own sentence is not hidden.
  // This used to assert the literal `smallest` variable, which pinned the
  // implementation that could not match a marker split across nodes. The
  // invariant is the one below: a node with no matching child is the one hidden.
  assert.match(content, /hasMatchingChild/);
  assert.match(content, /if \(!hasMatchingChild\) deepest\.push\(el\)/,
    'the message is not hidden wholesale');
});

test('a card is announced even while a turn is still finishing', () => {
  // `activePromptId` stays set through the streaming phase. Requiring it to be
  // null announced the first card and dropped every later one, which is exactly
  // "the auto yes/no only works on the first message".
  const announce = content.slice(content.indexOf('function announceChoiceIfAny'));
  const head = announce.slice(0, 400);
  assert.doesNotMatch(head, /if \(activePromptId\) return;/,
    'the mid-turn guard is what limited it to the first message');
  assert.match(head, /reportableChoice\(\)/);
});

test('an answer is not blocked by the card having re-rendered', () => {
  // The id belongs to the element. The page re-renders between the card being
  // reported and the answer arriving, so an exact id match failed and the click
  // never happened even though the card and its button were on screen.
  const apply = content.slice(content.indexOf('function applyChoice'));
  const body = apply.slice(0, apply.indexOf('button.click()'));
  assert.doesNotMatch(body, /live\.choiceId !== choiceId/, 'an exact id is not required');
  assert.match(body, /const button = live\.buttons\.find/, 'the label on the live card is');
  assert.match(body, /if \(!button\) return false;/, 'and a card that is gone presses nothing');
});

test('the answer memory expires, so a later card is never mistaken for it', () => {
  assert.match(content, /function wasJustAnswered/);
  assert.match(content, /Date\.now\(\) - entry\.at > 8000/, 'an answer stops counting after 8s');
  assert.match(content, /answeredCards\.set\(choiceId, \{ chosen, at: Date\.now\(\) \}\)/,
    'entries carry a time');
  assert.match(content, /answeredCards\.delete\(choiceId\)/, 'and are dropped when stale');
});

test('the bridge is told what a Studio chat is, and what to say when it is not', () => {
  // Read from the ref: `robloxTools` is state captured when this closure was
  // made, so on the turn after connecting it is still empty and the short block
  // then says Studio is not connected, on a live connection.
  assert.match(app, /robloxCompactInstructions\(liveTools, \{ animation: animationTurn \}\)/,
    'the bridge gets the short block, which is cheap enough to repeat');
  // The answer the person got was about Arena connectors. That is a different
  // product's wording, and it must be named as wrong so the model does not use it.
  assert.match(chat, /Do not say anything about Arena connectors/);
  assert.match(chat, /Roblox Studio is not connected in Parley/);
});
