# Parley mark

The original Parley glyph — a `P` with a flat top, a squared stem, a round bowl
and a diagonal tail — drawn as one closed path and shipped in a single ink.
Only the colour changed in the Studio redesign; the shape is unchanged.

| File | Use |
| --- | --- |
| `parley-mark.svg` | Glyph only, `currentColor`. Ink on paper, paper on ink. |
| `parley-mark-inverted.svg` | Ink tile + paper glyph, for places with no background. |
| `parley-mark-mono.svg` | One fixed ink, for print and light lockups. |
| `parley-wordmark.svg` | Glyph plus the name; the text falls back to Georgia. |

## Geometry

One path on a 24 unit grid:

```
M7 6 h5.2 a3.7 3.7 0 0 1 0 7.4 H10.2 V17 L7 14.2 V6 z
```

Read in order: start at the top-left of the stem, run right along the flat top,
arc down the bowl to `(12.2, 13.4)`, come back to the stem, drop to the tail
point at `(10.2, 17)`, cut diagonally up-left to `(7, 14.2)` and close. The
bounding box is x 7…15.9, y 6…17, and the tile cuts it at 0.55 of the edge.

The Android adaptive layers use the same path and the same grid the launcher
used before the redesign, so the installed icon is pixel-for-pixel the old
shape with ink and paper in place of blue and white.

## Rules

- One solid colour. Never a gradient, glow or shadow on the mark.
- Minimum size 12px for the tile, 16px for the bare glyph.
- Clear space is the stem width on every side.
- Never place the bare glyph on a photograph; use the inverted tile there.

## Generation

```sh
node scripts/brand/build-icons.mjs
```

The script holds the geometry once and writes:

- `brand/*.svg` — the masters above, so they cannot drift from the rasters.
- `desktop/src-tauri/icons/*` — window, taskbar and installer, including the ICO.
- `desktop/public/favicon.png` and both extension icon sets (plus `@dark`).
- `app/` and `calls/` `mipmap-*` rasters, at every density.
- `app/` and `calls/` `drawable/ic_launcher_*.xml` vector layers, including the
  monochrome layer for Android 13 themed icons.

No image library is involved: the rasteriser samples coverage 4×4 per pixel and
the PNG/ICO encoders are written in the script. `npm run check:brand` asserts the
shipped files still match the geometry.

Credit: the unslop checklist this project is audited against is Damir
Sokolovsky's, [github.com/heydamir/unslop](https://github.com/heydamir/unslop),
CC BY 4.0.
