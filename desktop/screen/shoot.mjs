/**
 * Photographs the harness in whatever browser this machine has.
 *
 * Playwright's own browser download is not always reachable, but the browsers
 * that ship with Windows (`msedge`) and macOS/desktop Linux (`chrome`) are. So
 * try each installed channel before giving up, and say which one was used.
 *
 * The page is served over HTTP rather than opened from disk: ES modules are
 * blocked by CORS on file:// urls, so the bundle would never execute and the
 * screenshot would catch an empty page.
 */
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, extname, join } from 'node:path';

const here = resolve(import.meta.dirname);
const rootDir = resolve(here, 'dist');
const out = resolve(here, 'shots');
await mkdir(out, { recursive: true });

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const rel = url.pathname === '/' ? '/index.html' : url.pathname;
    const file = join(rootDir, decodeURIComponent(rel));
    if (!file.startsWith(rootDir)) throw new Error('outside root');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
});

await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;
console.log(`serving ${rootDir} on ${base}`);

const CHANNELS = ['msedge', 'chrome', undefined];
const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 900 },
  { name: 'narrow', width: 720, height: 900 },
];
const THEMES = ['classic', 'studio'];

let browser = null;
let used = null;
for (const channel of CHANNELS) {
  try {
    browser = await chromium.launch({ channel });
    used = channel ?? 'bundled';
    break;
  } catch (e) {
    console.log(`channel ${channel ?? 'bundled'} unavailable: ${e.message.split('\n')[0]}`);
  }
}
if (!browser) {
  console.error('No browser available to render with.');
  server.close();
  process.exit(1);
}
console.log(`rendering with ${used}`);

const notes = [`browser: ${used}`];
for (const theme of THEMES) {
  for (const size of VIEWPORTS) {
    const tab = await browser.newPage({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: 2,
    });
    // Surface page errors in the log instead of photographing a blank screen.
    tab.on('pageerror', (e) => notes.push(`pageerror ${theme}/${size.name}: ${e.message}`));
    tab.on('console', (m) => {
      if (m.type() === 'error') notes.push(`console ${theme}/${size.name}: ${m.text()}`);
    });

    await tab.goto(`${base}/?theme=${theme}`, { waitUntil: 'load' });
    try {
      // The component reads its data asynchronously; wait for the figures.
      await tab.waitForSelector('.stats-figure dd', { timeout: 20_000 });
    } catch {
      // Keep the evidence: a shot of what did render plus the console errors.
      await tab.screenshot({ path: resolve(out, `FAILED-${theme}-${size.name}.png`), fullPage: true });
      notes.push(`no figures rendered for ${theme}/${size.name}`);
      await tab.close();
      continue;
    }
    // Fonts must be loaded or the type pass measures the wrong shapes.
    await tab.evaluate(() => document.fonts.ready);
    const file = resolve(out, `statistics-${theme}-${size.name}.png`);
    await tab.screenshot({ path: file, fullPage: true });
    console.log(`wrote ${file}`);
    await tab.close();
  }
}

await browser.close();
server.close();

await writeFile(resolve(out, 'render.log'), `${notes.join('\n')}\n`);
console.log(notes.join('\n'));

const failed = notes.some((n) => n.includes('no figures') || n.includes('pageerror'));
if (failed) process.exit(1);
