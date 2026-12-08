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
const SRC = join(root, 'desktop/src');

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else if (['.ts', '.tsx', '.css'].includes(extname(path))) out.push(path);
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

const findings = [];
for (const file of walk(SRC)) {
  if (SKIP.has(file.split('/').pop())) continue;
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, index) => {
    for (const rule of RULES) {
      if (!rule.pattern.test(line)) continue;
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
  console.log(`unslop: clean (${RULES.length} rules, ${walk(SRC).length} files)`);
}
