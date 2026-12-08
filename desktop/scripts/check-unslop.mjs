#!/usr/bin/env node
/**
 * Fails the build when the slop patterns from github.com/heydamir/unslop come
 * back. This is the audit as a test, so the next change cannot quietly re-add a
 * gradient, a pill, a glow or an emoji.
 *
 * Checklist is adapted from Damir Sokolovsky's unslop skill (CC BY 4.0).
 * Run: node scripts/check-unslop.mjs
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, relative, extname } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
// Front-end source, plus the native files that carry user-facing strings and
// colours: the built-in personalities live in Rust and Kotlin, and that is
// exactly where eight emoji and eight stray accent hexes survived a pass that
// only ever looked at desktop/src.
const SRC = join(root, 'desktop/src');
const NATIVE = [
  join(root, 'desktop/src-tauri/src'),
  join(root, 'app/src/main/java'),
  join(root, 'calls/src/main/java'),
];

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else if (['.ts', '.tsx', '.css', '.rs', '.kt'].includes(extname(path))) out.push(path);
  }
  return out;
}

/** Each rule is a name, a pattern, and an optional line-level allowance. */
const RULES = [
  {
    name: 'hue gradient',
    // A repeating hairline is the one exception: it draws a rule, not a wash.
    pattern: /(linear|radial|conic)-gradient/,
    allow: (line) => /repeating-linear-gradient/.test(line),
  },
  {
    name: 'glow or coloured shadow',
    pattern: /box-shadow:\s*(?!none)[^;]+(#[0-9a-f]{3,8}|rgba?\(|var\(--(accent|bad|ok))/i,
    allow: (line) => /inset/.test(line) && !/var\(--(accent|bad|ok)\)\s*\)/.test(line),
  },
  {
    name: 'backdrop blur',
    pattern: /backdrop-filter:\s*blur|backdrop-blur-/,
  },
  {
    name: 'pill radius on a control',
    // 999px is allowed only for scrollbars and dots.
    pattern: /border-radius:\s*(999|99|50%)/,
    allow: (line) => /scrollbar|-dot|team-window-dot/.test(line),
  },
  {
    name: 'fake shadow utility',
    pattern: /\bshadow-(sm|md|lg|xl|2xl)\b|boxShadow:\s*[`'"]0 /,
    // A shim that sets box-shadow: none is neutralising an old class, not adding one.
    allow: (line) => /box-shadow:\s*none/.test(line) || /^\.shadow,/.test(line.trim()),
  },
  {
    name: 'hover lift or scale',
    pattern: /hover:scale-|hover:-?translate-y-|transition-all\b/,
  },
  {
    name: 'uppercase tracked label',
    pattern: /uppercase\s+tracking-|tracking-(wider|widest)\b/,
  },
  {
    name: 'hardcoded palette colour',
    // Any Tailwind palette colour bypasses the token layer.
    pattern: /\b(amber|rose|emerald|cyan|teal|violet|indigo|purple|pink|sky|lime|yellow|orange|slate)-[0-9]{2,3}\b/,
    allow: (line) => /color:\s*var\(--/.test(line) && /^\.[a-z]/.test(line.trim()),
  },
  {
    name: 'font weight above 600',
    pattern: /font-(bold|extrabold|black)\b|font-weight:\s*[789]00|fontWeight:\s*[789]00/,
  },
  {
    name: 'emoji used as an icon',
    pattern: /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u,
    // Test fixtures deliberately include emoji to prove UTF-8 handling on the
    // wire; that is data, not an icon in the interface.
    allow: (line) => /assert|expect\(|test\(|#\[test\]|println!|fixture/.test(line),
  },
  {
    name: 'second palette in native strings',
    // A personality that carries its own accent hue is a second colour system
    // that ignores the theme. Accents come from the tokens, everywhere.
    pattern: /accent[_a-z]*\s*[:=]\s*"#(?!E2603C|B23A1A|3347D9|C96442|111110|F2F1EC)[0-9A-Fa-f]{6}"/i,
  },
  {
    name: 'pulse or animate on a resting element',
    pattern: /animate-(pulse|ping|bounce)\b|animation:\s*[a-z-]*pulse/,
  },
  {
    name: 'hardcoded dark panel',
    // A panel with its own background hex ignores every theme except one.
    pattern: /background:\s*#(0[0-9a-f]{5}|1[0-9a-f]{5})\b/i,
    allow: (line) => /backdrop|scrim|\.approval-backdrop/.test(line),
  },
  {
    name: 'legacy glass vocabulary',
    pattern: /backdrop-blur-|bg-white\/[0-9]|border-white\/[0-9]|bg-black\/[0-9]/,
  },
];

// Nothing is skipped. The token layer used to be excluded on the grounds that
// check-contrast.mjs covers it, but contrast and slop are different questions:
// the theme file could carry a gradient, a glow or a pill and no check would
// ever look at it. It is scanned like everything else, with allowances for the
// reset shims a theme layer legitimately needs.
const SKIP = new Set();

/**
 * Marks the line ranges that belong to tests. A Rust test that parses emoji is
 * proving the wire format handles real text; that is not an icon in the
 * interface. Tracking the range is more reliable than matching keywords,
 * because the interesting fixture is often on a line with no keyword on it.
 */
function testRanges(lines) {
  const ranges = [];
  let start = -1;
  lines.forEach((line, index) => {
    if (/^\s*#\[cfg\(test\)\]|^\s*#\[test\]|^\s*@Test\b|^\s*(mod|describe)\b.*test/.test(line) && start === -1) start = index;
  });
  // Rust test modules run to the end of the file; Kotlin @Test fns are one fn.
  if (start !== -1) ranges.push([start, lines.length - 1]);
  return ranges;
}
const inTest = (ranges, index) => ranges.some(([a, b]) => index >= a && index <= b);

const findings = [];
const files = [...walk(SRC), ...NATIVE.flatMap(walk)];
for (const file of files) {
  if (SKIP.has(file.split('/').pop())) continue;
  const lines = readFileSync(file, 'utf8').split('\n');
  const ranges = testRanges(lines);
  lines.forEach((line, index) => {
    for (const rule of RULES) {
      if (!rule.pattern.test(line)) continue;
      if (inTest(ranges, index) && rule.skipInTests !== false) continue;
      if (rule.allow?.(line)) continue;
      findings.push(`${relative(root, file)}:${index + 1}  ${rule.name}\n    ${line.trim().slice(0, 160)}`);
    }
  });
}

if (findings.length) {
  console.error(`unslop: ${findings.length} pattern(s) found\n`);
  console.error(findings.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`unslop: clean (${RULES.length} rules, ${files.length} files)`);
}
