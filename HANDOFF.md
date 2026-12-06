# Handoff

## Repository finding

The starting commit contains only a one-line README. There is no Android app, Tauri app, extension, workspace sandbox, settings or database to rename or migrate. Existing local-model, voice, bridge, web and sandbox behavior cannot be preserved or verified from this checkout. Locate the actual source before claiming a migration or feature parity. Do not delete or overwrite old user data when adding migration.

## Current state

Milestone 1 is **not complete**. The design plan, exact source SVG and rasterized icons, a React/Vite web-only visual scaffold, local font dependencies, theme tokens and a minimal web CI workflow are present. New chat, search and send are intentionally disabled; the scaffold is not a chat app or a Windows/Android build. It has not been audited visually with screenshots, tested on a phone, or reviewed for contrast. Adaptive launcher icons and Android font resources are not yet created. The frontend-design skill was not available in the environment; the unslop instructions were read from its GitHub repository. Complete the ordered design passes and final audit, and fix remaining accessibility and responsive issues. The visual scaffold is not a Tauri application.

## Next steps, in milestone order

1. Obtain the missing source, or explicitly build the desktop and Android apps from scratch. Complete the rename and a non-destructive, tested one-time data migration if the old data formats and locations can be recovered. Implement all screens, adaptive icons, offline fonts, Android light/dark/system themes and the complete desktop layout. Run the unslop passes and a case-insensitive old-name search. Verify builds before marking milestone 1 complete.
2. Implement provider abstraction and secure key storage; preserve or rebuild Local and Experimental bridge behavior. Official Arena documentation at https://platform.arena.ai/docs/api describes the OpenAI-compatible base URL `https://api.arena.ai/v1`, bearer authentication, `GET /v1/models` and `POST /v1/chat/completions`. Verify image format against official documentation before implementing it. Test streaming and error handling without logging keys.
3. Implement the command protocol with streaming boundaries and provenance safeguards, a canonical-path sandbox with no shell, away mode, enforceable autopilot limits, snapshots and undo. Add security tests before enabling file writes.
4. Implement ParleyCalls with authenticated pairing, end-to-end encryption, secure key storage, direct and relay transports, foreground service, notifications, chat sync and voice. A code alone is low entropy; use a reviewed PAKE and rate limiting. Build and document the Cloudflare Worker relay.
5. Implement the Parley Bridge extension and its localhost bridge. Verify manifest assets, Agent Mode detection, auto-injection, consent popup handling and streaming against real tabs.
6. Add Windows and both Android builds, stable signing using secrets, extension packaging and resource checks. Run and inspect all workflows, fix failures, audit all screens, and publish one release with direct artifact links. No release or device testing has been performed.

Do not claim the existing CI tests native apps, encryption, providers or hardware. The present workflow only tests and builds the scaffold. The local environment lacks Rust, Java, Gradle and Android SDK; use suitable build runners and check their results.
