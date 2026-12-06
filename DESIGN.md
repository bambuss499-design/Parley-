# Design plan and initial audit

## Audit of the imported source

This audit covers the source imported from commit `9fa9d2d` of the supplied branch. No existing features have been removed as part of this audit. Screenshots and an interactive accessibility review are still needed.

- Desktop: `desktop/src/index.css` defines four prism themes, multiple accent colors, gradients, glass borders, blur, bokeh and heavy shadows. Components include chat, model management, personalities, workspace, settings and the experimental bridge. The visual system conflicts with the requested flat, single-accent system. Preserve these features when changing their presentation.
- Android: `app/src/main/java/com/luai/localai/ui/theme/LuaiTheme.kt` defines Aero and pride palettes, gradients and glass styling. The app has chat, model, personality and settings screens and a voice overlay. Apply the same design to those screens without removing capabilities.
- The original checkout at the current branch's base did not contain these files; the user supplied the correct source branch. The earlier scaffold has been removed in favor of that source.

The unslop skill instructions were read from its GitHub repository. No installable skill list or frontend-design skill was available in this environment. The requested brief takes precedence. The passes below and screenshot review have not yet been completed.

## Direction

Use the supplied exact light and dark token values, with Light, Dark and System settings. Use locally bundled Bricolage Grotesque for headings, Geist for interface and message text, and Geist Mono for code. Desktop uses a 272px sidebar, a main surface up to 760px, and a collapsible 328px activity and sources panel. The composer is at most 720px wide; messages are plain text with avatars and activity disclosures rather than bubbles. Android uses the same tokens without dynamic color. Use the supplied mark exactly, with theme-aware colors inside the apps and fixed light colors for icons. ParleyCalls uses its inverse.

Keep the accent concentrated on primary actions and the voice disc. Use borders rather than glow; use spacing and type hierarchy rather than decoration. Preserve keyboard focus, adapt to narrow screens and respect reduced motion. Before release, audit every screen in both themes in this order: spacing, color, icons, copy, type, layout, details, motion. Avoid gradients, blur, bokeh, glass, unnecessary motion and decorative imagery.

## Desktop transition in progress

The desktop now has the requested light/dark/system token values, locally bundled font packages and a theme-aware header mark. Existing feature screens still use legacy component styles and aliases; this is not the completed visual pass. Background bokeh and the glass/bokeh settings controls were removed. Legacy stored theme IDs are mapped to light or dark without deleting settings. The Windows and extension icon files and Android adaptive foreground/background have been replaced with the specified mark; these need native-build and visual verification. The required ordered passes, Android theme, responsive layout, contrast review and final audit remain open.

Android now has an initial token palette, system theme detection, locally bundled fonts, flat background and legacy preference mapping. Existing screens still contain gradients, legacy component styling and copy and must be individually reviewed. The Android theme change needs CI and device verification before it can be considered complete.

The desktop message and composer transition now removes the main message bubbles, adds names and times, limits reading width and uses a round send/stop control. The Android voice overlay now uses a flat disc and a single audio-reactive ring rather than continuous animation. These are partial passes, not a complete screen audit.

The Android chat has a first flat-message pass with names and timestamps, bundled code font and the theme-aware logo; desktop navigation now uses sentence-case group labels, keyboard-selectable chats and the specified sidebar width. Individual components still require visual and accessibility auditing and this does not complete milestone 1.

## Remaining source audit (not a visual sign-off)

- Spacing/layout: desktop settings and model screens still use legacy cards and dense toolbars; Android model and personality sheets need phone-width review. The requested desktop maximum-width three-column layout is only partially implemented.
- Color/icons: desktop model, personality and workspace components still include hard-coded status colors and personality emoji; Android personality controls also show emoji. Review against the token and no-emoji rules without deleting saved personality data.
- Copy/type: legacy labels, titles and helper text remain in desktop and Android screens. Check code and message typography on the built apps, including font fallback and contrast.
- Details/motion: interactive disclosures, focus order, screen readers, reduced motion, streaming and drawer behavior require manual testing in light and dark. No screenshots or real-device audit have been performed.
- ParleyCalls: no screens exist yet, so no audit can be performed.
