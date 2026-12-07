export type RobloxTool = { name: string; description: string; inputSchema: unknown; requiresApproval: boolean };
export type PendingTool = { tool: RobloxTool; args: Record<string, unknown>; raw: string };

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
