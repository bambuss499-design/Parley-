# Read-only autopilot

The experimental foreground autopilot is opt-in in desktop Settings. Open the local or Arena API chat you want it to use, enter the instruction to repeat, set limits, then choose Start autopilot. It starts a turn when idle and no more often than once per minute. The defaults and hard maximums are 40 turns, 120 minutes and 3 errors; each may be lowered. Stop is available in Settings and in the chat. Stop also requests cancellation of an in-progress autopilot response. Closing Parley stops the run; it does not restart automatically. A sleeping or closed computer cannot perform turns.

Every autopilot turn forces workspace tools to read-only, even if normal workspace settings permit writes. This is a safety restriction while conflict-aware automatic undo is unavailable; it is not full file-editing autopilot. Internet tools, model-provider requests and their costs may still apply according to your existing settings. Treat model and web output as untrusted, and keep independent backups. Arena browser-extension chats are not supported by this mode.

The requested away detection, 10-minute call trigger, background/full-screen call service, and phone-side autopilot controls are not implemented. This feature and its interaction with real providers and devices have not been tested end to end.
