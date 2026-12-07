# Parley mark

One geometry, three inks. The mark is a `P` whose bowl stays open, drawn from
the centreline with a 2.2 stroke at a 24 unit box: `M8 6v12M8 6.6h4.4a3.6 3.6 0 0 1 0 7.2H8`.

| File | Use |
| --- | --- |
| `parley-mark.svg` | Glyph only, `currentColor`. Black on light, white on ink. |
| `parley-mark-inverted.svg` | Ink tile + paper glyph, for contexts with no background. |
| `parley-mark-mono.svg` | Pure black on transparent, print and light lockups. |
| `parley-wordmark.svg` | Glyph plus name; text is `currentColor` and falls back to Geist. |

Rules: one solid colour, never a gradient tile, never a glow or shadow. Minimum
size 16px. Clear space is the width of the stem (`2.2` units) on every side.
The raster icons in `desktop`, `app` and `calls` are generated from
`scripts/brand/build-icons.mjs`, which draws this geometry directly instead of
rasterising the SVG, so no system SVG library is needed.
