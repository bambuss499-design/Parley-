// "Whenever the ai runs a command it makes a new chat and sends the tool result
// there resulting in the model not getting a tool output."
//
// Three separate mechanisms produced that, and each one alone was enough. This
// test fails if any of them comes back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(resolve(ROOT, '../src/App.tsx'), 'utf8');

test('a tool result is delivered into the chat that asked for it', () => {
  // `runRobloxTool` is created inside the event effect, whose deps are
  // [pushToast, stopAutopilot]. That makes its closure a generation behind, and
  // it was reading `activeConvId` from it. Null there means handleSend creates a
  // conversation, which is the new chat the result appeared in.
  assert.match(app, /const activeConvIdRef = useRef<string \| null>\(null\)/);
  assert.match(app, /const deliveryConvId = activeConvIdRef\.current/);
  assert.match(app, /conversationId: deliveryConvId/);
});

test('the model receives the history that contains the request', () => {
  // Same stale closure, second consequence: `messages` was the array from the
  // render that registered the listener, so the history sent with the result had
  // no reply in it, and the model read a bare result.
  assert.match(app, /const messagesRef = useRef<ChatMessage\[\]>\(\[\]\)/);
  // The rendered list is only a fallback now. It is written during render, and
  // an autonomous tool runs before that render, so it is not a safe source for
  // the history. The database is, because the reply was saved first.
  assert.match(app, /let deliveryHistory = messagesRef\.current;/);
  assert.match(app, /await api\.listMessages\(deliveryConvId\)/);
  assert.match(app, /history: deliveryHistory/);
  // And handleSend must use the history it was given, not its own closure.
  assert.match(app, /const priorHistory = options\?\.history \?\? messages/);
  assert.match(app, /const nextHistory = \[\.\.\.priorHistory, userMsg\]/);
});

test('a result is never dropped by the busy guard or given its own chat', () => {
  // The guard stops two generations overlapping. A tool result arrives while the
  // turn that asked for the tool is still finishing, so it was returning silently:
  // the command ran, nothing went back, and the model waited.
  assert.match(app, /const isToolResult = options\?\.role === 'tool'/);
  assert.match(app, /if \(!isToolResult && \(remoteBusy\.current \|\| activeStreamRef\.current \|\| streamingMsgId\)\)/);

  // A result with no chat is a bug, not a reason to start one.
  assert.match(app, /if \(!convId && isToolResult\)/);
  assert.match(app, /no chat to go back to/);
});

test('the run waits for the request to be committed', () => {
  // A macrotask was not enough. `setTimeout(0)` still runs before React has
  // rendered the finished message, and the ref that holds the rendered list is
  // written during render. The run is now started after the reply is written to
  // the database, which is the only point where the request is guaranteed to
  // exist in the history that goes back with the result.
  assert.ok(app.includes('robloxAuto && robloxRequest) {'), 'the auto-run branch exists');
  assert.ok(app.includes('void runRobloxTool(robloxRequest);'), 'and it runs');
  assert.ok(app.includes('autoBridgeTool'), 'the bridge branch exists');
  const saveAt = app.indexOf('await api.saveMessage(finished);');
  assert.ok(app.indexOf('void runRobloxTool(robloxRequest);') > saveAt,
    'the run is after the save, not on a timer');
  assert.ok(!app.includes('void runRobloxTool(robloxRequest); }, 0);'), 'the timer is gone');
});

test('a decline follows the same delivery rule', () => {
  // A refusal is feedback, and feedback in a new chat is feedback the model never
  // reads. It retries the same call forever, which looks like the tool is broken.
  assert.match(app, /declined that tool call[\s\S]{0,200}conversationId: activeConvIdRef\.current/);
});
