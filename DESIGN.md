# Parley — design plan

## Audit note (unslop step 1–2)

The repository contained no UI to audit: the checkout held only a one-line
README. There is no Frutiger Aero, glass, bokeh or pride theme in the tree to
remove, and no existing screen to screenshot. This is a greenfield build, so
the unslop audit is recorded as "no existing UI" and the direction below comes
entirely from the brief. The unslop skill (Damir Sokolovsky, CC BY 4.0) was
read from github.com/heydamir/unslop and its passes (spacing, color, icons,
copy, type, layout, details, motion) should be applied to every screen in Parley
desktop, Parley Android and ParleyCalls, in light and dark, as they are built.
A final audit pass is required before release (Milestone 6).

## Direction (unslop step 4)

- **Product.** A chat app for Windows and Android that runs a local model or
  an Arena brain, and lets any text-only model act on files and call the user
  through a hidden command layer.
- **Character.** Calm, exact, a little warm.
- **World.** Printed correspondence. Paper-white surfaces, ink-blue accent,
  cool blue-grey neutrals. The app reads like a well-set letter, not a
  dashboard.
- **Moments.** Two places carry the richness: the voice orb (a flat accent
  disc with one soft ring that reacts to audio level) and the "Worked for 4s"
  disclosure that lists what the model did. Everything else stays quiet so
  those two read instantly.
- **Type voice.** Bricolage Grotesque for the wordmark and headings only.
  Geist for everything else. Geist Mono for code and pairing codes.

## Palette

One accent. No gradients, glass, blur, bokeh, glow or neon anywhere.

Light: bg `#F1F3F7`, surface `#FFFFFF`, sunk `#E7EBF2`, line `#D6DCE7`,
line-soft `#E4E8F0`, fg `#141A26`, fg-2 `#434E66`, fg-3 `#65718A`,
accent `#3347D9`, on-accent `#FFFFFF`, accent-soft `#E3E7FC`,
accent-line `#B7C0F3`, ok `#17794F`, bad `#B02A2A`.

Dark: bg `#0E121A`, surface `#141924`, sunk `#1B2131`, line `#283044`,
line-soft `#1F2638`, fg `#E8ECF5`, fg-2 `#B0BAD0`, fg-3 `#8893AB`,
accent `#8392FF`, on-accent `#0B1022`, accent-soft `#222A55`,
accent-line `#3A4690`, ok `#4CC38A`, bad `#F0707A`.

The desktop token table lives in `desktop/src/tokens.css`. Android themes have not been built yet.

## Type

- Bricolage Grotesque 600/700: wordmark, chat title, headings.
- Geist 400/500/600: all UI and message text.
- Geist Mono: code, commands, pairing codes.
- Message text 15px, line height 1.7, max 68 characters per line.
- UI text 14px. No all-caps labels. Sentence case everywhere.

Fonts are bundled locally through the `@fontsource` npm packages
(`@fontsource-variable/bricolage-grotesque`, `@fontsource/geist`,
`@fontsource/geist-mono`). No font is ever loaded from a CDN. Android must bundle the same families as font resources.

## Layout

Desktop, three columns:

- Sidebar 272px on bg: logo and wordmark, filled accent "New chat" button
  (36px high, 9px radius), search field, chats grouped under "Today" and
  "Last week" in sentence case, user at the bottom.
- Main column, 760px max, on surface, 56px header (chat title left,
  model/brain picker and Sources button right).
- Right panel 328px, collapsible: sources for the selected answer, plus
  command activity and files touched.
- Composer 720px max, 16px radius, 1px line border, the only elevated shadow
  besides menus. Round 34px send button becomes a stop button while
  generating. Hint line: "Enter sends, Shift+Enter adds a line."

Messages have no bubbles. Each has a small avatar, a name and a time. User
text is plain. Assistant text sits under a collapsed "Worked for 4s"
disclosure listing its steps (command and tool activity goes here). Citations
are small numbered chips that open the right panel. Under each reply: copy,
regenerate, good, bad. Follow-up suggestions are pill chips.

Android uses the same tokens in Compose with Material dynamic color off and
no default Material purple.

## Rules applied on every screen

- Radii by role: 6, 9, 10, 12, 16, pill. Never one radius everywhere.
- Active list items use the surface color with a 1px border, not an accent
  rail.
- No gradients, glass, blur, bokeh, glow, neon, emoji as icons, all-caps
  labels, "A · B · C" meta strings, or arrows appended to button text.
- Motion only in response to the user (streaming, disclosures, 200ms
  drawers). Reduce-motion is respected.
- Copy: sentence case, plain verbs. A button says exactly what it does.
  Errors say what happened and how to fix it, with no apology.
- Quality floor: visible keyboard focus, contrast that passes in both
  themes, nothing clipped, works at phone width.
- Voice orb: flat accent disc with one soft ring that reacts to audio level.
  No glass.

## Logo

Accent-colored rounded square with a white speech-bubble "P", used exactly as
specified. Inside the apps the rect uses the accent token and the path uses
the on-accent token so it adapts to dark mode. App icons render the
light-theme version to PNG and ICO. Android adaptive icon: solid `#3347D9`
background, white glyph inside the central 66% safe zone. ParleyCalls uses
the same mark inverted (white tile, `#3347D9` glyph).

Source SVG: `assets/logo/parley-logo.svg`. Rendered PNG/ICO files are
generated by `assets/logo/render.mjs` and committed next to it.
