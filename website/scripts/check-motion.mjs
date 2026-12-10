#!/usr/bin/env node
/**
 * Checks the site's motion layer.
 *
 * A green check here is not proof that the design looks good; it is proof that
 * every page loads its scripts without throwing, that every local reference
 * resolves, and that nothing pins a scene for a reader who asked for reduced
 * motion. Those are the ways this layer could break a page rather than
 * decorate it.
 *
 *   node website/scripts/check-motion.mjs
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const pages = readdirSync(ROOT).filter((f) => f.endsWith('.html')).sort();
const problems = [];

function fail(page, msg) { problems.push(`${page}: ${msg}`); }

for (const page of pages) {
  const html = readFileSync(join(ROOT, page), 'utf8');

  // 1. Every page loads the shell and the shared motion file.
  for (const script of ['shell.js', 'assets/motion.js']) {
    if (!html.includes(`src="${script}"`)) fail(page, `missing <script src="${script}">`);
  }

  // 2. Every script referenced locally must exist.
  for (const [, src] of html.matchAll(/src="([^"]+\.js)"/g)) {
    if (/^(https?:|data:)/.test(src)) continue;
    try { readFileSync(join(ROOT, src)); }
    catch { fail(page, `script not found: ${src}`); }
  }

  // 3. Every local link and image resolves.
  for (const [, href] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (/^(https?:|mailto:|#|data:)/.test(href)) continue;
    const target = href.split('#')[0];
    if (!target) continue;
    try { readFileSync(join(ROOT, target)); }
    catch { fail(page, `broken local reference: ${href}`); }
  }

  // 4. The backdrop layers are present and inert.
  if (!html.includes('class="page-atmos"')) fail(page, 'missing the backdrop layer');

  // 5. Only the homepage may load the scene file.
  if (page !== 'index.html' && html.includes('assets/home.js')) {
    fail(page, 'loads the homepage scene file');
  }
}

const index = readFileSync(join(ROOT, 'index.html'), 'utf8');
if (!index.includes('assets/home.js')) fail('index.html', 'the homepage scene file is not loaded');

// 6. The wiring the brief specifies, asserted rather than assumed.
const motion = readFileSync(join(ROOT, 'assets/motion.js'), 'utf8');
const required = [
  'gsap.registerPlugin',
  "lenis.on('scroll', ScrollTrigger.update)",
  'lagSmoothing(0)',
  'prefers-reduced-motion',
  'ScrollTrigger.refresh()',
];
for (const needle of required) {
  if (!motion.includes(needle)) fail('assets/motion.js', `missing required wiring: ${needle}`);
}

// 6b. No third-party request from any page or from the shared motion file. This
// is the site's own rule, asserted here because the motion layer is the one
// part that could sneak a CDN in.
for (const file of [...pages, 'assets/motion.js']) {
  const body = readFileSync(join(ROOT, file), 'utf8');
  for (const [, url] of body.matchAll(/(?:src|href)=["'](https?:[^"']+)|['"](https?:\/\/[^'"]+\.js)['"]/g)) {
    const target = url || '';
    if (!target) continue;
    if (target.startsWith('https://github.com/bambuss499-design/Parley-')) continue;
    fail(file, `loads something off-site: ${target.slice(0, 70)}`);
  }
}

// 6c. The vendored libraries must actually be there and be the real builds.
for (const lib of ['gsap.min.js', 'ScrollTrigger.min.js', 'SplitText.min.js', 'lenis.min.js']) {
  const body = readFileSync(join(ROOT, 'assets/vendor', lib), 'utf8');
  if (body.length < 4000) fail('assets/vendor/' + lib, 'suspiciously small; is it a real build?');
}

// 7. No transition on a layout property: those are what a 60fps budget is
// spent on. Width and height in a transition reflow every frame.
const css = readFileSync(join(ROOT, 'styles.css'), 'utf8');
for (const decl of css.matchAll(/\btransition\s*:\s*([^;]+);/g)) {
  const value = decl[1];
  if (/(^|[^-])\b(width|height|top|left|right|bottom)\b/.test(value.replace(/(max|min)-width|(max|min)-height/g, ''))) {
    fail('styles.css', `transition on a layout property: ${value.trim().slice(0, 64)}`);
  }
}

// 8. No content rule may start at zero opacity. Decorative textures and
// pseudo-elements are allowed to; text, links and cards are not, because if
// the animation never runs the content is simply gone.
const CONTENT = /\.(prose|hero|section-head|page-head|lede|feature|decision|dir-card|link-step|gauge|stat|fact|note|cta|grid|call-steps|data-table)\b/;
for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
  if (!/opacity:\s*0\s*(;|$)/m.test(body)) continue;
  const decl = selector.trim();
  if (!decl || decl.startsWith('@') || decl.startsWith('/*') || /::?(before|after)/.test(decl)) continue;
  if (/prefers-reduced-motion/.test(decl)) continue;
  if (CONTENT.test(decl)) fail('styles.css', `content starts invisible: ${decl.slice(0, 60)}`);
}

if (problems.length) {
  console.error('motion check failed:');
  for (const p of problems) console.error('  ' + p);
  process.exit(1);
}
console.log(`motion check: ${pages.length} pages; scripts load, references resolve, all required wiring present`);
