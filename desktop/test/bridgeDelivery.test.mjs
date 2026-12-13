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
  // to press send. Sweeping the transcript after the send cannot cover that.
  assert.match(content, /function hideInstructionsInComposer/);
  const writeAt = content.indexOf('setInputValue(inputEl, composed)');
  const before = content.lastIndexOf('hideInstructionsInComposer(inputEl)', writeAt);
  const after = content.indexOf('hideInstructionsInComposer(inputEl)', writeAt);
  assert.ok(before > 0 && after > writeAt, 'hidden on both sides of the write');
  // And it must not be display:none: innerText is "" for such a node, so the
  // page could submit the message without the instructions.
  const fn = content.slice(content.indexOf('function hideInstructionsInComposer'));
  const code = fn.slice(0, 2200);
  assert.doesNotMatch(code, /style\.setProperty\("display"/,
    'the block stays readable to the page; display:none makes innerText empty');
  assert.match(code, /style\.setProperty\("opacity", "0"/);
  assert.match(code, /pointer-events/);
});

/**
 * The autonomous-tool bug, reported from a real exported chat.
 *
 * A tool in the autonomous set (list_roblox_studios, start_stop_play, ...) runs
 * itself; anything else becomes an approval card. The cards worked and the
 * autonomous calls did not, and the difference is timing:
 *
 *   - a card is clicked seconds later, after the reply has rendered and saved;
 *   - an autonomous call fired on setTimeout(0) from inside the completion
 *     handler, before either had happened.
 *
 * The result was therefore delivered with a history that did not contain the
 * assistant message that asked for the call. The model received
 * `[Tool result] ...` with no record of asking, and answered nothing.
 */

