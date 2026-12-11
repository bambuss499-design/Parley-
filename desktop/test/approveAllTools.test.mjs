// Approve-all, and the tool result that made the chat look broken.
//
// Both are about one mistake: a tool result was being sent as a user turn, so it
// appeared in the person's own bubble and the model answered the bubble instead
// of continuing. These tests are on the shipped sources.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(resolve(ROOT, '../src/App.tsx'), 'utf8');
const history = readFileSync(resolve(ROOT, '../src/chatHistory.ts'), 'utf8');
const types = readFileSync(resolve(ROOT, '../src/types.ts'), 'utf8');
const bubble = readFileSync(resolve(ROOT, '../src/components/MessageBubble.tsx'), 'utf8');
const view = readFileSync(resolve(ROOT, '../src/components/ChatView.tsx'), 'utf8');
const store = readFileSync(resolve(ROOT, '../src/approveAll.ts'), 'utf8');

test('a tool result is a tool turn, not the person speaking', () => {
  assert.match(types, /role: 'user' \| 'assistant' \| 'tool'/,
    'there has to be a role for a result that is neither');
  assert.match(app, /handleSend\([\s\S]{0,40}\$\{header\}\\n\\n\$\{result\.text/, 'the result is sent back');
  // It is sent as a tool turn, with the chat and the history read at the moment
  // the result exists rather than from the closure that ran the tool. A stale
  // conversation id here is a new conversation, which is how a command's output
  // ended up in a chat of its own with the model never seeing it.
  assert.match(app, /role: 'tool', conversationId: deliveryConvId, history: deliveryHistory/,
    'and it is sent as a tool turn, into the chat that asked for it');

  // The old path turned it into a user message with a [Studio] prefix, which is
  // what put a wall of JSON in the person's own bubble.
  assert.doesNotMatch(app, /handleSend\(`\[Studio\] Tool result from/,
    'the persona-voiced result must be gone');
  assert.doesNotMatch(app, /handleSend\(`\[Studio\] Tool error from/);
});

test('a tool result renders folded, out of the message flow', () => {
  assert.match(bubble, /const isTool = message\.role === 'tool'/, 'it has its own branch');
  assert.match(bubble, /<details className="tool-result">/, 'and is closed until asked for');
  assert.match(bubble, /sent back to the model/);
  // It must be handled before the user branch, or it would render as a bubble.
  const isToolAt = bubble.indexOf("const isTool = message.role === 'tool'");
  const userAt = bubble.indexOf('if (isUser) {');
  assert.ok(isToolAt > 0 && isToolAt < userAt, 'the tool branch comes first');
});

test('the history tells a model what a tool result is', () => {
  assert.match(history, /\[Tool result\]/, 'results are framed as results');
  assert.match(history, /message\.role === 'tool'/, 'and recognised by role');
  // Consecutive results are joined: a turn boundary between them helps nobody.
  assert.match(history, /last\.content = `\$\{last\.content\}\\n\\n\$\{turn\.content\}`/);
  // The framing reaches the model as a user turn, because that is what the
  // providers accept; what changes is the text announces itself.
  assert.match(history, /role: 'user', content: framed/);
});

test('approve-all is per chat and off until asked for', () => {
  assert.match(store, /parley\.approveAll\.chat\.\$\{conversationId\}/, 'scoped to one chat');
  assert.match(store, /localStorage\.getItem\(key\(conversationId\)\) === '1'/, 'defaults off');
  assert.match(app, /setApproveAllChat\(approveAllFor\(activeConvId\)\)/, 'and follows the open chat');
  assert.match(app, /clearApproveAll\(id\)/, 'deleting a chat clears its setting');
});

test('approving all runs the pending call and stops the next card', () => {
  assert.match(view, /Approve all in this chat/, 'the button exists on the card');
  assert.match(view, /onApproveAllTools/, 'and is wired');
  assert.match(store, /if \(enabled\) localStorage\.setItem/, 'the setting persists');

  // The effect that makes it real: a pending tool with the flag on must run
  // without waiting for a click.
  assert.match(app, /if \(!approveAllRef\.current\) return;/);
  assert.match(app, /void runRobloxTool\(pendingRobloxTool\)/);

  // The switch has to be visible somewhere other than the card, or a chat that
  // approved once can never be told to ask again without a new tool request.
  assert.match(view, /onToggleApproveAll\?: \(enabled: boolean\) => void/, 'the toggle is a prop');
  assert.match(view, /onChange=\{\(e\) => onToggleApproveAll\(e\.target\.checked\)\}/);
});

test('a declined call is reported as a tool result too', () => {
  // Same delivery rule as a result: the decline goes into the chat that asked,
  // with that chat's history, so the model learns the call was refused instead
  // of starting again in a fresh conversation.
  assert.match(app, /declined that tool call[\s\S]{0,180}role: 'tool',[\s\S]{0,120}conversationId: activeConvIdRef\.current/,
    'declining must not look like something the person typed, or start a chat');
});

test('the bridge sends a tool result as a result, not as something typed', () => {
  // The bridge writes text into the arena.ai composer. Sending a result there as
  // plain text made the tab look as if the person had pasted JSON into it, which
  // is what "the chat goes bad" looked like on the extension path.
  assert.ok(app.includes('${TOOL_RESULT_PREFIX}'), 'the result is labelled with the shared prefix');
  assert.ok(app.includes('${lastContent}'), 'and carries the result text');
  assert.match(app, /Continue the earlier request using this result/,
    'and the model is told what to do with it');
  assert.match(app, /lastTurn\.role === 'tool'/, 'tool turns take that branch');
  // A normal message must still go through untouched.
  assert.match(app, /: lastContent;/, 'a user message is unchanged');
  // The prefix has one definition, so the two paths cannot disagree.
  assert.match(history, /export const TOOL_RESULT_PREFIX/);
  assert.match(app, /import \{ TOOL_RESULT_PREFIX, historyForPrompt \}/);
});

test('the tool list reaches the stream listeners on first load', () => {
  // The mount-time status call loaded the tools into state but not into the ref
  // the listeners read, so a chat opened fresh saw an empty tool list and no
  // Studio request could be surfaced in a bridge chat.
  const mount = app.slice(app.indexOf('void api.robloxStatus()'), app.indexOf('events', app.indexOf('void api.robloxStatus()')));
  assert.match(mount, /robloxToolsRef\.current = st\.tools/, 'the ref must be filled on mount');
  assert.ok(
    (app.match(/robloxToolsRef\.current = st\.tools/g) || []).length >= 2,
    'both the mount load and the reconnect path must fill it'
  );
});

test('approve-all cannot run the same request twice', () => {
  assert.match(app, /handledToolRef/, 'a handled request is remembered');
  assert.match(app, /if \(handledToolRef\.current === key\) return;/, 'and skipped');
  assert.match(app, /if \(!pendingRobloxTool\) handledToolRef\.current = null;/,
    'cleared when the card goes, so the next request is a new decision');
});
