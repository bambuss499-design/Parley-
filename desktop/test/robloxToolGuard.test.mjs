// The guard that stops a request that cannot possibly work from becoming an
// approval card.
//
// A real session produced the exact call below: a tool named `tool_name` with an
// argument of `"..."`. Both were copied verbatim from the instruction template,
// and every attempt failed with "not in the connected Roblox Studio tool list".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(ROOT, '../src/robloxChat.ts'), 'utf8');

/** Compile the shipped function, with its annotations stripped. */
function load() {
  const start = source.indexOf('export function robloxRequestProblem');
  assert.ok(start > 0, 'robloxRequestProblem must exist');
  // The parameter list contains its own braces, so matching from the first `{`
  // would balance against a parameter and end early. The body starts at the `{`
  // that opens the return type's block.
  const bodyStart = source.indexOf('{', source.indexOf('): string | null {', start));
  assert.ok(bodyStart > 0, 'the body must be found');
  let depth = 0;
  let i = bodyStart;
  for (; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') { depth -= 1; if (depth === 0) break; }
  }
  // The signature spans several lines, so it is replaced by its span rather than
  // by a pattern that has to guess at the annotations.
  const body = `function robloxRequestProblem(request, tools) ${source.slice(bodyStart, i + 1)}`;
  assert.match(body, /^function robloxRequestProblem\(request, tools\) \{/, 'annotations stripped');
  return new Function(`${body}\nreturn robloxRequestProblem;`)();
}

const guard = load();
const tools = [
  { name: 'list_roblox_studios' },
  { name: 'search_game_tree' },
];

test('the invented tool name from the screenshot is refused, with the real names', () => {
  const problem = guard({ tool: { name: 'tool_name' }, args: { studio_id: '...' } }, tools);
  assert.ok(problem, 'it must be refused');
  assert.match(problem, /tool_name/);
  assert.match(problem, /not in the connected Studio tool list/);
  assert.match(problem, /list_roblox_studios/, 'and it must say what is available');
});

test('placeholder arguments are refused even when the tool name is right', () => {
  const problem = guard({ tool: { name: 'search_game_tree' }, args: { studio_id: '...' } }, tools);
  assert.ok(problem);
  assert.match(problem, /placeholder/);
  assert.match(problem, /studio_id/, 'naming the field is what lets the model fix it');
});

test('a real call passes', () => {
  assert.equal(
    guard({ tool: { name: 'search_game_tree' }, args: { studio_id: 'abc-123', query: 'Karambit' } }, tools),
    null
  );
});

test('nothing connected is not the guard\'s business', () => {
  // With no tools there is nothing to compare against, so this must not claim
  // the name is wrong. The prompt is what stops a call being written at all.
  assert.equal(guard({ tool: { name: 'anything' }, args: {} }, []), null);
});

test('the prompt forbids a block when nothing is connected', () => {
  const prompt = source.slice(source.indexOf('if (tools.length === 0)'));
  assert.match(prompt, /NO tools/);
  assert.match(prompt, /Send no json block at all/, 'the instruction has to be explicit');
  assert.match(prompt, /do not invent a tool name/);
});

test('the template is a shape, not a call that can be copied', () => {
  // The literal `{"tool":"tool_name","arguments":{"studio_id":"...","other":"..."}}`
  // is what got copied. There must be no such runnable example any more.
  assert.doesNotMatch(source, /\{"tool":"tool_name"/, 'the copyable example must be gone');
  assert.match(source, /<a name from the list below>/, 'the shape uses placeholders that are not json');
  assert.match(source, /are placeholders, not values/);
});