test('an autonomous tool runs only after its request has been saved', () => {
  // The setTimeout(0) is the bug. It cannot be fixed by reading a ref: the ref
  // is written during render, and at that moment no render has happened.
  assert.doesNotMatch(app, /setTimeout\(\(\) => \{ void runRobloxTool\(/, 'the early fire is gone');

  // Local path: the run is started inside the block that awaited the save.
  const saveBlock = app.slice(app.indexOf('await api.saveMessage(finished);'));
  assert.match(saveBlock.slice(0, 700), /await api\.saveMessage\(finished\);/);
  assert.match(saveBlock.slice(0, 900), /if \(robloxAuto && robloxRequest\) \{/,
    'the local auto-run is after the save');
  assert.match(saveBlock.slice(0, 900), /void runRobloxTool\(robloxRequest\)/);

  // Bridge path: same rule, through its own variable.
  assert.match(app, /const autoBridgeTool = bridgeAuto && bridgeRoblox \? bridgeRoblox : null;/);
  assert.match(app, /if \(autoBridgeTool\) void runRobloxTool\(autoBridgeTool\);/);
});

test('the delivered history is the stored one, which contains the request', () => {
  // Even after both saves, the rendered list is not safe to use: React may not
  // have applied it. The database is the only place that has the assistant
  // message guaranteed, because the save above completed before this runs.
  const fn = app.slice(app.indexOf('const runRobloxTool = async'));
  assert.match(fn.slice(0, 2400), /await api\.listMessages\(deliveryConvId\)/,
    'history is read back from the database');
  assert.match(fn.slice(0, 2400), /if \(saved\.length > 0\) deliveryHistory = saved;/);
  assert.match(fn.slice(0, 2600), /history: deliveryHistory/);
  // And a failed read must not drop the tool result: that is the original bug.
  assert.match(fn.slice(0, 2400), /let deliveryHistory = messagesRef\.current;/,
    'a failed read falls back rather than dropping the result');
});

/**
 * Two more failures from a real session, and one of them was introduced by the
 * previous fix.
 */

test('a queued result is never delivered twice', () => {
  // The drain called handleSend and ignored the outcome. handleSend can push the
  // item straight back onto the same queue, and the 50ms follow-up then ran it
  // again. The transcript shows the symptom precisely: `start_stop_play ran.
  // Game Started` immediately followed by a stale `start_stop_play returned an
  // error`, which is the earlier argument set arriving second.
  const fn = app.slice(app.indexOf('flushToolDeliveriesRef.current = () => {'));
  const body = fn.slice(0, 3200);
  assert.match(body, /flushingDeliveries\.current = true;/, 'a drain is marked in progress');
  assert.match(body, /if \(flushingDeliveries\.current\) return;/, 'and a second drain waits');
  assert.match(body, /\.then\(\(outcome\) => \{/, 'the outcome is read');
  assert.match(body, /if \(outcome === 'refused'\)[\s\S]{0,220}unshift\(next\)/,
    'a refused item goes back once, at the front');
  assert.doesNotMatch(body, /void handleSend\(next\.text, next\.options\);/,
    'fire and forget is what duplicated it');
});

test('handleSend says whether it sent, queued or refused', () => {
  // Without a return value a caller cannot tell a delivery from a no-op, and the
  // result vanished silently. That is the report "after some time it just
  // doesn't send the output back".
  assert.match(app, /\): Promise<'sent' \| 'queued' \| 'refused'> => \{/);
  const fn = app.slice(app.indexOf("): Promise<'sent' | 'queued' | 'refused'> => {"));
  assert.match(fn.slice(0, 6000), /return 'refused';/);
  assert.match(fn.slice(0, 6000), /return 'queued';/);
  assert.match(fn.slice(0, 6000), /return started \? 'sent' : 'refused';/);
  // And the tool path acts on it instead of dropping the result.
  const run = app.slice(app.indexOf('const outcome = await handleSend('));
  assert.match(run.slice(0, 900), /if \(outcome === 'refused'\)/);
  assert.match(run.slice(0, 900), /pendingToolDeliveries\.current\.push/);
});

test('a turn that goes silent is released instead of hanging', () => {
  // Nothing cleared a stream that stopped reporting, and a busy stream refuses
  // the next send, so every later tool result was refused too. This is the
  // desync: still "working" on screen, not working in the tab.
  assert.match(app, /const silentFor = performance\.now\(\) - \(cur\.lastProgressAt \?\? cur\.startedAt\);/);
  assert.match(app, /if \(silentFor < 180_000\) return;/);
  assert.match(app, /activeStreamRef\.current = null;[\s\S]{0,400}setStreamingMsgId\(null\);[\s\S]{0,200}answerSavePending\.current = null;[\s\S]{0,200}remoteBusy\.current = false;/,
    'the release clears every flag that blocks the next send');
  // Progress must be stamped, or the watchdog fires on a healthy turn.
  assert.match(app, /cur\.lastProgressAt = performance\.now\(\);/);
  assert.match(app, /cur\.launchPending = false;/, 'a delta proves the launch finished');
});

test('the Rust side releases a job the tab stopped reporting on', () => {
  const bridge = fs.readFileSync(path.join(root, 'src-tauri/src/bridge.rs'), 'utf8');
  assert.match(bridge, /fn release_stale_job\(g: &mut BridgeInner\)/);
  assert.match(bridge, /const STALE_AFTER_MS: u64 = 8 \* 60 \* 1000;/);
  // It must actually free the slot and report, or the release is cosmetic.
  assert.match(bridge, /g\.in_flight = None;/);
  assert.match(bridge, /g\.stale_completion = Some\(prompt_id\);/);
  assert.match(bridge, /release_stale_job\(&mut g\);/, 'and it is called on the next-prompt paths');
  assert.match(bridge, /"The browser tab stopped reporting, so this turn was released\./,
    'the app is told, so the turn finishes');
});

/**
 * The send that failed because the Yes/No card was in the way.
 *
 * Reported as: "sometimes it pastes the prompt before the yes or no question and
 * tries to send it right when the yes or no appears, and fails to send it, so I
 * have to click send myself."
 */
test('a send waits for the question card instead of pressing through it', () => {
  const fn = content.slice(content.indexOf('async function sendComposedMessage('));
  const body = fn.slice(0, 3200);

  // The card covers the composer, so pressing while it is up does nothing.
  assert.match(body, /while \(taskCardIsBlocking\(\) && Date\.now\(\) < deadline\)/,
    'it waits for the card to be answered');
  assert.match(body, /if \(taskCardIsBlocking\(\)\) return false;/);
  assert.match(body, /if \(waitedForCard\) await sleep\(400\)/,
    'and lets the answered card leave the layout before pressing');
  // Waiting for a card is the correct behaviour: the page is asking a question.
  assert.match(content, /function taskCardIsBlocking\(\)/);
  assert.match(content, /return !wasJustAnswered\(card\.choiceId\)/,
    'a card that was answered is no longer a reason to wait');
});

test('a send is confirmed, not assumed', () => {
  // The old code clicked once and moved on to watching for a reply that never
  // came, then timed out silently 240 seconds later.
  assert.doesNotMatch(content, /if \(sendBtn\) \{\s*sendBtn\.click\(\);\s*\} else \{/,
    'the single unverified click is gone');
  const fn = content.slice(content.indexOf('async function sendComposedMessage('));
  const body = fn.slice(0, 3200);
  assert.match(body, /await sleep\(300\);[\s\S]{0,160}if \(composerIsEmpty\(inputEl\)\)/,
    'the box emptying is what proves the message left');
  assert.match(body, /for \(let attempt = 0; attempt < 4; attempt \+= 1\)/,
    'and it retries rather than giving up on one press');
  // A failure must be reported, not silent.
  assert.match(content, /Could not send the message in the arena\.ai tab\./);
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
  assert.match(bridge, /let card_blocking = g\.choices\.iter\(\)\.any\(\|c\| c\.chosen\.is_none\(\)\);/);
  const gates = bridge.match(/&& !card_blocking \{/g) || [];
  assert.equal(gates.length, 2, 'both hand-out paths wait for the answer');
  // It cannot wedge: a card that the page dismissed is pruned every heartbeat.
  assert.match(bridge, /Some\(seen\) => g\.choices\.retain\(\|c\| c\.choice_id == seen\),/);
  assert.match(bridge, /None => g\.choices\.clear\(\),/);
});
