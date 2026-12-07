#!/usr/bin/env node
/**
 * Draws the Parley mark into every icon slot the three apps ship, and writes
 * the SVG masters and Android vector drawables from the same numbers, so the
 * four representations can never drift apart.
 *
 * The mark is two rounded rects — a stem and a bowl joined into the stem — with
 * a smaller rounded rect punched out as the counter. Every radius is at most
 * half the shape's shorter side, so the SVG arcs and the distance field used
 * for rasterising describe exactly the same outline.
 *
 * Two optical cuts: the regular one for 48px and up, and a heavier one at 32px
 * and below, where a thin ring would otherwise disappear.
 *
 * Run: node scripts/brand/build-icons.mjs
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

const ROOT = resolve(import.meta.dirname, '../..');
const INK = [0x11, 0x11, 0x10];
const PAPER = [0xf2, 0xf1, 0xec];
const INK_HEX = '#111110';
const PAPER_HEX = '#F2F1EC';

/** All numbers are in the 24 unit design box. */
const CUTS = {
  regular: {
    stem: { x0: 7.0, y0: 5.9, x1: 9.6, y1: 18.1, r: 0 },
    bowl: { x0: 7.0, y0: 5.9, x1: 12.9, y1: 12.5, r: 2.95 },
    counter: { x0: 9.9, y0: 7.95, x1: 11.55, y1: 10.45, r: 1.25 },
  },
  small: {
    stem: { x0: 6.6, y0: 5.4, x1: 9.7, y1: 18.6, r: 0 },
    bowl: { x0: 6.6, y0: 5.4, x1: 13.4, y1: 12.8, r: 3.4 },
    counter: { x0: 10.0, y0: 7.7, x1: 11.9, y1: 10.5, r: 1.4 },
  },
};
const cutFor = size => (size <= 32 ? CUTS.small : CUTS.regular);

const bboxOf = ({ stem, bowl }) => ({
  x0: Math.min(stem.x0, bowl.x0),
  y0: Math.min(stem.y0, bowl.y0),
  x1: Math.max(stem.x1, bowl.x1),
  y1: Math.max(stem.y1, bowl.y1),
});

/** Exact signed distance to a rounded rect; radius clamped to half-extent. */
const sdRoundRect = (x, y, { x0, y0, x1, y1, r = 0 }) => {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const rr = Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2);
  const hx = (x1 - x0) / 2 - rr, hy = (y1 - y0) / 2 - rr;
  const dx = Math.abs(x - cx) - hx, dy = Math.abs(y - cy) - hy;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - rr;
};
const inside = (cut, x, y) => Math.max(
  Math.min(sdRoundRect(x, y, cut.stem), sdRoundRect(x, y, cut.bowl)),
  -sdRoundRect(x, y, cut.counter),
) <= 0;

/** Glyph space to pixel space: glyph is `height` of the edge, centred. */
const frame = (size, cut, height, cx = 0.5, cy = 0.5) => {
  const b = bboxOf(cut);
  const scale = (size * height) / (b.y1 - b.y0);
  const ox = cx * size - ((b.x0 + b.x1) / 2) * scale;
  const oy = cy * size - ((b.y0 + b.y1) / 2) * scale;
  return (u, v) => [(u - ox) / scale, (v - oy) / scale];
};

const S = 4; // sub-samples per axis

function draw(size, { bg, fg, height = 0.94, circle = false }) {
  const cut = cutFor(size);
  const toGlyph = frame(size, cut, height);
  const px = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      if (circle && Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5) > 0.5) continue;
      let hits = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const [gx, gy] = toGlyph(x + (sx + 0.5) / S, y + (sy + 0.5) / S);
          if (inside(cut, gx, gy)) hits++;
        }
      }
      const a = hits / (S * S);
      if (a === 0 && !bg) continue;
      const base = bg ?? [0, 0, 0];
      px[i] = Math.round(base[0] * (1 - a) + fg[0] * a);
      px[i + 1] = Math.round(base[1] * (1 - a) + fg[1] * a);
      px[i + 2] = Math.round(base[2] * (1 - a) + fg[2] * a);
      px[i + 3] = bg ? 255 : Math.round(255 * a);
    }
  }
  return px;
}

