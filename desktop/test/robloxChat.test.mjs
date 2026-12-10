import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');

// The TypeScript modules are not compiled in this suite, so the behaviour is
// checked against the source: the protocol text, the parser wiring and the
// prompt injection are all strings by nature, and a regression shows up as a
// changed string rather than as a missing type.

const chat = read('src/robloxChat.ts');
const app = read('src/App.tsx');
const composer = read('src/components/Composer.tsx');
const chatView = read('src/components/ChatView.tsx');

test('the Roblox prompt is a fenced JSON block, not a vendor tool API', () => {
  // This is what makes the mode work with any model, including ones with no
  // tool-use API: the request is text in, text out.
  assert.match(chat, /To call one, reply with exactly one fenced json block/);
  // The source escapes the fence inside a template literal, so the literal
  // characters in the file are backslash-backtick three times.
  assert.ok(chat.includes('\\`\\`\\`json'), 'the prompt must show a fenced json example');
  assert.match(chat, /"tool":"tool_name"/);
  // And it must say the approval rule out loud, or a model will claim success.
  assert.match(chat, /every call/, 'the prompt must state that every call needs approval');
  assert.match(chat, /do not claim a change succeeded unless a tool result says it did/i);
});

test('a disconnected Studio is stated, not papered over', () => {
  assert.match(chat, /Roblox Studio is not connected right now/);
  assert.match(chat, /Do not pretend to inspect or change a place you cannot reach/);
});

test('the tool list is bounded before it reaches a prompt', () => {
  assert.match(chat, /slice\(0, 700\)/, 'each schema is clipped');
  assert.match(chat, /slice\(0, 260\)/, 'each description is clipped');
  assert.match(chat, /slice\(0, 12000\)/, 'the whole block is clipped');
});

test('a tool request is stripped from the transcript', () => {
  // The request is shown in the approval card; a bubble full of JSON is not an
  // answer, and a model that only asked for a tool would leave an empty one.
  const strip = chat.slice(chat.indexOf('export function stripRobloxToolCall'));
  assert.match(strip, /replace\(/, 'the stripper must remove the block');
  assert.match(strip, /\.trim\(\)/);
  assert.match(app, /stripRobloxToolCall/, 'App must use the stripper');
});

test('the mode is a property of the chat, not a global setting', () => {
  assert.match(app, /activeConversation\?\.roblox/, 'read from the conversation');
  assert.match(app, /setConversationRoblox\(/, 'persisted on the conversation');
  assert.match(app, /roblox: next/, 'optimistic update on toggle');
  // A failed write must put the switch back, or the UI lies about the mode.
  assert.match(app, /roblox: conv\.roblox/, 'rollback on failure');
});

test('every provider path gets the Roblox prompt', () => {
  // Local and cloud share systemPrompt; the bridge carries it in the text.
  assert.match(app, /withRoblox/, 'the shared prompt path must include it');
  assert.match(app, /robloxSystemPrompt\(robloxTools\)/, 'local and cloud');
  assert.match(app, /bridgeText = robloxChat/, 'the bridge path');
  assert.match(app, /robloxSystemPrompt\(robloxTools\)\}\\n\\n---\\n\\n/, 'the bridge prepends it to the prompt');
});

test('a tool call is never run without approval', () => {
  assert.match(app, /setPendingRobloxTool\(robloxRequest\)/, 'the request is held');
  const run = app.slice(app.indexOf('const handleRunRobloxTool'));
  assert.match(run, /robloxCallTool\(tool\.tool\.name, tool\.args, true\)/, 'run only when approved');
  assert.match(run, /setPendingRobloxTool\(null\)/, 'and clear it afterwards');
  // Approval comes from a button, not from the model finishing an answer.
  assert.match(chatView, /onRunTool\?\.\(pendingTool\)/);
  assert.match(chatView, /onDeclineTool\?\.\(\)/);
  assert.match(chatView, /Nothing reaches Studio until you run it/);
});

test('the bridge path also surfaces tool requests', () => {
  const bridge = app.slice(app.indexOf('onBridgeComplete'));
  assert.match(bridge, /bridgeRoblox/, 'the bridge must parse for tool calls');
  assert.match(bridge, /stripRobloxToolCall/, 'and strip them from the answer');
});

test('the composer has a Roblox toggle that says what it is', () => {
  assert.match(composer, /aria-pressed=\{roblox\.on\}/, 'a real toggle, not a mystery button');
  assert.match(composer, /Roblox chat/, 'it names the mode');
  assert.match(composer, /w-1\.5 h-1\.5 rounded-full/, 'and shows the connection state');
  assert.match(composer, /disabled=\{roblox\.busy\}/);
});

test('the chat says which mode it is in', () => {
  assert.match(chatView, /Roblox \{roblox\.connected \? `· \$\{roblox\.toolCount\} tools` : '· not connected'\}/);
});

test('the extension no longer answers the Yes/No card for the user', () => {
  const content = read('extension/content.js');
  assert.doesNotMatch(content, /autoClickTaskSuccessYes/, 'nothing may click Yes on the person behalf');
  assert.doesNotMatch(content, /preferred\.click\(\)|card\.querySelectorAll\('button\[role/,
    'nothing may click a button inside the task-success card');
  // The card is still recognised, because its text must stay out of an answer.
  assert.match(content, /function findTaskSuccessContainer/);
});

test('the extension arms a bridge chat on a shift-clicked New chat', () => {
  const content = read('extension/content.js');
  assert.match(content, /function armShiftNewChat/);
  assert.match(content, /event\.shiftKey/, 'the modifier is read');
  assert.doesNotMatch(content, /preventDefault\(\);\s*\/\/.*shift/i, 'the click must not be swallowed');
  assert.match(content, /function consumeShiftNewChat/);
  // Stale arming expires, so a chat opened later is not silently a bridge chat.
  assert.match(content, /10 \* 60 \* 1000/);
  assert.match(content, /PARLEY_BRIDGE_CHAT/);
});

test('the flag is persisted, migrated and read back with the chat', () => {
  const db = readFileSync(resolve(ROOT, '../desktop/src-tauri/src/db.rs'), 'utf8');
  const models = readFileSync(resolve(ROOT, '../desktop/src-tauri/src/models.rs'), 'utf8');

  // An existing database gains the column without losing its chats.
  assert.match(db, /ALTER TABLE conversations ADD COLUMN roblox INTEGER NOT NULL DEFAULT 0/,
    'the migration must default to off so old chats stay plain');

  // The select and the insert both have to name the column, or the mode would
  // read as false forever and the toggle would appear not to work.
  assert.match(db, /SELECT id, title, personality_id, kind, roblox, created_at/);
  assert.match(db, /INSERT INTO conversations \(id, title, personality_id, kind, roblox, created_at/);
  assert.match(db, /roblox: r\.get::<_, i64>\(4\)\? != 0/, 'stored as an integer, read as a bool');

  // The model field is defaulted so an older front end that omits it still
  // deserialises, and the setter exists for the toggle.
  assert.match(models, /#\[serde\(default\)\]\s*pub roblox: bool/);
  assert.match(db, /pub fn set_conversation_roblox/);
});

test('the toggle command is registered with the app', () => {
  const lib = readFileSync(resolve(ROOT, '../desktop/src-tauri/src/lib.rs'), 'utf8');
  assert.match(lib, /fn set_conversation_roblox\(state: State<'_, AppState>, id: String, roblox: bool\)/);
  assert.match(lib, /set_conversation_roblox,/, 'the command has to be in the handler list or it is unreachable');
});
