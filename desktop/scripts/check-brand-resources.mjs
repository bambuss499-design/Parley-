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
assert.match(bg, /#3347D9/i);
assert.match(fg, /#FFFFFF/i);
assert.match(fg, /viewportWidth="22"/);
assert.match(fg, /viewportHeight="22"/);
assert.match(fg, /M7,6h5\.2a3\.7,3\.7 0 0,1 0,7\.4H10\.2V17L7,14\.2V6z/);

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
assert.match(callsBg, /#FFFFFF/i);
assert.match(callsFg, /#3347D9/i);
assert.match(callsFg, /viewportWidth="22"/);
assert.match(callsFg, /viewportHeight="22"/);
assert.match(callsFg, /M7,6h5\.2a3\.7,3\.7 0 0,1 0,7\.4H10\.2V17L7,14\.2V6z/);

console.log('Windows, extension, favicon and both Android launcher resources verified.');
