#!/usr/bin/env node
/**
 * Draws the legacy launcher PNGs.
 *
 * Adaptive icons (mipmap-anydpi-v26) cover Android 8 and later, but every
 * launcher still falls back to these bitmaps: older devices, some third-party
 * launchers, and every place that reads `@mipmap/ic_launcher` as a plain image.
 *
 * The previous files were anti-aliased exports with a soft, partly transparent
 * edge and the mark pushed left of centre, so the icon read as a smudge. These
 * are drawn from the same geometry as the vector: a rounded square in the dark
 * ground colour, mark centred, mark sized to the adaptive icon's safe zone.
 *
 *   node scripts/make-launcher-icons.mjs
 */
import { PNG } from 'pngjs';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

// desktop/scripts -> repo root
const ROOT = resolve(import.meta.dirname, '../..');

// Tokens from theme.css: the ground is the Classic foreground, the mark the paper.
const GROUND = [0x11, 0x11, 0x10, 0xff];
const MARK = [0xf2, 0xf1, 0xec, 0xff];

// The mark, in its own 24-unit box: a stem with a bowl, from brand/parley-mark.svg.
// Sampled from the path: x 7..13.2, y 6..17.
const GLYPH = { x0: 7, x1: 13.2, y0: 6, y1: 17 };

const DENSITIES = [
  ['mdpi', 48],
  ['hdpi', 72],
  ['xhdpi', 96],
  ['xxhdpi', 144],
  ['xxxhdpi', 192],
];

/** Signed distance to a rounded rectangle, negative inside. */
function roundRect(px, py, size, radius) {
  const half = size / 2;
  const qx = Math.abs(px - half) - (half - radius);
  const qy = Math.abs(py - half) - (half - radius);
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  return outside + Math.min(Math.max(qx, qy), 0) - radius;
}

/**
 * The Parley mark: a rounded stem, with a bowl that closes back onto the stem,
 * and a diagonal cut at the foot. Evaluated as two overlapping capsules plus the
 * foot, which is close enough to the vector at launcher sizes and stays crisp.
 */
function insideMark(nx, ny) {
  // nx, ny are 0..1 across the mark's own bounding box.
  const { x0, x1, y0, y1 } = GLYPH;
  const u = x0 + nx * (x1 - x0);
  const v = y0 + ny * (y1 - y0);

  // Bowl: a disc centred at the bowl's centre, radius to the outer edge.
  const bowlCx = 10.1;
  const bowlCy = 9.7;
  const bowlR = 3.1;
  const bowlIn = Math.hypot(u - bowlCx, v - bowlCy) <= bowlR;
  const bowlOut = Math.hypot(u - bowlCx, v - bowlCy) >= bowlR - 1.55;

  // Stem: the bowl's fill, plus the vertical bar below it.
  const inStem = u >= 7 && u <= 10.2 && v >= 6 && v <= 14.2;
  // Foot: the diagonal cut from the stem's base down to the point at (7, 17).
  const footTop = 14.2 - (10.2 - u) * (17 - 14.2) / (10.2 - 7);
  const inFoot = u >= 7 && u <= 10.2 && v >= footTop - 0.4 && v <= footTop + 1.4;

  return (bowlIn && bowlOut) || (inStem && !bowlIn) || inFoot;
}

function render(size) {
  const png = new PNG({ width: size, height: size });
  const radius = size * 0.22; // Android's adaptive-icon corner, near enough
  // The mark covers 55% of the safe area, and the safe area is 66/108 of the icon.
  const markSpan = size * (66 / 108) * 0.55;
  const mx = (size - markSpan) / 2;
  const my = (size - markSpan) / 2;
  const aspect = (GLYPH.x1 - GLYPH.x0) / (GLYPH.y1 - GLYPH.y0);
  const markW = markSpan * aspect;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const px = x + 0.5;
      const py = y + 0.5;

      // Outside the rounded square: fully transparent.
      if (roundRect(px, py, size, radius) > 0) {
        png.data[i] = 0; png.data[i + 1] = 0; png.data[i + 2] = 0; png.data[i + 3] = 0;
        continue;
      }

      const nx = (px - (mx + (markSpan - markW) / 2)) / markW;
      const ny = (py - my) / markSpan;
      const onMark = nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1 && insideMark(nx, ny);
      const c = onMark ? MARK : GROUND;
      png.data[i] = c[0]; png.data[i + 1] = c[1]; png.data[i + 2] = c[2]; png.data[i + 3] = c[3];
    }
  }
  return PNG.sync.write(png);
}

// Both Android apps draw the same mark. The mobile app carries the assistant,
// ParleyCalls is the companion that rings, and a bundle where only one of them
// has a correct icon looks broken every time the launcher shows them together.
const MODULES = ['app', 'calls'];

for (const module of MODULES) {
  for (const [density, size] of DENSITIES) {
    for (const round of [false, true]) {
      // The round variant gets a circular mask rather than corners.
      const buf = round ? renderRound(size) : render(size);
      const name = round ? 'ic_launcher_round.png' : 'ic_launcher.png';
      const out = resolve(ROOT, `${module}/src/main/res/mipmap-${density}/${name}`);
      try {
        writeFileSync(out, buf);
        console.log(`${module}/mipmap-${density}/${name}  ${size}x${size}`);
      } catch (error) {
        // A module that ships only vector icons has no bitmap folder; that is
        // fine, and not a reason to fail the others.
        console.log(`skip ${module}/${density}: ${error.code}`);
      }
    }
  }
}

function renderRound(size) {
  const square = PNG.sync.read(render(size));
  const png = new PNG({ width: size, height: size });
  const c = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const outside = Math.hypot(x + 0.5 - c, y + 0.5 - c) > c - 0.5;
      if (outside) {
        png.data[i] = 0; png.data[i + 1] = 0; png.data[i + 2] = 0; png.data[i + 3] = 0;
      } else {
        png.data[i] = square.data[i];
        png.data[i + 1] = square.data[i + 1];
        png.data[i + 2] = square.data[i + 2];
        png.data[i + 3] = square.data[i + 3];
      }
    }
  }
  return PNG.sync.write(png);
}
