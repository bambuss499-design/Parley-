import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// The Windows build failed for a day because scripts/check-contrast.mjs matched
// a theme selector containing a literal newline. On a CRLF checkout that
// selector never matched, so check:brand died with "Studio block missing"
// before anything was built. These tests make the parsers prove they survive a
// Windows line-ending checkout, without needing a Windows machine.

const root = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '../..');

/** Copies the tree the scripts read into a temp dir, converting text to CRLF. */
function crlfCheckout() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'parley-crlf-'));
  const files = [
    'desktop/src/theme.css',
    'app/src/main/java/app/parley/mobile/ui/theme/ParleyTheme.kt',
  ];
  for (const file of files) {
    const target = path.join(dir, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    assert.ok(!text.includes('\r\n'), `${file} should be LF in the repository`);
    fs.writeFileSync(target, text.replace(/\n/g, '\r\n'));
  }
  return dir;
}

/** Runs a script against a fake root, so it reads the CRLF copies. */
function runAgainst(script, fakeRoot) {
  const source = fs.readFileSync(path.join(root, script), 'utf8')
    // Repoint the checkout root at the temp copy; nothing else changes.
    .replace(/resolve\(import\.meta\.dirname, '\.\.\/\.\.'\)/, JSON.stringify(fakeRoot))
    .replace(/resolve\(dirname\(fileURLToPath\(import\.meta\.url\)\), '\.\.'\)/, JSON.stringify(fakeRoot));
  const file = path.join(fakeRoot, path.basename(script).replace(/\.mjs$/, '.copy.mjs'));
  fs.writeFileSync(file, source);
  return spawnSync(process.execPath, [file], { encoding: 'utf8' });
}

test('theme contrast check reads a CRLF checkout', () => {
  const fakeRoot = crlfCheckout();
  const result = runAgainst('desktop/scripts/check-contrast.mjs', fakeRoot);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /contrast checks passed/);
});

test('android contrast check reads a CRLF checkout', () => {
  const fakeRoot = crlfCheckout();
  const result = runAgainst('scripts/check-android-contrast.mjs', fakeRoot);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Android contrast checks passed/);
});

test('line endings are pinned so a Windows runner cannot drift', () => {
  const attributes = fs.readFileSync(path.join(root, '.gitattributes'), 'utf8');
  assert.match(attributes, /^\* text=auto eol=lf$/m);
  assert.match(attributes, /^\*\.ps1 text eol=crlf$/m);
  assert.match(attributes, /^\*\.png binary$/m);
});
