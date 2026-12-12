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
  // There is deliberately no runnable example any more. One used to be here, and
  // a model copied it verbatim: it called a tool named `tool_name` with the
  // argument `"..."`, which cannot succeed. The shape is stated in prose instead.
  assert.doesNotMatch(chat, /\{"tool":"tool_name"/, 'no copyable example');
  assert.match(chat, /<a name from the list below>/, 'the shape is described, not shown as json');
  // The approval rule has two halves now, and both have to be stated or the
  // model gets one of them wrong: it either asks to playtest something it is
  // allowed to run, or it assumes a write will run.
  assert.match(chat, /run with no card, so use them without asking/,
    'the model must be told which calls it may run itself');
  assert.match(chat, /Everything else is approved by the person before it runs/,
    'and that the rest still needs a card');
  assert.match(chat, /do not claim a change succeeded unless a tool result says it did/i);
  // "Test it yourself" is the ask. A prompt that tells the person to test it is
  // not doing the thing that was asked for.
  assert.match(chat, /Do not tell the person to test it for you/);
  // Stopping is the half that matters: an unclosed session is a mystery bug.
  assert.match(chat, /and stop it/);
});

test('a disconnected Studio is stated, not papered over', () => {
  assert.match(chat, /Roblox Studio is not connected right now/);
  assert.match(chat, /Do not pretend to inspect or change a place you cannot reach/);
  // A model with no tools must be told not to write a block at all. Asking it to
  // be honest was not enough: it wrote one anyway, invented a tool name, and the
  // call failed with "not in the connected tool list" on every attempt.
  assert.match(chat, /Send no json block at all/);
  assert.match(chat, /do not invent a tool name/i);
});

test('the tool list is bounded before it reaches a prompt', () => {
  assert.match(chat, /slice\(0, 700\)/, 'each schema is clipped');
  assert.match(chat, /slice\(0, 260\)/, 'each description is clipped');
  assert.match(chat, /slice\(0, 12000\)/, 'the whole block is clipped');
});

