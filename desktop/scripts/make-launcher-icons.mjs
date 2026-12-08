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
//
// The bowl is a semicircle of radius 3.7 rising from the stem at x 12.2, so it
// bulges to x 15.9. The previous box stopped at 13.2, the point where the arc
// meets the stem, which cut the bowl off and drew the mark wider and further
// right than the space it was placed in.
const GLYPH = { x0: 7, x1: 15.9, y0: 6, y1: 17 };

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
 * The Parley mark, evaluated exactly from the path in brand/parley-mark.svg:
 *
 *   M7 6 h5.2 a3.7 3.7 0 01 0 7.4 H10.2 V17 L7 14.2 V6 z
 *
 * which is three pieces: a block from the stem to where the bowl starts, the
 * bowl itself as a true semicircle bulging to x 15.9, and the diagonal tail.
 * The earlier sampler approximated the bowl with a thin disc of radius 3.1 at
 * 10.1 and missed both the bulge and the tail's shape, so the bitmap mark did
 * not match the vector one.
 */
function insideMark(nx, ny) {
  // nx, ny are 0..1 across the mark's own bounding box.
  const { x0, x1, y0, y1 } = GLYPH;
  const u = x0 + nx * (x1 - x0);
  const v = y0 + ny * (y1 - y0);

  // 1. The block: from the left edge to the bowl's start, down to where the
  //    stem ends and the tail begins.
  const inBlock = u >= 7 && u <= 12.2 && v >= 6 && v <= 13.4;

  // 2. The bowl: a semicircle on the block's right edge, centre (12.2, 9.7).
  const bowlDx = u - 12.2;
  const inBowl = u >= 12.2 && Math.hypot(bowlDx, v - 9.7) <= 3.7;

  // 3. The tail: quadrilateral (10.2,13.4) (10.2,17) (7,14.2) (7,13.4),
  //    tested with the cross-product sign so the diagonal stays a clean edge.
  const inTail = (() => {
    const poly = [[10.2, 13.4], [10.2, 17], [7, 14.2], [7, 13.4]];
    let sign = 0;
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i];
      const [bx, by] = poly[(i + 1) % poly.length];
      const cross = (bx - ax) * (v - ay) - (by - ay) * (u - ax);
      if (cross === 0) continue;
      const s = Math.sign(cross);
      if (sign === 0) sign = s;
      else if (s !== sign) return false;
    }
    return true;
  })();

  return inBlock || inBowl || inTail;
}

function render(size) {
  const png = new PNG({ width: size, height: size });
  const radius = size * 0.22; // Android's adaptive-icon corner, near enough
  // The mark covers 56% of the icon's height, centred.
  //
  // This used to be 66/108 * 0.55, borrowed from the adaptive icon, where the 66
  // is a slice of a 108 canvas that the launcher crops to. These bitmaps are not
  // cropped by anything: the PNG *is* the icon. Applying that factor here shrank
  // the mark to a third of the tile, which is why the launcher icon looked like a
  // dark square with a smudge in the middle rather than a mark.
  const markSpan = size * 0.56;
  const my = (size - markSpan) / 2;
  // The glyph's own aspect, so the box it is mapped into is the box it fills.
  // Centring the *scaled box* rather than the glyph is what pushed the mark up
  // and to the left: markW was derived from an aspect the sampler no longer used.
  const markW = markSpan * ((GLYPH.x1 - GLYPH.x0) / (GLYPH.y1 - GLYPH.y0));
  const mx = (size - markSpan) / 2 + (markSpan - markW) / 2;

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

      const nx = markW > 0 ? (px - mx) / markW : 0;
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
