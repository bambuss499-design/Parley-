import type { ChatMessage, PromptTurn } from './types';
const NOTICE = /^(Engine notice|Arena Bridge notice|Provider notice):/i;

/** Old errors were saved as answer text. They must never be replayed to a
 * model: they waste tokens and can make a chat appear permanently blocked.
 * Empty assistant rows and image history are preserved as before. */
export function historyForPrompt(messages: ChatMessage[]): PromptTurn[] {
  return messages
    .filter(message => !NOTICE.test(message.content.trim()))
    .filter(message => !(message.role === 'assistant' && !message.content.trim()))
    .map(message => ({ role: message.role, content: message.content, images: message.images }));
}
