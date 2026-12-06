import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

test('logo assets exist at their stated sizes', async () => {
  for (const name of ['parley', 'parley-calls']) {
    for (const size of [16, 32, 48, 128, 256, 512]) {
      const { width, height } = await sharp(`assets/logo/${name}-${size}.png`).metadata();
      assert.equal(width, size); assert.equal(height, size);
    }
    const ico = await readFile(`assets/logo/${name}.ico`);
    assert.equal(ico.readUInt16LE(2), 1);
    assert.equal(ico.readUInt16LE(4), 5);
  }
});

test('both themes contain the specified accent colors', async () => {
  const css = await readFile('desktop/src/tokens.css', 'utf8');
  assert.match(css, /--accent:#3347D9/);
  assert.match(css, /--accent:#8392FF/);
});
