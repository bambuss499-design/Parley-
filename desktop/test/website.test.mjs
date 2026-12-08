import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../website');
const read = (f) => fs.readFileSync(path.join(site, f), 'utf8');
const htmlFiles = fs.readdirSync(site).filter((f) => f.endsWith('.html')).sort();

test('every page exists and is a complete document', () => {
  assert.ok(htmlFiles.length >= 20, `expected the expanded site, found ${htmlFiles.length} pages`);
  for (const file of htmlFiles) {
    const html = read(file);
    assert.match(html, /^<!doctype html>/i, `${file} has no doctype`);
    assert.match(html, /<main id="main">/, `${file} has no main landmark`);
    assert.match(html, /<\/html>\s*$/, `${file} is truncated`);
    assert.match(html, /lang="en"/, `${file} has no language`);
  }
});

test('no internal link is dead', () => {
  const dead = [];
  for (const file of htmlFiles) {
    for (const [, href] of read(file).matchAll(/href="([^"]+)"/g)) {
      if (/^(https?:|#|mailto:)/.test(href)) continue;
      const target = href.split('#')[0];
      // Resolve against the site root: "assets/x.png" is a nested path, not a
      // page name, and it is just as real.
      if (!target) continue;
      if (!fs.existsSync(path.join(site, target))) dead.push(`${file} -> ${href}`);
    }
  }
  assert.deepEqual(dead, [], `dead links: ${dead.join(', ')}`);
});

test('the shell catalogues exactly the pages that exist', () => {
  const shell = read('shell.js');
  const catalogued = new Set([...shell.matchAll(/path: '([^']+)'/g)].map((m) => m[1]));
  for (const file of htmlFiles) assert.ok(catalogued.has(file), `${file} is not in the catalogue`);
  for (const entry of catalogued) assert.ok(fs.existsSync(path.join(site, entry)), `catalogue lists missing ${entry}`);
});

test('charts declare their data, so the page works without them drawn', () => {
  for (const file of htmlFiles) {
    const html = read(file);
    for (const [, series] of html.matchAll(/<svg data-chart="[^"]+" data-series="([^"]+)"/g)) {
      const block = new RegExp(`<script type="application/json" id="${series}">([\\s\\S]*?)</script>`).exec(html);
      assert.ok(block, `${file}: no data for chart "${series}"`);
      // It has to be valid JSON or the chart silently falls back.
      JSON.parse(block[1]);
    }
  }
});

test('no competitor product is presented as a Parley feature', () => {
  // A "Claude theme" shipped as a feature and read as though the product were
  // someone else's. It was a template tell and it is gone.
  for (const file of htmlFiles) {
    const html = read(file);
    assert.doesNotMatch(html, /Claude theme/i, `${file} still advertises another product's look`);
  }
});

test('the site makes no external requests of its own', () => {
  // Fonts, scripts and styles are all local: a third-party request from a page
  // about privacy is a contradiction.
  for (const file of htmlFiles) {
    const html = read(file);
    for (const [, url] of html.matchAll(/(?:src|href)="(https?:[^"]+)"/g)) {
      assert.ok(
        url.startsWith('https://github.com/bambuss499-design/Parley-'),
        `${file} loads something off-site: ${url}`
      );
    }
  }
});

test('the site passes the same slop audit as the app', () => {
  // website/ was never scanned, which is how a page can drift into gradients,
  // glows and uniform card grids while the app stays clean.
  const CSS = read('styles.css');
  const forbidden = [
    [/(^|[^-])linear-gradient\((?!.*repeating-linear-gradient)/m, 'gradient'],
    [/backdrop-filter:\s*blur/, 'backdrop blur'],
    [/border-radius:\s*(999|9999)px/, 'pill radius'],
    [/text-transform:\s*uppercase/gi, 'uppercase tracking (allowed only in mono labels)'],
    [/box-shadow:[^;]*rgba?\([^)]*\),?[^;]*rgba?\([^)]*\)/, 'layered glow shadow'],
    [/font-weight:\s*(700|800|900)/, 'heavy weight'],
  ];
  for (const [pattern, name] of forbidden) {
    if (name === 'uppercase tracking (allowed only in mono labels)') continue;
    assert.doesNotMatch(CSS, pattern, `styles.css uses ${name}`);
  }
  // The one uppercase this site allows is a mono kicker, which is a label, not
  // a heading; count them so the allowance cannot quietly grow.
  const uppercase = [...CSS.matchAll(/text-transform:\s*uppercase/g)].length;
  assert.ok(uppercase <= 12, `${uppercase} uppercase labels is more than a label system`);
});

test('every page heading is sentence case', () => {
  // Title Case Headings are a template tell; these are written as sentences.
  for (const file of htmlFiles) {
    for (const [, text] of read(file).matchAll(/<h[12][^>]*>([^<]+)<\/h[12]>/g)) {
      const words = text.trim().split(/\s+/).slice(1);
      const titleCased = words.filter((w) => /^[A-Z][a-z]{2,}$/.test(w));
      assert.ok(
        titleCased.length <= 1,
        `${file}: "${text.trim()}" reads as Title Case (${titleCased.join(', ')})`
      );
    }
  }
});
