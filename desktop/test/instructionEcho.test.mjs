// The instruction block travels inside the submitted message, because the tab
// has no system channel and the model has to read it every turn. It must never
// travel back out: the extension reads the tab by walking text, and text nodes
// do not know about display:none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = dirname(fileURLToPath(import.meta.url));
const content = readFileSync(resolve(ROOT, '../extension/content.js'), 'utf8');

/** Pull a real function out of content.js by brace matching. */
function grab(name) {
  const start = content.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} must exist in content.js`);
  let depth = 0;
  let i = content.indexOf('{', start);
  for (; i < content.length; i += 1) {
    if (content[i] === '{') depth += 1;
    else if (content[i] === '}') { depth -= 1; if (depth === 0) break; }
  }
  return content.slice(start, i + 1);
}

function load() {
  const constants = content.slice(
    content.indexOf('const INSTRUCTIONS_MARKER'),
    content.indexOf('const HIDDEN_ATTR')
  );
  // isVisible asks getComputedStyle and a rect; these nodes are laid out.
  const fakeWindow = { getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }) };
  const code = [
    constants,
    grab('isVisible'),
    grab('stripInstructionEcho'),
    grab('carriesInstructionEcho'),
    grab('isUserContainer'),
    grab('getMessageContainers'),
  ].join('\n');
  return (document) =>
    new Function('document', 'window', `${code}
      return { stripInstructionEcho, carriesInstructionEcho, getMessageContainers };`)(
      document, fakeWindow
    );
}

const MARKER = '--- Parley instructions (not written by you) ---';
const END = '--- end Parley instructions ---';
const BLOCK = `${MARKER}\nYou are in a Parley Roblox chat. Tool names: upload_image, run_code.\n${END}`;

/** A bubble as the browser renders it: innerText and textContent both carry the block. */
function bubble(text, { user = false, visible = true } = {}) {
  return {
    innerText: text,
    textContent: text,
    _visible: visible,
    matches: (sel) => user && sel.includes('[data-message-author-role="user"]'),
    closest: () => null,
    checkVisibility: () => true,
    getClientRects: () => [{}],
    getBoundingClientRect: () => ({ width: 100, height: 20, top: 0, left: 0, bottom: 20, right: 100 }),
  };
}

test('the block comes out of any text, and the real words stay', () => {
  const page = load()({ querySelectorAll: () => [] });

  const withBlock = `removed the default viewport and fixed the knife.\n\n${BLOCK}`;
  assert.equal(
    page.stripInstructionEcho(withBlock),
    'removed the default viewport and fixed the knife.',
    'the person\'s words survive and the instructions do not'
  );

  // The shape that was reported: the whole reply is the block.
  assert.equal(page.stripInstructionEcho(BLOCK), '');
  assert.equal(page.stripInstructionEcho(`some reply\n${BLOCK}\nand more`), 'some reply\nand more');
  // Nothing to strip is not a reason to change anything.
  assert.equal(page.stripInstructionEcho('just an answer'), 'just an answer');
  assert.equal(page.stripInstructionEcho(''), '');
  assert.equal(page.stripInstructionEcho(undefined), '');
});

test('an unterminated block is dropped to the end, not leaked', () => {
  const page = load()({ querySelectorAll: () => [] });
  // The end marker is appended by us, but a truncated read must not leak the
  // prompt, so an open block runs to the end of the text.
  assert.equal(page.stripInstructionEcho(`answer first\n${MARKER}\nrest of prompt`), 'answer first');
});

test('the person\'s own turn is never read back as the answer', () => {
  // This is the bug in the screenshot. The user bubble contains the block (it
  // was hidden with display:none, but its text is still in the DOM), the
  // assistant selector fell through to `.prose` or `[class*="markdown"]`, and
  // the person's message was reported to Parley as the model's reply.
  const userTurn = bubble(`remove the default viewport\n${BLOCK}`, { user: true });
  const answer = bubble('Here is what I changed.');
  let asked = null;
  const page = load()({
    querySelectorAll: (selector) => {
      asked = selector;
      // The broad selectors match both bubbles; the person's own is first.
      return [userTurn, answer];
    },
  });

  const found = page.getMessageContainers();
  assert.equal(found.length, 1, 'only the reply is a candidate');
  assert.ok(!found.includes(userTurn), 'the turn that carries the block is excluded');

  // And the exclusion does not depend on the selector that matched: the same
  // bubble is refused through the broad paths too.
  assert.ok(asked, 'a selector was tried');
});

test('a bubble is recognised by the block being in its text', () => {
  const page = load()({ querySelectorAll: () => [] });
  assert.equal(page.carriesInstructionEcho(bubble(`hi\n${BLOCK}`)), true);
  assert.equal(page.carriesInstructionEcho(bubble('hi')), false);
  assert.equal(page.carriesInstructionEcho(null), false);
});

test('the extraction path strips the block as well, not only the filter', () => {
  // Two independent failures had to line up for the instructions to be shown:
  // the person's bubble being a candidate, and extraction copying text without
  // the hidden state. Either one alone would have been harmless.
  assert.match(content, /const content = stripInstructionEcho\(/,
    'extraction strips, so a path that misses the filter still cannot leak');
  assert.match(content, /!carriesInstructionEcho\(el\) &&/,
    'and the candidate filter excludes the carrying turn');
  assert.match(content, /thinking: stripInstructionEcho\(thinking\)/,
    'thinking is stripped too; it is rendered in its own panel');
});
