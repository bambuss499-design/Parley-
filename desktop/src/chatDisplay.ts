/**
 * Parley's file commands are transport, not conversation. When a model writes a
 * whole file, the command body must never flood the chat bubble (and must not be
 * copied back into the next prompt as if it were the user's words). Complete
 * blocks become a one-line receipt; an unfinished block becomes a progress note.
 */
const COMMAND_START = /^\s*parley_(?:file_(?:create|edit)|mkdir)\b/;
const COMMAND_PATH = /\bpath="([^"]+)"/;

function fenceLanguage(path: string): string {
  const extension = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() ?? '';
  return ({ ts: 'ts', tsx: 'tsx', js: 'js', jsx: 'jsx', html: 'html', htm: 'html', css: 'css', json: 'json', md: 'md', py: 'python', kt: 'kotlin', rs: 'rust', java: 'java', sh: 'bash', yml: 'yaml', yaml: 'yaml' } as Record<string, string>)[extension] ?? '';
}

/**
 * Remove a Studio tool request from what is *shown*.
 *
 * The request is stored in the message and shown in the approval card, so the
 * transcript does not need it twice. Storing the raw reply is what lets the next
 * request carry the question: the result of a tool call only makes sense beside
 * the call that asked for it, and stripping before saving destroyed that link.
 */
export function stripToolRequestBlocks(text: string): string {
  return text
    .replace(/```(?:json)?\s*\{[\s\S]*?"tool"[\s\S]*?\}\s*```/gi, '')
    .replace(/\{\s*"tool"\s*:\s*"[^"]+"\s*,[\s\S]*?\}/g, '')
    .trim();
}

export function stripCommandBlocks(text: string): string {
  if (!text.includes('parley_')) return text;
  const lines = text.split(/\r?\n/);
  const kept: string[] = [];
  let inside = false;
  let path = '';
  let body: string[] = [];
  for (const line of lines) {
    if (!inside) {
      if (COMMAND_START.test(line) && line.includes('<<<')) {
        inside = true;
        path = COMMAND_PATH.exec(line)?.[1] ?? 'the file';
        body = [];
        continue;
      }
      kept.push(line);
      continue;
    }
    if (line.trim() === '>>>') {
      inside = false;
      // Keep the code available in the chat behind the existing "Show code"
      // control instead of either flooding the answer or hiding it entirely.
      const fence = body.join('\n').includes('```') ? '````' : '```';
      kept.push(`\n**${path}** written to your workspace.\n\n${fence}${fenceLanguage(path)}\n${body.join('\n')}\n${fence}\n`);
      body = [];
      continue;
    }
    body.push(line);
  }
  if (inside) kept.push(`\n> Writing **${path}**\n`);
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
