export type RobloxTool = { name: string; description: string; inputSchema: unknown; requiresApproval: boolean };
export type PendingTool = { tool: RobloxTool; args: Record<string, unknown>; raw: string };

/**
 * Tools the model may run itself, with no card, once Studio is connected.
 *
 * Playtesting is how a change gets checked: start a session, read the console,
 * drive the player, look at the screen, stop. Stopping is the part that matters
 * most, and requiring a click to *stop* a running test is how a play session
 * gets left running while the person is not looking at Studio. A model that can
 * start one and cannot stop it is worse than a model that can do neither.
 *
 * This is a short list on purpose. It is limited to the playtest loop and to
 * calls that cannot write. A tool that changes the place stays behind a card,
 * and so does anything Studio adds that this list has never heard of: an unknown
 * tool is exactly the case where asking is cheap and guessing is not.
 */
const AUTONOMOUS_TOOLS = new Set([
  'start_stop_play',
  'get_console_output',
  'get_studio_state',
  'list_roblox_studios',
  'screen_capture',
  'character_navigation',
  'user_keyboard_input',
  'user_mouse_input',
  'wait_job_finished',
]);

/**
 * True when this call may run without asking.
 *
 * The tool must be on the list above, and Studio must not have marked it as one
 * that changes the place. Both, not either: Studio's own flag is the authority
 * on whether a tool writes, and our list is the authority on whether it belongs
 * in the unattended loop.
 */
export function runsWithoutAsking(tool: RobloxTool): boolean {
  return AUTONOMOUS_TOOLS.has(tool.name) && !tool.requiresApproval;
}

/** What the unattended loop is, in one sentence, for the model to read. */
export const PLAYTEST_LOOP_NOTE =
  'You may run the playtest tools yourself: start_stop_play, get_console_output, get_studio_state, screen_capture, character_navigation, user_keyboard_input and user_mouse_input. They run without a card. Always stop a play session when you are done with it.';

/**
 * Read one tool call from a model answer. Models sometimes wrap the JSON in a
 * fence, sometimes add prose and sometimes use `name`/`parameters` instead of
 * `tool`/`arguments`; accept those shapes but only for tools Studio listed.
 */
export function parseRobloxToolCall(answer: string, tools: RobloxTool[]): PendingTool | null {
  const candidates: string[] = [];
  for (const match of answer.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) candidates.push(match[1]);
  const inline = answer.match(/(\{\s*"(?:tool|name)"\s*:[\s\S]*\})/)?.[1];
  if (inline) candidates.push(inline);
  for (const raw of candidates) {
    try {
      const value = JSON.parse(raw) as { tool?: unknown; name?: unknown; arguments?: unknown; parameters?: unknown };
      const name = typeof value.tool === 'string' ? value.tool : typeof value.name === 'string' ? value.name : null;
      if (!name) continue;
      const tool = tools.find(item => item.name === name);
      if (!tool) continue;
      const args = value.arguments && typeof value.arguments === 'object' && !Array.isArray(value.arguments)
        ? value.arguments as Record<string, unknown>
        : value.parameters && typeof value.parameters === 'object' && !Array.isArray(value.parameters)
          ? value.parameters as Record<string, unknown>
          : {};
      return { tool, args, raw: raw.slice(0, 4000) };
    } catch { /* try the next candidate */ }
  }
  return null;
}
