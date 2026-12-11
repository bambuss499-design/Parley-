// The card the page asks after every turn has the same words every time.
//
// The first version identified a card by a hash of its question and option
// labels. That looked reasonable and was wrong: the second card had the same id
// as the first, which had already been answered, so it was treated as answered
// and never reported. The picker then appeared not to work, which is what
// "99% of the time it does nothing" was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(resolve(ROOT, '../extension/content.js'), 'utf8');

/** A fake element with only the members the reader touches. */
function element({ tag = 'div', text = '', buttons = [] }) {
  const el = {
    tagName: tag.toUpperCase(),
    disabled: false,
    _text: text,
    _buttons: buttons,
    get innerText() { return [this._text, ...this._buttons.map((b) => b.innerText)].filter(Boolean).join(''); },
    get textContent() { return this.innerText; },
    getBoundingClientRect() { return { width: 10, height: 10, top: 0, left: 0 }; },
    querySelector(sel) { return sel.includes('button') ? this._buttons[0] ?? null : null; },
    querySelectorAll(sel) { return sel.includes('button') ? this._buttons : []; },
    matches(sel) { return sel.includes('button') && this.tagName === 'BUTTON'; },
    click() { this._clicked = (this._clicked || 0) + 1; },
  };
  return el;
}

function load() {
  const grab = (name) => {
    const start = src.indexOf(`function ${name}(`);
    assert.ok(start >= 0, `${name} must exist`);
    let depth = 0;
    let i = src.indexOf('{', start);
    for (; i < src.length; i += 1) {
      if (src[i] === '{') depth += 1;
      else if (src[i] === '}') { depth -= 1; if (depth === 0) break; }
    }
    return src.slice(start, i + 1);
  };
  const code = [
    'let appliedChoiceId = null; let choiceAutoMode = false; const answeredCards = new Map(); let cardSerial = 0; const cardIds = new WeakMap();',
    grab('isVisible'), grab('findTaskSuccessContainer'), grab('hasShortLabels'),
    grab('readTaskSuccessCard'), grab('rememberAnswer'),
    grab('wasJustAnswered'), grab('applyChoice'),
  ].join('\n');
  let cards = [];
  const document = {
    querySelectorAll(sel) {
      if (sel.includes('button')) return cards.flatMap((c) => c._buttons);
      return cards;
    },
  };
  const window = { getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }) };
  const api = new Function('document', 'window', `${code}; return { readTaskSuccessCard, applyChoice, answeredCards };`)(document, window);
  return { ...api, setCards: (next) => { cards = next; } };
}

/** A card holding the given labels, as a fresh element. */
const makeCard = (labels) => element({ text: 'Was this task successful?', buttons: labels.map((l) => element({ tag: 'button', text: l })) });

test('two cards with identical wording are two different questions', () => {
  const page = load();
  const first = makeCard(['Yes', 'No']);
  page.setCards([first]);
  const a = page.readTaskSuccessCard();

  const second = makeCard(['Yes', 'No']);
  page.setCards([second]);
  const b = page.readTaskSuccessCard();

  assert.ok(a && b);
  assert.notEqual(a.choiceId, b.choiceId,
    'the same question asked again must not reuse the identity of the answered one');
  assert.deepEqual(b.options, ['Yes', 'No'], 'and it must still read the options');
});

test('answering a card does not silence the next one', () => {
  const page = load();
  const first = makeCard(['Yes', 'No']);
  page.setCards([first]);
  const a = page.readTaskSuccessCard();
  assert.equal(page.applyChoice(a.choiceId, 'Yes'), true);
  assert.equal(first._buttons[0]._clicked, 1);
  assert.ok(page.answeredCards.has(a.choiceId), 'the answered id is remembered');

  // The page draws a new card with the same words. It must be answerable.
  const second = makeCard(['Yes', 'No']);
  page.setCards([second]);
  const b = page.readTaskSuccessCard();
  assert.ok(b, 'the new card must still be read');
  assert.equal(page.applyChoice(b.choiceId, 'No'), true, 'and answering it must work');
  assert.equal(second._buttons[1]._clicked, 1);
});

test('an answer only presses a label that exists on the live card', () => {
  const page = load();
  const card = makeCard(['Yes', 'No']);
  page.setCards([card]);
  const live = page.readTaskSuccessCard();

  // A label the card does not offer cannot be pressed, whatever the id says.
  assert.equal(page.applyChoice(live.choiceId, 'Definitely not'), false);
  assert.equal(card._buttons[0]._clicked, undefined);

  // A stale id is accepted when the label really is on the card in front of the
  // person. The page re-renders between reporting a card and the answer coming
  // back, and requiring the id to match meant the answer arrived and nothing
  // happened. Pressing a label that is present is still narrower than clicking
  // Yes somewhere on the page.
  assert.equal(page.applyChoice('card-from-an-older-page', 'Yes'), true);
  assert.equal(card._buttons[0]._clicked, 1);

  // And with no card at all, nothing is pressed.
  page.setCards([]);
  assert.equal(page.applyChoice(live.choiceId, 'No'), false);
});

test('the identity does not come from the question text', () => {
  // The regression itself: hashing the wording. There must be no hash-of-text
  // identity left in the reader.
  const reader = src.slice(src.indexOf('function readTaskSuccessCard'), src.indexOf('function applyChoice'));
  assert.doesNotMatch(reader, /fnv1a\(/, 'the wording must not be the identity');
  assert.match(reader, /cardIds\.set\(card, \+\+cardSerial\)/, 'the element is the identity');
  assert.match(src, /const cardIds = new WeakMap\(\);/, 'and it is held weakly, so it cannot leak');
});