test('a tool request is stripped from the transcript', () => {
  // The request is shown in the approval card; a bubble full of JSON is not an
  // answer, and a model that only asked for a tool would leave an empty one.
  // Stripped at render, not before saving.
  //
  // Stripping before the save is what broke the whole loop: a reply that was
  // only a tool request became an empty string, empty assistant rows are
  // dropped from the prompt history, and the model was then handed the result
  // of a call it could not see it had made.
  const strip = chat.slice(chat.indexOf('export function stripRobloxToolCall'));
  assert.match(strip, /replace\(/, 'the stripper must remove the block');
  assert.match(strip, /\.trim\(\)/);
  const bubble = read('src/components/MessageBubble.tsx');
  assert.match(bubble, /stripToolRequestBlocks/, 'the display removes the block');
  assert.doesNotMatch(app, /stripRobloxToolCall/, 'the store keeps it');
});

test('the mode is a property of the chat, not a global setting', () => {
  assert.match(app, /activeConversation\?\.roblox/, 'read from the conversation');
  assert.match(app, /setConversationRoblox\(/, 'persisted on the conversation');
  assert.match(app, /roblox: next/, 'optimistic update on toggle');
  // A failed write must put the switch back, or the UI lies about the mode.
  assert.match(app, /roblox: conv\.roblox/, 'rollback on failure');
});

test('every provider path gets the Roblox prompt, and only one shows it', () => {
  // Local and cloud have a system role, so the prompt goes there.
  assert.match(app, /withRoblox/, 'the shared prompt path must include it');
  // The ref, not the state variable: state captured in this closure is still the
  // empty array on the turn right after connecting, and an empty list tells the
  // model Studio is not connected.
  assert.match(app, /robloxSystemPrompt\(robloxToolsRef\.current, \{ animation: /, 'local and cloud');

  // The bridge has no system role: it types into a chat composer. Instructions
  // concatenated into that text were a visible message that repeated every turn,
  // which is what the person could read in their own chat. They travel beside
  // the message now.
  assert.match(app, /instructions: bridgeInstructions/, 'the bridge sends them separately');
  assert.doesNotMatch(app, /`\$\{robloxSystemPrompt\(robloxTools\)\}\\n\\n---/,
    'the bridge must not put the instructions in the message');
  assert.doesNotMatch(app, /const bridgeText = robloxChat/, 'the concatenating variable is gone');
});

test('a tool call is never run without approval', () => {
  assert.match(app, /setPendingRobloxTool\(robloxRequest\)/, 'the request is held');
  // The body moved into runRobloxTool when approve-all needed to call it
  // without a click. The invariant is unchanged: the call happens only with
  // `approved: true`, and the pending request is cleared afterwards.
  const run = app.slice(app.indexOf('const runRobloxTool'));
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
  // Kept, not stripped: the stored reply is what proves the model asked for the
  // call whose result follows it.
  assert.match(bridge, /const finalContent = rawFinal;/, 'the raw reply is stored');
  const bubble = read('src/components/MessageBubble.tsx');
  assert.match(bubble, /stripToolRequestBlocks/, 'and the display strips it');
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

test('a tool request is found even when the tool list is empty', () => {
  // This is the bug that made the approval card invisible. The stream listeners
  // are registered once and read the tool list from their closure, so the list
  // was always the initial empty array. The old code refused to return anything
  // in that case, so every request was dropped and the chat stopped with no card
  // and no explanation. The exact answer below is from a real session.
  const answer = [
    "Trying again. Approve it and I'll keep going.",
    '',
    '```json',
    '{"tool":"search_game_tree","arguments":{"datamodel_type":"Edit","instance_type":"Model","head_limit":50}}',
    '```',
  ].join('\n');

  const find = chat.slice(chat.indexOf('export function findRobloxToolCall'));
  assert.doesNotMatch(
    find.slice(0, 400),
    /if \(tools\.length === 0\) return null/,
    'an empty tool list must not suppress the request'
  );
  assert.match(chat, /parseRobloxToolCall\(answer, \[\]\)/, 'it must fall back to parsing without the list');
  assert.match(chat, /This tool was not in the list Studio reported/, 'and say plainly that it is unrecognised');

  // The answer shape must be one the parser can actually read.
  assert.match(answer, /```json/);
  assert.match(answer, /"tool":"search_game_tree"/);
});

test('the stream listeners read a live tool list, not a stale closure', () => {
  // The listeners are registered in an effect with an empty dependency array, so
  // anything read from state there is frozen at its first value.
  const ref = app.indexOf('robloxToolsRef');
  assert.ok(ref > 0, 'a ref must hold the current list');
  assert.match(app, /robloxToolsRef\.current = st\.tools/, 'the ref must be kept in step');
  const listeners = app.slice(app.indexOf('onChatDone'), app.indexOf('onBridgeComplete') + 4000);
  assert.match(listeners, /findRobloxToolCall\([^)]*robloxToolsRef\.current\)/,
    'the listener must read the ref, not the state variable');
  assert.doesNotMatch(listeners, /findRobloxToolCall\([^)]*,\s*robloxTools\)/,
    'reading the state variable here is the bug');
});

test('the model is told to fetch the studio id instead of stalling', () => {
  // In a real session the model asked the person for a studio_id it could have
  // requested with a tool, and then repeated a call it thought had failed.
  assert.match(chat, /your very first action must be list_roblox_studios/);
  assert.match(chat, /Do not ask the person for the ID/);
  assert.match(chat, /do not repeat the same call/);
  assert.match(chat, /waiting on approval in Parley/);
});

/**
 * Why the model stopped knowing Studio existed.
 *
 * Four separate ways the mode's answer went missing, all of them ordering or
 * capture bugs rather than missing features. Each one alone is enough to make a
 * live Studio connection look like no Studio at all.
 */

test('the live tool list reaches the prompt, not a captured empty array', () => {
  // robloxTools is React state captured when launchGeneration was created. On
  // the turn right after connecting it is still [], and an empty list makes the
  // prompt say "Roblox Studio is NOT connected, so you have NO tools". The ref
  // is updated at the same moment the connection is, so it is what must be read.
  assert.doesNotMatch(app, /robloxCompactInstructions\(robloxTools,/, 'state was captured and stale');
  assert.match(app, /robloxCompactInstructions\(liveTools/);
  assert.match(app, /const liveTools = robloxToolsRef\.current;/);
  assert.doesNotMatch(app, /robloxSystemPrompt\(robloxTools,/, 'the system prompt had the same bug');
  assert.match(app, /robloxSystemPrompt\(robloxToolsRef\.current/);
});

test('the mode is read from the chat by id, not from the open chat', () => {
  // activeConversation is a memo over conversations, and launchGeneration closes
  // over the render it was made in. On a brand new chat the row is added and the
  // id is set in one tick, so the memo can still be null on the first turn and
  // the Studio prompt was never sent.
  assert.match(app, /const robloxForConv = \(conversationId: string\): boolean =>/);
  assert.match(app, /const robloxChat = robloxForConv\(convId\);/);
  assert.doesNotMatch(app, /const robloxChat = Boolean\(activeConversation\?\.roblox\)/,
    'the memo is not authoritative for a closure');
  assert.match(app, /conversationsRef\.current = conversations;/);
});

test('a new chat inherits the mode that is on', () => {
  // The row was written without roblox, so turning Studio on and then sending
  // the first message created a plain chat: the toggle looked on, and every
  // reply had no Studio instructions at all.
  const creation = app.slice(app.indexOf('const newConv: Conversation'));
  assert.match(creation.slice(0, 800), /roblox: robloxChatRef\.current/,
    'the mode must be written into the new chat');
});

test('opening an existing Studio chat refreshes the tool list before sending', () => {
  // Opening a chat does not run the toggle, so nothing had refreshed the tools:
  // they were still the empty array from mount and the prompt said Studio was
  // not connected. Reading it at send time is the last moment the answer can be
  // right.
  assert.match(app, /if \(robloxChat && robloxToolsRef\.current\.length === 0\)/);
  const block = app.slice(app.indexOf('if (robloxChat && robloxToolsRef.current.length === 0)'));
  assert.match(block.slice(0, 900), /api\.robloxStatus\(\)/);
  assert.match(block.slice(0, 900), /robloxToolsRef\.current = st\.tools/);
});
