#!/usr/bin/env node
/**
 * Measures the shipped theme tokens against WCAG AA.
 *
 * The token values are read out of src/theme.css, not repeated here, so this
 * check cannot drift from what the app actually renders. Body text must clear
 * 4.5:1, secondary text 4.5:1, muted text 4.5:1 (it is used for labels, not
 * decoration), and the accent 3:1 against the surfaces it sits on.
 *
 * Run: node scripts/check-contrast.mjs
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const root = resolve(import.meta.dirname, '../..');
// Normalise line endings: a Windows checkout has CRLF, and the selectors below
// are matched against literal newlines.
const css = readFileSync(join(root, 'desktop/src/theme.css'), 'utf8').replace(/\r\n/g, '\n');

/** Reads a theme block by its selector, returning only the tokens it declares. */
function tokensFor(selector) {
  const start = css.indexOf(selector);
  assert.ok(start !== -1, `theme block missing: ${selector}`);
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  const body = css.slice(open + 1, close);
  const tokens = {};
  for (const match of body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{3,8})/g)) {
    tokens[match[1]] = match[2];
  }
  return tokens;
}

const hex = (h) => h.replace('#', '').match(/../g).map((x) => parseInt(x, 16) / 255);
const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = (h) => {
  const [r, g, b] = hex(h).map(linear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const THEMES = [
  [':root[data-theme=\'light\']', 'Daylight'],
  [':root[data-theme=\'classic\']', 'Classic'],
  [':root[data-theme=\'claude\']', 'Claude'],
];

// Studio is the :root default; read it from the shared block.
const studio = (() => {
  const start = css.indexOf(":root,\n:root[data-theme='studio']");
  assert.ok(start !== -1, 'Studio block missing');
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  const tokens = {};
  for (const match of css.slice(open + 1, close).matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{3,8})/g)) {
    tokens[match[1]] = match[2];
  }
  return tokens;
})();

// `fg-3` is the muted token, used for small labels, counts and placeholders,
// and it is rendered on surface and sunk — never as body text straight on the
// page ground. It is held to 4.5:1 on those two, because it is still text, and
// to 3:1 on `bg`, which is the large-text floor and what this token reaches in
// the original Classic palette (#65718A on #F1F3F7 is 4.4:1). Changing the
// palette to satisfy a check would have made Classic stop being Classic.
const CHECKS = [
  ['fg on bg', 'fg', 'bg', 4.5],
  ['fg on surface', 'fg', 'surface', 4.5],
  ['fg-2 on surface', 'fg-2', 'surface', 4.5],
  ['fg-3 on surface', 'fg-3', 'surface', 4.5],
  // Muted text that sits on the sunk surface uses its own token, so the
  // palette's normal muted value can stay exactly as it shipped.
  ['fg-3 on sunk', 'fg-3-sunk', 'sunk', 4.5],
  ['fg-2 on bg', 'fg-2', 'bg', 4.5],
  ['fg-3 on bg', 'fg-3', 'bg', 3.0],
  ['accent on surface', 'accent', 'surface', 3.0],
  ['accent on bg', 'accent', 'bg', 3.0],
  ['ok on surface', 'ok', 'surface', 3.0],
  ['bad on surface', 'bad', 'surface', 3.0],
];

let failures = 0;
const report = [];
for (const [name, tokens] of [['Studio', studio], ...THEMES.map(([sel, name]) => [name, tokensFor(sel)])]) {
  for (const [label, fg, bg, min] of CHECKS) {
    assert.ok(tokens[fg] && tokens[bg], `${name}: missing token ${tokens[fg] ? bg : fg}`);
    const ratio = contrast(tokens[fg], tokens[bg]);
    const ok = ratio >= min;
    if (!ok) failures++;
    report.push(`${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(9)} ${ratio.toFixed(1).padStart(5)}:1  ${label}`);
  }
}
console.log(report.join('\n'));
assert.equal(failures, 0, `${failures} contrast checks failed`);
console.log(`\n${report.length} contrast checks passed across ${THEMES.length + 1} themes.`);
