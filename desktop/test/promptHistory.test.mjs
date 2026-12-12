import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

/**
 * The prompt the model actually receives, built by the real function.
 *
 * Every previous fix in this area was checked by matching source text, and text
 * matching cannot tell a correct prompt from a broken one: both contain the same
 * strings. This compiles `chatHistory.ts` and runs it, so the assertion is about
 * the turns a model would be handed.
 */
function loadHistory() {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'parley-history-'));
  execFileSync(
    process.execPath,
    [
      path.join(root, 'node_modules/typescript/bin/tsc'),
      path.join(root, 'src/chatHistory.ts'),
      path.join(root, 'src/types.ts'),
      '--outDir', out,
      '--module', 'esnext',
      '--target', 'es2022',
      '--moduleResolution', 'bundler',
      '--skipLibCheck',
    ],
    { cwd: root, stdio: 'pipe' }
  );
  return import(`file://${path.join(out, 'chatHistory.js')}`);
}

const message = (fields) => ({
  id: 'm',
  conversationId: 'c',
  thinking: '',
  images: [],
  tokensPerSec: null,
  tokenCount: null,
  createdAt: 1,
  ...fields,
});

// The chat from the exported markdown, abridged.
const REQUEST = '```\n{"tool":"list_roblox_studios","arguments":{}}\n```';
const RESULT =
  '[Studio] list_roblox_studios ran.\n\n{"studios":[{"id":"5434fdb3","mode":"Edit","name":"Place1"}]}';

test('the model is shown the call it made, immediately before the result', async () => {
  const { historyForPrompt } = await loadHistory();

  const turns = historyForPrompt([
    message({ role: 'user', content: 'hello' }),
    message({ role: 'assistant', content: 'Hello! I am your Roblox Studio assistant.' }),
    message({ role: 'user', content: 'make a cockroach tycoon' }),
    // The reply that asked for the call. Stored whole, which is the fix from
    // the previous round: stripping the block before saving left this empty,
    // and empty assistant rows are dropped.
    message({ role: 'assistant', content: REQUEST }),
    message({ role: 'tool', content: RESULT }),
  ]);

  const requestIndex = turns.findIndex(
    (turn) => turn.role === 'assistant' && turn.content.includes('list_roblox_studios')
  );
  const resultIndex = turns.findIndex((turn) => turn.content.includes('[Tool result]'));

  assert.ok(requestIndex >= 0, 'the model must be shown the call it made');
  assert.ok(resultIndex >= 0, 'and the result');
  assert.equal(resultIndex, requestIndex + 1, 'the result follows the call it answers');
  assert.equal(turns[resultIndex].role, 'user', 'a result is framed as an inbound turn');
});

test('a chat missing the request is exactly the broken shape', async () => {
  const { historyForPrompt } = await loadHistory();

  // What the app used to send. Kept as a test so the difference is visible: the
  // result is still there, but nothing explains it.
  const broken = historyForPrompt([
    message({ role: 'user', content: 'hello' }),
    message({ role: 'user', content: 'make a cockroach tycoon' }),
    message({ role: 'tool', content: RESULT }),
  ]);

  const resultIndex = broken.findIndex((turn) => turn.content.includes('[Tool result]'));
  const previous = broken[resultIndex - 1];
  assert.equal(
    previous.role,
    'user',
    'two user turns in a row is the broken shape: an answer with no question'
  );
});

test('two results in a row are joined, not split', async () => {
  const { historyForPrompt } = await loadHistory();

  const turns = historyForPrompt([
    message({ role: 'assistant', content: REQUEST }),
    message({ role: 'tool', content: 'first result' }),
    message({ role: 'tool', content: 'second result' }),
  ]);

  const toolTurns = turns.filter((turn) => turn.content.includes('[Tool result]'));
  assert.equal(toolTurns.length, 1, 'one block of results, not one turn each');
  assert.match(toolTurns[0].content, /first result/);
  assert.match(toolTurns[0].content, /second result/);
});
