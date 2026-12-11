/**
 * How much room a reply gets.
 *
 * Three separate ceilings were conspiring here, and only one of them was the
 * setting the person was trying to raise:
 *
 * 1. The default was 4096 tokens. For a chat that is fine. For "build me a
 *    Roblox prototype" it is a paragraph and a half, so the model hit the cap
 *    on every turn and the person went looking for the setting.
 * 2. When a reply was cut off, the app asked the model to continue at most three
 *    times and then gave up with an error. A prototype is many times 4096, so
 *    three continuations still ended in "raise Maximum Generation Tokens" on a
 *    setting that was already at its maximum.
 * 3. The ceiling itself was 32768, when every current cloud model writes 128K.
 *
 * Raising a slider does not fix a chat that is being cut off every turn. The
 * default has to be usable and the continuation has to keep going.
 */

/** The smallest value the setting accepts. */
export const MIN_OUTPUT_TOKENS = 1024;

/**
 * The largest the setting accepts.
 *
 * 128K is what the current cloud models write in one response, so a ceiling
 * below it means the app is refusing to ask for output the provider would
 * happily produce. A model that cannot go this high clamps it on its side.
 */
export const MAX_OUTPUT_TOKENS = 131072;

/**
 * The default for a new install.
 *
 * 16384 tokens is roughly twelve thousand words: a whole file, or a screen of a
 * game, or a long explanation that does not stop halfway. It is also a ceiling
 * rather than a spend, so a short answer still costs what a short answer costs.
 * A default is a guess about what someone is doing, and the guess should be
 * wrong in the direction of finishing the work.
 */
export const DEFAULT_OUTPUT_TOKENS = 16384;

/**
 * Values that are a plausible answer when someone types one, in the order the
 * old code's cap sat: if a stored setting is below the default because it was
 * saved under the old ceiling, it is not raised automatically. It is only
 * clamped into range, because silently changing someone's number is worse than
 * leaving it where they put it.
 */
export function clampOutputTokens(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_OUTPUT_TOKENS;
  return Math.min(MAX_OUTPUT_TOKENS, Math.max(MIN_OUTPUT_TOKENS, Math.round(value)));
}

/**
 * How many times a cut-off reply may be asked to continue.
 *
 * It was three. A reply of 4096 tokens that stops at 4096 has done about a third
 * of a small script, so three continuations is a quarter of a prototype and the
 * app then throws an error blaming a setting. The number is per reply and the
 * cost is real, so it is bounded: 24 continuations is a 400k-token answer at the
 * default, which is past the point of being a useful single reply and well past
 * the point where a person would rather it just stopped. What it is not is a
 * number small enough to be reached by ordinary work.
 */
export const MAX_CONTINUATIONS = 24;

/**
 * The per-stream byte ceiling, in bytes.
 *
 * Separate from tokens because tokens are a provider's unit and this is a
 * guard against a runaway stream filling memory. It was 16 MiB, which at roughly
 * four bytes per token is around four million tokens: far past any model's
 * output, so it never fired first and was never the reason for a cutoff. It
 * stays generous, and it is documented here so the next person can tell the
 * difference between this and the token budget.
 */
export const MAX_STREAM_TEXT_BYTES = 64 * 1024 * 1024;
