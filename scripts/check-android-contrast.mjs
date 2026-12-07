#!/usr/bin/env node
// Contrast gate for the Android palettes.
//
// The desktop palettes live in CSS and are checked by check-contrast.mjs. The
// Android ones live in Kotlin, so they were drifting with no check at all: a
// "muted" colour can look fine on a laptop and be unreadable on a phone in
// daylight. This parses ParleyTheme.kt and applies the same WCAG AA floors.
//
// Run it with: npm --prefix desktop run check:brand

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Resolved from this file so it works from the repository root or from desktop/.
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = resolve(ROOT, 'app/src/main/java/app/parley/mobile/ui/theme/ParleyTheme.kt');
const src = readFileSync(SOURCE, 'utf8');

function channel(value) {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex) {
  const clean = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16));
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// studio(dark) declares every colour as `val name = if (dark) Color(0xFF…) else Color(0xFF…)`.
const studioBlock = src.split('private fun studio(dark: Boolean)')[1]?.split('fun paletteFor')[0];
if (!studioBlock) {
  console.error(`fs: could not find studio() in ${SOURCE}`);
  process.exit(1);
}

function studioPalette(dark) {
  const out = {};
  for (const [, name, darkHex, lightHex] of studioBlock.matchAll(
    /val (\w+) = if \(dark\) Color\(0xFF([0-9A-Fa-f]{6})\) else Color\(0xFF([0-9A-Fa-f]{6})\)/g,
  )) {
    out[name] = dark ? darkHex : lightHex;
  }
  return out;
}

// Classic is a flat constructor: `name = Color(0xFF…)`.
function classicPalette() {
  const block = src.split('ThemeStyle.CLASSIC -> ParleyPalette(')[1]?.split('ThemeStyle.CLAUDE ->')[0];
  if (!block) {
    console.error(`fs: could not find the Classic palette in ${SOURCE}`);
    process.exit(1);
  }
  const out = {};
  for (const [, name, hex] of block.matchAll(/(\w+) = Color\(0xFF([0-9A-Fa-f]{6})\)/g)) {
    out[name] = hex;
  }
  return out;
}

// Text needs 4.5:1, muted and large text 3:1, dividers are not text at all and
// only have to be visible as an edge.
const checks = [];
function check(theme, label, fg, bg, floor) {
  checks.push({ theme, label, fg, bg, floor });
}

for (const [theme, dark] of [['Studio', true], ['Daylight', false]]) {
  const p = studioPalette(dark);
  const missing = ['bg', 'surface', 'sunk', 'rule', 'fg', 'fg2', 'fg3', 'accent', 'onAccent'].filter((k) => !p[k]);
  if (missing.length) {
    console.error(`${theme}: palette is missing ${missing.join(', ')}`);
    process.exit(1);
  }
  check(theme, 'body text on ground', p.fg, p.bg, 7);
  check(theme, 'secondary text on ground', p.fg2, p.bg, 4.5);
  check(theme, 'muted text on ground', p.fg3, p.bg, 4.5);
  check(theme, 'body text on surface', p.fg, p.surface, 7);
  check(theme, 'secondary text on surface', p.fg2, p.surface, 4.5);
  check(theme, 'muted text on surface', p.fg3, p.surface, 3);
  check(theme, 'body text on sunk', p.fg, p.sunk, 7);
  check(theme, 'accent text on ground', p.accent, p.bg, 4.5);
  check(theme, 'accent text on surface', p.accent, p.surface, 4.5);
  check(theme, 'label on accent fill', p.onAccent, p.accent, 4.5);
  check(theme, 'divider against ground', p.rule, p.bg, 1.2);
}

const classic = classicPalette();
const classicMissing = ['bgMid', 'surface', 'textPrimary', 'textSecondary', 'textMuted', 'accentPrimary', 'onAccent']
  .filter((k) => !classic[k]);
if (classicMissing.length) {
  console.error(`Classic: palette is missing ${classicMissing.join(', ')}`);
  process.exit(1);
}
check('Classic', 'body text on ground', classic.textPrimary, classic.bgMid, 7);
check('Classic', 'secondary text on ground', classic.textSecondary, classic.bgMid, 4.5);
check('Classic', 'muted text on ground', classic.textMuted, classic.bgMid, 4.5);
check('Classic', 'body text on surface', classic.textPrimary, classic.surface, 7);
check('Classic', 'accent text on ground', classic.accentPrimary, classic.bgMid, 4.5);
check('Classic', 'label on accent fill', classic.onAccent, classic.accentPrimary, 4.5);

let failures = 0;
let current = '';
for (const { theme, label, fg, bg, floor } of checks) {
  if (theme !== current) {
    console.log(`\n${theme}`);
    current = theme;
  }
  const r = ratio(fg, bg);
  const ok = r >= floor;
  if (!ok) failures += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${r.toFixed(2).padStart(5)}:1  ${label}  (${fg} on ${bg}, floor ${floor})`);
}

if (failures) {
  console.error(`\n${failures} contrast check(s) failed.`);
  process.exit(1);
}
console.log(`\n${checks.length} Android contrast checks passed across 3 themes.`);
