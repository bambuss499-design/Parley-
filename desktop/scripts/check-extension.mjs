import { readFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const dirs = ['extension', 'src-tauri/resources/extension'];
for (const dir of dirs) {
  const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
  const paths = [manifest.background.service_worker, manifest.action.default_popup,
    ...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon),
    ...manifest.content_scripts.flatMap(script => [...(script.js ?? []), ...(script.css ?? [])])];
  for (const path of new Set(paths)) await access(join(dir, path));
  for (const path of new Set(['manifest.json', ...paths, 'popup.js'])) {
    assert.deepEqual(await readFile(join(dirs[0], path)), await readFile(join(dirs[1], path)), `${path} differs between bridge copies`);
  }
}
console.log('Bridge manifest resources and bundled copy verified.');
