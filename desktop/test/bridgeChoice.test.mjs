// The card the page shows is mirrored into the app and pressed only when the
// person answers. These run the real functions from content.js against a DOM,
// so a pass is a trace of the shipped path rather than a restatement of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = dirname(fileURLToPath(import.meta.url));
const content = readFileSync(resolve(ROOT, '../extension/content.js'), 'utf8');
const background = readFileSync(resolve(ROOT, '../extension/background.js'), 'utf8');

/**
 * Run the choice functions against a fake page.
 *
 * The functions are extracted from content.js by brace matching rather than
 * copied, so they cannot drift from what ships. The DOM is a handful of objects
 * with exactly the members the code touches, because jsdom is not a dependency
 * of this project and adding one to run eight assertions is not a trade worth
 * making. `innerText` behaves as a browser's does: block children joined by
 * newlines, which is the case that broke the first detector.
 */
function makeElement({ tag = 'div', text = '', buttons = [], visible = true }) {
  const el = {
    tagName: tag.toUpperCase(),
    disabled: false,
    _text: text,
    _buttons: buttons,
    get innerText() {
      // A card's own text followed by its buttons' labels, as innerText renders
      // them. The earlier bug was that these can abut with no separator.
      return [this._text, ...this._buttons.map((b) => b.innerText)].filter(Boolean).join("");
    },
    get textContent() { return this.innerText; },
    checkVisibility() { return visible; },
    getClientRects() { return [{}]; },
    getBoundingClientRect() { return { width: 100, height: 20, top: 0, left: 0, bottom: 20, right: 100 }; },
    querySelector() { return null; },
    querySelectorAll(selector) {
      if (selector.includes('button')) return this._buttons;
      return [];
    },
    click() { this._clicked = (this._clicked || 0) + 1; this.onClick?.(); },
  };
  return el;
}

function buildPage() {
  const clicked = [];
  const yes = makeElement({ tag: 'button', text: 'Yes' });
  const no = makeElement({ tag: 'button', text: 'No' });
  yes.onClick = () => clicked.push('Yes');
  no.onClick = () => clicked.push('No');
  const card = makeElement({ text: 'Was this task successful?', buttons: [yes, no] });
  const document = {
    querySelectorAll(selector) {
      if (selector.includes('button')) return [yes, no];
      return [card];
    },
  };
  return { document, clicked };
}

function loadChoiceModule() {
  const grab = (name) => {
    const start = content.indexOf(`function ${name}(`);
    assert.ok(start >= 0, `${name} must exist in content.js`);
    let depth = 0;
    let i = content.indexOf('{', start);
    for (; i < content.length; i += 1) {
      if (content[i] === '{') depth += 1;
      else if (content[i] === '}') { depth -= 1; if (depth === 0) break; }
    }
    return content.slice(start, i + 1);
  };

  const code = [
    'let appliedChoiceId = null;',
    'let choiceAutoMode = false;',
    'const answeredCards = new Map();',
    'let cardSerial = 0;',
    'const cardIds = new WeakMap();',
    grab('isVisible'),
    grab('findTaskSuccessContainer'),
    grab('hasShortLabels'),
    grab('readTaskSuccessCard'),
    grab('rememberAnswer'),
    grab('wasJustAnswered'),
    grab('applyChoice'),
  ].join('\n');

  const page = buildPage();
  // isVisible asks for the computed style; these cards are laid out normally.
  const fakeWindow = { getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }) };
  const build = new Function('document', 'window', `${code}
    return { readTaskSuccessCard, applyChoice, answeredCards };`);
  return { ...build(page.document, fakeWindow), clicked: page.clicked };
}

test('the card is read as a question with the page\'s own option labels', () => {
  const { readTaskSuccessCard } = loadChoiceModule();
  const card = readTaskSuccessCard();
  assert.ok(card, 'the card must be found');
  assert.match(card.question, /was this task successful/i);
  assert.deepEqual(card.options, ['Yes', 'No'], 'the labels come from the buttons, not from us');
  assert.match(card.question, /^Was this task successful\?/, 'the question is read, not assumed');
  assert.ok(card.choiceId.length > 0);
});