function tile(size, { bg = INK, fg = PAPER, radius = 0.225, height = 0.55 } = {}) {
  const cut = cutFor(size);
  const toGlyph = frame(size, cut, height);
  const px = new Uint8Array(size * size * 4);
  const r = size * radius;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      let cover = 0, glyph = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const u = x + (sx + 0.5) / S, v = y + (sy + 0.5) / S;
          if (sdRoundRect(u, v, { x0: 0, y0: 0, x1: size, y1: size, r }) > 0) continue;
          cover++;
          const [gx, gy] = toGlyph(u, v);
          if (inside(cut, gx, gy)) glyph++;
        }
      }
      if (cover === 0) continue;
      const a = cover / (S * S);
      const mix = glyph / cover;
      px[i] = Math.round((bg[0] * (1 - mix) + fg[0] * mix) * a);
      px[i + 1] = Math.round((bg[1] * (1 - mix) + fg[1] * mix) * a);
      px[i + 2] = Math.round((bg[2] * (1 - mix) + fg[2] * mix) * a);
      px[i + 3] = Math.round(255 * a);
    }
  }
  return px;
}

// --- path building ---------------------------------------------------------
const f = v => (Math.round(v * 1000) / 1000).toString();

/**
 * Rounded rect as a path. `reverse` flips the sweep flags, which reverses the
 * winding so a nonzero fill punches the shape out as a hole.
 */
function rectPath({ x0, y0, x1, y1, r = 0 }, reverse = false) {
  const rr = Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2);
  if (!rr) {
    return reverse
      ? `M${f(x0)} ${f(y0)}V${f(y1)}H${f(x1)}V${f(y0)}Z`
      : `M${f(x0)} ${f(y0)}H${f(x1)}V${f(y1)}H${f(x0)}Z`;
  }
  const sweep = reverse ? 0 : 1;
  return `M${f(x0 + rr)} ${f(y0)}` +
    `H${f(x1 - rr)}A${f(rr)} ${f(rr)} 0 0 ${sweep} ${f(x1)} ${f(y0 + rr)}` +
    `V${f(y1 - rr)}A${f(rr)} ${f(rr)} 0 0 ${sweep} ${f(x1 - rr)} ${f(y1)}` +
    `H${f(x0 + rr)}A${f(rr)} ${f(rr)} 0 0 ${sweep} ${f(x0)} ${f(y1 - rr)}` +
    `V${f(y0 + rr)}A${f(rr)} ${f(rr)} 0 0 ${sweep} ${f(x0 + rr)} ${f(y0)}Z`;
}
/** Transform that centres the mark in a size x size box at the given height ratio. */
const centreTransform = (cut, size, height) => {
  const b = bboxOf(cut);
  const scale = (size * height) / (b.y1 - b.y0);
  const tx = size / 2 - ((b.x0 + b.x1) / 2) * scale;
  const ty = size / 2 - ((b.y0 + b.y1) / 2) * scale;
  return { scale, tx, ty };
};
const markPath = (cut = CUTS.regular) =>
  [rectPath(cut.stem), rectPath(cut.bowl), rectPath(cut.counter, true)].join('');

// --- SVG masters -----------------------------------------------------------
const svgMark = color => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" role="img" aria-label="Parley">
  <title>Parley</title>
  <path fill="${color}" fill-rule="nonzero" d="${markPath()}"/>
</svg>
`;
const svgInverted = () => {
  const { scale, tx, ty } = centreTransform(CUTS.regular, 24, 0.62);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" role="img" aria-label="Parley">
  <title>Parley, inverted</title>
  <rect width="24" height="24" rx="5.4" fill="${INK_HEX}"/>
  <g transform="translate(${f(tx)} ${f(ty)}) scale(${f(scale)})">
    <path fill="${PAPER_HEX}" fill-rule="nonzero" d="${markPath()}"/>
  </g>
</svg>
`;
};
const svgWordmark = () => {
  const { scale, tx, ty } = centreTransform(CUTS.regular, 32, 0.52);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 118 32" width="118" height="32" role="img" aria-label="Parley">
  <title>Parley wordmark</title>
  <g transform="translate(${f(tx - 8)} ${f(ty)}) scale(${f(scale)})">
    <path fill="${INK_HEX}" fill-rule="nonzero" d="${markPath()}"/>
  </g>
  <text x="27" y="23.4" fill="${INK_HEX}" font-family="Bricolage Grotesque, Georgia, serif" font-size="21" font-weight="600" letter-spacing="-0.3">Parley</text>
</svg>
`;
};

// --- Android vector drawables ---------------------------------------------
// Adaptive icons are 108dp square; the 24 unit mark is scaled to 66dp and
// centred so it sits inside the 72dp safe zone.
const vectorXml = ({ bg, fg, size = 66 }) => {
  const head = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp"
    android:viewportWidth="108" android:viewportHeight="108">`;
  if (bg) {
    return `${head}
    <path android:fillColor="${bg}" android:pathData="M0,0h108v108h-108z" />
</vector>
`;
  }
  const cut = CUTS.regular;
  const { scale, tx, ty } = centreTransform(cut, 108, size / 108);
  return `${head}
    <group android:translateX="${f(tx)}" android:translateY="${f(ty)}" android:scaleX="${f(scale)}" android:scaleY="${f(scale)}">
        <path android:fillColor="${fg}" android:fillType="nonZero" android:pathData="${markPath(cut)}" />
    </group>
</vector>
`;
};

