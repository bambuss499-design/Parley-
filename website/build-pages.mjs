#!/usr/bin/env node
/**
 * Generates the reference pages of the Parley site.
 *
 * The landing, features, models and calls pages are hand-written because their
 * layout is bespoke. The reference pages (questions, changelog, security…)
 * share one shape, and writing that shape twenty times by hand is how sites
 * drift: one page keeps an old header, another forgets the footer link.
 *
 * Content lives in ./pages/*.js as data; this file owns the markup.
 *
 *   node website/build-pages.mjs
 */
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { join, resolve, basename } from 'node:path';

const ROOT = resolve(import.meta.dirname);
const PAGES_DIR = join(ROOT, 'pages');

const site = readFileSync(join(ROOT, 'index.html'), 'utf8');

/** The exact <head> block the hand-written pages use, so every page matches. */
function head({ title, description }) {
  return `<meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <meta name="description" content="${description}" />
  <meta name="theme-color" content="#0b0d12" />
  <meta name="color-scheme" content="dark" />
  <link rel="icon" type="image/png" href="assets/parley-icon.png" />
  <link rel="stylesheet" href="styles.css" />
  <script>document.documentElement.classList.add("js-motion")</script>
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${description}" />
  <meta property="og:type" content="website" />
  <script src="shell.js" defer></script>`;
}

/** A section of prose, rendered from a small block list. */
function renderBlocks(blocks) {
  return blocks.map((block) => {
    switch (block.t) {
      case 'h2':
        return `        <h2 id="${slug(block.text)}">${block.text}</h2>`;
      case 'h3':
        return `        <h3>${block.text}</h3>`;
      case 'p':
        return `        <p>${block.text}</p>`;
      case 'ul':
        return ['        <ul>', ...block.items.map((i) => `          <li>${i}</li>`), '        </ul>'].join('\n');
      case 'ol':
        return ['        <ol>', ...block.items.map((i) => `          <li>${i}</li>`), '        </ol>'].join('\n');
      case 'code':
        return `        <pre><code>${escapeHtml(block.text)}</code></pre>`;
      case 'note':
        return `        <div class="note${block.kind ? ' is-' + block.kind : ''}">${block.text}</div>`;
      case 'fact':
        return `        <dl class="fact"><dt>${block.label}</dt><dd>${block.value}<span>${block.source}</span></dd></dl>`;
      case 'table':
        return renderTable(block);
      case 'chart':
        return renderChart(block);
      case 'cards':
        return `        <div class="page-grid">${block.items
          .map((c) => `<a class="page-card" href="${c.href}"><b>${c.title}</b><span>${c.desc}</span></a>`)
          .join('')}</div>`;
      case 'hr':
        return '        <hr />';
      default:
        return '';
    }
  }).join('\n');
}

function renderTable({ caption, head, rows, numeric }) {
  const numericCols = new Set(numeric || []);
  const thead = `          <tr>${head.map((h, i) => `<th${numericCols.has(i) ? ' class="num"' : ''}>${h}</th>`).join('')}</tr>`;
  const body = rows.map((row) =>
    `          <tr>${row.map((cell, i) => `<td${numericCols.has(i) ? ' class="num"' : ''}>${cell}</td>`).join('')}</tr>`
  ).join('\n');
  return `        <table class="data-table">
          <caption>${caption}</caption>
          <thead>
${thead}
          </thead>
          <tbody>
${body}
          </tbody>
        </table>`;
}

/**
 * A chart and its data.
 *
 * The numbers go into a <script type="application/json"> block rather than into
 * an attribute: they are real data with labels, and escaping a nested object
 * into an SVG attribute is how quotes get mangled.
 */
let chartCounter = 0;
function renderChart({ kind, title, series, caption, table }) {
  const id = `chart-data-${++chartCounter}`;
  const primary = series.id;
  const json = JSON.stringify(primary);
  return [
    `        <figure class="chart">`,
    `          <svg data-chart="${kind}" data-series="${id}" aria-label="${title}" role="img"></svg>`,
    `          <script type="application/json" id="${id}">${json}</script>`,
    ...(table ? [renderTable(table)] : []),
    `          <figcaption><b>${title}</b> ${caption}</figcaption>`,
    `        </figure>`,
  ].join('\n');
}

function slug(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** The contents rail, built from the h2s the page actually has. */
function toc(blocks) {
  const items = blocks.filter((b) => b.t === 'h2').map((b) => b.text);
  if (items.length < 2) return '';
  return `      <nav class="toc" aria-label="On this page">
        <h2>On this page</h2>
        <ol>
${items.map((t) => `          <li><a href="#${slug(t)}">${t}</a></li>`).join('\n')}
        </ol>
      </nav>`;
}

function renderPage(page) {
  const body = `${toc(page.blocks) ? `    <div class="page-body">
${toc(page.blocks)}
      <article class="prose">
` : '    <article class="prose">'}
${renderBlocks(page.blocks)}
      </article>
${toc(page.blocks) ? '    </div>\n' : ''}  </main>`;

  return `<!doctype html>
<html lang="en">
<head>
  ${head(page)}
</head>
<body>
  <a class="skip-link" href="#main">Skip to content</a>
  <div class="page-atmos" aria-hidden="true"></div>
  <div class="page-grain" aria-hidden="true"></div>

  <main id="main">
    <div class="wrap">
      <header class="page-head" data-reveal>
        <p class="page-kicker">${page.kicker || 'Parley'}</p>
        <h1>${page.title}</h1>
        <p class="lede">${page.lede}</p>
      </header>
${body}

  <script src="shell.js" defer></script>
  <script src="assets/motion.js" defer></script>
</body>
</html>
`;
}

// ---------------------------------------------------------------------------

if (!existsSync(PAGES_DIR)) {
  console.log('No pages/ directory; nothing to generate.');
  process.exit(0);
}

let written = 0;
for (const file of readdirSync(PAGES_DIR).filter((f) => f.endsWith('.mjs')).sort()) {
  const mod = await import(join(PAGES_DIR, file));
  const page = mod.default;
  if (!page || !page.path) {
    console.warn(`skip ${file}: no default export with a path`);
    continue;
  }
  const html = renderPage(page);
  writeFileSync(join(ROOT, page.path), html);
  written++;
  console.log(`wrote ${page.path}  (${html.length} bytes)`);
}
console.log(`\n${written} page(s) generated from ${PAGES_DIR}`);