test('the card is found even when its labels render without separators', () => {
  // The earlier detector required `\byes\b` in the card's text. A card laid out
  // with inline-flex produces "successful?YesNo", where neither word has a
  // boundary on both sides, so the card was invisible and no question ever
  // reached the app. Detection is by buttons now, not by string matching.
  assert.ok(
    !content.includes('\\byes\\b'),
    'the boundary test was the bug and must not survive in either detector'
  );
  assert.match(content, /function hasShortLabels\(/);
  assert.match(content, /hasShortLabels\(el\)/);
});

test('only the label that was chosen is pressed, and only for the live card', () => {
  const { readTaskSuccessCard, applyChoice, clicked } = loadChoiceModule();
  const card = readTaskSuccessCard();

  // A label the card does not offer is never pressed.
  assert.equal(applyChoice(card.choiceId, 'Definitely'), false);
  assert.equal(clicked.length, 0);

  assert.equal(applyChoice(card.choiceId, 'No'), true);
  assert.deepEqual(clicked, ['No'], 'exactly the chosen label, exactly once');

  // The same card is not answered twice while the answer is fresh.
  assert.equal(applyChoice(card.choiceId, 'Yes'), false, 'the same card is not answered twice');
  assert.deepEqual(clicked, ['No']);

  // A stale id is fine when the label is on the card in front of the person: the
  // page re-renders between reporting and answering, and requiring the id to
  // match silently dropped the answer.
  assert.equal(applyChoice('an-older-id', 'Yes'), true);
  assert.deepEqual(clicked, ['No', 'Yes']);
});

test('an unknown label is refused rather than guessed at', () => {
  const { readTaskSuccessCard, applyChoice, clicked } = loadChoiceModule();
  const card = readTaskSuccessCard();
  assert.equal(applyChoice(card.choiceId, 'Definitely'), false);
  assert.equal(clicked.length, 0);
});

test('nothing is clicked until the person answers, unless they asked for auto', () => {
  // The old content script pressed Yes on a timer. That is what was removed, and
  // it must not come back as a default.
  assert.doesNotMatch(content, /setInterval\([^)]*autoClick/i, 'no polling clicker');
  assert.match(content, /choiceAutoMode/, 'auto-answering exists only as an opt-in');
  assert.match(content, /localStorage\.getItem\(CHOICE_AUTO_KEY\) === "1"/,
    'and it starts off');
  assert.match(content, /Always answer yes for me|choiceAuto/);
});

test('the extension reports the card on the heartbeat and obeys the answer', () => {
  assert.match(background, /choice: st\?\.choice \|\| null/, 'the card travels with the heartbeat');
  assert.match(background, /PARLEY_APPLY_CHOICE/, 'the answer goes to the tab');
  // Acknowledge after the click, never before: a re-rendered card must keep its
  // question rather than losing it to an answer that landed on nothing.
  const applyBlock = background.slice(background.indexOf('data?.choice?.chosen'));
  assert.ok(
    applyBlock.indexOf('PARLEY_APPLY_CHOICE') < applyBlock.indexOf('choice-ack'),
    'the click must happen before the acknowledgement'
  );
});

test('the core keeps a question until it is answered or the page drops it', () => {
  const bridge = readFileSync(resolve(ROOT, '../src-tauri/src/bridge.rs'), 'utf8');
  assert.match(bridge, /pub async fn report_choice/, 'the card is recorded');
  assert.match(bridge, /pub struct BridgeChoice/);
  assert.match(bridge, /choice_id/, 'and carries an id so a stale answer cannot land on a new card');
  assert.ok(bridge.includes('/bridge/choice-ack'), 'the extension can confirm consumption');
  // Same card seen on many heartbeats is one question.
  assert.match(bridge, /iter\(\)\s*\.find\(\|c\| c\.choice_id == incoming\.choice_id\)/);
});

test('the app shows the question and sends the answer', () => {
  const app = readFileSync(resolve(ROOT, '../src/App.tsx'), 'utf8');
  const view = readFileSync(resolve(ROOT, '../src/components/BridgeChoiceCard.tsx'), 'utf8');
  assert.match(app, /onBridgeChoice/, 'the app listens for the question');
  assert.match(app, /handleAnswerBridgeChoice/, 'and can answer it');
  assert.match(view, /choice\.options\.map/, 'the buttons are the options the page reported');
  assert.match(view, /Always answer yes for me/, 'auto is a choice the person makes');
  // The card must not invent an answer of its own.
  assert.doesNotMatch(view, /useEffect\([^)]*onAnswer/, 'the card must not answer itself');
});