// --- encoders --------------------------------------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let k = 0; k < 256; k++) {
    let c = k;
    for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[k] = c >>> 0;
  }
  return t;
})();
const crc32 = buf => {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(size * stride);
  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0;
    Buffer.from(rgba.subarray(y * size * 4, (y + 1) * size * 4)).copy(raw, y * stride + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}
function ico(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(entries.length, 4);
  let offset = 6 + entries.length * 16;
  const dir = [], blobs = [];
  for (const { size, data } of entries) {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size; e[1] = size >= 256 ? 0 : size;
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8); e.writeUInt32LE(offset, 12);
    dir.push(e); blobs.push(data); offset += data.length;
  }
  return Buffer.concat([header, ...dir, ...blobs]);
}

let count = 0;
const write = (rel, data) => {
  const path = join(ROOT, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
  count++;
};

// Masters, generated from the same numbers as the rasters.
write('brand/parley-mark.svg', svgMark('currentColor'));
write('brand/parley-mark-mono.svg', svgMark(INK_HEX));
write('brand/parley-mark-inverted.svg', svgInverted());
write('brand/parley-wordmark.svg', svgWordmark());

const tilePng = (size, opts) => png(size, tile(size, opts));
const glyphPng = (size, color = INK) => png(size, draw(size, { bg: null, fg: color, height: 0.94 }));

// Desktop window, taskbar and installer.
write('desktop/src-tauri/icons/32x32.png', tilePng(32, { height: 0.52 }));
write('desktop/src-tauri/icons/128x128.png', tilePng(128, { height: 0.55 }));
write('desktop/src-tauri/icons/128x128@2x.png', tilePng(256, { height: 0.55 }));
write('desktop/src-tauri/icons/icon.png', tilePng(512, { height: 0.55 }));
write('desktop/src-tauri/icons/icon.ico',
  ico([16, 32, 48, 256].map(size => ({ size, data: tilePng(size, { height: 0.52 }) }))));
// Favicon: bare glyph on transparent, so browser tabs stay quiet.
write('desktop/public/favicon.png', glyphPng(64));

// Browser extension toolbar: bare glyph, transparent and legible at 16.
for (const size of [16, 32, 48, 128]) {
  write(`desktop/extension/icon${size}.png`, glyphPng(size));
  write(`desktop/src-tauri/resources/extension/icon${size}.png`, glyphPng(size));
  write(`desktop/src-tauri/resources/extension/icon${size}@dark.png`, glyphPng(size, PAPER));
}

// Android raster fallbacks, plus the adaptive-icon foreground layer.
const DENSITY = {
  mdpi: { canvas: 108, legacy: 48 },
  hdpi: { canvas: 162, legacy: 72 },
  xhdpi: { canvas: 216, legacy: 96 },
  xxhdpi: { canvas: 324, legacy: 144 },
  xxxhdpi: { canvas: 432, legacy: 192 },
};
for (const [density, { canvas, legacy }] of Object.entries(DENSITY)) {
  for (const app of ['app', 'calls']) {
    const base = `${app}/src/main/res`;
    write(`${base}/mipmap-${density}/ic_launcher.png`, tilePng(legacy, { height: 0.5 }));
    write(`${base}/mipmap-${density}/ic_launcher_round.png`, png(legacy,
      draw(legacy, { bg: INK, fg: PAPER, height: 0.5, circle: true })));
    if (app === 'app') {
      write(`${base}/mipmap-${density}/ic_launcher_foreground.png`,
        png(canvas, draw(canvas, { bg: null, fg: PAPER, height: 0.5 })));
    }
  }
}

// Android adaptive-icon layers and monochrome layer, as vectors.
for (const app of ['app', 'calls']) {
  const base = `${app}/src/main/res`;
  write(`${base}/drawable/ic_launcher_background.xml`, vectorXml({ bg: INK_HEX }));
  write(`${base}/drawable/ic_launcher_foreground.xml`, vectorXml({ fg: PAPER_HEX }));
  write(`${base}/drawable/ic_launcher_monochrome.xml`, vectorXml({ fg: '#FFFFFF' }));
  const adaptive = `<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />
</adaptive-icon>
`;
  for (const name of ['ic_launcher', 'ic_launcher_round']) {
    write(`${base}/mipmap-anydpi-v26/${name}.xml`, adaptive);
  }
}

console.log(`wrote ${count} files`);
