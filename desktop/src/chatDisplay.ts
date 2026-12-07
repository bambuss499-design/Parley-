/**
 * Parley's file commands are transport, not conversation. When a model writes a
 * whole file, the command body must never flood the chat bubble (and must not be
 * copied back into the next prompt as if it were the user's words). Complete
 * blocks become a one-line receipt; an unfinished block becomes a progress note.
 */
const COMMAND_START = /^\s*parley_(?:file_(?:create|edit)|mkdir)\b/;
const COMMAND_PATH = /\bpath="([^"]+)"/;

export function stripCommandBlocks(text: string): string {
  if (!text.includes('parley_')) return text;
  const lines = text.split(/\r?\n/);
  const kept: string[] = [];
  let inside = false;
  let path = '';
  for (const line of lines) {
    if (!inside) {
      if (COMMAND_START.test(line) && line.includes('<<<')) {
        inside = true;
        path = COMMAND_PATH.exec(line)?.[1] ?? 'the file';
        continue;
      }
      kept.push(line);
      continue;
    }
    if (line.trim() === '>>>') {
      inside = false;
      kept.push(`\n> 📄 **${path}** — written with Parley's file tool. Open it in Workspace to read the full code.\n`);
    }
  }
  if (inside) kept.push(`\n> ✍️ Writing **${path}**…\n`);
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
