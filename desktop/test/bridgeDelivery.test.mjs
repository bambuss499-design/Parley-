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
  const sendAt = content.indexOf('const sent = await sendComposedMessage(');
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
  assert.match(app, /const next = pendingToolDeliveries\.current\.shift\(\);/);
  // And it is triggered by the save completing, not by a timer that might race.
  assert.match(app, /setTimeout\(\(\) => flushToolDeliveriesRef\.current\(\), 0\)/);
  // A stuck flag must delay a result, never lose it, so the queue is retried.
  assert.match(app, /pendingToolDeliveries\.current\.length\) flushToolDeliveriesRef\.current\(\)/);
});

test('the queue is not stranded by a stream flag that never cleared', () => {
  // The delivery flush used to bail on remoteBusy as well, which is set for the
  // whole of a generation and cleared in a finally that a cancelled stream can
  // skip. A leftover true strandsthe queue forever, which looks exactly like a
  // result that was never sent.
  const flushAt = app.indexOf('flushToolDeliveriesRef.current = () => {');
  const body = app.slice(flushAt, flushAt + 900);
  // A busy flag left set is exactly what strands the queue, and remoteBusy is
  // set for a whole generation and cleared in a finally a cancelled stream can
  // skip. Only the two states that genuinely mean "cannot send right now" hold.
  assert.match(body, /if \(answerSavePending\.current \|\| activeStreamRef\.current \|\| remoteBusy\.current\) return;/);
  // And the watchdog clears all three if a turn goes silent, so even those two
  // cannot hold it forever.
  const release = app.slice(app.indexOf('if (silentFor < 180_000) return;'));
  assert.match(release.slice(0, 700), /remoteBusy\.current = false;/);
  assert.match(release.slice(0, 700), /flushToolDeliveriesRef\.current\(\);/,
    'the release drains the queue');
  // And the retry loop keeps trying while anything is queued.
  assert.match(app, /setInterval\(\(\) => \{/, 'the queue has a retry timer');
});

test('the bridge queues a prompt instead of refusing a stale heartbeat', () => {
  // This is the actual drop. enqueue_prompt refused any prompt when the last
  // heartbeat was over ten seconds old. The extension does not beat while it is
  // reading a long answer out of the tab, and a tool call is approved at the end
  // of a reply, so the result was refused at the moment it was created.
  const bridge = fs.readFileSync(
    path.join(root, 'src-tauri/src/bridge.rs'),
    'utf8'
  );
  assert.match(bridge, /let ever_connected = g\.status\.last_heartbeat_ms > 0;/);
  assert.doesNotMatch(bridge, /saturating_sub\(g\.status\.last_heartbeat_ms\) <= 10_000/,
    'the ten-second refusal is what dropped the result');
  assert.match(bridge, /if !ever_connected \{/, 'only a never-seen extension is refused');
});

test('a stored reply keeps the tool request, so the next turn can see it', () => {
  // This is the actual reason the result never reached the model. When a reply
  // was ONLY a tool request, stripping the block before saving left an empty
  // string; an empty assistant message is dropped from the prompt history; so
  // the model was handed `[Tool result] ...` with no record of ever asking.
  //
  // The rule now: store what the model wrote, strip only what is displayed.
  const bubble = fs.readFileSync(path.join(root, 'src/components/MessageBubble.tsx'), 'utf8');
  assert.match(bubble, /stripToolRequestBlocks/, 'the bubble removes the block');
  assert.doesNotMatch(app, /answerText = stripRobloxToolCall\(answerText\)/,
    'the stored text must not be stripped');
  assert.match(app, /const finalContent = rawFinal;/, 'the bridge stores the raw reply');
  assert.match(app, /const keepFullAnswer = answerText;/, 'the local path stores the raw reply');
});

test('a reply that only asked for a tool is not discarded as empty', () => {
  // The empty-answer guard fired before the request was ever recorded, so the
  // row was never saved and the auto-run never happened.
  assert.match(app, /const askedToRun = Boolean\(robloxRequest && !robloxRequestProblem/);
  assert.match(app, /if \(!finished\.content\.trim\(\) && !askedToRun\)/,
    'a reply that asked for something is not empty');
});

test('the instruction block never renders inside the message box', () => {
  // The box is a contenteditable, so the text is visible for as long as it takes
  // to press send. It must be hidden AFTER the write, because setInputValue
  // replaces the whole box: hiding first hides nodes that are then thrown away.
  assert.match(content, /function hideInstructionsInComposer/);
  const writeAt = content.indexOf('setInputValue(inputEl, composed);');
  const after = content.indexOf('hideInstructionsInComposer(inputEl);', writeAt);
  assert.ok(after > writeAt, 'hidden after the text is in the box');
  // And the composer path must never use the loose sentinel match, because the
  // person's own sentence is in the same tree: a sentinel there hides their
  // message and the send has nothing to send.
  assert.match(content, /function looksLikeInstructionText\(text, inComposer = false\)/);
  assert.match(content, /if \(!inComposer\) \{/,
    'the sentinel match is transcript-only');
  const fn = content.slice(content.indexOf('function hideInstructionsInComposer'));
  assert.match(fn.slice(0, 1800), /looksLikeInstructionText\(text, true\)/,
    'the composer passes the strict flag');
  // Not display:none: innerText is empty for such a node and the page could
  // submit the message without the instructions.
  assert.doesNotMatch(fn.slice(0, 2200), /style\.setProperty\("display"/);
  assert.match(fn.slice(0, 2200), /opacity/);
});

test('a send keeps pressing instead of waiting for the card', () => {
  // An earlier attempt waited up to ninety seconds for the card and then
  // returned a failure that ended the turn. If the card detector was wrong for
  // any reason, nothing was ever sent - which is exactly what happened.
  //
  // The card does not need detecting at all. A press that lands on it does
  // nothing, so the loop presses again until it takes.
  const fn = content.slice(content.indexOf('async function sendComposedMessage('));
  const body = fn.slice(0, 2400);
  assert.match(body, /for \(let attempt = 0; attempt < 12; attempt \+= 1\)/);
  assert.match(body, /btn\.click\(\)/, 'it presses');
  assert.match(body, /if \(sendIsUnderway\(inputEl\)\) return true;/, 'and checks');
  assert.doesNotMatch(body, /while \(taskCardIsBlocking/, 'no waiting on the card');
  // The first press is immediate: no delay before the loop.
  assert.ok(body.indexOf('btn.click()') < body.indexOf('await sleep(attempt'), 'not delayed');
});

test('direct mode is allowed: the send never refuses on mode', () => {
  // The extension used to end the turn with an error whenever the open tab was
  // not in Agent Mode. Direct mode is a supported mode, so that refused to send
  // at all - the same failure as the card gate, for the same reason.
  assert.doesNotMatch(content, /Agent Mode Only/);
  const gateAt = content.indexOf('if (job.requireAgentMode)');
  // Just the block: anything past it is the next check, which may legitimately
  // report its own failure.
  const gate = content.slice(gateAt, content.indexOf('const inputEl', gateAt));
  const body = gate;
  assert.doesNotMatch(body, /sendError\(/, 'the mode check never refuses');
  assert.match(body, /await ensureAgentMode\(\);/, 'at most a best-effort switch');
  // And the bridge no longer asks for the requirement in the first place.
  const lib = fs.readFileSync(path.join(root, 'src-tauri/src/lib.rs'), 'utf8');
  assert.match(lib, /require_agent_mode: false/);
  // The setup checklist must not call a working tab incomplete.
  const exp = fs.readFileSync(
    path.join(root, 'src/components/ExperimentalView.tsx'),
    'utf8'
  );
  assert.match(exp, /checks\.slice\(0, -1\)\.every/, 'the mode check is not a requirement');
  assert.doesNotMatch(exp, /Agent Mode Only/);
});

test('an unconfirmed send does not end the turn', () => {
  // This was the bug that stopped every message: a wrong reading of the composer
  // refused a message that had already gone, and the turn ended.
  const call = content.slice(content.indexOf('const sent = await sendComposedMessage('));
  const body = call.slice(0, 1200);
  assert.doesNotMatch(body, /sendError\(/, 'never a hard failure');
  assert.match(body, /PARLEY_STREAM_UPDATE/, 'it records the doubt and carries on');
  assert.match(body, /may not have left the arena\.ai tab/);
});

test('a send is confirmed by the box emptying or a stop control', () => {
  assert.match(content, /function sendIsUnderway\(inputEl\)/);
  const fn = content.slice(content.indexOf('function sendIsUnderway('));
  assert.match(fn.slice(0, 500), /if \(composerIsEmpty\(inputEl\)\) return true;/);
  assert.match(fn.slice(0, 500), /if \(findStopButton\(\)\) return true;/,
    'a reply being generated is proof the message went');
});

test('the box is read without the hidden instruction block', () => {
  // The instructions are hidden with opacity, and innerText includes such a node.
  // Reading innerText directly reported the box as full forever, so no send could
  // ever be confirmed.
  assert.match(content, /function composerText\(inputEl\)/);
  const fn = content.slice(content.indexOf('function composerText('));
  assert.match(fn.slice(0, 1400), /getAttribute\(HIDDEN_ATTR\) === "1"/,
    'hidden nodes are skipped');
  assert.doesNotMatch(content, /function composerIsEmpty\(inputEl\) \{\s*if \(!inputEl\) return true;\s*const text = \(inputEl\.value/,
    'the old innerText read is gone');
});

test('the bridge does not hand out a prompt while a card is unanswered', () => {
  // The other half: the job arrives before the answer does. Enqueueing does not
  // block, so the gate has to be at hand-out.
  const bridge = fs.readFileSync(path.join(root, 'src-tauri/src/bridge.rs'), 'utf8');
  assert.match(bridge, /let card_blocking = g\.choices\.iter\(\)\.any\(\|c\| c\.chosen\.is_none\(\)\)/);
  // Bounded, or it is a deadlock: an unanswerable card would hold every later
  // prompt forever.
  assert.match(bridge, /now_ms\(\)\.saturating_sub\(g\.choice_seen_at\) < 120_000/);
  assert.match(bridge, /if g\.choices\.is_empty\(\) \{\s*g\.choice_seen_at = 0;/);
  const gates = bridge.match(/&& !card_blocking \{/g) || [];
  assert.equal(gates.length, 2, 'both hand-out paths wait for the answer');
  // It cannot wedge: a card that the page dismissed is pruned every heartbeat.
  assert.match(bridge, /Some\(seen\) => g\.choices\.retain\(\|c\| c\.choice_id == seen\),/);
  assert.match(bridge, /None => g\.choices\.clear\(\),/);
});
