/**
 * Roblox chat mode.
 *
 * A chat can be a Roblox chat, and that is a property of the chat rather than
 * a place in the app. When it is on, the same chat window, the same model
 * picker and the same composer are used; what changes is the system prompt and
 * the fact that an answer may ask for a Studio tool, which is shown and
 * approved before anything touches the open place.
 *
 * The mode is deliberately independent of the provider. Because the protocol is
 * a fenced JSON block rather than a vendor tool API, it works with a local GGUF
 * and with every cloud provider, and it works through the browser bridge too:
 * the bridge sends text to a tab and reads text back, and a fenced block is
 * still text.
 */
import { parseRobloxToolCall, type PendingTool, type RobloxTool } from './robloxToolCall';

/** The system prompt additions that turn a chat into a Roblox chat. */
export function robloxSystemPrompt(tools: RobloxTool[]): string {
  if (tools.length === 0) {
    return `This chat is a Roblox Studio chat, but Roblox Studio is not connected right now.
Say so plainly if the person asks for anything that would need the place, and tell them to connect Studio in the chat toolbar or in Experimental → Roblox Studio. Do not pretend to inspect or change a place you cannot reach.`;
  }
  const described = tools
    .map((tool) => {
      const schema = JSON.stringify(tool.inputSchema).slice(0, 700);
      return `- ${tool.name}${tool.requiresApproval ? ' [changes Studio; approval required]' : ' [read-only]'}: ${tool.description.slice(0, 260)} Input schema: ${schema}`;
    })
    .join('\n')
    .slice(0, 12000);

  return `You are a careful Roblox Studio assistant working inside Parley. You can call tools on the person's open Studio place. Use a tool only when it is needed.

To call one, reply with exactly one fenced json block and no other text:
\`\`\`json
{"tool":"tool_name","arguments":{"studio_id":"...","other":"..."}}
\`\`\`

Use the exact tool name and its inputSchema field names. Get studio_id from list_roblox_studios when needed; never invent an ID or a tool name. After a tool result arrives, continue the person's request. If no tool is needed, answer normally. Tools can read or modify the place and the person must approve every call, so do not claim a change succeeded unless a tool result says it did.

Available tools:
${described}`;
}

/**
 * True when an answer is only a tool request. A model that writes a paragraph
 * and then the block is continuing a conversation; a model that writes nothing
 * but the block is waiting on the tool.
 */
export function answerIsOnlyToolCall(answer: string): boolean {
  return answer.replace(/```(?:json)?[\s\S]*?```/gi, '').replace(/[\s.,;:!?]/g, '').length === 0;
}

/** Find a Studio tool request in an answer, if the chat is a Roblox chat. */
export function findRobloxToolCall(answer: string, tools: RobloxTool[]): PendingTool | null {
  if (tools.length === 0) return null;
  return parseRobloxToolCall(answer, tools);
}

/**
 * The answer with a Studio tool request removed.
 *
 * A model that only asks for a tool leaves an empty bubble otherwise, and a
 * model that explains and then asks leaves JSON in the transcript that the
 * person did not write and cannot act on. The request is already shown in the
 * approval card, which is where it belongs.
 */
export function stripRobloxToolCall(answer: string): string {
  return answer
    .replace(/```(?:json)?\s*\{[\s\S]*?"tool"[\s\S]*?\}\s*```/gi, '')
    .replace(/\{\s*"tool"\s*:\s*"[^"]+"\s*,[\s\S]*?\}/g, '')
    .trim();
}

/** One line for the chat header, so the mode is never a guess. */
export function robloxModeSummary(connected: boolean, toolCount: number): string {
  if (!connected) return 'Studio not connected';
  return `Studio connected · ${toolCount} tool${toolCount === 1 ? '' : 's'}`;
}
