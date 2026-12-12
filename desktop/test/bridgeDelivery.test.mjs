import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
const content = fs.readFileSync(path.join(root, 'extension/content.js'), 'utf8');
const shipped = fs.readFileSync(
  path.join(root, 'src-tauri/resources/extension/content.js'),
  'utf8'
);

/**
 * The two reports from the same message: instructions visible at the top of a
 * new message in the tab, and a tool result that never reaches the model.
 *
 * Both are ordering bugs rather than missing code, which is why they survived a
 * previous fix: the pieces all existed and ran in the wrong order, or never ran
 * at all because the element never matched.
 */

test('an instruction echo is hidden even when markdown splits the marker', () => {
  // Matching the whole marker string was the bug. The page renders the block
  // through markdown, which turns the dashes into a rule and separates the rest
  // into paragraphs, so no element ever held the entire marker.
  assert.match(content, /function looksLikeInstructionText/);
  assert.match(content, /parley instructions\/i|parley instructions\/i\.test/i,
    'the distinctive half of the marker is matched on its own');
  assert.match(content, /not written by you\/i/);
  // Innermost only: hiding the container would hide the person's sentence too.
  assert.match(content, /hasMatchingChild/);
  assert.match(content, /if \(!hasMatchingChild\)/,
    'the outermost element containing the text must not be hidden');
});

test('the sweep runs after the send, not only before it', () => {
  // Calling this before send() meant it looked for an element that had not been
  // rendered yet, which is why a new message still showed the prompt.
  assert.match(content, /function startInstructionEchoSweep/);
  const sendAt = content.indexOf('const sendBtn = findSendButton(inputEl)');
  assert.ok(sendAt > 0);
  const beforeSend = content.lastIndexOf('startInstructionEchoSweep()', sendAt);
  assert.ok(beforeSend > 0, 'sweep is armed as the text is composed');
  // And the repeated sweeps cover the rendering that happens after the click.
  assert.match(content, /Date\.now\(\) - startedAt > 6000/);
  assert.match(content, /setTimeout\(tick, 120\)/);
  assert.doesNotMatch(content, /setInterval\(.*sweepInstructionNodes/,
    'an interval would outlive the turn');
});

test('the bundled extension is the edited one', () => {
  // resources/ is what gets zipped into the installer, so a fix that only
  // touched desktop/extension would not reach an installed copy.
  for (const marker of ['looksLikeInstructionText', 'startInstructionEchoSweep']) {
    assert.ok(shipped.includes(marker), `the shipped copy has ${marker}`);
  }
});

test('a tool result is never dropped while an answer is saving', () => {
  // Answer saving starts the instant a reply finishes, which is the same moment
  // a tool call from that reply is approved. The flag was checked before the
  // tool-result exemption, so the result was rejected in the tick it was made:
  // the command ran, the toast said it ran, and nothing was sent back.
  assert.match(app, /const isToolResult = options\?\.role === 'tool'/);
  const guardAt = app.indexOf('if (answerSavePending.current) {');
  assert.ok(guardAt > 0);
  const after = app.slice(guardAt, guardAt + 400);
  assert.match(after, /if \(!isToolResult\)/,
    'the person still waits; only a tool result is queued');
  assert.match(after, /pendingToolDeliveries\.current\.push/);

  // The exemption must come before the guard, or the guard never sees it.
  const exemptAt = app.indexOf('const isToolResult = options?.role');
  assert.ok(exemptAt < guardAt, 'the role is read before the guard');
});

test('a queued result is sent once the answer has been written', () => {
  assert.match(app, /flushToolDeliveriesRef\.current = \(\) => \{/);
  assert.match(app, /const next = pendingToolDeliveries\.current\.shift\(\)/);
  // One at a time: two results at once is the overlap the busy guard prevents.
  assert.match(app, /if \(answerSavePending\.current \|\| remoteBusy\.current \|\| activeStreamRef\.current\) return;/);
  // And it is triggered by the save completing, not by a timer that might race.
  assert.match(app, /setTimeout\(\(\) => flushToolDeliveriesRef\.current\(\), 0\)/);
});
