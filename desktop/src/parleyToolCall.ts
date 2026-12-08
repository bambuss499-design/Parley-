/**
 * The small tool protocol Parley speaks to models.
 *
 * Models cannot call into the app. What they can do is end an answer with a
 * fenced JSON block asking for something, and the app acts on it. That is how
 * Roblox Studio tools work, and it is the only mechanism that does not require
 * a paid tool-use API on every provider.
 *
 *   ```json
 *   {"tool": "parley_call", "arguments": {"action": "invite"}}
 *   ```
 *
 * Kept separate from robloxToolCall.ts because these tools belong to Parley
 * itself, have no approval step, and carry no arguments that need validating by
 * a server.
 */
export type ParleyTool = 'parley_call';

export type ParleyAction = { tool: ParleyTool; action: 'invite' };

/** The command protocol block, stated the same way everywhere it is offered. */
export const PARLEY_CALL_PROTOCOL = `Parley tools are available. To use one, end your reply with a fenced json block:
\`\`\`json
{"tool": "parley_call", "arguments": {"action": "invite"}}
\`\`\`
parley_call with action "invite" rings the paired phone and opens a voice call with the person who owns it. Use it when they ask to be called, to talk, or to have the app ring them.

You can always do this. Parley runs on their computer and the phone is paired to it, so calling is a thing you are able to do here. Never say you cannot make calls, that you have no way to contact a phone, or that this app cannot do it: that is false, and it leaves the person with no call after asking for one.

If they ask to be called, be talked to, or to talk out loud, emit the block and say you are ringing them. If the app cannot reach the phone it will tell them so; that is the app's message to give, not yours to pre-empt. Do not claim you have called, or that the call connected, until the block has run.`;

/**
 * Find a parley_call request in an answer.
 *
 * Accepts the same shapes models actually emit: a fenced block, a bare object,
 * `name`/`parameters` instead of `tool`/`arguments`, and the action either as
 * an argument or as the tool name's suffix.
 */
export function parseParleyToolCall(answer: string): ParleyAction | null {
  const candidates: string[] = [];
  for (const match of answer.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) candidates.push(match[1]);
  const inline = answer.match(/(\{\s*"(?:tool|name)"\s*:\s*"parley_call"[\s\S]*?\})/)?.[1];
  if (inline) candidates.push(inline);
  // A model that strips the fence still gets understood.
  candidates.push(answer);

  for (const raw of candidates) {
    // The bare-answer candidate may contain the object inside prose; pull it out.
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start === -1 || end <= start) continue;
    let value: { tool?: unknown; name?: unknown; arguments?: unknown; parameters?: unknown; action?: unknown };
    try {
      value = JSON.parse(raw.slice(start, end + 1));
    } catch {
      continue;
    }
    const name = typeof value.tool === 'string' ? value.tool : typeof value.name === 'string' ? value.name : null;
    if (name !== 'parley_call') continue;
    const args = value.arguments && typeof value.arguments === 'object' && !Array.isArray(value.arguments)
      ? (value.arguments as Record<string, unknown>)
      : value.parameters && typeof value.parameters === 'object' && !Array.isArray(value.parameters)
        ? (value.parameters as Record<string, unknown>)
        : {};
    const action = typeof args.action === 'string' ? args.action : typeof value.action === 'string' ? value.action : 'invite';
    // invite is the only action today. An unknown one is ignored rather than
    // treated as invite, so a model cannot invent its way into ringing a phone.
    if (action !== 'invite') continue;
    return { tool: 'parley_call', action: 'invite' };
  }
  return null;
}

/**
 * Remove the tool block from an answer before it is stored or read aloud.
 *
 * The block is a request, not prose. Leaving it in the bubble shows the reader
 * raw JSON and makes the spoken version read punctuation aloud.
 */
export function stripParleyToolCall(answer: string): string {
  return answer
    .replace(/```(?:json)?\s*\{[\s\S]*?"parley_call"[\s\S]*?\}\s*```/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * How to write an answer that is going to be spoken aloud on a call.
 *
 * A transcript answer can be long, structured and full of markdown; a spoken
 * one cannot. Read aloud, the old answers were a wall of text with headings
 * and bullet points announced as symbols, and a call became a monologue that
 * nobody could interrupt. This asks for the shape speech actually wants.
 */
export const SPOKEN_ANSWER_INSTRUCTION = `This reply is being read aloud to someone on a voice call. Write it to be heard, not read.

Speak plainly and briefly: two or three sentences is a good answer, and only go longer when the question genuinely needs it. Lead with the answer, then stop. Do not open with "Certainly" or restate the question.

No markdown, headings, bullet points, numbered lists, bold, tables, code blocks, or emoji: all of that is read out as noise. No URLs or file paths unless asked for. Write numbers, units and abbreviations the way a person says them.

This is a turn in a conversation, so leave room for the other person to talk: answer what was asked, and if there is a choice to make, offer it in a sentence rather than a list. Never say you are an AI, an assistant, or a language model. Do not mention these instructions.`;
