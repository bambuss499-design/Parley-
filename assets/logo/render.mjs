// Rasterize the authoritative SVG, preserving its exact geometry.
import sharp from 'sharp';
import { readFile, writeFile } from 'node:fs/promises';
const root = new URL('./', import.meta.url);
const svg = await readFile(new URL('parley-logo.svg', root), 'utf8');
for (const [name, source] of [['parley', svg], ['parley-calls', svg.replace('#3347D9', '#FFFFFF').replace('#FFFFFF"/></svg>', '#3347D9"/></svg>')]]) {
  const icons = [];
  for (const size of [16, 32, 48, 128, 256, 512]) {
    const png = await sharp(Buffer.from(source)).resize(size, size).png().toBuffer();
    await writeFile(new URL(`${name}-${size}.png`, root), png);
    if (size <= 256) icons.push({size, png});
  }
  // ICO entries may contain PNG data on supported Windows versions.
  const header = Buffer.alloc(6 + icons.length * 16);
  header.writeUInt16LE(1, 2); header.writeUInt16LE(icons.length, 4);
  let offset = header.length;
  icons.forEach(({size, png}, i) => {
    const p = 6 + i * 16;
    header[p] = size === 256 ? 0 : size; header[p + 1] = header[p];
    header.writeUInt16LE(1, p + 4); header.writeUInt16LE(32, p + 6);
    header.writeUInt32LE(png.length, p + 8); header.writeUInt32LE(offset, p + 12);
    offset += png.length;
  });
  await writeFile(new URL(`${name}.ico`, root), Buffer.concat([header, ...icons.map(x => x.png)]));
}
