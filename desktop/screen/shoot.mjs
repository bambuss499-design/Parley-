/**
 * Photographs the harness in whatever browser this machine has.
 *
 * Playwright's own browser download is not always reachable, but the browsers
 * that ship with Windows (`msedge`) and macOS/desktop Linux (`chrome`) are. So
 * try each installed channel before giving up, and say which one was used.
 */
import { chromium } from 'playwright-core';
import { mkdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const here = resolve(import.meta.dirname);
const page = pathToFileURL(resolve(here, 'dist/index.html')).href;
const out = resolve(here, 'shots');
mkdirSync(out, { recursive: true });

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
  } catch {
    // Try the next one.
  }
}
if (!browser) {
  console.error('No browser available to render with.');
  process.exit(1);
}
console.log(`rendering with ${used}`);

for (const theme of THEMES) {
  for (const size of VIEWPORTS) {
    const tab = await browser.newPage({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: 2,
    });
    await tab.goto(`${page}?theme=${theme}`);
    // The component reads its data asynchronously; wait for the figures.
    await tab.waitForSelector('.stats-figure dd', { timeout: 20_000 });
    // Fonts must be loaded or the type pass measures the wrong shapes.
    await tab.evaluate(() => document.fonts.ready);
    const file = resolve(out, `statistics-${theme}-${size.name}.png`);
    await tab.screenshot({ path: file, fullPage: true });
    console.log(`wrote ${file}`);
    await tab.close();
  }
}

await browser.close();

const found = existsSync(out);
if (!found) process.exit(1);
