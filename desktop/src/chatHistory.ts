import type { ChatMessage, PromptTurn } from './types';
const NOTICE = /^(Engine notice|Arena Bridge notice|Provider notice):/i;

/**
 * The prefix a tool result carries into the prompt.
 *
 * Models are trained to read a result as a result when it is framed that way.
 * Sending the raw text as a user turn made the model treat it as something the
 * person had just typed, so it answered the tool output instead of continuing
 * the task, and the output appeared in the person's own bubble in the
 * transcript. Both symptoms are the same mistake: a tool result is not speech.
 */
export const TOOL_RESULT_PREFIX = '[Tool result]';

/**
 * One line describing what happened, for a model that only sees text.
 *
 * The name is already in the content because the result was produced by the
 * call it answers, so this only has to make the framing unambiguous.
 */
function asToolTurn(message: ChatMessage): PromptTurn {
  const body = message.content.trim();
  const framed = body.startsWith(TOOL_RESULT_PREFIX)
    ? body
    : `${TOOL_RESULT_PREFIX} ${body || '(the tool returned nothing)'}`;
  return { role: 'user', content: framed, images: message.images };
}

/**
 * The turns to send to a model.
 *
 * Old errors were saved as answer text. They must never be replayed to a model:
 * they waste tokens and can make a chat appear permanently blocked. Empty
 * assistant rows and image history are preserved as before.
 *
 * Tool results are folded into the conversation as framed results rather than
 * passed through as user messages, and consecutive tool results are joined, so
 * a model that ran three tools sees one block of results instead of three.
 */
export function historyForPrompt(messages: ChatMessage[]): PromptTurn[] {
  const turns: PromptTurn[] = [];
  for (const message of messages) {
    if (NOTICE.test(message.content.trim())) continue;
    // An assistant row that asked for a tool is kept even with no prose: the
    // request is the question the next result answers. Dropping it left the
    // model with `[Tool result] ...` and no memory of asking for anything, so it
    // re-requested the call or answered as if the work had happened by itself.
    const askedForTool = Boolean(message.toolRequest?.name);
    if (message.role === 'assistant' && !message.content.trim() && !askedForTool) continue;

    if (message.role === 'tool') {
      const turn = asToolTurn(message);
      const last = turns[turns.length - 1];
      // Two results in a row read as one block: no model benefits from a
      // turn boundary between them, and it keeps the prompt shorter.
      if (last && last.content.startsWith(TOOL_RESULT_PREFIX) && message.images.length === 0) {
        last.content = `${last.content}\n\n${turn.content}`;
        continue;
      }
      turns.push(turn);
      continue;
    }

    if (message.role === 'assistant' && askedForTool) {
      // Rebuild the request the way the model wrote it. `tool` and `name` are
      // both included because models in this mode use either key, and the
      // request is read back by the same parser that produced it.
      const request = `\`\`\`json\n${JSON.stringify({
        tool: message.toolRequest!.name,
        arguments: message.toolRequest!.args ?? {},
      })}\n\`\`\``;
      const content = message.content.trim() ? `${message.content.trim()}\n${request}` : request;
      turns.push({ role: 'assistant', content, images: message.images });
      continue;
    }

    turns.push({ role: message.role, content: message.content, images: message.images });
  }
  return turns;
}
