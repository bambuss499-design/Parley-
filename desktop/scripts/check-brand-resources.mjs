import { readFile, access } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const root = resolve(import.meta.dirname, '../..');
const read = path => readFile(join(root, path));
const exists = path => access(join(root, path));
const pngSize = async (path, width, height) => {
  const bytes = await read(path);
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${path}: invalid PNG`);
  assert.equal(bytes.readUInt32BE(16), width, `${path}: wrong width`);
  assert.equal(bytes.readUInt32BE(20), height, `${path}: wrong height`);
};

const tauri = JSON.parse(await read('desktop/src-tauri/tauri.conf.json'));
for (const icon of tauri.bundle.icon) await exists(join('desktop/src-tauri', icon));
const ico = await read('desktop/src-tauri/icons/icon.ico');
assert.equal(ico.readUInt16LE(0), 0, 'invalid ICO header');
assert.equal(ico.readUInt16LE(2), 1, 'invalid ICO type');
assert.ok(ico.readUInt16LE(4) > 0, 'empty ICO');
for (const folder of ['desktop/extension', 'desktop/src-tauri/resources/extension']) {
  const manifest = JSON.parse(await read(join(folder, 'manifest.json')));
  for (const size of [16, 32, 48, 128]) {
    assert.equal(manifest.icons[size], manifest.action.default_icon[size], `${folder}: icon references differ`);
    await pngSize(join(folder, manifest.icons[size]), size, size);
  }
}
const html = (await read('desktop/index.html')).toString();
const favicon = html.match(/<link\s+rel="icon"[^>]*href="\/([^" ]+)"/);
assert.ok(favicon, 'favicon reference missing');
await exists(join('desktop/public', favicon[1]));
const manifest = (await read('app/src/main/AndroidManifest.xml')).toString();
for (const attribute of ['icon', 'roundIcon']) {
  const ref = manifest.match(new RegExp(`android:${attribute}="@mipmap/([^"/]+)"`));
  assert.ok(ref, `Android ${attribute} reference missing`);
  const icon = (await read(`app/src/main/res/mipmap-anydpi-v26/${ref[1]}.xml`)).toString();
  for (const part of ['foreground', 'background']) {
    const drawable = icon.match(new RegExp(`<${part}\\s+android:drawable="@drawable/([^"/]+)"`));
    assert.ok(drawable, `Android ${attribute} ${part} missing`);
    await exists(`app/src/main/res/drawable/${drawable[1]}.xml`);
  }
}
const bg = (await read('app/src/main/res/drawable/ic_launcher_background.xml')).toString();
const fg = (await read('app/src/main/res/drawable/ic_launcher_foreground.xml')).toString();
const mono = (await read('app/src/main/res/drawable/ic_launcher_monochrome.xml')).toString();
// The original glyph, asserted as a whole outline so the shape cannot drift
// back to the rectangle-and-ring drawing it replaced.
const MARK_GLYPH = /M7 6h5\.2a3\.7 3\.7 0 010 7\.4H10\.2V17L7 14\.2V6z/;
assert.match(bg, /#111110/i, 'app icon background must be ink');
assert.match(fg, /#F2F1EC/i, 'app icon glyph must be paper');
assert.match(fg, /viewportWidth="108"/);
assert.match(fg, /viewportHeight="108"/);
assert.match(fg, MARK_GLYPH, 'app icon glyph must use the current mark');
assert.match(mono, MARK_GLYPH, 'monochrome layer must use the current mark');
for (const attribute of ['icon', 'roundIcon']) {
  const ref = manifest.match(new RegExp(`android:${attribute}="@mipmap/([^"/]+)"`));
  // <monochrome> only exists from API 33. Declaring it in the -v26 resource is
  // what made launchers on 31-32 refuse to inflate the icon and fall back to the
  // generic Android one, so it is asserted in -v33 and forbidden in -v26.
  const legacy = (await read(`app/src/main/res/mipmap-anydpi-v26/${ref[1]}.xml`)).toString();
  assert.doesNotMatch(legacy, /<monochrome/,
    `Android ${attribute}: <monochrome> must not appear in the -v26 icon`);
  for (const part of ['background', 'foreground']) {
    assert.match(legacy, new RegExp(`<${part} android:drawable=`),
      `Android ${attribute} needs a ${part} layer`);
  }
  const themed = (await read(`app/src/main/res/mipmap-anydpi-v33/${ref[1]}.xml`)).toString();
  assert.match(themed, /<monochrome android:drawable="@drawable\/ic_launcher_monochrome"/,
    `Android ${attribute} needs a monochrome layer for themed icons`);
}

const callsManifest = (await read('calls/src/main/AndroidManifest.xml')).toString();
for (const attribute of ['icon', 'roundIcon']) {
  const ref = callsManifest.match(new RegExp(`android:${attribute}="@mipmap/([^"/]+)"`));
  assert.ok(ref, `ParleyCalls ${attribute} reference missing`);
  const icon = (await read(`calls/src/main/res/mipmap-anydpi-v26/${ref[1]}.xml`)).toString();
  for (const part of ['foreground', 'background']) {
    const drawable = icon.match(new RegExp(`<${part}\\s+android:drawable="@drawable/([^"/]+)"`));
    assert.ok(drawable, `ParleyCalls ${attribute} ${part} missing`);
    await exists(`calls/src/main/res/drawable/${drawable[1]}.xml`);
  }
}
const callsBg = (await read('calls/src/main/res/drawable/ic_launcher_background.xml')).toString();
const callsFg = (await read('calls/src/main/res/drawable/ic_launcher_foreground.xml')).toString();
assert.match(callsBg, /#111110/i, 'ParleyCalls icon background must be ink');
assert.match(callsFg, /#F2F1EC/i, 'ParleyCalls glyph must be paper');
assert.match(callsFg, /viewportWidth="108"/);
assert.match(callsFg, /viewportHeight="108"/);
assert.match(callsFg, MARK_GLYPH, 'ParleyCalls icon must use the current mark');

// The SVG masters and the shipped mark must not drift.
const markSvg = (await read('brand/parley-mark.svg')).toString();
assert.match(markSvg, /fill="currentColor"/, 'mark must inherit currentColor');
assert.match(markSvg, MARK_GLYPH, 'master SVG must use the current mark');
const invertedSvg = (await read('brand/parley-mark-inverted.svg')).toString();
assert.match(invertedSvg, /#111110/, 'inverted master needs the ink tile');
assert.match(invertedSvg, /#F2F1EC/, 'inverted master needs the paper glyph');

console.log('Windows, extension, favicon, SVG masters and both Android launcher resources verified.');
