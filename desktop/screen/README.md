# Screen harness

Renders one real screen outside Tauri so it can be photographed and audited.

Only `api.getUsageReport` is stubbed. The component, its stylesheets and its
fonts are the real ones, so what the camera sees is what the app draws. The data
in `usage-sample.json` is invented: the audit is about layout, colour, type and
copy, not about whether this machine has history.

    cd desktop
    npx vite build --config screen/vite.config.ts
    node screen/shoot.mjs        # needs a browser; CI has Edge

The `Render screens` workflow runs both steps on Windows and uploads the images.
Without a browser the step fails loudly rather than pretending to have looked.

Every screenshot is a judgement aid, not a gate. Whether a screen is slop is not
something a regex can answer, which is why this exists.
