/**
 * Autopilot and tools: what the agent can do, and what stops it.
 */
export default {
  path: 'agents.html',
  kicker: 'How it works',
  title: 'Agents',
  lede: 'Autopilot lets a chat continue its own work for a bounded number of turns. That is a powerful thing to hand to a model, so the bounds matter more than the feature.',
  blocks: [
    { t: 'note', kind: 'caution', text: 'An agent with write access can change your files. Read-only mode is there for a reason and should be the default for anything you have not read the code of.' },

    { t: 'h2', text: 'What a turn is' },
    { t: 'p', text: 'The model produces text, optionally asks to run a command or write a file, sees the result, and continues. One turn is one request–response cycle including whatever tools it used. Autopilot repeats that until a limit is reached or the work is done.' },

    { t: 'h2', text: 'The limits' },
    { t: 'table', caption: 'Every one of these is enforced in the core, not in the interface.', head: ['Limit', 'Default', 'What happens at the limit'], rows: [
      ['Turns', '40', 'Stops; the transcript keeps everything'],
      ['Minutes', '120', 'Stops, even mid-generation'],
      ['Consecutive errors', '3', 'Stops rather than retrying forever'],
      ['Folder', 'The connected one', 'A path outside it is refused'],
      ['Write access', 'Depends on mode', 'Read-only refuses every write'],
    ] },

    { t: 'h2', text: 'Pause and resume' },
    { t: 'p', text: 'Autopilot can be paused from the phone as well as the desktop. A paused run keeps its turn count and resumes from it rather than starting over, which matters when a run is expensive.' },

    { t: 'h2', text: 'The tool protocol' },
    { t: 'p', text: 'Tools are requested by ending a reply with a fenced JSON block. That is unglamorous and works with every provider, including the ones with no function-calling API. The interface parses it, acts on it, and keeps the block out of the transcript.' },
    { t: 'code', text: `{"tool": "parley_call", "arguments": {"action": "invite"}}` },
    { t: 'p', text: 'The parser accepts the shapes models actually emit: a fenced block, a bare object, <code>name</code>/<code>parameters</code> instead of <code>tool</code>/<code>arguments</code>, and the action as a suffix of the tool name.' },

    { t: 'h2', text: 'Why the boundaries are where they are' },
    { t: 'p', text: 'A model that can write anywhere can overwrite the thing it is running from. Confining it to one folder means the worst case is losing that folder, which is recoverable, rather than the system, which is not.' },
    { t: 'p', text: 'The error limit exists because a model that fails the same way four times will fail four hundred times. Stopping early is not refusing to help; it is refusing to burn your tokens proving a point.' },

    { t: 'h2', text: 'What it is bad at' },
    { t: 'ul', items: [
      'Long refactors. It will do them; it will also lose track of what it has already changed.',
      'Anything needing a decision you have not given it. It will guess, confidently.',
      'Knowing when to stop. The turn limit is doing the job a person would.',
    ] },
  ],
};
