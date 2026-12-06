/** Non-secret instructions stored locally; the selected provider receives them. */
export const BEHAVIOR_GLOBAL = 'parley.behavior.global';
export const behaviorOverrideKey = (id: string) => `parley.behavior.chat.${id}`;
export function effectiveBehavior(conversationId: string): string {
  return (localStorage.getItem(behaviorOverrideKey(conversationId)) ?? localStorage.getItem(BEHAVIOR_GLOBAL) ?? '').slice(0, 8000).trim();
}
export function composeSystemPrompt(personality: string, conversationId: string): string {
  return [personality.trim(), effectiveBehavior(conversationId)].filter(Boolean).join('\n\n');
}
