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

Use the exact tool name and its inputSchema field names. Never invent an ID or a tool name.

If a tool needs a studio_id and you do not already have one in this conversation, your very first action must be list_roblox_studios with empty arguments. Do not ask the person for the ID, and do not explain that you need it: call the tool. If the tool result does not come back, do not repeat the same call and do not claim it failed. Say once that the request is waiting on approval in Parley, and stop.

After a tool result arrives, continue the person's request without asking permission again. If no tool is needed, answer normally. Tools can read or modify the place and the person must approve every call, so do not claim a change succeeded unless a tool result says it did.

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

/**
 * Find a Studio tool request in an answer.
 *
 * The tool list is a hint, not a gate. An earlier version refused to return
 * anything when the list was empty, and the list was read from a stale closure,
 * so every request was silently dropped and the approval card never appeared.
 * The model naming a tool is the fact that matters; whether it is in the list
 * decides only how much the card can say about it.
 */
export function findRobloxToolCall(answer: string, tools: RobloxTool[]): PendingTool | null {
  const known = parseRobloxToolCall(answer, tools);
  if (known) return known;
  // Not in the list: still surface it, with a tool record that says so. The
  // request cannot run without approval either way, and a card that says
  // "unknown tool" is far better than a chat that stops with no explanation.
  const loose = parseRobloxToolCall(answer, []);
  if (loose) return loose;
  const raw = answer.match(/```(?:json)?\s*(\{[\s\S]*?"tool"[\s\S]*?\})\s*```/i)?.[1]
    ?? answer.match(/(\{\s*"tool"\s*:[\s\S]*?\})/)?.[1];
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { tool?: unknown; name?: unknown; arguments?: unknown };
    const name = typeof value.tool === "string" ? value.tool : typeof value.name === "string" ? value.name : null;
    if (!name) return null;
    return {
      tool: { name, description: "This tool was not in the list Studio reported.", inputSchema: {}, requiresApproval: true },
      args: value.arguments && typeof value.arguments === "object" && !Array.isArray(value.arguments)
        ? (value.arguments as Record<string, unknown>)
        : {},
      raw: raw.slice(0, 4000),
    };
  } catch {
    return null;
  }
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
