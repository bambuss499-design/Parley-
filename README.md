# Parley

Parley is a work-in-progress chat application. This repository currently contains a **web design scaffold only**; it cannot send messages or connect to a model. Windows and Android apps, the bridge, and ParleyCalls are not yet implemented. See [HANDOFF.md](HANDOFF.md) for the remaining work.

## Run the scaffold

Install Node.js 22, then run:

```sh
npm ci
npm run dev
```

Run `npm test` and `npm run build` to check the current scaffold. Fonts are bundled via npm dependencies; the built page does not load them from a CDN. The appearance setting is stored in browser local storage. This is not secure storage and must not be used for API keys.

The design direction and audit status are in [DESIGN.md](DESIGN.md). Logo assets can be regenerated with `npm run icons`.
