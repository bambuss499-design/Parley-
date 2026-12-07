export type ChatKind = 'arena_api' | 'local' | 'arena_agent';
export const DEFAULT_CHAT_KEY = 'parley.chat.defaultKind';
export function getDefaultChatKind(): ChatKind {
  const value = localStorage.getItem(DEFAULT_CHAT_KEY);
  return value === 'local' || value === 'arena_agent' || value === 'arena_api' ? value : 'arena_api';
}
