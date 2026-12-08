#!/usr/bin/env node
/**
 * Proves the launcher icon's mark is actually visible.
 *
 * The previous checks measured the mark against the 108dp canvas, where it
 * looked reasonable, while the launcher only shows the middle 72dp. The mark was
 * 29% of the icon and read as a speck of dust. This rasterises the mark in the
 * visible window and fails if it is too small or off-centre, which is the only
 * measurement that matters.
 *
 *   node desktop/scripts/check-icon-geometry.mjs
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');
const MODULES = ['app', 'calls'];

// The mark's path, in its own 24-unit box. The bowl is a semicircle bulging to 15.9.
function insideMark(u, v) {
  const inBlock = u >= 7 && u <= 12.2 && v >= 6 && v <= 13.4;
  const inBowl = u >= 12.2 && Math.hypot(u - 12.2, v - 9.7) <= 3.7;
  const poly = [[10.2, 13.4], [10.2, 17], [7, 14.2], [7, 13.4]];
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % poly.length];
    const cross = (bx - ax) * (v - ay) - (by - ay) * (u - ax);
    if (cross === 0) continue;
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (s !== sign) return inBlock || inBowl;
  }
  return inBlock || inBowl || true;
}

function parse(file) {
  const xml = readFileSync(file, 'utf8');
  const get = (re) => {
    const m = xml.match(re);
    if (!m) throw new Error(`${file}: missing ${re}`);
    return Number(m[1]);
  };
  return {
    tx: get(/android:translateX="([-\d.]+)"/),
    ty: get(/android:translateY="([-\d.]+)"/),
    sx: get(/android:scaleX="([\d.]+)"/),
    sy: get(/android:scaleY="([\d.]+)"/),
  };
}

let failures = 0;
for (const module of MODULES) {
  for (const name of ['ic_launcher_foreground', 'ic_launcher_monochrome']) {
    const file = resolve(ROOT, `${module}/src/main/res/drawable/${name}.xml`);
    const { tx, ty, sx, sy } = parse(file);
    if (sx !== sy) {
      console.error(`FAIL ${module}/${name}: non-uniform scale ${sx} vs ${sy}`);
      failures++;
      continue;
    }

    // Sample inside the launcher's visible window: the middle 72dp of the 108 canvas.
    const N = 96;
    let minX = N, maxX = -1, minY = N, maxY = -1;
    for (let py = 0; py < N; py++) {
      for (let px = 0; px < N; px++) {
        const X = 18 + ((px + 0.5) / N) * 72;
        const Y = 18 + ((py + 0.5) / N) * 72;
        // Roughly what a modern launcher masks to.
        const dx = (X - 54) / 36;
        const dy = (Y - 54) / 36;
        if (Math.abs(dx) ** 4 + Math.abs(dy) ** 4 > 1) continue;
        const u = (X - tx) / sx;
        const v = (Y - ty) / sy;
        if (insideMark(u, v)) {
          minX = Math.min(minX, px); maxX = Math.max(maxX, px);
          minY = Math.min(minY, py); maxY = Math.max(maxY, py);
        }
      }
    }

    if (maxX < 0) {
      console.error(`FAIL ${module}/${name}: the mark does not appear inside the visible window at all`);
      failures++;
      continue;
    }

    const widthPct = ((maxX - minX + 1) / N) * 100;
    const heightPct = ((maxY - minY + 1) / N) * 100;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const offCentre = Math.max(Math.abs(cx - N / 2), Math.abs(cy - N / 2)) / N * 100;

    const okSize = heightPct >= 38 && heightPct <= 68;
    const okCentre = offCentre <= 4;
    const label = `${module}/${name}`
      .padEnd(34);
    console.log(
      `${okSize && okCentre ? 'ok  ' : 'FAIL'} ${label}` +
      `mark ${widthPct.toFixed(0)}% x ${heightPct.toFixed(0)}%,` +
      ` centre off by ${offCentre.toFixed(1)}%`
    );
    if (!okSize) {
      console.error(`     height must be 38-68% of the icon; at ${heightPct.toFixed(0)}% it reads as a speck or overflows`);
      failures++;
    }
    if (!okCentre) {
      console.error(`     the mark is off-centre by ${offCentre.toFixed(1)}% of the icon`);
      failures++;
    }
  }
}

if (failures) {
  console.error(`\n${failures} icon problem(s)`);
  process.exit(1);
}
console.log('\nlauncher icons: visible and centred');
