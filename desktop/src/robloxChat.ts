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
import {
  parseRobloxToolCall,
  PLAYTEST_LOOP_NOTE,
  runsWithoutAsking,
  type PendingTool,
  type RobloxTool,
} from './robloxToolCall';
import { ANIMATION_SKILL, ANIMATION_SKILL_COMPACT } from './robloxSkills/animation';

/** The system prompt additions that turn a chat into a Roblox chat. */
export function robloxSystemPrompt(
  tools: RobloxTool[],
  options: { animation?: boolean } = {}
): string {
  const animationTurn = options.animation === true;
  if (tools.length === 0) {
    return `This chat is a Roblox Studio chat, but Roblox Studio is not connected right now, so you have NO tools.

Send no json block at all. Do not write a fenced block, do not invent a tool name, and do not guess an argument. There is nothing to call: a block would be rejected, because no tool can run without a connection.

Say plainly, once, that Studio is not connected, and that the person can connect it with the Roblox button in the message toolbar (or in Experimental → Roblox Studio) with a place open. Then stop and wait. Do not repeat this. Do not pretend to inspect or change a place you cannot reach.`;
  }
  const described = tools
    .map((tool) => {
      const schema = JSON.stringify(tool.inputSchema).slice(0, 700);
      return `- ${tool.name}${tool.requiresApproval ? ' [changes Studio; approval required]' : ' [read-only]'}: ${tool.description.slice(0, 260)} Input schema: ${schema}`;
    })
    .join('\n')
    .slice(0, 12000);
  const playtestNames = tools.filter(runsWithoutAsking).map((tool) => tool.name);

  return `You are a careful Roblox Studio assistant working inside Parley. You can call tools on the person's open Studio place. Use a tool only when it is needed.

To call one, reply with exactly one fenced json block and no other text. The shape is:

    {"tool": "<a name from the list below>", "arguments": { <the fields that tool's schema names> }}

The words in angle brackets are placeholders, not values. An earlier version of this instruction showed a filled-in example, and a model copied it literally and called a tool named \`tool_name\` with an argument of \`"..."\`, which fails. Never send the placeholder text. Never send a tool name that is not in the list below.

If a tool needs a studio_id and you do not already have one in this conversation, your very first action must be list_roblox_studios with empty arguments. Do not ask the person for the ID, and do not explain that you need it: call the tool. If the tool result does not come back, do not repeat the same call and do not claim it failed. Say once that the request is waiting on approval in Parley, and stop.

After a tool result arrives, continue the person's request without asking permission again. If no tool is needed, answer normally. Tools can read or modify the place, so do not claim a change succeeded unless a tool result says it did.

${PLAYTEST_LOOP_NOTE}
${playtestNames.length > 0 ? `These run with no card, so use them without asking: ${playtestNames.join(', ')}. When you change something, check it by running a playtest yourself: start it, read the console, drive the player if the change is interactive, and stop it. Do not tell the person to test it for you.` : 'Studio did not report the playtest tools, so you cannot test a change. Say which tool is missing rather than asking the person to click through it.'}

Everything else is approved by the person before it runs. Ask for those normally; a request is not a refusal and you should not abandon the task because a card is waiting.

${animationTurn ? ANIMATION_SKILL : ''}
Available tools:
${described}`;
}

/**
 * The same instructions, short enough to sit inside a message when there is no
 * system-message channel.
 *
 * The bridge types text into the arena.ai composer, so anything sent that way is
 * a visible message and is resent on every turn. The full prompt above is
 * fifteen hundred tokens of tool schemas; this is the part a model cannot infer,
 * and it is used only where a system role is impossible.
 */
export function robloxCompactInstructions(
  tools: RobloxTool[],
  options: { animation?: boolean } = {}
): string {
  const skill = options.animation === true ? ` ${ANIMATION_SKILL_COMPACT}` : '';
  if (tools.length === 0) {
    return `This is a Parley Roblox chat. Roblox Studio is NOT connected, so you have no tools and cannot see or change any place.

If the person asks for anything in Studio, say exactly that: "Roblox Studio is not connected in Parley." Then tell them to press the Roblox button in Parley's message toolbar with a place open in Studio. Do not say anything about Arena connectors or which apps are turned on — that is a different product's setting and it is not the reason. Do not write a json block. Do not invent a tool name.${skill}`;
  }
  const names = tools.map((tool) => tool.name).slice(0, 40).join(', ');
  const selfRun = tools.filter(runsWithoutAsking).map((tool) => tool.name);
  // The one thing a model cannot guess is which of these it may run on its own.
  // Everything else about the protocol it can read from the tool list.
  const mayRun = selfRun.length > 0
    ? ` ${selfRun.join(', ')} run without a card: use them to test your own work, and always stop a playtest when you are done.`
    : '';
  return `You are in a Parley Roblox chat. To call a Studio tool, reply with exactly one fenced json block and no other prose: {"tool":"<name>","arguments":{...}} using only these names: ${names}.${mayRun} Get studio_id from list_roblox_studios first if you do not have it. Never send placeholder text.${skill}`;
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
 * Why a request cannot run, or null if it can.
 *
 * Two things went wrong in a real session and both looked like a broken bridge:
 * the model called a tool named `tool_name`, and it passed `"..."` as the
 * argument. Neither can do anything, so neither should reach an approval card
 * that offers to run it. Catching them here turns a silent failure into a
 * sentence the model can act on.
 */
export function robloxRequestProblem(
  request: { tool: { name: string }; args: Record<string, unknown> },
  tools: RobloxTool[]
): string | null {
  const known = tools.some((tool) => tool.name === request.tool.name);
  if (!known && tools.length > 0) {
    return `That tool, ${request.tool.name}, is not in the connected Studio tool list. Available: ${tools
      .map((tool) => tool.name)
      .slice(0, 12)
      .join(', ')}. Call one of those, or tell me what you need and I will check what Studio offers.`;
  }
  // A placeholder copied out of the instructions. `...` and `…` are the shapes
  // an example uses and are never a real value.
  const placeholders = Object.entries(request.args).filter(
    ([, value]) => typeof value === 'string' && /^(\.{2,}|…|<.*>)$/.test(value.trim())
  );
  if (placeholders.length > 0) {
    return `The arguments for ${request.tool.name} contain placeholder text (${placeholders
      .map(([name]) => name)
      .join(', ')}). Those were copied from the instructions, not filled in. Call it again with real values.`;
  }
  return null;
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
