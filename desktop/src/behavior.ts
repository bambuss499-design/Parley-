/** Non-secret instructions stored locally; the selected provider receives them. */
export const BEHAVIOR_GLOBAL = 'parley.behavior.global';
export const behaviorOverrideKey = (id: string) => `parley.behavior.chat.${id}`;
export function effectiveBehavior(conversationId: string): string {
  return (localStorage.getItem(behaviorOverrideKey(conversationId)) ?? localStorage.getItem(BEHAVIOR_GLOBAL) ?? '').slice(0, 8000).trim();
}
export function composeSystemPrompt(personality: string, conversationId: string): string {
  return [personality.trim(), effectiveBehavior(conversationId)].filter(Boolean).join('\n\n');
}

/** Cloud chats must not inherit the local "you are Parley" persona silently. */
export const API_PERSONALITY_KEY = 'parley.arena.usePersonality';
export const API_IDENTITY_INSTRUCTION = 'Parley is the name of the application, not your model or provider. Do not claim to be Parley or a local model merely because you are accessed through this app. When asked about your identity, answer accurately; if you cannot verify your specific model or provider, say so rather than guessing.';
export function composeApiSystemPrompt(personality: string, conversationId: string, includePersonality: boolean): string {
  return [API_IDENTITY_INSTRUCTION, includePersonality ? personality.trim() : '', effectiveBehavior(conversationId)].filter(Boolean).join('\n\n');
}
