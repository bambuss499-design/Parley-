# Parley mark

An open-bowl `P`: a stem, a bowl joined into it, and a counter punched through.
Everything is drawn from rounded rectangles, so the same numbers describe the
SVG, the raster icons and the Android vectors.

| File | Use |
| --- | --- |
| `parley-mark.svg` | Glyph only, `currentColor`. Ink on paper, paper on ink. |
| `parley-mark-inverted.svg` | Ink tile + paper glyph, for places with no background. |
| `parley-mark-mono.svg` | One fixed ink, for print and light lockups. |
| `parley-wordmark.svg` | Glyph plus the name; the text falls back to Georgia. |

## Geometry

All numbers are in a 24 unit box, with a 2.2 unit stroke weight:

| Part | x | y | corner radius |
| --- | --- | --- | --- |
| Stem | 7.0 – 9.6 | 5.9 – 18.1 | 0 |
| Bowl | 7.0 – 12.9 | 5.9 – 12.5 | 2.95 |
| Counter | 9.9 – 11.55 | 7.95 – 10.45 | 1.25 |

The counter is drawn with inverted winding under `fill-rule: nonzero`, so it
knocks out of the bowl without a second colour. The bowl overlaps the stem by
2.6 units, which closes the join with no seam at any size.

There is a second, heavier cut for 16–32px (`small` in the generator), where a
2.2 unit ring would close up. It widens the stem and the counter rather than
redrawing the shape.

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
