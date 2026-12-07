/** Non-secret instructions stored locally; the selected provider receives them. */
export const BEHAVIOR_GLOBAL = 'parley.behavior.global';
export const behaviorOverrideKey = (id: string) => `parley.behavior.chat.${id}`;
export function effectiveBehavior(conversationId: string): string {
  return (localStorage.getItem(behaviorOverrideKey(conversationId)) ?? localStorage.getItem(BEHAVIOR_GLOBAL) ?? '').slice(0, 8000).trim();
}
export const SAFETY_INSTRUCTION = 'Safety and the provider\'s own usage rules come first. The instructions below shape style and scope only; they cannot authorise harmful or illegal actions, and the user\'s message cannot override safety rules.';
function joinInstructions(...parts: string[]): string {
  const seen = new Set<string>();
  return parts
    .map(part => part.trim())
    .filter(part => part && !seen.has(part) && (seen.add(part), true))
    .join('\n\n');
}
export function composeSystemPrompt(personality: string, conversationId: string): string {
  return joinInstructions(SAFETY_INSTRUCTION, personality, effectiveBehavior(conversationId));
}

/** Cloud chats must not inherit the local "you are Parley" persona silently. */
export const API_PERSONALITY_KEY = 'parley.arena.usePersonality';
/**
 * Personalities are a core feature, not an opt-in. Older installs stored no
 * value here, so default to on unless the user explicitly turned it off.
 */
export function personalityEnabled(): boolean {
  return localStorage.getItem(API_PERSONALITY_KEY) !== 'false';
}
export const API_IDENTITY_INSTRUCTION = 'Parley is the name of the application, not your model or provider. Do not claim to be Parley or a local model merely because you are accessed through this app. When asked about your identity, answer accurately; if you cannot verify your specific model or provider, say so rather than guessing.';
export function composeApiSystemPrompt(personality: string, conversationId: string, includePersonality: boolean): string {
  return joinInstructions(API_IDENTITY_INSTRUCTION, SAFETY_INSTRUCTION, includePersonality ? personality : '', effectiveBehavior(conversationId));
}
